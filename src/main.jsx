import React, { Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import './styles.css';

const IS_OVERLAY = window.location.hash === '#overlay';

// Clean code-split: `#overlay` NEVER downloads or parses any desktop UI tabs!
const RootApp = IS_OVERLAY
  ? React.lazy(() => import('./OverlayRoot'))
  : React.lazy(() => import('./App'));

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Suspense fallback={null}>
      <RootApp />
    </Suspense>
  </React.StrictMode>
);
