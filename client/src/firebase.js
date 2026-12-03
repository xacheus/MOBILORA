/* ============================================================
   MOBILORA — Firebase web integration (GA4 analytics + FCM web push)

   NOTE ON SECRETS: Firebase *web* API keys (apiKey / appId /
   messagingSenderId) are public identifiers by design — Google's own
   docs embed them in client source. They do NOT grant access to data;
   protect that with Firebase Security Rules and App Check instead.
   Server-side sending uses a service-account key that lives ONLY on
   the API host (FCM_SERVICE_ACCOUNT env var) and is never bundled here.

   The SDK is loaded lazily (dynamic imports) so the initial PWA bundle
   stays small; push/analytics degrade to in-app notifications when
   unconfigured or unsupported.
   ============================================================ */
import { apiUrl } from './api.js';

export const firebaseConfig = {
  apiKey: 'AIzaSyDL6LYh8DzRBNf7vn--i3rLAf96vPkkWVI',
  authDomain: 'mobilora0.firebaseapp.com',
  projectId: 'mobilora0',
  storageBucket: 'mobilora0.firebasestorage.app',
  messagingSenderId: '638662678376',
  appId: '1:638662678376:web:229d4aa4f0dce6075ba8dd',
  measurementId: 'G-8PF3TYEFYV'
};

/** Web Push certificate (Firebase console → Project settings → Cloud Messaging).
 *  Without it the browser cannot subscribe to FCM web push. */
export const VAPID_KEY = import.meta.env.VITE_FIREBASE_VAPID_KEY || '';

export const PUSH_TOKEN_KEY = 'mobilora_push_token';

let appPromise = null;
const getApp = () => (appPromise ||= import('firebase/app').then((m) => m.initializeApp(firebaseConfig)));

/* ---------------- Analytics (GA4) ---------------- */
export async function initAnalytics() {
  if (!import.meta.env.PROD) return null;           // never pollute GA in dev
  try {
    const mod = await import('firebase/analytics');
    if (!(await mod.isSupported())) return null;
    return mod.getAnalytics(await getApp());
  } catch {
    return null;
  }
}

/* ---------------- Foreground push listener ---------------- */
let foregroundBound = false;
export async function setupForegroundPush() {
  if (foregroundBound) return;
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    const { isSupported, getMessaging, onMessage } = await import('firebase/messaging');
    if (!(await isSupported())) return;
    const messaging = getMessaging(await getApp());
    onMessage(messaging, (payload) => {
      const title = payload?.notification?.title || payload?.data?.title || 'MOBILORA';
      const body = payload?.notification?.body || payload?.data?.body || '';
      window.dispatchEvent(new CustomEvent('mobilora:push', { detail: { title, body } }));
    });
    foregroundBound = true;
  } catch { /* degrade silently */ }
}

/* ---------------- Opt-in + token registration ---------------- */
export async function enablePush() {
  try {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('Notification' in window))
      return { ok: false, reason: 'This browser does not support web push.' };
    const { isSupported } = await import('firebase/messaging');
    if (!(await isSupported()))
      return { ok: false, reason: 'Web push is not supported in this browser/context.' };
    if (!VAPID_KEY)
      return { ok: false, reason: 'Push is not configured yet (VITE_FIREBASE_VAPID_KEY missing). In-app notifications still work.' };

    const permission = await Notification.requestPermission();
    if (permission !== 'granted')
      return { ok: false, reason: 'Notification permission was denied for this site.' };

    const { getMessaging, getToken } = await import('firebase/messaging');
    const messaging = getMessaging(await getApp());
    const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
    await navigator.serviceWorker.ready;
    const token = await getToken(messaging, { vapidKey: VAPID_KEY, serviceWorkerRegistration: registration });
    if (!token) return { ok: false, reason: 'FCM did not return a token (check the VAPID key).' };

    await fetch(apiUrl('/api/notifications/push-token'), {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token })
    });
    await setupForegroundPush();
    return { ok: true, token };
  } catch (e) {
    return { ok: false, reason: e.message || 'Push registration failed.' };
  }
}

export async function disablePush() {
  const token = localStorage.getItem(PUSH_TOKEN_KEY);
  localStorage.removeItem(PUSH_TOKEN_KEY);
  if (token) {
    await fetch(apiUrl('/api/notifications/push-token'), {
      method: 'DELETE',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token })
    }).catch(() => {});
  }
  return true;
}