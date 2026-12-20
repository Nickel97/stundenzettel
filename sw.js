/* Macht die App offline nutzbar. Nach JEDER Änderung VERSION hier und APP_VERSION in app.js hochzählen. */
const VERSION = 'stundenzettel-40';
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
// Montags-Mitteilung: Der Anstoß kommt von GitHub (ohne Inhalt). Was offen ist, steht nur auf dem Gerät (Cache „sz-status“, von der App geschrieben).
const TAG = 864e5;
async function erinnere() {
  let l = [], tacho = null;
  try { const r = await (await caches.open('sz-status')).match('status'); if (r) { const j = await r.json(); l = j.zettel || []; tacho = Number.isInteger(j.tacho) ? j.tacho : null; } } catch (e) {}
  const d = new Date(), t = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()), mo = t - ((new Date(t).getUTCDay() + 6) % 7) * TAG, offen = l.filter(z => z.mo < mo);
  const kw = m => { const j = Date.UTC(new Date(m + 3 * TAG).getUTCFullYear(), 0, 4); return 1 + Math.round((m - (j - ((new Date(j).getUTCDay() + 6) % 7) * TAG)) / (7 * TAG)); };
  const wochen = [...new Set(offen.map(z => z.mo))].sort((a, b) => a - b).map(m => 'KW ' + kw(m));
  const km = tacho !== null && t - tacho >= 6 * TAG; // Dienstwagen: letzter Tachostand älter als knapp eine Woche
  if (self.navigator.setAppBadge) (offen.length ? self.navigator.setAppBadge(offen.length) : self.navigator.clearAppBadge()).catch(() => {});
  return self.registration.showNotification(offen.length ? (offen.length === 1 ? '1 Stundenzettel ist noch offen' : offen.length + ' Stundenzettel sind noch offen') : km ? 'Tachostand eintragen' : 'Alles erledigt', {
    body: offen.length ? `Noch nicht verschickt: ${wochen.join(', ')}. Tippe hier, um sie abzuschließen.${km ? ' Trag auch deinen Tachostand ein.' : ''}` : km ? 'Alle Stundenzettel sind erledigt. Trag noch deinen aktuellen Tachostand ein.' : 'Alle Stundenzettel sind verschickt oder abgegeben.',
    icon: 'icon-192.png', tag: 'montag' });
}
self.addEventListener('push', e => e.waitUntil(erinnere()));
self.addEventListener('message', e => { if (e.data && e.data.art === 'probe') e.waitUntil(erinnere()); });
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => l.length ? l[0].focus() : self.clients.openWindow('./')));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request, { ignoreSearch: true })).then(t => t || fetch(e.request)));
});
