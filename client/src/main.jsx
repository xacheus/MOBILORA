import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { AppProviders } from './store.jsx';
import { initAnalytics, setupForegroundPush } from './firebase.js';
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