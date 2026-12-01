import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { repository } from './data/indexedDb';
import { EVENT } from './domain/model';
import Query from './ui/Query';
import { Symbol } from './ui/shared';
import './style.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <header className="topbar query-topbar">
      <div className="topbar-inner">
        <div className="brand">
          <span className="seal"><Symbol type="seal" size={25} /></span><span>{EVENT}</span>
        </div>
      </div>
    </header>
    <Query repo={repository} />
  </StrictMode>,
);
