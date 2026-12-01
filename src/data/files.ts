import { clean, DomainError, tableTitle } from '../domain/model';
import type { Person, Snapshot } from '../domain/model';
import { requireValue, validatePerson } from '../domain/validation';

export const rosterHeaders = ['唯一ID', '姓名', '毕业年份', '院系', '备注'];
const aliases = [
  ['唯一id', 'id', '人员id', '编号'],
  ['姓名', 'name'],
  ['毕业年份', '毕业年', '年份', 'year'],
  ['院系', '学院', 'department'],
  ['备注', 'note'],
];
const unsafeCell = /^[\s'"]*[=+\-@＝＋－＠]/u;

export function parseCsv(source: string): string[][] {
  const input = source.replace(/^\uFEFF/, '');
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let state: 'plain' | 'quoted' | 'closed' = 'plain';
  function saveField() { record.push(field); field = ''; state = 'plain'; }
  function saveRecord() { saveField(); records.push(record); record = []; }
  for (let index = 0; index < input.length; index++) {
    const current = input[index];
    if (state === 'quoted') {
      if (current === '"' && input[index + 1] === '"') { field += '"'; index++; }
      else if (current === '"') state = 'closed';
      else field += current;
      continue;
    }
    if (current === ',') saveField();
    else if (current === '\r' || current === '\n') {
      if (current === '\r' && input[index + 1] === '\n') index++;
      saveRecord();
    } else {
      requireValue(state !== 'closed' && (current !== '"' || field === ''), 'CSV 第 ' + (records.length + 1) + ' 行的引号格式错误。');
      if (current === '"') state = 'quoted';
      else field += current;
    }
  }
  requireValue(state !== 'quoted', 'CSV 末尾缺少结束引号。');
  if (record.length || field || state === 'closed') saveRecord();
  return records;
}

export function toCsv(rows: string[][]) {
  return '\uFEFF' + rows.map(row => row.map(value => {
    const safe = unsafeCell.test(value) ? "'" + value : value;
    return '"' + safe.replace(/"/g, '""') + '"';
  }).join(',')).join('\r\n');
}

function textCell(value: unknown) {
  return value == null ? '' : String(value).trim();
}

export interface ImportPreview {
  people: Person[];
  issues: string[];
}

export function validateRows(rows: unknown[][], fromCsv = false): ImportPreview {
  const first = rows.findIndex(row => row.some(value => textCell(value)));
  requireValue(first >= 0, '文件中没有名单数据。');
  const headers = rows[first].map(value => clean(textCell(value)).replace(/\s+/g, ''));
  const indexes = aliases.map(list => headers.findIndex(header => list.includes(header)));
  requireValue(indexes[0] >= 0 && indexes[1] >= 0, '表头缺少「唯一ID」或「姓名」。请使用名单模板。');
  requireValue(aliases.every(list => headers.filter(header => list.includes(header)).length <= 1), '表头包含重复字段。');
  const result: ImportPreview = { people: [], issues: [] };
  const found = new Map<string, number>();
  rows.slice(first + 1).forEach((row, offset) => {
    if (!row.some(value => textCell(value))) return;
    const line = first + offset + 2;
    const values = indexes.map(index => {
      const raw = textCell(row[index]);
      return fromCsv && raw.startsWith("'") && unsafeCell.test(raw.slice(1)) ? raw.slice(1) : raw;
    });
    const [id, name, year, department, note] = values;
    const person = { id, name, year, department, note };
    try {
      requireValue(indexes.every(index => row[index] == null || ['string', 'number'].includes(typeof row[index])),
        '名单字段必须为文本或数字。');
      validatePerson(person);
      requireValue(!found.has(id), '唯一 ID 与第 ' + found.get(id) + ' 行重复（' + id + '）。');
      found.set(id, line);
      result.people.push(person);
    } catch (reason) {
      if (!(reason instanceof DomainError)) throw reason;
      result.issues.push('第 ' + line + ' 行：' + reason.message);
    }
  });
  if (!result.people.length && !result.issues.length) result.issues.push('文件没有人员记录。');
  return result;
}

export async function readRoster(file: File) {
  requireValue(file.size > 0 && file.size <= 5 * 1024 * 1024, '请输入非空名单文件，最大 5 MB。');
  try {
    if (/\.csv$/i.test(file.name)) return validateRows(parseCsv(await file.text()), true);
    if (/\.xlsx$/i.test(file.name)) {
      const { readSheet } = await import('read-excel-file/browser');
      return validateRows(await readSheet(file, 1));
    }
    throw new DomainError('format', '请选择 .xlsx 或 UTF-8 编码的 .csv 文件。');
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw new DomainError('format', '无法读取文件，请检查格式、编码和第一个工作表。');
  }
}

export type ExportKind = 'roster' | 'checked' | 'pending' | 'by-table' | 'activity';
export const exportNames: Record<ExportKind, string> = {
  roster: '完整人员名单', checked: '已签到名单', pending: '未签到名单', 'by-table': '按桌号整理的人员名单', activity: '签到操作记录',
};
const rowFor = (person: Person) => [person.id, person.name, person.year, person.department, person.note];

export function exportRows(data: Snapshot, kind: ExportKind): string[][] {
  if (kind === 'activity') return [['操作时间（ISO）', '操作者', '操作', '详情'], ...data.activity.map(entry =>
    [entry.at, entry.actor, entry.action, entry.detail])];
  const records = new Map(data.checkins.map(record => [record.personId, record]));
  const tables = new Map(data.tables.map(table => [table.id, table.label]));
  if (kind === 'roster' || kind === 'pending') {
    const people = kind === 'roster' ? data.people : data.people.filter(person => !records.has(person.id));
    return [rosterHeaders, ...people.map(rowFor)];
  }
  const rows = data.people.flatMap(person => {
    const record = records.get(person.id);
    return record ? [{ table: tables.get(record.tableId) ?? record.tableId, record, person }] : [];
  });
  if (kind === 'by-table') rows.sort((a, b) => a.table.localeCompare(b.table, 'zh-CN', { numeric: true }));
  const headings = kind === 'by-table' ? ['桌号', ...rosterHeaders, '签到时间（ISO）'] :
    [...rosterHeaders, '桌号', '签到时间（ISO）'];
  return [headings, ...rows.map(({ table, record, person }) => kind === 'by-table' ?
    [tableTitle(table), ...rowFor(person), record.checkedInAt] :
    [...rowFor(person), tableTitle(table), record.checkedInAt])];
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

export async function downloadRows(rows: string[][], name: string, format: 'csv' | 'xlsx') {
  if (format === 'csv') {
    downloadBlob(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }), name + '.csv');
    return;
  }
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const data = rows.map((row, index) => row.map(value => ({ value, fontWeight: index === 0 ? 'bold' as const : undefined })));
  const blob = await writeXlsxFile(data, { sheet: '名单' }).toBlob();
  downloadBlob(blob, name + '.xlsx');
}
