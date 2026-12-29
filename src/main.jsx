import React, { Suspense, useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import './styles.css';
import './styles/v31-rewrite.css';
import './styles/design-tokens.css';
import './styles/tailwind.css';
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

function dismissPreBootLoader() {
  const el = typeof document !== 'undefined' ? document.getElementById('pre-boot-loader') : null;
  if (!el) return;
  el.classList.add('is-done');
  setTimeout(() => el.remove(), 180);
}

const RootApp = IS_OVERLAY
  ? React.lazy(() => import('./OverlayRoot'))
  : React.lazy(() => import('./App'));

function MountedNotifier({ children }) {
  useEffect(() => {
    dismissPreBootLoader();
  }, []);
  return children;
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <Suspense fallback={null}>
        <MountedNotifier>
          <RootApp />
        </MountedNotifier>
      </Suspense>
    </AppErrorBoundary>
  </React.StrictMode>
);
