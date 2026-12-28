/// <reference types="vite/client" />
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles/tokens.css';
import './styles/app.css';

// Register offline-first PWA Service Worker ONLY in production web builds.
// In local dev mode, unregister any previously registered SW & clear stale shell caches
// so Vite HMR and lazy-loaded chunks (like 3D Anatomy) never serve stale files.
if ('serviceWorker' in navigator && !window.location.protocol.startsWith('capacitor')) {
  if (import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    });
  } else {
    navigator.serviceWorker
      .getRegistrations()
      .then(async (regs) => {
        if (regs.length === 0) return;
        await Promise.all(regs.map((r) => r.unregister()));
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(
            keys
              .filter((k) => k.startsWith('evidfit-shell'))
              .map((k) => caches.delete(k))
          );
        }
        // Reload once cleanly if a stale SW was controlling this dev tab
        if (!sessionStorage.getItem('evidfit-sw-dev-cleaned')) {
          sessionStorage.setItem('evidfit-sw-dev-cleaned', '1');
          window.location.reload();
        }
      })
      .catch(() => undefined);
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
