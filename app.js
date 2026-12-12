(function () {
  'use strict';
  const APP_VERSION = 19; // immer gleich der Zahl in sw.js
  const $ = s => document.querySelector(s);
  const $$ = s => document.querySelectorAll(s);
  const app = $('#app');
  const TAGE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
  const RECHT = 'Die qualifizierten Stunden sind reine Arbeitszeit, sämtliche Pausen sind abgezogen. Wir erkennen obige Stunden an und bestätigen die ordnungsgemäße Ausführung der Arbeit. Der diesem Auftrag zugrunde liegende Arbeitnehmerüberlassungsvertrag gemäß Art.1 § 12 AÜG wird durch Unterschrift bestätigt.';
  const esc = t => String(t ?? '').replace(/[&<>"']/g, z => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[z]));

  /* ---------- Speicher (nur auf diesem Gerät) ---------- */
  let daten = { name: '', sig: null, kunden: [], zettel: [], lohn: {}, ohne: [], urlaub: [], krank: [], abgelehnt: [], ausgleich: [], geprueft: {}, infos: [], begruesst: false }; // infos: je Unternehmen { name, person, tel, adresse, treff }; // ohne (kein Einsatz), urlaub, krank, abgelehnt (unbezahlt), ausgleich (frei für Wochenendarbeit): freie Tage (ms); geprueft: '2026-11' → { am, konto (Stunden laut Abrechnung), anders (abweichende Tage) }; lohn: woche, stunde, basis (Grundlohn für Zuschläge), so, ft, na (als Text, so wie eingetippt), nv/nb = Nacht von/bis, art: '' = fester Monatslohn, 'stunden' = echte Stunden
  try { daten = Object.assign(daten, JSON.parse(localStorage.getItem('sz.daten') || '{}')); } catch (e) { /* leer starten */ }
  function speichern() {
    try { localStorage.setItem('sz.daten', JSON.stringify(daten)); return true; }
    catch (e) { melde('Der Speicher ist voll. Bitte alte Stundenzettel löschen.'); return false; }
  }
  function vorlage() {
    const t = localStorage.getItem('sz.vorlage');
    return t ? Uint8Array.from(atob(t), z => z.charCodeAt(0)) : null;
  }

  let uhr;
  function melde(t) {
    const m = $('#meldung'); m.textContent = t; m.classList.add('da');
    clearTimeout(uhr); uhr = setTimeout(() => m.classList.remove('da'), 3500);
  }

  /* ---------- Datum und Kalenderwoche (ISO, Montag bis Sonntag) ---------- */
  const TAG = 864e5;
  const heute = () => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
  const montag = ms => ms - ((new Date(ms).getUTCDay() + 6) % 7) * TAG;
  function kw(mo) {
    const jahr = new Date(mo + 3 * TAG).getUTCFullYear(); // der Donnerstag bestimmt das Jahr
    return { jahr, nr: Math.round((mo - montag(Date.UTC(jahr, 0, 4))) / (7 * TAG)) + 1 };
  }
  const zwei = n => String(n).padStart(2, '0');
  const datum = ms => { const d = new Date(ms); return `${zwei(d.getUTCDate())}.${zwei(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`; };
  const kurz = ms => datum(ms).slice(0, 6);

  /* ---------- Gesetzliche Feiertage in Nordrhein-Westfalen ---------- */
  function ostern(j) { // Ostersonntag nach der gregorianischen Osterformel
    const a = j % 19, b = Math.floor(j / 100), c = j % 100, d = b >> 2, e = b % 4, g = Math.floor((8 * b + 13) / 25);
    const h = (19 * a + b - d - g + 15) % 30, i = c >> 2, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const x = h + l - 7 * m + 114; return Date.UTC(j, Math.floor(x / 31) - 1, x % 31 + 1);
  }
  const jahre = new Map();
  function feiertage(j) {
    if (!jahre.has(j)) {
      const o = ostern(j), fest = (m, t) => Date.UTC(j, m - 1, t);
      jahre.set(j, new Map([[fest(1, 1), 'Neujahr'], [o - 2 * TAG, 'Karfreitag'], [o + TAG, 'Ostermontag'], [fest(5, 1), 'Tag der Arbeit'], [o + 39 * TAG, 'Christi Himmelfahrt'],
        [o + 50 * TAG, 'Pfingstmontag'], [o + 60 * TAG, 'Fronleichnam'], [fest(10, 3), 'Tag der Deutschen Einheit'], [fest(11, 1), 'Allerheiligen'], [fest(12, 25), '1. Weihnachtstag'], [fest(12, 26), '2. Weihnachtstag']]));
    }
    return jahre.get(j);
  }
  const feiertag = ms => feiertage(new Date(ms).getUTCFullYear()).get(ms) || '';

  /* ---------- Stunden ---------- */
  const min = t => /^\d\d:\d\d/.test(t || '') ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : null;
  const std = m => (m / 60).toFixed(2).replace('.', ',');
  function rechne(t) {
    const von = min(t.von); let bis = min(t.bis);
    const pausen = t.p.filter(p => p[0] || p[1]);
    if (von === null && bis === null) {
      if (pausen.length) return { min: 0, fehler: 'Arbeitszeit fehlt.' };
      return { min: 0, ohne: true, fehler: t.sonst.trim() ? '' : 'Bitte Arbeitszeit eintragen.' };
    }
    if (von === null || bis === null) return { min: 0, fehler: 'Beginn oder Ende fehlt.' };
    if (von === bis) return { min: 0, fehler: 'Beginn und Ende sind gleich.' };
    if (bis < von) bis += 1440; // Nachtschicht
    const teile = [];
    for (const p of pausen) {
      let a = min(p[0]), b = min(p[1]);
      if (a === null || b === null) return { min: bis - von, von, bis, teile: [], fehler: 'Bei der Pause fehlt eine Uhrzeit.' };
      if (a < von) a += 1440;
      if (b < a) b += 1440;
      if (a === b || b > bis) return { min: bis - von, von, bis, teile: [], fehler: 'Die Pause liegt nicht in der Arbeitszeit.' };
      teile.push([a, b]);
    }
    teile.sort((x, y) => x[0] - y[0]);
    if (teile.some((x, i) => i && x[0] < teile[i - 1][1])) return { min: bis - von, von, bis, teile: [], fehler: 'Die Pausen überschneiden sich.' };
    return { min: bis - von - teile.reduce((s, x) => s + x[1] - x[0], 0), von, bis, teile, fehler: '' };
  }
  function pausenhinweis(t) {
    const r = rechne(t); if (r.fehler || r.ohne) return '';
    const noetig = r.min > 540 ? 45 : r.min > 360 ? 30 : 0;
    const gemacht = t.p.filter(p => p[0] && p[1]).map(p => (min(p[1]) - min(p[0]) + 1440) % 1440).filter(m => m >= 15).reduce((x, y) => x + y, 0);
    return gemacht < noetig ? `Bei mehr als ${noetig === 45 ? 9 : 6} Stunden Arbeit sind mindestens ${noetig} Minuten Pause vorgeschrieben. Angerechnet: ${gemacht} Minuten (es zählen nur Pausen ab 15 Minuten).` : '';
  }
  // Alle Schichten rund um eine Woche, über alle Unternehmen; von/bis in Minuten seit 1970
  const schichten = mo => daten.zettel.filter(z => Math.abs(z.mo - mo) <= 7 * TAG).flatMap(z => z.tage.flatMap((x, i) => {
    const r = x && rechne(x), t = z.mo + i * TAG; return r && r.von !== undefined ? [{ z, t, von: t / 6e4 + r.von, bis: t / 6e4 + r.bis, min: r.min }] : [];
  }));
  // Hinweise für einen Tag: über 10 Stunden, doppelte Zeiten, unter 11 Stunden Ruhe. Nur Hinweise, nichts wird gesperrt.
  // Mit „z“ nur Überschneidungen dieses Zettels, ohne „z“ jede Überschneidung genau einmal (am späteren Tag).
  function zeithinweise(t, z) {
    const alle = schichten(montag(t)), da = alle.filter(s => s.t === t), l = []; if (!da.length) return l;
    const name = s => s.z.kunde.trim() || 'ein Zettel ohne Namen', zusammen = da.reduce((x, s) => x + s.min, 0);
    if (zusammen > 600) l.push(`${std(zusammen)} Std. Arbeit an einem Tag. Mehr als 10 Stunden sind normalerweise nicht erlaubt.`);
    for (const a of da) for (const b of alle) {
      if (a === b || a.von >= b.bis || b.von >= a.bis || (z ? a.z !== z : b.t > t || (b.t === t && alle.indexOf(b) > alle.indexOf(a)))) continue;
      l.push(a.z === b.z || z ? `Die Zeiten überschneiden sich am ${tagkurz(b.t)} mit ${a.z === b.z ? 'einer anderen Schicht' : name(b)}.` : `Die Zeiten überschneiden sich: ${name(b)} und ${name(a)}.`);
    }
    const davor = alle.filter(s => s.t < t).sort((x, y) => y.bis - x.bis)[0], ruhe = davor ? Math.min(...da.map(s => s.von)) - davor.bis : 660;
    if (ruhe >= 0 && ruhe < 660) l.push(`Nach der Schicht am ${tagkurz(davor.t)} sind es nur ${std(ruhe)} Std. Ruhe. Normalerweise müssen es 11 Stunden sein.`);
    return l;
  }
  const tageshinweis = (z, i) => [pausenhinweis(z.tage[i]), ...zeithinweise(z.mo + i * TAG, z)].filter(Boolean).join('\n');
  const summe = z => z.tage.reduce((s, t) => s + (t ? rechne(t).min : 0), 0);
  // Minuten am Samstag, Sonntag und Feiertag. Nach Mitternacht zählt der neue Tag, Feiertag geht vor Sonntag.
  // „na“ = Nachtstunden (nur wenn ein Nachtzuschlag eingetragen ist). zso/zft/zna = Minuten mit Zuschlag: Es gilt immer nur der höchste.
  const LEERART = { sa: 0, so: 0, ft: 0, na: 0, zso: 0, zft: 0, zna: 0 };
  function besondere(mo, i, t) {
    const r = rechne(t), e = { ...LEERART }, l = daten.lohn; if (r.von === undefined) return e;
    const satz = { so: zahl(l.so) || 0, ft: zahl(l.ft) || 0, na: zahl(l.na) || 0 }, von = min(l.nv) ?? 1380, bis = min(l.nb) ?? 360;
    const tage = [0, 1].map(k => feiertag(mo + (i + k) * TAG) ? 'ft' : { 5: 'sa', 6: 'so' }[(i + k) % 7] || '');
    for (let m = r.von; m < r.bis; m++) {
      if (r.teile.some(p => m >= p[0] && m < p[1])) continue;
      const tag = tage[m < 1440 ? 0 : 1], u = m % 1440, p = satz[tag] || 0;
      const nachts = satz.na && (von < bis ? u >= von && u < bis : von > bis && (u >= von || u < bis));
      if (tag) e[tag]++;
      if (nachts) e.na++;
      if (nachts && satz.na > p) e.zna++; else if (p) e['z' + tag]++;
    }
    return e;
  }
  // „7“ oder „7,5“ → Zahl, sonst null
  const zahl = t => /^\d{1,3}([.,]\d{1,2})?$/.test(String(t ?? '').trim()) ? +String(t).trim().replace(',', '.') : null;
  const wochenstd = () => { const w = zahl(daten.lohn.woche); return w && w <= 60 ? w : null; };
  const glatt = m => std(m).replace(/,00$/, '');
  // Sollminuten einer Woche: je Feiertag von Montag bis Freitag ein Fünftel weniger
  function soll(mo) {
    const w = wochenstd(); if (!w) return null;
    return Math.round(w * 60 * (5 - [0, 1, 2, 3, 4].filter(i => feiertag(mo + i * TAG)).length) / 5) - [0, 1, 2, 3, 4].reduce((x, i) => x + unbezahlt(mo, i), 0);
  }
  // Was an einem Tag bis zu einem Fünftel der Wochenstunden fehlt, in Minuten
  function tagesrest(mo, i) {
    const w = wochenstd(); if (!w || i > 4) return 0;
    return Math.max(0, Math.round(w * 12) - daten.zettel.reduce((x, z) => x + (z.mo === mo && z.tage[i] ? rechne(z.tage[i]).min : 0), 0));
  }
  // Gründe für freie Tage: Schlüssel = Feld in „daten“, dazu Name und Wortlaut in Sätzen
  const GRUND = { ohne: ['Kein Einsatz', 'ohne Einsatz'], urlaub: ['Urlaub', 'Urlaub'], krank: ['Krank', 'krank'], abgelehnt: ['Abgelehnt', 'abgelehnt'], ausgleich: ['Ausgleichstag', 'Ausgleich'] };
  const ZAEHLT = ['ohne', 'urlaub', 'krank']; // zählen mit einem Fünftel der Wochenstunden; ein Ausgleichstag zählt 0 und ändert das Soll nicht
  const grundAm = t => feiertag(t) ? '' : Object.keys(GRUND).find(k => daten[k].includes(t)) || '';
  // Selbst abgelehnte Einsätze sind unbezahlt: Sie zählen 0 Stunden und senken das Soll in Woche und Monat
  const unbezahlt = (mo, i) => grundAm(mo + i * TAG) === 'abgelehnt' ? tagesrest(mo, i) : 0;
  const freiMin = (mo, i) => ZAEHLT.includes(grundAm(mo + i * TAG)) ? tagesrest(mo, i) : 0;
  const freiWoche = mo => [0, 1, 2, 3, 4].reduce((x, i) => x + freiMin(mo, i), 0);
  // „7,00 Std. Urlaub und 14,00 Std. krank“; paare = [Grund, Minuten]
  function nachGrund(paare, fett) {
    const l = Object.keys(GRUND).map(k => [k, paare.reduce((x, p) => x + (p[0] === k ? p[1] : 0), 0)]).filter(x => x[1])
      .map(([k, m]) => `${fett ? `<b>${std(m)}</b>` : std(m)} Std. ${GRUND[k][1]}`);
    return l.length > 1 ? l.slice(0, -1).join(', ') + ' und ' + l[l.length - 1] : l[0] || '';
  }
  const wochenpaare = mo => [0, 1, 2, 3, 4].map(i => [grundAm(mo + i * TAG), freiMin(mo, i)]);
  function problem(z) {
    if (!daten.name.trim()) return 'Bitte zuerst unter „Einrichten“ deinen Namen eintragen.';
    if (!z.kunde.trim()) return 'Bitte den Namen des Kunden eintragen.';
    if (!z.tage.some(Boolean)) return 'Bitte mindestens einen Tag eintragen.';
    for (let i = 0; i < 7; i++) if (z.tage[i]) { const f = rechne(z.tage[i]).fehler; if (f) return `${TAGE[i]}: ${f}`; }
    return '';
  }

  /* ---------- PDF ---------- */
  const teil = t => t.normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 50);
  // Aus „Industriestraße 12, 50667 Köln“ wird „Köln“; ohne Einsatzort steht die Firma im Namen
  function stadt(ort) {
    const plz = ort.match(/\b\d{5}\s+([^,]+)/);
    if (plz) return plz[1];
    const teile = ort.split(',').map(t => t.trim()).filter(Boolean);
    return teile.find(t => !/\d|str\.|(straße|strasse|weg|platz|allee|gasse|ring|ufer|damm)$/i.test(t)) || teile[0] || '';
  }
  function rohname(z) {
    const w = kw(z.mo);
    return [teil(daten.name) || 'Stundenzettel', teil(stadt(z.ort)) || teil(z.kunde) || 'Kunde', 'KW' + zwei(w.nr), w.jahr].join('_');
  }
  function dateiname(z) {
    const gleiche = daten.zettel.filter(a => a.mo === z.mo && rohname(a) === rohname(z));
    const nr = gleiche.indexOf(z);
    return rohname(z) + (nr > 0 ? '_' + (nr + 1) : '') + '.pdf';
  }
  function alsDatei(z) {
    const bytes = StundenzettelPDF.erzeuge(vorlage(), {
      mitarbeiter: daten.name, kunde: z.kunde.trim(), ort: z.ort.trim(),
      tage: z.tage.map((t, i) => {
        if (!t) return null;
        const r = rechne(t);
        return {
          datum: datum(z.mo + i * TAG), zeit: r.ohne ? '' : `${t.von} – ${t.bis}`,
          pausen: t.p.filter(p => p[0] && p[1]).map(p => `${p[0]} – ${p[1]}`),
          sonst: t.sonst, stunden: r.ohne ? '' : std(r.min)
        };
      }),
      sigMitarbeiter: z.sigM, sigKunde: z.sigK
    });
    return new File([bytes], dateiname(z), { type: 'application/pdf' });
  }
  // Über das Teilen-Menü weitergeben, sonst herunterladen; false = abgebrochen
  async function ausgeben(dateien) {
    if (navigator.canShare && navigator.canShare({ files: dateien })) {
      teiltGerade = true;
      try { await navigator.share({ files: dateien }); return true; }
      catch (e) { if (e.name === 'AbortError') return false; }
      finally { teiltGerade = false; }
    }
    for (const d of dateien) {
      const a = document.createElement('a'); a.href = URL.createObjectURL(d); a.download = d.name;
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    }
    return true;
  }
  async function teilen(liste) {
    if (!vorlage()) { ansicht = { art: 'einrichten' }; zeige(); melde('Bitte zuerst deine Vorlage laden.'); return; }
    let dateien;
    try { dateien = liste.map(alsDatei); } catch (e) { melde(e.message); return; }
    if (!await ausgeben(dateien)) return;
    // Fremde Unterschriften bleiben nur so lange in der App, bis das PDF wirklich angekommen ist.
    const signiert = liste.filter(bereit);
    if (signiert.length) {
      const eins = signiert.length === 1;
      if (!confirm((eins ? 'Ist das PDF verschickt oder gesichert?' : 'Sind alle ' + signiert.length + ' PDFs verschickt oder gesichert?')
        + '\n\nBei „OK“ wird die Unterschrift des Kunden aus der App gelöscht. Sie steht dann nur noch im PDF. Bei „Abbrechen“ kannst du es noch einmal versuchen.')) { zeige(); return; }
      signiert.forEach(z => { z.sigK = { datum: z.sigK.datum }; z.geteilt = true; z.fertigAm = datum(heute()); });
    }
    speichern(); zeige();
    melde(signiert.length ? 'Abgeschlossen. Kundenunterschrift gelöscht.' : 'PDF erstellt: ' + dateien[0].name);
  }

  // beide Unterschriften da und noch nicht geteilt
  const bereit = z => !!(z.sigM && z.sigK && z.sigK.s);

  function merkeKunde(z) {
    const name = z.kunde.trim(); if (!name) return;
    daten.kunden = [{ name, ort: z.ort.trim() }, ...daten.kunden.filter(k => k.name !== name || k.ort !== z.ort.trim())].slice(0, 40);
  }

  /* ---------- Sicherung ---------- */
  // Erinnerung, wenn es Zettel gibt und die letzte Sicherung fehlt oder über 30 Tage alt ist; „Später“ gibt 7 Tage Ruhe
  function sicherungFaellig() {
    if (!daten.zettel.some(z => z.tage.some(Boolean)) || (daten.spaeter && heute() < daten.spaeter + 7 * TAG)) return false;
    return !daten.gesichert || heute() > daten.gesichert + 30 * TAG;
  }
  function gesichert() { daten.gesichert = heute(); delete daten.spaeter; speichern(); ansicht = ansicht.zurueck || { art: 'einrichten' }; zeige(); melde('Sicherung erstellt.'); }
  const alsB64 = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return btoa(s); };
  const ausB64 = t => Uint8Array.from(atob(t), z => z.charCodeAt(0));
  // Aus dem Passwort wird ein AES-256-Schlüssel; das Passwort selbst wird nirgends gespeichert
  async function schluesselAus(passwort, salz, runden) {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(passwort.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salz, iterations: runden }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function schuetze(klartext, passwort) {
    const salz = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), runden = 600000;
    const inhalt = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await schluesselAus(passwort, salz, runden), new TextEncoder().encode(klartext));
    return JSON.stringify({ app: 'stundenzettel', version: 2, geschuetzt: { salz: alsB64(salz), iv: alsB64(iv), runden, inhalt: alsB64(new Uint8Array(inhalt)) } });
  }
  async function sichern(passwort) {
    const ohne = daten.zettel.map(z => ({ ...z, sigK: z.geteilt && z.sigK ? { datum: z.sigK.datum } : null })); // fremde Unterschriften nie mitsichern
    const d = new Date(), name = `Stundenzettel-Sicherung_${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}${passwort ? '_mit-Passwort' : ''}.json`;
    let inhalt = JSON.stringify({ app: 'stundenzettel', version: 1, daten: { ...daten, zettel: ohne, gesichert: heute(), spaeter: undefined }, vorlage: localStorage.getItem('sz.vorlage') });
    if (passwort) try { inhalt = await schuetze(inhalt, passwort); } catch (e) { melde('Das Verschlüsseln hat nicht geklappt. Es wurde nichts gespeichert.'); return; }
    if (await ausgeben([new File([inhalt], name, { type: 'application/json' })])) gesichert();
  }
  // Eingelesenes streng prüfen, damit eine kaputte Datei die App nicht beschädigt
  function pruefe(d) {
    const text = t => typeof t === 'string' ? t.slice(0, 200) : '', zeit = t => /^\d\d:\d\d$/.test(t) ? t : '', tag = t => /^\d\d\.\d\d\.\d{4}$/.test(t) ? t : '';
    const strich = s => Array.isArray(s) && s.length && s.every(l => Array.isArray(l) && l.length && l.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))) ? s : null;
    const zettel = d.zettel.filter(z => Number.isInteger(z.mo) && montag(z.mo) === z.mo && Array.isArray(z.tage) && z.tage.length === 7).map((z, i) => ({
      id: Date.now().toString(36) + 'i' + i, mo: z.mo, kunde: text(z.kunde), ort: text(z.ort),
      tage: z.tage.map(t => t && { von: zeit(t.von), bis: zeit(t.bis), p: (Array.isArray(t.p) ? t.p : []).filter(Array.isArray).slice(0, 2).map(p => [zeit(p[0]), zeit(p[1])]), sonst: text(t.sonst) }),
      sigM: z.sigM && tag(z.sigM.datum) && strich(z.sigM.s) ? { datum: z.sigM.datum, s: z.sigM.s } : null,
      sigK: z.geteilt === true && z.sigK && tag(z.sigK.datum) ? { datum: z.sigK.datum } : null, geteilt: z.geteilt === true, fertigAm: tag(z.fertigAm) || undefined
    }));
    return { name: text(d.name), gesichert: Number.isInteger(d.gesichert) && d.gesichert <= heute() ? d.gesichert : undefined, lohn: { ...Object.fromEntries(['woche', 'stunde', 'basis', 'so', 'ft', 'na'].map(k => [k, text(d.lohn && d.lohn[k]).slice(0, 8)])), art: d.lohn && d.lohn.art === 'stunden' ? 'stunden' : '', nv: zeit(d.lohn && d.lohn.nv), nb: zeit(d.lohn && d.lohn.nb) }, ...Object.fromEntries(Object.keys(GRUND).map(k => [k, [...new Set(Array.isArray(d[k]) ? d[k] : [])].filter(t => Number.isInteger(t) && t % TAG === 0)])), geprueft: Object.fromEntries(Object.entries(d.geprueft || {}).filter(([k, g]) => /^\d{4}-(0[1-9]|1[0-2])$/.test(k) && g && Number.isInteger(g.am)).map(([k, g]) => [k, { am: g.am, konto: Number.isFinite(g.konto) ? g.konto : undefined, anders: Number.isInteger(g.anders) ? g.anders : undefined }])), begruesst: true, infos: (Array.isArray(d.infos) ? d.infos : []).filter(k => k && text(k.name).trim()).map(k => ({ name: text(k.name).trim(), person: text(k.person), tel: text(k.tel), adresse: text(k.adresse), treff: typeof k.treff === 'string' ? k.treff.slice(0, 1000) : '' })), sig: strich(d.sig), kunden: (Array.isArray(d.kunden) ? d.kunden : []).filter(k => k && text(k.name)).map(k => ({ name: text(k.name), ort: text(k.ort) })), zettel };
  }
  async function einlesen(datei) {
    let j;
    try { j = JSON.parse(await datei.text()); if (j.app !== 'stundenzettel') throw 0; } catch (e) { melde('Das ist keine gültige Stundenzettel-Sicherung.'); return; }
    if (j.geschuetzt) { ansicht = { art: 'entsperren', g: j.geschuetzt, fehler: '' }; zeige(); $('#pw').focus(); } else uebernehmen(j);
  }
  async function entsperren(passwort) {
    const meine = ansicht, g = ansicht.g; let j;
    try {
      if (!Number.isInteger(g.runden) || g.runden < 1e5 || g.runden > 5e6) throw 0;
      const k = await schluesselAus(passwort, ausB64(g.salz), g.runden), b = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ausB64(g.iv) }, k, ausB64(g.inhalt));
      j = JSON.parse(new TextDecoder().decode(b));
    } catch (e) { if (ansicht === meine) { ansicht.fehler = 'Das Passwort stimmt nicht, oder die Datei ist beschädigt.'; zeige(false); $('#pw').focus(); } return; }
    if (ansicht === meine) { ansicht = { art: 'einrichten' }; zeige(); uebernehmen(j); }
  }
  function uebernehmen(j) {
    let neu, v;
    try {
      neu = pruefe(j.daten); v = typeof j.vorlage === 'string' && StundenzettelPDF.vorlagePasst(Uint8Array.from(atob(j.vorlage), z => z.charCodeAt(0))) ? j.vorlage : null;
    } catch (e) { melde('Das ist keine gültige Stundenzettel-Sicherung.'); return; }
    const wartet = daten.zettel.filter(bereit).length;
    if (!confirm(`Sicherung mit ${neu.zettel.length === 1 ? '1 Zettel' : neu.zettel.length + ' Zetteln'} einlesen? Alles, was jetzt in der App steht, wird dadurch ersetzt.${wartet ? '\n\nAchtung: ' + (wartet === 1 ? '1 unterschriebener Zettel ist' : wartet + ' unterschriebene Zettel sind') + ' noch nicht verschickt. Die Kundenunterschrift geht dabei verloren.' : ''}`)) return;
    const alt = daten; daten = neu; ansicht = { art: 'einrichten' };
    if (!speichern()) { daten = alt; return; }
    if (v) try { localStorage.setItem('sz.vorlage', v); } catch (e) { /* Vorlage dann von Hand laden */ }
    zeige(); melde('Sicherung eingelesen.');
  }

  /* ---------- Updates ---------- */
  let anmeldung = null, updateDa = false, sofort = false, teiltGerade = false;
  // Neue Version nur übernehmen, wenn gerade nichts unterbrochen wird (alle Eingaben sind dann schon gespeichert)
  function neuLaden() { if (updateDa && !teiltGerade && (sofort || ansicht.art === 'woche')) location.reload(); }
  async function updateSuchen() {
    if (!anmeldung) { melde('Das geht gerade nicht. Bitte die App neu starten.'); return; }
    sofort = true;
    try { await anmeldung.update(); } catch (e) { sofort = false; melde('Keine Verbindung. Bitte mit Internet noch einmal versuchen.'); return; }
    if (updateDa) neuLaden();
    else if (anmeldung.installing || anmeldung.waiting) melde('Neue Version wird geladen …');
    else { sofort = false; melde('Du hast die neueste Version.'); }
  }

  /* ---------- Ansichten ---------- */
  let ansicht = { art: 'woche' }, woche = montag(heute()), offen = -1;
  const zettel = () => daten.zettel.find(z => z.id === ansicht.id);

  function zeige(oben) {
    app.innerHTML = { woche: vWoche, zettel: vZettel, kunde: vPruefen, stift: vStift, ich: vStift, einrichten: vEinrichten, monat: vMonat, abrechnung: vAbrechnung, firmen: vFirmen, firma: vFirma, jahr: vJahr, sichern: vSichern, entsperren: vEntsperren, anleitung: vAnleitung }[ansicht.art]();
    const tabs = ['woche', 'monat', 'firmen', 'einrichten'].includes(ansicht.art);
    $('#tabs').hidden = !tabs; app.classList.toggle('mit-tabs', tabs);
    document.querySelectorAll('#tabs button').forEach(b => b.dataset.akt === ansicht.art ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    if (oben !== false) { window.scrollTo(0, 0); app.classList.remove('neu'); void app.offsetWidth; app.classList.add('neu'); }
    neuLaden();
    if (ansicht.art === 'stift' || ansicht.art === 'ich') { $('#meldung').classList.remove('da'); starteStift(); }
    if (ansicht.art === 'einrichten' && daten.sig) male($('.klein canvas'), daten.sig, true);
  }

  const bild = (d, g = 22) => `<svg width="${g}" height="${g}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const LINKS = bild('<path d="M15 5l-7 7 7 7"/>'), RECHTS = bild('<path d="M9 5l7 7-7 7"/>'), HAKEN = bild('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 16);
  const WEG = bild('<path d="M6 6l12 12M18 6L6 18"/>', 18);
  const punkt = ok => `<span class="punkt${ok ? ' ok' : ''}" aria-hidden="true">${ok ? HAKEN : ''}</span>`;
  const LEER = bild('<path d="M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9.500A1.500 1.500 0 0 1 5.500 19V5A1.500 1.500 0 0 1 7 3.500zM9 11h6M9 15h4"/>', 48).replace('stroke-width="2.2"', 'stroke-width="1.5"');
  // Große Zahl + sieben Säulen: Stunden aller Unternehmen je Wochentag
  function wochenbild(liste) {
    const m = TAGE.map((_, i) => liste.reduce((s, z) => s + (z.tage[i] ? rechne(z.tage[i]).min : 0), 0)), o = TAGE.map((_, i) => m[i] ? 0 : freiMin(woche, i)), max = Math.max(480, ...m, ...o), h = heute();
    return `<div class="balken" role="img" aria-label="${TAGE.map((t, i) => t + (feiertag(woche + i * TAG) ? ' (' + feiertag(woche + i * TAG) + ')' : '') + (o[i] ? ' ' + GRUND[grundAm(woche + i * TAG)][0] + ', zählt ' + std(o[i]) : ' ' + std(m[i])) + ' Stunden').join(', ')}">${m.map((x, i) =>
      `<div class="${[woche + i * TAG === h && 'heute', i > 4 && 'frei', feiertag(woche + i * TAG) && 'frei feier'].filter(Boolean).join(' ')}"><div class="saeule"><i${x || o[i] ? `${x ? '' : ' class="ohne"'} style="height:${Math.max(10, Math.round((x || o[i]) / max * 100))}%"` : ' class="null"'}></i></div><span>${TAGE[i].slice(0, 2)}</span></div>`).join('')}</div>`;
  }

  function plusminus(liste) {
    const s = soll(woche), ohne = freiWoche(woche); if (s === null || (!liste.length && ![0, 1, 2, 3, 4].some(i => grundAm(woche + i * TAG)) && woche + 7 * TAG <= heute())) return '';
    const d = liste.reduce((x, z) => x + summe(z), 0) + ohne - s, ziel = glatt(s) + ' Std.';
    return `${ohne ? `<p class="konto">Dazu ${nachGrund(wochenpaare(woche), true)}</p>` : ''}<p class="konto">${d === 0 ? `Genau deine ${ziel}` : d > 0 ? `<b>+${std(d)}</b> über deinen ${ziel}` : woche + 7 * TAG <= heute() ? `<b>−${std(-d)}</b> unter deinen ${ziel}` : `Noch <b>${std(-d)}</b> bis zu deinen ${ziel}`}</p>`;
  }

  let grund = 'ohne'; // gerade gewählter Grund
  const ERKLAERT = { ohne: 'Deine Firma hat keinen Einsatz für dich.', urlaub: 'Du hast bezahlten Urlaub.', krank: 'Du bist krankgemeldet.', abgelehnt: 'Du hast einen Einsatz selbst abgelehnt. Der Tag ist unbezahlt.', ausgleich: 'Du hast frei, weil du dafür am Wochenende arbeitest. Der Tag zählt 0 Std., dein fester Lohn bleibt gleich.' };
  function freieTage() {
    const w = wochenstd(), tage = [0, 1, 2, 3, 4].map(i => [i, grundAm(woche + i * TAG)]), da = tage.filter(x => x[1]);
    return `<h2>Nicht gearbeitet</h2><div class="karten feld"><p class="leise">Wähle den Grund und tippe dann die Tage an.</p>
      <div class="wahl gruende" role="group" aria-label="Grund">${Object.keys(GRUND).map(k => `<button data-akt="grund" data-k="${k}" class="g-${k}" aria-pressed="${k === grund}">${GRUND[k][0]}</button>`).join('')}</div>
      <p class="leise">${ERKLAERT[grund]}${w && ZAEHLT.includes(grund) ? ` Der Tag zählt ${glatt(Math.round(w * 12))} Std. Hast du doch etwas gearbeitet, füllt die App nur den Rest auf.` : ''}</p>
      <div class="fuenf" role="group" aria-label="Tage">${tage.map(([i, g]) => { const t = woche + i * TAG, f = feiertag(t); return `<button data-akt="frei" data-i="${i}"${g ? ` class="g-${g}"` : ''} aria-label="${TAGE[i]}, ${kurz(t)} ${f || (g ? GRUND[g][0] : '')}" aria-pressed="${!!g}"${f ? ' disabled' : ''}><b>${TAGE[i].slice(0, 2)}</b><span>${f ? 'Feiertag' : kurz(t)}</span></button>`; }).join('')}</div>
      ${da.length ? `<p class="freiliste">${Object.keys(GRUND).map(k => [k, da.filter(x => x[1] === k)]).filter(x => x[1].length).map(([k, l]) => `<span><i class="g-${k}" aria-hidden="true"></i>${GRUND[k][0]}: ${l.map(x => TAGE[x[0]].slice(0, 2)).join(', ')}</span>`).join('')}</p>` : ''}
      ${w || !da.some(x => ZAEHLT.includes(x[1])) ? '' : '<p class="pause">Trag noch deine Stunden pro Woche ein, damit die App den Tag mitzählen kann. <button class="link" data-akt="einrichten">Jetzt eintragen</button></p>'}</div>`;
  }

  // Auffällige Zeiten der Woche, solange dazu noch ein Zettel offen ist
  function pruefliste() {
    const l = TAGE.flatMap((_, i) => {
      const offen = daten.zettel.filter(z => z.mo === woche && z.tage[i] && !z.geteilt); if (!offen.length) return [];
      const h = [...offen.filter(z => pausenhinweis(z.tage[i])).map(z => `Zu wenig Pause${z.kunde.trim() ? ' bei ' + z.kunde.trim() : ''}.`), ...zeithinweise(woche + i * TAG)];
      return h.length ? [posten(tagkurz(woche + i * TAG), h.map(esc).join('<br>'), '')] : [];
    });
    return l.length ? `<h2>Bitte noch einmal ansehen</h2><div class="karten alt">${l.join('')}</div>` : '';
  }

  function marke(z) {
    if (z.geteilt) return '<span class="marke gut">✓ abgeschlossen</span>';
    if (bereit(z)) return '<span class="marke blau">PDF sichern</span>';
    return '<span class="marke">offen</span>';
  }
  // Was fehlt noch? (kurz, für Listen)
  function fehlt(z) {
    if (bereit(z)) return 'PDF noch nicht gesichert';
    if (problem(z)) return 'noch nicht vollständig';
    return !z.sigK ? 'Unterschrift vom Kunden fehlt' : 'deine Unterschrift fehlt';
  }
  function schritte(z) {
    const liste = [
      [!problem(z), 'Kunde und Zeiten eingetragen', 'Kunde und Zeiten eintragen'],
      [!!z.sigM, 'Von dir unterschrieben' + (z.sigM ? ' am ' + z.sigM.datum : ''), 'Deine Unterschrift einfügen'],
      [!!z.sigK, 'Vom Kunden unterschrieben' + (z.sigK ? ' am ' + z.sigK.datum : ''), 'Kunden unterschreiben lassen'],
      [z.geteilt, 'PDF gesichert oder verschickt' + (z.fertigAm ? ' am ' + z.fertigAm : ''), 'PDF sichern oder verschicken']];
    return `<div class="karten schritte">${z.geteilt ? '<p class="fertig">Abgeschlossen</p>' : ''}${liste.map(([ok, ja, nein]) => `<div class="schritt">${punkt(ok)}<span>${ok ? ja : nein + '<span class="nurvor"> (fehlt noch)</span>'}</span></div>`).join('')}</div>`;
  }

  const istIOS = /iPhone|iPad/.test(navigator.userAgent);
  const alsApp = navigator.standalone || matchMedia('(display-mode: standalone)').matches;

  function vWoche() {
    const w = kw(woche), liste = daten.zettel.filter(z => z.mo === woche), fertig = liste.filter(bereit);
    const zu = liste.filter(z => z.geteilt).length;
    const alt = daten.zettel.filter(z => !z.geteilt && z.mo < montag(heute()) && z.mo !== woche && (z.kunde.trim() || z.tage.some(Boolean))).sort((x, y) => x.mo - y.mo);
    const eingerichtet = vorlage() && daten.name && daten.sig;
    return `<section class="tafel"><div class="woche"><button class="pfeil" data-akt="zurueck" aria-label="Vorige Woche">${LINKS}</button>
      <div><h1>KW ${w.nr}</h1><span class="leise">${kurz(woche)} – ${datum(woche + 6 * TAG)}</span></div>
      <button class="pfeil" data-akt="vor" aria-label="Nächste Woche">${RECHTS}</button></div>
      <p class="gross">${std(liste.reduce((s, z) => s + summe(z), 0))}<small>Std.</small></p>
      <p class="leise stand">${!liste.length ? 'Noch keine Zettel' : zu === liste.length ? (zu === 1 ? 'Dein Zettel ist abgeschlossen' : `Alle ${zu} Zettel sind abgeschlossen`) : `${zu} von ${liste.length} abgeschlossen`}</p>
      ${wochenbild(liste)}
      ${TAGE.map((_, i) => feiertag(woche + i * TAG) ? `<p class="festtag">${kurz(woche + i * TAG)} ${feiertag(woche + i * TAG)}</p>` : '').join('')}
      ${plusminus(liste)}
      ${woche === montag(heute()) ? '' : '<button class="zurheute" data-akt="jetzt">Zu dieser Woche</button>'}</section>
      ${istIOS && !alsApp ? '<p class="hinweis">Lege die App zuerst auf den Home-Bildschirm: unten auf „Teilen“ und dann auf „Zum Home-Bildschirm“ tippen. Richte sie erst danach ein, denn die Daten aus Safari werden nicht übernommen.</p>' : ''}
      ${eingerichtet ? '' : '<p class="hinweis">Bevor es losgeht, brauchst du noch deine Vorlage, deinen Namen und deine Unterschrift. <button class="link" data-akt="einrichten">Jetzt einrichten</button></p>'}
      ${eingerichtet && sicherungFaellig() ? `<p class="hinweis">${daten.gesichert ? `Deine letzte Sicherung ist vom ${datum(daten.gesichert)}.` : 'Du hast noch keine Sicherung.'} Geht dein Handy kaputt, wären deine Zettel sonst weg.<span class="wahlzeile"><button class="link" data-akt="sichern">Jetzt sichern</button><button class="link" data-akt="spaeter">Später</button></span></p>` : ''}
      <button class="haupt plusknopf" data-akt="neu">${bild('<path d="M12 5v14M5 12h14"/>')}Neuer Stundenzettel</button>
      ${alt.length ? `<h2>Noch nicht abgeschlossen</h2><div class="karten alt">${alt.map(z => `<button class="zeile" data-akt="oeffne" data-id="${z.id}"><span class="mitte"><b>KW ${kw(z.mo).nr}: ${esc(z.kunde) || 'Ohne Namen'}</b><span class="leise">${fehlt(z)}</span></span>${RECHTS}</button>`).join('')}</div>` : ''}
      ${liste.length ? `<h2>Zettel in KW ${w.nr}</h2>${liste.map(z => `<button class="zettelkarte" data-akt="oeffne" data-id="${z.id}"><span class="oben"><b>${esc(z.kunde) || 'Ohne Namen'}</b>${marke(z)}</span><span class="leise">${[esc(z.ort), std(summe(z)) + ' Std.'].filter(Boolean).join(' · ')}</span><span class="tagreihe" aria-hidden="true">${z.tage.map((t, i) => `<i${t ? ' class="ja"' : ''}>${TAGE[i].slice(0, 2)}</i>`).join('')}</span></button>`).join('')}`
        : `<div class="leer">${LEER}<b>Noch kein Stundenzettel in dieser Woche</b><p class="leise">Lege für jedes Unternehmen einen eigenen an.</p></div>`}
      ${fertig.length ? `<button class="neben" data-akt="alle">${fertig.length === 1 ? '1 unterschriebenes PDF' : fertig.length + ' unterschriebene PDFs'} sichern oder verschicken</button>` : ''}
      ${pruefliste()}${freieTage()}`;
  }

  function tabelle(z) {
    return `<div class="karten"><table><tr><th>Tag</th><th>Zeit</th><th>Pause</th><th>Std.</th></tr>${z.tage.map((t, i) => {
      if (!t) return '';
      const r = rechne(t);
      return `<tr><td>${TAGE[i].slice(0, 2)} ${kurz(z.mo + i * TAG)}</td><td>${r.ohne ? '' : esc(t.von) + '–' + esc(t.bis)}${t.sonst ? `<div class="leise">${esc(t.sonst)}</div>` : ''}</td><td>${t.p.filter(p => p[0] && p[1]).map(p => esc(p[0]) + '–' + esc(p[1])).join('<br>')}</td><td>${r.ohne ? '' : std(r.min)}</td></tr>`;
    }).join('')}</table><div class="summe"><span>Gesamt</span><span>${std(summe(z))} Std.</span></div></div>`;
  }

  function vZettel() {
    const z = zettel(), w = kw(z.mo);
    const kopf = `<div class="kopf"><button class="link zurueck" data-akt="woche">${LINKS}KW ${w.nr}</button><button class="link rot" data-akt="loeschen">Löschen</button></div>`;
    if (z.sigK) return kopf + `<h1>${esc(z.kunde)}</h1><p class="leise">${esc(z.ort)}</p>${tabelle(z)}<button class="link" data-akt="firma">Telefon, Adresse und Treffpunkt</button>
      ${schritte(z)}
      ${z.geteilt ? '<p class="leise">Die Unterschrift des Kunden steht nur noch im PDF, nicht mehr in der App.</p>' : z.sigM ? `<button class="haupt" data-akt="teile">PDF sichern oder verschicken</button><p class="leise">Dateiname: ${esc(dateiname(z))}</p>` : '<button class="haupt" data-akt="ichrein">Meine Unterschrift einfügen</button>'}
      <button class="neben" data-akt="aendern">Ändern</button>`;

    const namen = new Set(), bekannt = [...daten.kunden, ...daten.zettel.filter(a => a !== z && a.kunde.trim()).map(a => ({ name: a.kunde.trim(), ort: a.ort.trim() }))]
      .filter(k => { const s = k.name + '|' + k.ort; return !namen.has(s) && namen.add(s); });
    ansicht.bekannt = bekannt;
    return kopf + `<h1>${z.kunde.trim() ? 'Stundenzettel' : 'Neuer Stundenzettel'}</h1><p class="leise">KW ${w.nr}, ${kurz(z.mo)} – ${datum(z.mo + 6 * TAG)}</p>
      <h2>Kunde</h2>
      ${!z.kunde && bekannt.length ? `<div class="chips">${bekannt.slice(0, 12).map((k, i) => `<button data-akt="nimm" data-i="${i}">${esc(k.name)}${bekannt.filter(x => x.name === k.name).length > 1 && k.ort ? ', ' + esc(k.ort) : ''}</button>`).join('')}</div>` : ''}
      <div class="karten feld"><label>Name des Kunden<input type="text" data-feld="kunde" value="${esc(z.kunde)}" autocomplete="off"></label>
      <label>Einsatzort<input type="text" data-feld="ort" value="${esc(z.ort)}" autocomplete="off"></label><button class="link" data-akt="firma">Telefon, Adresse und Treffpunkt</button></div>
      <h2>Arbeitstage</h2>
      <div class="karten">${z.tage.map((t, i) => vTag(z, t, i)).join('')}<div class="summe"><span>Gesamt</span><span id="gesamt">${std(summe(z))} Std.</span></div></div>
      <p class="leise">Deine Eingaben werden automatisch gespeichert.</p>
      <h2>Unterschriften</h2>
      ${z.sigM ? `<p class="leise">Du hast am ${z.sigM.datum} unterschrieben. <button class="link" data-akt="ichraus">Entfernen</button></p>` : '<button class="neben" data-akt="ichrein">Meine Unterschrift einfügen</button>'}
      <button class="haupt" data-akt="kunde">Kunden unterschreiben lassen</button>
      <button class="link breit" data-akt="teile">Ohne Kundenunterschrift als PDF teilen</button>`;
  }

  function vTag(z, t, i) {
    const auf = t && offen === i, r = t && rechne(t);
    return `<div class="tag${t ? ' ja' : ''}${i === 6 || feiertag(z.mo + i * TAG) ? ' rot' : ''}"><button class="tagkopf" data-akt="tag" data-i="${i}" aria-expanded="${!!auf}"><span class="kalender">${kurz(z.mo + i * TAG).slice(0, 2)}</span><b>${TAGE[i]}${feiertag(z.mo + i * TAG) ? `<small class="fest">${feiertag(z.mo + i * TAG)}</small>` : i > 4 ? '<small>Wochenende</small>' : ''}</b>
      ${t ? `<span class="std" id="std${i}">${r.fehler ? 'unvollständig' : r.ohne ? 'ohne Stunden' : std(r.min) + ' Std.'}</span>` : '<span class="plus">Eintragen</span>'}</button>
      ${auf ? `<div class="taginhalt"><div class="paar"><label>Beginn<input type="time" data-tag="${i}" data-feld="von" value="${esc(t.von)}"></label><label>Ende<input type="time" data-tag="${i}" data-feld="bis" value="${esc(t.bis)}"></label></div>
      ${t.p.map((p, j) => `<div class="paar mitweg"><label>${t.p.length > 1 ? j + 1 + '. ' : ''}Pause von<input type="time" data-tag="${i}" data-p="${j}" data-k="0" value="${esc(p[0])}"></label><label>bis<input type="time" data-tag="${i}" data-p="${j}" data-k="1" value="${esc(p[1])}"></label><button class="weg" data-akt="pauseweg" data-i="${i}" data-j="${j}" aria-label="${t.p.length > 1 ? j + 1 + '. ' : ''}Pause entfernen">${WEG}</button></div>`).join('')}
      <label>Sonstiges<input type="text" data-tag="${i}" data-feld="sonst" value="${esc(t.sonst)}" autocomplete="off"></label>
      <p class="fehler" id="fehler${i}">${esc(r.fehler)}</p><p class="pause" id="hinweis${i}">${esc(tageshinweis(z, i))}</p>
      <div class="reihe">${t.p.length < 2 ? `<button class="link" data-akt="pause" data-i="${i}">Pause hinzufügen</button>` : '<span></span>'}<button class="link rot" data-akt="tagweg" data-i="${i}">Tag entfernen</button></div></div>` : ''}</div>`;
  }

  function vPruefen() {
    const z = zettel();
    return `<div class="kopf"><button class="link" data-akt="abbruch">Abbrechen</button></div>
      <h1>Bitte prüfen und unterschreiben</h1>
      <p><b>${esc(z.kunde)}</b>${z.ort ? ', ' + esc(z.ort) : ''}<br><span class="leise">Mitarbeiter: ${esc(daten.name)}, KW ${kw(z.mo).nr}</span></p>${tabelle(z)}
      <p class="recht">${RECHT}</p><p class="recht">Die Unterschrift gilt nur für diesen Stundenzettel und wird aus der App gelöscht, sobald das PDF verschickt ist.</p>
      <button class="haupt" data-akt="stift">Jetzt unterschreiben</button>`;
  }

  // Ganzer Bildschirm im Querformat. Wird das iPhone hochkant gehalten (oder ist die
  // Drehsperre an), dreht das CSS den Inhalt; siehe „.quer“ und stelle().
  function vStift() {
    const z = ansicht.art === 'stift' && zettel();
    return `<div class="quer"><div class="blatt"><div class="leiste"><button class="link" data-akt="abbruch">Abbrechen</button><button class="link" data-akt="wisch">Neu ansetzen</button></div>
      <div class="pad"><canvas aria-label="Feld für die Unterschrift"></canvas></div>
      <div class="leiste"><span class="wer">${z ? `${esc(z.kunde)}, KW ${kw(z.mo).nr}, ${std(summe(z))} Std.` : 'Deine Unterschrift'}</span><button class="haupt" data-akt="fertig">${z ? 'Bestätigen' : 'Speichern'}</button></div></div></div>`;
  }

  const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const euro = b => b.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
  const posten = (links, unten, rechts) => `<div class="zeile"><span class="mitte"><b>${links}</b>${unten ? `<span class="leise">${unten}</span>` : ''}</span><span class="std">${rechts}</span></div>`;
  // Fest: jeden Monat gleich viele bezahlte Stunden, der Rest geht aufs Stundenkonto. Sonst: alles, was im Monat zählt.
  // Zuschläge gibt es für wirklich gearbeitete Stunden, und zwar auf den Grundlohn.
  const festerLohn = () => !!wochenstd() && daten.lohn.art !== 'stunden';
  function lohnliste(min, art, ohne, fest, weg) {
    const l = daten.lohn, satz = zahl(l.stunde), basis = zahl(l.basis) || satz, w = wochenstd(), fix = festerLohn(); if (!satz || !(min + ohne)) return '';
    const cent = b => Math.round(b * 100 + 1e-6) / 100, stunden = cent((fix ? w * 260 : min + ohne + fest) / 60), grund = cent(stunden * satz), abzug = fix ? cent(weg / 60 * satz) : 0;
    const extra = [['Sonntagszuschlag', art.zso, zahl(l.so)], ['Feiertagszuschlag', art.zft, zahl(l.ft)], ['Nachtzuschlag', art.zna, zahl(l.na)]].filter(x => x[1] && x[2]).map(([name, m, p]) => [name, m, p, cent(m / 60 * basis * p / 100)]);
    return `<h2>Lohn, geschätzt</h2><div class="karten">${posten(fix ? 'Fester Monatslohn' : 'Stundenlohn', `${std(stunden * 60)} Std. × ${euro(satz)}`, euro(grund))}${abzug ? posten('Abgelehnt, unbezahlt', `${std(weg)} Std. × ${euro(satz)}`, '− ' + euro(abzug)) : ''}${extra.map(([name, m, p, b]) => posten(name, `${std(m)} Std. × ${String(p).replace('.', ',')} % von ${euro(basis)}`, '+ ' + euro(b))).join('')}<div class="summe"><span>Brutto</span><span>${euro(extra.reduce((x, e) => x + e[3], grund - abzug))}</span></div></div>
      <p class="leise">Nur zum Vergleichen, es gilt deine Abrechnung. ${art.na ? 'Fallen mehrere Zuschläge zusammen, zählt nur der höchste. ' : ''}${w || l.art === 'stunden' ? 'Andere Zuschläge und geldwerte Vorteile (zum Beispiel ein Firmenwagen) sind nicht dabei.' : 'Trag unter „Einrichten“ deine Stunden pro Woche ein, dann rechnet die App mit dem festen Monatslohn.'}</p>`;
  }
  const tagkurz = t => TAGE[(t - montag(t)) / TAG].slice(0, 2) + ' ' + kurz(t);
  // Freie Tage mit gleichem Grund zusammenfassen; Wochenenden und Feiertage dazwischen trennen nicht
  function bloecke(tage) {
    const l = [], weiter = t => { do t += TAG; while (t - montag(t) > 4 * TAG || feiertag(t)); return t; };
    for (const [t, min, g] of tage) {
      const b = l[l.length - 1];
      if (b && b.g === g && weiter(b.bis) === t) { b.bis = t; b.min += min; b.n++; } else l.push({ von: t, bis: t, min, g, n: 1 });
    }
    return l;
  }
  // Durchschnitt: Wochenstunden × 52 Wochen ÷ 12 Monate
  function monatsstand(jahr, monat, min, tage, fest, weg) {
    const w = wochenstd(), ohne = tage.reduce((x, e) => x + e[1], 0); if (!w || !(min + ohne)) return '';
    const ziel = w * 260 - weg, d = min + ohne + fest - ziel, vorbei = Date.UTC(jahr, monat + 1, 1) <= heute(), konto = festerLohn() && !Number.isFinite((daten.geprueft[schluessel(jahr, monat)] || {}).konto);
    return `<h2>Dein Monat</h2><div class="karten">${posten('Gearbeitet', '', std(min) + ' Std.')}${Object.keys(GRUND).map(k => [GRUND[k][0], tage.reduce((x, e) => x + (e[2] === k ? e[1] : 0), 0)]).filter(x => x[1]).map(([n, m]) => posten(n, '', std(m) + ' Std.')).join('')}${fest ? posten('Feiertage frei', '', std(fest) + ' Std.') : ''}<div class="summe"><span>Zusammen</span><span>${std(min + ohne + fest)} Std.</span></div></div>
      <p>${Math.abs(d) < .3 ? `Genau deine ${std(ziel)} Std. im Monat` : d > 0 ? `<b>+${std(d)} Std.</b> ${konto ? 'aufs Stundenkonto' : `über deinen ${std(ziel)} Std. im Monat`}` : vorbei ? `<b>−${std(-d)} Std.</b> ${konto ? 'vom Stundenkonto' : `unter deinen ${std(ziel)} Std. im Monat`}` : `Noch <b>${std(-d)}</b> bis zu deinen ${std(ziel)} Std. im Monat`}</p>
      <p class="leise">${weg ? `Abgelehnte Einsätze sind abgezogen: Diesen Monat sind es ${std(ziel)} statt ${std(w * 260)} Std. ` : ''}${std(w * 260)} Std. sind der Durchschnitt übers Jahr. In kurzen Monaten landest du auch bei voller Arbeitszeit etwas darunter, in langen darüber. Das stimmt nur, wenn alle Zettel und freien Tage des Monats in der App sind.</p>`;
  }
  function wochenliste(jahr, monat) {
    if (!wochenstd()) return '';
    const wochen = [...new Set([...daten.zettel.map(z => z.mo), ...Object.keys(GRUND).flatMap(k => daten[k]).map(montag)])].filter(mo => { const d = new Date(mo + 3 * TAG); return d.getUTCFullYear() === jahr && d.getUTCMonth() === monat; }).sort((a, b) => a - b)
      .map(mo => ({ mo, ist: daten.zettel.filter(z => z.mo === mo).reduce((s, z) => s + summe(z), 0) + freiWoche(mo), frei: nachGrund(wochenpaare(mo)), vorbei: mo + 7 * TAG <= heute() })).filter(w => w.ist || [0, 1, 2, 3, 4].some(i => grundAm(w.mo + i * TAG)));
    if (!wochen.length) return '';
    const vz = d => (d < 0 ? '−' : d ? '+' : '±') + std(Math.abs(d));
    return `<h2>Plus und Minus je Woche</h2><div class="karten">${wochen.map(w => posten('KW ' + kw(w.mo).nr, `${std(w.ist)} von ${glatt(soll(w.mo))} Std.${w.frei ? `<br>davon ${w.frei}` : ''}`, w.vorbei ? vz(w.ist - soll(w.mo)) : w.mo > heute() ? 'kommt noch' : 'läuft noch')).join('')}</div>
      <p class="leise">Feiertage von Montag bis Freitag und abgelehnte Einsätze senken das Soll. Wochen ohne Eintrag zählen nicht mit. Eine Woche gehört zu dem Monat, in dem ihr Donnerstag liegt.</p>`;
  }
  /* ---------- Unternehmen: Infos und Suche ---------- */
  const infoZu = name => daten.infos.find(k => k.name === name);
  // Alle Unternehmen aus Zetteln, gemerkten Kunden und Infos, das zuletzt besuchte zuerst
  function unternehmen() {
    const m = new Map(), hol = n => { if (!m.has(n)) m.set(n, { name: n, orte: new Set(), zettel: [], min: 0, tage: new Set() }); return m.get(n); };
    for (const z of [...daten.zettel].sort((x, y) => y.mo - x.mo)) {
      const n = z.kunde.trim(); if (!n) continue;
      const f = hol(n); f.zettel.push(z); f.min += summe(z); if (z.ort.trim()) f.orte.add(z.ort.trim());
      z.tage.forEach((x, i) => { if (x && rechne(x).min) f.tage.add(z.mo + i * TAG); });
    }
    for (const k of daten.kunden) { const f = hol(k.name); if (k.ort) f.orte.add(k.ort); }
    for (const k of daten.infos) hol(k.name);
    return [...m.values()].map(f => ({ ...f, info: infoZu(f.name) || {}, letzte: f.zettel.length ? f.zettel[0].mo : 0 })).sort((x, y) => y.letzte - x.letzte || x.name.localeCompare(y.name, 'de'));
  }
  let suche = '';
  function firmenliste() {
    const worte = suche.toLowerCase().split(/\s+/).filter(Boolean), alle = unternehmen();
    const l = alle.filter(f => { const text = [f.name, ...f.orte, f.info.person, f.info.adresse, f.info.treff].join(' ').toLowerCase(); return worte.every(w => text.includes(w)); });
    return l.length ? `<div class="karten">${l.map(f => `<button class="zeile" data-akt="firma" data-name="${esc(f.name)}"><span class="mitte"><b>${esc(f.name)}</b><span class="leise">${[[...f.orte].slice(0, 2).map(esc).join(', '), f.zettel.length ? `${f.zettel.length} Zettel, ${std(f.min)} Std.` : 'noch kein Zettel'].filter(Boolean).join(' · ')}</span></span>${RECHTS}</button>`).join('')}</div>`
      : `<div class="leer">${LEER}<b>${alle.length ? 'Nichts gefunden' : 'Noch keine Unternehmen'}</b><p class="leise">${alle.length ? 'Versuch es mit einem anderen Wort.' : 'Sie erscheinen hier, sobald du einen Stundenzettel anlegst.'}</p></div>`;
  }
  const vFirmen = () => `<h1 style="padding-top:8px">Unternehmen</h1><input type="text" id="suche" value="${esc(suche)}" placeholder="Name, Ort oder Ansprechpartner" aria-label="Unternehmen suchen" autocomplete="off" enterkeyhint="search"><div id="firmenliste">${firmenliste()}</div>`;
  function firmenknoepfe(f) {
    const tel = (f.info.tel || '').replace(/[^\d+]/g, ''), ort = (f.info.adresse || '').trim() || [...f.orte][0] || '';
    return `${tel.length > 2 ? `<a class="neben" href="tel:${tel}">Anrufen</a>` : ''}${ort ? `<a class="neben" href="https://maps.apple.com/?q=${encodeURIComponent(ort)}" target="_blank" rel="noopener">In Karten öffnen</a>` : ''}`;
  }
  const firma = () => unternehmen().find(f => f.name === ansicht.name) || { name: ansicht.name, orte: new Set(), zettel: [], min: 0, tage: new Set(), info: {} };
  function vFirma() {
    const f = firma(), i = f.info, ort = [...f.orte][0] || '';
    return `<div class="kopf"><button class="link zurueck" data-akt="firmazu">${LINKS}Zurück</button>${f.zettel.length ? '' : '<button class="link rot" data-akt="firmaweg">Entfernen</button>'}</div><h1>${esc(f.name)}</h1><p class="leise">${[...f.orte].map(esc).join(' · ')}</p>
      <div class="doppelt" id="firmenknoepfe">${firmenknoepfe(f)}</div>
      <h2>Infos</h2><div class="karten feld"><label>Ansprechpartner<input type="text" data-info="person" value="${esc(i.person)}" autocomplete="off"></label>
      <label>Telefon<input type="tel" data-info="tel" value="${esc(i.tel)}" autocomplete="off"></label>
      <label>Adresse<input type="text" data-info="adresse" value="${esc(i.adresse)}" placeholder="${esc(ort)}" autocomplete="off"></label>
      <label>Treffpunkt und Notizen<textarea data-info="treff" rows="3" maxlength="1000">${esc(i.treff)}</textarea></label></div>
      <p class="leise">Steht nie auf dem Stundenzettel und bleibt auf diesem Gerät. Erst wenn du auf „In Karten öffnen“ tippst, bekommt Apple die Adresse.</p>
      ${f.zettel.length ? `<h2>Alle Zettel</h2><div class="karten">${f.zettel.map(z => `<button class="zeile" data-akt="oeffne" data-id="${z.id}"><span class="mitte"><b>KW ${kw(z.mo).nr}, ${kurz(z.mo)} – ${datum(z.mo + 6 * TAG)}</b><span class="leise">${std(summe(z))} Std. · ${z.geteilt ? 'abgeschlossen' : fehlt(z)}</span></span>${RECHTS}</button>`).join('')}<div class="summe"><span>${f.tage.size === 1 ? '1 Tag' : f.tage.size + ' Tage'}</span><span>${std(f.min)} Std.</span></div></div>` : ''}`;
  }

  /* ---------- Listen: Monat und Jahr, auch für Excel ---------- */
  // Alle gearbeiteten Schichten in einem Zeitraum, nach Datum und Beginn sortiert
  const eintraege = (von, bis) => daten.zettel.flatMap(z => z.tage.flatMap((x, i) => {
    const r = x && rechne(x), t = z.mo + i * TAG; return r && t >= von && t < bis && (r.min || x.sonst.trim()) ? [{ t, x, r, name: z.kunde.trim() || 'Ohne Namen', ort: z.ort.trim() }] : [];
  })).sort((x, y) => x.t - y.t || (x.r.von ?? 0) - (y.r.von ?? 0));
  const alsTabelle = (name, blaetter) => new File([Tabelle.erzeuge(blaetter)], name, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const alsStd = m => Math.round(m / 60 * 100) / 100, wochentag = t => TAGE[(t - montag(t)) / TAG], kopfzeile = l => l.map(kopf => ({ kopf }));
  const uhren = e => e.r.von === undefined ? ['', ''] : [{ uhr: e.r.von }, { uhr: e.r.bis }];
  function monatsblatt(jahr, monat) {
    const von = Date.UTC(jahr, monat, 1), bis = Date.UTC(jahr, monat + 1, 1), l = eintraege(von, bis);
    if (!l.length && !Object.keys(GRUND).some(k => daten[k].some(t => t >= von && t < bis))) return null;
    const zeilen = [kopfzeile(['Datum', 'Tag', 'Unternehmen', 'Einsatzort', 'Beginn', 'Ende', 'Pause (Std.)', 'Stunden', 'Bemerkung'])];
    for (let t = von; t < bis; t += TAG) {
      const da = l.filter(e => e.t === t), fest = feiertag(t), grund = grundAm(t);
      for (const e of da) zeilen.push([{ tag: t }, wochentag(t), e.name, e.ort, ...uhren(e), e.r.von === undefined ? '' : alsStd(e.r.bis - e.r.von - e.r.min), e.r.min ? alsStd(e.r.min) : '', [fest, e.x.sonst.trim()].filter(Boolean).join(', ')]);
      if (!da.length && (fest || grund)) zeilen.push([{ tag: t }, wochentag(t), '', '', '', '', '', '', fest || GRUND[grund][0]]);
    }
    zeilen.push([{ fett: 'Gesamt' }, '', '', '', '', '', '', { summe: `SUM(H2:H${zeilen.length})`, wert: alsStd(l.reduce((x, e) => x + e.r.min, 0)) }]);
    return { name: `${MONATE[monat]} ${jahr}`, breiten: [12, 12, 26, 28, 9, 9, 13, 10, 30], zeilen };
  }
  function jahreszahlen(jahr) {
    const von = Date.UTC(jahr, 0, 1), bis = Date.UTC(jahr + 1, 0, 1), l = eintraege(von, bis).filter(e => e.r.min), je = new Map(), tage = new Map();
    for (const e of l) {
      const f = je.get(e.name) || { name: e.name, orte: new Set(), tage: new Set(), min: 0 }, d = tage.get(e.t) || { von: Infinity, bis: 0 };
      if (e.ort) f.orte.add(e.ort); f.tage.add(e.t); f.min += e.r.min; je.set(e.name, f);
      d.von = Math.min(d.von, e.r.von); d.bis = Math.max(d.bis, e.r.bis); tage.set(e.t, d);
    }
    return { l, tage: tage.size, min: l.reduce((x, e) => x + e.r.min, 0), je: [...je.values()].sort((x, y) => y.min - x.min), lang: [...tage.values()].filter(d => d.bis - d.von > 480).length,
      frei: Object.keys(GRUND).map(k => [GRUND[k][0], daten[k].filter(t => t >= von && t < bis && !feiertag(t)).length]).filter(x => x[1]) };
  }
  function vJahr() {
    const { jahr } = ansicht, j = jahreszahlen(jahr), tagzahl = n => n === 1 ? '1 Tag' : n + ' Tage';
    return `<div class="kopf"><button class="link zurueck" data-akt="jahrzu">${LINKS}Monat</button></div><section class="tafel"><div class="woche"><button class="pfeil" data-akt="jahrzurueck" aria-label="Voriges Jahr">${LINKS}</button><div><h1>${jahr}</h1><span class="leise">Jahresliste</span></div><button class="pfeil" data-akt="jahrvor" aria-label="Nächstes Jahr">${RECHTS}</button></div>
      <p class="gross">${std(j.min)}<small>Std.</small></p><p class="leise stand">${j.tage === 1 ? '1 Arbeitstag' : j.tage + ' Arbeitstage'}</p></section>
      ${!j.l.length ? `<div class="leer">${LEER}<b>Keine Stunden in diesem Jahr</b></div>` : `<h2>Je Unternehmen</h2><div class="karten">${j.je.map(f => posten(esc(f.name), [[...f.orte].map(esc).join(', '), tagzahl(f.tage.size)].filter(Boolean).join(' · '), std(f.min) + ' Std.')).join('')}</div>
      <h2>Für die Steuer</h2><div class="karten">${posten('Arbeitstage', '', j.tage)}${posten('Davon über 8 Stunden', 'Von Beginn bis Ende, mit Pausen, ohne Fahrt', j.lang)}</div>
      <p class="leise">Wer in der Zeitarbeit an wechselnden Orten arbeitet, kann oft Fahrten und Verpflegung absetzen. Dabei zählt die Zeit von zu Hause bis wieder nach Hause, also auch die Fahrt. Was bei dir gilt, weiß ein Lohnsteuerhilfeverein.</p>
      <button class="haupt" data-akt="jahrexcel">Als Excel-Liste speichern</button>`}
      ${j.frei.length ? `<h2>Nicht gearbeitet</h2><div class="karten">${j.frei.map(([n, x]) => posten(n, '', tagzahl(x))).join('')}</div>` : ''}`;
  }
  function jahresblaetter(jahr) {
    // Genaue Adresse aus den Infos nur, wenn es dort einen einzigen Einsatzort gibt; sonst gilt der Ort vom Zettel
    const j = jahreszahlen(jahr), orte = new Map(j.je.map(f => [f.name, f.orte.size])), adresse = e => { const a = ((infoZu(e.name) || {}).adresse || '').trim(); return orte.get(e.name) > 1 ? e.ort || a : a || e.ort; };
    return [{ name: 'Übersicht ' + jahr, breiten: [30, 44, 10, 12], zeilen: [kopfzeile(['Unternehmen', 'Einsatzorte', 'Tage', 'Stunden']), ...j.je.map(f => [f.name, [...f.orte].join(', '), { ganz: f.tage.size }, alsStd(f.min)]),
      [{ fett: 'Gesamt' }, '', '', { summe: `SUM(D2:D${j.je.length + 1})`, wert: alsStd(j.min) }], [], ['Arbeitstage insgesamt', '', { ganz: j.tage }], ['Davon über 8 Stunden von Beginn bis Ende, ohne Fahrt', '', { ganz: j.lang }], ...j.frei.map(([n, x]) => [n, '', { ganz: x }])] },
    { name: 'Arbeitstage', breiten: [12, 12, 28, 36, 9, 9, 18, 14], zeilen: [kopfzeile(['Datum', 'Tag', 'Unternehmen', 'Einsatzort', 'Beginn', 'Ende', 'Beginn bis Ende', 'Arbeitszeit']), ...j.l.map(e => [{ tag: e.t }, wochentag(e.t), e.name, adresse(e), ...uhren(e), alsStd(e.r.bis - e.r.von), alsStd(e.r.min)]),
      [{ fett: 'Gesamt' }, '', '', '', '', '', '', { summe: `SUM(H2:H${j.l.length + 1})`, wert: alsStd(j.min) }]] }];
  }

  /* ---------- Fehlende Tage, Stundenkonto, geprüfte Monate ---------- */
  // Vergangene Arbeitstage (Mo–Fr) ohne Zettel und ohne Grund, sobald im Monat überhaupt etwas eingetragen ist
  function fehlliste(jahr, monat) {
    const tage = [...monatstage(jahr, monat).tage.values()]; if (!tage.some(e => e.da)) return '';
    const l = tage.filter(e => !e.da && e.t < heute() && e.t - montag(e.t) < 5 * TAG && !feiertag(e.t)).map(e => [e.t, 0, '']);
    if (!l.length) return Date.UTC(jahr, monat + 1, 1) <= heute() ? '<p class="hinweis gut"><b>Alle Arbeitstage haben einen Eintrag.</b></p>' : '';
    return `<h2>Fehlende Tage</h2><div class="karten alt">${bloecke(l).map(b => `<button class="zeile" data-akt="zurwoche" data-t="${b.von}"><span class="mitte"><b>${tagkurz(b.von)}${b.n > 1 ? ' – ' + tagkurz(b.bis) : ''}</b><span class="leise">${b.n > 1 ? b.n + ' Tage' : 'Weder Zettel noch Grund'}</span></span>${RECHTS}</button>`).join('')}</div>
      <p class="leise">Tipp darauf, um einen Zettel oder einen Grund nachzutragen. Hattest du frei, weil du am Wochenende arbeitest, wähle „Ausgleichstag“.</p>`;
  }
  const schluessel = (jahr, monat) => `${jahr}-${zwei(monat + 1)}`;
  // Ab der letzten geprüften Abrechnung weitergerechnet, sonst ab 0. Der laufende Monat zählt noch nicht mit.
  function kontoliste(jahr, monat) {
    if (!festerLohn()) return '';
    const nr = t => { const d = new Date(t); return d.getUTCFullYear() * 12 + d.getUTCMonth(); }, name = n => `${MONATE[n % 12]}${Math.floor(n / 12) === jahr ? '' : ' ' + Math.floor(n / 12)}`;
    const ende = Math.min(jahr * 12 + monat, nr(heute()) - 1), vz = m => (Math.round(m) < 0 ? '−' : Math.round(m) ? '+' : '±') + std(Math.abs(Math.round(m)));
    const anker = Object.entries(daten.geprueft).filter(([, g]) => Number.isFinite(g.konto)).map(([k, g]) => [+k.slice(0, 4) * 12 + +k.slice(5) - 1, g.konto * 60]).filter(x => x[0] <= ende).sort((x, y) => y[0] - x[0])[0];
    const monate = [...new Set([...daten.zettel.flatMap(z => z.tage.flatMap((x, i) => x ? [z.mo + i * TAG] : [])), ...Object.keys(GRUND).flatMap(k => daten[k])].map(nr))].filter(n => n <= ende && (!anker || n > anker[0])).sort((x, y) => x - y);
    if (!anker && !monate.length) return '';
    const l = monate.map(n => [n, [...monatstage(Math.floor(n / 12), n % 12).tage.values()].reduce((x, e) => x + e.min + e.frei + e.weg, 0) - wochenstd() * 260]), stand = (anker ? anker[1] : 0) + l.reduce((x, e) => x + e[1], 0);
    const davor = l.splice(0, Math.max(0, l.length - 6)), luecke = monate.length && ende - (anker ? anker[0] : monate[0] - 1) > monate.length;
    return `<h2>Stundenkonto</h2><div class="karten">${anker ? posten('Stand Ende ' + name(anker[0]), 'laut Abrechnung', vz(anker[1])) : ''}${davor.length ? posten('Bis ' + name(davor[davor.length - 1][0]), '', vz(davor.reduce((x, e) => x + e[1], 0))) : ''}${l.map(([n, m]) => posten(name(n), '', vz(m))).join('')}${l.length ? `<div class="summe"><span>Stand Ende ${name(monate[monate.length - 1])}</span><span>${vz(stand)} Std.</span></div>` : ''}</div>
      <p class="leise">${anker ? '' : 'Die App fängt bei 0 an. Hakst du eine Abrechnung ab, rechnet sie ab dem Stand darauf weiter. '}${luecke ? 'Mindestens ein Monat dazwischen hat keine Einträge und fehlt hier. ' : ''}Der laufende Monat zählt erst mit, wenn er vorbei ist. Es gilt der Stand auf deiner Abrechnung.</p>`;
  }
  const gepruefttext = g => `Geprüft am ${datum(g.am)}${g.anders ? `, ${g.anders === 1 ? '1 Tag wich' : g.anders + ' Tage wichen'} ab` : ''}`;
  function pruefjahr(jahr, monat) {
    const g = daten.geprueft[schluessel(jahr, monat)];
    return `<h2>Abrechnungen ${jahr}</h2><div class="karten feld"><div class="zwoelf">${MONATE.map((n, m) => { const ok = daten.geprueft[schluessel(jahr, m)]; return `<button data-akt="zumonat" data-m="${m}"${ok ? ' class="ok"' : ''}${m === monat ? ' aria-current="true"' : ''} aria-label="${n}, ${ok ? 'geprüft' : 'nicht geprüft'}"><b>${n.slice(0, 3)}</b><span>${ok ? HAKEN : ''}</span></button>`; }).join('')}</div>
      <p class="leise">${MONATE[monat]}: ${g ? gepruefttext(g) : 'noch nicht geprüft'}</p><button class="neben" data-akt="abrechnung">Abrechnung prüfen</button></div>`;
  }
  function vMonat() {
    const { jahr, monat } = ansicht, firmen = new Map(), art = { ...LEERART }; let alles = 0, offene = 0;
    for (const z of daten.zettel) z.tage.forEach((t, i) => {
      const d = new Date(z.mo + i * TAG);
      if (!t || d.getUTCFullYear() !== jahr || d.getUTCMonth() !== monat) return;
      const m = rechne(t).min, name = z.kunde.trim() || 'Ohne Namen', e = firmen.get(name) || { min: 0, tage: new Set() }, b = besondere(z.mo, i, t);
      e.min += m; if (m) e.tage.add(+d); firmen.set(name, e); alles += m; if (!z.sigK) offene += m;
      for (const k in art) art[k] += b[k];
    });
    const liste = [...firmen].sort((x, y) => y[1].min - x[1].min), feste = [...feiertage(jahr)].filter(([ms]) => new Date(ms).getUTCMonth() === monat);
    const ohne = Object.keys(GRUND).flatMap(k => daten[k]).filter(t => { const d = new Date(t); return d.getUTCFullYear() === jahr && d.getUTCMonth() === monat && !feiertag(t); }).sort((a, b) => a - b).map(t => [t, freiMin(montag(t), (t - montag(t)) / TAG), grundAm(t)]), frei = ohne.reduce((x, e) => x + e[1], 0), weg = ohne.reduce((x, e) => x + unbezahlt(montag(e[0]), (e[0] - montag(e[0])) / TAG), 0), fest = feste.reduce((x, [ms]) => x + tagesrest(montag(ms), (ms - montag(ms)) / TAG), 0);
    return `<section class="tafel"><div class="woche"><button class="pfeil" data-akt="monatzurueck" aria-label="Voriger Monat">${LINKS}</button><div><h1>${MONATE[monat]}</h1><span class="leise">${jahr}</span></div><button class="pfeil" data-akt="monatvor" aria-label="Nächster Monat">${RECHTS}</button></div>
      <p class="gross">${std(alles)}<small>Std.</small></p><p class="leise stand">${liste.length === 1 ? '1 Unternehmen' : liste.length + ' Unternehmen'}</p></section>
      ${fehlliste(jahr, monat)}
      ${liste.length ? `<h2>Stunden je Unternehmen</h2><div class="karten">${liste.map(([name, e]) => `<div class="zeile"><span class="mitte"><b>${esc(name)}</b><span class="leise">${e.tage.size === 1 ? '1 Tag' : e.tage.size + ' Tage'}</span><span class="anteil" aria-hidden="true"><i style="width:${alles ? Math.round(e.min / alles * 100) : 0}%"></i></span></span><span class="std">${std(e.min)} Std.</span></div>`).join('')}</div>
      ${offene ? `<p class="leise">Davon ${std(offene)} Std. noch ohne Kundenunterschrift.</p>` : ''}<p class="leise">Pausen sind abgezogen. Nachtschichten zählen zu dem Tag, an dem sie beginnen.</p>`
        : ohne.length ? '' : `<div class="leer">${LEER}<b>Keine Stunden in diesem Monat</b></div>`}
      ${ohne.length ? `<h2>Nicht gearbeitet</h2><div class="karten">${bloecke(ohne).map(b => posten(b.n > 1 ? `${tagkurz(b.von)} – ${tagkurz(b.bis)}` : tagkurz(b.von), GRUND[b.g][0] + (b.n > 1 ? `, ${b.n} Tage` : ''), b.g === 'abgelehnt' ? 'unbezahlt' : b.g === 'ausgleich' ? 'frei' : wochenstd() ? std(b.min) + ' Std.' : '–')).join('')}</div>` : ''}
      ${monatsstand(jahr, monat, alles, ohne, fest, weg)}${kontoliste(jahr, monat)}
      ${art.sa + art.so + art.ft + art.na ? `<h2>Wochenende${art.na ? ', Feiertage und Nacht' : ' und Feiertage'}</h2><div class="karten">${[['Samstag', art.sa], ['Sonntag', art.so], ['Feiertag', art.ft], ['Nacht', art.na]].filter(x => x[1]).map(([n, m]) => posten(n, '', std(m) + ' Std.')).join('')}</div><p class="leise">Schon in den Stunden oben enthalten. Nach Mitternacht zählt der neue Tag. Fällt ein Feiertag auf einen Sonntag, zählt er als Feiertag.</p>` : ''}
      ${wochenliste(jahr, monat)}${lohnliste(alles, art, frei, fest, weg)}
      ${pruefjahr(jahr, monat)}
      <h2>Listen</h2><div class="karten feld"><button class="neben" data-akt="monatexcel">${MONATE[monat]} als Excel-Liste speichern</button><button class="neben" data-akt="jahr">Jahresliste ${jahr} ansehen</button></div>
      ${feste.length ? `<h2>Feiertage in NRW</h2><div class="karten">${feste.map(([ms, n]) => posten(n, '', TAGE[(new Date(ms).getUTCDay() + 6) % 7].slice(0, 2) + ' ' + kurz(ms))).join('')}</div>` : ''}`;
  }

  /* ---------- Abrechnung prüfen ---------- */
  async function pruefeAbrechnung(bytes, passwort) {
    try { ansicht = { art: 'abrechnung', a: await Abrechnung.lesen(bytes, passwort) }; }
    catch (e) {
      ansicht = { art: 'abrechnung', bytes: e.message === 'passwort' ? bytes : null, fehler: { passwort: passwort ? 'Das Passwort stimmt nicht.' : '', verschluesselung: 'Diese Art Passwortschutz kann die App nicht öffnen.', unbekannt: 'Darin habe ich keine Abrechnung erkannt. Die App kann nur Abrechnungen lesen, die so aufgebaut sind wie die von LeViva, und keine Fotos oder Scans.' }[e.message] ?? 'Die Datei lässt sich nicht lesen.' };
    }
    zeige(); const f = $('#pw'); if (f) f.focus();
  }
  // Was die App für einen Monat kennt, je Tag: gearbeitete Minuten und freie Minuten mit Grund
  function monatstage(jahr, monat) {
    const tage = new Map(), art = { ...LEERART };
    for (let t = Date.UTC(jahr, monat, 1); new Date(t).getUTCMonth() === monat; t += TAG) {
      const mo = montag(t), i = (t - mo) / TAG, e = { t, min: 0, zettel: false, grund: grundAm(t) ? GRUND[grundAm(t)][0] : feiertag(t) && i < 5 ? 'Feiertag frei' : '' };
      for (const z of daten.zettel) if (z.mo === mo && z.tage[i]) { e.zettel = true; e.min += rechne(z.tage[i]).min; const b = besondere(mo, i, z.tage[i]); for (const k in art) art[k] += b[k]; }
      e.weg = unbezahlt(mo, i); e.frei = feiertag(t) ? tagesrest(mo, i) : freiMin(mo, i); e.da = e.zettel || !!grundAm(t); tage.set(new Date(t).getUTCDate(), e);
    }
    return { tage, art };
  }
  const deut = (z, st = 2) => z.toLocaleString('de-DE', { minimumFractionDigits: st, maximumFractionDigits: st });
  function vAbrechnung() {
    const kopf = `<div class="kopf"><button class="link zurueck" data-akt="monatauf">${LINKS}Monat</button></div>`, a = ansicht.a, l = daten.lohn;
    const geheim = '<p class="leise">Die App liest die Datei nur auf diesem Gerät. Datei und Passwort werden nicht gespeichert. Beim Abhaken merkt sie sich nur das Datum, die Zahl der abweichenden Tage und den Stand deines Stundenkontos.</p>';
    if (!a) return kopf + `<h1>Abrechnung prüfen</h1>${ansicht.bytes ? `<div class="karten feld"><label>Passwort der PDF<input type="password" id="pw" autocomplete="off"></label><p class="fehler">${ansicht.fehler || ''}</p><button class="haupt" data-akt="pwoeffnen">Öffnen</button></div>` : `<p class="hinweis">${ansicht.fehler}</p><button class="haupt" data-akt="abrechnung">Andere Datei wählen</button>`}${geheim}`;
    const { tage, art } = monatstage(a.jahr, a.monat), liste = [...tage.values()], da = liste.some(e => e.da);
    const vz = d => `<span class="${d < 0 ? 'minus' : 'mehr'}">${d < 0 ? '−' : '+'}${deut(Math.abs(d))}</span>`, ok = '<span class="gleich">stimmt</span>';
    const anders = []; let app = 0;
    for (const [nr, e] of tage) {
      const p = a.tage.get(nr), soll = (e.min + e.frei) / 60; app += soll;
      if (typeof p === 'string' ? e.min || (soll && !a.freiBezahlt) : Math.abs((p || 0) - soll) > .009) anders.push([e, p, soll]);
    }
    if (da) ansicht.anders = anders.length;
    const haken = daten.geprueft[schluessel(a.jahr, a.monat)], vorher = daten.geprueft[a.monat ? schluessel(a.jahr, a.monat - 1) : schluessel(a.jahr - 1, 11)];
    const stund = p => typeof p === 'string' ? `„${esc(p)}“` : p ? deut(p) + ' Std.' : 'nichts';
    const vergleich = (name, x, y) => posten(name, `App: ${deut(x)} · Abrechnung: ${deut(y)}`, Math.abs(x - y) < .009 ? ok : vz(y - x));
    const zeile = (name, m, x) => m || x ? vergleich(name, m / 60, x ? x.stunden : 0) : '';
    const eigen = zahl(l.stunde), basis = zahl(l.basis) || eigen, neu = [['stunde', a.stundenlohn], ['basis', a.grundlohn], ['so', a.prozent.so], ['ft', a.prozent.ft], ['na', a.prozent.na]].filter(([k, v]) => v && zahl(l[k]) !== v);
    const ziel = (wochenstd() || 0) * 260 - liste.reduce((x, e) => x + e.weg, 0), fixzuwenig = festerLohn() && a.stunden < ziel / 60 - .02, rechen = a.arten.filter(x => !x.stimmt);
    return kopf + `<h1>Abrechnung ${MONATE[a.monat]} ${a.jahr}</h1>
      ${!da ? `<p class="hinweis">Für ${MONATE[a.monat]} sind noch keine Zettel in der App. Vergleichen kann sie deshalb nur den Lohn. Die Stunden je Tag stehen unten.</p>`
        : anders.length ? `<p class="hinweis"><b>${anders.length === 1 ? '1 Tag weicht ab.' : anders.length + ' Tage weichen ab.'}</b> Prüfe zuerst, ob alle Zettel und freien Tage in der App sind.</p>` : '<p class="hinweis gut"><b>Alle Tage stimmen überein.</b></p>'}
      ${fixzuwenig ? `<p class="hinweis">Bezahlt wurden <b>${deut(a.stunden)} Std.</b>, nicht die festen ${std(ziel)}. Hast du einen Einsatz abgelehnt? Dann markier den Tag in der Woche als „Abgelehnt“. Sonst schau in deinen Vertrag oder frag nach.<span class="wahlzeile"><button class="link" data-akt="nachstunden">App auf echte Stunden umstellen</button></span></p>` : ''}
      ${da ? `${anders.length ? `<h2>Abweichende Tage</h2><div class="karten">${anders.map(([e, p, s]) => posten(tagkurz(e.t), `App: ${s ? deut(s) + ' Std.' : 'nichts'}${e.grund && e.frei ? ' (' + e.grund + ')' : ''} · Abrechnung: ${stund(p)}`, vz((typeof p === 'number' ? p : 0) - s))).join('')}</div>${anders.some(x => typeof x[1] === 'string') ? '<p class="leise">Buchstaben wie „FE“ sind Kürzel der Firma für Tage ohne bezahlte Stunden. Frag nach, was sie bedeuten.</p>' : ''}` : ''}
      <h2>Stunden</h2><div class="karten">${vergleich('Gesamt', app, a.stunden)}${zeile('Sonntag', zahl(l.so) ? art.zso : art.so, a.so)}${zeile('Feiertag', zahl(l.ft) ? art.zft : art.ft, a.ft)}${zeile('Nacht', art.zna, a.na)}${a.konto === undefined ? '' : vorher && Number.isFinite(vorher.konto) ? vergleich('Stundenkonto', vorher.konto + app - a.stunden, a.konto) : posten('Stundenkonto', 'Stand laut Abrechnung', deut(a.konto))}</div>` : ''}
      <h2>Lohn laut Abrechnung</h2><div class="karten">${a.arten.map(x => posten(esc(x.name), x.stunden ? `${deut(x.stunden)} Std. × ${euro(x.preis)}${x.stimmt ? '' : '<br><span class="minus">Ergibt nach App ' + euro(Math.round(x.stunden * x.preis * 100) / 100) + '</span>'}` : '', euro(x.brutto))).join('')}<div class="summe"><span>Brutto</span><span>${euro(a.arten.reduce((x, y) => x + y.brutto, 0))}</span></div></div>
      <p class="leise">${rechen.length ? 'Mindestens eine Zeile ist nicht richtig ausgerechnet.' : 'Alle Zeilen sind richtig ausgerechnet.'} Steuern und Netto prüft die App nicht.</p>
      ${a.stundenlohn ? `<h2>Deine Lohnwerte</h2><div class="karten">${[['Stundenlohn', eigen, a.stundenlohn, euro], ['Grundlohn für Zuschläge', basis, a.grundlohn, euro], ['Zuschlag Sonntag', zahl(l.so), a.prozent.so, x => x + ' %'], ['Zuschlag Feiertag', zahl(l.ft), a.prozent.ft, x => x + ' %'], ['Zuschlag Nacht', zahl(l.na), a.prozent.na, x => x + ' %']].filter(x => x[2]).map(([n, x, y, f]) => posten(n, `App: ${x ? f(x) : 'leer'} · Abrechnung: ${f(y)}`, x === y ? ok : '<span class="minus">anders</span>')).join('')}</div>${neu.length ? '<button class="neben" data-akt="uebernimm">Werte der Abrechnung übernehmen</button>' : ''}` : ''}
      ${da ? '' : `<h2>Stunden je Tag laut Abrechnung</h2><div class="karten">${[...a.tage].filter(x => x[1]).map(([nr, p]) => posten(tagkurz(Date.UTC(a.jahr, a.monat, nr)), '', stund(p))).join('')}<div class="summe"><span>Gesamt</span><span>${deut(a.stunden)} Std.</span></div></div>`}
      ${haken ? `<p class="hinweis gut abstand"><b>${gepruefttext(haken)}</b><button class="link" data-akt="hakenweg">Haken entfernen</button></p>` : `<button class="haupt" data-akt="abhaken">${MONATE[a.monat]} als geprüft abhaken</button>`}
      <button class="neben" data-akt="abrechnung">Andere Abrechnung wählen</button>${geheim}`;
  }

  const monatstext = () => wochenstd() ? `${glatt(wochenstd() * 60)} Std. pro Woche sind im Schnitt ${std(wochenstd() * 260)} Std. im Monat.` : '';
  const lohnfehler = () => zahl(daten.lohn.woche) > 60 ? 'Bitte die Stunden pro Woche eintragen, nicht pro Monat.' : zahl(daten.lohn.na) && (daten.lohn.nv || '23:00') === (daten.lohn.nb || '06:00') ? 'Beginn und Ende der Nacht sind gleich.' : ['woche', 'stunde', 'basis', 'so', 'ft', 'na'].some(k => String(daten.lohn[k] ?? '').trim() && zahl(daten.lohn[k]) === null) ? 'Bitte nur Zahlen eintragen, zum Beispiel 7,5.' : '';

  function vSichern() {
    return `<div class="kopf"><button class="link" data-akt="abbruch">Abbrechen</button></div><h1>Sicherung speichern</h1>
      <div class="karten feld"><p class="leise">In der Sicherung stehen deine Unterschrift, deine Zettel und dein Lohn. Mit einem Passwort kann sie niemand sonst lesen.</p>
      <label>Neues Passwort (mindestens 8 Zeichen)<input type="password" id="pw" autocomplete="new-password"></label><label>Passwort wiederholen<input type="password" id="pw2" autocomplete="new-password"></label>
      <p class="fehler" id="pwfehler"></p><button class="haupt" data-akt="sichernmit">Mit Passwort speichern</button></div>
      <p class="hinweis abstand"><b>Schreib dir das Passwort auf.</b> Die App speichert es nicht. Ohne Passwort lässt sich diese Sicherung nie wieder öffnen.</p>
      <button class="neben" data-akt="sichernohne">Ohne Passwort speichern</button>`;
  }
  function vEntsperren() {
    return `<div class="kopf"><button class="link" data-akt="einrichten">Abbrechen</button></div><h1>Sicherung öffnen</h1>
      <div class="karten feld"><label>Passwort dieser Sicherung<input type="password" id="pw" autocomplete="off"></label><p class="fehler">${ansicht.fehler}</p><button class="haupt" data-akt="entsperre">Öffnen</button></div>`;
  }

  /* ---------- Anleitung ---------- */
  function vAnleitung() {
    const l = [
      istIOS && !alsApp && ['Auf den Home-Bildschirm legen', 'Tippe unten auf „Teilen“ und dann auf „Zum Home-Bildschirm“. Öffne die App danach immer von dort.'],
      ['Einrichten', 'Lade einmal die leere LeViva-Vorlage „Zeitnachweise“, trag deinen Namen ein und unterschreibe mit dem Finger.'],
      ['Zettel anlegen', 'Tippe in der Woche auf „Neuer Stundenzettel“ und trag deine Zeiten ein. Jedes Unternehmen bekommt einen eigenen Zettel.'],
      ['Unterschreiben lassen', 'Gib dem Kunden dein Handy. Er prüft die Stunden und unterschreibt mit dem Finger.'],
      ['PDF verschicken', 'Schick das fertige PDF an deine Firma und heb es selbst auf. Die Unterschrift des Kunden wird danach aus der App gelöscht.'],
      ['Sicherung machen', 'Speichere ab und zu eine Sicherung unter „Einrichten“. Ist das Handy weg, sind sonst auch deine Zettel weg.']].filter(Boolean);
    return `${ansicht.zurueck ? `<div class="kopf"><button class="link zurueck" data-akt="einrichten">${LINKS}Einrichten</button></div>` : ''}<h1${ansicht.zurueck ? '' : ' style="padding-top:8px"'}>So funktioniert die App</h1>
      <div class="karten anleitung">${l.map(([n, x], i) => `<div class="zeile"><span class="nummer" aria-hidden="true">${i + 1}</span><span class="mitte"><b>${n}</b><span class="leise">${x}</span></span></div>`).join('')}</div>
      <p class="leise">Alles bleibt auf diesem Gerät, es gibt kein Konto und keine Anmeldung. Die App passt nur zur Vorlage von LeViva und kennt die Feiertage in Nordrhein-Westfalen.</p>
      ${ansicht.zurueck ? '' : '<button class="haupt" data-akt="los">Los geht’s</button>'}`;
  }

  function vEinrichten() {
    const v = localStorage.getItem('sz.vorlage');
    return `<h1 style="padding-top:8px">Einrichten</h1>
      <h2>${punkt(v)}Vorlage</h2><div class="karten feld"><p>${v ? 'Die LeViva-Vorlage ist geladen.' : 'Wähle einmal das leere PDF „Zeitnachweise“ von LeViva aus.'}</p><p class="leise">Die Vorlage selbst wird nie verändert. Jeder Stundenzettel wird ein neues PDF.</p>
      <button class="${v ? 'neben' : 'haupt'}" data-akt="vorlage">${v ? 'Andere Datei wählen' : 'PDF auswählen'}</button></div>
      <h2>${punkt(daten.name.trim())}Dein Name</h2><div class="karten feld"><label>So steht er auf dem Stundenzettel<input type="text" data-feld="name" value="${esc(daten.name)}" autocomplete="name"></label></div>
      <h2>${punkt(daten.sig)}Deine Unterschrift</h2><div class="karten feld">${daten.sig ? '<div class="klein"><canvas></canvas></div>' : ''}<button class="${daten.sig ? 'neben' : 'haupt'}" data-akt="ich">${daten.sig ? 'Neu unterschreiben' : 'Unterschreiben'}</button></div>
      <h2>Lohn und Arbeitszeit</h2><div class="karten feld"><p class="leise">Freiwillig, für Plus- und Minusstunden und die Lohnschätzung im Monat. Steht nie auf dem Stundenzettel und bleibt auf diesem Gerät.</p>
      <div class="paar">${[['woche', 'Stunden pro Woche'], ['stunde', 'Stundenlohn in €'], ['basis', 'Grundlohn in €'], ['so', 'Zuschlag Sonntag in %'], ['ft', 'Zuschlag Feiertag in %'], ['na', 'Zuschlag Nacht in %']].map(([k, n]) => `<label>${n}<input type="text" inputmode="decimal" data-lohn="${k}" value="${esc(daten.lohn[k])}" autocomplete="off"></label>`).join('')}</div>
      <div class="paar"><label>Nacht von<input type="time" data-lohn="nv" value="${esc(daten.lohn.nv || '23:00')}"></label><label>Nacht bis<input type="time" data-lohn="nb" value="${esc(daten.lohn.nb || '06:00')}"></label></div><p class="leise">Grundlohn: der Lohn ohne Zulage, er steht auf der Abrechnung. Zuschläge gibt es oft nur darauf. Den Nachtzuschlag nur ausfüllen, wenn du einen bekommst.</p>
      <p class="leise">Was bekommst du jeden Monat bezahlt?</p><div class="wahl" role="group" aria-label="Bezahlung"><button data-akt="lohnart" data-k="" class="g-ohne" aria-pressed="${daten.lohn.art !== 'stunden'}">Feste Stunden</button><button data-akt="lohnart" data-k="stunden" class="g-ohne" aria-pressed="${daten.lohn.art === 'stunden'}">Echte Stunden</button></div>
      <p class="leise" id="monatstext">${monatstext()}</p><p class="fehler" id="lohnfehler">${lohnfehler()}</p></div>
      <h2>Sicherung</h2><div class="karten feld"><p class="leise">Speichert Zettel, freie Tage, geprüfte Monate, Unternehmen mit Infos, Vorlage, Name, Lohnangaben und deine Unterschrift in einer Datei. Kundenunterschriften sind nicht dabei. Beim Speichern kannst du ein Passwort festlegen.</p>
      <p class="leise">${daten.gesichert ? `Letzte Sicherung: <b>${datum(daten.gesichert)}</b>` : 'Du hast noch keine Sicherung.'} Am sichersten liegt sie in iCloud Drive, nicht nur auf dem iPhone.</p>
      <button class="neben" data-akt="sichern">Sicherung speichern</button><button class="neben" data-akt="einlesen">Sicherung einlesen</button></div>
      <p class="leise">Alles bleibt auf diesem Gerät. Wenn du die App löschst, sind auch die Stundenzettel weg. Teile oder sichere fertige PDFs deshalb gleich.</p>
      <button class="link breit" data-akt="anleitung">Anleitung ansehen</button><button class="link breit" data-akt="updateSuchen">Nach Update suchen</button><p class="leise" style="text-align:center;margin-top:0">App-Version ${APP_VERSION}</p>`;
  }

  /* ---------- Unterschrift zeichnen ---------- */
  let striche = [];
  function male(c, s, einpassen) {
    const r = { width: c.offsetWidth, height: c.offsetHeight }, d = devicePixelRatio || 1; // Maße ohne Drehung
    c.width = r.width * d; c.height = r.height * d;
    const g = c.getContext('2d'); g.scale(d, d); g.lineWidth = einpassen ? 1.8 : 2.6; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#0d216b';
    let f = 1, dx = 0, dy = 0;
    if (einpassen) {
      const xs = s.flat().map(p => p[0]), ys = s.flat().map(p => p[1]);
      const x0 = Math.min(...xs), y0 = Math.min(...ys), b = Math.max(...xs) - x0 || 1, h = Math.max(...ys) - y0 || 1;
      f = Math.min((r.width - 24) / b, (r.height - 16) / h, 1); dx = (r.width - b * f) / 2 - x0 * f; dy = (r.height - h * f) / 2 - y0 * f;
    }
    for (const l of s) {
      g.beginPath(); g.moveTo(l[0][0] * f + dx, l[0][1] * f + dy);
      if (l.length === 1) g.lineTo(l[0][0] * f + dx + 0.1, l[0][1] * f + dy);
      for (const p of l.slice(1)) g.lineTo(p[0] * f + dx, p[1] * f + dy);
      g.stroke();
    }
  }
  function starteStift() {
    const c = $('.pad canvas'); striche = []; male(c, striche);
    let aktiv = null;
    const rund = v => Math.round(v * 10) / 10;
    const stelle = e => {
      const r = c.getBoundingClientRect();
      return matchMedia('(orientation: portrait)').matches // Inhalt ist um 90° gedreht
        ? [rund(e.clientY - r.top), rund(r.right - e.clientX)] : [rund(e.clientX - r.left), rund(e.clientY - r.top)];
    };
    c.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
    c.addEventListener('pointerdown', e => {
      if (aktiv !== null) return;
      aktiv = e.pointerId; try { c.setPointerCapture(aktiv); } catch (x) { /* unnötig */ }
      striche.push([stelle(e)]); male(c, striche);
    });
    c.addEventListener('pointermove', e => {
      if (e.pointerId !== aktiv) return;
      const l = striche[striche.length - 1], g = c.getContext('2d');
      const alle = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      for (const x of alle.length ? alle : [e]) {
        const p = stelle(x), v = l[l.length - 1];
        if (Math.hypot(p[0] - v[0], p[1] - v[1]) < 1.5) continue;
        l.push(p); g.beginPath(); g.moveTo(...v); g.lineTo(...p); g.stroke();
      }
    });
    const ende = e => { if (e.pointerId === aktiv) aktiv = null; };
    c.addEventListener('pointerup', ende); c.addEventListener('pointercancel', ende);
  }
  // Beim Drehen des iPhones die Zeichnung behalten
  addEventListener('resize', () => {
    const c = $('.pad canvas'); if (c) male(c, striche);
    const k = $('.klein canvas'); if (k && daten.sig) male(k, daten.sig, true);
  });
  const genug = s => s.reduce((n, l) => n + l.length, 0) >= 8;

  /* ---------- Bedienung ---------- */
  function vorschlag(z, i) {
    const aus = t => t && t.von && t.bis;
    let t = z.tage.slice(0, i).reverse().find(aus) || z.tage.find(aus);
    if (!t && z.kunde.trim()) {
      const alt = daten.zettel.filter(a => a !== z && a.kunde.trim() === z.kunde.trim() && a.tage.some(aus)).sort((a, b) => b.mo - a.mo)[0];
      if (alt) t = [...alt.tage].reverse().find(aus);
    }
    return t ? { von: t.von, bis: t.bis, p: t.p.map(p => [...p]), sonst: '' } : { von: '', bis: '', p: [['', '']], sonst: '' };
  }

  const tu = {
    zurueck() { woche -= 7 * TAG; zeige(); }, vor() { woche += 7 * TAG; zeige(); }, jetzt() { woche = montag(heute()); zeige(); },
    woche() { ansicht = { art: 'woche' }; zeige(); }, einrichten() { ansicht = { art: 'einrichten' }; zeige(); },
    monat() { const d = new Date(woche + 3 * TAG); ansicht = { art: 'monat', jahr: d.getUTCFullYear(), monat: d.getUTCMonth() }; zeige(); },
    monatvor(_, um = 1) { const d = new Date(Date.UTC(ansicht.jahr, ansicht.monat + um, 1)); ansicht = { art: 'monat', jahr: d.getUTCFullYear(), monat: d.getUTCMonth() }; zeige(); },
    monatzurueck() { tu.monatvor(null, -1); },
    grund(b) { grund = b.dataset.k; zeige(false); $(`[data-akt=grund][data-k=${grund}]`).focus({ preventScroll: true }); },
    frei(b) {
      const t = woche + b.dataset.i * TAG, weg = grundAm(t) === grund;
      for (const k in GRUND) daten[k] = daten[k].filter(x => x !== t); // ein Tag hat immer nur einen Grund
      if (!weg) daten[grund].push(t);
      speichern(); zeige(false); const k = $(`[data-akt=frei][data-i="${b.dataset.i}"]`); if (k) k.focus({ preventScroll: true });
    },
    neu() {
      const z = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), mo: woche, kunde: '', ort: '', tage: Array(7).fill(null), sigM: null, sigK: null, geteilt: false };
      daten.zettel.push(z); speichern(); offen = -1; ansicht = { art: 'zettel', id: z.id }; zeige();
    },
    oeffne(b) { offen = -1; ansicht = { art: 'zettel', id: b.dataset.id }; woche = zettel().mo; zeige(); },
    loeschen() {
      const z = zettel(), leer = !z.kunde && !z.tage.some(Boolean);
      if (!leer && !confirm(`Stundenzettel${z.kunde ? ' für ' + z.kunde : ''} löschen? Das lässt sich nicht rückgängig machen.`)) return;
      daten.zettel = daten.zettel.filter(a => a !== z); speichern(); tu.woche();
    },
    nimm(b) { const k = ansicht.bekannt[b.dataset.i], z = zettel(); z.kunde = k.name; z.ort = k.ort; speichern(); zeige(false); },
    tag(b) {
      const i = +b.dataset.i, z = zettel();
      if (!z.tage[i]) { z.tage[i] = vorschlag(z, i); offen = i; speichern(); } else offen = offen === i ? -1 : i;
      zeige(false);
    },
    tagweg(b) { zettel().tage[b.dataset.i] = null; offen = -1; speichern(); zeige(false); },
    pause(b) { zettel().tage[b.dataset.i].p.push(['', '']); speichern(); zeige(false); },
    pauseweg(b) { zettel().tage[b.dataset.i].p.splice(b.dataset.j, 1); speichern(); zeige(false); },
    ichrein() {
      const z = zettel();
      if (!daten.sig) { ansicht = { art: 'ich', zurueck: ansicht }; zeige(); return; }
      const p = problem(z); if (p) { melde(p); return; }
      z.sigM = { datum: datum(heute()), s: daten.sig }; speichern(); zeige(false);
    },
    ichraus() { zettel().sigM = null; speichern(); zeige(false); },
    kunde() {
      const z = zettel(), p = problem(z); if (p) { melde(p); return; }
      const knapp = z.tage.flatMap((x, i) => !x ? [] : [pausenhinweis(x) && 'Zu wenig Pause eingetragen.', ...zeithinweise(z.mo + i * TAG, z)].filter(Boolean).map(h => `${TAGE[i]}: ${h}`));
      if (knapp.length && !confirm('Bitte noch einmal ansehen:\n\n' + knapp.join('\n\n') + '\n\nMöchtest du trotzdem weitermachen? Mit „Abbrechen“ kannst du die Zeiten noch einmal prüfen.')) return;
      ansicht = { art: 'kunde', id: ansicht.id }; zeige();
    },
    ich() { ansicht = { art: 'ich', zurueck: ansicht }; zeige(); },
    abbruch() { ansicht = ansicht.art === 'stift' ? { art: 'kunde', id: ansicht.id } : ansicht.art === 'kunde' ? { art: 'zettel', id: ansicht.id } : ansicht.zurueck; zeige(); },
    stift() { ansicht = { art: 'stift', id: ansicht.id }; zeige(); },
    wisch() { striche = []; male($('.pad canvas'), striche); },
    fertig() {
      if (!genug(striche)) { $('.wer').textContent = 'Bitte erst im weißen Feld unterschreiben.'; return; }
      if (ansicht.art === 'ich') { daten.sig = striche; if (speichern()) tu.abbruch(); return; }
      const z = zettel(); z.sigK = { datum: datum(heute()), s: striche }; merkeKunde(z);
      if (!speichern()) { z.sigK = null; return; }
      ansicht = { art: 'zettel', id: z.id }; zeige(); melde('Unterschrift gespeichert.');
    },
    aendern() {
      if (!confirm('Beim Ändern werden beide Unterschriften entfernt. Der Kunde muss danach neu unterschreiben. Trotzdem ändern?')) return;
      const z = zettel(); z.sigK = z.sigM = null; z.geteilt = false; delete z.fertigAm; speichern(); zeige();
    },
    teile() { const z = zettel(), p = problem(z); if (p) { melde(p); return; } teilen([z]); },
    alle() { teilen(daten.zettel.filter(z => z.mo === woche && bereit(z))); },
    zurwoche(b) { woche = montag(+b.dataset.t); tu.woche(); },
    zumonat(b) { ansicht = { art: 'monat', jahr: ansicht.jahr, monat: +b.dataset.m }; zeige(); },
    abhaken() { const a = ansicht.a; daten.geprueft[schluessel(a.jahr, a.monat)] = { am: heute(), konto: a.konto, anders: ansicht.anders }; speichern(); zeige(false); melde(MONATE[a.monat] + ' ist abgehakt.'); },
    hakenweg() { const a = ansicht.a; delete daten.geprueft[schluessel(a.jahr, a.monat)]; speichern(); zeige(false); },
    abrechnung() { $('#abrechnung').click(); },
    pwoeffnen() { const p = $('#pw').value; if (p) pruefeAbrechnung(ansicht.bytes, p); },
    monatauf() { const a = ansicht.a; if (a) { ansicht = { art: 'monat', jahr: a.jahr, monat: a.monat }; zeige(); } else tu.monat(); },
    lohnart(b) { daten.lohn.art = b.dataset.k; speichern(); zeige(false); },
    nachstunden() { daten.lohn.art = 'stunden'; speichern(); zeige(false); melde('Die App rechnet jetzt mit den echten Stunden.'); },
    uebernimm() {
      const a = ansicht.a, komma = z => String(z).replace('.', ','), l = daten.lohn;
      l.stunde = a.stundenlohn.toFixed(2).replace('.', ','); l.basis = a.grundlohn.toFixed(2).replace('.', ',');
      for (const k of ['so', 'ft', 'na']) if (a.prozent[k]) l[k] = komma(a.prozent[k]);
      speichern(); zeige(false); melde('Übernommen.');
    },
    vorlage() { $('#datei').click(); }, sichern() { ansicht = { art: 'sichern', zurueck: ansicht }; zeige(); }, sichernohne() { sichern(''); },
    async sichernmit(b) {
      const p = $('#pw').value, f = p.length < 8 ? 'Das Passwort braucht mindestens 8 Zeichen.' : p !== $('#pw2').value ? 'Die beiden Passwörter sind nicht gleich.' : '';
      $('#pwfehler').textContent = f; if (f || b.disabled) return;
      b.disabled = true; try { await sichern(p); } finally { b.disabled = false; }
    },
    entsperre() { const p = $('#pw').value; if (p) entsperren(p); },
    anleitung() { ansicht = { art: 'anleitung', zurueck: true }; zeige(); }, los() { daten.begruesst = true; speichern(); tu.einrichten(); },
    firmen() { ansicht = { art: 'firmen' }; zeige(); },
    firma(b) {
      const name = b.dataset.name ?? zettel().kunde.trim(); if (!name) { melde('Bitte zuerst den Namen des Kunden eintragen.'); return; }
      ansicht = { art: 'firma', name, zurueck: ansicht }; zeige();
    },
    firmazu() { ansicht = ansicht.zurueck; zeige(); },
    firmaweg() {
      if (!confirm(`„${ansicht.name}“ mit allen Infos aus der Liste entfernen?`)) return;
      daten.infos = daten.infos.filter(k => k.name !== ansicht.name); daten.kunden = daten.kunden.filter(k => k.name !== ansicht.name); speichern(); tu.firmen();
    },
    jahr() { ansicht = { art: 'jahr', jahr: ansicht.jahr, monat: ansicht.monat }; zeige(); },
    jahrvor(_, um = 1) { ansicht.jahr += um; zeige(); }, jahrzurueck() { tu.jahrvor(null, -1); },
    jahrzu() { ansicht = { art: 'monat', jahr: ansicht.jahr, monat: ansicht.monat }; zeige(); },
    async monatexcel() {
      const { jahr, monat } = ansicht, b = monatsblatt(jahr, monat); if (!b) { melde('In diesem Monat ist noch nichts eingetragen.'); return; }
      if (await ausgeben([alsTabelle(`Stunden_${schluessel(jahr, monat)}.xlsx`, [b])])) melde('Excel-Liste erstellt.');
    },
    async jahrexcel() { if (await ausgeben([alsTabelle(`Jahresliste_${ansicht.jahr}.xlsx`, jahresblaetter(ansicht.jahr))])) melde('Excel-Liste erstellt.'); },
    spaeter() { daten.spaeter = heute(); speichern(); zeige(false); melde('Ich erinnere dich in einer Woche wieder.'); }, updateSuchen, einlesen() { $('#sicherung').click(); }
  };

  app.addEventListener('click', e => { const b = e.target.closest('[data-akt]'); if (b) tu[b.dataset.akt](b); });
  $('#tabs').addEventListener('click', e => {
    const b = e.target.closest('[data-akt]'); if (!b) return;
    // nochmal auf „Woche“ tippen springt zur aktuellen Woche
    tu[b.dataset.akt === 'woche' && ansicht.art === 'woche' ? 'jetzt' : b.dataset.akt](b);
  });

  app.addEventListener('input', e => {
    const f = e.target, d = f.dataset;
    if (d.lohn) { daten.lohn[d.lohn] = f.value; speichern(); $('#lohnfehler').textContent = lohnfehler(); $('#monatstext').textContent = monatstext(); return; }
    if (f.id === 'suche') { suche = f.value; $('#firmenliste').innerHTML = firmenliste(); return; }
    if (d.info) {
      let k = infoZu(ansicht.name); if (!k) daten.infos.push(k = { name: ansicht.name, person: '', tel: '', adresse: '', treff: '' });
      k[d.info] = f.value; if (!k.person && !k.tel && !k.adresse && !k.treff) daten.infos = daten.infos.filter(x => x !== k);
      speichern(); $('#firmenknoepfe').innerHTML = firmenknoepfe(firma()); return;
    }
    if (d.feld === 'name') { daten.name = f.value; speichern(); $$('#app h2')[1].firstElementChild.outerHTML = punkt(f.value.trim()); return; }
    const z = ansicht.art === 'zettel' && zettel(); if (!z || z.sigK) return;
    if (d.tag === undefined) z[d.feld] = f.value;
    else {
      const t = z.tage[d.tag];
      if (d.p !== undefined) t.p[d.p][d.k] = f.value; else t[d.feld] = f.value;
      const r = rechne(t);
      $('#std' + d.tag).textContent = r.fehler ? 'unvollständig' : r.ohne ? 'ohne Stunden' : std(r.min) + ' Std.';
      $('#fehler' + d.tag).textContent = r.fehler; $('#hinweis' + d.tag).textContent = tageshinweis(z, +d.tag); $('#gesamt').textContent = std(summe(z)) + ' Std.';
    }
    speichern();
  });

  $('#datei').addEventListener('change', async e => {
    const d = e.target.files[0]; e.target.value = ''; if (!d) return;
    const b = new Uint8Array(await d.arrayBuffer());
    if (!StundenzettelPDF.vorlagePasst(b)) { melde('Das ist nicht die leere LeViva-Vorlage, auf die die App eingestellt ist.'); return; }
    let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192));
    try { localStorage.setItem('sz.vorlage', btoa(s)); } catch (x) { melde('Der Speicher ist voll.'); return; }
    zeige(false); melde('Vorlage geladen.');
  });

  $('#abrechnung').addEventListener('change', async e => { const d = e.target.files[0]; e.target.value = ''; if (d) pruefeAbrechnung(new Uint8Array(await d.arrayBuffer()), ''); });
  app.addEventListener('keydown', e => { if (e.key !== 'Enter') return; if (e.target.id === 'suche') e.target.blur(); if (['pw', 'pw2'].includes(e.target.id)) { const b = $('#app .haupt'); if (b) b.click(); } });
  $('#sicherung').addEventListener('change', e => { const d = e.target.files[0]; e.target.value = ''; if (d) einlesen(d); });

  if (!daten.begruesst && !daten.name && !daten.zettel.length && !localStorage.getItem('sz.vorlage')) ansicht = { art: 'anleitung' }; // erster Start
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  zeige();
  if ('serviceWorker' in navigator) {
    const sw = navigator.serviceWorker; let erstinstallation = !sw.controller;
    sw.register('sw.js', { updateViaCache: 'none' }).then(r => { anmeldung = r; }).catch(() => {});
    sw.addEventListener('controllerchange', () => { if (erstinstallation) { erstinstallation = false; return; } updateDa = true; neuLaden(); });
    // Das iPhone holt die App oft nur aus dem Hintergrund zurück, ohne sie neu zu laden: dann selbst nachsehen
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (anmeldung) anmeldung.update().catch(() => {}); neuLaden(); } });
  }
})();
