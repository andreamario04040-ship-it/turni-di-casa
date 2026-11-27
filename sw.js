/* Service worker: fa funzionare l'app offline e riceve le notifiche push serali. */

/* La versione viene sostituita a ogni pubblicazione dal workflow pages.yml.
   Cambiando, cambia il contenuto di questo file: il browser se ne accorge,
   installa il nuovo service worker e butta la cache vecchia. */
const VERSIONE = '__VERSIONE__';
const CACHE = 'turni-' + VERSIONE;
const GUSCIO = [
  './',
  './index.html',
  './engine.js',
  './app.js',
  './db-firebase.js',
  './firebase-config.js',
  './manifest.webmanifest',
  './version.json',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(GUSCIO)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

/* Rete prima, cache come rete di scorta: l'app è sempre aggiornata quando c'è
   campo e si apre lo stesso quando non ce n'è.
   `cache: 'reload'` salta la cache HTTP del browser: senza, GitHub Pages
   servirebbe i file vecchi fino a dieci minuti dopo una pubblicazione.
   I dati di Firestore non passano di qui: li gestisce la sua cache. */
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  e.respondWith(
    fetch(req.url, { cache: 'reload', credentials: 'same-origin' })
      .then(res => {
        if (res && res.ok) {
          const copia = res.clone();
          caches.open(CACHE).then(c => c.put(req, copia)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then(r => r || caches.match('./index.html')))
  );
});

self.addEventListener('push', e => {
  let d = { title: 'Turni di Casa', body: 'Guarda cosa ti tocca oggi.' };
  try { if (e.data) d = Object.assign(d, e.data.json()); } catch (err) { try { d.body = e.data.text(); } catch (e2) {} }
  e.waitUntil(self.registration.showNotification(d.title, {
    body: d.body,
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    tag: 'turni-promemoria',
    data: { url: d.url || './' }
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const dest = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(lista => {
      for (const c of lista) { if ('focus' in c) return c.focus(); }
      if (self.clients.openWindow) return self.clients.openWindow(dest);
    })
  );
});
