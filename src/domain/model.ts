export interface Person {
  id: string;
  name: string;
  year: string;
  department: string;
  note: string;
}

export interface RoundTable {
  id: string;
  label: string;
  capacity: number;
  x: number;
  y: number;
}

export interface Area {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Layout {
  stage: Area;
  aisles: Area[];
}

export interface CheckIn {
  personId: string;
  tableId: string;
  checkedInAt: string;
}

export interface Activity {
  id: string;
  at: string;
  actor: string;
  action: string;
  detail: string;
}

export interface Snapshot {
  people: Person[];
  tables: RoundTable[];
  checkins: CheckIn[];
  layout: Layout;
  activity: Activity[];
}

export interface Backup extends Snapshot {
  version: 1;
}

export const EVENT = '南开深圳校友会2026年度校友大会';
export const tableTitle = (label: string) => /^\d+$/.test(label) ? `${label} 号桌` : label;
export const clean = (value: string) => value.normalize('NFKC').trim().toLowerCase();
export const optionalInfo = (person: Person) => [
  person.year ? `${person.year} 届` : '',
  person.department,
  `ID ${person.id}`,
].filter(Boolean).join(' · ');

export class DomainError extends Error {
  constructor(public code: string, message: string) { super(message); }
}

export function statistics(data: Pick<Snapshot, 'tables' | 'checkins' | 'people'>) {
  const occupied = new Map<string, number>();
  for (const record of data.checkins) occupied.set(record.tableId, (occupied.get(record.tableId) ?? 0) + 1);
  return {
    occupied,
    checked: data.checkins.length,
    unchecked: data.people.length - data.checkins.length,
    remaining: data.tables.reduce((sum, table) => sum + table.capacity - (occupied.get(table.id) ?? 0), 0),
    full: data.tables.filter(table => occupied.get(table.id) === table.capacity).length,
  };
}

export function searchPeople(people: Person[], query: string) {
  const key = clean(query);
  if (!key) return [];
  return people.map(person => ({
    person,
    score: clean(person.name) === key || clean(person.id) === key ? 2 :
      [person.name, person.id, person.department].some(value => clean(value).includes(key)) ? 1 : 0,
  })).filter(match => match.score > 0).sort((a, b) => b.score - a.score).map(match => match.person);
}

export type Lookup =
  | { status: 'not-found' | 'verify' | 'verification-failed' }
  | { status: 'pending'; name: string }
  | { status: 'checked'; name: string; table: RoundTable; tables: RoundTable[]; layout: Layout };

export function lookup(data: Snapshot, name: string, verification = ''): Lookup {
  const key = clean(name);
  const matches = key ? data.people.filter(person => clean(person.name) === key) : [];
  if (!matches.length) return { status: 'not-found' };
  const token = clean(verification);
  if (matches.length > 1 && !token) return { status: 'verify' };
  const verified = matches.length === 1 ? matches : matches.filter(person =>
    [person.id, person.year, person.department, `${person.year} ${person.department}`]
      .some(value => value && clean(value) === token));
  if (verified.length !== 1) return { status: 'verification-failed' };
  const [person] = verified;
  const record = data.checkins.find(checkin => checkin.personId === person.id);
  const table = data.tables.find(item => item.id === record?.tableId);
  if (!table) return { status: 'pending', name: person.name };
  return { status: 'checked', name: person.name, table, tables: data.tables, layout: data.layout };
}
