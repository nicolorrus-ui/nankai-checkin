import { useState } from 'react';
import { runScenario, scenarios } from '../data/concurrency';
import type { Scenario } from '../data/concurrency';
import { errorMessage, Notice } from './shared';

export default function Lab() {
  const [busy, setBusy] = useState<Scenario>();
  const [result, setResult] = useState<Awaited<ReturnType<typeof runScenario>>>();
  const [scenario, setScenario] = useState<Scenario>();
  const [error, setError] = useState('');
  async function run(key: Scenario) {
    setBusy(key); setResult(undefined); setError(''); setScenario(key);
    try { setResult(await runScenario(key)); } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(undefined); }
  }
  return <main className="page lab-page">
    <div className="page-heading"><div><p className="kicker">平板演示</p><h1>并发事务测试</h1></div><a className="button secondary" href="#/staff">返回签到选桌</a></div>
    <section className="panel">
      <p>每个场景在独立的 IndexedDB 测试库中开启两个连接，同时提交操作并核对最终记录。工作人员的演示数据可继续使用。</p>
      <div className="toolbar">{(Object.entries(scenarios) as [Scenario, string][]).map(([key, label]) =>
        <button className="button secondary" type="button" onClick={() => void run(key)} disabled={!!busy} key={key}>{label}</button>)}</div>
      {busy && <Notice>正在执行真实数据库事务…</Notice>}
      {error && <Notice kind="error">{error}</Notice>}
      {result && scenario && <div className="lab-result"><h2>{scenarios[scenario]}</h2>
        {result.results.map(item => <p key={item.actor}><strong>{item.actor}</strong> · {item.message}</p>)}
        <Notice kind="success">{result.summary}</Notice></div>}
    </section>
  </main>;
}
