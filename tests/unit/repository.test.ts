import 'fake-indexeddb/auto';
import { deleteDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { IndexedDbRepository } from '../../src/data/indexedDb';
import { runScenario } from '../../src/data/concurrency';
import { demoPeople, defaultLayout } from '../../src/domain/demo';
import { searchPeople, statistics } from '../../src/domain/model';
import type { Backup } from '../../src/domain/model';

let name: string, a: IndexedDbRepository, b: IndexedDbRepository;
beforeEach(() => {
  name = crypto.randomUUID();
  a = new IndexedDbRepository(name);
  b = new IndexedDbRepository(name);
});
afterEach(async () => { a.close(); b.close(); await deleteDB(name); });

const personId = (index: number) => 'DEMO-' + String(index).padStart(3, '0');
const check = (repo: IndexedDbRepository, index: number, tableId = 'table-1') =>
  repo.execute({ type: 'check-in', tableId, personId: personId(index) }, '测试');

describe('签到与一致性', () => {
  it('正常签到，单一记录保存桌号、时间和操作日志，重新连接后仍可读取', async () => {
    await check(a, 1);
    a.close();
    const latest = await b.getSnapshot();
    expect(latest.checkins).toEqual([{ personId: 'DEMO-001', tableId: 'table-1', checkedInAt: expect.any(String) }]);
    expect(latest.activity).toMatchObject([{ action: '签到', actor: '测试' }]);
    expect(statistics(latest)).toMatchObject({ checked: 1, unchecked: 199, remaining: 199, full: 0 });
  });

  it('拒绝名单外人员、重复签到及满员提交，失败操作不写入记录或日志', async () => {
    for (let index = 1; index <= 10; index++) await check(a, index);
    await expect(check(b, 201)).rejects.toMatchObject({ code: 'person-missing' });
    await expect(check(b, 1, 'table-2')).rejects.toMatchObject({ code: 'already-checked' });
    await expect(check(b, 11)).rejects.toMatchObject({ code: 'table-full' });
    const latest = await b.getSnapshot();
    expect(latest.checkins).toHaveLength(10);
    expect(latest.activity).toHaveLength(10);
  });

  it('分辨同名校友并提供最小查询结果', async () => {
    expect(searchPeople(demoPeople(), '王明').map(person => person.id)).toEqual(['DEMO-001', 'DEMO-200']);
    await check(a, 1);
    await check(a, 200, 'table-2');
    expect(await b.lookup('王明')).toEqual({ status: 'verify' });
    expect(await b.lookup('王明', '错误信息')).toEqual({ status: 'verification-failed' });
    expect(await b.lookup('王明', 'DEMO-200')).toMatchObject({ status: 'checked', name: '王明', table: { id: 'table-2' } });
    expect(await b.lookup('王若宁')).toEqual({ status: 'pending', name: '王若宁' });
    expect(await b.lookup('名单外')).toEqual({ status: 'not-found' });
  });

  it('多个并发请求竞争有限席位，数据库总数与审计记录一致', async () => {
    await a.getSnapshot();
    await b.getSnapshot();
    const attempts = await Promise.allSettled(Array.from({ length: 16 }, (_, index) => check(index % 2 ? a : b, index + 1)));
    expect(attempts.filter(result => result.status === 'fulfilled')).toHaveLength(10);
    const latest = await b.getSnapshot();
    expect(latest.checkins).toHaveLength(10);
    expect(latest.activity).toHaveLength(10);
    expect(new Set(latest.checkins.map(record => record.personId)).size).toBe(10);
  });

  it.each(['last', 'same', 'move'] as const)('两个独立连接同一时间提交 %s', async scenario => {
    const result = await runScenario(scenario);
    expect(result.results.filter(entry => entry.success)).toHaveLength(1);
    expect(result.summary).toContain('复查结果');
  });

  it('换桌保留签到时间，撤销释放席位，并拒绝过期操作', async () => {
    await check(a, 1);
    const initial = await b.getSnapshot();
    await b.execute({ type: 'move', personId: personId(1), tableId: 'table-2', expectedTableId: 'table-1' }, '测试');
    expect((await a.getSnapshot()).checkins).toEqual([{ ...initial.checkins[0], tableId: 'table-2' }]);
    await expect(a.execute({ type: 'undo', personId: personId(1), expectedTableId: 'table-1' }, '测试')).rejects.toMatchObject({ code: 'stale' });
    await a.execute({ type: 'undo', personId: personId(1), expectedTableId: 'table-2' }, '测试');
    expect((await b.getSnapshot()).checkins).toEqual([]);
  });
});

describe('后台数据管理', () => {
  it('导入按 ID 合并并保留已有签到，保护仍在签到的人和桌', async () => {
    await check(a, 1);
    const [previous] = demoPeople();
    await b.execute({ type: 'import', people: [{ ...previous, name: '新测试名' }] }, '测试');
    expect(await a.lookup('新测试名')).toMatchObject({ status: 'checked', table: { id: 'table-1' } });
    await expect(a.execute({ type: 'delete-person', personId: previous.id }, '测试')).rejects.toThrow('先撤销');
    await expect(a.execute({ type: 'delete-table', tableId: 'table-1' }, '测试')).rejects.toThrow('仍有签到人员');
  });

  it('修改容量与布局，拒绝缩容到已有占用以下', async () => {
    await check(a, 1);
    await check(a, 2);
    const table = (await b.getSnapshot()).tables[0];
    await expect(b.execute({ type: 'save-table', table: { ...table, capacity: 1 }, create: false }, '测试')).rejects.toThrow('小于');
    await b.execute({ type: 'save-table', table: { ...table, capacity: 2, x: 12, y: 25 }, create: false }, '测试');
    const layout = defaultLayout();
    layout.stage.label = '新舞台';
    await b.execute({ type: 'save-layout', layout }, '测试');
    const latest = await a.getSnapshot();
    expect(latest.tables[0]).toMatchObject({ capacity: 2, x: 12, y: 25 });
    expect(latest.layout.stage.label).toBe('新舞台');
  });

  it('校验完整备份，恢复保留签到与日志，清空后刷新不会重新播种', async () => {
    await check(a, 3);
    const backup: Backup = { version: 1, ...await a.getSnapshot() };
    const bad = { ...backup, checkins: [...backup.checkins, backup.checkins[0]] };
    await expect(b.execute({ type: 'restore', backup: bad }, '测试')).rejects.toThrow('重复或无效');
    expect((await a.getSnapshot()).checkins).toEqual(backup.checkins);
    await b.execute({ type: 'reset', mode: 'empty' }, '测试');
    a.close();
    expect(await a.getSnapshot()).toMatchObject({ people: [], tables: [], activity: [], checkins: [] });
    await a.execute({ type: 'restore', backup }, '测试');
    const latest = await b.getSnapshot();
    expect(latest).toMatchObject({ people: backup.people, tables: backup.tables, checkins: backup.checkins, layout: backup.layout });
    expect(latest.activity).toEqual(expect.arrayContaining(backup.activity));
  });
});
