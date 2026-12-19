/* Macht die App offline nutzbar. Nach JEDER Änderung VERSION hier und APP_VERSION in app.js hochzählen. */
const VERSION = 'stundenzettel-37';
const DATEIEN = ['./', 'index.html', 'app.js', 'pdf.js', 'abrechnung.js', 'tabelle.js', 'lohnsteuer.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(
  caches.open(VERSION).then(c => c.addAll(DATEIEN.map(d => new Request(d, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(async k => {
    const alte = k.filter(n => n.startsWith('stundenzettel-') && n !== VERSION);
    await Promise.all(alte.map(n => caches.delete(n)));
    await self.clients.claim();
    // Bis Version 8 konnte sich die App nicht selbst neu laden: einmalig von hier aus anstoßen
    if (alte.some(n => +n.split('-')[1] < 9)) for (const c of await self.clients.matchAll({ type: 'window' })) if (c.navigate) c.navigate(c.url).catch(() => {});
  })));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request, { ignoreSearch: true })).then(t => t || fetch(e.request)));
});
