import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { AppProviders } from './store.jsx';
import { initAnalytics, setupForegroundPush } from './firebase.js';
// Self-hosted professional typefaces (bundled locally, no CDN, no layout shift beyond swap).
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/fraunces/latin-600.css';
import '@fontsource/fraunces/latin-700.css';
import './styles.css';

// GA4 analytics (production builds only) + foreground push listener.
initAnalytics();
setupForegroundPush();

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AppProviders>
        <App />
      </AppProviders>
    </BrowserRouter>
  </React.StrictMode>
);

// PWA: register the service worker in production builds only.
if ('serviceWorker' in navigator && location.hostname !== 'localhost' && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}