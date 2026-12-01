import { useState } from 'react';
import type { FormEvent } from 'react';
import { downloadRows, readRoster, rosterHeaders } from '../../data/files';
import type { ImportPreview } from '../../data/files';
import type { Operation } from '../../data/repository';
import { optionalInfo, searchPeople, tableTitle } from '../../domain/model';
import type { Person, Snapshot } from '../../domain/model';
import { Confirm, Dialog, errorMessage, Notice } from '../shared';
import SeatAssignment from './SeatAssignment';
import type { Assignment } from './SeatAssignment';

export type Commit = (operation: Operation, message: string) => Promise<boolean>;
const empty = { id: '', name: '', year: '', department: '', note: '' };
const fields = [['id', '唯一 ID', 80], ['name', '姓名', 60], ['year', '毕业年份', 4], ['department', '院系', 100], ['note', '备注', 200]] as const;

export default function People({ data, commit, busy }: { data: Snapshot; commit: Commit; busy: boolean }) {
  const [query, setQuery] = useState('');
  const [preview, setPreview] = useState<ImportPreview>();
  const [failure, setFailure] = useState('');
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState<{ person: Person; create: boolean }>();
  const [remove, setRemove] = useState<Person>();
  const [assignment, setAssignment] = useState<Assignment>();
  const matches = query.trim() ? searchPeople(data.people, query) : data.people;
  const records = new Map(data.checkins.map(record => [record.personId, record]));
  const tables = new Map(data.tables.map(table => [table.id, table]));
  const existing = new Set(data.people.map(person => person.id));

  async function openFile(file: File) {
    setLoading(true); setPreview(undefined); setFailure('');
    try { setPreview(await readRoster(file)); }
    catch (error) { setFailure(errorMessage(error, '名单导入失败。')); }
    finally { setLoading(false); }
  }
  async function template(format: 'xlsx' | 'csv') {
    setFailure('');
    try { await downloadRows([rosterHeaders, ['DEMO-901', '示例校友', '2010', '示例学院', '可选']], '校友名单模板', format); }
    catch { setFailure('模板下载失败，请重试。'); }
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    const cleaned = { ...draft.person };
    for (const [key] of fields) cleaned[key] = cleaned[key].trim();
    if (await commit({ type: 'save-person', person: cleaned, create: draft.create }, '人员资料已保存。')) setDraft(undefined);
  }
  return <section className="panel">
    <div className="panel-heading"><div><h2>人员名单</h2><p>以唯一 ID 区分同名校友。导入按 ID 新增或更新资料，已有签到记录保留。</p></div></div>
    <div className="toolbar">
      <button className="button" onClick={() => setDraft({ person: empty, create: true })}>新增人员</button>
      <label className={'button secondary file-button' + (loading || busy ? ' disabled' : '')}>
        {loading ? '正在读取…' : '导入 Excel / CSV'}<input type="file" aria-label="导入 Excel 或 CSV" accept=".csv,.xlsx" disabled={loading || busy}
          onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void openFile(file); }} />
      </label>
      <button className="button secondary" onClick={() => void template('xlsx')}>下载 Excel 模板</button>
      <button className="button secondary" onClick={() => void template('csv')}>下载 CSV 模板</button>
    </div>
    {failure && <Notice kind="error">{failure}</Notice>}
    {preview && <div className="import-preview">
      <h3>导入预览</h3><p>{preview.people.length} 条通过校验，其中 {preview.people.filter(person => existing.has(person.id)).length} 条 ID 已存在。</p>
      {!!preview.issues.length && <div role="alert" className="import-errors"><strong>请修正以下问题后重新导入</strong><ul>{preview.issues.map(issue => <li key={issue}>{issue}</li>)}</ul></div>}
      {preview.people.length > 0 && <div className="table-scroll preview-scroll"><table><thead><tr>{rosterHeaders.map(header => <th key={header}>{header}</th>)}</tr></thead>
        <tbody>{preview.people.map(person => <tr key={person.id}>{fields.map(([key]) => <td key={key}>{person[key] || '—'}</td>)}</tr>)}</tbody>
      </table></div>}
      <div className="form-actions"><button className="button secondary" onClick={() => setPreview(undefined)} disabled={busy}>关闭预览</button>
        <button className="button" disabled={busy || !!preview.issues.length || !preview.people.length} onClick={async () => {
          if (await commit({ type: 'import', people: preview.people }, '名单已导入。')) setPreview(undefined);
        }}>确认导入</button></div>
    </div>}
    <label className="field inline-field">搜索名单<input placeholder="姓名、人员 ID 或院系" value={query} onChange={event => setQuery(event.target.value)} /></label>
    <p className="muted result-count">显示 {matches.length} / {data.people.length} 人</p>
    <div className="table-scroll"><table><thead><tr><th>姓名 / 人员信息</th><th>备注</th><th>状态</th><th>操作</th></tr></thead>
      <tbody>{matches.map(person => {
        const record = records.get(person.id);
        return <tr key={person.id}>
          <td><strong>{person.name}</strong><small>{optionalInfo(person)}</small></td><td>{person.note || '—'}</td>
          <td>{record ? <>已签到<small>{tableTitle(tables.get(record.tableId)?.label ?? record.tableId)}</small></> : '未签到'}</td>
          <td><div className="row-actions">
            <button className="text-button" onClick={() => setAssignment({ person, record })}>{record ? '换桌' : '分桌签到'}</button>
            <button className="text-button" onClick={() => setDraft({ person, create: false })} aria-label={'编辑 ' + person.id}>编辑</button>
            <button className="text-button destructive" onClick={() => setRemove(person)} aria-label={'删除 ' + person.id}>删除</button>
          </div></td>
        </tr>;
      })}</tbody>
    </table>{!matches.length && <p className="empty-state">没有匹配的人员。</p>}</div>
    {assignment && <SeatAssignment assignment={assignment} data={data} commit={commit} busy={busy} onClose={() => setAssignment(undefined)} />}
    {draft && <Dialog title={draft.create ? '新增人员' : '编辑人员资料'} onClose={() => setDraft(undefined)} busy={busy}>
      <form onSubmit={save}>
        {fields.map(([key, label, max]) => <label className="field" key={key}>{label}
          <input value={draft.person[key]} readOnly={key === 'id' && !draft.create} required={key === 'id' || key === 'name'}
            maxLength={max} inputMode={key === 'year' ? 'numeric' : 'text'} onChange={event => setDraft({ ...draft, person: { ...draft.person, [key]: event.target.value } })} />
        </label>)}
        <div className="form-actions"><button className="button" type="submit" disabled={busy}>保存人员</button></div>
      </form>
    </Dialog>}
    {remove && <Confirm title="删除人员" description={'删除 ' + remove.name + '（' + remove.id + '）的资料。已签到人员需先撤销签到。'}
      busy={busy} onClose={() => setRemove(undefined)} onConfirm={async () => {
        if (await commit({ type: 'delete-person', personId: remove.id }, '人员已删除。')) setRemove(undefined);
      }} />}
  </section>;
}
