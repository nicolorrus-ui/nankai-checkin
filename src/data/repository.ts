import type { Backup, Layout, Lookup, Person, RoundTable, Snapshot } from '../domain/model';

export type Operation =
  | { type: 'check-in'; personId: string; tableId: string }
  | { type: 'move'; personId: string; tableId: string; expectedTableId: string }
  | { type: 'undo'; personId: string; expectedTableId: string }
  | { type: 'save-person'; person: Person; create: boolean }
  | { type: 'delete-person'; personId: string }
  | { type: 'import'; people: Person[] }
  | { type: 'save-table'; table: RoundTable; create: boolean }
  | { type: 'delete-table'; tableId: string }
  | { type: 'save-layout'; layout: Layout; positions?: Array<Pick<RoundTable, 'id' | 'x' | 'y'>> }
  | { type: 'reset'; mode: 'initial' | 'example' | 'empty' }
  | { type: 'samples' }
  | { type: 'clear-checkins' }
  | { type: 'restore'; backup: Backup };

export interface Repository {
  getSnapshot(): Promise<Snapshot>;
  lookup(name: string, verification?: string): Promise<Lookup>;
  execute(operation: Operation, actor: string): Promise<void>;
  subscribe(listener: () => void): () => void;
}
