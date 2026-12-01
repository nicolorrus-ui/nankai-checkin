import { openDB } from 'idb';
import type { DBSchema, IDBPDatabase, IDBPTransaction } from 'idb';
import { defaultLayout, initialData, sampleCheckins } from '../domain/demo';
import { lookup, tableTitle } from '../domain/model';
import type { Activity, Backup, CheckIn, Layout, Person, RoundTable, Snapshot } from '../domain/model';
import { requireValue, tableLabelKey, validateBackup, validateLayout, validatePerson, validateTable } from '../domain/validation';
import type { Operation, Repository } from './repository';

interface Schema extends DBSchema {
  people: { key: string; value: Person };
  tables: { key: string; value: RoundTable };
  checkins: { key: string; value: CheckIn; indexes: { byTable: string } };
  layout: { key: 'current'; value: Layout };
  activity: { key: string; value: Activity };
}

const stores = ['people', 'tables', 'checkins', 'layout', 'activity'] as const;
type Write = IDBPTransaction<Schema, typeof stores, 'readwrite'>;

async function replace(tx: Write | IDBPTransaction<Schema, (typeof stores)[number][], 'versionchange'>, data: Backup) {
  const jobs = [
    tx.objectStore('people').clear(),
    tx.objectStore('tables').clear(),
    tx.objectStore('checkins').clear(),
    tx.objectStore('activity').clear(),
    tx.objectStore('layout').put(data.layout, 'current'),
    ...data.people.map(person => tx.objectStore('people').put(person)),
    ...data.tables.map(table => tx.objectStore('tables').put(table)),
    ...data.checkins.map(record => tx.objectStore('checkins').put(record)),
    ...data.activity.map(entry => tx.objectStore('activity').put(entry)),
  ];
  await Promise.all(jobs);
}

async function writeOperation(tx: Write, operation: Operation, at: string): Promise<[string, string]> {
  const people = tx.objectStore('people');
  const tables = tx.objectStore('tables');
  const checkins = tx.objectStore('checkins');
  async function destination(tableId: string) {
    const table = await tables.get(tableId);
    requireValue(table, '该桌已不存在，请重新选择。', 'table-missing');
    const used = await checkins.index('byTable').count(table.id);
    requireValue(used < table.capacity, tableTitle(table.label) + '已满，请选择其他桌。', 'table-full');
    return table;
  }
  switch (operation.type) {
    case 'check-in': {
      const person = await people.get(operation.personId);
      requireValue(person, '该人员不在名单中。', 'person-missing');
      const record = await checkins.get(person.id);
      if (record) {
        const previous = await tables.get(record.tableId);
        requireValue(false, person.name + '已签到，当前位于 ' + tableTitle(previous?.label ?? record.tableId) + '。', 'already-checked');
      }
      const table = await destination(operation.tableId);
      await checkins.add({ personId: person.id, tableId: table.id, checkedInAt: at });
      return ['签到', person.name + '（' + person.id + '）→ ' + tableTitle(table.label)];
    }
    case 'move':
    case 'undo': {
      const record = await checkins.get(operation.personId);
      requireValue(record && record.tableId === operation.expectedTableId, '该人员的签到记录已改变，请刷新后重试。', 'stale');
      const person = await people.get(record.personId);
      const previous = await tables.get(record.tableId);
      const source = tableTitle(previous?.label ?? record.tableId);
      const identity = (person?.name ?? '') + '（' + record.personId + '）';
      if (operation.type === 'undo') {
        await checkins.delete(record.personId);
        return ['撤销签到', identity + ' ← ' + source];
      }
      requireValue(record.tableId !== operation.tableId, '请选择另一张桌。');
      const table = await destination(operation.tableId);
      await checkins.put({ ...record, tableId: table.id });
      return ['换桌', identity + '：' + source + ' → ' + tableTitle(table.label)];
    }
    case 'save-person': {
      validatePerson(operation.person);
      const exists = await people.get(operation.person.id);
      requireValue(operation.create ? !exists : exists, operation.create ? '人员 ID 已存在。' : '人员已被移除。');
      await people.put(operation.person);
      return [operation.create ? '新增人员' : '编辑人员', operation.person.name + '（' + operation.person.id + '）'];
    }
    case 'delete-person': {
      const person = await people.get(operation.personId);
      requireValue(person, '人员已被移除。');
      requireValue(!await checkins.get(person.id), '请先撤销该人员的签到。');
      await people.delete(person.id);
      return ['删除人员', person.name + '（' + person.id + '）'];
    }
    case 'import': {
      const used = new Set<string>();
      for (const person of operation.people) {
        validatePerson(person);
        requireValue(!used.has(person.id), '导入含重复 ID：' + person.id);
        used.add(person.id);
      }
      requireValue(used.size, '名单没有可导入的记录。');
      await Promise.all(operation.people.map(person => people.put(person)));
      return ['导入名单', '新增或更新 ' + used.size + ' 条人员资料'];
    }
    case 'save-table': {
      validateTable(operation.table);
      const current = await tables.getAll();
      const exists = current.find(table => table.id === operation.table.id);
      requireValue(operation.create ? !exists : exists, operation.create ? '桌位 ID 已存在。' : '桌位已被移除。');
      const key = tableLabelKey(operation.table.label);
      requireValue(!current.some(table => table.id !== operation.table.id && tableLabelKey(table.label) === key), '桌号已存在。');
      const used = await checkins.index('byTable').count(operation.table.id);
      requireValue(operation.table.capacity >= used, '新容量不能小于当前已登记人数（' + used + ' 人）。');
      await tables.put(operation.table);
      return [operation.create ? '新增圆桌' : '编辑圆桌', tableTitle(operation.table.label)];
    }
    case 'delete-table': {
      const table = await tables.get(operation.tableId);
      requireValue(table, '桌位已被移除。');
      requireValue(!await checkins.index('byTable').count(table.id), '该桌仍有签到人员，请先换桌或撤销签到。');
      await tables.delete(table.id);
      return ['删除圆桌', tableTitle(table.label)];
    }
    case 'save-layout': {
      validateLayout(operation.layout);
      const current = new Map((await tables.getAll()).map(table => [table.id, table]));
      const updated = (operation.positions ?? []).map(position => {
        const table = current.get(position.id);
        requireValue(table, '布局中的桌已被移除，请刷新后重试。');
        const next = { ...table, x: position.x, y: position.y };
        validateTable(next);
        return next;
      });
      await Promise.all([tx.objectStore('layout').put(operation.layout, 'current'), ...updated.map(table => tables.put(table))]);
      return ['保存布局', '更新舞台、通道或圆桌位置'];
    }
    case 'samples': {
      const [roster, roundTables, count] = await Promise.all([people.getAll(), tables.getAll(), checkins.count()]);
      requireValue(count === 0, '请先清空签到记录，再生成示例签到。');
      const records = sampleCheckins(roster, roundTables.sort(byLabel), at);
      requireValue(records.length, '礼堂与演示名单中没有可生成的记录。');
      await Promise.all(records.map(record => checkins.add(record)));
      return ['生成示例签到', '新增 ' + records.length + ' 条虚构人员签到'];
    }
    case 'clear-checkins':
      await checkins.clear();
      return ['清空签到', '保留人员名单和桌位布局'];
    case 'reset':
      await replace(tx, initialData(operation.mode));
      return ['重置本地数据', { initial: '恢复初始演示名单与桌位', example: '初始化示例签到数据', empty: '清空全部本地数据' }[operation.mode]];
    case 'restore':
      validateBackup(operation.backup);
      await replace(tx, operation.backup);
      return ['恢复备份', '已应用完整 JSON 备份'];
  }
}

const byLabel = (a: RoundTable, b: RoundTable) => a.label.localeCompare(b.label, 'zh-CN', { numeric: true });

export class IndexedDbRepository implements Repository {
  private database?: Promise<IDBPDatabase<Schema>>;
  private listeners = new Set<() => void>();
  private channel?: BroadcastChannel;
  private fallback?: ReturnType<typeof setInterval>;

  constructor(private readonly name: string) {}

  private connect() {
    this.database ??= openDB<Schema>(this.name, 1, {
      upgrade(db, _old, _new, tx) {
        db.createObjectStore('people', { keyPath: 'id' });
        db.createObjectStore('tables', { keyPath: 'id' });
        db.createObjectStore('checkins', { keyPath: 'personId' }).createIndex('byTable', 'tableId');
        db.createObjectStore('layout');
        db.createObjectStore('activity', { keyPath: 'id' });
        void replace(tx, initialData('initial')).catch(() => {
          try { tx.abort(); } catch { /* An IndexedDB request may already have aborted it. */ }
        });
      },
      blocking: () => this.close(),
      terminated: () => { this.database = undefined; },
    }).catch(error => {
      this.database = undefined;
      throw error;
    });
    return this.database;
  }

  async getSnapshot(): Promise<Snapshot> {
    const db = await this.connect();
    const tx = db.transaction(stores, 'readonly');
    const [people, tables, checkins, layout, activity] = await Promise.all([
      tx.objectStore('people').getAll(), tx.objectStore('tables').getAll(),
      tx.objectStore('checkins').getAll(), tx.objectStore('layout').get('current'),
      tx.objectStore('activity').getAll(), tx.done,
    ]);
    return {
      people, tables: tables.sort(byLabel), checkins, layout: layout ?? defaultLayout(),
      activity: activity.sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id)),
    };
  }

  async lookup(name: string, verification?: string) {
    return lookup(await this.getSnapshot(), name, verification);
  }

  async execute(operation: Operation, actor: string) {
    const db = await this.connect();
    const tx = db.transaction(stores, 'readwrite');
    void tx.done.catch(() => {});
    try {
      const at = new Date().toISOString();
      const [action, detail] = await writeOperation(tx, operation, at);
      if (operation.type !== 'reset' || operation.mode !== 'empty') {
        await tx.objectStore('activity').add({ id: crypto.randomUUID(), at, actor, action, detail });
      }
      await tx.done;
    } catch (error) {
      try { tx.abort(); } catch { /* The transaction has already aborted. */ }
      await tx.done.catch(() => {});
      throw error;
    }
    if (this.channel) {
      this.channel.postMessage('changed');
    } else if (typeof window !== 'undefined') {
      try {
        const signal = new BroadcastChannel(this.name);
        signal.postMessage('changed');
        signal.close();
      } catch { /* Polling covers unavailable BroadcastChannel. */ }
    }
    this.notify();
  }

  private notify = () => { for (const listener of this.listeners) listener(); };

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    if (this.listeners.size === 1 && typeof window !== 'undefined') {
      try {
        this.channel = new BroadcastChannel(this.name);
        this.channel.onmessage = this.notify;
      } catch {
        this.fallback = setInterval(this.notify, 1800);
      }
      window.addEventListener('focus', this.notify);
      document.addEventListener('visibilitychange', this.notify);
    }
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size) return;
      this.channel?.close();
      this.channel = undefined;
      if (this.fallback) clearInterval(this.fallback);
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', this.notify);
        document.removeEventListener('visibilitychange', this.notify);
      }
    };
  }

  close() {
    void this.database?.then(db => db.close(), () => {});
    this.database = undefined;
  }
}

export const repository: Repository = new IndexedDbRepository('nankai-checkin-2026:' +
  (typeof location === 'undefined' ? '/' : new URL('.', location.href).pathname));
