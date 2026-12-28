import React, { Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import './styles.css';
import './styles/v31-rewrite.css';
import AppErrorBoundary from './components/AppErrorBoundary';

const IS_OVERLAY = window.location.hash === '#overlay';
if (IS_OVERLAY && typeof document !== 'undefined') {
  document.documentElement.classList.add('overlay-mode');
  document.body?.classList.add('overlay-mode');
}

if (typeof window !== 'undefined') {
  window.addEventListener('error', (ev) => {
    console.error('[ChaosHub] window.error:', ev.message || ev.error, ev.filename, ev.lineno);
  });
  window.addEventListener('unhandledrejection', (ev) => {
    console.error('[ChaosHub] unhandledrejection:', ev.reason);
  });
}

// Clean code-split: `#overlay` NEVER downloads or parses any desktop UI tabs!
const RootApp = IS_OVERLAY
  ? React.lazy(() => import('./OverlayRoot'))
  : React.lazy(() => import('./App'));

const bootFallback = IS_OVERLAY ? null : (
  <div
    style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: '#14171e',
      color: '#a7adba',
      fontSize: 13,
      fontWeight: 600,
      fontFamily: 'Segoe UI, sans-serif'
    }}
  >
    Ładowanie ChaosHub...
  </div>
);

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <Suspense fallback={bootFallback}>
        <RootApp />
      </Suspense>
    </AppErrorBoundary>
  </React.StrictMode>
);
