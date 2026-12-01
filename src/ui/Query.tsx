import { useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { Repository } from '../data/repository';
import { initialData } from '../domain/demo';
import { EVENT, lookup, tableTitle } from '../domain/model';
import type { Lookup } from '../domain/model';
import { Hall } from './Hall';
import { errorMessage, Notice, Symbol } from './shared';

export default function Query({ repo }: { repo: Repository }) {
  const [name, setName] = useState('');
  const [verification, setVerification] = useState('');
  const [result, setResult] = useState<Lookup>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState(false);
  const [map, setMap] = useState(false);
  const sample = useMemo(() => demo ? initialData('example') : undefined, [demo]);
  const generation = useRef(0);
  const nameInput = useRef<HTMLInputElement>(null);
  const needsVerification = result?.status === 'verify' || result?.status === 'verification-failed';

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !name.trim()) return;
    const request = ++generation.current;
    setBusy(true); setError(''); setMap(false);
    try {
      const found = sample ? lookup(sample, name, verification) : await repo.lookup(name, verification);
      if (generation.current === request) setResult(found);
    } catch (reason) {
      if (generation.current === request) { setResult(undefined); setError(errorMessage(reason)); }
    } finally {
      if (generation.current === request) setBusy(false);
    }
  }

  function toggleDemo() {
    ++generation.current;
    setDemo(!demo);
    setName(demo ? '' : '王若宁');
    setVerification(''); setResult(undefined); setError(''); setBusy(false); setMap(false);
    nameInput.current?.focus();
  }

  return <main className="query-page">
    <section className="query-card">
      <span className="query-icon"><Symbol type="seat" size={28} /></span>
      <p className="kicker">{EVENT}</p><h1>桌号查询</h1>
      <p className="query-intro">输入报名时使用的姓名，查询现场签到桌号。</p>
      {demo && <Notice>当前使用固定虚构示例。可查询王若宁，或用「王明」和「DEMO-001」体验重名核验。</Notice>}
      <form onSubmit={submit}>
        <label className="field">姓名<input ref={nameInput} placeholder="请输入姓名" value={name} maxLength={60} required
          autoComplete="off" onChange={event => {
            ++generation.current; setBusy(false);
            setName(event.target.value); setResult(undefined); setVerification(''); setError('');
          }} /></label>
        {needsVerification && <label className="field">辅助核验信息
          <input autoFocus value={verification} maxLength={120} placeholder="人员 ID、毕业年份或院系" required
            onChange={event => setVerification(event.target.value)} />
          <small>优先输入人员 ID。如年份与院系均已登记，也可输入「年份 空格 院系」。</small>
        </label>}
        <button className="button wide" type="submit" disabled={busy}>{busy ? '正在查询…' : '查询'}</button>
      </form>
      {error && <Notice kind="error">{error}</Notice>}
      {result?.status === 'not-found' && <Notice kind="warning">未查询到相关信息，请联系现场工作人员。</Notice>}
      {result?.status === 'pending' && <Notice kind="warning">{result.name} · 未签到<br />您尚未完成签到登记，请前往签到处。</Notice>}
      {result?.status === 'verify' && <Notice kind="warning">名单中存在同名人员，请填写辅助核验信息。</Notice>}
      {result?.status === 'verification-failed' && <Notice kind="warning">核验信息无法匹配唯一人员，请核对后重试或联系工作人员。</Notice>}
      {result?.status === 'checked' && <section className="query-result" aria-live="polite">
        <div><span>{result.name} · 已签到</span><strong>{tableTitle(result.table.label)}</strong></div>
        <button type="button" className="button secondary small" onClick={() => setMap(!map)}>{map ? '收起桌位图' : '查看桌位位置'}</button>
        {map && <Hall tables={result.tables} layout={result.layout} selected={result.table.id} compact />}
      </section>}
    </section>
    <div className="query-footnote"><p>演示版查询本浏览器的数据。其他设备的签到记录不会同步到此处。</p>
      <button className="text-button" type="button" onClick={toggleDemo}>{demo ? '返回本机查询' : '体验固定示例'}</button></div>
  </main>;
}
