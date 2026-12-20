import '@fontsource-variable/inter-tight/wght.css';
import '@fontsource-variable/jetbrains-mono/wght.css';
import '@fontsource/instrument-serif/400.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import './index.css';
import { boot } from './store/runtime';
import { App } from './ui/App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter future={{ v7_relativeSplatPath: true, v7_startTransition: true }}>
      <App />
    </HashRouter>
  </StrictMode>,
);

// Ask the browser not to clear our storage (calibration, model, settings) when space runs low.
void navigator.storage?.persist?.().catch(() => false);

// The models are 18 MB, so let the page and its fonts arrive first.
if (document.readyState === 'complete') void boot();
else window.addEventListener('load', () => void boot(), { once: true });
