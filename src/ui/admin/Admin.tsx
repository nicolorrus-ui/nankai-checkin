import { useRef, useState } from 'react';
import type { Repository } from '../../data/repository';
import { DialogError, errorMessage, Notice, useSnapshot } from '../shared';
import People from './People';
import type { Commit } from './People';
import Tables from './Tables';
import Records from './Records';
import DataTools from './DataTools';
import Qr from './Qr';

const tabs = [['people', '人员名单'], ['tables', '桌位与布局'], ['records', '签到记录'],
  ['data', '导出、备份与日志'], ['qr', '查询二维码']] as const;
type Tab = (typeof tabs)[number][0];

export default function Admin({ repo }: { repo: Repository }) {
  const { data, error, refresh } = useSnapshot(repo);
  const [tab, setTab] = useState<Tab>('people');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [message, setMessage] = useState('');
  const lock = useRef(false);
  const commit: Commit = async (operation, success) => {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true); setFailure(''); setMessage('');
    try {
      await repo.execute(operation, '管理员');
      setMessage(success);
      return true;
    } catch (reason) {
      setFailure(errorMessage(reason));
      await refresh();
      return false;
    } finally {
      setBusy(false);
      lock.current = false;
    }
  };

  return <main className="page admin-page">
    <div className="page-heading">
      <div><p className="kicker">现场工作台</p><h1>管理后台</h1></div>
      <div className="mode-note"><span className="mode-dot" />演示模式<span className="mode-separator" />本地管理，未启用身份认证</div>
    </div>
    <nav className="admin-tabs" aria-label="管理功能">
      {tabs.map(([id, label]) => <button type="button" className={tab === id ? 'active' : ''} key={id}
        aria-pressed={tab === id} disabled={busy} onClick={() => { setTab(id); setMessage(''); setFailure(''); }}>{label}</button>)}
    </nav>
    {error && <div className="error-line"><Notice kind="error">{error}</Notice><button className="button secondary" onClick={refresh}>重试</button></div>}
    {failure && <Notice kind="error">{failure}</Notice>}
    {message && <Notice kind="success">{message}</Notice>}
    <DialogError.Provider value={failure}>
      {tab === 'qr' ? <Qr /> : data ? <>
        {tab === 'people' && <People data={data} commit={commit} busy={busy} />}
        {tab === 'tables' && <Tables data={data} commit={commit} busy={busy} />}
        {tab === 'records' && <Records data={data} commit={commit} busy={busy} />}
        {tab === 'data' && <DataTools data={data} repo={repo} commit={commit} busy={busy} />}
      </> : (!error && <p role="status">正在读取本地数据…</p>)}
    </DialogError.Provider>
  </main>;
}
