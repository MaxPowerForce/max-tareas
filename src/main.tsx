import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import './index.css';
import { lazy, Suspense } from 'react';

const App = import.meta.env.MODE.startsWith('cloudflare') || import.meta.env.VITE_CLOUD_PREVIEW === 'true'
  ? lazy(() => import('./CloudApp').then((m) => ({ default: m.CloudApp })))
  : lazy(() => import('./App').then((m) => ({ default: m.App })));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={<div className="center-screen"><div className="spinner" /></div>}>
      <App />
    </Suspense>
  </StrictMode>,
);
