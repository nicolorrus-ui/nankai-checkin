import { useState } from 'react';
import type { FormEvent } from 'react';
import { optionalInfo, statistics, tableTitle } from '../../domain/model';
import type { CheckIn, Person, Snapshot } from '../../domain/model';
import { Dialog } from '../shared';
import type { Commit } from './People';

export interface Assignment {
  person: Person;
  record?: CheckIn;
}

export default function SeatAssignment({ assignment, data, commit, busy, onClose }: {
  assignment: Assignment;
  data: Snapshot;
  commit: Commit;
  busy: boolean;
  onClose: () => void;
}) {
  const { person, record } = assignment;
  const [target, setTarget] = useState('');
  const { occupied } = statistics(data);
  const current = data.tables.find(table => table.id === record?.tableId);
  const choices = data.tables.filter(table => table.id !== record?.tableId).map(table => ({
    table,
    left: table.capacity - (occupied.get(table.id) ?? 0),
  }));
  const hasSpace = choices.some(choice => choice.left > 0);
  const canSubmit = !busy && choices.some(choice => choice.table.id === target && choice.left > 0);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    const saved = record
      ? await commit({ type: 'move', personId: person.id, tableId: target, expectedTableId: record.tableId }, '换桌已完成。')
      : await commit({ type: 'check-in', personId: person.id, tableId: target }, '分桌签到已完成。');
    if (saved) onClose();
  }

  return <Dialog title={(record ? '换桌' : '分桌签到') + ' · ' + person.name} onClose={onClose} busy={busy}>
    <form onSubmit={submit}>
      <p className="muted">{optionalInfo(person)}</p>
      <p>{record ? '当前桌位：' + tableTitle(current?.label ?? record.tableId) : '确认后，为这位校友分桌并完成签到。'}</p>
      <label className="field">目标桌号
        <select value={target} required disabled={busy} onChange={event => setTarget(event.target.value)}>
          <option value="">请选择目标桌</option>
          {choices.map(({ table, left }) => <option key={table.id} value={table.id} disabled={left === 0}>
            {tableTitle(table.label)} · {left ? '余 ' + left + ' 席' : '满员'}
          </option>)}
        </select>
      </label>
      {!hasSpace && <p className="muted">当前没有可分配的空位。</p>}
      <div className="form-actions">
        <button type="button" className="button secondary" disabled={busy} onClick={onClose}>取消</button>
        <button type="submit" className="button" disabled={!canSubmit}>{record ? '确认换桌' : '确认分桌签到'}</button>
      </div>
    </form>
  </Dialog>;
}
