import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { initTheme } from './lib/theme';
import './styles/tokens.css';
import './styles/base.css';

// Offline support: auto-update the service worker whenever a new build ships.
registerSW({ immediate: true });

// Sync the persisted theme preference into the DOM (pre-paint script in
// index.html already resolved the initial class before this runs).
initTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
