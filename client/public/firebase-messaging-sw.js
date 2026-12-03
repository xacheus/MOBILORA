/* MOVENTRA — FCM messaging service worker (background push).
   Kept separate from the PWA shell sw.js: FCM registers it under
   /firebase-cloud-messaging-push-scope. Compat SDK from gstatic,
   version pinned to the installed firebase npm release. */
importScripts('https://www.gstatic.com/firebasejs/13.4.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyDL6LYh8DzRBNf7vn--i3rLAf96vPkkWVI',
  authDomain: 'mobilora0.firebaseapp.com',
  projectId: 'mobilora0',
  storageBucket: 'mobilora0.firebasestorage.app',
  messagingSenderId: '638662678376',
  appId: '1:638662678376:web:229d4aa4f0dce6075ba8dd',
  measurementId: 'G-8PF3TYEFYV'
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const title = (payload.notification && payload.notification.title) || (payload.data && payload.data.title) || 'MOVENTRA';
  const body = (payload.notification && payload.notification.body) || (payload.data && payload.data.body) || '';
  const link = (payload.data && payload.data.link) || '/';
  self.registration.showNotification(title, {
    body,
    icon: '/icon.svg',
    badge: '/icon.svg',
    data: { link }
  });
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const link = (event.notification.data && event.notification.data.link) || '/';
  event.waitUntil(self.clients.openWindow(link));
});