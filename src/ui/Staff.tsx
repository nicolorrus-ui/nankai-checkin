import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import type { Repository } from '../data/repository';
import { optionalInfo, searchPeople, statistics, tableTitle } from '../domain/model';
import type { RoundTable, Snapshot } from '../domain/model';
import { Hall, HallHeading, Legend } from './Hall';
import { Dialog, errorMessage, Notice, Symbol, useSnapshot } from './shared';

const tiles = [
  { label: '已签到人数', key: 'checked', icon: 'check', tone: 'purple', unit: '人' },
  { label: '未签到人数', key: 'unchecked', icon: 'people', tone: 'neutral', unit: '人' },
  { label: '总剩余座位', key: 'remaining', icon: 'seat', tone: 'green', unit: '席' },
  { label: '已满桌数量', key: 'full', icon: 'full', tone: 'orange', unit: '桌' },
] as const;

function Registration({ data, table, repo, actor, onClose, onSuccess, onConflict }: {
  data: Snapshot; table: RoundTable; repo: Repository; actor: string; onClose: () => void;
  onSuccess: (message: string) => void; onConflict: () => Promise<void>;
}) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const records = useMemo(() => new Map(data.checkins.map(record => [record.personId, record])), [data.checkins]);
  const attendees = data.people.filter(person => records.get(person.id)?.tableId === table.id);
  const free = table.capacity - attendees.length;
  const matches = searchPeople(data.people, query);
  const eligible = selected && !records.has(selected);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!selected || busy) return;
    const person = data.people.find(item => item.id === selected);
    setBusy(true);
    setFailure('');
    try {
      await repo.execute({ type: 'check-in', personId: selected, tableId: table.id }, actor);
      onSuccess((person?.name ?? selected) + '已签到，已登记至' + tableTitle(table.label) + '。');
    } catch (error) {
      setFailure(errorMessage(error));
      await onConflict();
    } finally {
      setBusy(false);
    }
  }

  return <Dialog title={tableTitle(table.label) + ' · 签到登记'} onClose={onClose} busy={busy}>
    <p className="registration-summary">已登记 <strong>{attendees.length}/{table.capacity}</strong> 人 <span>剩余 <strong>{free}</strong> 席</span></p>
    <details className="roster" open={free === 0 ? true : undefined}>
      <summary>已登记人员名单（{attendees.length} 人）</summary>
      {attendees.length ? <ul>{attendees.map(person => <li key={person.id}>{person.name}<small>{optionalInfo(person)}</small></li>)}</ul> :
        <p className="muted">本桌还没有登记人员。</p>}
    </details>
    {failure && <Notice kind="error">{failure}</Notice>}
    {free === 0 ? <>
      <Notice kind="warning">本桌已满员，可查看已登记人员名单。</Notice>
      <div className="form-actions"><button className="button" onClick={onClose}>返回桌位图</button></div>
    </> : <form onSubmit={submit}>
      <label className="field">搜索校友姓名<span className="search-input"><Symbol type="search" size={19} />
        <input placeholder="输入姓名、部分姓名或人员 ID" value={query} autoFocus autoComplete="off"
          onChange={event => { setQuery(event.target.value); setSelected(''); setFailure(''); }} disabled={busy} />
      </span></label>
      {query.trim() && <div className="suggestions" aria-label="名单匹配结果">
        {!matches.length && <p className="muted">未匹配到名单中的人员。</p>}
        {matches.slice(0, 50).map(person => {
          const record = records.get(person.id);
          const assigned = data.tables.find(item => item.id === record?.tableId);
          return <label key={person.id} className={'person-option' + (selected === person.id ? ' picked' : '')}>
            <input type="radio" name="person" value={person.id} checked={selected === person.id}
              onChange={() => setSelected(person.id)} disabled={!!record || busy} />
            <span><strong>{person.name}</strong><small>{optionalInfo(person)}</small></span>
            {record && <span className="already">已签到 · {tableTitle(assigned?.label ?? record.tableId)}</span>}
          </label>;
        })}
        {matches.length > 50 && <p className="muted">显示前 50 条，请继续输入以缩小范围。</p>}
      </div>}
      <div className="form-actions"><button type="button" className="button secondary" onClick={onClose} disabled={busy}>取消</button>
        <button className="button" type="submit" disabled={!eligible || busy}>{busy ? '正在登记…' : '确认签到'}</button>
      </div>
    </form>}
  </Dialog>;
}

export default function Staff({ repo, tablet }: { repo: Repository; tablet: string }) {
  const { data, error, refresh } = useSnapshot(repo);
  const [selected, setSelected] = useState('');
  const [message, setMessage] = useState('');
  const values = useMemo(() => data ? statistics(data) : undefined, [data]);
  const pick = useCallback((id: string) => { setSelected(id); setMessage(''); }, []);
  const table = data?.tables.find(item => item.id === selected);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 5500);
    return () => clearTimeout(timer);
  }, [message]);
  const actor = tablet ? '签到平板' + tablet : '工作人员';
  return <main className="page staff-page">
    <div className="page-heading">
      <div><p className="kicker">{tablet ? actor : '工作人员入口'}</p><h1>签到选桌系统</h1></div>
      <div className="mode-note"><span className="mode-dot" />演示模式<span className="mode-separator" />本浏览器内共享数据</div>
    </div>
    {error && <div className="error-line"><Notice kind="error">{error}</Notice><button className="button secondary" onClick={refresh}>重试</button></div>}
    {!data || !values ? (!error && <p role="status">正在读取签到数据…</p>) : <>
      <section className="stats" aria-label="全场签到统计">
        {tiles.map(tile => <article key={tile.key} className="stat">
          <span className={'stat-icon ' + tile.tone}><Symbol type={tile.icon} /></span>
          <div><p>{tile.label}</p><strong data-testid={tile.key}>{values[tile.key]}</strong><span className="stat-unit">{tile.unit}</span></div>
        </article>)}
      </section>
      <section className="hall-card">
        <header className="hall-heading"><div className="hall-title"><HallHeading /></div><Legend /></header>
        {data.tables.length ? <Hall tables={data.tables} layout={data.layout} occupied={values.occupied} selected={selected} onSelect={pick} /> :
          <p className="empty-state">当前没有桌位。请在管理后台添加圆桌或初始化演示数据。</p>}
        <footer className="hall-footer"><span><Symbol type="seat" size={15} />圆桌外圈显示已占用的席位比例</span><span>{data.tables.length} 张圆桌</span></footer>
      </section>
      <section className="demo-bar" aria-label="演示入口">
        <div><strong>平板演示</strong><span>在同一浏览器打开多个标签页体验联动。</span></div>
        <div className="demo-links">{['A', 'B', 'C'].map(id => <a className="button secondary small" key={id}
          href={'#/staff?tablet=' + id} target="_blank" rel="noopener">签到平板{id}</a>)}
          <a className="button secondary small" href="#/lab">并发测试</a></div>
      </section>
      {table && <Registration data={data} table={table} repo={repo} actor={actor} onClose={() => setSelected('')}
        onConflict={refresh} onSuccess={result => { setSelected(''); setMessage(result); }}/>}
    </>}
    {message && <div className="toast"><Notice kind="success">{message}</Notice></div>}
  </main>;
}
