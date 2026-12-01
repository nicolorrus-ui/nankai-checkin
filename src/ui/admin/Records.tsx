import { useState } from 'react';
import { optionalInfo, searchPeople, statistics, tableTitle } from '../../domain/model';
import type { CheckIn, Person, Snapshot } from '../../domain/model';
import { Confirm, Dialog, receiptTime } from '../shared';
import type { Commit } from './People';

export default function Records({ data, commit, busy }: { data: Snapshot; commit: Commit; busy: boolean }) {
  const [status, setStatus] = useState('checked');
  const [filter, setFilter] = useState('');
  const [query, setQuery] = useState('');
  const [move, setMove] = useState<{ person: Person; record: CheckIn }>();
  const [target, setTarget] = useState('');
  const [undo, setUndo] = useState<{ person: Person; record: CheckIn }>();
  const records = new Map(data.checkins.map(record => [record.personId, record]));
  const tables = new Map(data.tables.map(table => [table.id, table]));
  const { occupied } = statistics(data);
  const label = (id: string) => tableTitle(tables.get(id)?.label ?? id);
  const matches = (query.trim() ? searchPeople(data.people, query) : data.people).filter(person => {
    const record = records.get(person.id);
    return status === 'pending' ? !record : !!record && (!filter || record.tableId === filter);
  });
  return <section className="panel">
    <div className="panel-heading"><div><h2>签到记录</h2><p>查看签到时间、按桌号筛选或更正登记。</p></div></div>
    <div className="toolbar record-filters">
      <label className="field">签到状态<select value={status} onChange={event => setStatus(event.target.value)}>
        <option value="checked">已签到</option><option value="pending">未签到</option>
      </select></label>
      {status === 'checked' && <label className="field">桌号<select value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="">全部桌位</option>{data.tables.map(table => <option value={table.id} key={table.id}>{label(table.id)}</option>)}
      </select></label>}
      <label className="field">搜索人员<input placeholder="姓名、人员 ID 或院系" value={query} onChange={event => setQuery(event.target.value)} /></label>
    </div>
    <p className="muted result-count">共 {matches.length} 人</p>
    <div className="table-scroll"><table><thead><tr><th>姓名 / 人员信息</th><th>桌号</th><th>签到时间（北京时间）</th><th>操作</th></tr></thead>
      <tbody>{matches.map(person => {
        const record = records.get(person.id);
        return <tr key={person.id}><td><strong>{person.name}</strong><small>{optionalInfo(person)}</small></td>
          <td>{record ? label(record.tableId) : '—'}</td>
          <td>{record ? receiptTime(record.checkedInAt) : '尚未签到'}</td><td>
            {record && <div className="row-actions"><button className="text-button" onClick={() => { setMove({ person, record }); setTarget(''); }}>换桌</button>
              <button className="text-button destructive" onClick={() => setUndo({ person, record })}>撤销签到</button></div>}
          </td></tr>;
      })}</tbody>
    </table>{!matches.length && <p className="empty-state">没有符合筛选条件的人员。</p>}</div>
    {move && <Dialog title={'换桌 · ' + move.person.name} onClose={() => setMove(undefined)} busy={busy}>
      <form onSubmit={async event => {
        event.preventDefault();
        if (await commit({ type: 'move', personId: move.person.id, tableId: target, expectedTableId: move.record.tableId }, '换桌已完成。')) setMove(undefined);
      }}>
        <p>当前桌位：{label(move.record.tableId)}</p>
        <label className="field">目标桌号<select value={target} required onChange={event => setTarget(event.target.value)}>
          <option value="">请选择目标桌</option>
          {data.tables.filter(table => table.id !== move.record.tableId).map(table => {
            const left = table.capacity - (occupied.get(table.id) ?? 0);
            return <option key={table.id} value={table.id} disabled={left === 0}>{label(table.id)} · {left ? '余 ' + left + ' 席' : '满员'}</option>;
          })}
        </select></label>
        <div className="form-actions"><button type="submit" className="button" disabled={busy || !target}>确认换桌</button></div>
      </form>
    </Dialog>}
    {undo && <Confirm title="撤销签到" description={'撤销 ' + undo.person.name + '（' + undo.person.id + '）在' + label(undo.record.tableId) + '的签到，并释放一席。'}
      busy={busy} onClose={() => setUndo(undefined)} onConfirm={async () => {
        if (await commit({ type: 'undo', personId: undo.person.id, expectedTableId: undo.record.tableId }, '签到已撤销。')) setUndo(undefined);
      }} />}
  </section>;
}
