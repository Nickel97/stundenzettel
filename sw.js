/* Macht die App offline nutzbar. Nach JEDER Änderung VERSION hier und APP_VERSION in app.js hochzählen. */
const VERSION = 'stundenzettel-67';
const DATEIEN = ['./', 'index.html', 'stil.css', 'Nunito.woff2', 'Nunito-ext.woff2', 'app.js', 'pdf.js', 'abrechnung.js', 'tabelle.js', 'lohnsteuer.js', 'beitragswerte.js', 'dienstplan.js', 'planfoto.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(
  caches.open(VERSION).then(c => c.addAll(DATEIEN.map(d => new Request(d, { cache: 'reload' }))))
    .then(vorrat).then(() => self.skipWaiting())));
// Die PDF-Vorschau ist groß und ändert sich nie: eigener Vorrat, wird nur einmal geladen. Klappt das nicht, lädt sie die App beim ersten Öffnen
const PDFWERK = 'pdfjs-4', PDFDATEIEN = ['pdfjs-4.js', 'pdfjs-4-worker.js'];
const LESEWERK = 'leser-7', LESEDATEIEN = ['leser-7.js', 'leser-7-worker.js', 'leser-7-kern.js', 'deu.traineddata.gz'];
const vorrat = () => caches.open(PDFWERK).then(async c => { for (const d of PDFDATEIEN) if (!await c.match(d)) await c.add(d); }).catch(() => {});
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
  let l = [], tacho = null, wagen = null;
  try { const r = await (await caches.open('sz-status')).match('status'); if (r) { const j = await r.json(); l = j.zettel || []; tacho = Number.isInteger(j.tacho) ? j.tacho : null; wagen = j.km && Number.isFinite(j.km.p) ? j.km : null; } } catch (e) {}
  const d = new Date(), t = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()), mo = t - ((new Date(t).getUTCDay() + 6) % 7) * TAG, offen = l.filter(z => z.mo < mo);
  const kw = m => { const j = Date.UTC(new Date(m + 3 * TAG).getUTCFullYear(), 0, 4); return 1 + Math.round((m - (j - ((new Date(j).getUTCDay() + 6) % 7) * TAG)) / (7 * TAG)); };
  const wochen = [...new Set(offen.map(z => z.mo))].sort((a, b) => a - b).map(m => 'KW ' + kw(m));
  // Dienstwagen: letzter Tachostand älter als knapp eine Woche, oder heute ist Monatsende und heute noch keiner eingetragen
  const ende = tacho !== null && new Date(t + TAG).getUTCDate() === 1 && tacho < t, km = tacho !== null && (ende || t - tacho >= 6 * TAG);
  if (self.navigator.setAppBadge) (offen.length ? self.navigator.setAppBadge(offen.length) : self.navigator.clearAppBadge()).catch(() => {});
  return self.registration.showNotification(offen.length ? (offen.length === 1 ? '1 Stundenzettel ist noch offen' : offen.length + ' Stundenzettel sind noch offen') : ende ? 'Monatsende: Tachostand eintragen' : km ? 'Tachostand eintragen' : wagen && (wagen.f !== 'gruen' || wagen.warn) ? 'Dienstwagen: ' + (wagen.f === 'rot' ? 'roter Bereich' : wagen.f === 'gelb' ? 'gelber Bereich' : 'wird knapp') : 'Alles erledigt', {
    body: (offen.length ? `Noch nicht verschickt: ${wochen.join(', ')}. Tippe hier, um sie abzuschließen.${ende ? ' Heute ist Monatsende: Trag auch deinen Tachostand ein.' : km ? ' Trag auch deinen Tachostand ein.' : ''}` : ende ? 'Trag heute deinen Tachostand ein, dann stimmen die Kilometer für den Monat genau.' : km ? 'Alle Stundenzettel sind erledigt. Trag noch deinen aktuellen Tachostand ein.' : 'Alle Stundenzettel sind verschickt oder abgegeben.') + wagenSatz(wagen),
    icon: 'icon-192.png', tag: 'montag' });
}
// Ampel des Dienstwagens in einem Satz, z. B. „Dienstwagen: 55,0 % Arbeit (grün), noch 379 km privat frei.“
function wagenSatz(w) {
  if (!w) return '';
  return ` Dienstwagen: ${{ gruen: 'grüner', gelb: 'gelber', rot: 'roter' }[w.f] || ''} Bereich${w.frei !== null ? `, noch ${w.frei.toLocaleString('de-DE')} km privat frei` : ''}.`;
}
self.addEventListener('push', e => e.waitUntil(erinnere()));
self.addEventListener('message', e => { if (e.data && e.data.art === 'probe') e.waitUntil(erinnere()); });
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => l.length ? l[0].focus() : self.clients.openWindow('./')));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // Leseprogramm für Fotos: erst beim ersten Foto laden, danach auch ohne Internet da
  const leser = LESEDATEIEN.some(d => e.request.url.split('?')[0].endsWith('/' + d));
  if (leser || PDFDATEIEN.some(d => e.request.url.split('?')[0].endsWith('/' + d))) { e.respondWith(caches.open(leser ? LESEWERK : PDFWERK).then(async c => { const t = await c.match(e.request, { ignoreSearch: true }); if (t) return t; const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()); return r; })); return; }
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request, { ignoreSearch: true })).then(t => t || fetch(e.request)));
});
