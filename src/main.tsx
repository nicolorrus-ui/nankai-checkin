import { lazy, StrictMode, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { repository } from './data/indexedDb';
import { EVENT } from './domain/model';
import { Symbol } from './ui/shared';
import Staff from './ui/Staff';
import './style.css';

const Admin = lazy(() => import('./ui/admin/Admin'));
const Query = lazy(() => import('./ui/Query'));
const Lab = lazy(() => import('./ui/Lab'));
const pages = [['staff', '签到选桌'], ['query', '桌号查询'], ['admin', '管理后台']] as const;

function route() {
  const [path, search] = location.hash.replace(/^#\/?/, '').split('?');
  const tablet = new URLSearchParams(search).get('tablet') ?? '';
  return { path: ['staff', 'query', 'admin', 'lab'].includes(path) ? path : 'staff', tablet: /^[ABC]$/.test(tablet) ? tablet : '' };
}

function App() {
  const [current, setCurrent] = useState(route);
  useEffect(() => {
    const change = () => { setCurrent(route()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  return <>
    <header className={'topbar' + (current.path === 'query' ? ' query-topbar' : '')}>
      <div className="topbar-inner">
        <a className="brand" href={current.path === 'query' ? '#/query' : '#/staff'}>
          <span className="seal"><Symbol type="seal" size={25} /></span><span>{EVENT}</span>
        </a>
        {current.path !== 'query' && <nav aria-label="主导航">
          {pages.map(([path, label]) => <a key={path} href={'#/' + path}
            aria-current={current.path === path ? 'page' : undefined}>{label}</a>)}
        </nav>}
      </div>
    </header>
    <Suspense fallback={<p className="page" role="status">正在加载页面…</p>}>
      {current.path === 'staff' && <Staff key={current.tablet} repo={repository} tablet={current.tablet} />}
      {current.path === 'admin' && <Admin repo={repository} />}
      {current.path === 'query' && <Query repo={repository} />}
      {current.path === 'lab' && <Lab />}
    </Suspense>
  </>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
