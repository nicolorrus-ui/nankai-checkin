import type { Backup, CheckIn, Layout, Person, RoundTable } from './model';

const surnames = ['王', '陈', '李', '赵', '周', '郑', '许', '沈', '叶', '顾', '梁', '宋', '何', '林', '程', '蒋', '罗', '高', '陆', '杜'];
const names = ['明', '若宁', '嘉禾', '文清', '书远', '晓岚', '雨桐', '亦舟', '安和', '景行'];
const departments = ['数学科学学院', '经济学院', '商学院', '文学院', '计算机学院', '物理科学学院'];

export function demoPeople(): Person[] {
  return Array.from({ length: 200 }, (_, index) => ({
    id: `DEMO-${String(index + 1).padStart(3, '0')}`,
    name: index === 199 ? '王明' : surnames[Math.floor(index / 10)] + names[index % 10],
    year: String(1995 + index % 30),
    department: departments[index % departments.length],
    note: '虚构演示人员',
  }));
}

export function defaultTables(): RoundTable[] {
  return Array.from({ length: 20 }, (_, index) => ({
    id: `table-${index + 1}`,
    label: String(index + 1).padStart(2, '0'),
    capacity: 10,
    x: 11 + (index % 5) * 19.5,
    y: 24 + Math.floor(index / 5) * 21.5,
  }));
}

export function defaultLayout(): Layout {
  return {
    stage: { id: 'stage', label: '主舞台', x: 50, y: 7, width: 30, height: 7 },
    aisles: [
      { id: 'aisle-1', label: '横向通道', x: 50, y: 56.25, width: 96, height: 2.2 },
      { id: 'aisle-2', label: '通道', x: 21, y: 56, width: 1.5, height: 77 },
      { id: 'aisle-3', label: '通道', x: 79, y: 56, width: 1.5, height: 77 },
    ],
  };
}

export function sampleCheckins(people: Person[], tables: RoundTable[], at: string): CheckIn[] {
  const plan = [9, 10, 5, 0, 3, 4, 8, 0, 6, 2, 0, 7, 0, 4, 2];
  const byId = new Map(people.map(person => [person.id, person]));
  const pool = demoPeople().filter(person => byId.get(person.id)?.name === person.name);
  let cursor = 0;
  return tables.flatMap((table, index) => Array.from(
    { length: Math.min(plan[index] ?? 0, table.capacity) },
    () => pool[cursor++],
  ).filter(Boolean).map(person => ({ tableId: table.id, personId: person.id, checkedInAt: at })));
}

export function initialData(mode: 'initial' | 'example' | 'empty'): Backup {
  const people = mode === 'empty' ? [] : demoPeople();
  const tables = mode === 'empty' ? [] : defaultTables();
  return {
    version: 1, people, tables, layout: defaultLayout(), activity: [],
    checkins: mode === 'example' ? sampleCheckins(people, tables, new Date().toISOString()) : [],
  };
}
