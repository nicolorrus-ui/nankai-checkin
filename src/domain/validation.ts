import { clean, DomainError } from './model';
import type { Area, Backup, Layout, Person, RoundTable } from './model';

export function requireValue(condition: unknown, message: string, code = 'invalid'): asserts condition {
  if (!condition) throw new DomainError(code, message);
}

const validText = (value: unknown, max: number, required = false): value is string =>
  typeof value === 'string' && value.length <= max &&
  (!required || value.trim().length > 0) && !/[\u0000-\u001f\u007f]/.test(value);
const point = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const validDate = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value));

export function validatePerson(person: Person) {
  requireValue(person && validText(person.id, 80, true), '唯一 ID 必填，最多 80 字符。');
  requireValue(validText(person.name, 60, true), '姓名必填，最多 60 字符。');
  requireValue(typeof person.year === 'string' && (!person.year || /^(19|20)\d{2}$/.test(person.year)), '毕业年份须为四位数字（1900–2099）。');
  requireValue(validText(person.department, 100), '院系最多 100 字符，且不能包含换行。');
  requireValue(validText(person.note, 200), '备注最多 200 字符，且不能包含换行。');
}

export function validateTable(table: RoundTable) {
  requireValue(table && validText(table.id, 80, true) && validText(table.label, 16, true), '桌号必填，最多 16 字符。');
  requireValue(Number.isInteger(table.capacity) && point(table.capacity, 1, 10), '每桌容量须为 1 至 10 的整数。');
  requireValue(point(table.x, 7, 93) && point(table.y, 13, 91), '桌子位置超出可用区域。');
}

function validArea(area: Area) {
  return area && validText(area.id, 80, true) && validText(area.label, 32, true) &&
    point(area.x, 0, 100) && point(area.y, 0, 100) && point(area.width, 1, 100) && point(area.height, 1, 100) &&
    area.x - area.width / 2 >= 0 && area.x + area.width / 2 <= 100 &&
    area.y - area.height / 2 >= 0 && area.y + area.height / 2 <= 100;
}

export function validateLayout(layout: Layout) {
  requireValue(layout && validArea(layout.stage) && Array.isArray(layout.aisles) &&
    layout.aisles.every(validArea) && new Set(layout.aisles.map(area => area.id)).size === layout.aisles.length,
  '舞台或通道配置无效。请检查尺寸与位置是否在厅内。');
}

export const tableLabelKey = (value: string) => {
  const key = clean(value);
  return /^\d+$/.test(key) ? String(Number(key)) : key;
};

export function validateBackup(input: unknown): asserts input is Backup {
  const data = input as Backup;
  requireValue(data && data.version === 1 && Array.isArray(data.people) && Array.isArray(data.tables) &&
    Array.isArray(data.checkins) && Array.isArray(data.activity), '备份格式或版本不受支持。');
  validateLayout(data.layout);
  const ids = new Set<string>();
  for (const person of data.people) {
    validatePerson(person);
    requireValue(!ids.has(person.id), '备份含重复人员 ID。');
    ids.add(person.id);
  }
  const tables = new Map<string, RoundTable>();
  const labels = new Set<string>();
  for (const table of data.tables) {
    validateTable(table);
    const label = tableLabelKey(table.label);
    requireValue(!tables.has(table.id) && !labels.has(label), '备份含重复桌位。');
    tables.set(table.id, table);
    labels.add(label);
  }
  const used = new Set<string>();
  const counts = new Map<string, number>();
  for (const checkin of data.checkins) {
    requireValue(checkin && ids.has(checkin.personId) && !used.has(checkin.personId) &&
      tables.has(checkin.tableId) && validDate(checkin.checkedInAt), '备份含重复或无效的签到记录。');
    used.add(checkin.personId);
    const count = (counts.get(checkin.tableId) ?? 0) + 1;
    requireValue(count <= tables.get(checkin.tableId)!.capacity, '备份中的桌位登记人数超过容量。');
    counts.set(checkin.tableId, count);
  }
  const logIds = new Set<string>();
  for (const entry of data.activity) {
    requireValue(entry && validText(entry.id, 80, true) && !logIds.has(entry.id) && validDate(entry.at) &&
      validText(entry.actor, 80, true) && validText(entry.action, 40, true) && validText(entry.detail, 500, true),
    '备份含无效操作记录。');
    logIds.add(entry.id);
  }
}
