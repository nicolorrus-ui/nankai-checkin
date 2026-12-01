import { lazy, StrictMode, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { repository } from './data/indexedDb';
import { QUERY_FILE } from './data/queryUrl';
import { EVENT } from './domain/model';
import { Symbol } from './ui/shared';
import Staff from './ui/Staff';
import './style.css';

const Admin = lazy(() => import('./ui/admin/Admin'));
const Lab = lazy(() => import('./ui/Lab'));

function route() {
  const [path, search] = location.hash.replace(/^#\/?/, '').split('?');
  const tablet = new URLSearchParams(search).get('tablet') ?? '';
  return { path: ['staff', 'query', 'admin', 'lab'].includes(path) ? path : 'staff', tablet: /^[ABC]$/.test(tablet) ? tablet : '' };
}

const queryHref = './' + QUERY_FILE;

function App() {
  const [current, setCurrent] = useState(route);
  useEffect(() => {
    const change = () => {
      const next = route();
      if (next.path === 'query') { location.replace(queryHref); return; }
      setCurrent(next);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  return <>
    <header className="topbar">
      <div className="topbar-inner">
        <a className="brand" href="#/staff">
          <span className="seal"><Symbol type="seal" size={25} /></span><span>{EVENT}</span>
        </a>
        <nav aria-label="主导航">
          <a href="#/staff" aria-current={current.path === 'staff' ? 'page' : undefined}>签到选桌</a>
          <a href={queryHref}>桌号查询</a>
          <a href="#/admin" aria-current={current.path === 'admin' ? 'page' : undefined}>管理后台</a>
        </nav>
      </div>
    </header>
    <Suspense fallback={<p className="page" role="status">正在加载页面…</p>}>
      {current.path === 'staff' && <Staff key={current.tablet} repo={repository} tablet={current.tablet} />}
      {current.path === 'admin' && <Admin repo={repository} />}
      {current.path === 'lab' && <Lab />}
    </Suspense>
  </>;
}

// Preserve the original address for already printed query QR codes.
if (route().path === 'query') {
  location.replace(queryHref);
} else {
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
}
