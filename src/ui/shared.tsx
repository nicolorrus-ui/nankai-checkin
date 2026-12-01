import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { DomainError } from '../domain/model';
import type { Snapshot } from '../domain/model';
import type { Repository } from '../data/repository';

export const errorMessage = (error: unknown, fallback = '本地数据操作失败，请检查浏览器存储权限后重试。') =>
  error instanceof DomainError ? error.message : fallback;

export function useSnapshot(repo: Repository) {
  const [data, setData] = useState<Snapshot>();
  const [error, setError] = useState('');
  const request = useRef(0);
  async function refresh() {
    const current = ++request.current;
    try {
      const latest = await repo.getSnapshot();
      if (current === request.current) { setData(latest); setError(''); }
    } catch (reason) {
      if (current === request.current) setError(errorMessage(reason));
    }
  }
  useEffect(() => {
    void refresh();
    const unsubscribe = repo.subscribe(() => void refresh());
    return () => { ++request.current; unsubscribe(); };
  }, [repo]);
  return { data, error, refresh };
}

export function Symbol({ type, size = 22 }: { type: 'seal' | 'check' | 'people' | 'seat' | 'full' | 'door' | 'qr' | 'map' | 'close' | 'search'; size?: number }) {
  const paths = {
    seal: <><path d="M4 10 12 5l8 5M6 11h12M7 12v6m5-6v6m5-6v6M4 19h16" /><path d="M12 3v1" /></>,
    check: <><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12 2.4 2.5 4.8-4.8" /></>,
    people: <><circle cx="10" cy="8" r="3" /><path d="M4 19v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m1-13a3 3 0 0 1 0 6m3 7v-2a4 4 0 0 0-2-3.5" /></>,
    seat: <><path d="M6 12V7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v5M6 17v3m12-3v3" /><rect x="4" y="12" width="16" height="5" rx="2" /></>,
    full: <><rect x="5" y="10" width="14" height="10" rx="2" /><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v2" /></>,
    door: <><path d="M5 20h14M7 20V5h10v15m-5-3v-7m-3 3 3-3 3 3" /></>,
    qr: <><path d="M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 0h3v3h3v3h-6zm6 0v1" /></>,
    map: <><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M8 8h8m-8 8h8m-6-4h4" /></>,
    close: <path d="m6 6 12 12M18 6 6 18" />,
    search: <><circle cx="10.5" cy="10.5" r="5.5" /><path d="m15 15 4 4" /></>,
  };
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{paths[type]}</svg>;
}

export const DialogError = createContext('');

export function Dialog({ title, children, onClose, busy = false }: {
  title: string; children: ReactNode; onClose: () => void; busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const failure = useContext(DialogError);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog ref={ref} className="dialog" aria-labelledby="dialog-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
    onClick={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="dialog-inner">
      <header className="dialog-heading"><h2 id="dialog-title">{title}</h2>
        <button type="button" className="icon-button" onClick={onClose} disabled={busy} aria-label="关闭"><Symbol type="close" /></button>
      </header>
      {failure && <Notice kind='error'>{failure}</Notice>}
      {children}
    </section>
  </dialog>;
}

export function Confirm({ title, description, busy, onClose, onConfirm }: {
  title: string; description: string; busy: boolean; onClose: () => void; onConfirm: () => void;
}) {
  const [step, setStep] = useState(false);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (step) onConfirm();
    else setStep(true);
  }
  return <Dialog title={title} onClose={onClose} busy={busy}>
    <form onSubmit={submit}>
      <p>{description}</p>
      {step && <p className="notice warning">请再次确认。操作提交后，本地变更将立即生效。</p>}
      <div className="form-actions"><button type="button" className="button secondary" onClick={onClose} disabled={busy}>取消</button>
        <button type="submit" className={'button ' + (step ? 'danger' : '')} disabled={busy}>{step ? '确认执行' : '继续'}</button></div>
    </form>
  </Dialog>;
}

export function Notice({ children, kind = 'info' }: { children: ReactNode; kind?: 'error' | 'success' | 'info' | 'warning' }) {
  return <p className={'notice ' + kind} role={kind === 'error' ? 'alert' : 'status'}>{children}</p>;
}

export const receiptTime = (at: string) => new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'short', timeStyle: 'medium', timeZone: 'Asia/Shanghai',
}).format(new Date(at));
