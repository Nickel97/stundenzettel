(function () {
  'use strict';
  const APP_VERSION = 40; // immer gleich der Zahl in sw.js
  const $ = s => document.querySelector(s);
  const $$ = s => document.querySelectorAll(s);
  const app = $('#app');
  const TAGE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
  const RECHT = 'Die qualifizierten Stunden sind reine Arbeitszeit, sämtliche Pausen sind abgezogen. Wir erkennen obige Stunden an und bestätigen die ordnungsgemäße Ausführung der Arbeit. Der diesem Auftrag zugrunde liegende Arbeitnehmerüberlassungsvertrag gemäß Art.1 § 12 AÜG wird durch Unterschrift bestätigt.';
  const esc = t => String(t ?? '').replace(/[&<>"']/g, z => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[z]));

  /* ---------- Speicher (nur auf diesem Gerät) ---------- */
  let daten = { name: '', sig: null, kunden: [], zettel: [], lohn: {}, ohne: [], urlaub: [], krank: [], abgelehnt: [], ausgleich: [], frei: [], geprueft: {}, infos: [], nachtrag: {}, ausgezahlt: {}, geplant: [], km: { tacho: [], strecken: [], abw: {}, fahrten: [], heim: '' }, begruesst: false }; // geplant: Dienste im Voraus { id, t (Tag), kunde, ort, von, bis, p }, zählen erst nach „Hat stattgefunden“; // infos: je Unternehmen { name, person, tel, adresse, treff }; // ohne (kein Einsatz), urlaub, krank, abgelehnt (unbezahlt), ausgleich (frei für Wochenendarbeit), frei (einfach frei): freie Tage (ms); geprueft: '2026-11' → { am, konto (Stunden laut Abrechnung), anders (abweichende Tage) }; lohn: woche, stunde, basis (Grundlohn für Zuschläge), so, ft, na (als Text, so wie eingetippt), nv/nb = Nacht von/bis, art: '' = fester Monatslohn, 'stunden' = echte Stunden
  try { daten = Object.assign(daten, JSON.parse(localStorage.getItem('sz.daten') || '{}')); } catch (e) { /* leer starten */ }
  daten.km = Object.assign({ tacho: [], strecken: [], abw: {}, fahrten: [], heim: '' }, daten.km); // Dienstwagen-Kilometer, siehe unten
  function speichern() {
    try { localStorage.setItem('sz.daten', JSON.stringify(daten)); try { offenMerken(); } catch (e) {} return true; }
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

  // Rückfrage als Feld von unten; liefert true bei „ja“. Danebentippen oder Escape heißt nein.
  // art: „gefahr“ = roter Knopf, „sanft“ = „nein“ ist die empfohlene Antwort
  function frage(titel, text, ja, nein = 'Abbrechen', art = '') {
    const d = $('#frage'); if (!d.showModal) return Promise.resolve(confirm(titel + '\n\n' + text));
    if (d.open) return Promise.resolve(false);
    d.querySelector('h2').textContent = titel; d.querySelector('p').textContent = text;
    const [a, b] = d.querySelectorAll('button'); a.textContent = ja; b.textContent = nein;
    d.className = art; a.className = art === 'sanft' ? 'neben' : 'haupt'; b.className = art === 'sanft' ? 'haupt' : 'neben';
    return new Promise(fertig => { d.returnValue = ''; d.addEventListener('close', () => fertig(d.returnValue === 'ja'), { once: true }); d.showModal(); });
  }
  $('#frage').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close('nein'); });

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
  // Heiligabend und Silvester sind normale Tage, ab 14 Uhr gilt aber der Feiertagszuschlag (Tarif DGB/GVP § 3.6 und § 6.3)
  const halbfest = ms => { const d = new Date(ms); return d.getUTCMonth() === 11 && [24, 31].includes(d.getUTCDate()); };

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
  // Hinweise für einen Tag: über 10 Stunden, doppelte Zeiten, unter 10 Stunden Ruhe (Pflege: § 5 Abs. 2 ArbZG, sonst 11). Nur Hinweise, nichts wird gesperrt.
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
    if (ruhe >= 0 && ruhe < 600) l.push(`Nach der Schicht am ${tagkurz(davor.t)} sind es nur ${std(ruhe)} Std. Ruhe. In der Pflege müssen es mindestens 10 Stunden sein.`);
    return l;
  }
  const grundhinweis = t => { const g = grundAm(t); return g ? `An diesem Tag ist „${GRUND[g][0]}“ eingetragen. Stimmt das noch? Ändern kannst du es in der Woche unter „Nicht gearbeitet?“.` : ''; };
  // Andere Zettel derselben Woche, die diesen Tag schon belegen
  const belegtVon = (z, i) => daten.zettel.filter(x => x !== z && x.mo === z.mo && x.tage[i]).map(x => { const r = rechne(x.tage[i]); return (x.kunde.trim() || 'einem anderen Zettel') + (r.von !== undefined && x.tage[i].von && x.tage[i].bis ? ` (${x.tage[i].von} – ${x.tage[i].bis})` : ''); });
  const belegthinweis = (z, i) => { const l = belegtVon(z, i); return l.length ? `Dieser Tag ist schon belegt: ${l.join(', ')}. Prüf, ob du hier wirklich noch etwas eintragen willst.` : ''; };
  const tageshinweis = (z, i) => [belegthinweis(z, i), pausenhinweis(z.tage[i]), ...zeithinweise(z.mo + i * TAG, z), grundhinweis(z.mo + i * TAG)].filter(Boolean).join('\n');
  const summe = z => z.tage.reduce((s, t) => s + (t ? rechne(t).min : 0), 0);
  // Minuten am Samstag, Sonntag und Feiertag. Nach Mitternacht zählt der neue Tag, Feiertag geht vor Sonntag.
  // „na“ = Nachtstunden (nur wenn ein Nachtzuschlag eingetragen ist). zso/zft/zna = Minuten mit Zuschlag: Es gilt immer nur der höchste.
  const LEERART = { sa: 0, so: 0, ft: 0, na: 0, zso: 0, zft: 0, zna: 0 };
  // Zuschlag eines Dienstes in Euro (Sonntag, Feiertag, Nacht; je Minute nur der höchste), wie unter „Lohn“ auf den Grundlohn
  function zuschlagEuro(mo, i, t) {
    const l = daten.lohn, basis = zahl(l.basis) || zahl(l.stunde); if (!basis || !t || rechne(t).fehler) return 0;
    const b = besondere(mo, i, t); return Math.round(['so', 'ft', 'na'].reduce((x, k) => x + b['z' + k] / 60 * basis * (zahl(l[k]) || 0) / 100, 0) * 100) / 100;
  }
  const zuschlagText = e => e ? `+ ${euro(e)} Zuschlag` : '';
  function besondere(mo, i, t) {
    const r = rechne(t), e = { ...LEERART }, l = daten.lohn; if (r.von === undefined) return e;
    const satz = { so: zahl(l.so) || 0, ft: zahl(l.ft) || 0, na: zahl(l.na) || 0 }, von = min(l.nv) ?? 1380, bis = min(l.nb) ?? 360;
    const tage = [0, 1].map(k => feiertag(mo + (i + k) * TAG) ? 'ft' : { 5: 'sa', 6: 'so' }[(i + k) % 7] || ''), halb = [0, 1].map(k => halbfest(mo + (i + k) * TAG));
    for (let m = r.von; m < r.bis; m++) {
      if (r.teile.some(p => m >= p[0] && m < p[1])) continue;
      const n = m < 1440 ? 0 : 1, u = m % 1440, tag = halb[n] && u >= 840 ? 'ft' : tage[n], p = satz[tag] || 0;
      const nachts = satz.na && (von < bis ? u >= von && u < bis : von > bis && (u >= von || u < bis));
      if (tag) e[tag]++;
      if (nachts) e.na++;
      if (nachts && satz.na > p) e.zna++; else if (p) e['z' + tag]++;
    }
    return e;
  }
  // „7“ oder „7,5“ → Zahl, sonst null
  // Große Beträge wie 45.000 oder 45000,50 (Listenpreis)
  const betrag = t => { let s = String(t ?? '').trim().replace(/[\s€]/g, ''); if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, ''); return /^\d{1,7}([.,]\d{1,2})?$/.test(s) ? +s.replace(',', '.') : null; };
  const zahl = t => /^\d{1,3}([.,]\d{1,2})?$/.test(String(t ?? '').trim()) ? +String(t).trim().replace(',', '.') : null;
  const wochenstd = () => { const w = zahl(daten.lohn.woche); return w && w <= 60 ? w : null; };
  const glatt = m => std(m).replace(/,00$/, '');
  // Feiertag von Montag bis Freitag: gilt von selbst als frei. Feiertage am Wochenende zählen wie normale Wochenendtage.
  const festfrei = t => t - montag(t) < 5 * TAG ? feiertag(t) : '';
  const ALLE7 = [0, 1, 2, 3, 4, 5, 6];
  // Sollminuten einer Woche: je Feiertag von Montag bis Freitag ein Fünftel weniger. Abgelehnte Einsätze ändern das Soll nicht.
  function soll(mo) {
    const w = wochenstd(); if (!w) return null;
    return Math.round(w * 60 * (5 - [0, 1, 2, 3, 4].filter(i => feiertag(mo + i * TAG)).length) / 5);
  }
  // Was an einem Tag bis zu einem Fünftel der Wochenstunden (oder bis „soll“ Minuten) fehlt, in Minuten
  function tagesrest(mo, i, soll) {
    const w = wochenstd(); if (!w) return 0;
    return Math.max(0, (soll ?? Math.round(w * 12)) - zettelMin(mo + i * TAG) - nachMin(mo + i * TAG));
  }
  // Gründe für freie Tage, an allen sieben Tagen (Pflege: Dienst auch am Wochenende): Schlüssel = Feld in „daten“, dazu Name und Wortlaut in Sätzen
  const GRUND = { ohne: ['Kein Einsatz', 'ohne Einsatz'], urlaub: ['Urlaub', 'Urlaub'], krank: ['Krank', 'krank'], abgelehnt: ['Abgelehnt', 'abgelehnt'], ausgleich: ['Ausgleichstag', 'Ausgleich'], frei: ['Frei', 'frei'] };
  const ZAEHLT = ['ohne', 'urlaub', 'krank']; // zählen mit einem Fünftel der Wochenstunden; Ausgleichstag und „Frei“ zählen 0 und ändern das Soll nicht
  // Markieren geht an jedem Tag, auch an Feiertagen. Ein Feiertag von Montag bis Freitag zählt aber immer als Feiertag
  // (kostet keinen Urlaubstag, Tarif DGB/GVP § 9.4; Feiertagslohn geht auch bei Krankheit vor): Für Stunden und Lohn zählt dort kein Grund.
  const grundAm = t => Object.keys(GRUND).find(k => daten[k].includes(t)) || '';
  const grundZaehlt = t => festfrei(t) ? '' : grundAm(t);
  // Selbst abgelehnter Einsatz („Fehltag entschuldigt“, Tarif § 14.4): Der Tag zählt 0 Std., das Soll bleibt (§ 4.2), der Lohn wird um die Sollstunden des Tages gekürzt
  const unbezahlt = (mo, i) => grundZaehlt(mo + i * TAG) === 'abgelehnt' && wochenstd() ? tagesrest(mo, i) : 0;
  // Aus einer Lohnabrechnung übernommene Stunden (daten.nachtrag: Tag → Stunden, ohne Uhrzeit und Kunde). Gilt nur, solange der Tag keine Zettelstunden hat.
  const NACH = 'Aus Abrechnung';
  const zettelMin = t => { const mo = montag(t), i = (t - mo) / TAG; return daten.zettel.reduce((x, z) => x + (z.mo === mo && z.tage[i] ? rechne(z.tage[i]).min : 0), 0); };
  const nachMin = t => { const h = daten.nachtrag[t]; return h && !zettelMin(t) ? Math.round(h * 6000) / 100 : 0; };
  const nachWoche = mo => ALLE7.reduce((x, i) => x + nachMin(mo + i * TAG), 0);
  // Übernommene Tage haben keine Uhrzeit: Alle Stunden zählen zum Wochentag (Samstag, Sonntag, Feiertag), Nacht bleibt unbekannt
  function tagart(t, m) {
    const e = { ...LEERART }, tag = feiertag(t) ? 'ft' : { 5: 'sa', 6: 'so' }[(t - montag(t)) / TAG] || '';
    if (tag) e[tag] = m; if (tag && tag !== 'sa' && zahl(daten.lohn[tag])) e['z' + tag] = m; return e;
  }
  const gearbeitet = (mo, i) => daten.zettel.some(z => z.mo === mo && z.tage[i] && rechne(z.tage[i]).min) || !!nachMin(mo + i * TAG);
  // Urlaub und Krank zählen laut Tarif DGB/GVP (§ 10) so viel wie im Schnitt ein Arbeitstag in den drei vollen Monaten vor ihrem Beginn,
  // auf hundertstel Stunden gerundet wie auf der Abrechnung. Mit weniger als 10 Arbeitstagen dort zählt ein Fünftel der Woche.
  function schnitt(t) {
    const g = grundAm(t); let s = t; while (grundAm(s - TAG) === g) s -= TAG;
    const d = new Date(s), bis = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1), von = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 3, 1), tage = new Map();
    for (const z of daten.zettel) if (z.mo + 6 * TAG >= von && z.mo < bis) z.tage.forEach((x, i) => { const tt = z.mo + i * TAG, m = x ? rechne(x).min : 0; if (m && tt >= von && tt < bis) tage.set(tt, (tage.get(tt) || 0) + m); });
    for (const k in daten.nachtrag) { const tt = +k, m = nachMin(tt); if (m && tt >= von && tt < bis) tage.set(tt, m); }
    return tage.size < 10 ? null : Math.round([...tage.values()].reduce((a, b) => a + b, 0) / tage.size / 60 * 100) / 100 * 60;
  }
  const freiMin = (mo, i) => { const g = grundZaehlt(mo + i * TAG); return ZAEHLT.includes(g) ? tagesrest(mo, i, g === 'ohne' ? null : schnitt(mo + i * TAG)) : 0; };
  const freiWoche = mo => ALLE7.reduce((x, i) => x + freiMin(mo, i), 0);
  // „7,00 Std. Urlaub und 14,00 Std. krank“; paare = [Grund, Minuten]
  function nachGrund(paare) {
    const l = Object.keys(GRUND).map(k => [k, paare.reduce((x, p) => x + (p[0] === k ? p[1] : 0), 0)]).filter(x => x[1])
      .map(([k, m]) => `${std(m)} Std. ${GRUND[k][1]}`);
    return l.length > 1 ? l.slice(0, -1).join(', ') + ' und ' + l[l.length - 1] : l[0] || '';
  }
  const wochenpaare = mo => ALLE7.map(i => [grundAm(mo + i * TAG), freiMin(mo, i)]);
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
      if (!await frage(eins ? 'Ist das PDF verschickt?' : `Sind alle ${signiert.length} PDFs verschickt?`, `In „Dateien“ gesichert zählt auch. Bei „Ja“ wird die Unterschrift des Kunden aus der App gelöscht und steht nur noch im PDF.`, 'Ja, verschickt', 'Noch nicht')) { zeige(); return; }
      signiert.forEach(z => { z.sigK = { datum: z.sigK.datum }; z.geteilt = true; z.fertigAm = datum(heute()); });
    }
    speichern(); zeige(); fliege();
    melde(signiert.length ? 'Abgeschlossen. Kundenunterschrift gelöscht.' : 'PDF erstellt: ' + dateien[0].name);
  }

  // beide Unterschriften da und noch nicht geteilt
  const bereit = z => !!(z.sigM && z.sigK && z.sigK.s);
  // erledigt: PDF verschickt oder als „schon abgegeben“ markiert (Zettel aus der Zeit vor der App oder auf Papier unterschrieben)
  const erledigt = z => z.geteilt || z.abgegeben;
  // Offene Zettel (weder verschickt noch abgegeben) für die Zahl am App-Symbol und die Montags-Mitteilung.
  // Der Service Worker kann localStorage nicht lesen, deshalb liegt im Cache „sz-status“ eine kleine Liste (nur die Wochen, keine Namen).
  const offeneZettel = () => daten.zettel.filter(z => !erledigt(z) && (z.kunde.trim() || z.tage.some(Boolean)));
  function offenMerken() {
    const l = offeneZettel(), n = l.filter(z => z.mo < montag(heute())).length;
    if (navigator.setAppBadge && (!window.Notification || Notification.permission === 'granted')) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
    if (window.caches) caches.open('sz-status').then(c => c.put('status', new Response(JSON.stringify({ zettel: l.map(z => ({ mo: z.mo })), tacho: daten.km.tacho.length ? Math.max(...daten.km.tacho.map(e => e.t)) : null }), { headers: { 'Content-Type': 'application/json' } }))).catch(() => {});
  }
  // Mitteilungen (Web-Push, iPhone ab iOS 16.4, nur als App vom Home-Bildschirm). Öffentlicher Schlüssel, der private liegt nur bei GitHub.
  const PUSH_SCHLUESSEL = 'BCKQ-wJc3sed0HBJEM-aWEdFMjwDanI06x4gl53qiaiXaphOBmc60c-CvnjkfrhnZFuL2lF618_2bnwOThY40dY';
  const pushGeht = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const pushAbo = () => navigator.serviceWorker.ready.then(r => r.pushManager.getSubscription());

  function merkeKunde(z) {
    const name = z.kunde.trim(); if (!name) return;
    daten.kunden = [{ name, ort: z.ort.trim() }, ...daten.kunden.filter(k => k.name !== name || k.ort !== z.ort.trim())].slice(0, 100);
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
      sigK: z.geteilt === true && z.sigK && tag(z.sigK.datum) ? { datum: z.sigK.datum } : null, geteilt: z.geteilt === true, fertigAm: tag(z.fertigAm) || undefined, abgegeben: z.abgegeben === true || undefined
    }));
    return { name: text(d.name), gesichert: Number.isInteger(d.gesichert) && d.gesichert <= heute() ? d.gesichert : undefined, lohn: { ...Object.fromEntries(['woche', 'stunde', 'basis', 'so', 'ft', 'na', 'kf', 'kinder', 'kvz', 'zuz', 'km'].map(k => [k, text(d.lohn && d.lohn[k]).slice(0, 8)])), wagen: text(d.lohn && d.lohn.wagen).slice(0, 12), stkl: /^[1-6]$/.test(d.lohn && d.lohn.stkl) ? d.lohn.stkl : '', kirche: d.lohn && d.lohn.kirche === 'ja' ? 'ja' : '', antrieb: d.lohn && /^[he]$/.test(d.lohn.antrieb) ? d.lohn.antrieb : '', art: d.lohn && d.lohn.art === 'stunden' ? 'stunden' : '', nv: zeit(d.lohn && d.lohn.nv), nb: zeit(d.lohn && d.lohn.nb) }, ...Object.fromEntries(Object.keys(GRUND).map(k => [k, [...new Set(Array.isArray(d[k]) ? d[k] : [])].filter(t => Number.isInteger(t) && t % TAG === 0)])), geprueft: Object.fromEntries(Object.entries(d.geprueft || {}).filter(([k, g]) => /^\d{4}-(0[1-9]|1[0-2])$/.test(k) && g && Number.isInteger(g.am)).map(([k, g]) => [k, { am: g.am, konto: Number.isFinite(g.konto) ? g.konto : undefined, anders: Number.isInteger(g.anders) ? g.anders : undefined }])), ausgezahlt: Object.fromEntries(Object.entries(d.ausgezahlt && typeof d.ausgezahlt === 'object' ? d.ausgezahlt : {}).filter(([k, h]) => /^\d{4}-(0[1-9]|1[0-2])$/.test(k) && Number.isFinite(h) && h > 0 && h < 1000)), nachtrag: Object.fromEntries(Object.entries(d.nachtrag && typeof d.nachtrag === 'object' ? d.nachtrag : {}).filter(([k, h]) => Number.isInteger(+k) && +k % TAG === 0 && Number.isFinite(h) && h > 0 && h <= 24)), begruesst: true, infos: (Array.isArray(d.infos) ? d.infos : []).filter(k => k && text(k.name).trim()).map(k => ({ name: text(k.name).trim(), person: text(k.person), tel: text(k.tel), adresse: text(k.adresse), treff: typeof k.treff === 'string' ? k.treff.slice(0, 1000) : '' })), sig: strich(d.sig), kunden: (Array.isArray(d.kunden) ? d.kunden : []).filter(k => k && text(k.name)).map(k => ({ name: text(k.name), ort: text(k.ort) })), zettel,
      km: kmPruefe(d.km), geplant: (Array.isArray(d.geplant) ? d.geplant : []).filter(g => g && Number.isInteger(g.t) && g.t % TAG === 0 && zeit(g.von) && zeit(g.bis)).slice(0, 300).map((g, i) => ({ id: Date.now().toString(36) + 'g' + i, t: g.t, kunde: text(g.kunde), ort: text(g.ort), von: g.von, bis: g.bis, p: (Array.isArray(g.p) ? g.p : []).filter(Array.isArray).slice(0, 2).map(p => [zeit(p[0]), zeit(p[1])]) })) };
  }
  async function einlesen(datei) {
    let j;
    try { j = JSON.parse(await datei.text()); if (j.app !== 'stundenzettel' && j.app !== 'stundenzettel-kilometer') throw 0; } catch (e) { melde('Das ist keine gültige Stundenzettel-Sicherung.'); return; }
    if (j.app === 'stundenzettel-kilometer') return kmEinlesen(j);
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
  async function uebernehmen(j) {
    let neu, v;
    try {
      neu = pruefe(j.daten); v = typeof j.vorlage === 'string' && StundenzettelPDF.vorlagePasst(Uint8Array.from(atob(j.vorlage), z => z.charCodeAt(0))) ? j.vorlage : null;
    } catch (e) { melde('Das ist keine gültige Stundenzettel-Sicherung.'); return; }
    const wartet = daten.zettel.filter(bereit).length;
    if (!await frage('Sicherung einlesen?', `Darin ${neu.zettel.length === 1 ? 'ist 1 Zettel' : `sind ${neu.zettel.length} Zettel`}. Alles, was jetzt in der App steht, wird dadurch ersetzt.${wartet ? `\n\nAchtung: ${wartet === 1 ? '1 unterschriebener Zettel ist' : wartet + ' unterschriebene Zettel sind'} noch nicht verschickt. Die Kundenunterschrift geht dabei verloren.` : ''}`, 'Einlesen und ersetzen', 'Abbrechen', 'gefahr')) return;
    const alt = daten; daten = neu; ansicht = { art: 'einrichten' };
    if (!speichern()) { daten = alt; return; }
    if (v) try { localStorage.setItem('sz.vorlage', v); } catch (e) { /* Vorlage dann von Hand laden */ }
    zeige(); melde('Sicherung eingelesen.');
  }

  /* ---------- Updates ---------- */
  let anmeldung = null, updateDa = false, sofort = false, teiltGerade = false;
  // Neue Version nur übernehmen, wenn gerade nichts unterbrochen wird (alle Eingaben sind dann schon gespeichert)
  function neuLaden() { if (updateDa && !teiltGerade && !$('#frage').open && (sofort || ansicht.art === 'woche')) location.reload(); }
  async function updateSuchen() {
    if (!anmeldung) { melde('Das geht gerade nicht. Bitte die App neu starten.'); return; }
    sofort = true;
    try { await anmeldung.update(); } catch (e) { sofort = false; melde('Keine Verbindung. Bitte mit Internet noch einmal versuchen.'); return; }
    if (updateDa) neuLaden();
    else if (anmeldung.installing || anmeldung.waiting) melde('Neue Version wird geladen …');
    else { sofort = false; melde('Du hast die neueste Version.'); }
  }

  /* ---------- Ansichten ---------- */
  let ansicht = { art: 'woche' }, woche = montag(heute()), offen = -1, reiter = 'ueberblick'; // reiter: gezeigter Teil des Monats
  const auf = {}; // geöffnete Klappen
  const zettel = () => daten.zettel.find(z => z.id === ansicht.id);

  function zeige(oben) {
    farben = null;
    const vorher = oben === false ? [...app.querySelectorAll('#gesamt, [id^="std"]')].map(e => [e.id, e.textContent]) : [];
    if (oben === false) app.classList.remove('neu'); // beim Antippen nichts neu einblenden
    app.innerHTML = { firmaneu: vFirmaNeu, woche: vWoche, zettel: vZettel, kunde: vPruefen, stift: vStift, ich: vStift, einrichten: vEinrichten, lohn: vLohn, sicherung: vSicherung, mitteilungen: vMitteilungen, planen: vPlanen, kilometer: vKilometer, strecke: vStrecke, monat: vMonat, abrechnung: vAbrechnung, firmen: vFirmen, firma: vFirma, jahr: vJahr, sichern: vSichern, entsperren: vEntsperren, anleitung: vAnleitung }[ansicht.art]();
    const tabs = ['woche', 'monat', 'firmen', 'einrichten'].includes(ansicht.art);
    const zi = ['woche', 'monat', 'firmen', 'einrichten'].indexOf(ansicht.art), zg = $('#tabs .zeiger');
    if (zi >= 0) { if ($('#tabs').hidden) zg.style.transition = 'none'; zg.style.transform = `translateX(${zi * 100}%)`; void zg.offsetWidth; zg.style.transition = ''; } // gleitet zum neuen Reiter
    $('#tabs').hidden = !tabs; app.classList.toggle('mit-tabs', tabs);
    document.querySelectorAll('#tabs button').forEach(b => b.dataset.akt === ansicht.art ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    if (oben !== false) { window.scrollTo(0, 0); app.classList.remove('neu'); void app.offsetWidth; app.classList.add('neu'); zaehle(); if (ansicht.art === 'woche' || ansicht.art === 'monat') monatGeschafft(); }
    for (const [id, t] of vorher) { const e = document.getElementById(id); if (e && e.textContent !== t) (id === 'gesamt' ? huepf : rolle)(e); }
    neuLaden();
    if (ansicht.art === 'stift' || ansicht.art === 'ich') { $('#meldung').classList.remove('da'); starteStift(); }
    maleAlle();
  }

  /* ---------- Animationen ---------- */
  const bewegung = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
  // große Zahlen vom zuletzt gezeigten Wert (anfangs 0) zum neuen laufen lassen, unverändert: stehen lassen
  // Gemerkt je Woche, Monat (mit Reiter) usw., auch über einen Neustart: Was schon so zu sehen war, zählt nicht noch einmal.
  // Neu gesehene Zahlen erscheinen sofort, nur geänderte laufen vom alten zum neuen Wert.
  let zuletzt = {}; try { zuletzt = JSON.parse(localStorage.getItem('sz.zahlen') || '{}') || {}; } catch (e) { }
  function zaehle() {
    const warte = document.documentElement.classList.contains('start') ? 650 : 0, ruhe = !bewegung();
    const seite = ansicht.art + '|' + (ansicht.art === 'woche' ? woche : [ansicht.jahr, ansicht.monat, ansicht.name, ansicht.id].join('.')) + (ansicht.art === 'monat' ? '|' + reiter : '');
    let neu = false;
    app.querySelectorAll('.gross, .ergebnis b, .konto b').forEach((el, i) => {
      const t = el.firstChild; if (!t || t.nodeType !== 3) return;
      const m = t.data.match(/\d{1,3}(?:\.\d{3})*,\d{2}/); if (!m) return;
      const vz = /[+−-]\s*$/.exec(t.data.slice(0, m.index)), minus = !!vz && vz[0].trim() !== '+';
      const ziel = +m[0].replace(/\./g, '').replace(',', '.'), wert = minus ? -ziel : ziel, wo = seite + '|' + i, alt = zuletzt[wo];
      if (alt === wert) return; zuletzt[wo] = wert; neu = true;
      if (ruhe || alt === undefined) return;
      if (vz) leuchte(el, !minus);
      if ((alt < 0) !== minus) return; // Vorzeichen gewechselt: nicht zählen, nur aufleuchten
      const von = Math.abs(alt);
      const voll = t.data, vor = voll.slice(0, m.index), nach = voll.slice(m.index + m[0].length);
      const zahl = x => x.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      let start = 0;
      const schritt = jetzt => {
        if (!t.isConnected || t.data === voll && start) return; start = start || jetzt + warte;
        const a = Math.max(0, Math.min(1, (jetzt - start) / 700));
        t.data = a >= 1 ? voll : vor + zahl(Math.round((von + (ziel - von) * (1 - Math.pow(1 - a, 3))) * 100) / 100) + nach;
        if (a < 1) requestAnimationFrame(schritt);
      };
      t.data = vor + zahl(von) + nach; requestAnimationFrame(schritt);
    });
    if (neu) { const k = Object.keys(zuletzt); if (k.length > 400) for (const x of k.slice(0, k.length - 400)) delete zuletzt[x]; try { localStorage.setItem('sz.zahlen', JSON.stringify(zuletzt)); } catch (e) { } }
  }
  // Plus grün, Minus rot kurz aufleuchten lassen
  function leuchte(el, plus) {
    const c = plus ? '#2ecc8c' : '#ff5c68'; el.animate([{ color: c, textShadow: `0 0 18px ${c}` }], { duration: 1200, delay: 650, easing: 'ease-out' });
  }
  // geänderte Zahl rollt von unten herein, Gesamt hüpft kurz
  function rolle(el) { if (el && bewegung()) el.animate([{ transform: 'translateY(45%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 240, easing: 'cubic-bezier(.2,.8,.3,1)' }); }
  function huepf(el) { if (el && bewegung()) el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.15)' }, { transform: 'scale(1)' }], { duration: 380, easing: 'ease-out' }); }
  function setzeZahl(el, text) { if (!el || el.textContent === text) return false; el.textContent = text; return true; }
  // Feld oder Tag mit Fehler: rot umranden und kurz wackeln
  function wackle(el) {
    if (!el) return;
    el.classList.add('falsch'); el.scrollIntoView({ block: 'center', behavior: bewegung() ? 'smooth' : 'auto' });
    if (bewegung()) el.animate([{ transform: 'none' }, { transform: 'translateX(-9px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(3px)' }, { transform: 'none' }], { duration: 440, delay: 120, easing: 'ease-out' });
    if (el.matches('input')) el.addEventListener('input', () => el.classList.remove('falsch'), { once: true }); else setTimeout(() => el.classList.remove('falsch'), 2600);
  }
  function zeigeProblem(z, p) {
    melde(p); if (ansicht.art !== 'zettel' || !daten.name.trim()) return;
    if (!z.kunde.trim()) return wackle($('[data-feld=kunde]'));
    if (!z.tage.some(Boolean)) return wackle($('#app .tag'));
    const i = z.tage.findIndex(t => t && rechne(t).fehler); if (i < 0) return;
    if (offen !== i) { offen = i; zeige(false); melde(p); }
    wackle($('#fehler' + i) && $('#fehler' + i).closest('.tag'));
  }
  // sanft auf- und zuklappen
  let klappt = false;
  function aufklappen(el) {
    if (!el || !bewegung()) return;
    const h = el.offsetHeight, s = getComputedStyle(el); el.style.overflow = 'hidden';
    el.animate([{ height: '0px', paddingTop: '0px', paddingBottom: '0px', marginBottom: '0px', opacity: 0 }, { height: h + 'px', paddingTop: s.paddingTop, paddingBottom: s.paddingBottom, marginBottom: s.marginBottom, opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,.8,.3,1)' }).onfinish = () => { el.style.overflow = ''; };
  }
  function zuklappen(el, dann) {
    if (klappt) return; if (!el || !bewegung()) { dann(); return; }
    klappt = true; el.style.overflow = 'hidden';
    el.animate([{ height: el.offsetHeight + 'px', opacity: 1 }, { height: '0px', paddingTop: '0px', paddingBottom: '0px', marginBottom: '0px', opacity: 0 }], { duration: 200, easing: 'ease-in', fill: 'forwards' }).onfinish = () => { klappt = false; dann(); };
  }
  // Warten sichtbar machen
  function warten(text) {
    const alt = $('#warten'); if (alt) alt.remove(); if (!text) return;
    const w = document.createElement('div'); w.id = 'warten'; w.setAttribute('role', 'status'); w.innerHTML = `<i aria-hidden="true"></i>${text}`; document.body.append(w);
  }
  // Papierkarte fliegt nach oben weg: PDF ist raus
  function fliege() {
    if (!bewegung()) return;
    const f = document.createElement('div'); f.id = 'flieg'; f.setAttribute('aria-hidden', 'true');
    f.innerHTML = '<svg viewBox="0 0 60 76"><rect x="2" y="2" width="56" height="72" rx="4" fill="#fff" stroke="#2338c7" stroke-width="3"/><path d="M12 18h22M12 30h36M12 40h36M12 50h24" stroke="#aebcff" stroke-width="4" stroke-linecap="round"/><path d="M30 60h18" stroke="#ffe14d" stroke-width="7"/></svg>';
    document.body.append(f); setTimeout(() => f.remove(), 1300);
  }
  // Sterne zum Glückwunsch
  function feiern() {
    if (!bewegung()) return;
    const s = document.createElement('div'); s.id = 'sterne'; s.setAttribute('aria-hidden', 'true');
    s.innerHTML = Array.from({ length: 16 }, (_, i) => { const w = i / 16 * 2 * Math.PI + Math.random() * .3, r = 90 + Math.random() * 80; return `<i style="--x:${(Math.cos(w) * r).toFixed(0)}px;--y:${(Math.sin(w) * r).toFixed(0)}px;--c:${['#ffe14d', '#4a62f2', '#2ecc8c', '#ff8a65'][i % 4]};animation-delay:${(Math.random() * .12).toFixed(2)}s"></i>`; }).join('');
    document.body.append(s); setTimeout(() => s.remove(), 1600);
  }
  // Monatsstunden im laufenden Monat erreicht: einmal gratulieren
  function monatGeschafft() {
    const w = wochenstd(); if (!w) return;
    const d = new Date(heute()), j = d.getUTCFullYear(), m = d.getUTCMonth(), k = schluessel(j, m);
    let schon = []; try { schon = JSON.parse(localStorage.getItem('sz.gefeiert') || '[]'); } catch (e) { }
    if (!Array.isArray(schon) || schon.includes(k)) return;
    const s = [...monatstage(j, m).tage.values()].reduce((x, e) => x + e.min + e.frei, 0);
    if (!s || s - w * 260 < -.3) return;
    try { localStorage.setItem('sz.gefeiert', JSON.stringify([...schon, k].slice(-24))); } catch (e) { return; }
    setTimeout(() => { feiern(); melde(`Geschafft! Deine Stunden für ${MONATE[m]} sind voll.`); }, document.documentElement.classList.contains('start') ? 1000 : 250);
  }
  // grüner Haken, der sich selbst zeichnet
  function haken() {
    if (!bewegung()) return;
    const alt = $('#haken'); if (alt) alt.remove();
    const h = document.createElement('div'); h.id = 'haken'; h.setAttribute('aria-hidden', 'true');
    h.innerHTML = '<svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="54"/><path d="M36 62l16 16 33-36" pathLength="1"/></svg>';
    document.body.append(h); setTimeout(() => h.remove(), 1400);
  }
  // Woche, Monat oder Jahr per Knopf: von der Seite hereingleiten
  let imWischen = false;
  function blaettere(richtung) {
    zeige(); if (imWischen || !bewegung() || !app.animate) return;
    app.classList.remove('neu'); app.getAnimations().forEach(a => { if (!(window.CSSTransition && a instanceof CSSTransition)) a.cancel(); });
    app.animate([{ transform: `translateX(${richtung * 70}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,.8,.3,1)' });
  }

  const bild = (d, g = 22) => `<svg width="${g}" height="${g}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const LINKS = bild('<path d="M15 5l-7 7 7 7"/>'), RECHTS = bild('<path d="M9 5l7 7-7 7"/>', 20), HAKEN = bild('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 16);
  const WEG = bild('<path d="M6 6l12 12M18 6L6 18"/>', 18), PLUS = bild('<path d="M12 5.500v13M5.500 12h13"/>', 20);
  const ZEICHEN = {
    ohne: '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10.500h1.500a2.500 2.500 0 0 1 0 5h-1.700M8.500 3.500v2M12.500 3.500v2"/>',
    urlaub: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600L7 7M17 17l1.400 1.400M18.400 5.600L17 7M7 17l-1.400 1.400"/>',
    krank: '<path d="M10 14.200V5.500a2 2 0 0 1 4 0v8.700a4 4 0 1 1-4 0zM12 9.500v7.500"/>',
    abgelehnt: '<circle cx="12" cy="12" r="8.500"/><path d="M9.200 9.200l5.600 5.600M14.800 9.200l-5.600 5.600"/>',
    ausgleich: '<path d="M4 9h15l-3.500-3.500M20 15H5l3.500 3.500"/>',
    frei: '<path d="M4 11.500l8-7 8 7M6.500 9.500v10h11v-10M10 19.500v-5h4v5"/>',
    fest: '<path d="M12 3.800l2.500 5.200 5.700.8-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.8z"/>',
    tel: '<path d="M6.500 3.500h2.800l1.600 4.200-2 1.500a12 12 0 0 0 5.900 5.900l1.500-2 4.200 1.600v2.800a2 2 0 0 1-2.200 2A16.500 16.500 0 0 1 4.500 5.700a2 2 0 0 1 2-2.200z"/>',
    karte: '<path d="M12 21s-6.500-5.600-6.500-11a6.500 6.500 0 0 1 13 0c0 5.400-6.500 11-6.500 11z"/><circle cx="12" cy="10" r="2.300"/>',
    geld: '<path d="M17 6.500A7 7 0 1 0 17 17.500M4 10.500h9M4 13.500h8"/>',
    schild: '<path d="M12 3.500l7 2.500v5.500c0 4.300-2.900 7.500-7 9-4.100-1.500-7-4.700-7-9V6z"/><path d="M9 12l2.200 2.200L15 10.300"/>',
    buch: '<path d="M12 6.500C10.300 5.300 8 4.800 4.500 5v13c3.500-.2 5.800.3 7.500 1.500 1.700-1.200 4-1.700 7.500-1.500V5C16 4.800 13.700 5.300 12 6.500zM12 6.500v13"/>',
    neu: '<path d="M19.500 12a7.500 7.500 0 1 1-2.300-5.400M19.500 4v4h-4"/>',
    blatt: '<path d="M7 3.500h7l4 4V19a1.500 1.500 0 0 1-1.500 1.500h-9.500A1.500 1.500 0 0 1 5.500 19V5A1.500 1.500 0 0 1 7 3.500zM9 11.500h6M9 15.500h4"/>',
    liste: '<rect x="3.500" y="4.500" width="17" height="15" rx="2.500"/><path d="M3.500 9.500h17M3.500 14.500h17M9.500 9.500v10"/>',
    lupe: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/>',
    haken: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
    auto: '<path d="M4.500 16.500v-4l2.200-5.200a1.500 1.500 0 0 1 1.400-.900h7.800a1.500 1.500 0 0 1 1.400.900l2.200 5.200v4zM4.500 12.500h15M7 16.500v2M17 16.500v2"/><circle cx="8" cy="14.500" r=".6"/><circle cx="16" cy="14.500" r=".6"/>'
  };
  const punkt = ok => `<span class="punkt${ok ? ' ok' : ''}" aria-hidden="true">${ok ? HAKEN : ''}</span>`;
  // Überschrift mit „i“: Die Erklärung klappt erst beim Antippen auf
  const titel = (name, text, h = 'h2') => `<details class="info" data-auf="${name}"${auf[name] ? ' open' : ''}><summary><${h}>${name}</${h}><span class="i" aria-hidden="true">i</span><span class="nurvor">, Erklärung</span></summary><p class="leise">${text}</p></details>`;
  // Zwei Blätter, oben ein unterschriebener Zettel: für leere Ansichten und die Anleitung
  const ZETTELBILD = '<svg class="zettelbild" viewBox="0 0 220 178" aria-hidden="true"><rect x="52" y="22" width="104" height="134" rx="3" fill="#aebcff" transform="rotate(-9 104 89)"/><g transform="rotate(5 118 90)"><rect x="70" y="24" width="106" height="138" rx="3" fill="#141f5c" opacity=".18"/><rect x="66" y="18" width="106" height="138" rx="3" fill="#fff"/><rect x="78" y="32" width="46" height="8" rx="2" fill="#2338c7"/><path d="M78 53h82M78 65h82M78 77h82M78 89h82" stroke="#cfd8fb" stroke-width="3"/><path d="M130 101h32" stroke="#ffe14d" stroke-width="12"/><path d="M136 101h20" stroke="#141f5c" stroke-width="3.500"/><path d="M78 143h82" stroke="#9aa7e6" stroke-width="1.500"/><path class="schwung" d="M84 136c6-17 13-24 15-19 2 6-8 21-3 21 6 0 11-22 17-21 5 1-5 19 1 19 5 0 7-11 12-11s3 9 8 8 9-7 18-9" fill="none" stroke="#1b2c9e" stroke-width="3.200" stroke-linecap="round" pathLength="1"/></g></svg>';

  // Jedes Unternehmen hat eine feste Farbe (nach dem ersten Einsatz) und ein Kürzel
  let farben = null;
  function farbe(name) {
    if (!farben) {
      farben = new Map();
      for (const n of [...[...daten.zettel].sort((a, b) => a.mo - b.mo).map(z => z.kunde.trim()), ...daten.kunden.map(k => k.name), ...daten.infos.map(k => k.name)]) if (n && !farben.has(n)) farben.set(n, farben.size % 6 + 1);
    }
    return 'f' + (farben.get((name || '').trim()) || 0);
  }
  function kuerzel(name) {
    const w = (name || '').trim().split(/[\s\-&+.,/]+/).filter(t => /[\p{L}\p{N}]/u.test(t) && !/^(gmbh|mbh|ag|kg|co|ohg|ug|se|und|der|die|das)$/i.test(t));
    return `<span class="kuerzel ${farbe(name)}" aria-hidden="true">${esc((w.length > 1 ? [...w[0]][0] + [...w[1]][0] : [...(w[0] || '?')].slice(0, 2).join('')).toUpperCase())}</span>`;
  }

  // Die Woche als Bild: je Tag eine Spur, darauf die Schichten zu ihrer echten Uhrzeit; Pausen sind Lücken. Mindestens 6 bis 22 Uhr, Linien alle 4 Std. ab Beginn
  function wochenbild(liste) {
    const tage = TAGE.map((n, i) => {
      const t = woche + i * TAG, s = liste.filter(z => z.tage[i]).map(z => [z, rechne(z.tage[i])]);
      return { n, i, t, s, min: s.reduce((x, e) => x + e[1].min, 0) + nachMin(t), nach: nachMin(t), fest: feiertag(t), grund: grundAm(t), frei: freiMin(woche, i), g: daten.geplant.filter(x => x.t === t).map(x => ({ x, r: rechne(planTag(x)) })) };
    });
    const r = tage.flatMap(d => [...d.s.map(e => e[1]), ...d.g.map(e => e.r)]).filter(e => e.von !== undefined), a = Math.min(360, ...r.map(e => Math.floor(e.von / 60) * 60)), b = Math.max(1320, ...r.map(e => Math.ceil(e.bis / 60) * 60));
    const lage = m => (m - a) / (b - a) * 100, schritt = b - a > 960 ? 360 : b - a > 720 ? 240 : 180, linien = [];
    for (let m = a; m <= b; m += schritt) linien.push(m);
    const worte = d => d.n + (d.fest ? ` (${d.fest})` : '') + (d.grund && !d.min ? ` ${GRUND[d.grund][0]}${d.frei ? `, zählt ${std(d.frei)} Stunden` : ''}` : ` ${std(d.min)} Stunden`);
    const block = (z, von, bis) => `<i class="${farbe(z.kunde)}" style="top:${lage(von).toFixed(2)}%;height:${(lage(bis) - lage(von)).toFixed(2)}%"></i>`;
    const spalte = d => {
      const schicht = d.s.filter(e => e[1].von !== undefined).flatMap(([z, e]) => {
        const l = []; let v = e.von;
        for (const p of [...e.teile, [e.bis, e.bis]]) { if (p[0] > v) l.push(block(z, v, p[0])); v = p[1]; }
        return l;
      }).join('') + d.g.filter(e => e.r.von !== undefined).flatMap(({ x, r: e }) => {
        const l = []; let v = e.von;
        for (const p of [...e.teile, [e.bis, e.bis]]) { if (p[0] > v) l.push(block(x, v, p[0]).replace('<i class="', '<i class="geplant ')); v = p[1]; }
        return l;
      }).join(''), gm = d.g.reduce((x, e) => x + e.r.min, 0);
      const zeichen = schicht ? '' : d.nach ? bild(ZEICHEN.liste) : d.grund ? bild(ZEICHEN[d.grund]) : d.fest ? bild(ZEICHEN.fest) : '';
      return `<div class="${[d.t === heute() && 'heute', d.i > 4 && 'we', d.fest && 'feier'].filter(Boolean).join(' ')}"><div class="spur${zeichen ? ' frei' : ''}">${schicht}${zeichen}</div><b>${d.min ? glatt(d.min) : d.frei ? glatt(d.frei) : gm ? `<em>${glatt(gm)}</em>` : '–'}</b><span>${d.n.slice(0, 2)}</span></div>`;
    };
    return `<div class="wochenbild" role="img" aria-label="${tage.map(worte).join(', ')}"><div class="linien">${linien.map(m => `<span style="top:${lage(m).toFixed(2)}%">${m / 60 % 24}</span>`).join('')}</div>${tage.map(spalte).join('')}</div>`;
  }

  function plusminus(liste) {
    const s = soll(woche), ohne = freiWoche(woche); if (s === null || (!liste.length && !ALLE7.some(i => grundAm(woche + i * TAG)) && !nachWoche(woche) && woche + 7 * TAG <= heute())) return '';
    const d = liste.reduce((x, z) => x + summe(z), 0) + nachWoche(woche) + ohne - s, ziel = glatt(s) + ' Std.';
    return `<p class="konto">${d === 0 ? `Genau deine ${ziel}` : d > 0 ? `<b>+${std(d)}</b> über deinen ${ziel}` : woche + 7 * TAG <= heute() ? `<b>−${std(-d)}</b> unter deinen ${ziel}` : `Noch <b>${std(-d)}</b> bis zu deinen ${ziel}`}</p>`;
  }
  // Woraus sich die Wochenstunden zusammensetzen: gearbeitet und jeder markierte Grund mit seinen Tagen
  function aufstellung(min) {
    const paare = wochenpaare(woche), tage = f => ALLE7.filter(f).map(i => TAGE[i].slice(0, 2) + (festfrei(woche + i * TAG) ? ' (Feiertag)' : '')).join(', '), da = Object.keys(GRUND).filter(k => paare.some(p => p[0] === k)); if (!da.length) return '';
    const zeile = (zeichen, name, wann, wert) => `<li>${bild(ZEICHEN[zeichen], 19)}<b>${name}</b><span>${wann}</span><em>${wert}</em></li>`;
    return `<ul class="aufstellung">${min ? zeile('blatt', 'Gearbeitet', tage(i => gearbeitet(woche, i)), std(min)) : ''}${da.map(k => zeile(k, GRUND[k][0], tage(i => paare[i][0] === k), k === 'abgelehnt' ? 'unbezahlt' : ZAEHLT.includes(k) && !wochenstd() ? '–' : std(paare.reduce((x, p) => x + (p[0] === k ? p[1] : 0), 0)))).join('')}</ul>`;
  }

  let grund = 'ohne'; // gerade gewählter Grund
  const ERKLAERT = { ohne: 'Deine Firma hat keinen Einsatz für dich.', urlaub: 'Du hast bezahlten Urlaub.', krank: 'Du bist krankgemeldet.', abgelehnt: 'Du hast einen Einsatz selbst abgelehnt (Fehltag entschuldigt). Der Tag zählt 0 Stunden und wird vom Lohn abgezogen.', ausgleich: 'Du hast frei, weil du dafür am Wochenende arbeitest. Der Tag zählt 0 Std., dein fester Lohn bleibt gleich.', frei: 'Du hast einfach frei. Der Tag zählt 0 Std., die Stunden gehen also von deinem Zeitkonto ab. Dein fester Lohn bleibt gleich.' };
  function freieTage() {
    const w = wochenstd(), tage = ALLE7.map(i => [i, grundAm(woche + i * TAG)]), da = tage.filter(x => x[1]);
    const belegt = Object.keys(GRUND).map(k => [k, da.filter(x => x[1] === k)]).filter(x => x[1].length).map(([k, l]) => `<span>${bild(ZEICHEN[k], 18)}${GRUND[k][0]}: ${l.map(x => TAGE[x[0]].slice(0, 2)).join(', ')}</span>`).join('');
    return `<details class="karten klappe" data-auf="frei"${auf.frei ? ' open' : ''}><summary class="zeile"><span class="mitte"><b>Nicht gearbeitet?</b>${belegt ? `<span class="freiliste">${belegt}</span>` : '<span class="leise">Frei, Urlaub, krank oder kein Einsatz</span>'}</span>${RECHTS}</summary>
      <div class="feld"><p class="leise">Wähle den Grund und tippe dann die Tage an.</p>
      <div class="gruende" role="group" aria-label="Grund">${Object.keys(GRUND).map(k => `<button data-akt="grund" data-k="${k}" aria-pressed="${k === grund}">${bild(ZEICHEN[k])}<span>${GRUND[k][0].replace('stag', 's&shy;tag')}</span></button>`).join('')}</div>
      <p class="leise">${ERKLAERT[grund]}${w && ZAEHLT.includes(grund) ? ` Der Tag zählt ${grund === 'ohne' ? glatt(Math.round(w * 12)) + ' Std.' : `so viele Stunden, wie du in den 3 Monaten davor im Schnitt pro Arbeitstag gearbeitet hast (Tarif). Fehlen dafür Einträge, zählt er ${glatt(Math.round(w * 12))} Std.`} Hast du doch etwas gearbeitet, füllt die App nur den Rest auf.` : ''}${['ausgleich', 'frei'].includes(grund) ? '' : ' Samstag und Sonntag nur antippen, wenn du da Dienst gehabt hättest.'}</p>
      <div class="sieben" role="group" aria-label="Tage">${tage.map(([i, g]) => { const t = woche + i * TAG, f = festfrei(t); return `<button data-akt="frei" data-i="${i}" aria-label="${TAGE[i]}, ${kurz(t)} ${[feiertag(t), g && GRUND[g][0]].filter(Boolean).join(', ')}" aria-pressed="${!!g}"><b>${TAGE[i].slice(0, 2)}</b><span>${g ? bild(ZEICHEN[g], 20) : f ? bild(ZEICHEN.fest, 18) : new Date(t).getUTCDate() + '.'}</span></button>`; }).join('')}</div>
      ${da.some(x => festfrei(woche + x[0] * TAG)) ? '<p class="leise">Ein Feiertag zählt immer als Feiertag, auch wenn du ihn markierst. Er kostet also keinen Urlaubstag.</p>' : ''}
      ${w || !da.some(x => ZAEHLT.includes(x[1])) ? '' : '<p class="pause">Trag noch deine Stunden pro Woche ein, damit die App den Tag mitzählen kann. <button class="link" data-akt="lohn">Jetzt eintragen</button></p>'}</div></details>`;
  }

  // Auffällige Zeiten der Woche, solange dazu noch ein Zettel offen ist
  function pruefliste() {
    const l = TAGE.flatMap((_, i) => {
      const offen = daten.zettel.filter(z => z.mo === woche && z.tage[i] && !erledigt(z)); if (!offen.length) return [];
      const h = [...offen.filter(z => pausenhinweis(z.tage[i])).map(z => `Zu wenig Pause${z.kunde.trim() ? ' bei ' + z.kunde.trim() : ''}.`), ...zeithinweise(woche + i * TAG)];
      return h.length ? [posten(tagkurz(woche + i * TAG), h.map(esc).join('<br>'), '')] : [];
    });
    return l.length ? `<h2>Bitte noch einmal ansehen</h2><div class="karten alt">${l.join('')}</div>` : '';
  }

  function marke(z) {
    if (z.geteilt) return '<span class="stempel klein">Fertig</span>';
    if (z.abgegeben) return '<span class="stempel klein">Abgegeben</span>';
    return `<span class="marke">${bereit(z) ? 'PDF verschicken' : problem(z) ? 'Unvollständig' : 'Unterschrift fehlt'}</span>`;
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
      [!!z.sigM, 'Von dir unterschrieben', 'Deine Unterschrift einfügen'],
      [!!z.sigK, 'Vom Kunden unterschrieben', 'Kunden unterschreiben lassen'],
      [z.geteilt, 'PDF gesichert oder verschickt', 'PDF sichern oder verschicken']];
    return `<div class="karten schritte">${liste.map(([ok, ja, nein]) => `<div class="schritt${ok ? ' ok' : ''}">${punkt(ok)}<span>${ok ? ja : nein + '<span class="nurvor"> (fehlt noch)</span>'}</span></div>`).join('')}</div>`;
  }

  const istIOS = /iPhone|iPad/.test(navigator.userAgent);
  const alsApp = navigator.standalone || matchMedia('(display-mode: standalone)').matches;

  // Kopf der blauen Tafel: Titel links, Pfeile rechts
  const tafelkopf = (titel, unten, zurueck, vor, mitte = '') => `<div class="woche"><div><h1>${titel}</h1><span>${unten}</span></div>${mitte}<div class="pfeile"><button class="pfeil" data-akt="${zurueck[0]}" aria-label="${zurueck[1]}">${LINKS}</button><button class="pfeil" data-akt="${vor[0]}" aria-label="${vor[1]}">${RECHTS}</button></div></div>`;
  const gross = m => `<p class="gross">${std(m)}<small>Std.</small></p>`;
  const leer = (titel, text = '', knopf = '') => `<div class="leer">${ZETTELBILD.replace('</g></svg>', '</g><g class="stiftchen"><g transform="translate(168 132) rotate(32)"><rect x="-4.500" y="-50" width="9" height="42" rx="2.500" fill="#ffe14d"/><rect x="-4.500" y="-50" width="9" height="9" rx="2.500" fill="#ff8a65"/><path d="M-4.500 -8h9l-4.500 9z" fill="#f3d9b1"/><path d="M-1.500 -2h3l-1.500 3z" fill="#141f5c"/></g></g></svg>')}<b>${titel}</b>${text ? `<p class="leise">${text}</p>` : ''}${knopf}</div>`;
  const zettelkarte = z => `<button class="zettelkarte ${farbe(z.kunde)}" data-akt="oeffne" data-id="${z.id}"><span class="oben">${kuerzel(z.kunde)}<span class="mitte"><b>${esc(z.kunde) || 'Ohne Namen'}</b><span class="leise">${esc(z.ort) || 'Einsatzort fehlt'}</span></span><span class="zahl">${std(summe(z))}<small>Std.</small></span></span><span class="unten"><span class="tagreihe" aria-hidden="true">${z.tage.map((t, i) => `<i${t ? ' class="ja"' : ''}>${TAGE[i].slice(0, 2)}</i>`).join('')}</span>${marke(z)}</span></button>`;

  function vWoche() {
    const w = kw(woche), liste = daten.zettel.filter(z => z.mo === woche), fertig = liste.filter(bereit), zu = liste.filter(erledigt).length, feste = TAGE.flatMap((_, i) => feiertag(woche + i * TAG) ? [woche + i * TAG] : []);
    const alt = daten.zettel.filter(z => !erledigt(z) && z.mo < montag(heute()) && z.mo !== woche && (z.kunde.trim() || z.tage.some(Boolean))).sort((x, y) => x.mo - y.mo);
    const eingerichtet = vorlage() && daten.name && daten.sig, min = liste.reduce((s, z) => s + summe(z), 0) + nachWoche(woche);
    const plan = daten.geplant.filter(g => montag(g.t) === woche).sort((a, b) => a.t - b.t || a.von.localeCompare(b.von)), faellig = daten.geplant.filter(g => g.t < heute() && montag(g.t) !== woche).sort((a, b) => a.t - b.t);
    const planmin = plan.reduce((x, g) => x + rechne(planTag(g)).min, 0), s = soll(woche);
    return `<section class="tafel">${tafelkopf('KW ' + w.nr, `${kurz(woche)} – ${datum(woche + 6 * TAG)}`, ['zurueck', 'Vorige Woche'], ['vor', 'Nächste Woche'], woche === montag(heute()) ? '' : '<button class="zurheute" data-akt="jetzt">Heute</button>')}
      ${gross(min + freiWoche(woche))}${plusminus(liste)}${planmin ? `<p class="konto geplantzeile">+ ${std(planmin)} Std. geplant${s ? `, zusammen ${std(min + freiWoche(woche) + planmin)} von ${glatt(s)} Std.` : ''}</p>` : ''}${woche === montag(heute()) ? kmWochenzeile() : ''}
      ${wochenbild(liste)}
      ${aufstellung(min)}
      ${feste.length ? `<p class="festtag">${feste.map(t => `${bild(ZEICHEN.fest, 18)}${kurz(t)} ${feiertag(t)}`).join('<br>')}</p>` : ''}</section>
      ${istIOS && !alsApp ? '<p class="hinweis">Lege die App zuerst auf den Home-Bildschirm: unten auf „Teilen“ und dann auf „Zum Home-Bildschirm“ tippen. Richte sie erst danach ein, denn die Daten aus Safari werden nicht übernommen.</p>' : ''}
      ${eingerichtet ? '' : '<div class="hinweis">Bevor es losgeht, brauchst du noch deine Vorlage, deinen Namen und deine Unterschrift.<span class="wahlzeile"><button class="link stark" data-akt="einrichten">Jetzt einrichten</button></span></div>'}
      ${eingerichtet && sicherungFaellig() ? `<div class="hinweis">${daten.gesichert ? `Deine letzte Sicherung ist vom ${datum(daten.gesichert)}.` : 'Du hast noch keine Sicherung.'} Geht dein Handy kaputt, wären deine Zettel sonst weg.<span class="wahlzeile"><button class="link" data-akt="sichern">Jetzt sichern</button><button class="link zart" data-akt="spaeter">Später</button></span></div>` : ''}
      ${woche === montag(heute()) ? kmHinweis() : ''}
      ${faellig.length ? `<div class="hinweis erinnerung"><b>${faellig.length === 1 ? '1 geplanter Dienst wartet' : faellig.length + ' geplante Dienste warten'} auf dich.</b> Hat er stattgefunden? Dann trägt ein Tipp ihn in den Stundenzettel ein.</div><div class="karten">${faellig.map(planKarte).join('')}</div>` : ''}
      ${alt.length ? `<div class="hinweis erinnerung"><b>${alt.length === 1 ? '1 Stundenzettel ist' : alt.length + ' Stundenzettel sind'} noch nicht abgeschlossen.</b> ${alt.length === 1 ? 'Er stammt' : 'Sie stammen'} aus früheren Wochen. Hol dir die Unterschrift oder gib ${alt.length === 1 ? 'ihn' : 'sie'} ab.</div><div class="karten">${alt.map(z => `<button class="zeile" data-akt="oeffne" data-id="${z.id}">${kuerzel(z.kunde)}<span class="mitte"><b>${esc(z.kunde) || 'Ohne Namen'}</b><span class="leise">KW ${kw(z.mo).nr}, <span class="offen">${fehlt(z)}</span></span></span>${RECHTS}</button>`).join('')}</div>` : ''}
      ${nachWoche(woche) ? `<div class="karten"><div class="zeile"><span class="bildchen">${bild(ZEICHEN.liste)}</span><span class="mitte"><b>Aus der Abrechnung übernommen</b><span class="leise">${ALLE7.filter(i => nachMin(woche + i * TAG)).map(i => `${TAGE[i].slice(0, 2)} ${std(nachMin(woche + i * TAG))}`).join(', ')} Std.</span></span><button class="link rot" data-akt="nachweg">Entfernen</button></div></div>` : ''}
      ${liste.length ? `<div class="titel"><h2>Stundenzettel<small>${zu === liste.length ? (zu === 1 ? 'Dein Zettel ist abgeschlossen' : `Alle ${zu} Zettel sind abgeschlossen`) : `${zu} von ${liste.length} abgeschlossen`}</small></h2><button class="plusknopf${fertig.length ? ' zart' : ''}" data-akt="neu">${PLUS}Neuer Zettel</button></div>${liste.map(zettelkarte).join('')}`
        : leer('Noch kein Stundenzettel in dieser Woche', 'Lege für jedes Unternehmen einen eigenen an.', `<button class="${eingerichtet ? 'haupt' : 'neben'}" data-akt="neu">${PLUS}Neuer Stundenzettel</button>`)}
      ${fertig.length ? `<button class="haupt" data-akt="alle">${fertig.length === 1 ? '1 unterschriebenes PDF' : fertig.length + ' unterschriebene PDFs'} verschicken</button>` : ''}
      ${plan.length || woche + 7 * TAG > heute() ? `<div class="titel"><h2>Geplante Dienste${plan.length ? '<small>Zählen erst, wenn sie stattgefunden haben</small>' : ''}</h2><button class="plusknopf zart" data-akt="planen">${PLUS}Planen</button></div>${plan.length ? `<div class="karten">${plan.map(planKarte).join('')}</div>` : '<p class="leise">Weißt du schon, wann du arbeitest? Plane deine Dienste, dann siehst du vorher, ob die Woche voll wird.</p>'}` : ''}
      ${pruefliste()}<div class="abstand">${freieTage()}</div>`;
  }

  // Der Zettel als Blatt Papier: So sieht ihn auch der Kunde. Unterschriften werden nur gezeichnet, nicht zusätzlich gespeichert.
  function blatt(z, recht) {
    const feld = (wer, s, k) => `<div><div class="sigraum">${s && s.s ? `<canvas data-sig="${k}" aria-hidden="true"></canvas>` : s ? `<span class="stempel">Fertig<small>${z.fertigAm || s.datum}</small></span>` : ''}</div><span>${wer}${s ? `<br>${s.datum}` : ''}</span></div>`;
    return `<section class="papier"><div class="blattkopf"><span>Stundenzettel</span><span>KW ${kw(z.mo).nr}, ${kurz(z.mo)} – ${datum(z.mo + 6 * TAG)}</span></div>
      <h2>${esc(z.kunde)}</h2><p class="leise">${z.ort ? esc(z.ort) + '<br>' : ''}Mitarbeiter: ${esc(daten.name)}</p>
      <table><tr><th>Tag</th><th>Zeit</th><th>Pause</th><th>Std.</th></tr>${z.tage.map((t, i) => {
      if (!t) return '';
      const r = rechne(t);
      return `<tr><td>${TAGE[i].slice(0, 2)} ${kurz(z.mo + i * TAG)}</td><td>${r.ohne ? '' : esc(t.von) + '–' + esc(t.bis)}${t.sonst ? `<div class="leise">${esc(t.sonst)}</div>` : ''}</td><td>${t.p.filter(p => p[0] && p[1]).map(p => esc(p[0]) + '–' + esc(p[1])).join('<br>')}</td><td>${r.ohne ? '' : std(r.min)}</td></tr>`;
    }).join('')}</table><div class="summe"><span>Gesamt</span><mark>${std(summe(z))} Std.</mark></div>
      ${recht ? `<p class="recht">${RECHT}</p>` : `<div class="sigfelder">${feld('Mitarbeiter', z.sigM, 'm')}${feld('Kunde', z.sigK, 'k')}</div>`}</section>`;
  }

  function vZettel() {
    const z = zettel(), w = kw(z.mo);
    const kopf = `<div class="kopf"><button class="zurueck" data-akt="woche">${LINKS}KW ${w.nr}</button><button class="link rot" data-akt="loeschen">Löschen</button></div>`;
    if (z.sigK) return kopf + `${blatt(z)}
      ${z.geteilt ? '<p class="leise">Abgeschlossen. Die Unterschrift des Kunden steht nur noch im PDF, nicht mehr in der App.</p>' : `${z.sigM ? `<button class="haupt" data-akt="teile">PDF sichern oder verschicken</button><p class="leise klein">${esc(dateiname(z))}</p>` : '<button class="haupt" data-akt="ichrein">Meine Unterschrift einfügen</button>'}${schritte(z)}`}
      <div class="doppelt"><button class="neben" data-akt="firma">Infos zum Kunden</button><button class="neben" data-akt="aendern">Ändern</button></div>`;

    const namen = new Set(), bekannt = [...daten.kunden, ...daten.zettel.filter(a => a !== z && a.kunde.trim()).map(a => ({ name: a.kunde.trim(), ort: a.ort.trim() }))]
      .filter(k => { const s = k.name + '|' + k.ort; return !namen.has(s) && namen.add(s); });
    ansicht.bekannt = bekannt;
    return kopf + `<h1>${z.kunde.trim() ? 'Stundenzettel' : 'Neuer Stundenzettel'}</h1><p class="leise">KW ${w.nr}, ${kurz(z.mo)} – ${datum(z.mo + 6 * TAG)}</p>
      <h2>Kunde</h2>
      ${!z.kunde && bekannt.length ? `<div class="chips">${bekannt.slice(0, 12).map((k, i) => `<button data-akt="nimm" data-i="${i}">${kuerzel(k.name)}<span>${esc(k.name)}${bekannt.filter(x => x.name === k.name).length > 1 && k.ort ? ', ' + esc(k.ort) : ''}</span></button>`).join('')}</div>` : ''}
      <div class="karten feld"><label>Name des Kunden<input type="text" data-feld="kunde" value="${esc(z.kunde)}" autocomplete="off"></label>
      <label>Einsatzort (steht auf dem Stundenzettel)<input type="text" data-feld="ort" value="${esc(z.ort)}" placeholder="Stadt" autocomplete="off"></label><button class="link" data-akt="firma">Route, Telefon und Treffpunkt</button></div>
      ${titel('Arbeitstage', 'Tippe auf einen Tag, um deine Zeiten einzutragen. Alles wird automatisch gespeichert.')}
      <div class="karten ${farbe(z.kunde)}">${z.tage.map((t, i) => vTag(z, t, i)).join('')}<div class="summe"><span>Gesamt</span><mark id="gesamt">${std(summe(z))} Std.</mark></div></div>
      ${z.abgegeben ? `<h2>Abgegeben</h2><div class="karten feld abgegeben"><span class="stempel klein">Abgegeben</span><p class="leise">Du hast diesen Zettel schon abgegeben. Die App braucht dafür keine Unterschrift. Die Zeiten kannst du weiter ändern.</p><button class="link" data-akt="nichtabgegeben">Doch noch unterschreiben lassen</button></div>` : `<h2>Unterschriften</h2>
      ${z.sigM ? `<div class="karten feld meine"><div class="sigraum papierfeld"><canvas data-sig="m" aria-hidden="true"></canvas></div><span class="mitte">Du hast am ${z.sigM.datum} unterschrieben.</span><button class="link rot" data-akt="ichraus">Entfernen</button></div>` : '<button class="neben" data-akt="ichrein">Meine Unterschrift einfügen</button>'}
      <button class="haupt" data-akt="kunde">Kunden unterschreiben lassen</button>
      <button class="link breit" data-akt="teile">Ohne Kundenunterschrift als PDF teilen</button>
      <button class="link breit" data-akt="abgegeben">Schon abgegeben, keine Unterschrift nötig</button>`}`;
  }

  // Schnellknöpfe: jeder verschiedene Dienst (Beginn, Ende, Pausen), der bei diesem Unternehmen schon eingetragen wurde.
  // Wird aus den Zetteln gelesen, nichts extra gespeichert. Die 5 häufigsten, nach Beginn sortiert.
  const dienstSchluessel = t => [t.von, t.bis, ...t.p.filter(p => p[0] && p[1]).flat()].join('|');
  function dienstzeiten(z) {
    const name = z.kunde.trim().toLowerCase(), l = new Map(); if (!name) return [];
    for (const a of daten.zettel) if (a.kunde.trim().toLowerCase() === name) a.tage.forEach((t, i) => {
      if (!t || !t.von || !t.bis || rechne(t).fehler) return;
      const k = dienstSchluessel(t), e = l.get(k) || { von: t.von, bis: t.bis, p: t.p.filter(p => p[0] && p[1]).map(p => [...p]), min: rechne(t).min, n: 0, zuletzt: 0 };
      e.n++; e.zuletzt = Math.max(e.zuletzt, a.mo + i * TAG); l.set(k, e);
    });
    return [...l.values()].sort((a, b) => b.n - a.n || b.zuletzt - a.zuletzt).slice(0, 5).sort((a, b) => a.von.localeCompare(b.von) || a.bis.localeCompare(b.bis));
  }
  function vTag(z, t, i) {
    const auf = t && offen === i, r = t && rechne(t), tag = z.mo + i * TAG, fest = feiertag(tag), zeit = t && !auf && r.von !== undefined ? `${esc(t.von)} – ${esc(t.bis)}` : '', g = grundAm(tag), belegt = belegtVon(z, i);
    return `<div class="tag${t ? ' ja' : ''}${auf ? ' auf' : ''}${i === 6 || fest ? ' rot' : ''}"><button class="tagkopf" data-akt="tag" data-i="${i}" aria-expanded="${!!auf}"><span class="kalender"><i>${TAGE[i].slice(0, 2)}</i>${kurz(tag).slice(0, 2)}</span><span class="mitte"><b>${TAGE[i]}</b>${fest || zeit || i > 4 ? `<small${fest ? ' class="fest"' : ''}>${[fest, zeit].filter(Boolean).join(', ') || 'Wochenende'}</small>` : ''}<small class="zuschlag" id="zuschlag${i}">${zuschlagText(t && zuschlagEuro(z.mo, i, t))}</small>${t && r.min ? `<small class="kmmarke">${kmMarke(tag, z.kunde, z.ort)}</small>` : ''}${belegt.length ? `<small class="grundmarke belegt">${bild(ZEICHEN.blatt, 15)}Belegt: ${esc(belegt.join(', '))}</small>` : ''}${g ? `<small class="grundmarke">${bild(ZEICHEN[g], 15)}${GRUND[g][0]} eingetragen</small>` : ''}</span>
      ${t ? `<span class="std" id="std${i}">${r.fehler ? 'unvollständig' : r.ohne ? 'ohne Stunden' : std(r.min) + ' Std.'}</span>` : `<span class="plus">${PLUS}<span class="nurvor">Eintragen</span></span>`}</button>
      ${auf ? `<div class="taginhalt">${(d => d.length ? `<div class="dienste"><small>Deine Dienste bei ${esc(z.kunde.trim())}</small><div class="chips" role="group" aria-label="Dienst übernehmen">${d.map((e, k) => `<button data-akt="dienst" data-i="${i}" data-k="${k}" aria-pressed="${dienstSchluessel(e) === dienstSchluessel(t)}"><span>${e.von} – ${e.bis}</span><small>${std(e.min)} Std.</small></button>`).join('')}</div></div>` : '')(dienstzeiten(z))}<div class="paar"><label>Beginn<input type="time" data-tag="${i}" data-feld="von" value="${esc(t.von)}"></label><label>Ende<input type="time" data-tag="${i}" data-feld="bis" value="${esc(t.bis)}"></label></div>
      ${t.p.map((p, j) => `<div class="paar mitweg"><label>${t.p.length > 1 ? j + 1 + '. ' : ''}Pause von<input type="time" data-tag="${i}" data-p="${j}" data-k="0" value="${esc(p[0])}"></label><label>bis<input type="time" data-tag="${i}" data-p="${j}" data-k="1" value="${esc(p[1])}"></label><button class="weg" data-akt="pauseweg" data-i="${i}" data-j="${j}" aria-label="${t.p.length > 1 ? j + 1 + '. ' : ''}Pause entfernen">${WEG}</button></div>`).join('')}
      <label>Sonstiges<input type="text" data-tag="${i}" data-feld="sonst" value="${esc(t.sonst)}" autocomplete="off"></label>
      <p class="fehler" id="fehler${i}">${esc(r.fehler)}</p><p class="pause" id="hinweis${i}">${esc(tageshinweis(z, i))}</p>
      <div class="reihe">${t.p.length < 2 ? `<button class="link" data-akt="pause" data-i="${i}">Pause hinzufügen</button>` : '<span></span>'}<button class="link rot" data-akt="tagweg" data-i="${i}">Tag entfernen</button></div></div>` : ''}</div>`;
  }

  function vPruefen() {
    const z = zettel();
    return `<div class="kopf"><button class="zurueck ohne" data-akt="abbruch">Abbrechen</button></div>
      <h1>Bitte prüfen und unterschreiben</h1>${blatt(z, true)}
      <button class="haupt" data-akt="stift">Jetzt unterschreiben</button>
      <p class="leise">Die Unterschrift gilt nur für diesen Stundenzettel und wird aus der App gelöscht, sobald das PDF verschickt ist.</p>`;
  }

  // Ganzer Bildschirm im Querformat. Wird das iPhone hochkant gehalten (oder ist die
  // Drehsperre an), dreht das CSS den Inhalt; siehe „.quer“ und stelle().
  function vStift() {
    const z = ansicht.art === 'stift' && zettel();
    return `<div class="quer"><div class="blatt"><div class="leiste"><button class="link" data-akt="abbruch">Abbrechen</button><span class="wer">${z ? `${esc(z.kunde)}, KW ${kw(z.mo).nr}, ${std(summe(z))} Std.` : 'Deine Unterschrift'}</span><button class="link" data-akt="wisch">Neu ansetzen</button></div>
      <div class="pad"><canvas aria-label="Feld für die Unterschrift"></canvas><span class="kreuz" aria-hidden="true">${WEG}</span></div>
      <div class="leiste"><span class="sagt" role="status">Unterschreib mit dem Finger auf der Linie.</span><button class="haupt" data-akt="fertig">${z ? 'Bestätigen' : 'Speichern'}</button></div></div></div>`;
  }

  const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const euro = b => b.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
  const posten = (links, unten, rechts) => `<div class="zeile"><span class="mitte"><b>${links}</b>${unten ? `<span class="leise">${unten}</span>` : ''}</span><span class="std">${rechts}</span></div>`;
  // Fest: jeden Monat gleich viele bezahlte Stunden, der Rest geht aufs Stundenkonto. Sonst: alles, was im Monat zählt.
  // Zuschläge gibt es für wirklich gearbeitete Stunden, und zwar auf den Grundlohn.
  const festerLohn = () => !!wochenstd() && daten.lohn.art !== 'stunden';
  // Mehrarbeitszuschlag (Tarif DGB/GVP § 6.1): 25 % für jede volle Stunde, die mehr als 15 % über der Monatszeit liegt; Urlaub zählt dabei mit
  /* ---------- Netto, geschätzt ---------- */
  // Werte 2026: Arbeitnehmeranteile in %, Grenzen je Monat in €. Lohnsteuer und Soli rechnet lohnsteuer.js nach dem amtlichen Programmablaufplan.
  const SV = { jahr: 2026, kv: 7.3, kvz: 2.9, pv: 1.8, pvKinderlos: 0.6, pvJeKind: 0.25, rv: 9.3, alv: 1.3, bbgKv: 5812.5, bbgRv: 8450, mini: 603, midi: 2000, kist: 9 };
  // Steuerfrei nach § 3b EStG bis zu diesen Prozent (Grundlohn bis 50 €), beitragsfrei nur bis 25 € Grundlohn
  const SFN = { Sonntagszuschlag: 50, Feiertagszuschlag: 125, Nachtzuschlag: 25 };
  // Firmenwagen, privat genutzt: Listenpreis auf volle 100 € abgerundet, 1 % je Monat (Hybrid die Hälfte, Elektro bis 100.000 € ein Viertel), dazu 0,03 % je km zur ersten Tätigkeitsstätte
  function firmenwagen() {
    const l = daten.lohn, lp = Math.floor((betrag(l.wagen) || 0) / 100) * 100; if (!lp) return 0;
    const teil = l.antrieb === 'e' ? (lp <= 100000 ? .25 : .5) : l.antrieb === 'h' ? .5 : 1;
    return Math.max(0, Math.round(lp * teil * (1 + .03 * (zahl(l.km) || 0))) / 100 - (zahl(l.zuz) || 0));
  }
  function netto(brutto, stfrei, svfrei) {
    const l = daten.lohn, stkl = +l.stkl; if (!stkl || !window.Lohnsteuer2026) return null;
    const c = b => Math.round(b * 100 + 1e-6) / 100, wagen = c(firmenwagen()), kinder = Math.min(99, Math.floor(zahl(l.kinder) || 0)), kvz = zahl(l.kvz) ?? SV.kvz;
    const sv = c(Math.max(0, brutto - svfrei + wagen)), st = c(Math.max(0, brutto - stfrei + wagen));
    if (sv <= SV.mini) return { mini: true };
    // Übergangsbereich (Midijob): Beiträge aus einem verringerten Betrag
    const basis = sv < SV.midi ? SV.midi / (SV.midi - SV.mini) * (sv - SV.mini) : sv, kvb = Math.min(basis, SV.bbgKv), rvb = Math.min(basis, SV.bbgRv);
    const pvSatz = SV.pv + (kinder ? -SV.pvJeKind * Math.max(0, Math.min(kinder, 5) - 1) : SV.pvKinderlos);
    const r = Lohnsteuer2026.berechne({ LZZ: 2, RE4: Math.round(st * 100), STKL: stkl, ZKF: stkl < 5 ? Math.min(9, zahl(l.kf) || 0) : 0, KVZ: kvz, PVZ: kinder ? 0 : 1, PVA: Math.max(0, Math.min(kinder, 5) - 1), R: l.kirche === 'ja' ? 1 : 0 });
    const ab = [['Lohnsteuer', r.LSTLZZ / 100], ['Solidaritätszuschlag', r.SOLZLZZ / 100], ['Kirchensteuer', l.kirche === 'ja' ? Math.floor(r.BK * SV.kist / 100) / 100 : 0],
      ['Krankenversicherung', c(kvb * (SV.kv + kvz / 2) / 100)], ['Pflegeversicherung', c(kvb * pvSatz / 100)], ['Rentenversicherung', c(rvb * SV.rv / 100)], ['Arbeitslosenversicherung', c(rvb * SV.alv / 100)]].filter(x => x[1]);
    return { wagen, st, midi: sv < SV.midi, kvz, ab, netto: c(brutto - ab.reduce((x, y) => x + y[1], 0)) };
  }
  function nettoteil(brutto, extra, basis, jahr) {
    const pro = (cap, max) => extra.filter(e => SFN[e[0]]).reduce((x, [name, m, p]) => x + m / 60 * Math.min(basis, max) * Math.min(p, SFN[name]) / 100, 0);
    if (!daten.lohn.stkl) return '<p class="leise abstand">Für das Netto trag deine Steuerklasse ein.<span class="wahlzeile"><button class="link" data-akt="lohn">Steuer und Firmenwagen eintragen</button></span></p>';
    const n = netto(brutto, pro(0, 50), pro(0, 25)); if (!n) return '';
    if (n.mini) return '<p class="leise abstand">Bis 603 € im Monat ist es ein Minijob. Dafür rechnet die App kein Netto.</p>';
    return `${titel('Netto, geschätzt', `Gerechnet nach der amtlichen Lohnsteuer-Formel ${SV.jahr} und den Beiträgen ${SV.jahr}${jahr !== SV.jahr ? ', auch für diesen Monat' : ''}. Sonntags-, Feiertags- und Nachtzuschläge sind bis zur gesetzlichen Grenze steuerfrei. Krankenkasse: ${String(n.kvz).replace('.', ',')} % Zusatzbeitrag. Freibeträge vom Finanzamt, Einmalzahlungen und Vorschüsse kennt die App nicht.${n.midi ? ' Unter 2.000 € gelten verringerte Beiträge (Übergangsbereich).' : ''}`)}<p class="ergebnis"><b>${euro(n.netto)}</b> netto in diesem Monat</p><div class="karten">${posten('Brutto', '', euro(brutto))}${n.wagen ? posten('Firmenwagen', `Wird versteuert, aber nicht ausgezahlt. Steuerpflichtig zusammen: ${euro(n.st)}`, euro(n.wagen)) : ''}${n.ab.map(([name, b]) => posten(name, '', '− ' + euro(b))).join('')}<div class="summe"><span>Netto</span><span>${euro(n.netto)}</span></div></div>`;
  }
  function lohnliste(min, art, ohne, fest, weg, urlaub, jahr, monat) {
    const l = daten.lohn, satz = zahl(l.stunde), basis = zahl(l.basis) || satz, w = wochenstd(), fix = festerLohn(); if (!satz || !(min + ohne)) return '';
    const grenze = w ? w * 260 * 1.15 : Infinity, mehr = Math.max(0, Math.floor((min + urlaub - grenze) / 60 + 1e-9));
    const cent = b => Math.round(b * 100 + 1e-6) / 100, stunden = cent((fix ? w * 260 : min + ohne + fest) / 60), grund = cent(stunden * satz), abzug = fix ? cent(weg / 60 * satz) : 0, key = schluessel(jahr, monat), aus = fix ? daten.ausgezahlt[key] || 0 : 0, auszahlung = cent(aus * basis);
    const extra = [['Sonntagszuschlag', art.zso, zahl(l.so)], ['Feiertagszuschlag', art.zft, zahl(l.ft)], ['Nachtzuschlag', art.zna, zahl(l.na)], ['Mehrarbeitszuschlag', mehr * 60, 25]].filter(x => x[1] && x[2]).map(([name, m, p]) => [name, m, p, cent(m / 60 * basis * p / 100)]);
    const brutto = cent(extra.reduce((x, e) => x + e[3], grund - abzug + auszahlung));
    return `${titel('Lohn, geschätzt', `Nur zum Vergleichen, es gilt deine Abrechnung. ${art.na || mehr ? 'Fallen mehrere Zuschläge zusammen, zählt nur der höchste. ' : ''}${mehr ? `Mehrarbeit: jede volle Stunde über ${std(grenze)} Std. im Monat, Urlaub zählt mit. Ob eine dieser Stunden auf einen Sonntag oder Feiertag fällt, trennt die App nicht. ` : ''}Andere Zuschläge sind nicht dabei.`)}${w || l.art === 'stunden' ? '' : '<p class="leise">Trag unter „Einrichten“ deine Stunden pro Woche ein, dann rechnet die App mit dem festen Monatslohn.</p>'}<p class="ergebnis"><b>${euro(brutto)}</b> brutto in diesem Monat</p><div class="karten">${posten(fix ? 'Fester Monatslohn' : 'Stundenlohn', `${std(stunden * 60)} Std. × ${euro(satz)}`, euro(grund))}${abzug ? posten('Fehltag entschuldigt (abgelehnt)', `${std(weg)} Std. × ${euro(satz)}`, '− ' + euro(abzug)) : ''}${aus ? posten('Aus dem Zeitkonto ausgezahlt', `${std(aus * 60)} Std. × ${euro(basis)} Grundlohn`, '+ ' + euro(auszahlung)) : ''}${extra.map(([name, m, p, b]) => posten(name, `${std(m)} Std. × ${String(p).replace('.', ',')} % von ${euro(basis)}`, '+ ' + euro(b))).join('')}<div class="summe"><span>Brutto</span><span>${euro(brutto)}</span></div></div>${fix ? `${titel('Ausgezahlte Überstunden', 'Überstunden kommen aufs Zeitkonto. Lässt du dir Stunden davon auszahlen, trag sie hier ein. Steht auf der Abrechnung. Sie werden mit dem Grundlohn bezahlt, ohne Zulagen, und vom Zeitkonto abgezogen.')}<div class="karten feld"><label>Stunden aus dem Zeitkonto ausgezahlt<span class="mitwert"><input type="text" inputmode="decimal" data-ausgezahlt="${key}" value="${aus ? String(aus).replace('.', ',') : ''}" placeholder="keine" autocomplete="off"><i>Std.</i></span></label></div>` : ''}${nettoteil(brutto, extra, basis, jahr)}`;
  }
  const tagkurz = t => TAGE[(t - montag(t)) / TAG].slice(0, 2) + ' ' + kurz(t);
  // Freie Tage mit gleichem Grund zusammenfassen; nicht markierte Wochenenden und Feiertage dazwischen trennen nicht
  function bloecke(tage) {
    const l = [], weiter = t => { do t += TAG; while (t - montag(t) > 4 * TAG || feiertag(t)); return t; };
    for (const [t, min, g] of tage) {
      const b = l[l.length - 1];
      if (b && b.g === g && (b.bis + TAG === t || weiter(b.bis) === t)) { b.bis = t; b.min += min; b.n++; } else l.push({ von: t, bis: t, min, g, n: 1 });
    }
    return l;
  }
  // Durchschnitt: Wochenstunden × 52 Wochen ÷ 12 Monate
  // Soll, Ist und Plus/Minus eines Monats (Minuten)
  function monatsrechnung(min, tage, fest, weg) {
    const w = wochenstd(), ohne = tage.reduce((x, e) => x + e[1], 0); if (!w || !(min + ohne + weg)) return null;
    const ziel = w * 260, ist = min + ohne + fest; return { ziel, ist, d: ist - ziel, ohne };
  }
  const vzStd = d => (Math.abs(d) < .3 ? '±' : d < 0 ? '−' : '+') + std(Math.abs(d) < .3 ? 0 : Math.abs(d));
  function monatskarte(jahr, monat, min, tage, fest, weg) {
    const r = monatsrechnung(min, tage, fest, weg); if (!r) return '';
    const vorbei = Date.UTC(jahr, monat + 1, 1) <= heute(), art = Math.abs(r.d) < .3 ? '' : r.d > 0 ? 'plus' : vorbei ? 'minus' : '';
    return `<button class="karten dreier" data-akt="reiter" data-k="konto" aria-label="Zum Zeitkonto"><span><i>Soll</i><b>${std(r.ziel)}</b></span><span><i>Ist</i><b>${std(r.ist)}</b></span><span class="${art}"><i>${vorbei || r.d >= 0 ? 'Plus/Minus' : 'Fehlt noch'}</i><b>${vorbei || r.d >= 0 ? vzStd(r.d) : std(-r.d)}</b></span></button>`;
  }
  function monatsstand(jahr, monat, min, tage, fest, weg) {
    const w = wochenstd(), r = monatsrechnung(min, tage, fest, weg); if (!r) return '';
    const ohne = r.ohne, ziel = r.ziel, d = r.d, vorbei = Date.UTC(jahr, monat + 1, 1) <= heute(), konto = festerLohn() && !Number.isFinite((daten.geprueft[schluessel(jahr, monat)] || {}).konto);
    return `${titel('Dein Monat', `${weg ? 'Ein abgelehnter Einsatz (Fehltag entschuldigt) zählt 0 Std., das Soll bleibt gleich. Seine Stunden werden zusätzlich vom Lohn abgezogen. ' : ''}${std(w * 260)} Std. sind der Durchschnitt übers Jahr. In kurzen Monaten landest du auch bei voller Arbeitszeit etwas darunter, in langen darüber. Das stimmt nur, wenn alle Zettel und freien Tage des Monats in der App sind.`)}<p class="ergebnis">${Math.abs(d) < .3 ? `<b>±0,00 Std.</b> genau deine ${std(ziel)} Std. im Monat` : d > 0 ? `<b>+${std(d)} Std.</b> ${konto ? 'aufs Stundenkonto' : `über deinen ${std(ziel)} Std. im Monat`}` : vorbei ? `<b>−${std(-d)} Std.</b> ${konto ? 'vom Stundenkonto' : `unter deinen ${std(ziel)} Std. im Monat`}` : `<b>${std(-d)} Std.</b> fehlen noch bis zu deinen ${std(ziel)} Std. im Monat`}</p><div class="karten rechnung">${posten('Gearbeitet', '', std(min) + ' Std.')}${Object.keys(GRUND).map(k => [GRUND[k][0], tage.reduce((x, e) => x + (e[2] === k ? e[1] : 0), 0)]).filter(x => x[1]).map(([n, m]) => posten(n, '', std(m) + ' Std.')).join('')}${weg ? posten('Abgelehnt', `zählt nicht, ${std(weg)} Std. werden vom Lohn abgezogen`, '0,00 Std.') : ''}${fest ? posten('Feiertage frei', '', std(fest) + ' Std.') : ''}<div class="summe"><span>Ist</span><span>${std(r.ist)} Std.</span></div>${posten('Soll im Monat', `${glatt(w * 60)} Std. pro Woche im Schnitt`, '− ' + std(ziel) + ' Std.')}<div class="summe"><span>${vorbei || d >= 0 ? 'Plus/Minus' : 'Fehlt noch'}</span><span>${vorbei || d >= 0 ? vzStd(d) : std(-d)} Std.</span></div></div>${(h => h && konto ? `<p class="leise">${std(h * 60)} Std. hast du dir ausgezahlt. Aufs Zeitkonto kommen diesen Monat deshalb ${(d - h * 60 < 0 ? '−' : '+') + std(Math.abs(d - h * 60))} Std.</p>` : '')(daten.ausgezahlt[schluessel(jahr, monat)])}`;
  }
  function wochenliste(jahr, monat) {
    if (!wochenstd()) return '';
    const wochen = [...new Set([...daten.zettel.map(z => z.mo), ...Object.keys(GRUND).flatMap(k => daten[k]).map(montag), ...Object.keys(daten.nachtrag).map(k => montag(+k))])].filter(mo => { const d = new Date(mo + 3 * TAG); return d.getUTCFullYear() === jahr && d.getUTCMonth() === monat; }).sort((a, b) => a - b)
      .map(mo => ({ mo, ist: daten.zettel.filter(z => z.mo === mo).reduce((s, z) => s + summe(z), 0) + nachWoche(mo) + freiWoche(mo), frei: nachGrund(wochenpaare(mo)), vorbei: mo + 7 * TAG <= heute() })).filter(w => w.ist || ALLE7.some(i => grundAm(w.mo + i * TAG)));
    if (!wochen.length) return '';
    const vz = d => (d < 0 ? '−' : d ? '+' : '±') + std(Math.abs(d)), max = Math.max(240, ...wochen.filter(w => w.vorbei).map(w => Math.abs(w.ist - soll(w.mo))));
    const waage = w => { const d = w.vorbei ? w.ist - soll(w.mo) : 0; return `<span class="waage" aria-hidden="true">${d ? `<i class="${d < 0 ? 'minus' : 'plus'}" style="width:${Math.max(4, Math.abs(d) / max * 50).toFixed(1)}%"></i>` : ''}</span>`; };
    return `${titel('Plus und Minus je Woche', 'Feiertage von Montag bis Freitag senken das Soll. Ein abgelehnter Einsatz zählt 0 Std. und wird zusätzlich vom Lohn abgezogen. Wochen ohne Eintrag zählen nicht mit. Eine Woche gehört zu dem Monat, in dem ihr Donnerstag liegt.')}<div class="karten">${wochen.map(w => `<div class="zeile"><span class="mitte"><b>KW ${kw(w.mo).nr}</b><span class="leise">${std(w.ist)} von ${glatt(soll(w.mo))} Std.${w.frei ? `<br>davon ${w.frei}` : ''}</span></span>${waage(w)}<span class="std">${w.vorbei ? vz(w.ist - soll(w.mo)) : w.mo > heute() ? 'kommt noch' : 'läuft noch'}</span></div>`).join('')}</div>`;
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
    return l.length ? `<div class="karten">${l.map(f => `<button class="zeile" data-akt="firma" data-name="${esc(f.name)}">${kuerzel(f.name)}<span class="mitte"><b>${esc(f.name)}</b><span class="leise">${[[...f.orte].slice(0, 2).map(esc).join(', '), f.zettel.length ? `${f.zettel.length} Zettel, ${std(f.min)} Std.` : 'noch kein Zettel'].filter(Boolean).join('<br>')}</span></span>${RECHTS}</button>`).join('')}</div>`
      : alle.length ? leer('Nichts gefunden', 'Versuch es mit einem anderen Wort.') : leer('Noch keine Unternehmen', 'Sie erscheinen hier, sobald du einen Stundenzettel anlegst.');
  }
  const vFirmen = () => `<div class="titel seitentitel"><h1 class="seite">Unternehmen</h1><button class="plusknopf" data-akt="firmaneu">${PLUS}Hinzufügen</button></div><div class="suchfeld">${bild(ZEICHEN.lupe, 20)}<input type="text" id="suche" value="${esc(suche)}" placeholder="Name, Ort oder Ansprechpartner" aria-label="Unternehmen suchen" autocomplete="off" enterkeyhint="search"></div><div id="firmenliste">${firmenliste()}</div>`;
  // Route mit Waze (öffnet die App, ohne Waze die Internetseite) oder Apple Karten. Ziel ist nur die Adresse für die Route; der Einsatzort steht nur auf dem Stundenzettel
  function firmenknoepfe(f) {
    const tel = (f.info.tel || '').replace(/[^\d+]/g, ''), adresse = (f.info.adresse || '').trim(), ziel = encodeURIComponent(adresse);
    return `${adresse ? `<p>Route nach: ${esc(adresse)}</p><a class="erst" href="https://waze.com/ul?q=${ziel}&amp;navigate=yes" target="_blank" rel="noopener">${bild(ZEICHEN.karte, 20)}Route mit Waze</a><a href="https://maps.apple.com/?q=${ziel}" target="_blank" rel="noopener">Karten</a>` : '<p>Für die Route trag unten die Adresse ein.</p>'}${tel.length > 2 ? `<a href="tel:${tel}">${bild(ZEICHEN.tel, 20)}Anrufen</a>` : ''}`;
  }
  const vFirmaNeu = () => `<div class="kopf"><button class="zurueck ohne" data-akt="firmazu">Abbrechen</button></div><h1>Unternehmen hinzufügen</h1>
      <p class="leise">Danach steht es beim nächsten neuen Stundenzettel zum Antippen bereit.</p>
      <div class="karten feld"><label>Name des Unternehmens<input type="text" id="neuname" autocomplete="off" enterkeyhint="next"></label>
      <label>Einsatzort (steht auf dem Stundenzettel)<input type="text" id="neuort" placeholder="Stadt" autocomplete="off" enterkeyhint="done"></label></div>
      <p class="fehler" id="neufehler"></p><button class="haupt" data-akt="firmaspeichern">Speichern</button>`;
  const firma = () => unternehmen().find(f => f.name === ansicht.name) || { name: ansicht.name, orte: new Set(), zettel: [], min: 0, tage: new Set(), info: {} };
  function vFirma() {
    const f = firma(), i = f.info;
    return `<div class="kopf"><button class="zurueck" data-akt="firmazu">${LINKS}Zurück</button>${f.zettel.length ? '' : '<button class="link rot" data-akt="firmaweg">Entfernen</button>'}</div>
      <section class="firmentafel ${farbe(f.name)}"><h1>${esc(f.name)}</h1><p>${[...f.orte].map(o => 'Einsatzort: ' + esc(o)).join('<br>')}</p>
      ${f.zettel.length ? `<dl><div><dd>${f.zettel.length}</dd><dt>Zettel</dt></div><div><dd>${f.tage.size}</dd><dt>${f.tage.size === 1 ? 'Tag' : 'Tage'}</dt></div><div><dd>${std(f.min)}</dd><dt>Stunden</dt></div></dl>` : ''}
      <div class="rufknoepfe" id="firmenknoepfe">${firmenknoepfe(f)}</div></section>
      ${titel('Infos', 'Steht nie auf dem Stundenzettel und bleibt auf diesem Gerät. Erst wenn du auf „Route mit Waze“ oder „Karten“ tippst, bekommt Waze oder Apple die Adresse.')}<div class="karten feld"><label>Adresse für die Route<input type="text" data-info="adresse" value="${esc(i.adresse)}" placeholder="Straße, Hausnummer, PLZ, Ort" autocomplete="off"></label>
      <label>Ansprechpartner<input type="text" data-info="person" value="${esc(i.person)}" autocomplete="off"></label>
      <label>Telefon<input type="tel" data-info="tel" value="${esc(i.tel)}" autocomplete="off"></label>
      <label>Treffpunkt und Notizen<textarea data-info="treff" rows="3" maxlength="1000">${esc(i.treff)}</textarea></label></div>
      ${f.zettel.length ? `<h2>Alle Zettel</h2><div class="karten">${f.zettel.map(z => `<button class="zeile" data-akt="oeffne" data-id="${z.id}"><span class="kalender"><i>KW</i>${kw(z.mo).nr}</span><span class="mitte"><b>${kurz(z.mo)} – ${datum(z.mo + 6 * TAG)}</b><span class="leise">${z.geteilt ? 'abgeschlossen' : z.abgegeben ? 'schon abgegeben' : `<span class="offen">${fehlt(z)}</span>`}</span></span><span class="std">${std(summe(z))}</span>${RECHTS}</button>`).join('')}</div>` : ''}`;
  }

  /* ---------- Listen: Monat und Jahr, auch für Excel ---------- */
  // Alle gearbeiteten Schichten in einem Zeitraum, nach Datum und Beginn sortiert
  const eintraege = (von, bis) => [...Object.keys(daten.nachtrag).map(Number).filter(t => t >= von && t < bis && nachMin(t)).map(t => ({ t, x: { sonst: '' }, r: { min: nachMin(t) }, name: NACH, ort: '' })), ...daten.zettel.flatMap(z => z.tage.flatMap((x, i) => {
    const r = x && rechne(x), t = z.mo + i * TAG; return r && t >= von && t < bis && (r.min || x.sonst.trim()) ? [{ t, x, r, name: z.kunde.trim() || 'Ohne Namen', ort: z.ort.trim() }] : [];
  }))].sort((x, y) => x.t - y.t || (x.r.von ?? 0) - (y.r.von ?? 0));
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
      if (!da.length && (fest || grund)) zeilen.push([{ tag: t }, wochentag(t), '', '', '', '', '', '', [fest, grund && GRUND[grund][0]].filter(Boolean).join(', ')]);
    }
    zeilen.push([{ fett: 'Gesamt' }, '', '', '', '', '', '', { summe: `SUM(H2:H${zeilen.length})`, wert: alsStd(l.reduce((x, e) => x + e.r.min, 0)) }]);
    return { name: `${MONATE[monat]} ${jahr}`, breiten: [12, 12, 26, 28, 9, 9, 13, 10, 30], zeilen };
  }
  function jahreszahlen(jahr) {
    const von = Date.UTC(jahr, 0, 1), bis = Date.UTC(jahr + 1, 0, 1), l = eintraege(von, bis).filter(e => e.r.min), je = new Map(), tage = new Map();
    for (const e of l) {
      const f = je.get(e.name) || { name: e.name, orte: new Set(), tage: new Set(), min: 0 }, d = tage.get(e.t) || { von: Infinity, bis: 0 };
      if (e.ort) f.orte.add(e.ort); f.tage.add(e.t); f.min += e.r.min; je.set(e.name, f);
      if (e.r.von !== undefined) { d.von = Math.min(d.von, e.r.von); d.bis = Math.max(d.bis, e.r.bis); } tage.set(e.t, d);
    }
    return { l, tage: tage.size, min: l.reduce((x, e) => x + e.r.min, 0), je: [...je.values()].sort((x, y) => y.min - x.min), lang: [...tage.values()].filter(d => d.bis - d.von > 480).length,
      frei: Object.keys(GRUND).map(k => [GRUND[k][0], daten[k].filter(t => t >= von && t < bis && !festfrei(t)).length]).filter(x => x[1]) };
  }
  function vJahr() {
    const { jahr } = ansicht, j = jahreszahlen(jahr), tagzahl = n => n === 1 ? '1 Tag' : n + ' Tage';
    const monate = MONATE.map(() => new Map()); for (const e of j.l) { const m = monate[new Date(e.t).getUTCMonth()]; m.set(e.name, (m.get(e.name) || 0) + e.r.min); }
    const hoch = monate.map(m => [...m.values()].reduce((x, y) => x + y, 0)), max = Math.max(1, ...hoch);
    return `<div class="kopf"><button class="zurueck" data-akt="jahrzu">${LINKS}Monat</button></div><section class="tafel">${tafelkopf(jahr, 'Jahresliste', ['jahrzurueck', 'Voriges Jahr'], ['jahrvor', 'Nächstes Jahr'])}
      ${gross(j.min)}<p class="konto">${j.tage === 1 ? '1 Arbeitstag' : j.tage + ' Arbeitstage'}</p>
      <div class="jahresbild">${MONATE.map((n, m) => `<button data-akt="zumonat" data-m="${m}" aria-label="${n}, ${std(hoch[m])} Stunden"><span class="spur">${[...monate[m]].map(([f, x]) => `<i class="${farbe(f)}" style="height:${(x / max * 100).toFixed(1)}%"></i>`).join('')}</span><b>${hoch[m] ? Math.round(hoch[m] / 60) : ''}</b><span>${n[0]}</span></button>`).join('')}</div></section>
      ${!j.l.length ? leer('Keine Stunden in diesem Jahr') : `<h2>Je Unternehmen</h2>${firmenanteile(j.je.map(f => [f.name, f.min, [[...f.orte].map(esc).join(', '), tagzahl(f.tage.size)].filter(Boolean).join('<br>')]), j.min)}
      ${titel('Für die Steuer', 'Gezählt von Beginn bis Ende, mit Pausen, ohne Fahrt. Wer in der Zeitarbeit an wechselnden Orten arbeitet, kann oft Fahrten und Verpflegung absetzen. Dabei zählt die Zeit von zu Hause bis wieder nach Hause, also auch die Fahrt. Was bei dir gilt, weiß ein Lohnsteuerhilfeverein.')}<div class="kacheln"><div><b>${j.tage}</b><span>Arbeitstage</span></div><div><b>${j.lang}</b><span>Davon über 8 Stunden</span></div></div>
      <button class="haupt" data-akt="jahrexcel">Als Excel-Liste speichern</button>`}
      ${j.frei.length ? `<h2>Nicht gearbeitet</h2><div class="karten">${j.frei.map(([n, x]) => posten(n, '', tagzahl(x))).join('')}</div>` : ''}`;
  }
  function jahresblaetter(jahr) {
    // Genaue Adresse aus den Infos nur, wenn es dort einen einzigen Einsatzort gibt; sonst gilt der Ort vom Zettel
    const j = jahreszahlen(jahr), orte = new Map(j.je.map(f => [f.name, f.orte.size])), adresse = e => { const a = ((infoZu(e.name) || {}).adresse || '').trim(); return orte.get(e.name) > 1 ? e.ort || a : a || e.ort; };
    return [{ name: 'Übersicht ' + jahr, breiten: [30, 44, 10, 12], zeilen: [kopfzeile(['Unternehmen', 'Einsatzorte', 'Tage', 'Stunden']), ...j.je.map(f => [f.name, [...f.orte].join(', '), { ganz: f.tage.size }, alsStd(f.min)]),
      [{ fett: 'Gesamt' }, '', '', { summe: `SUM(D2:D${j.je.length + 1})`, wert: alsStd(j.min) }], [], ['Arbeitstage insgesamt', '', { ganz: j.tage }], ['Davon über 8 Stunden von Beginn bis Ende, ohne Fahrt', '', { ganz: j.lang }], ...j.frei.map(([n, x]) => [n, '', { ganz: x }])] },
    { name: 'Arbeitstage', breiten: [12, 12, 28, 36, 9, 9, 18, 14], zeilen: [kopfzeile(['Datum', 'Tag', 'Unternehmen', 'Einsatzort', 'Beginn', 'Ende', 'Beginn bis Ende', 'Arbeitszeit']), ...j.l.map(e => [{ tag: e.t }, wochentag(e.t), e.name, adresse(e), ...uhren(e), e.r.von === undefined ? '' : alsStd(e.r.bis - e.r.von), alsStd(e.r.min)]),
      [{ fett: 'Gesamt' }, '', '', '', '', '', '', { summe: `SUM(H2:H${j.l.length + 1})`, wert: alsStd(j.min) }]] }];
  }

  /* ---------- Fehlende Tage, Stundenkonto, geprüfte Monate ---------- */
  // Vergangene Arbeitstage (Mo–Fr) ohne Zettel und ohne Grund, sobald im Monat überhaupt etwas eingetragen ist
  function fehlliste(jahr, monat) {
    const tage = [...monatstage(jahr, monat).tage.values()]; if (!tage.some(e => e.da)) return '';
    const l = tage.filter(e => !e.da && e.t < heute() && e.t - montag(e.t) < 5 * TAG && !feiertag(e.t)).map(e => [e.t, 0, '']);
    if (!l.length) return Date.UTC(jahr, monat + 1, 1) <= heute() ? '<p class="hinweis gut"><b>Alle Arbeitstage haben einen Eintrag.</b></p>' : '';
    return `${titel(`${l.length === 1 ? '1 Tag' : l.length + ' Tage'} ohne Eintrag`, 'Für diese Tage gibt es weder einen Zettel noch einen Grund. Hattest du einfach frei, wähle „Frei“. Hattest du frei, weil du am Wochenende arbeitest, wähle „Ausgleichstag“.')}<div class="karten alt">${bloecke(l).map(b => `<button class="zeile" data-akt="zurwoche" data-t="${b.von}" data-frei><span class="mitte"><b>${tagkurz(b.von)}${b.n > 1 ? ' – ' + tagkurz(b.bis) : ''}</b></span><span>Nachtragen</span>${RECHTS}</button>`).join('')}</div>`;
  }
  const schluessel = (jahr, monat) => `${jahr}-${zwei(monat + 1)}`;
  // Ab der letzten geprüften Abrechnung weitergerechnet, sonst ab 0. Der laufende Monat zählt noch nicht mit.
  function kontoliste(jahr, monat) {
    if (!festerLohn()) return '';
    const nr = t => { const d = new Date(t); return d.getUTCFullYear() * 12 + d.getUTCMonth(); }, name = n => `${MONATE[n % 12]}${Math.floor(n / 12) === jahr ? '' : ' ' + Math.floor(n / 12)}`;
    const ende = Math.min(jahr * 12 + monat, nr(heute()) - 1), vz = m => (Math.round(m) < 0 ? '−' : Math.round(m) ? '+' : '±') + std(Math.abs(Math.round(m)));
    const anker = Object.entries(daten.geprueft).filter(([, g]) => Number.isFinite(g.konto)).map(([k, g]) => [+k.slice(0, 4) * 12 + +k.slice(5) - 1, g.konto * 60]).filter(x => x[0] <= ende).sort((x, y) => y[0] - x[0])[0];
    const monate = [...new Set([...daten.zettel.flatMap(z => z.tage.flatMap((x, i) => x ? [z.mo + i * TAG] : [])), ...Object.keys(GRUND).flatMap(k => daten[k]), ...Object.keys(daten.nachtrag).map(Number), ...Object.keys(daten.ausgezahlt).map(k => Date.UTC(+k.slice(0, 4), +k.slice(5) - 1, 1))].map(nr))].filter(n => n <= ende && (!anker || n > anker[0])).sort((x, y) => x - y);
    if (!anker && !monate.length) return '';
    const l = monate.map(n => [n, [...monatstage(Math.floor(n / 12), n % 12).tage.values()].reduce((x, e) => x + e.min + e.frei, 0) - wochenstd() * 260 - (daten.ausgezahlt[schluessel(Math.floor(n / 12), n % 12)] || 0) * 60]), stand = (anker ? anker[1] : 0) + l.reduce((x, e) => x + e[1], 0);
    const davor = l.splice(0, Math.max(0, l.length - 6)), luecke = monate.length && ende - (anker ? anker[0] : monate[0] - 1) > monate.length;
    return `${titel('Stundenkonto', `${anker ? '' : 'Die App fängt bei 0 an. Hakst du eine Abrechnung ab, rechnet sie ab dem Stand darauf weiter. '}Der laufende Monat zählt erst mit, wenn er vorbei ist. Es gilt der Stand auf deiner Abrechnung.`)}${luecke ? '<p class="leise">Mindestens ein Monat dazwischen hat keine Einträge und fehlt hier.</p>' : ''}<div class="karten">${anker ? posten('Stand Ende ' + name(anker[0]), 'laut Abrechnung', vz(anker[1])) : ''}${davor.length ? posten('Bis ' + name(davor[davor.length - 1][0]), '', vz(davor.reduce((x, e) => x + e[1], 0))) : ''}${l.map(([n, m]) => posten(name(n), (h => h ? `davon ${std(h * 60)} Std. ausgezahlt` : '')(daten.ausgezahlt[schluessel(Math.floor(n / 12), n % 12)]), vz(m))).join('')}${l.length ? `<div class="summe"><span>Stand Ende ${name(monate[monate.length - 1])}</span><span>${vz(stand)} Std.</span></div>` : ''}</div>`;
  }
  const gepruefttext = g => `Geprüft am ${datum(g.am)}${g.anders ? `, ${g.anders === 1 ? '1 Tag wich' : g.anders + ' Tage wichen'} ab` : ''}`;
  function pruefjahr(jahr, monat) {
    const g = daten.geprueft[schluessel(jahr, monat)];
    return `<h2>Abrechnungen ${jahr}</h2><div class="karten feld"><div class="zwoelf">${MONATE.map((n, m) => { const ok = daten.geprueft[schluessel(jahr, m)]; return `<button data-akt="zumonat" data-m="${m}"${ok ? ' class="ok"' : ''}${m === monat ? ' aria-current="true"' : ''} aria-label="${n}, ${ok ? 'geprüft' : 'nicht geprüft'}"><b>${n.slice(0, 3)}</b><span>${ok ? HAKEN : ''}</span></button>`; }).join('')}</div>
      <p class="leise">${MONATE[monat]}: ${g ? gepruefttext(g) : 'noch nicht geprüft'}</p><button class="neben" data-akt="abrechnung">Abrechnung prüfen</button></div>`;
  }
  // Der Monat als Kalender: Farbe = Unternehmen, Zahl = Stunden, Zeichen = freier Tag; antippen führt zur Woche
  function monatskalender(jahr, monat) {
    const tage = [...monatstage(jahr, monat).tage.values()], je = new Map(), erfasst = tage.some(e => e.da);
    for (const z of daten.zettel) z.tage.forEach((x, i) => { if (x) { const t = z.mo + i * TAG; je.set(t, [...(je.get(t) || []), z.kunde.trim() || 'Ohne Namen']); } });
    return `<div class="monatsbild">${TAGE.map(n => `<span aria-hidden="true">${n.slice(0, 2)}</span>`).join('')}${tage.map((e, k) => {
      const i = (e.t - montag(e.t)) / TAG, namen = [...new Set(je.get(e.t) || [])], f = namen.map(n => farbe(n).slice(1)), g = grundAm(e.t), nach = !namen.length && nachMin(e.t), fest = feiertag(e.t), fehlt = erfasst && !e.da && e.t < heute() && i < 5 && !fest;
      const stil = [k ? '' : `grid-column:${i + 1}`, f.length ? `background:${f.length > 1 ? `linear-gradient(135deg,var(--c${f[0]}) 50%,var(--c${f[1]}) 50%)` : `var(--c${f[0]})`}` : ''].filter(Boolean).join(';');
      return `<button data-akt="zurwoche" data-t="${e.t}"${fehlt ? ' data-frei' : ''} class="${[f.length ? 'ja' : nach ? 'ja nach' : g || (fest && i < 5) ? 'frei' : fehlt ? 'fehlt' : i > 4 ? 'we' : '', e.t === heute() && 'heute'].filter(Boolean).join(' ')}"${stil ? ` style="${stil}"` : ''} aria-label="${[tagkurz(e.t), fest, ...namen.map(esc), nach ? NACH : '', e.min ? std(e.min) + ' Stunden' : g ? GRUND[g][0] : fehlt ? 'fehlt' : ''].filter(Boolean).join(', ')}"><b>${k + 1}</b><span>${f.length || nach ? (e.min ? glatt(e.min) : '') : g ? bild(ZEICHEN[g], 17) : fest ? bild(ZEICHEN.fest, 16) : fehlt ? '?' : ''}</span></button>`;
    }).join('')}</div>`;
  }
  // Unternehmen mit Kürzel, Anteil in ihrer Farbe und Stunden; liste = [Name, Minuten, Text darunter]
  const firmenanteile = (liste, alles) => `<div class="karten">${liste.map(([name, m, unten]) => `<button class="zeile ${farbe(name)}" ${name === 'Ohne Namen' || name === NACH ? 'disabled' : `data-akt="firma" data-name="${esc(name)}"`}>${kuerzel(name)}<span class="mitte"><b>${esc(name)}</b><span class="leise">${unten}</span><span class="anteil" aria-hidden="true"><i style="width:${alles ? Math.round(m / alles * 100) : 0}%"></i></span></span><span class="zahl">${std(m)}<small>Std.</small></span></button>`).join('')}</div>`;

  function vMonat() {
    const { jahr, monat } = ansicht, firmen = new Map(), art = { ...LEERART }, tage = new Set(); let alles = 0, offene = 0;
    for (const z of daten.zettel) z.tage.forEach((t, i) => {
      const d = new Date(z.mo + i * TAG);
      if (!t || d.getUTCFullYear() !== jahr || d.getUTCMonth() !== monat) return;
      const m = rechne(t).min, name = z.kunde.trim() || 'Ohne Namen', e = firmen.get(name) || { min: 0, tage: new Set() }, b = besondere(z.mo, i, t);
      e.min += m; if (m) { e.tage.add(+d); tage.add(+d); } firmen.set(name, e); alles += m; if (!z.sigK && !z.abgegeben) offene += m;
      for (const k in art) art[k] += b[k];
    });
    for (const k in daten.nachtrag) {
      const t = +k, d = new Date(t), m = nachMin(t); if (!m || d.getUTCFullYear() !== jahr || d.getUTCMonth() !== monat) continue;
      const e = firmen.get(NACH) || { min: 0, tage: new Set() }, b = tagart(t, m); e.min += m; e.tage.add(t); tage.add(t); firmen.set(NACH, e); alles += m; for (const x in art) art[x] += b[x];
    }
    const liste = [...firmen].sort((x, y) => y[1].min - x[1].min), feste = [...feiertage(jahr)].filter(([ms]) => new Date(ms).getUTCMonth() === monat), tagzahl = n => n === 1 ? '1 Tag' : n + ' Tage';
    const ohne = Object.keys(GRUND).flatMap(k => daten[k]).filter(t => { const d = new Date(t); return d.getUTCFullYear() === jahr && d.getUTCMonth() === monat && !festfrei(t); }).sort((a, b) => a - b).map(t => [t, freiMin(montag(t), (t - montag(t)) / TAG), grundAm(t)]), frei = ohne.reduce((x, e) => x + e[1], 0), weg = ohne.reduce((x, e) => x + unbezahlt(montag(e[0]), (e[0] - montag(e[0])) / TAG), 0), fest = feste.filter(([ms]) => festfrei(ms)).reduce((x, [ms]) => x + tagesrest(montag(ms), (ms - montag(ms)) / TAG), 0);
    const teile = {
      ueberblick: () => `${monatskarte(jahr, monat, alles, ohne, fest, weg)}${fehlliste(jahr, monat)}
        ${liste.length ? `<h2>Unternehmen</h2>${firmenanteile(liste.map(([name, e]) => [name, e.min, tagzahl(e.tage.size)]), alles)}${offene ? `<p class="leise">Davon ${std(offene)} Std. noch ohne Kundenunterschrift.</p>` : ''}` : ohne.length ? '' : leer('Keine Stunden in diesem Monat')}
        ${ohne.length ? `<h2>Nicht gearbeitet</h2><div class="karten">${bloecke(ohne).map(b => `<div class="zeile"><span class="bildchen">${bild(ZEICHEN[b.g])}</span><span class="mitte"><b>${GRUND[b.g][0]}</b><span class="leise">${b.n > 1 ? `${tagkurz(b.von)} – ${tagkurz(b.bis)}, ${b.n} Tage` : tagkurz(b.von)}</span></span><span class="std">${b.g === 'abgelehnt' ? 'unbezahlt' : b.g === 'ausgleich' ? 'frei' : b.g === 'frei' ? '0,00 Std.' : wochenstd() ? std(b.min) + ' Std.' : '–'}</span></div>`).join('')}</div>` : ''}
        ${feste.length ? `<h2>Feiertage in NRW</h2><div class="karten">${feste.map(([ms, n]) => `<div class="zeile"><span class="bildchen">${bild(ZEICHEN.fest)}</span><span class="mitte"><b>${n}</b></span><span class="std">${tagkurz(ms)}</span></div>`).join('')}</div>` : ''}
        ${kmMonatZeile(jahr, monat)}<h2>Listen</h2><div class="karten"><button class="zeile" data-akt="jahr"><span class="bildchen">${bild(ZEICHEN.buch)}</span><span class="mitte"><b>Jahresliste ${jahr}</b><span class="leise">Auch für die Steuer</span></span>${RECHTS}</button><button class="zeile" data-akt="monatexcel"><span class="bildchen">${bild(ZEICHEN.liste)}</span><span class="mitte"><b>Excel-Liste ${MONATE[monat]}</b><span class="leise">Jeder Tag in einer Zeile</span></span>${RECHTS}</button></div>
        ${monatsinhalt(jahr, monat).leer ? '' : `<button class="neben rot monatweg" data-akt="monatweg">${MONATE[monat]} komplett löschen</button>`}`,
      konto: () => !wochenstd() ? leer('Dein Zeitkonto', 'Trag deine Stunden pro Woche ein. Dann siehst du hier Plus- und Minusstunden.', '<button class="haupt" data-akt="lohn">Jetzt eintragen</button>')
        : `${monatsstand(jahr, monat, alles, ohne, fest, weg)}${kontoliste(jahr, monat)}${wochenliste(jahr, monat)}
        ${art.sa + art.so + art.ft + art.na ? `${titel(`Wochenende${art.na ? ', Feiertage und Nacht' : ' und Feiertage'}`, 'Schon in den Stunden oben enthalten. Nach Mitternacht zählt der neue Tag. Fällt ein Feiertag auf einen Sonntag, zählt er als Feiertag. Heiligabend und Silvester zählen ab 14 Uhr als Feiertag.')}<div class="karten">${[['Samstag', art.sa], ['Sonntag', art.so], ['Feiertag', art.ft], ['Nacht', art.na]].filter(x => x[1]).map(([n, m]) => posten(n, '', std(m) + ' Std.')).join('')}</div>` : ''}`.trim() || leer('Noch nichts zu rechnen', 'Sobald in diesem Monat etwas eingetragen ist, siehst du hier dein Zeitkonto.'),
      lohn: () => `${zahl(daten.lohn.stunde) ? lohnliste(alles, art, frei, fest, weg, ohne.filter(e => e[2] === 'urlaub').reduce((x, e) => x + e[1], 0), jahr, monat) || '<p class="leise abstand">In diesem Monat sind noch keine Stunden eingetragen.</p>' : leer('Was kommt ungefähr raus?', 'Trag deinen Stundenlohn ein. Dann schätzt die App deinen Bruttolohn.', '<button class="haupt" data-akt="lohn">Jetzt eintragen</button>')}${pruefjahr(jahr, monat)}`
    };
    return `<section class="tafel">${tafelkopf(MONATE[monat], jahr, ['monatzurueck', 'Voriger Monat'], ['monatvor', 'Nächster Monat'])}
      ${gross(alles + frei + fest)}<p class="konto">${frei + fest ? `davon ${std(alles)} gearbeitet · ` : ''}${tage.size ? `<b>${tage.size}</b> ${tage.size === 1 ? 'Arbeitstag' : 'Arbeitstage'}${(u => u ? ` bei ${u === 1 ? 'einem Unternehmen' : u + ' Unternehmen'}` : '')(liste.filter(x => x[0] !== NACH).length)}` : 'Noch keine Arbeitstage'}</p>${monatskalender(jahr, monat)}</section>
      <div class="reiter" role="group" aria-label="Bereich">${[['ueberblick', 'Überblick'], ['konto', 'Zeitkonto'], ['lohn', 'Lohn']].map(([k, n]) => `<button data-akt="reiter" data-k="${k}" aria-pressed="${k === reiter}">${n}</button>`).join('')}</div>
      ${teile[reiter]()}`;
  }

  /* ---------- Abrechnung prüfen ---------- */
  async function pruefeAbrechnung(bytes, passwort) {
    warten('Abrechnung wird gelesen …'); await new Promise(r => setTimeout(r, 40));
    try { ansicht = { art: 'abrechnung', a: await Abrechnung.lesen(bytes, passwort) }; }
    catch (e) {
      ansicht = { art: 'abrechnung', bytes: e.message === 'passwort' ? bytes : null, fehler: { passwort: passwort ? 'Das Passwort stimmt nicht.' : '', verschluesselung: 'Diese Art Passwortschutz kann die App nicht öffnen.', unbekannt: 'Darin habe ich keine Abrechnung erkannt. Die App kann nur Abrechnungen lesen, die so aufgebaut sind wie die von LeViva, und keine Fotos oder Scans.' }[e.message] ?? 'Die Datei lässt sich nicht lesen.' };
    }
    warten(); zeige(); const f = $('#pw'); if (f) f.focus();
  }
  // Was die App für einen Monat kennt, je Tag: gearbeitete Minuten und freie Minuten mit Grund
  // Alles, was in einem Monat eingetragen ist (für „Monat löschen“)
  function monatsinhalt(jahr, monat) {
    const drin = t => { const d = new Date(t); return d.getUTCFullYear() === jahr && d.getUTCMonth() === monat; }, k = schluessel(jahr, monat);
    const tage = daten.zettel.reduce((x, z) => x + z.tage.filter((v, i) => v && drin(z.mo + i * TAG)).length, 0);
    const gruende = Object.keys(GRUND).reduce((x, g) => x + daten[g].filter(drin).length, 0), nach = Object.keys(daten.nachtrag).filter(t => drin(+t)).length;
    const leerzettel = daten.zettel.filter(z => !z.tage.some(Boolean) && drin(z.mo)).length;
    const geplant = daten.geplant.filter(g => drin(g.t)).length;
    return { drin, k, tage, gruende, nach, leerzettel, geplant, leer: !tage && !gruende && !nach && !leerzettel && !geplant && !daten.geprueft[k] && !daten.ausgezahlt[k] };
  }
  function monatstage(jahr, monat) {
    const tage = new Map(), art = { ...LEERART };
    for (let t = Date.UTC(jahr, monat, 1); new Date(t).getUTCMonth() === monat; t += TAG) {
      const mo = montag(t), i = (t - mo) / TAG, e = { t, min: 0, zettel: false, grund: grundZaehlt(t) ? GRUND[grundZaehlt(t)][0] : feiertag(t) && i < 5 ? 'Feiertag frei' : '' };
      for (const z of daten.zettel) if (z.mo === mo && z.tage[i]) { e.zettel = true; e.min += rechne(z.tage[i]).min; const b = besondere(mo, i, z.tage[i]); for (const k in art) art[k] += b[k]; }
      const n = nachMin(t); if (n) { e.min += n; e.nach = true; const b = tagart(t, n); for (const k in art) art[k] += b[k]; }
      e.weg = unbezahlt(mo, i); e.frei = festfrei(t) ? tagesrest(mo, i) : freiMin(mo, i); e.da = e.zettel || !!grundAm(t) || !!e.nach; tage.set(new Date(t).getUTCDate(), e);
    }
    return { tage, art };
  }
  const deut = (z, st = 2) => z.toLocaleString('de-DE', { minimumFractionDigits: st, maximumFractionDigits: st });
  function vAbrechnung() {
    const kopf = `<div class="kopf"><button class="zurueck" data-akt="monatauf">${LINKS}Monat</button></div>`, a = ansicht.a, l = daten.lohn;
    const geheim = '<p class="leise">Die App liest die Datei nur auf diesem Gerät. Datei und Passwort werden nicht gespeichert. Beim Abhaken merkt sie sich nur das Datum, die Zahl der abweichenden Tage und den Stand deines Stundenkontos.</p>';
    if (!a) return kopf + `<h1>Abrechnung prüfen</h1>${ansicht.bytes ? `<div class="karten feld"><label>Passwort der PDF<input type="password" id="pw" autocomplete="off"></label><p class="fehler">${ansicht.fehler || ''}</p><button class="haupt" data-akt="pwoeffnen">Öffnen</button></div>` : `<p class="hinweis">${ansicht.fehler}</p><button class="haupt" data-akt="abrechnung">Andere Datei wählen</button>`}${geheim}`;
    const { tage, art } = monatstage(a.jahr, a.monat), liste = [...tage.values()], da = liste.some(e => e.da);
    // Tage mit Stunden (oder „FE“) auf der Abrechnung, an denen die App noch gar nichts hat
    const fehlen = ansicht.fehlen = [...a.tage].filter(([nr, p]) => { const e = tage.get(nr); return e && !e.da && !e.frei && !e.weg && (typeof p === 'number' ? p > 0 && p <= 24 : p === 'FE'); });
    const schonda = liste.filter(e => e.nach).length, fe = fehlen.filter(x => x[1] === 'FE').length;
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
      ${fehlen.length ? `<div class="hinweis"><b>${fehlen.length === 1 ? '1 Tag fehlt' : fehlen.length + ' Tage fehlen'} in der App.</b> Die Abrechnung hat dafür ${fe ? 'Stunden oder „FE“' : 'Stunden'}. Übernimmst du sie, zählen sie in Monat, Jahr und Zeitkonto mit, ohne Uhrzeit und ohne Kunden.${fe ? ' „FE“ wird als „Abgelehnt“ markiert.' : ''} Krank- und Urlaubstage markier vorher in der Woche, sonst zählen sie als gearbeitet.<span class="wahlzeile"><button class="link stark" data-akt="nachholen">${fehlen.length === 1 ? 'Fehlenden Tag' : 'Fehlende Tage'} übernehmen</button></span></div>` : ''}
      ${fixzuwenig ? `<p class="hinweis">Bezahlt wurden <b>${deut(a.stunden)} Std.</b>, nicht die festen ${std(ziel)}. Hast du einen Einsatz abgelehnt? Dann markier den Tag in der Woche als „Abgelehnt“. Sonst schau in deinen Vertrag oder frag nach.<span class="wahlzeile"><button class="link" data-akt="nachstunden">App auf echte Stunden umstellen</button></span></p>` : ''}
      ${da ? `${anders.length ? `<h2>Abweichende Tage</h2><div class="karten">${anders.map(([e, p, s]) => posten(tagkurz(e.t), `App: ${s ? deut(s) + ' Std.' : 'nichts'}${e.grund && e.frei ? ' (' + e.grund + ')' : ''} · Abrechnung: ${stund(p)}`, vz((typeof p === 'number' ? p : 0) - s))).join('')}</div>${anders.some(x => typeof x[1] === 'string') ? '<p class="leise">Buchstaben wie „FE“ sind Kürzel der Firma für Tage ohne bezahlte Stunden. Frag nach, was sie bedeuten.</p>' : ''}` : ''}
      <h2>Stunden</h2><div class="karten">${vergleich('Gesamt', app, a.stunden)}${zeile('Sonntag', zahl(l.so) ? art.zso : art.so, a.so)}${zeile('Feiertag', zahl(l.ft) ? art.zft : art.ft, a.ft)}${zeile('Nacht', art.zna, a.na)}${a.konto === undefined ? '' : vorher && Number.isFinite(vorher.konto) ? vergleich('Stundenkonto', vorher.konto + app - a.stunden, a.konto) : posten('Stundenkonto', 'Stand laut Abrechnung', deut(a.konto))}</div>` : ''}
      <h2>Lohn laut Abrechnung</h2><div class="karten">${a.arten.map(x => posten(esc(x.name), x.stunden ? `${deut(x.stunden)} Std. × ${euro(x.preis)}${x.stimmt ? '' : '<br><span class="minus">Ergibt nach App ' + euro(Math.round(x.stunden * x.preis * 100) / 100) + '</span>'}` : '', euro(x.brutto))).join('')}<div class="summe"><span>Brutto</span><span>${euro(a.arten.reduce((x, y) => x + y.brutto, 0))}</span></div></div>
      <p class="leise">${rechen.length ? 'Mindestens eine Zeile ist nicht richtig ausgerechnet.' : 'Alle Zeilen sind richtig ausgerechnet.'} Steuern und Netto prüft die App nicht.</p>
      ${a.stundenlohn ? `<h2>Deine Lohnwerte</h2><div class="karten">${[['Stundenlohn', eigen, a.stundenlohn, euro], ['Grundlohn für Zuschläge', basis, a.grundlohn, euro], ['Zuschlag Sonntag', zahl(l.so), a.prozent.so, x => x + ' %'], ['Zuschlag Feiertag', zahl(l.ft), a.prozent.ft, x => x + ' %'], ['Zuschlag Nacht', zahl(l.na), a.prozent.na, x => x + ' %']].filter(x => x[2]).map(([n, x, y, f]) => posten(n, `App: ${x ? f(x) : 'leer'} · Abrechnung: ${f(y)}`, x === y ? ok : '<span class="minus">anders</span>')).join('')}</div>${neu.length ? '<button class="neben" data-akt="uebernimm">Werte der Abrechnung übernehmen</button>' : ''}` : ''}
      ${da ? '' : `<h2>Stunden je Tag laut Abrechnung</h2><div class="karten">${[...a.tage].filter(x => x[1]).map(([nr, p]) => posten(tagkurz(Date.UTC(a.jahr, a.monat, nr)), '', stund(p))).join('')}<div class="summe"><span>Gesamt</span><span>${deut(a.stunden)} Std.</span></div></div>`}
      ${haken ? `<p class="hinweis gut abstand"><b>${gepruefttext(haken)}</b><button class="link" data-akt="hakenweg">Haken entfernen</button></p>` : `<button class="haupt" data-akt="abhaken">${MONATE[a.monat]} als geprüft abhaken</button>`}
      ${schonda ? `<p class="leise">${schonda === 1 ? '1 Tag' : schonda + ' Tage'} in ${MONATE[a.monat]} stammen aus einer Abrechnung. <button class="link rot" data-akt="nachalle">Wieder entfernen</button></p>` : ''}
      <button class="neben" data-akt="abrechnung">Andere Abrechnung wählen</button>${titel('Deine Datei', geheim.slice(17, -4))}`;
  }

  const monatstext = () => wochenstd() ? `${glatt(wochenstd() * 60)} Std. pro Woche sind im Schnitt ${std(wochenstd() * 260)} Std. im Monat.` : '';
  const lohnfehler = () => zahl(daten.lohn.woche) > 60 ? 'Bitte die Stunden pro Woche eintragen, nicht pro Monat.' : zahl(daten.lohn.na) && (daten.lohn.nv || '23:00') === (daten.lohn.nb || '06:00') ? 'Beginn und Ende der Nacht sind gleich.' : ['woche', 'stunde', 'basis', 'so', 'ft', 'na', 'kf', 'kinder', 'kvz', 'zuz', 'km'].some(k => String(daten.lohn[k] ?? '').trim() && zahl(daten.lohn[k]) === null) || (String(daten.lohn.wagen ?? '').trim() && betrag(daten.lohn.wagen) === null) ? 'Bitte nur Zahlen eintragen, zum Beispiel 7,5.' : '';

  function vSichern() {
    return `<div class="kopf"><button class="zurueck ohne" data-akt="abbruch">Abbrechen</button></div><h1>Sicherung speichern</h1>
      <p class="leise">In der Sicherung stehen deine Unterschrift, deine Zettel und dein Lohn. Mit einem Passwort kann sie niemand sonst lesen.</p>
      <div class="karten feld"><label>Neues Passwort (mindestens 8 Zeichen)<input type="password" id="pw" autocomplete="new-password"></label><label>Passwort wiederholen<input type="password" id="pw2" autocomplete="new-password"></label>
      <p class="fehler" id="pwfehler"></p><button class="haupt" data-akt="sichernmit">Mit Passwort speichern</button></div>
      <p class="hinweis"><b>Schreib dir das Passwort auf.</b> Die App speichert es nicht. Ohne Passwort lässt sich diese Sicherung nie wieder öffnen.</p>
      <button class="link breit" data-akt="sichernohne">Ohne Passwort speichern</button>`;
  }
  function vEntsperren() {
    return `<div class="kopf"><button class="zurueck ohne" data-akt="einrichten">Abbrechen</button></div><h1>Sicherung öffnen</h1>
      <div class="karten feld"><label>Passwort dieser Sicherung<input type="password" id="pw" autocomplete="off"></label><p class="fehler">${ansicht.fehler}</p><button class="haupt" data-akt="entsperre">Öffnen</button></div>`;
  }

  /* ---------- Anleitung ---------- */
  function vAnleitung() {
    const l = [
      istIOS && !alsApp && ['Auf den Home-Bildschirm legen', 'Tippe unten auf „Teilen“ und dann auf „Zum Home-Bildschirm“. Öffne die App danach immer von dort.'],
      ['Einrichten', 'Lade einmal die leere LeViva-Vorlage „Zeitnachweise“, trag deinen Namen ein und unterschreibe mit dem Finger.'],
      ['Zettel anlegen', 'Tippe in der Woche auf „Neuer Stundenzettel“ und trag deine Zeiten ein. Jedes Unternehmen bekommt einen eigenen Zettel. Zur nächsten Woche kommst du auch durch Wischen.'],
      ['Unterschreiben lassen', 'Gib dem Kunden dein Handy. Er prüft die Stunden und unterschreibt mit dem Finger.'],
      ['PDF verschicken', 'Schick das fertige PDF an deine Firma und heb es selbst auf. Die Unterschrift des Kunden wird danach aus der App gelöscht.'],
      ['Sicherung machen', 'Speichere ab und zu eine Sicherung unter „Einrichten“. Ist das Handy weg, sind sonst auch deine Zettel weg.']].filter(Boolean);
    return `${ansicht.zurueck ? `<div class="kopf"><button class="zurueck" data-akt="einrichten">${LINKS}Einrichten</button></div>` : ''}<section class="tafel willkommen">${ZETTELBILD}<h1>So funktioniert die App</h1><p>Zeiten eintragen, unterschreiben lassen, PDF verschicken.</p></section>
      <ol class="anleitung">${l.map(([n, x]) => `<li><b>${n}</b><span>${x}</span></li>`).join('')}</ol>
      <p class="leise">Alles bleibt auf diesem Gerät, es gibt kein Konto und keine Anmeldung. Die App passt nur zur Vorlage von LeViva und kennt die Feiertage in Nordrhein-Westfalen.</p>
      ${ansicht.zurueck ? '' : '<button class="haupt" data-akt="los">Los geht’s</button>'}`;
  }

  /* ---------- Einrichten ---------- */
  // Geplante Dienste
  const planTag = g => ({ von: g.von, bis: g.bis, p: g.p, sonst: '' });
  function planKarte(g) {
    const r = rechne(planTag(g)), mo = montag(g.t), zs = zuschlagEuro(mo, (g.t - mo) / TAG, planTag(g));
    return `<div class="zeile plan">${kuerzel(g.kunde)}<span class="mitte"><b>${esc(g.kunde)}</b><span class="leise">${tagkurz(g.t)}, ${g.von} – ${g.bis}, ${std(r.min)} Std.${zs ? ' · ' + zuschlagText(zs) : ''}${(m => m ? ' · ' + m : '')(kmMarke(g.t, g.kunde, g.ort))}</span><span class="planknoepfe">${g.t <= heute() ? `<button class="link stark" data-akt="planok" data-id="${g.id}">Hat stattgefunden</button>` : ''}<button class="link rot" data-akt="planweg" data-id="${g.id}">Entfernen</button></span></span></div>`;
  }
  function planinfo() {
    const a = ansicht; if (!a.von || !a.bis) return ''; const t = planTag(a), r = rechne(t); if (r.fehler) return '';
    const mo = montag(a.tag), km = kmMarke(a.tag, a.kunde || '', a.ort || ''); return std(r.min) + ' Std.' + (zuschlagEuro(mo, (a.tag - mo) / TAG, t) ? ' · ' + zuschlagText(zuschlagEuro(mo, (a.tag - mo) / TAG, t)) : '') + (km ? ' · ' + km : '');
  }
  function vPlanen() {
    const a = ansicht, d = dienstzeiten({ kunde: a.kunde || '' });
    const bekannt = a.bekannt = [...daten.kunden, ...[...daten.zettel].sort((x, y) => y.mo - x.mo).map(z => ({ name: z.kunde.trim(), ort: z.ort.trim() }))].filter((k, i, l) => k.name && l.findIndex(x => x.name.toLowerCase() === k.name.toLowerCase()) === i).slice(0, 12);
    return `${zurueck()}${titel('Dienst planen', 'Geplante Dienste zählen noch nicht und kommen nicht auf den Stundenzettel. Ist der Tag da, tippst du auf „Hat stattgefunden“. Dann trägt die App den Dienst in den Stundenzettel der Woche ein.', 'h1')}
      <h2>Unternehmen</h2>${bekannt.length ? `<div class="chips">${bekannt.map((k, i) => `<button data-akt="plannimm" data-i="${i}">${kuerzel(k.name)}<span>${esc(k.name)}</span></button>`).join('')}</div>` : ''}
      <div class="karten feld"><label>Name des Kunden<input type="text" data-plan="kunde" value="${esc(a.kunde)}" autocomplete="off"></label><label>Einsatzort<input type="text" data-plan="ort" value="${esc(a.ort)}" autocomplete="off"></label></div>
      <h2>Wann?</h2><div class="karten feld"><label>Tag<input type="date" data-plan="tag" value="${new Date(a.tag).toISOString().slice(0, 10)}"></label>
      ${d.length ? `<div class="dienste"><small>Deine Dienste bei ${esc(a.kunde.trim())}</small><div class="chips">${d.map((e, k) => `<button data-akt="plandienst" data-k="${k}" aria-pressed="${dienstSchluessel(e) === dienstSchluessel(planTag(a))}"><span>${e.von} – ${e.bis}</span><small>${std(e.min)} Std.</small></button>`).join('')}</div></div>` : ''}
      <div class="paar"><label>Beginn<input type="time" data-plan="von" value="${esc(a.von)}"></label><label>Ende<input type="time" data-plan="bis" value="${esc(a.bis)}"></label></div>
      <div class="paar"><label>Pause von<input type="time" data-plan="p0" value="${esc(a.p[0][0])}"></label><label>bis<input type="time" data-plan="p1" value="${esc(a.p[0][1])}"></label></div>
      <p class="fehler" id="planfehler"></p><p class="leise" id="planinfo">${planinfo()}</p></div>
      <button class="haupt" data-akt="planspeichern">Dienst planen</button>`;
  }
  /* ---------- Dienstwagen: Kilometer (50/50-Regel) ---------- */
  // daten.km: tacho [{ t, km }] (der früheste Stand ist die Übernahme), strecken [{ id, name, km (hin und zurück), vorl, adr, namen (weitere Namen) }],
  // abw { 'Tag|name' oder 'Tag': km } (abweichende km eines Dienstes), fahrten [{ t, name }] (Dienste aus der Zeit vor der App, nur für die km),
  // heim (eigene Adresse, nur für „Strecke ausrechnen“). Alles bleibt auf diesem Gerät und ist in der Sicherung.
  // Arbeits-km = jeder Tag bis heute mit Stunden im Zettel × Strecke des Unternehmens. Privat-km = Tacho seit Übernahme minus Arbeits-km, höchstens so viel wie Arbeits-km.
  const nk = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, ' ').trim();
  const kmText = (x, n = 1) => (+x || 0).toLocaleString('de-DE', { minimumFractionDigits: n, maximumFractionDigits: n });
  const tachoText = x => x.toLocaleString('de-DE', { maximumFractionDigits: 1 });
  const kmZahl = t => { let s = String(t ?? '').trim().replace(/\s|km/gi, ''); if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, ''); return /^\d{1,7}([.,]\d{1,2})?$/.test(s) ? +s.replace(',', '.') : null; };
  const kmAn = () => daten.km.tacho.length > 0;
  const tachoListe = () => [...daten.km.tacho].sort((a, b) => a.t - b.t);
  const neueId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  // Strecke zu einem Unternehmen: gleicher Name (auch mit Einsatzort dahinter), sonst ein eindeutiger Teil des Namens
  function streckeZu(name, ort = '') {
    const n = nk(name), n2 = nk(name + ' ' + ort), l = daten.km.strecken; if (!n) return null;
    const namen = s => [s.name, ...s.namen].map(nk).filter(Boolean);
    const genau = l.find(s => namen(s).some(x => x === n || x === n2)); if (genau) return genau;
    const teils = l.filter(s => namen(s).some(x => x.length >= 4 && (n.length >= 4 && (x.includes(n) || n.includes(x)) || n2.includes(x))));
    return teils.length === 1 ? teils[0] : null;
  }
  const kmAbw = (t, name, allein) => { const a = daten.km.abw, k = t + '|' + nk(name); return Number.isFinite(a[k]) ? a[k] : allein && Number.isFinite(a[t]) ? a[t] : undefined; };
  // Alle gefahrenen Dienste seit der Übernahme bis heute: aus den Zetteln (Tage mit Stunden), dazu Startdaten für Tage ohne Zettel
  function kmFahrten() {
    const l = tachoListe(); if (!l.length) return [];
    const seit = l[0].t, h = heute(), m = new Map();
    for (const z of daten.zettel) z.tage.forEach((x, i) => {
      const t = z.mo + i * TAG, name = z.kunde.trim() || 'Ohne Namen'; if (!x || t < seit || t > h || !rechne(x).min) return;
      const k = t + '|' + nk(name); if (!m.has(k)) m.set(k, { t, name, ort: z.ort.trim(), k });
    });
    const belegt = new Set([...m.values()].map(f => f.t));
    for (const f of daten.km.fahrten) { const k = f.t + '|' + nk(f.name); if (f.t >= seit && f.t <= h && !belegt.has(f.t) && !m.has(k)) m.set(k, { t: f.t, name: f.name, ort: '', k, alt: true }); }
    const zahl1 = new Map(); for (const f of m.values()) zahl1.set(f.t, (zahl1.get(f.t) || 0) + 1);
    return [...m.values()].map(f => { const s = streckeZu(f.name, f.ort), a = kmAbw(f.t, f.name, zahl1.get(f.t) === 1); return { ...f, s, anders: a !== undefined, km: a !== undefined ? a : s && Number.isFinite(s.km) ? s.km : null }; }).sort((a, b) => a.t - b.t || a.name.localeCompare(b.name));
  }
  // Tachostand am Ende eines Tages; zwischen zwei Ständen gleichmäßig geschätzt. Der erste Stand gilt ab Beginn seines Tages.
  function tachoAm(t) {
    const l = tachoListe().map((e, i) => ({ t: i ? e.t : e.t - TAG, km: e.km }));
    if (!l.length || t < l[0].t || t > l[l.length - 1].t) return null;
    const i = l.findIndex(e => e.t >= t), b = l[i]; if (b.t === t) return { km: b.km, genau: true };
    const a = l[i - 1]; return { km: a.km + (b.km - a.km) * (t - a.t) / (b.t - a.t), genau: false };
  }
  const ampel = p => p === null ? '' : p >= 52 ? 'gruen' : p >= 50 ? 'gelb' : 'rot';
  const AMPEL = { gruen: 'Alles im grünen Bereich.', gelb: 'Knapp. Fahr privat etwas weniger.', rot: 'Mehr privat gefahren als erlaubt.' };
  function kmStand() {
    const l = tachoListe(); if (!l.length) return null;
    const a = l[0], z = l[l.length - 1], f = kmFahrten(), h = heute(), plus = x => x.reduce((s, e) => s + (e.km || 0), 0);
    const gefahren = z.km - a.km, arbeit = plus(f.filter(e => e.t <= z.t)), anteil = gefahren > 0 ? arbeit / gefahren * 100 : null;
    const d = new Date(h), ende = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0), danach = plus(f.filter(e => e.t > z.t)), schon = new Set(f.map(e => e.t + '|' + nk(e.name)));
    const plan = daten.geplant.filter(g => g.t >= h && g.t <= ende && !schon.has(g.t + '|' + nk(g.kunde))).map(g => { const s = streckeZu(g.kunde, g.ort); return { g, km: s && Number.isFinite(s.km) ? s.km : null }; });
    const plankm = plus(plan), arbeitEnde = arbeit + danach + plankm, start = Math.max(z.t + TAG, h), tage = Math.max(0, (ende - start) / TAG + 1), rest = 2 * arbeit + danach + plankm - gefahren;
    return { a, z, l, f, gefahren, arbeit, privat: gefahren - arbeit, anteil, farbe: ampel(anteil), ende, danach, plan, plankm, arbeitEnde, maxTacho: a.km + 2 * arbeitEnde, rest, tage, proTag: tage ? rest / tage : null, fehlt: f.filter(e => e.km === null), alt: h - z.t >= 7 * TAG };
  }
  // Monate seit der Übernahme bis zum letzten Tachostand; Monatsgrenzen ohne eigenen Stand sind geschätzt
  function kmMonate(s) {
    const l = [], d = new Date(s.a.t); let j = d.getUTCFullYear(), m = d.getUTCMonth();
    while (Date.UTC(j, m, 1) <= s.z.t) {
      const von = Math.max(Date.UTC(j, m, 1) - TAG, s.a.t - TAG), bis = Math.min(Date.UTC(j, m + 1, 0), s.z.t), a = tachoAm(von), b = tachoAm(bis);
      const arbeit = s.f.filter(e => e.t > von && e.t <= bis).reduce((x, e) => x + (e.km || 0), 0), gef = b.km - a.km;
      l.push({ j, m, bis, voll: bis === Date.UTC(j, m + 1, 0), arbeit, gef, privat: gef - arbeit, anteil: gef > 0 ? arbeit / gef * 100 : null, genau: a.genau && b.genau });
      if (++m > 11) { m = 0; j++; }
    }
    return l;
  }
  // Kleiner Hinweis an einem Dienst: „+ 41,2 km“
  function kmMarke(t, name, ort) {
    if (!kmAn() || t < tachoListe()[0].t || !name.trim()) return '';
    const s = streckeZu(name, ort), a = kmAbw(t, name, true), km = a !== undefined ? a : s && s.km;
    return Number.isFinite(km) ? `+ ${kmText(km)} km` : 'Strecke fehlt';
  }
  const ampelpunkt = f => `<i class="ampelpunkt ${f}" aria-hidden="true"></i>`;
  const prozent = p => p === null ? '–' : kmText(p) + ' %';
  // Zeile oben in der aktuellen Woche
  function kmWochenzeile() {
    const s = kmStand(); if (!s || s.anteil === null) return '';
    return `<button class="konto kmzeile" data-akt="kilometer">${ampelpunkt(s.farbe)}<span>Dienstwagen: ${prozent(s.anteil)} Arbeit${s.tage ? ` · privat noch ${kmText(Math.max(0, s.rest), 0)} km bis ${kurz(s.ende)}` : ''}</span></button>`;
  }
  function kmHinweis() {
    const s = kmStand(); if (!s) return '';
    const namen = [...new Set([...s.fehlt.map(e => e.name), ...s.plan.filter(e => e.km === null).map(e => e.g.kunde)])];
    return [s.alt ? `<div class="hinweis">Dein letzter Tachostand ist vom ${datum(s.z.t)}. Trag den aktuellen ein, dann stimmt die Rechnung.<span class="wahlzeile"><button class="link stark" data-akt="kilometer">Tachostand eintragen</button></span></div>` : '',
      namen.length ? `<div class="hinweis">Für ${namen.map(esc).join(', ')} fehlt noch die Strecke. Ohne sie zählen diese Dienste 0 km.<span class="wahlzeile"><button class="link stark" data-akt="kilometer">Strecke eintragen</button></span></div>` : ''].join('');
  }
  function kmMonatZeile(j, m) {
    const s = kmStand(); if (!s) return '';
    const x = kmMonate(s).find(e => e.j === j && e.m === m), arbeit = s.f.filter(e => { const d = new Date(e.t); return d.getUTCFullYear() === j && d.getUTCMonth() === m; }).reduce((a, e) => a + (e.km || 0), 0);
    if (!x && !arbeit) return '';
    return `<h2>Dienstwagen</h2><div class="karten"><button class="zeile" data-akt="kilometer"><span class="bildchen">${bild(ZEICHEN.auto)}</span><span class="mitte"><b>${kmText(arbeit)} km für die Arbeit</b><span class="leise">${x && x.anteil !== null ? `Privat ${kmText(x.privat)} km, ${prozent(x.anteil)} Arbeit${x.voll ? '' : ` (bis ${kurz(x.bis)})`}${x.genau ? '' : ', geschätzt'}` : 'Für Privat fehlt noch ein Tachostand'}</span></span>${RECHTS}</button></div>`;
  }
  // Strecke mit OpenStreetMap, nur auf Knopfdruck: Adressen über Nominatim (höchstens 1 Anfrage pro Sekunde), Weg über den Routenplaner von FOSSGIS (OSRM, schnellster Weg)
  async function route(von, nach) {
    const zeit = () => window.AbortSignal && AbortSignal.timeout ? { signal: AbortSignal.timeout(20000) } : {};
    // Erst Nominatim, klappt das nicht (gesperrt, keine Verbindung), Photon (komoot, ebenfalls OpenStreetMap)
    const nominatim = async q => { const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=de&accept-language=de&q=' + encodeURIComponent(q), zeit()); if (!r.ok) throw new Error('netz'); const j = await r.json(); if (!Array.isArray(j)) throw new Error('netz'); return j[0] ? [+j[0].lon, +j[0].lat] : null; };
    const photon = async q => { const r = await fetch('https://photon.komoot.io/api/?limit=1&lang=de&q=' + encodeURIComponent(q), zeit()); if (!r.ok) throw new Error('netz'); const j = await r.json(), p = j.features && j.features[0]; return p && p.properties && p.properties.countrycode === 'DE' ? p.geometry.coordinates : null; };
    const suche = async q => {
      let p; try { p = await nominatim(q); } catch (e) { p = await photon(q); }
      if (!p) throw Object.assign(new Error('adresse'), { wo: q });
      return p[0].toFixed(6) + ',' + p[1].toFixed(6);
    };
    const a = await suche(von); await new Promise(r => setTimeout(r, 1100)); const b = await suche(nach);
    const weg = async (x, y) => { const r = await fetch(`https://routing.openstreetmap.de/routed-car/route/v1/driving/${x};${y}?overview=false&alternatives=false&steps=false`, zeit()), j = await r.json(); if (j.code !== 'Ok' || !j.routes || !j.routes[0]) throw new Error('netz'); return j.routes[0].distance / 1000; };
    return { hin: await weg(a, b), zurueck: await weg(b, a) };
  }
  const ISO = t => new Date(t).toISOString().slice(0, 10);
  function vKilometer() {
    const a = ansicht, s = kmStand(), k = daten.km;
    const kopf = `${zurueck()}${titel('Dienstwagen', 'Du darfst privat höchstens so viel fahren wie für die Arbeit. Arbeit ist der Weg von zu Hause zum Einsatz und zurück. Die App zählt jeden Tag, an dem im Stundenzettel Stunden stehen, mit der Strecke des Unternehmens. Urlaub, Krank, Frei und Abgelehnt zählen 0 km. Geplante Dienste zählen erst, wenn sie stattgefunden haben, vorher nur in der Vorschau. Privat ist alles, was der Tacho mehr anzeigt. Das ist kein Fahrtenbuch für das Finanzamt.', 'h1')}`;
    const eingabe = `<div class="karten feld"><div class="paar"><label>Tag<input type="date" data-tacho="t" value="${ISO(a.tt)}" max="${ISO(heute())}"></label><label>Tachostand<input type="text" inputmode="decimal" data-tacho="km" value="${esc(a.tk)}" autocomplete="off" placeholder="${s ? tachoText(s.z.km) : 'km'}"></label></div><p class="fehler" id="tachofehler"></p><button class="haupt" data-akt="tachospeichern">${s ? 'Tachostand speichern' : 'Als Übernahme speichern'}</button></div>`;
    const laden = '<button class="neben" data-akt="einlesen">Kilometer-Datei laden</button>';
    if (!s) return kopf + `<p class="leise">Trag zuerst den Tachostand ein, mit dem du den Wagen bekommen hast, und den Tag. Ab diesem Tag zählt die App.</p>${eingabe}<h2>Oder Startdaten laden</h2><p class="leise">Aus einer Kilometer-Datei übernimmt die App Tachostände, Strecken und frühere Dienste. Es wird nur ergänzt, nichts gelöscht.</p>${laden}`;
    const monate = kmMonate(s).reverse(), offen = new Set(s.fehlt.map(e => e.name)), zaehl = st => s.f.filter(e => e.s === st).length;
    const fahrtzeile = e => `<div class="zeile kmfahrt"><span class="mitte"><b>${tagkurz(e.t)}</b><span class="leise">${esc(e.name)}${e.alt ? ' (Startdaten)' : ''}${e.anders ? ' · abweichend' : ''}</span></span><input type="text" inputmode="decimal" class="${e.anders ? 'anders' : ''}" data-kmabw="${esc(e.k)}" value="${e.km === null ? '' : kmText(e.km)}" placeholder="fehlt" aria-label="Kilometer am ${tagkurz(e.t)}, ${esc(e.name)}" autocomplete="off"></div>`;
    const proMonat = new Map(); for (const e of [...s.f].reverse()) { const d = new Date(e.t), key = d.getUTCFullYear() + '-' + d.getUTCMonth(); if (!proMonat.has(key)) proMonat.set(key, []); proMonat.get(key).push(e); }
    const jetzt = new Date(heute()), diesmal = jetzt.getUTCFullYear() + '-' + jetzt.getUTCMonth();
    return kopf + `<section class="papier stand kmkopf"><span>Stand am ${datum(s.z.t)}</span><b>${tachoText(s.z.km)} km</b></section>
      ${s.anteil === null ? '<p class="leise">Sobald du einen zweiten Tachostand einträgst, rechnet die App Arbeit und Privat aus.</p>' : `<p class="ampel">${ampelpunkt(s.farbe)}<b>${prozent(s.anteil)} Arbeit</b><span>${AMPEL[s.farbe]}</span></p>
      <div class="karten dreier"><span><i>Gefahren</i><b>${kmText(s.gefahren, 0)}</b></span><span><i>Arbeit ${prozent(s.anteil)}</i><b>${kmText(s.arbeit)}</b></span><span class="${s.privat > s.arbeit ? 'minus' : ''}"><i>Privat ${prozent(100 - s.anteil)}</i><b>${kmText(s.privat)}</b></span></div>`}
      ${s.alt ? `<p class="pause">Dein letzter Tachostand ist vom ${datum(s.z.t)}. Trag den aktuellen ein.</p>` : ''}
      ${offen.size ? `<h2>Strecke fehlt</h2><div class="karten">${[...offen].map(n => `<div class="zeile kmwahl"><span class="mitte"><b>${esc(n)}</b><span class="leise">${s.fehlt.filter(e => e.name === n).length} Dienste zählen noch 0 km</span>${k.strecken.length ? `<select data-kmname="${esc(n)}" aria-label="Gleiche Strecke wie"><option value="">Gleiche Strecke wie …</option>${k.strecken.map(x => `<option value="${x.id}">${esc(x.name)} (${kmText(x.km)} km)</option>`).join('')}</select>` : ''}</span><button class="link stark" data-akt="strecke" data-name="${esc(n)}">Neu</button></div>`).join('')}</div>` : ''}
      <h2>Tachostand eintragen</h2>${eingabe}
      ${s.tage ? `${titel(`Bis ${kurz(s.ende)}`, 'Vorschau bis Monatsende: Arbeit bis heute plus deine geplanten Dienste. Fällt ein Dienst aus, wird das Budget kleiner.')}<div class="karten">
        ${posten('Arbeit bisher', s.danach ? `davon ${kmText(s.danach)} km seit dem letzten Tachostand` : '', kmText(s.arbeit + s.danach) + ' km')}
        ${posten('Geplante Dienste', s.plan.length ? `${s.plan.length === 1 ? '1 Dienst' : s.plan.length + ' Dienste'}${s.plan.some(e => e.km === null) ? ', bei manchen fehlt die Strecke' : ''}` : 'Noch nichts geplant', '+ ' + kmText(s.plankm) + ' km')}
        ${posten('Privat noch frei', s.rest < 0 ? `Du bist ${kmText(-s.rest)} km drüber` : s.proTag !== null ? `etwa ${kmText(s.proTag, 0)} km pro Tag` : '', `<span class="${s.rest < 0 ? 'kmrot' : ''}">${kmText(Math.max(0, s.rest), 0)} km</span>`)}
        ${posten(`Höchster Tachostand am ${kurz(s.ende)}`, '', tachoText(Math.floor(s.maxTacho)))}</div>` : ''}
      <div class="titel"><h2>Strecken<small>Von zu Hause hin und zurück</small></h2><button class="plusknopf zart" data-akt="strecke">${PLUS}Hinzufügen</button></div>
      ${k.strecken.length ? `<div class="karten">${[...k.strecken].sort((x, y) => x.name.localeCompare(y.name, 'de')).map(x => `<button class="zeile" data-akt="strecke" data-id="${x.id}">${kuerzel(x.name)}<span class="mitte"><b>${esc(x.name)}</b><span class="leise">${zaehl(x) === 1 ? '1 Dienst' : zaehl(x) + ' Dienste'}${x.vorl ? ' · <span class="offen">vorläufig</span>' : ''}</span></span><span class="std">${kmText(x.km)} km</span>${RECHTS}</button>`).join('')}</div>` : '<p class="leise">Noch keine Strecke. Trag für jedes Unternehmen einmal ein, wie weit es hin und zurück ist.</p>'}
      ${s.f.length ? `${titel('Fahrten', 'Jeder Tag mit Stunden im Stundenzettel. Bist du an einem Tag anders gefahren, zum Beispiel mit Umweg, ändere die Zahl. Leer machen nimmt wieder die normale Strecke.')}${[...proMonat].map(([key, l]) => { const d = new Date(l[0].t), name = 'km' + key; if (auf[name] === undefined) auf[name] = key === diesmal; return `<details class="karten klappe" data-auf="${name}"${auf[name] ? ' open' : ''}><summary class="zeile"><span class="mitte"><b>${MONATE[d.getUTCMonth()]} ${d.getUTCFullYear()}</b><span class="leise">${l.length === 1 ? '1 Fahrt' : l.length + ' Fahrten'}, ${kmText(l.reduce((x, e) => x + (e.km || 0), 0))} km</span></span>${RECHTS}</summary>${l.map(fahrtzeile).join('')}</details>`; }).join('')}` : ''}
      ${monate.length && s.anteil !== null ? `${titel('Monate', 'Privat-km je Monat brauchen einen Tachostand am Monatsende. Fehlt er, schätzt die App ihn aus den Ständen davor und danach.')}<div class="karten">${monate.map(x => posten(`${MONATE[x.m]} ${x.j}${x.voll ? '' : ` bis ${kurz(x.bis)}`}`, `Arbeit ${kmText(x.arbeit)} km · Privat ${kmText(x.privat)} km${x.genau ? '' : ' · geschätzt'}`, `${ampelpunkt(ampel(x.anteil))}${prozent(x.anteil)}`)).join('')}</div>` : ''}
      <h2>Tachostände</h2><div class="karten">${[...s.l].reverse().map((e, i, l) => `<div class="zeile"><span class="mitte"><b>${tachoText(e.km)} km</b><span class="leise">${datum(e.t)}${i === l.length - 1 ? ' · Übernahme' : ''}</span></span><button class="link rot" data-akt="tachoweg" data-t="${e.t}">Löschen</button></div>`).join('')}</div>
      <h2>Startdaten</h2><p class="leise">Aus einer Kilometer-Datei übernimmt die App Tachostände, Strecken und frühere Dienste. Es wird nur ergänzt, nichts doppelt angelegt.</p>${laden}`;
  }
  function vStrecke() {
    const a = ansicht;
    return `<div class="kopf"><button class="zurueck" data-akt="kilometer">${LINKS}Zurück</button>${a.id ? '<button class="link rot" data-akt="streckeweg">Entfernen</button>' : ''}</div>
      <h1>${a.id ? 'Strecke' : 'Neue Strecke'}</h1>
      <div class="karten feld"><label>Unternehmen oder Einrichtung<input type="text" data-strecke="name" value="${esc(a.name)}" autocomplete="off"></label>
      <label>Kilometer hin und zurück<input type="text" inputmode="decimal" data-strecke="kmw" value="${esc(a.kmw)}" placeholder="z. B. 41,2" autocomplete="off"></label>
      ${a.vorl ? '<p class="pause">Noch vorläufig. Stimmt die Zahl? <button class="link" data-akt="streckeok">Bestätigen</button></p>' : ''}</div>
      ${titel('Ausrechnen lassen', 'Dafür gehen beide Adressen einmal an OpenStreetMap, einen gemeinnützigen Kartendienst. Gespeichert werden sie nur hier auf dem Gerät. Wenn du magst, gib nur Straße und Ort ohne Hausnummer ein. Die App nimmt den schnellsten Weg. Fährst du anders, ändere die Zahl einfach.')}
      <div class="karten feld"><label>Deine Adresse (Start)<input type="text" data-heim="1" value="${esc(daten.km.heim)}" placeholder="Straße, PLZ, Ort" autocomplete="off"></label>
      <label>Adresse des Einsatzorts<input type="text" data-strecke="adr" value="${esc(a.adr)}" placeholder="Straße, PLZ, Ort" autocomplete="off"></label>
      <button class="neben" data-akt="streckerechnen">Strecke ausrechnen lassen</button><p class="leise" id="routeinfo">${esc(a.info)}</p></div>
      <p class="fehler" id="streckefehler"></p><button class="haupt" data-akt="streckespeichern">Speichern</button>`;
  }
  // Kilometer-Datei (app: 'stundenzettel-kilometer'): nur ergänzen, nichts ersetzen, nichts doppelt
  async function kmEinlesen(j) {
    const tag = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) ? Date.parse(s) : null, txt = s => typeof s === 'string' ? s.trim().slice(0, 200) : '';
    const liste = x => Array.isArray(x) ? x.slice(0, 2000) : [], km = x => Number.isFinite(x) && x >= 0 && x < 1e7 ? Math.round(x * 100) / 100 : null;
    const tacho = liste(j.tacho).map(e => ({ t: tag(e && e.tag), km: km(e && e.km) })).filter(e => e.t !== null && e.km !== null);
    const strecken = liste(j.strecken).map(s => ({ name: txt(s && s.name), km: km(s && s.km), vorl: !!s && s.vorlaeufig === true })).filter(s => s.name && s.km !== null);
    const fahrten = liste(j.fahrten).map(f => ({ t: tag(f && f.tag), name: txt(f && f.name) })).filter(f => f.t !== null && f.name);
    const abw = liste(j.abweichend).map(e => ({ t: tag(e && e.tag), km: km(e && e.km) })).filter(e => e.t !== null && e.km !== null);
    const zeit = t => typeof t === 'string' && /^\d\d:\d\d$/.test(t) ? t : '';
    const plan = liste(j.geplant).map(g => ({ t: tag(g && g.tag), name: txt(g && g.name), von: zeit(g && g.von), bis: zeit(g && g.bis) })).filter(g => g.t !== null && g.name && g.von && g.bis);
    if (!tacho.length && !strecken.length && !fahrten.length) { melde('In dieser Datei sind keine Kilometer.'); return; }
    const zahl = (n, eins, viele) => n === 1 ? '1 ' + eins : n + ' ' + viele;
    if (!await frage('Kilometer-Datei laden?', `Darin: ${[zahl(tacho.length, 'Tachostand', 'Tachostände'), zahl(strecken.length, 'Strecke', 'Strecken'), zahl(fahrten.length, 'früherer Dienst', 'frühere Dienste'), plan.length && zahl(plan.length, 'geplanter Dienst', 'geplante Dienste')].filter(Boolean).join(', ')}. Es wird nur ergänzt. Was schon in der App steht, bleibt und wird nicht doppelt angelegt.`, 'Laden', 'Abbrechen')) return;
    const k = daten.km, n = { tacho: 0, strecken: 0, fahrten: 0, plan: 0 };
    for (const e of tacho) if (!k.tacho.some(x => x.t === e.t)) { k.tacho.push(e); n.tacho++; }
    for (const s of strecken) if (!k.strecken.some(x => nk(x.name) === nk(s.name))) { k.strecken.push({ id: neueId(), name: s.name, km: s.km, vorl: s.vorl, adr: '', namen: [] }); n.strecken++; }
    for (const f of fahrten) if (!k.fahrten.some(x => x.t === f.t && nk(x.name) === nk(f.name))) { k.fahrten.push(f); n.fahrten++; }
    for (const e of abw) if (!Object.keys(k.abw).some(x => x.split('|')[0] === String(e.t))) k.abw[e.t] = e.km;
    // Geplante Dienste unter dem Namen aus den Zetteln, wenn ein Unternehmen dieselbe Strecke hat; Pause aus einem gleichen Dienst
    const firmen = unternehmen();
    for (const g of plan) {
      const s = streckeZu(g.name), f = s && firmen.find(x => streckeZu(x.name, [...x.orte][0] || '') === s), name = f ? f.name : g.name;
      if (zettelMin(g.t) || daten.geplant.some(x => x.t === g.t && (nk(x.kunde) === nk(name) || s && streckeZu(x.kunde, x.ort) === s))) continue;
      const d = dienstzeiten({ kunde: name }).find(e => e.von === g.von && e.bis === g.bis);
      daten.geplant.push({ id: neueId(), t: g.t, kunde: name, ort: f ? [...f.orte][0] || '' : '', von: g.von, bis: g.bis, p: d ? d.p.map(p => [...p]) : [] }); n.plan++;
    }
    if (!speichern()) return;
    ansicht = { art: 'kilometer', zurueck: ansicht.art === 'kilometer' ? ansicht.zurueck : { art: 'einrichten' }, tt: heute(), tk: '' }; zeige();
    melde(!n.tacho && !n.strecken && !n.fahrten && !n.plan ? 'Nichts Neues: Alles aus der Datei steht schon in der App.' : `Geladen: ${[zahl(n.tacho, 'Tachostand', 'Tachostände'), zahl(n.strecken, 'Strecke', 'Strecken'), zahl(n.fahrten, 'Dienst', 'Dienste'), n.plan && zahl(n.plan, 'geplanter', 'geplante')].filter(Boolean).join(', ')}.`);
  }
  // Kilometer aus einer Sicherung streng prüfen
  function kmPruefe(k) {
    k = k && typeof k === 'object' ? k : {}; const tag = t => Number.isInteger(t) && t % TAG === 0, n = x => Number.isFinite(x) && x >= 0 && x < 1e7, txt = s => typeof s === 'string' ? s.slice(0, 200) : '', l = x => Array.isArray(x) ? x : [];
    return {
      tacho: l(k.tacho).filter(e => e && tag(e.t) && n(e.km)).slice(0, 2000).map(e => ({ t: e.t, km: e.km })).filter((e, i, a) => a.findIndex(x => x.t === e.t) === i),
      strecken: l(k.strecken).filter(s => s && txt(s.name).trim() && n(s.km)).slice(0, 300).map((s, i) => ({ id: txt(s.id).slice(0, 30) || neueId() + i, name: txt(s.name).trim(), km: s.km, vorl: s.vorl === true, adr: txt(s.adr), namen: l(s.namen).filter(x => typeof x === 'string' && x.trim()).slice(0, 30).map(txt) })),
      abw: Object.fromEntries(Object.entries(k.abw && typeof k.abw === 'object' ? k.abw : {}).filter(([x, v]) => /^\d+(\|.{0,200})?$/.test(x) && tag(+x.split('|')[0]) && n(v))),
      fahrten: l(k.fahrten).filter(f => f && tag(f.t) && txt(f.name).trim()).slice(0, 5000).map(f => ({ t: f.t, name: txt(f.name).trim() })),
      heim: txt(k.heim)
    };
  }
  function vMitteilungen() {
    const geht = pushGeht() && (!istIOS || alsApp), aus = geht && Notification.permission === 'denied';
    return `${zurueck()}${titel('Mitteilungen', 'Der Anstoß kommt jeden Montag von einem kleinen Auftrag bei GitHub. Er weiß nichts über deine Zettel: Was offen ist, schaut die App selbst auf dem iPhone nach. Apple verlangt, dass bei jedem Anstoß etwas angezeigt wird, deshalb kommt auch eine Mitteilung, wenn alles erledigt ist.', 'h1')}
      <p class="leise">Jeden Montag gegen 9 Uhr sagt dir dein iPhone, ob noch Stundenzettel aus früheren Wochen offen sind. Am App-Symbol steht dazu eine rote Zahl mit den offenen Zetteln.</p>
      ${!geht ? '<p class="hinweis">Mitteilungen gehen nur in der App vom Home-Bildschirm, auf dem iPhone ab iOS 16.4.</p>'
        : aus ? '<p class="hinweis">Mitteilungen sind für diese App ausgeschaltet. Einschalten kannst du sie in den iPhone-Einstellungen unter Mitteilungen → Stundenzettel.</p>'
        : !ansicht.abo ? '<button class="haupt" data-akt="pushan">Mitteilungen einschalten</button>'
        : `<section class="papier stand"><span>Mitteilungen</span><b>Eingeschaltet</b></section>
      <p class="leise">Damit die Montags-Mitteilung kommt, muss dieser Code einmal beim Montags-Auftrag hinterlegt werden. Schalt die Mitteilungen aus und wieder ein, entsteht ein neuer Code.</p>
      <textarea class="pushcode" readonly aria-label="Code für den Montags-Auftrag">${esc(ansicht.abo)}</textarea>
      <button class="haupt" data-akt="pushcode">Code kopieren</button><button class="neben" data-akt="pushprobe">Probe-Mitteilung</button>
      <div class="reihe"><span></span><button class="link rot" data-akt="pushaus">Mitteilungen ausschalten</button></div>`}`;
  }
  function vEinrichten() {
    const v = localStorage.getItem('sz.vorlage'), w = wochenstd(), satz = zahl(daten.lohn.stunde);
    const punktzeile = (akt, zeichen, name, unten, rechts = RECHTS) => `<button class="zeile" data-akt="${akt}"><span class="bildchen">${bild(ZEICHEN[zeichen])}</span><span class="mitte"><b>${name}</b><span class="leise">${unten}</span></span>${rechts}</button>`;
    return `<h1 class="seite">Einrichten</h1>
      <section class="papier ausweis"><label>Dein Name<input type="text" data-feld="name" value="${esc(daten.name)}" autocomplete="name" placeholder="Vorname Nachname"></label>
      <div class="sigraum">${daten.sig ? '<canvas data-sig="ich" aria-hidden="true"></canvas>' : ''}</div><div class="reihe"><span>Deine Unterschrift</span><button class="${daten.sig ? 'link' : 'plusknopf'}" data-akt="ich">${daten.sig ? 'Neu unterschreiben' : 'Unterschreiben'}</button></div></section>
      <p class="leise">So steht beides auf deinen Stundenzetteln.</p>
      ${v ? '' : '<div class="hinweis"><b>Die Vorlage fehlt noch.</b> Wähle einmal das leere PDF „Zeitnachweise“ von LeViva aus.<span class="wahlzeile"><button class="link' + (daten.sig ? ' stark' : '') + '" data-akt="vorlage">PDF auswählen</button></span></div>'}
      <div class="karten">${v ? punktzeile('vorlage', 'blatt', 'LeViva-Vorlage', 'Ist geladen. Antippen, um sie zu wechseln.', punkt(true)) : ''}
      ${punktzeile('lohn', 'geld', 'Lohn und Arbeitszeit', [w && glatt(w * 60) + ' Std. pro Woche', satz && euro(satz)].filter(Boolean).join(', ') || 'Für Plusstunden und Lohnschätzung')}
      ${punktzeile('mitteilungen', 'haken', 'Mitteilungen', 'Jeden Montag: Sind noch Zettel offen?')}
      ${punktzeile('kilometer', 'auto', 'Dienstwagen-Kilometer', (s => s && s.anteil !== null ? `${prozent(s.anteil)} Arbeit, Stand ${datum(s.z.t)}` : s ? 'Übernahme ist eingetragen' : 'Arbeit und Privat im Blick (50/50)')(kmStand()))}
      ${punktzeile('sicherung', 'schild', 'Sicherung', daten.gesichert ? 'Zuletzt am ' + datum(daten.gesichert) : 'Du hast noch keine Sicherung.')}</div>
      <div class="karten">${punktzeile('anleitung', 'buch', 'Anleitung', 'So funktioniert die App')}${punktzeile('updateSuchen', 'neu', 'Nach Update suchen', 'App-Version ' + APP_VERSION, '')}</div>
      <p class="leise">Alles bleibt auf diesem Gerät. Wenn du die App löschst, sind auch die Stundenzettel weg. Teile oder sichere fertige PDFs deshalb gleich.</p>`;
  }
  const zurueck = () => `<div class="kopf"><button class="zurueck" data-akt="firmazu">${LINKS}Zurück</button></div>`;
  function vLohn() {
    const wahl = (f, k, n) => `<button data-akt="lohnwahl" data-f="${f}" data-k="${k}" aria-pressed="${(daten.lohn[f] || '') === k}">${n}</button>`;
    const feld = ([k, n, e]) => `<label>${n}<span class="mitwert"><input type="text" inputmode="decimal" data-lohn="${k}" value="${esc(daten.lohn[k])}" autocomplete="off"><i>${e}</i></span></label>`;
    return `${zurueck()}${titel('Lohn und Arbeitszeit', 'Freiwillig, für Plus- und Minusstunden und die Lohnschätzung im Monat. Steht nie auf dem Stundenzettel und bleibt auf diesem Gerät.', 'h1')}
      <h2>Arbeitszeit</h2><div class="karten feld">${feld(['woche', 'Stunden pro Woche', 'Std.'])}
      <p class="leise">Was bekommst du jeden Monat bezahlt?</p><div class="reiter" role="group" aria-label="Bezahlung"><button data-akt="lohnart" data-k="" aria-pressed="${daten.lohn.art !== 'stunden'}">Feste Stunden</button><button data-akt="lohnart" data-k="stunden" aria-pressed="${daten.lohn.art === 'stunden'}">Echte Stunden</button></div>
      <p class="leise" id="monatstext">${monatstext()}</p></div>
      <p class="fehler" id="lohnfehler">${lohnfehler()}</p>
      ${titel('Lohn', 'Grundlohn: der Lohn ohne Zulage, er steht auf der Abrechnung. Zuschläge gibt es oft nur darauf.')}<div class="karten feld"><div class="paar">${[['stunde', 'Stundenlohn', '€'], ['basis', 'Grundlohn', '€']].map(feld).join('')}</div></div>
      ${titel('Zuschläge', 'Den Nachtzuschlag nur ausfüllen, wenn du einen bekommst.')}<div class="karten feld"><div class="paar">${[['so', 'Sonntag', '%'], ['ft', 'Feiertag', '%']].map(feld).join('')}</div>${feld(['na', 'Nacht', '%'])}
      <div class="paar"><label>Nacht von<input type="time" data-lohn="nv" value="${esc(daten.lohn.nv || '23:00')}"></label><label>Nacht bis<input type="time" data-lohn="nb" value="${esc(daten.lohn.nb || '06:00')}"></label></div></div>
      ${titel('Steuer und Abzüge', 'Für das geschätzte Netto im Monat. Alles steht auf deiner Abrechnung. Kinderfreibeträge zum Beispiel 0,5 oder 1. Bei „Kinder“ alle eigenen Kinder, das senkt die Pflegeversicherung.')}<div class="karten feld"><p class="leise">Steuerklasse</p><div class="reiter" role="group" aria-label="Steuerklasse">${[['', 'Keine'], ...'123456'.split('').map(k => [k, k])].map(([k, n]) => wahl('stkl', k, n)).join('')}</div>
      <div class="paar">${[['kf', 'Kinderfreibeträge', ''], ['kinder', 'Kinder', '']].map(feld).join('')}</div><p class="leise">Kirchensteuer</p><div class="reiter" role="group" aria-label="Kirchensteuer">${wahl('kirche', '', 'Nein')}${wahl('kirche', 'ja', 'Ja')}</div>
      ${feld(['kvz', 'Zusatzbeitrag deiner Krankenkasse', '%'])}<p class="leise">Steht auf der Internetseite deiner Kasse. Leer bleibt der Durchschnitt von 2,9 %.</p></div>
      ${titel('Firmenwagen', 'Darfst du ihn privat fahren, zählt jeden Monat ein Teil des Listenpreises als Lohn: 1 %, beim Hybrid 0,5 %, beim Elektroauto 0,25 % (über 100.000 € 0,5 %). Ausgezahlt wird das nicht, es erhöht nur Steuern und Beiträge. Kilometer: einfache Strecke zur ersten Tätigkeitsstätte, je km kommen 0,03 % dazu. In der Zeitarbeit hast du oft keine, dann bleibt es leer. Frag im Zweifel im Büro nach.')}<div class="karten feld"><label>Bruttolistenpreis<span class="mitwert"><input type="text" inputmode="decimal" data-lohn="wagen" value="${esc(daten.lohn.wagen)}" placeholder="leer: kein Firmenwagen" autocomplete="off"><i>€</i></span></label>
      <p class="leise">Antrieb</p><div class="reiter" role="group" aria-label="Antrieb">${[['', 'Benzin, Diesel'], ['h', 'Hybrid'], ['e', 'Elektro']].map(([k, n]) => wahl('antrieb', k, n)).join('')}</div>
      <div class="paar">${[['km', 'Kilometer', 'km'], ['zuz', 'Eigene Zuzahlung', '€']].map(feld).join('')}</div></div>`;
  }
  function vSicherung() {
    return `${zurueck()}${titel('Sicherung', 'Speichert Zettel, freie Tage, geprüfte Monate, Unternehmen mit Infos, Vorlage, Name, Lohnangaben und deine Unterschrift in einer Datei. Kundenunterschriften sind nicht dabei.', 'h1')}<section class="papier stand"><span>Letzte Sicherung</span><b>${daten.gesichert ? datum(daten.gesichert) : 'noch keine'}</b></section>
      <p class="leise">Am sichersten liegt sie in iCloud Drive, nicht nur auf dem iPhone.</p>
      <button class="haupt" data-akt="sichern">Sicherung speichern</button><button class="neben" data-akt="einlesen">Sicherung einlesen</button>
      <p class="leise">Beim Einlesen wird alles ersetzt, was jetzt in der App steht.</p>`;
  }

  /* ---------- Unterschrift zeichnen ---------- */
  let striche = [];
  function male(c, s, einpassen) {
    const r = { width: c.offsetWidth, height: c.offsetHeight }, d = devicePixelRatio || 1; // Maße ohne Drehung
    c.width = r.width * d; c.height = r.height * d;
    const g = c.getContext('2d'); g.scale(d, d); g.lineWidth = einpassen ? 2 : 2.8; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#0d216b';
    let f = 1, dx = 0, dy = 0;
    if (einpassen) {
      const xs = s.flat().map(p => p[0]), ys = s.flat().map(p => p[1]);
      const x0 = Math.min(...xs), y0 = Math.min(...ys), b = Math.max(...xs) - x0 || 1, h = Math.max(...ys) - y0 || 1;
      f = Math.min((r.width - 12) / b, (r.height - 10) / h, 1); dx = (r.width - b * f) / 2 - x0 * f; dy = (r.height - h * f) / 2 - y0 * f;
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
  // Gespeicherte Unterschriften in ihre Felder zeichnen: eigene (ich), auf dem Zettel eigene (m) und Kunde (k)
  function maleAlle() {
    $$('canvas[data-sig]').forEach(c => { const z = zettel(), s = { ich: daten.sig, m: z && z.sigM && z.sigM.s, k: z && z.sigK && z.sigK.s }[c.dataset.sig]; if (s) male(c, s, true); });
  }
  // Beim Drehen des iPhones die Zeichnung behalten
  addEventListener('resize', () => { const c = $('.pad canvas'); if (c) male(c, striche); maleAlle(); });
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
    zurueck() { woche -= 7 * TAG; blaettere(-1); }, vor() { woche += 7 * TAG; blaettere(1); }, jetzt() { const r = Math.sign(montag(heute()) - woche); woche = montag(heute()); r ? blaettere(r) : zeige(); },
    woche() { ansicht = { art: 'woche' }; zeige(); }, einrichten() { ansicht = { art: 'einrichten' }; zeige(); },
    monat() { const d = new Date(woche + 3 * TAG); ansicht = { art: 'monat', jahr: d.getUTCFullYear(), monat: d.getUTCMonth() }; zeige(); },
    monatvor(_, um = 1) { const d = new Date(Date.UTC(ansicht.jahr, ansicht.monat + um, 1)); ansicht = { art: 'monat', jahr: d.getUTCFullYear(), monat: d.getUTCMonth() }; blaettere(Math.sign(um)); },
    monatzurueck() { tu.monatvor(null, -1); },
    reiter(b) { reiter = b.dataset.k; zeige(false); zaehle(); }, lohn() { ansicht = { art: 'lohn', zurueck: ansicht }; zeige(); }, sicherung() { ansicht = { art: 'sicherung', zurueck: ansicht }; zeige(); },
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
    async loeschen() {
      const z = zettel(), leer = !z.kunde && !z.tage.some(Boolean);
      if (!leer && !await frage('Stundenzettel löschen?', `${z.kunde.trim() ? `Der Zettel für ${z.kunde.trim()}` : 'Er'} ist danach weg. Das lässt sich nicht rückgängig machen.`, 'Löschen', 'Abbrechen', 'gefahr')) return;
      daten.zettel = daten.zettel.filter(a => a !== z); speichern();
      if (!bewegung() || !app.animate) { tu.woche(); return; }
      app.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateX(-40px) scale(.94)', opacity: 0 }], { duration: 220, easing: 'ease-in' }).onfinish = () => tu.woche();
    },
    nimm(b) { const k = ansicht.bekannt[b.dataset.i], z = zettel(); z.kunde = k.name; z.ort = k.ort; speichern(); zeige(false); },
    tag(b) {
      if (klappt) return;
      const i = +b.dataset.i, z = zettel();
      if (z.tage[i] && offen === i) { zuklappen(b.closest('.tag').querySelector('.taginhalt'), () => { offen = -1; zeige(false); }); return; }
      if (!z.tage[i]) { z.tage[i] = vorschlag(z, i); speichern(); } offen = i;
      zeige(false); aufklappen($('#app .tag.auf .taginhalt'));
    },
    planen() { ansicht = { art: 'planen', zurueck: ansicht, tag: woche > heute() ? woche : heute() + TAG, kunde: '', ort: '', von: '', bis: '', p: [['', '']] }; zeige(); },
    plannimm(b) { const k = (ansicht.bekannt || [])[b.dataset.i]; if (!k) return; ansicht.kunde = k.name; ansicht.ort = k.ort; zeige(false); },
    plandienst(b) { const e = dienstzeiten({ kunde: ansicht.kunde })[b.dataset.k]; if (!e) return; ansicht.von = e.von; ansicht.bis = e.bis; ansicht.p = e.p.length ? e.p.map(p => [...p]) : [['', '']]; zeige(false); },
    planspeichern() {
      const a = ansicht, r = rechne(planTag(a));
      const f = !a.kunde.trim() ? ['Bitte trag ein, bei welchem Unternehmen.', '[data-plan=kunde]'] : !a.von || !a.bis ? ['Bitte Beginn und Ende eintragen.', a.von ? '[data-plan=bis]' : '[data-plan=von]'] : r.fehler ? [r.fehler, '[data-plan=p0]'] : null;
      if (f) { $('#planfehler').textContent = f[0]; wackle($(f[1])); return; }
      daten.geplant.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: a.tag, kunde: a.kunde.trim(), ort: a.ort.trim(), von: a.von, bis: a.bis, p: a.p.filter(p => p[0] || p[1]).map(p => [...p]) });
      merkeKunde({ kunde: a.kunde, ort: a.ort }); woche = montag(a.tag); speichern(); ansicht = { art: 'woche' }; zeige(); melde(`Dienst am ${tagkurz(a.tag)} geplant.`);
    },
    planok(b) {
      const g = daten.geplant.find(x => x.id === b.dataset.id); if (!g) return;
      const mo = montag(g.t), i = (g.t - mo) / TAG, name = g.kunde.trim().toLowerCase();
      let z = daten.zettel.find(x => x.mo === mo && x.kunde.trim().toLowerCase() === name && !erledigt(x) && !x.sigK && !x.sigM && !x.tage[i]);
      if (!z) daten.zettel.push(z = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), mo, kunde: g.kunde, ort: g.ort, tage: Array(7).fill(null), sigM: null, sigK: null, geteilt: false });
      z.tage[i] = { von: g.von, bis: g.bis, p: g.p.length ? g.p.map(p => [...p]) : [], sonst: '' };
      daten.geplant = daten.geplant.filter(x => x !== g); speichern(); zeige(); haken(); melde(`Eingetragen im Stundenzettel für ${g.kunde}.`);
    },
    async planweg(b) {
      const g = daten.geplant.find(x => x.id === b.dataset.id); if (!g) return;
      if (!await frage('Geplanten Dienst entfernen?', `${g.kunde}, ${tagkurz(g.t)}, ${g.von} – ${g.bis}. Er wird nicht in den Stundenzettel eingetragen.`, 'Entfernen', 'Abbrechen', 'gefahr')) return;
      daten.geplant = daten.geplant.filter(x => x !== g); speichern(); zeige(false); melde('Geplanter Dienst entfernt.');
    },
    kilometer() { if (ansicht.art === 'strecke') { ansicht = ansicht.km; return zeige(); } ansicht = { art: 'kilometer', zurueck: ansicht.art === 'kilometer' ? ansicht.zurueck : ansicht, tt: heute(), tk: '' }; zeige(); },
    tachospeichern() {
      const a = ansicht, km = kmZahl(a.tk), t = a.tt, l = tachoListe(), vor = l.filter(e => e.t < t).pop(), nach = l.find(e => e.t > t);
      const f = km === null ? 'Bitte den Tachostand als Zahl eintragen, zum Beispiel 2250.' : t > heute() ? 'Dieser Tag liegt in der Zukunft.' : vor && km < vor.km ? `Das ist weniger als am ${datum(vor.t)} (${tachoText(vor.km)} km).` : nach && km > nach.km ? `Das ist mehr als am ${datum(nach.t)} (${tachoText(nach.km)} km).` : '';
      if (f) { $('#tachofehler').textContent = f; wackle($('[data-tacho=km]')); return; }
      daten.km.tacho = [...daten.km.tacho.filter(e => e.t !== t), { t, km }]; if (!speichern()) return;
      a.tk = ''; a.tt = heute(); zeige(false); haken(); melde(l.length ? `Tachostand ${tachoText(km)} km gespeichert.` : 'Übernahme gespeichert. Ab diesem Tag zählt die App.');
    },
    async tachoweg(b) {
      const t = +b.dataset.t, e = daten.km.tacho.find(x => x.t === t); if (!e) return;
      if (!await frage('Tachostand löschen?', `${datum(t)}: ${tachoText(e.km)} km.${tachoListe()[0].t === t ? ' Das ist die Übernahme. Danach gilt der nächste Stand als Start.' : ''}`, 'Löschen', 'Abbrechen', 'gefahr')) return;
      daten.km.tacho = daten.km.tacho.filter(x => x !== e); speichern(); zeige(false); melde('Tachostand gelöscht.');
    },
    strecke(b) {
      const s = daten.km.strecken.find(x => x.id === b.dataset.id), name = s ? s.name : b.dataset.name || '';
      ansicht = { art: 'strecke', km: ansicht.art === 'kilometer' ? ansicht : ansicht.km, id: s ? s.id : '', name, kmw: s && Number.isFinite(s.km) ? kmText(s.km) : '', adr: s && s.adr || (infoZu(name) || {}).adresse || '', vorl: !!(s && s.vorl), info: '' }; zeige();
    },
    streckespeichern() {
      const a = ansicht, km = kmZahl(a.kmw), name = a.name.trim(), doppelt = daten.km.strecken.some(x => x.id !== a.id && nk(x.name) === nk(name));
      const f = !name ? ['Bitte den Namen eintragen.', 'name'] : doppelt ? ['Diese Strecke gibt es schon.', 'name'] : km === null ? ['Bitte die Kilometer hin und zurück als Zahl eintragen, zum Beispiel 41,2.', 'kmw'] : null;
      if (f) { $('#streckefehler').textContent = f[0]; wackle($(`[data-strecke=${f[1]}]`)); return; }
      let s = daten.km.strecken.find(x => x.id === a.id); if (!s) daten.km.strecken.push(s = { id: neueId(), namen: [] });
      Object.assign(s, { name, km, adr: a.adr.trim(), vorl: a.vorl }); if (!speichern()) return; ansicht = a.km; zeige(); melde('Strecke gespeichert.');
    },
    streckeok() { ansicht.vorl = false; const s = daten.km.strecken.find(x => x.id === ansicht.id); if (s) { s.vorl = false; speichern(); } zeige(false); melde('Strecke bestätigt.'); },
    async streckeweg() {
      const s = daten.km.strecken.find(x => x.id === ansicht.id); if (!s) return;
      if (!await frage('Strecke entfernen?', `${s.name}, ${kmText(s.km)} km. Dienste bei diesem Unternehmen zählen dann 0 km, bis du eine neue Strecke einträgst.`, 'Entfernen', 'Abbrechen', 'gefahr')) return;
      daten.km.strecken = daten.km.strecken.filter(x => x !== s); speichern(); ansicht = ansicht.km; zeige(); melde('Strecke entfernt.');
    },
    async streckerechnen() {
      const a = ansicht, von = (daten.km.heim || '').trim(), nach = a.adr.trim(), info = t => { a.info = t; const e = $('#routeinfo'); if (e) e.textContent = t; };
      if (!von || !nach) { $('#streckefehler').textContent = !von ? 'Bitte zuerst deine Adresse eintragen.' : 'Bitte die Adresse des Einsatzorts eintragen.'; wackle($(!von ? '[data-heim]' : '[data-strecke=adr]')); return; }
      if (a.rechnet) return; a.rechnet = true; info('Wird ausgerechnet …');
      try {
        const r = await route(von, nach); if (ansicht !== a) return;
        a.kmw = kmText(Math.round((r.hin + r.zurueck) * 10) / 10); a.vorl = false;
        info(`Hin ${kmText(r.hin)} km, zurück ${kmText(r.zurueck)} km, zusammen ${a.kmw} km. Zum Übernehmen auf „Speichern“ tippen.`); zeige(false);
      } catch (e) { info(e && e.message === 'adresse' ? `Nicht gefunden: „${e.wo}“. Versuch es mit Straße, PLZ und Ort.` : 'Das hat nicht geklappt. Prüf das Internet und versuch es noch einmal.'); }
      finally { a.rechnet = false; }
    },
    async mitteilungen() {
      const abo = pushGeht() ? await Promise.race([pushAbo(), new Promise(r => setTimeout(r, 3000))]).catch(() => null) : null;
      ansicht = { art: 'mitteilungen', abo: abo ? JSON.stringify(abo) : '', zurueck: ansicht.art === 'mitteilungen' ? ansicht.zurueck : ansicht }; zeige();
    },
    async pushan() {
      const erlaubt = await Notification.requestPermission();
      if (erlaubt !== 'granted') { melde('Ohne Erlaubnis gehen keine Mitteilungen.'); return tu.mitteilungen(); }
      try {
        const r = await navigator.serviceWorker.ready, k = Uint8Array.from(atob(PUSH_SCHLUESSEL.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
        warten('Mitteilungen werden eingeschaltet …');
        await Promise.race([r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k }), new Promise((_, nein) => setTimeout(() => nein(new Error('Zeit')), 20000))]);
        warten(); offenMerken(); melde('Mitteilungen sind eingeschaltet.');
      } catch (e) { warten(); melde('Das hat nicht geklappt. Prüf das Internet und versuch es noch einmal.'); }
      tu.mitteilungen();
    },
    pushcode() { const t = $('.pushcode'); (navigator.clipboard ? navigator.clipboard.writeText(ansicht.abo) : Promise.reject()).then(() => melde('Code kopiert.'), () => { t.select(); melde('Code markiert, jetzt „Kopieren“ wählen.'); }); },
    async pushprobe() { const r = await navigator.serviceWorker.ready; offenMerken(); setTimeout(() => (r.active || navigator.serviceWorker.controller).postMessage({ art: 'probe' }), 300); melde('Probe-Mitteilung kommt gleich.'); },
    async pushaus() {
      if (!await frage('Mitteilungen ausschalten?', 'Montags kommt dann keine Mitteilung mehr. Zum Einschalten brauchst du danach einen neuen Code.', 'Ausschalten', 'Abbrechen', 'gefahr')) return;
      const abo = await pushAbo().catch(() => null); if (abo) await abo.unsubscribe().catch(() => {});
      if (navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {}); melde('Mitteilungen sind aus.'); tu.mitteilungen();
    },
    dienst(b) {
      const z = zettel(), t = z.tage[b.dataset.i], d = dienstzeiten(z)[b.dataset.k]; if (!t || !d) return;
      t.von = d.von; t.bis = d.bis; t.p = d.p.map(p => [...p]); speichern(); zeige(false);
      if (setzeZahl($('#gesamt'), std(summe(z)) + ' Std.')) huepf($('#gesamt'));
    },
    tagweg(b) { zuklappen(b.closest('.taginhalt'), () => { zettel().tage[b.dataset.i] = null; offen = -1; speichern(); zeige(false); }); },
    pause(b) { if (klappt) return; zettel().tage[b.dataset.i].p.push(['', '']); speichern(); zeige(false); const l = $$('#app .tag.auf .paar.mitweg'); aufklappen(l[l.length - 1]); },
    pauseweg(b) { zuklappen(b.closest('.paar'), () => { zettel().tage[b.dataset.i].p.splice(b.dataset.j, 1); speichern(); zeige(false); }); },
    ichrein() {
      const z = zettel();
      if (!daten.sig) { ansicht = { art: 'ich', zurueck: ansicht }; zeige(); return; }
      const p = problem(z); if (p) { melde(p); return; }
      z.sigM = { datum: datum(heute()), s: daten.sig }; speichern(); zeige(false); if (z.sigK) haken();
    },
    ichraus() { zettel().sigM = null; speichern(); zeige(false); },
    async kunde() {
      const z = zettel(), p = problem(z); if (p) { zeigeProblem(z, p); return; }
      const knapp = z.tage.flatMap((x, i) => !x ? [] : [pausenhinweis(x) && 'Zu wenig Pause eingetragen.', ...zeithinweise(z.mo + i * TAG, z)].filter(Boolean).map(h => `${TAGE[i]}: ${h}`));
      if (knapp.length && !await frage('Bitte noch einmal ansehen', knapp.join('\n\n'), 'Trotzdem weiter', 'Zeiten prüfen', 'sanft')) return;
      ansicht = { art: 'kunde', id: z.id }; zeige();
    },
    ich() { ansicht = { art: 'ich', zurueck: ansicht }; zeige(); },
    abbruch() { ansicht = ansicht.art === 'stift' ? { art: 'kunde', id: ansicht.id } : ansicht.art === 'kunde' ? { art: 'zettel', id: ansicht.id } : ansicht.zurueck; zeige(); },
    stift() { ansicht = { art: 'stift', id: ansicht.id }; zeige(); },
    wisch() { striche = []; male($('.pad canvas'), striche); },
    fertig() {
      if (!genug(striche)) { $('.sagt').textContent = 'Bitte erst im weißen Feld unterschreiben.'; wackle($('.pad')); return; }
      if (ansicht.art === 'ich') { daten.sig = striche; if (speichern()) tu.abbruch(); return; }
      const z = zettel(); z.sigK = { datum: datum(heute()), s: striche }; merkeKunde(z);
      if (!speichern()) { z.sigK = null; return; }
      ansicht = { art: 'zettel', id: z.id }; zeige(); if (z.sigM) haken(); melde('Unterschrift gespeichert.');
    },
    async aendern() {
      const z = zettel(); if (!await frage('Zettel ändern?', 'Beide Unterschriften werden entfernt. Der Kunde muss danach neu unterschreiben.', 'Ändern', 'Abbrechen', 'gefahr')) return;
      z.sigK = z.sigM = null; z.geteilt = false; delete z.fertigAm; speichern(); zeige();
    },
    abgegeben() { const z = zettel(); if (z.sigK) return; z.abgegeben = true; speichern(); zeige(); haken(); melde('Als abgegeben markiert.'); },
    nichtabgegeben() { const z = zettel(); delete z.abgegeben; speichern(); zeige(); },
    teile() { const z = zettel(), p = problem(z); if (p) { zeigeProblem(z, p); return; } teilen([z]); },
    alle() { teilen(daten.zettel.filter(z => z.mo === woche && bereit(z))); },
    zurwoche(b) { woche = montag(+b.dataset.t); if ('frei' in b.dataset) auf.frei = true; tu.woche(); },
    zumonat(b) { ansicht = { art: 'monat', jahr: ansicht.jahr, monat: +b.dataset.m }; zeige(); },
    nachholen() {
      const a = ansicht.a; let n = 0;
      for (const [nr, p] of ansicht.fehlen || []) { const t = Date.UTC(a.jahr, a.monat, nr); if (typeof p === 'number') { daten.nachtrag[t] = p; n++; } else if (!grundAm(t)) { daten.abgelehnt.push(t); n++; } }
      speichern(); zeige(false); melde(n === 1 ? '1 Tag übernommen.' : n + ' Tage übernommen.');
    },
    nachalle() { const a = ansicht.a; for (const k of Object.keys(daten.nachtrag)) { const d = new Date(+k); if (d.getUTCFullYear() === a.jahr && d.getUTCMonth() === a.monat) delete daten.nachtrag[k]; } speichern(); zeige(false); melde('Übernommene Tage entfernt.'); },
    nachweg() { for (const i of ALLE7) delete daten.nachtrag[woche + i * TAG]; speichern(); zeige(false); melde('Übernommene Stunden entfernt.'); },
    abhaken() { const a = ansicht.a; daten.geprueft[schluessel(a.jahr, a.monat)] = { am: heute(), konto: a.konto, anders: ansicht.anders }; speichern(); zeige(false); feiern(); melde(MONATE[a.monat] + ' ist abgehakt.'); },
    async monatweg() {
      const { jahr, monat } = ansicht, m = monatsinhalt(jahr, monat), name = MONATE[monat] + ' ' + jahr;
      const teile = [m.tage && (m.tage === 1 ? '1 Arbeitstag' : m.tage + ' Arbeitstage'), m.gruende && (m.gruende === 1 ? '1 Tag mit Urlaub, Krank oder Ähnlichem' : m.gruende + ' Tage mit Urlaub, Krank oder Ähnlichem'), m.nach && 'übernommene Stunden', m.geplant && (m.geplant === 1 ? '1 geplanter Dienst' : m.geplant + ' geplante Dienste'), daten.geprueft[m.k] && 'die abgehakte Abrechnung', daten.ausgezahlt[m.k] && 'ausgezahlte Stunden'].filter(Boolean);
      if (!await frage(name + ' löschen?', `Gelöscht wird alles aus diesem Monat: ${teile.join(', ') || 'leere Stundenzettel'}. Bei einer Woche über den Monatswechsel bleiben die Tage im anderen Monat. Das lässt sich nicht rückgängig machen. Mach vorher am besten eine Sicherung.`, 'Ja, alles löschen', 'Abbrechen', 'gefahr')) return;
      for (const z of daten.zettel) z.tage = z.tage.map((v, i) => m.drin(z.mo + i * TAG) ? null : v);
      daten.zettel = daten.zettel.filter(z => z.tage.some(Boolean) || !m.drin(z.mo) && !m.drin(z.mo + 6 * TAG));
      for (const g of Object.keys(GRUND)) daten[g] = daten[g].filter(t => !m.drin(t));
      for (const t of Object.keys(daten.nachtrag)) if (m.drin(+t)) delete daten.nachtrag[t];
      daten.geplant = daten.geplant.filter(g => !m.drin(g.t));
      daten.km.fahrten = daten.km.fahrten.filter(f => !m.drin(f.t)); for (const x of Object.keys(daten.km.abw)) if (m.drin(+x.split('|')[0])) delete daten.km.abw[x];
      delete daten.geprueft[m.k]; delete daten.ausgezahlt[m.k];
      speichern(); zeige(); melde(name + ' ist gelöscht.');
    },
    hakenweg() { const a = ansicht.a; delete daten.geprueft[schluessel(a.jahr, a.monat)]; speichern(); zeige(false); },
    abrechnung() { $('#abrechnung').click(); },
    pwoeffnen() { const p = $('#pw').value; if (p) pruefeAbrechnung(ansicht.bytes, p); },
    monatauf() { const a = ansicht.a; if (a) { ansicht = { art: 'monat', jahr: a.jahr, monat: a.monat }; zeige(); } else tu.monat(); },
    lohnwahl(b) { daten.lohn[b.dataset.f] = b.dataset.k; speichern(); zeige(false); },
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
    firmaneu() { ansicht = { art: 'firmaneu', zurueck: { art: 'firmen' } }; zeige(); const f = $('#neuname'); if (f) f.focus(); },
    firmaspeichern() {
      const name = $('#neuname').value.trim(), ort = $('#neuort').value.trim();
      if (!name) { $('#neufehler').textContent = 'Bitte den Namen eintragen.'; wackle($('#neuname')); return; }
      if (unternehmen().some(f => f.name.toLowerCase() === name.toLowerCase())) { const f = unternehmen().find(f => f.name.toLowerCase() === name.toLowerCase()); ansicht = { art: 'firma', name: f.name, zurueck: { art: 'firmen' } }; zeige(); melde('Dieses Unternehmen gibt es schon.'); return; }
      daten.kunden = [{ name, ort }, ...daten.kunden].slice(0, 100);
      if (!speichern()) { daten.kunden = daten.kunden.slice(1); return; }
      ansicht = { art: 'firma', name, zurueck: { art: 'firmen' } }; zeige(); melde('Unternehmen gespeichert.');
    },
    async firmaweg() {
      if (!await frage(`„${ansicht.name}“ entfernen?`, 'Alle Infos zu diesem Unternehmen werden gelöscht.', 'Entfernen', 'Abbrechen', 'gefahr')) return;
      daten.infos = daten.infos.filter(k => k.name !== ansicht.name); daten.kunden = daten.kunden.filter(k => k.name !== ansicht.name); speichern(); tu.firmen();
    },
    jahr() { ansicht = { art: 'jahr', jahr: ansicht.jahr, monat: ansicht.monat }; zeige(); },
    jahrvor(_, um = 1) { ansicht.jahr += um; blaettere(Math.sign(um)); }, jahrzurueck() { tu.jahrvor(null, -1); },
    jahrzu() { ansicht = { art: 'monat', jahr: ansicht.jahr, monat: ansicht.monat }; zeige(); },
    async monatexcel() {
      const { jahr, monat } = ansicht, b = monatsblatt(jahr, monat); if (!b) { melde('In diesem Monat ist noch nichts eingetragen.'); return; }
      if (await ausgeben([alsTabelle(`Stunden_${schluessel(jahr, monat)}.xlsx`, [b])])) melde('Excel-Liste erstellt.');
    },
    async jahrexcel() { if (await ausgeben([alsTabelle(`Jahresliste_${ansicht.jahr}.xlsx`, jahresblaetter(ansicht.jahr))])) melde('Excel-Liste erstellt.'); },
    spaeter() { daten.spaeter = heute(); speichern(); zeige(false); melde('Ich erinnere dich in einer Woche wieder.'); }, updateSuchen, einlesen() { $('#sicherung').click(); }
  };

  app.addEventListener('click', e => { const b = e.target.closest('[data-akt]'); if (b) tu[b.dataset.akt](b); });

  /* ---------- Wischen: Woche, Monat und Jahr wechseln, vom linken Rand zurück ---------- */
  const BLAETTERN = { woche: ['zurueck', 'vor'], monat: ['monatzurueck', 'monatvor'], jahr: ['jahrzurueck', 'jahrvor'] }, ruhig = matchMedia('(prefers-reduced-motion: reduce)');
  let zug = null, gewischt = 0;
  const schiebe = (px, dauer) => { app.style.transition = dauer ? `transform ${dauer}ms ease-out, opacity ${dauer}ms ease-out` : 'none'; app.style.transform = px ? `translateX(${px}px)` : ''; app.style.opacity = px ? Math.max(.2, 1 - Math.abs(px) / 420) : ''; };
  // Ziel einer Wischbewegung: [Aktion, Richtung] oder nichts
  function wischziel(nachRechts) {
    const zurueckknopf = $('#app .kopf .zurueck');
    if (nachRechts && zug.rand && zurueckknopf) return () => zurueckknopf.click();
    const b = BLAETTERN[ansicht.art]; return b && (() => tu[b[nachRechts ? 0 : 1]]());
  }
  app.addEventListener('pointerdown', e => {
    zug = e.pointerType === 'mouse' || !e.isPrimary || e.target.closest('.quer,input,textarea') ? null : { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, rand: e.clientX < 36, quer: false };
  });
  app.addEventListener('pointermove', e => {
    if (!zug || e.pointerId !== zug.id) return;
    const dx = e.clientX - zug.x, dy = e.clientY - zug.y;
    if (!zug.quer) { if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { zug = null; return; } if (Math.abs(dx) < 12 || !wischziel(dx > 0)) return; zug.quer = true; app.setPointerCapture(e.pointerId); }
    schiebe(wischziel(dx > 0) ? dx * .7 : dx * .15);
  });
  app.addEventListener('pointerup', e => {
    const z = zug; if (!z || e.pointerId !== z.id) return;
    const dx = e.clientX - z.x, schnell = Math.abs(dx) / Math.max(1, e.timeStamp - z.t) > .45, los = z.quer && (Math.abs(dx) > 90 || (Math.abs(dx) > 36 && schnell)) && wischziel(dx > 0); zug = null;
    if (!z.quer) return;
    gewischt = Date.now(); if (!los) { schiebe(0, 200); return; }
    const weite = Math.sign(dx) * 130, art = ansicht.art;
    if (ruhig.matches) { schiebe(0); imWischen = true; try { los(); } finally { imWischen = false; } return; }
    schiebe(weite, 110);
    setTimeout(() => {
      imWischen = true; try { los(); } finally { imWischen = false; } if (ansicht.art !== art) { schiebe(0); return; } // zurück: übliche Einblendung
      app.classList.remove('neu'); schiebe(-weite); void app.offsetWidth; schiebe(0, 220); // geblättert: von der anderen Seite hereinschieben
    }, 110);
  });
  app.addEventListener('pointercancel', () => { if (zug && zug.quer) schiebe(0, 200); zug = null; });
  app.addEventListener('transitionend', e => { if (e.target === app && !zug) app.style.transition = ''; });
  app.addEventListener('click', e => { if (e.isTrusted && Date.now() - gewischt < 350) { e.stopPropagation(); e.preventDefault(); } }, true); // nach dem Wischen nicht auch noch antippen
  $('#tabs').addEventListener('click', e => {
    const b = e.target.closest('[data-akt]'); if (!b) return;
    // nochmal auf „Woche“ tippen springt zur aktuellen Woche
    tu[b.dataset.akt === 'woche' && ansicht.art === 'woche' ? 'jetzt' : b.dataset.akt](b);
  });

  app.addEventListener('toggle', e => { auf[e.target.dataset.auf] = e.target.open; }, true);
  app.addEventListener('click', e => {
    const s = e.target.closest('summary'); if (!s || !bewegung()) return;
    requestAnimationFrame(() => { if (s.parentElement.open) [...s.parentElement.children].filter(c => c !== s).forEach(c => c.animate([{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.3,1)' })); });
  });
  app.addEventListener('change', e => {
    if (e.target.dataset.plan === 'kunde') { zeige(false); return; }
    if (e.target.dataset.kmabw !== undefined) { // abweichende km eines Dienstes; leer = normale Strecke
      const f = e.target, key = f.dataset.kmabw, t = key.split('|')[0], v = f.value.trim(), km = kmZahl(v), fa = kmFahrten().find(x => x.k === key);
      if (v && km === null) { melde('Bitte nur Zahlen eintragen, zum Beispiel 41,2.'); return; }
      delete daten.km.abw[t]; if (km === null || fa && fa.s && fa.s.km === km) delete daten.km.abw[key]; else daten.km.abw[key] = km;
      speichern(); zeige(false); melde(km === null || fa && fa.s && fa.s.km === km ? 'Normale Strecke für diesen Dienst.' : `${kmText(km)} km für diesen Dienst gespeichert.`); return;
    }
    if (e.target.dataset.kmname !== undefined) { // weiterer Name für eine Strecke
      const s = daten.km.strecken.find(x => x.id === e.target.value), n = e.target.dataset.kmname; if (!s) return;
      s.namen = [...s.namen.filter(x => nk(x) !== nk(n)), n]; speichern(); zeige(false); melde(`${n} fährt jetzt mit der Strecke von ${s.name}.`); return;
    }
    const k = e.target.dataset.ausgezahlt; if (!k) return;
    const t = e.target.value.trim(), h = zahl(t);
    if (t && !h) { melde('Bitte nur Zahlen eintragen, zum Beispiel 20 oder 7,5.'); return; }
    if (h) daten.ausgezahlt[k] = h; else delete daten.ausgezahlt[k];
    speichern(); zeige(false); melde(h ? `${std(h * 60)} Std. vom Zeitkonto abgezogen.` : 'Keine ausgezahlten Stunden.');
  });
  app.addEventListener('input', e => {
    const f = e.target, d = f.dataset;
    if (d.lohn) { daten.lohn[d.lohn] = f.value; speichern(); $('#lohnfehler').textContent = lohnfehler(); $('#monatstext').textContent = monatstext(); return; }
    if (d.plan) {
      const a = ansicht; if (d.plan === 'tag') { const v = Date.parse(f.value); if (Number.isFinite(v)) a.tag = v; } else if (d.plan === 'p0' || d.plan === 'p1') a.p[0][+d.plan[1]] = f.value; else a[d.plan] = f.value;
      $('#planinfo').textContent = planinfo(); $('#planfehler').textContent = ''; return;
    }
    if (d.tacho) { if (d.tacho === 't') { const v = Date.parse(f.value); if (Number.isFinite(v)) ansicht.tt = v; } else ansicht.tk = f.value; $('#tachofehler').textContent = ''; return; }
    if (d.strecke) { ansicht[d.strecke] = f.value; $('#streckefehler').textContent = ''; return; }
    if (d.heim) { daten.km.heim = f.value; speichern(); return; }
    if (f.id === 'suche') { suche = f.value; $('#firmenliste').innerHTML = firmenliste(); return; }
    if (d.info) {
      let k = infoZu(ansicht.name); if (!k) daten.infos.push(k = { name: ansicht.name, person: '', tel: '', adresse: '', treff: '' });
      k[d.info] = f.value; if (!k.person && !k.tel && !k.adresse && !k.treff) daten.infos = daten.infos.filter(x => x !== k);
      speichern(); $('#firmenknoepfe').innerHTML = firmenknoepfe(firma()); return;
    }
    if (d.feld === 'name') { daten.name = f.value; speichern(); return; }
    const z = ansicht.art === 'zettel' && zettel(); if (!z || z.sigK) return;
    if (d.tag === undefined) z[d.feld] = f.value;
    else {
      const t = z.tage[d.tag];
      if (d.p !== undefined) t.p[d.p][d.k] = f.value; else t[d.feld] = f.value;
      const r = rechne(t);
      if (setzeZahl($('#std' + d.tag), r.fehler ? 'unvollständig' : r.ohne ? 'ohne Stunden' : std(r.min) + ' Std.')) rolle($('#std' + d.tag));
      $('#fehler' + d.tag).textContent = r.fehler; $('#hinweis' + d.tag).textContent = tageshinweis(z, +d.tag); $('#zuschlag' + d.tag).textContent = zuschlagText(zuschlagEuro(z.mo, +d.tag, t)); if (setzeZahl($('#gesamt'), std(summe(z)) + ' Std.')) huepf($('#gesamt'));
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
  // feste Größe: kein Zoomen mit zwei Fingern (Safari hält sich nicht immer an den viewport-Eintrag)
  for (const g of ['gesturestart', 'gesturechange']) document.addEventListener(g, e => e.preventDefault());
  document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  history.scrollRestoration = 'manual'; zeige(); try { offenMerken(); } catch (e) {}
  if (document.documentElement.classList.contains('start')) setTimeout(() => { $('#start').classList.add('da'); document.documentElement.classList.remove('start'); setTimeout(() => $('#start').remove(), 500); }, 620); // Startbild ausblenden, dabei baut sich die Seite auf
  if ('serviceWorker' in navigator) {
    const sw = navigator.serviceWorker; let erstinstallation = !sw.controller;
    sw.register('sw.js', { updateViaCache: 'none' }).then(r => { anmeldung = r; }).catch(() => {});
    sw.addEventListener('controllerchange', () => { if (erstinstallation) { erstinstallation = false; return; } updateDa = true; neuLaden(); });
    // Das iPhone holt die App oft nur aus dem Hintergrund zurück, ohne sie neu zu laden: dann selbst nachsehen
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (anmeldung) anmeldung.update().catch(() => {}); try { offenMerken(); } catch (e) {} neuLaden(); } });
  }
})();
