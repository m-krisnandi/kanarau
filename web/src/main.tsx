import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

// Remove private responses stored by the retired runtime API cache.
if (typeof window !== 'undefined' && 'caches' in window) {
  void window.caches.delete('api-cache').catch(() => {});
}

// Auto-recover from stale chunks after a new deployment
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    const lastReload = Number(sessionStorage.getItem('last_chunk_reload') || 0);
    if (Date.now() - lastReload > 8000) {
      sessionStorage.setItem('last_chunk_reload', String(Date.now()));
      window.location.reload();
    }
  });
}

// When a new service worker takes over (skipWaiting + clientsClaim), reload once so an open
// tab or installed PWA does not keep running the previous build until the user reopens it.
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    window.location.reload();
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

