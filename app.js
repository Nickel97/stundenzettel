(function () {
  'use strict';
  const APP_VERSION = 67; // immer gleich der Zahl in sw.js
  const $ = s => document.querySelector(s);
  const $$ = s => document.querySelectorAll(s);
  const app = $('#app');
  const TAGE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
  const RECHT = 'Die qualifizierten Stunden sind reine Arbeitszeit, sämtliche Pausen sind abgezogen. Wir erkennen obige Stunden an und bestätigen die ordnungsgemäße Ausführung der Arbeit. Der diesem Auftrag zugrunde liegende Arbeitnehmerüberlassungsvertrag gemäß Art.1 § 12 AÜG wird durch Unterschrift bestätigt.';
  const esc = t => String(t ?? '').replace(/[&<>"']/g, z => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[z]));

  /* ---------- Speicher (nur auf diesem Gerät) ---------- */
  let daten = { name: '', sig: null, kunden: [], zettel: [], lohn: {}, ohne: [], urlaub: [], krank: [], abgelehnt: [], ausgleich: [], frei: [], feier: [], geprueft: {}, infos: [], nachtrag: {}, ausgezahlt: {}, geplant: [], kalender: [], km: { tacho: [], strecken: [], abw: {}, fahrten: [], heim: '' }, begruesst: false }; // geplant: Dienste im Voraus { id, t (Tag), kunde, ort, von, bis, p }, nur Vorschau, siehe offenePlaene; // infos: je Unternehmen { name, person, tel, adresse, treff }; // ohne (kein Einsatz), urlaub, krank, abgelehnt (unbezahlt), ausgleich (frei für Wochenendarbeit), frei (einfach frei), feier (Dienst wegen Feiertag ausgefallen): freie Tage (ms); geprueft: '2026-11' → { am, konto (Stunden laut Abrechnung), anders (abweichende Tage) }; lohn: woche, stunde, basis (Grundlohn für Zuschläge), so, ft, na (als Text, so wie eingetippt), nv/nb = Nacht von/bis, art: '' = fester Monatslohn, 'stunden' = echte Stunden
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
    const m = $('#meldung'); m.textContent = t; m.classList.remove('mitknopf');
    if (/gespeichert|eingetragen|erstellt|übernommen|geladen|abgeschlossen|wiederhergestellt|geplant|eingeschaltet|gesichert|geschafft|abgehakt/i.test(t) && !/nicht|bitte|fehlt/i.test(t)) m.insertAdjacentHTML('afterbegin', sym('Erledigt', 22));
    else m.insertAdjacentHTML('afterbegin', sym('Info', 22));
    m.classList.add('da');
    clearTimeout(uhr); uhr = setTimeout(() => m.classList.remove('da'), 3500);
  }
  // Meldung mit „Rückgängig“: 5 Sekunden lang lässt sich der Stand von vorher zurückholen (nur im Speicher)
  function meldeRueck(t, vorher) {
    const m = $('#meldung'), k = document.createElement('button'); m.textContent = t; k.type = 'button'; k.className = 'k k-leer k-klein'; k.textContent = 'Rückgängig'; m.insertAdjacentHTML('afterbegin', sym(/gelöscht|entfernt|geleert/i.test(t) ? 'Loeschen' : 'Erledigt', 22)); m.append(k); m.classList.add('da', 'mitknopf');
    k.onclick = () => {
      clearTimeout(uhr); daten = JSON.parse(vorher); daten.km = Object.assign({ tacho: [], strecken: [], abw: {}, fahrten: [], heim: '' }, daten.km); speichern();
      if (ansicht.id !== undefined && ['zettel', 'woche'].includes(ansicht.art) && !zettel()) ansicht = { art: 'woche' };
      zeige(false); melde('Wiederhergestellt.');
    };
    clearTimeout(uhr); uhr = setTimeout(() => m.classList.remove('da', 'mitknopf'), 5000);
  }

  // Rückfrage als Feld von unten; liefert true bei „ja“. Danebentippen oder Escape heißt nein.
  // art: „gefahr“ = roter Knopf, „sanft“ = „nein“ ist die empfohlene Antwort
  function frage(titel, text, ja, nein = 'Abbrechen', art = '', zeichen = '') {
    const d = $('#frage'); if (!d.showModal) return Promise.resolve(confirm(titel + '\n\n' + text));
    if (d.open) return Promise.resolve(false);
    d.querySelector('h2').textContent = titel; d.querySelector('p').textContent = text;
    const [a, b] = d.querySelectorAll('button'); a.textContent = ja; b.textContent = nein;
    d.className = 'bogen ' + art; a.className = 'k ' + (art === 'gefahr' ? 'k-loeschen k-gross' : art === 'sanft' ? 'k-leer' : 'k-voll k-gross'); b.className = 'k ' + (art === 'gefahr' ? 'k-weich k-gross' : art === 'sanft' ? 'k-voll k-gross' : 'k-leer');
    a.style.order = art === 'sanft' ? 1 : 0; const r = $('#fragebild'); r.className = 'rund ' + (art === 'gefahr' ? 'rot' : art === 'sanft' ? 'gelb' : ''); r.innerHTML = sym(zeichen || (art === 'gefahr' ? 'Loeschen' : art === 'sanft' ? 'Ansehen' : 'Hilfe'), 28);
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
  const grundhinweis = t => { const g = grundAm(t); return g ? `An diesem Tag ist „${GRUND[g][0]}“ eingetragen. Stimmt das noch? Ändern kannst du es, wenn du in der Woche auf den Tag tippst.` : ''; };
  // Andere Zettel derselben Woche, die diesen Tag schon belegen
  const belegtVon = (z, i) => daten.zettel.filter(x => x !== z && x.mo === z.mo && x.tage[i]).map(x => { const r = rechne(x.tage[i]); return (x.kunde.trim() || 'einem anderen Zettel') + (r.von !== undefined && x.tage[i].von && x.tage[i].bis ? ` (${x.tage[i].von} – ${x.tage[i].bis})` : ''); });
  const belegthinweis = (z, i) => { const l = belegtVon(z, i); return l.length ? `Dieser Tag ist schon belegt: ${l.join(', ')}. Prüf, ob du hier wirklich noch etwas eintragen willst.` : ''; };
  const tageshinweis = (z, i) => [belegthinweis(z, i), pausenhinweis(z.tage[i]), ...zeithinweise(z.mo + i * TAG, z), grundhinweis(z.mo + i * TAG)].filter(Boolean).join('\n');
  const summe = z => z.tage.reduce((s, t) => s + (t ? rechne(t).min : 0), 0);
  // Minuten am Samstag, Sonntag und Feiertag. Nach Mitternacht zählt der neue Tag, Feiertag geht vor Sonntag.
  // „na“ = Nachtstunden (nur wenn ein Nachtzuschlag eingetragen ist). zso/zft/zna = Minuten mit Zuschlag: Es gilt immer nur der höchste.
  // „nurna“ = Nachtstunden, die nicht schon bei Sonntag oder Feiertag stehen: nur für die Anzeige im Stundenkonto, nie für den Lohn.
  const LEERART = { sa: 0, so: 0, ft: 0, na: 0, nurna: 0, zso: 0, zft: 0, zna: 0 };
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
      if (nachts) { e.na++; if (tag !== 'so' && tag !== 'ft') e.nurna++; }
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
  // Feiertag von Montag bis Freitag. Stunden gibt es nur, wenn der Dienst wegen des Feiertags ausfiel (Grund „feier“), nicht bei planmäßigem Frei.
  const festfrei = t => t - montag(t) < 5 * TAG ? feiertag(t) : '';
  const ALLE7 = [0, 1, 2, 3, 4, 5, 6];
  // Sollminuten einer Woche: immer gleich, auch mit Feiertag (Tarif DGB/GVP: ausgefallene Feiertagsstunden werden gutgeschrieben, das Soll sinkt nicht).
  function soll() {
    const w = wochenstd(); if (!w) return null;
    return Math.round(w * 60);
  }
  // Was an einem Tag bis zu einem Fünftel der Wochenstunden (oder bis „soll“ Minuten) fehlt, in Minuten
  function tagesrest(mo, i, soll) {
    const w = wochenstd(); if (!w) return 0;
    return Math.max(0, (soll ?? Math.round(w * 12)) - zettelMin(mo + i * TAG) - nachMin(mo + i * TAG));
  }
  // Gründe für freie Tage, an allen sieben Tagen (Pflege: Dienst auch am Wochenende): Schlüssel = Feld in „daten“, dazu Name und Wortlaut in Sätzen
  const GRUND = { ohne: ['Kein Einsatz', 'ohne Einsatz'], urlaub: ['Urlaub', 'Urlaub'], krank: ['Krank', 'krank'], abgelehnt: ['Abgelehnt', 'abgelehnt'], ausgleich: ['Ausgleichstag', 'Ausgleich'], frei: ['Frei', 'frei'], feier: ['Dienst ausgefallen', 'Feiertag'] };
  const ZAEHLT = ['ohne', 'urlaub', 'krank', 'feier']; // zählen mit einem Fünftel der Wochenstunden; Ausgleichstag und „Frei“ zählen 0 und ändern das Soll nicht
  // Markieren geht an jedem Tag, auch an Feiertagen. Urlaub, Krank und Kein Einsatz an einem Feiertag von Montag bis Freitag zählen wie ein ausgefallener Dienst
  // (kostet keinen Urlaubstag, Tarif DGB/GVP § 9.4; Feiertagslohn geht auch bei Krankheit vor): Für Stunden und Lohn zählt dort kein Grund.
  const grundAm = t => Object.keys(GRUND).find(k => daten[k].includes(t)) || '';
  const grundZaehlt = t => { const g = grundAm(t); return !festfrei(t) ? g : ['ohne', 'urlaub', 'krank'].includes(g) ? 'feier' : g === 'abgelehnt' ? '' : g; };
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
  const freiMin = (mo, i) => { const g = grundZaehlt(mo + i * TAG); return ZAEHLT.includes(g) ? tagesrest(mo, i, g === 'ohne' || g === 'feier' ? null : schnitt(mo + i * TAG)) : 0; };
  const freiWoche = mo => ALLE7.reduce((x, i) => x + freiMin(mo, i), 0);
  // „7,00 Std. Urlaub und 14,00 Std. krank“; paare = [Grund, Minuten]
  function nachGrund(paare) {
    const l = Object.keys(GRUND).map(k => [k, paare.reduce((x, p) => x + (p[0] === k ? p[1] : 0), 0)]).filter(x => x[1])
      .map(([k, m]) => `${std(m)} Std. ${GRUND[k][1]}`);
    return l.length > 1 ? l.slice(0, -1).join(', ') + ' und ' + l[l.length - 1] : l[0] || '';
  }
  const wochenpaare = mo => ALLE7.map(i => [grundZaehlt(mo + i * TAG) || grundAm(mo + i * TAG), freiMin(mo, i)]);
  function problem(z) {
    if (!daten.name.trim()) return 'Bitte zuerst in den Einstellungen deinen Namen eintragen.';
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
  // Prüfung vor dem Verschicken: Was sieht ungewöhnlich aus? Nur Fragen, nichts wird gesperrt.
  function auffaellig(z) {
    const l = [], name = nk(z.kunde), sonst = daten.zettel.filter(x => x !== z && nk(x.kunde) === name).flatMap(x => x.tage.filter(Boolean).map(t => rechne(t)).filter(r => !r.fehler && r.min).map(r => r.min)).sort((a, b) => a - b);
    const mitte = sonst.length >= 3 ? sonst[Math.floor(sonst.length / 2)] : 0;
    z.tage.forEach((t, i) => {
      const tag = z.mo + i * TAG, g = grundAm(tag), w = `${TAGE[i]}, ${kurz(tag)}: `;
      if (!t) { for (const x of daten.geplant) if (x.t === tag && nk(x.kunde) === name && !planErledigt(x)) l.push(`${w}Hier ist noch ein Dienst geplant (${x.von} – ${x.bis}), er steht aber nicht im Zettel.`); return; }
      const r = rechne(t); if (r.fehler || !r.min) return;
      if (tag > heute()) l.push(w + 'Der Tag liegt noch in der Zukunft.');
      if (mitte && Math.abs(r.min - mitte) >= 120 && !sonst.some(m => Math.abs(m - r.min) <= 30)) l.push(`${w}Hier stehen ${std(r.min)} Std. Sonst arbeitest du bei ${z.kunde.trim()} meistens etwa ${std(mitte)} Std.`);
      if (g) l.push(`${w}An dem Tag ist auch „${GRUND[g][0]}“ eingetragen.`);
    });
    return l;
  }
  const geprueftOk = new Map(), pruefSpur = z => JSON.stringify([z.kunde, z.tage]); // schon bestätigte Zettel, damit nicht zweimal gefragt wird
  async function pruefeVorher(liste) {
    const offen = liste.filter(z => !erledigt(z) && geprueftOk.get(z.id) !== pruefSpur(z)), l = offen.map(z => [z, auffaellig(z)]).filter(x => x[1].length); if (!l.length) return true;
    const text = l.map(([z, h]) => (liste.length > 1 ? `${z.kunde.trim()}\n` : '') + h.join('\n\n')).join('\n\n');
    if (!await frage('Stimmt das so?', text, 'Ja, stimmt', 'Noch einmal ansehen', 'sanft')) return false;
    for (const [z] of l) geprueftOk.set(z.id, pruefSpur(z)); return true;
  }
  async function teilen(liste) {
    if (!vorlage()) { ansicht = { art: 'einrichten' }; zeige(); melde('Bitte zuerst deine Vorlage laden.'); return; }
    if (!await pruefeVorher(liste)) { if (liste.length === 1 && ansicht.art !== 'zettel') tu.oeffne({ dataset: { id: liste[0].id } }); return; }
    let dateien; const gedruckt = drucke();
    try { dateien = liste.map(alsDatei); } catch (e) { gedruckt(); melde(e.message); return; }
    const raus = await ausgeben(dateien); gedruckt(); if (!raus) return;
    // Fremde Unterschriften bleiben nur so lange in der App, bis das PDF wirklich angekommen ist.
    const signiert = liste.filter(bereit);
    if (signiert.length) {
      const eins = signiert.length === 1;
      if (!await frage(eins ? 'Ist das PDF verschickt?' : `Sind alle ${signiert.length} PDFs verschickt?`, `In „Dateien“ gesichert zählt auch. Bei „Ja“ wird die Unterschrift des Kunden aus der App gelöscht und steht nur noch im PDF.`, 'Ja, verschickt', 'Noch nicht')) { zeige(); return; }
      signiert.forEach(z => { z.sigK = { datum: z.sigK.datum }; z.geteilt = true; z.fertigAm = datum(heute()); });
    }
    speichern(); zeige(); fliege(); if (signiert.length) setTimeout(konfetti, 380);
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
    if (window.caches) caches.open('sz-status').then(c => c.put('status', new Response(JSON.stringify({ zettel: l.map(z => ({ mo: z.mo })), tacho: daten.km.tacho.length ? Math.max(...daten.km.tacho.map(e => e.t)) : null, km: (s => s && s.anteil !== null ? { p: Math.round(s.anteil * 10) / 10, f: s.farbe, frei: s.tage ? Math.round(Math.max(0, s.rest)) : null, warn: s.warnung } : null)(kmStand()) }), { headers: { 'Content-Type': 'application/json' } }))).catch(() => {});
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
    return { name: text(d.name), farbe: d.farbe && d.farbe in FARBGRUND ? d.farbe : '', hell: ['hell', 'dunkel'].includes(d.hell) ? d.hell : undefined, gesichert: Number.isInteger(d.gesichert) && d.gesichert <= heute() ? d.gesichert : undefined, lohn: { ...Object.fromEntries(['woche', 'stunde', 'basis', 'so', 'ft', 'na', 'kf', 'kinder', 'kvz', 'zuz', 'km'].map(k => [k, text(d.lohn && d.lohn[k]).slice(0, 8)])), wagen: text(d.lohn && d.lohn.wagen).slice(0, 12), stkl: /^[1-6]$/.test(d.lohn && d.lohn.stkl) ? d.lohn.stkl : '', kirche: d.lohn && d.lohn.kirche === 'ja' ? 'ja' : '', antrieb: d.lohn && /^[he]$/.test(d.lohn.antrieb) ? d.lohn.antrieb : '', art: d.lohn && d.lohn.art === 'stunden' ? 'stunden' : '', nv: zeit(d.lohn && d.lohn.nv), nb: zeit(d.lohn && d.lohn.nb) }, ...Object.fromEntries(Object.keys(GRUND).map(k => [k, [...new Set(Array.isArray(d[k]) ? d[k] : [])].filter(t => Number.isInteger(t) && t % TAG === 0)])), geprueft: Object.fromEntries(Object.entries(d.geprueft || {}).filter(([k, g]) => /^\d{4}-(0[1-9]|1[0-2])$/.test(k) && g && Number.isInteger(g.am)).map(([k, g]) => [k, { am: g.am, konto: Number.isFinite(g.konto) ? g.konto : undefined, anders: Number.isInteger(g.anders) ? g.anders : undefined }])), ausgezahlt: Object.fromEntries(Object.entries(d.ausgezahlt && typeof d.ausgezahlt === 'object' ? d.ausgezahlt : {}).filter(([k, h]) => /^\d{4}-(0[1-9]|1[0-2])$/.test(k) && Number.isFinite(h) && h > 0 && h < 1000)), nachtrag: Object.fromEntries(Object.entries(d.nachtrag && typeof d.nachtrag === 'object' ? d.nachtrag : {}).filter(([k, h]) => Number.isInteger(+k) && +k % TAG === 0 && Number.isFinite(h) && h > 0 && h <= 24)), begruesst: true, infos: (Array.isArray(d.infos) ? d.infos : []).filter(k => k && text(k.name).trim()).map(k => ({ name: text(k.name).trim(), person: text(k.person), tel: text(k.tel), adresse: text(k.adresse), treff: typeof k.treff === 'string' ? k.treff.slice(0, 1000) : '' })), sig: strich(d.sig), kunden: (Array.isArray(d.kunden) ? d.kunden : []).filter(k => k && text(k.name)).map(k => ({ name: text(k.name), ort: text(k.ort) })), zettel,
      kalender: (Array.isArray(d.kalender) ? d.kalender : []).filter(g => g && Number.isInteger(g.t) && g.t % TAG === 0 && zeit(g.von) && zeit(g.bis)).slice(0, 300).map(g => ({ t: g.t, kunde: text(g.kunde), von: g.von, bis: g.bis, notiz: text(g.notiz) })),
      km: kmPruefe(d.km), geplant: (Array.isArray(d.geplant) ? d.geplant : []).filter(g => g && Number.isInteger(g.t) && g.t % TAG === 0 && zeit(g.von) && zeit(g.bis)).slice(0, 300).map((g, i) => ({ id: Date.now().toString(36) + 'g' + i, t: g.t, kunde: text(g.kunde), ort: text(g.ort), von: g.von, bis: g.bis, p: (Array.isArray(g.p) ? g.p : []).filter(Array.isArray).slice(0, 2).map(p => [zeit(p[0]), zeit(p[1])]), ...(text(g.notiz) ? { notiz: text(g.notiz) } : {}) })) };
  }
  async function einlesen(datei) {
    let j;
    try { j = JSON.parse(await datei.text()); if (j.app !== 'stundenzettel' && j.app !== 'stundenzettel-kilometer') throw 0; } catch (e) { melde('Das ist keine gültige Stundenzettel-Sicherung.'); return; }
    if (j.app === 'stundenzettel-kilometer') return kmEinlesen(j);
    if (j.geschuetzt) { ansicht = { art: 'entsperren', g: j.geschuetzt, datei: datei.name, fehler: '' }; zeige(); $('#pw').focus(); } else uebernehmen(j);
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
    if (!await frage('Sicherung einlesen?', `Darin ${neu.zettel.length === 1 ? 'ist 1 Zettel' : `sind ${neu.zettel.length} Zettel`}. Alles, was jetzt in der App steht, wird dadurch ersetzt: deine Zettel, freien Tage, Unternehmen, Kilometer und geplanten Dienste, dein Lohn, dein Name und deine Unterschrift. Das lässt sich nicht rückgängig machen.${wartet ? `\n\nAchtung: ${wartet === 1 ? '1 unterschriebener Zettel ist' : wartet + ' unterschriebene Zettel sind'} noch nicht verschickt. Die Kundenunterschrift geht dabei verloren.` : ''}`, 'Einlesen und ersetzen', 'Abbrechen', 'gefahr', 'Einlesen')) return;
    const alt = daten; daten = neu; ansicht = { art: 'einrichten' };
    if (!speichern()) { daten = alt; return; }
    if (v) try { localStorage.setItem('sz.vorlage', v); } catch (e) { /* Vorlage dann von Hand laden */ }
    zeige(); melde('Sicherung eingelesen.');
  }

  /* ---------- Updates ---------- */
  let anmeldung = null, updateDa = false, sofort = false, teiltGerade = false;
  // Neue Version nur übernehmen, wenn gerade nichts unterbrochen wird (alle Eingaben sind dann schon gespeichert)
  function neuLaden() { if (updateDa && !teiltGerade && !$('#frage').open && (sofort || ansicht.art === 'woche' && !$('#tagblatt'))) location.reload(); }
  async function updateSuchen() {
    if (!anmeldung) { melde('Das geht gerade nicht. Bitte die App neu starten.'); return; }
    sofort = true;
    try { await anmeldung.update(); } catch (e) { sofort = false; melde('Keine Verbindung. Bitte mit Internet noch einmal versuchen.'); return; }
    if (updateDa) neuLaden();
    else if (anmeldung.installing || anmeldung.waiting) melde('Neue Version wird geladen …');
    else { sofort = false; melde('Du hast die neueste Version.'); }
  }

  /* ---------- Ansichten ---------- */
  let ansicht = { art: 'woche' }, woche = montag(heute()), offen = -1, reiter = 'lohn'; // reiter: gezeigter Teil der Seite „Lohn“
  const HAUPT = ['woche', 'monat', 'lohnseite', 'kilometer', 'firmen']; // Bereiche der Leiste unten
  let letzteHaupt = { art: 'woche' }, frischId = '', neuTag = null; // frischId: gerade angelegter, noch leerer Zettel; neuTag: Tag, der gerade neu eingetragen wird (siehe tagBeginnen)
  const auf = {}; // geöffnete Klappen
  const zettel = () => daten.zettel.find(z => z.id === ansicht.id);

  // Seitenwechsel: tiefer hinein kommt von rechts, zurück von links; Hauptseiten untereinander blenden nur über
  let tiefe = 0, vorherArt = '';
  function richtung() {
    const a = ansicht.art, t = HAUPT.includes(a) ? 0 : ['stift', 'ich'].includes(a) ? 3 : ['dienstplan', 'kunde', 'sichern', 'entsperren', 'lohn', 'sicherung', 'mitteilungen', 'anleitung'].includes(a) ? 2 : 1;
    const karte = a === 'zettel' && !tiefe && !!document.startViewTransition, anders = a !== vorherArt && !!vorherArt && t !== 3 && tiefe !== 3 && !karte; // Zettel wächst aus seiner Karte
    app.classList.toggle('hinein', anders && t > tiefe); app.classList.toggle('heraus', anders && t < tiefe); tiefe = t; vorherArt = a;
  }
  function zeige(oben) {
    farben = null; if (neuTag && !(['woche', 'zettel'].includes(ansicht.art) && zettel() === neuTag.z)) { tagBeenden(); offen = -1; } leereWeg(); // Seite verlassen: angefangenen Tag abschließen
    if (HAUPT.includes(ansicht.art)) letzteHaupt = ansicht.art === 'woche' ? { art: 'woche' } : { ...ansicht, tacho: false };
    const vorher = oben === false ? [...app.querySelectorAll('#gesamt, [id^="std"]')].map(e => [e.id, e.textContent]) : [];
    if (oben === false) app.classList.remove('neu'); // beim Antippen nichts neu einblenden
    else document.documentElement.classList.remove('gerollt'); // neue Seite beginnt oben: Kopfzeile sofort ganz da, nicht erst einblenden
    app.innerHTML = { firmaneu: vFirmaNeu, woche: vWoche, zettel: vZettel, kunde: vPruefen, stift: vStift, ich: vStift, einrichten: vEinrichten, lohn: vLohn, sicherung: vSicherung, mitteilungen: vMitteilungen, planen: vPlanen, dienstplan: vDienstplan, kalender: vKalender, kurzbefehl: vKurzbefehl, kilometer: vKilometer, strecke: vStrecke, monat: vMonat, lohnseite: vMonat, zeitraum: vZeitraum, abrechnung: vAbrechnung, firmen: vFirmen, firma: vFirma, suche: vSuche, jahr: vJahr, sichern: vSichern, entsperren: vEntsperren, anleitung: vAnleitung }[ansicht.art]() + tachoBlatt();
    const tabs = HAUPT.includes(ansicht.art);
    $('#unten').hidden = !tabs; app.classList.toggle('mit-tabs', tabs);
    document.querySelectorAll('#tabs button').forEach(b => b.dataset.akt === ansicht.art ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    if (oben !== false) { window.scrollTo(0, 0); document.body.scrollTop = 0; app.classList.remove('neu'); richtung(); void app.offsetWidth; app.classList.add('neu'); zaehle(); if (ansicht.art === 'woche' || ansicht.art === 'monat') { if (ansicht.art === 'woche') wocheGeschafft(); monatGeschafft(); } }
    for (const [id, t] of vorher) { const e = document.getElementById(id); if (e && e.textContent !== t) (id === 'gesamt' ? huepf : rolle)(e); }
    neuLaden();
    if (ansicht.art === 'stift' || ansicht.art === 'ich') { $('#meldung').classList.remove('da'); starteStift(); }
    { const blatt = app.querySelector(':scope > .blatt-unten'); document.body.style.setProperty('--feldhoehe', (blatt ? blatt.offsetTop + 32 : 300) + 'px'); } // Farbe hinter der Seite, siehe body.sz
    maleAlle(); bewege(); tastatur(); drehen(); kopfleiste(); passeBlatt();
  }

  /* ---------- Animationen ---------- */
  const bewegung = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
  // große Zahlen vom zuletzt gezeigten Wert (anfangs 0) zum neuen laufen lassen, unverändert: stehen lassen
  // Gemerkt je Woche, Monat (mit Reiter) usw., auch über einen Neustart: Was schon so zu sehen war, zählt nicht noch einmal.
  // Neu gesehene Zahlen erscheinen sofort, nur geänderte laufen vom alten zum neuen Wert.
  let zuletzt = {}; try { zuletzt = JSON.parse(localStorage.getItem('sz.zahlen') || '{}') || {}; } catch (e) { }
  function zaehle() {
    const warte = document.documentElement.classList.contains('start') ? 650 : 0, ruhe = !bewegung();
    const seite = ansicht.art + '|' + (ansicht.art === 'woche' ? woche : [ansicht.jahr, ansicht.monat, ansicht.name, ansicht.id].join('.')) + (ansicht.art === 'lohnseite' ? '|' + reiter : '');
    let neu = false;
    app.querySelectorAll('.zaehl').forEach((el, i) => {
      const t = el.firstChild; if (!t || t.nodeType !== 3) return;
      const ganz = el.classList.contains('ganz'), m = t.data.match(ganz ? /\d{1,3}(?:\.\d{3})*/ : /\d{1,3}(?:\.\d{3})*,\d{2}/); if (!m) return;
      const vz = /[+−-]\s*$/.exec(t.data.slice(0, m.index)), minus = !!vz && vz[0].trim() !== '+';
      const ziel = +m[0].replace(/\./g, '').replace(',', '.'), wert = minus ? -ziel : ziel, box = el.closest('[data-kk]'), wo = seite + '|' + (box ? box.dataset.kk + [...box.querySelectorAll('.zaehl')].indexOf(el) : 'n' + i), alt = zuletzt[wo];
      if (alt === wert) return; zuletzt[wo] = wert; neu = true;
      if (ruhe || alt === undefined) return;
      if (vz) leuchte(el, !minus);
      if ((alt < 0) !== minus) return; // Vorzeichen gewechselt: nicht zählen, nur aufleuchten
      const von = Math.abs(alt);
      const voll = t.data, vor = voll.slice(0, m.index), nach = voll.slice(m.index + m[0].length);
      const zahl = x => x.toLocaleString('de-DE', { minimumFractionDigits: ganz ? 0 : 2, maximumFractionDigits: ganz ? 0 : 2 });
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
    const c = getComputedStyle(document.body).getPropertyValue(plus ? '--gut' : '--dringend').trim(); el.animate([{ color: c }], { duration: 1200, delay: 650, easing: 'ease-out' });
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
    if (!z.tage.some(Boolean)) return wackle($('#app [data-akt=tag]'));
    const i = z.tage.findIndex(t => t && rechne(t).fehler); if (i < 0) return;
    if (offen !== i) { offen = i; zeige(false); blattAuf(); melde(p); }
    wackle($('#fehler' + i) && $('#fehler' + i).closest('.tagfelder'));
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
    const w = document.createElement('div'); w.id = 'warten'; w.setAttribute('role', 'status'); w.innerHTML = `<div><span class="kreisel kreisel-gross" aria-hidden="true"></span>${text}</div>`; document.body.append(w);
  }
  // Papierkarte fliegt nach oben weg: PDF ist raus
  function fliege() {
    if (!bewegung()) return;
    const f = document.createElement('div'); f.id = 'flieg'; f.setAttribute('aria-hidden', 'true');
    f.innerHTML = '<svg viewBox="0 0 60 76"><rect x="2" y="2" width="56" height="72" rx="4" fill="#fff" stroke="#142F69" stroke-width="3"/><path d="M12 18h22M12 30h36M12 40h36M12 50h24" stroke="#CFDFFD" stroke-width="4" stroke-linecap="round"/><path d="M30 60h18" stroke="#5CDBB0" stroke-width="7" stroke-linecap="round"/></svg>';
    document.body.append(f); setTimeout(() => f.remove(), 1300);
  }
  // Konfetti zum Glückwunsch
  function konfetti() {
    if (!bewegung()) return;
    const alt = $('#konfetti'); if (alt) alt.remove();
    const k = document.createElement('div'), f = ['var(--gelb)', 'var(--himmel)', 'var(--mint)', 'var(--koralle)', 'var(--rosa)', 'var(--limette)']; k.id = 'konfetti'; k.setAttribute('aria-hidden', 'true');
    k.innerHTML = Array.from({ length: 48 }, (_, i) => `<i style="left:${(Math.random() * 100).toFixed(1)}%;--c:${f[i % 6]};--x:${(Math.random() * 160 - 80).toFixed(0)}px;--r:${(Math.random() * 900 - 450).toFixed(0)}deg;--d:${(1.1 + Math.random() * .5).toFixed(2)}s;animation-delay:${(Math.random() * .35).toFixed(2)}s;width:${6 + Math.round(Math.random() * 5)}px;height:${8 + Math.round(Math.random() * 7)}px${i % 3 ? '' : ';border-radius:50%'}"></i>`).join('');
    document.body.append(k); setTimeout(() => k.remove(), 2200);
  }
  function glaenze() { const e = $('.sm .zahl-gross'); if (!e || !bewegung()) return; e.classList.add('glanz'); setTimeout(() => e.classList.remove('glanz'), 2600); }
  // Wochenstunden der laufenden Woche erreicht: einmal gratulieren
  function wocheGeschafft() {
    const s = soll(woche); if (!s || woche !== montag(heute())) return;
    const k = 'w' + woche; let schon = []; try { schon = JSON.parse(localStorage.getItem('sz.gefeiert') || '[]'); } catch (e) { }
    if (!Array.isArray(schon) || schon.includes(k)) return;
    const min = daten.zettel.filter(z => z.mo === woche).reduce((x, z) => x + summe(z), 0) + nachWoche(woche) + freiWoche(woche);
    if (min < s) return;
    try { localStorage.setItem('sz.gefeiert', JSON.stringify([...schon, k].slice(-24))); } catch (e) { return; }
    setTimeout(() => { konfetti(); glaenze(); if (!$('#meldung').matches('.da.mitknopf')) melde(`Geschafft! Deine Stunden für Woche ${kw(woche).nr} sind voll.`); }, document.documentElement.classList.contains('start') ? 1000 : 250);
  }  // Monatsstunden im laufenden Monat erreicht: einmal gratulieren
  function monatGeschafft() {
    const w = wochenstd(); if (!w) return;
    const d = new Date(heute()), j = d.getUTCFullYear(), m = d.getUTCMonth(), k = schluessel(j, m);
    let schon = []; try { schon = JSON.parse(localStorage.getItem('sz.gefeiert') || '[]'); } catch (e) { }
    if (!Array.isArray(schon) || schon.includes(k)) return;
    const s = [...monatstage(j, m).tage.values()].reduce((x, e) => x + e.min + e.frei, 0);
    if (!s || s - w * 260 < -.3) return;
    try { localStorage.setItem('sz.gefeiert', JSON.stringify([...schon, k].slice(-24))); } catch (e) { return; }
    setTimeout(() => { konfetti(); if (!$('#meldung').matches('.da.mitknopf')) melde(`Geschafft! Deine Stunden für ${MONATE[m]} sind voll.`); }, document.documentElement.classList.contains('start') ? 1000 : 250);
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
  // Beim Blättern und Wischen steht der farbige Kopf still, nur der Inhalt darunter wandert
  const wandert = () => [...app.children].filter(e => !e.matches('.kopf, .kopf-klein, .fest, .tagblatt') && !(e.matches('.oben-feld') && app.classList.contains('mit-tabs')));
  function blaettere(richtung) {
    zeige(); if (imWischen || !bewegung() || !app.animate) return;
    app.classList.remove('neu'); app.getAnimations().forEach(a => { if (!(window.CSSTransition && a instanceof CSSTransition)) a.cancel(); });
    for (const e of wandert()) e.animate([{ transform: `translateX(${richtung * 70}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,.8,.3,1)' });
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
    const w = (name || '').trim().split(/[\s\-&+.,/]+/).filter(t => /[\p{L}\p{N}]/u.test(t) && !/^(gmbh|mbh|ag|kg|co|ohg|ug|se|und|der|die|das|am|an|im|in|zum|zur|von|für)$/i.test(t));
    return `<span class="kuerzel ${farbe(name)}" aria-hidden="true">${esc((w.length > 1 ? [...w[0]][0] + [...w[1]][0] : [...(w[0] || '?')].slice(0, 2).join('')).toUpperCase())}</span>`;
  }
  /* ---------- Bausteine des neuen Aussehens („Tageslicht“) ---------- */
  const SYMBOLE = {
    'Abgelehnt': '<circle cx="12" cy="12" r="8.500"/><path d="M6.200 17.800 17.800 6.200"/>',
    'Aendern': '<path d="M5 19l1-4L16 5l3 3L9 18zM13.500 7.500l3 3"/>',
    'Anrufen': '<path d="M7 4h3l1.500 4-2 1.500a10 10 0 0 0 5 5l1.500-2 4 1.500v3a2 2 0 0 1-2 2A14 14 0 0 1 5 6a2 2 0 0 1 2-2z"/>',
    'Ansehen': '<path d="M12 4.500 20.500 19h-17zM12 10v4M12 16.600v.1"/>',
    'Auf': '<path d="M6 9.500 12 15.500l6-6"/>',
    'Ausgleich': '<path d="M12 4v15.500M8 19.500h8M5 7h14M5 7l-2.300 6a2.500 2.500 0 0 0 4.600 0zM19 7l-2.300 6a2.500 2.500 0 0 0 4.600 0z"/>',
    'Ausweis': '<rect x="3.500" y="5.500" width="17" height="13" rx="3"/><circle cx="8.700" cy="11" r="1.900"/><path d="M5.800 15.800c.6-1.400 1.700-2 2.900-2s2.300.6 2.900 2M14.500 10h3M14.500 13.500h3"/>',
    'Dienstwagen': '<path d="M4 16.500v-4l2-5.500h12l2 5.500v4zM4 12.500h16M6.500 16.500v2M17.500 16.500v2"/>',
    'Dringend': '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500v5.500M12 16.200v.1"/>',
    'Einfuegen': '<rect x="5.500" y="5" width="13" height="15.500" rx="3"/><path d="M9 3.500h6v3.500H9zM9 12h6M9 15.500h4"/>',
    'Einlesen': '<path d="M12 14.500V4.500M7.500 8.500 12 4l4.500 4.500M5 18.500h14"/>',
    'Einrichten': '<path d="M4 8h8.500M18.500 8H20M4 16h1.500M11.500 16H20"/><circle cx="15.500" cy="8" r="2.800"/><circle cx="8.500" cy="16" r="2.800"/>',
    'Erledigt': '<path d="m5.500 12.500 4.300 4.300 8.700-9.300"/>',
    'Excel': '<rect x="4" y="5" width="16" height="14" rx="3"/><path d="M4 10h16M4 14.500h16M10 5v14"/>',
    'Feiertag': '<path d="m12 3.800 2.500 5.200 5.700.8-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.8z"/>',
    'Frei': '<path d="M5 9h11v5.500a4.500 4.500 0 0 1-4.500 4.500h-2A4.500 4.500 0 0 1 5 14.500zM16 10.500h1.500a2.250 2.250 0 0 1 0 4.500H16M8.500 3.500v2M12.500 3.500v2"/>',
    'Hilfe': '<circle cx="12" cy="12" r="8.500"/><path d="M9.700 9.700a2.400 2.400 0 1 1 3.400 2.300c-.8.400-1.100.900-1.100 1.700M12 16.500v.1"/>',
    'Info': '<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5M12 7.800v.1"/>',
    'Kein-Einsatz': '<rect x="4" y="5" width="16" height="15" rx="4.500"/><path d="M4 10.500h16M9 3v3.500M15 3v3.500M9 15.200h6"/>',
    'Krank': '<path d="M9.500 14V5.500a2.500 2.500 0 0 1 5 0V14a4 4 0 1 1-5 0zM12 9v8"/>',
    'Loeschen': '<path d="M5 7h14M9.500 7V4.500h5V7M7 7l.8 12.500h8.400L17 7M10.500 10.500v5.500M13.500 10.500v5.500"/>',
    'Lohn': '<path d="M17 6.500a6.500 6.500 0 1 0 0 11M4.500 10.500h9M4.500 13.500h8"/>',
    'Mitteilung': '<path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15zM10 20.500h4"/>',
    'Monat': '<rect x="4" y="5" width="16" height="15" rx="4.500"/><path d="M4 10.500h16M9 3v3.500M15 3v3.500"/>',
    'Nacht': '<path d="M19 14.500A7.500 7.500 0 0 1 9.500 5a7.500 7.500 0 1 0 9.500 9.500z"/>',
    'Neu-laden': '<path d="M19 12a7 7 0 1 1-2-5M19.500 4v4h-4"/>',
    'Ohne-Internet': '<path d="M8 18.500h8.500a3.800 3.800 0 0 0 1.800-7.100M15 7.500a5.500 5.500 0 0 0-8 3.500 3.800 3.800 0 0 0 .3 7.500M4.500 4.500l15 15.500"/>',
    'Ort': '<path d="M12 21s-6.500-5.800-6.500-11a6.500 6.500 0 0 1 13 0c0 5.200-6.500 11-6.500 11z"/><circle cx="12" cy="10" r="2.200"/>',
    'Passwort': '<rect x="5" y="10.500" width="14" height="9.500" rx="3"/><path d="M8.500 10.500V8a3.500 3.500 0 0 1 7 0v2.500"/>',
    'Plus': '<path d="M12 5v14M5 12h14"/>',
    'Mehr': '<path d="M5.500 12v.01M12 12v.01M18.500 12v.01" stroke-width="3"/>',
    'Zahnrad': '<circle cx="12" cy="12" r="3"/><path d="M12 3.500l1 2.600 1.900.800 2.500-1.200 1.900 1.900-1.200 2.500.800 1.900 2.600 1-2.600 1-.800 1.900 1.200 2.500-1.900 1.900-2.500-1.200-1.900.800-1 2.600-1-2.600-1.900-.800-2.500 1.200-1.900-1.900 1.200-2.500-.800-1.900-2.600-1 2.600-1 .800-1.900-1.200-2.500 1.900-1.900 2.500 1.200 1.900-.800z"/>',
    'Route': '<circle cx="6.500" cy="18" r="2.300"/><circle cx="17.500" cy="6" r="2.300"/><path d="M15 6h-4.500a3 3 0 0 0 0 6h3a3 3 0 0 1 0 6H9"/>',
    'Rueckgaengig': '<path d="M8.500 5 4.500 9l4 4M5 9h9a5 5 0 0 1 0 10h-4"/>',
    'Schliessen': '<path d="M6.500 6.500l11 11M17.500 6.500l-11 11"/>',
    'Sichern': '<path d="M12 4v10M7.500 10 12 14.500 16.500 10M5 18.500h14"/>',
    'Stundenzettel': '<path d="M7 3.500h7l4.500 4.500v12.500H5.500V5A1.500 1.500 0 0 1 7 3.500zM13.500 3.800V8.500h4.700M9 13h6M9 16.500h4"/>',
    'Suchen': '<circle cx="11" cy="11" r="6"/><path d="M15.500 15.500 20 20"/>',
    'Tacho': '<path d="M5.500 18a8.500 8.500 0 1 1 13 0M12 13.500l3.500-4.500"/><circle cx="12" cy="13.500" r="1"/>',
    'Uhrzeit': '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>',
    'Unternehmen': '<path d="M5 20V9.500L12 4l7 5.500V20zM10 20v-5.500h4V20"/>',
    'Unterschrift': '<path d="M3.500 17c3-7 6-12 7.500-11s-3.500 9.500-2 10.500 3-4 4.500-4-.5 3.500 1 3.500 2-1.500 3-1.500 1.500 1 3 1M3.500 20.500h17"/>',
    'Urlaub': '<circle cx="12" cy="12" r="3.800"/><path d="M12 3v2.200M12 18.800V21M3 12h2.200M18.800 12H21M5.600 5.600l1.600 1.600M16.800 16.800l1.600 1.600M18.400 5.600l-1.600 1.600M7.200 16.800l-1.600 1.600"/>',
    'Verschicken': '<path d="M12 14.500V4M8 7.500 12 3.800l4 3.700M7.500 11H6v9h12v-9h-1.500"/>',
    'Weiter': '<path d="M9.500 5.500 16 12l-6.500 6.500"/>',
    'Woche': '<path d="M5.500 6v8M12 5v10M18.500 9v10"/>',
    'Zu': '<path d="M6 14.500 12 8.500l6 6"/>',
    'Zurueck': '<path d="M14.5 5.5 8 12l6.5 6.5"/>'
  };
  // Symbol, z. B. sym('Weiter', 22)
  function sym(name, g = 24) { return `<svg width="${g}" height="${g}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SYMBOLE[name] || ''}</svg>`; }
  // Farbe des Unternehmens als Attribut: <div ${u(name)}>; ohne feste Farbe leer
  const UFARBE = ['', 'mint', 'koralle', 'himmel', 'gelb', 'rosa', 'limette'];
  function u(name) { const k = UFARBE[+farbe(name)[1]]; return k ? `data-u="${k}"` : ''; }
  const kurzname = name => kuerzel(name).replace(/<[^>]+>/g, '');
  // Runder Kreis mit Kürzel; art 'geplant' = schraffiert
  function kz(name, g = 52, art = '') { return `<span aria-hidden="true" ${u(name)} class="kz ${art}"${g === 52 ? '' : ` style="width:${g}px;height:${g}px;border-radius:${g / 2}px"`}>${kurzname(name)}</span>`; }
  // Kopf einer Unterseite: Zurück, Titel, rechts eine Aktion
  function kopf(name, rechts = '', akt = 'firmazu', zurueckText = 'Zurück') { return `<header class="kopf-klein"><span><button type="button" class="zurueck" data-akt="${akt}">${zurueckText === 'Zurück' ? sym('Zurueck', 22) : ''}${zurueckText}</button></span><h1>${name}</h1><span>${rechts}</span></header>`; }
  // Kopf mit Pfeilen (Woche, Monat, Jahr). sprung: [Art, Wert] macht den Titel antippbar
  // Kopf der Hauptseiten: links groß, wo man ist, rechts „Mehr“ (Suchen, Stundenkonto, Sicherung, Einstellungen …)
  const kopfknoepfe = (mehr = '') => `<div class="kopf-rechts">${mehr}<button type="button" class="k-mehr" data-akt="mehr" aria-haspopup="dialog">Mehr</button></div>`;
  const hauptkopf = (titel, unten = '') => `<header class="kopf"><div class="kopfwahl kopf-name"><h1 class="kopf-titel">${titel}</h1>${unten ? `<span class="klein leise">${unten}</span>` : ''}</div>${kopfknoepfe()}</header>`;
  function kopfPfeile(name, unten, zurueck, vor, mitte = '', sprung = null) { return `<header class="kopf"><div class="kopfwahl kopf-name"><h1 class="kopf-titel">${name}</h1>${unten ? `<span class="klein leise">${unten}</span>` : ''}${sprung ? `<input type="date" class="sprung" data-sprung="${sprung[0]}" value="${sprung[1]}" aria-label="${sprung[0] === 'woche' ? 'Zu einer Woche springen' : 'Zu einem Monat springen'}">` : ''}</div>${kopfknoepfe(`${mitte}<button type="button" class="k k-symbol" data-akt="${zurueck[0]}" aria-label="${zurueck[1]}">${sym('Zurueck')}</button><button type="button" class="k k-symbol" data-akt="${vor[0]}" aria-label="${vor[1]}">${sym('Weiter')}</button>`)}</header>`; }
  /* ---------- Kästen: Auf jeder Seite ist genau einer offen. Was man antippt, geht auf, der Rest bleibt klein ---------- */
  const kastenAuf = {}; // je Seite der offene Kasten
  // liste: { k, name, unten, wert, ton, auf: () => HTML }. Liefert je Kasten sein HTML, der erste ist offen, bis man einen anderen antippt
  function kaesten(seite, liste) {
    liste = liste.filter(Boolean); const an = liste.some(k => k.k === kastenAuf[seite]) ? kastenAuf[seite] : (liste[0] || {}).k, o = {};
    for (const k of liste) o[k.k] = k.k === an ? `<section class="ka of ${k.art || ''}" data-kk="${esc(k.k)}">${k.auf()}</section>`
      : `<button type="button" class="ka fz" data-kk="${esc(k.k)}" data-akt="kasten" data-s="${seite}" data-k="${esc(k.k)}" aria-expanded="false">${k.farbe !== undefined ? `<i class="punkt ohne-u" ${k.farbe}></i>` : ''}<span class="mitte"><b class="fz-name">${k.name}</b>${k.unten ? `<span class="fz-unten">${k.unten}</span>` : ''}</span>${k.wert ? `<b class="fz-wert ${k.ton || ''}">${k.wert}</b>` : ''}</button>`;
    return o;
  }
  const alleKaesten = (seite, liste) => Object.values(kaesten(seite, liste)).join('');
  const kLab = t => `<p class="lb">${t}</p>`, kGross = (t, einheit = '', ton = '') => `<p class="gz ${ton}"><span class="zaehl">${t}</span>${einheit ? ' ' + einheit : ''}</p>`;
  const kFakten = l => (l = l.filter(Boolean)).length ? `<dl class="fk f${Math.min(l.length, 4) === 4 && l.length === 4 ? 4 : 3}">${l.map(([a, b, ton]) => `<div><dt>${a}</dt><dd class="${ton || ''}">${b}</dd></div>`).join('')}</dl>` : '';
  const kBalken = l => `<div class="bk" aria-hidden="true">${l.filter(x => x[0] > 0).map(([w, c]) => `<i class="${c || ''}" style="width:${Math.min(100, w).toFixed(1)}%"></i>`).join('')}</div>`;
  const kListe = l => `<dl class="li">${l.map(([a, b, c]) => `<div><dt>${a}${c ? `<span>${c}</span>` : ''}</dt><dd>${b}</dd></div>`).join('')}</dl>`;
  // Knöpfe im offenen Kasten: [Text, Attribute, Link?]; der erste ist der wichtigste
  const kKnoepfe = (l, voll = true) => (l = l.filter(Boolean)).length ? `<div class="kn">${l.map(([t, a, link], i) => `<${link ? 'a' : 'button type="button"'} class="${i || !voll ? '' : 'v'}" ${a}>${t}</${link ? 'a' : 'button'}>`).join('')}</div>` : '';
  const kachelTag = (t, name, art = '') => `<span class="kc ohne-u ${art}" ${name ? u(name) : ''} aria-hidden="true"><small>${TAGE[(t - montag(t)) / TAG].slice(0, 2)}</small>${new Date(t).getUTCDate()}</span>`;
  // Der angetippte Kasten wächst, der vorher offene geht zu. Alles dazwischen rückt von selbst nach
  const kastenStand = () => new Map([...app.querySelectorAll('[data-kk]')].map(e => [e.dataset.kk, [e.offsetHeight, e.matches('.of')]]));
  function kastenBewegen(alt) {
    const l = [...app.querySelectorAll('[data-kk]')].map(e => [e, alt.get(e.dataset.kk), e.offsetHeight, e.matches('.of')]), neu = l.find(([, a, , o]) => o && (!a || !a[1]));
    if (neu) { // den offenen Kasten ganz zeigen
      const r = neu[0].getBoundingClientRect(), k = $('#app .kopf'), oben = r.top - (k ? k.offsetHeight : 60) - 8, unten = r.bottom - innerHeight + ($('#unten').hidden ? 16 : $('#unten').offsetHeight + 12);
      const um = oben < 0 ? oben : unten > 0 ? Math.min(oben, unten) : 0; if (Math.abs(um) > 2) window.scrollBy({ top: um, behavior: bewegung() ? 'smooth' : 'auto' });
    }
    if (!bewegung() || !app.animate) return; const weich = 'cubic-bezier(.22,1,.36,1)';
    for (const [e, a, h, o] of l) {
      if (!a) { if (neu) e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: weich }); continue; }
      if (Math.abs(a[0] - h) < 3 && a[1] === o) continue;
      e.animate([{ height: a[0] + 'px' }, { height: h + 'px' }], { duration: 460, easing: weich }); if (a[1] === o) continue;
      const c = getComputedStyle(document.documentElement), zu = c.getPropertyValue('--platte').trim(), auf = c.getPropertyValue('--of').trim();
      e.animate([{ backgroundColor: a[1] ? auf : zu }, { backgroundColor: o ? auf : zu }], { duration: 150, easing: 'ease-out' });
      [...e.children].slice(0, 9).forEach((x, i) => x.animate([{ opacity: 0, transform: o ? 'translateY(14px)' : 'none' }, { opacity: 1, transform: 'none' }], { duration: o ? 320 : 200, delay: o ? i * 38 : 30, easing: weich, fill: 'backwards' }));
      if (o) e.querySelectorAll('.bk i, .zs i').forEach((x, i) => x.animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 620, delay: 170 + i * 90, easing: weich, fill: 'backwards' }));
    }
  }
  const grosseZahl = (wert, einheit = 'Std.', id = '', dazu = '') => `<p style="display:flex;align-items:baseline;gap:8px;min-height:86px"><span class="zahl-gross zaehl${wert.length > 6 ? ' lang' : ''}"${id ? ` id="${id}"` : ''} style="margin-left:-4px">${wert}</span><span style="font-size:calc(26 * var(--p));font-weight:600">${einheit}</span>${dazu}</p>`;
  // Überschrift mit „i“: Die Erklärung klappt erst beim Antippen auf (merkt sich auf/zu über „auf“)
  function erklaer(name, text, art = '', h = 'h2') { return `<details class="erklaer ${art}" data-auf="${name}"${auf[name] ? ' open' : ''}><summary><${h} class="titel">${name}</${h}><span class="i">${sym('Info', 22)}</span><span class="nurvor">, Erklärung</span></summary><p>${text}</p></details>`; }
  const abschnitt = (name, rechts = '') => `<div class="abschnitt"><h2 class="titel">${name}</h2>${rechts}</div>`;
  // Hinweisfläche: ton gelb, rot oder gruen
  const hinweis = (ton, zeichen, text, mehr = '') => `<div class="hinweis ${ton}">${sym(zeichen)}<div style="flex:1;min-width:0"><p>${text}</p>${mehr}</div></div>`;
  const wochensym = { feier: 'Feiertag', ohne: 'Kein-Einsatz', urlaub: 'Urlaub', krank: 'Krank', abgelehnt: 'Abgelehnt', ausgleich: 'Ausgleich', frei: 'Frei' };

  // Kacheln unter der großen Zahl (Woche und Monat)
  // kachel(Zeile 1, Zeile 2, rechts): fett nur, was in <b class="stark zaehl"> steht; rechts z. B. ein kleiner Knopf
  const kachel = (oben, unten = '', rechts = '') => `<div class="kachel"><span>${oben}${unten ? `<br>${unten}` : ''}</span>${rechts}</div>`;
  const kacheln = l => (l = l.filter(Boolean)).length ? `<div class="kacheln">${l.join('')}</div>` : '';
  // „Zu erledigen“: alles Offene in einer Liste, Dringendes (rot) zuerst. Mit „mehr“ (Knöpfe) wird aus der Zeile eine Karte
  const aufgabe = (ton, zeichen, titel, text, akt = '', mehr = '') => {
    const innen = `<span class="rund ${ton}">${sym(zeichen)}</span><span class="mitte"><span class="stark">${titel}</span><span class="klein leise">${text}</span></span>`;
    return `<li class="aufgabe ${ton}">${akt ? `<button type="button" class="zeile" ${akt}>${innen}${sym('Weiter', 22)}</button>` : `<div class="karte"><div class="aufgabe-kopf">${innen}</div>${mehr}</div>`}</li>`;
  };
  const aufgabeWahl = (ja, jaText, nein, neinText) => `<div class="aufgabe-wahl"><button type="button" class="k k-weich" ${ja}>${jaText}</button><button type="button" class="k k-leer" ${nein}>${neinText}</button></div>`;
  // Die drei dringendsten zuerst, der Rest geht auf Antippen auf
  function zuErledigen(alt, eingerichtet) {
    const rot = x => x.startsWith('<li class="aufgabe rot"'), l = [
      ...alt.map(z => (alarm => aufgabe(alarm ? 'rot' : 'gelb', alarm ? 'Dringend' : 'Erledigt', `Woche&nbsp;${kw(z.mo).nr} abschließen`, `${esc(z.kunde.trim()) || 'Ohne Namen'}, ${std(summe(z))}&nbsp;Std.`, `data-akt="oeffne" data-id="${z.id}"`))(heute() - z.mo > 14 * TAG)),
      ...(woche === montag(heute()) ? kmAufgaben() : []),
      (daten.kalender || []).length ? (({ neu, alt }) => neu.length || alt.length ? aufgabe('gelb', 'Monat', 'Kalender anpassen', [neu.length ? anzahl(neu.length, 'neuer Dienst', 'neue Dienste') : '', alt.length ? anzahl(alt.length, 'alter Termin', 'alte Termine') : ''].filter(Boolean).join(', '), 'data-akt="kalender"') : '')(kalenderStand()) : '',
      eingerichtet && sicherungFaellig() ? aufgabe('gelb', 'Sichern', 'Sicherung machen', daten.gesichert ? `Letzte Sicherung ${datum(daten.gesichert)}` : 'Du hast noch keine. Geht das Handy kaputt, wären die Zettel weg.', '', aufgabeWahl('data-akt="sichern"', 'Jetzt sichern', 'data-akt="spaeter"', 'Später')) : ''
    ].filter(Boolean).sort((a, b) => rot(b) - rot(a)), kurzL = l.length > 4 && !auf.offenalle;
    return l.length ? `<section class="ka aufgaben" data-kk="offen"><div class="fz-kopf"><h2>Noch zu erledigen</h2><b class="${l.some(rot) ? 'rot' : ''}">${l.length}</b></div><ul>${(kurzL ? l.slice(0, 3) : l).join('')}</ul>${l.length > 4 ? `<button type="button" class="k k-leer mehrzeigen" data-akt="offenalle" aria-expanded="${!kurzL}">${kurzL ? `Alle ${l.length} zeigen` : 'Weniger zeigen'}</button>` : ''}</section>` : '';
  }
  /* ---------- Die Woche: ein Dienst ist offen, die anderen sind klein ---------- */
  const planAm = t => daten.geplant.filter(g => g.t === t && !planErledigt(g)).sort((a, b) => a.von.localeCompare(b.von));
  const pauseMin = r => (r.teile || []).reduce((x, p) => x + p[1] - p[0], 0);
  // Einträge eines Tages: Schichten, übernommene Stunden, Grund, geplante Dienste, Feiertag oder leer. Die Stunden zusammen sind genau die Wochensumme.
  function tageszeilen(t) {
    const mo = montag(t), i = (t - mo) / TAG, l = [], fest = feiertag(t), g = grundAm(t);
    const schicht = daten.zettel.filter(z => z.mo === mo && z.tage[i]).map(z => ({ z, x: z.tage[i], r: rechne(z.tage[i]) })).sort((a, b) => (a.r.von ?? 0) - (b.r.von ?? 0));
    for (const { z, x, r } of schicht) l.push({ art: 'arbeit', id: z.id, z, ort: z.ort || '', tag: x, firma: z.kunde.trim() || 'Ohne Namen', wer: z.kunde.trim() || 'Ohne Namen', zeit: x.von || x.bis ? [x.von || '?', x.bis || '?'] : null, sonst: r.ohne ? x.sonst : '', pause: pauseMin(r), min: r.min, r });
    if (nachMin(t)) l.push({ art: 'nach', wer: NACH, min: nachMin(t) });
    if (g) l.push({ art: 'grund', g, wer: GRUND[g][0], min: freiMin(mo, i), wert: g === 'abgelehnt' ? 'ohne Lohn' : ZAEHLT.includes(g) && !wochenstd() ? '' : '' });
    for (const p of planAm(t)) { const r = rechne(planTag(p)); l.push({ art: 'plan', pid: p.id, ort: p.ort || '', tag: planTag(p), firma: p.kunde.trim(), wer: p.kunde.trim() || 'Ohne Namen', zeit: [p.von, p.bis], pause: pauseMin(r), min: r.min, r }); }
    if (!l.length) l.push(fest ? { art: 'fest', wer: fest } : { art: 'leer', wer: t <= heute() ? 'Nichts eingetragen' : 'Noch nichts geplant' });
    if (fest) l[0].fest = fest;
    for (const e of l) { e.t = t; e.key = `${t}|${e.id || e.pid || e.art}`; }
    return l;
  }
  const istDienst = e => e.art === 'arbeit' || e.art === 'plan';
  let dienstAuf = ''; // Schlüssel des offenen Dienstes in der Woche
  // Beginn und Ende auf der Uhr von heute: ein Nachtdienst von gestern kann noch laufen
  function dienstLage(e) {
    const a = uhrMin(e.tag.von), b = uhrMin(e.tag.bis), ab = (e.t - heute()) / TAG * 1440; if (a === null || b === null) return null;
    const d = new Date(), nun = d.getHours() * 60 + d.getMinutes(), s = a + ab, z = b + (b <= a ? 1440 : 0) + ab;
    return { nun, s, e: z, laeuft: s <= nun && nun < z, vorbei: z <= nun };
  }
  // Zeit des Dienstes auf einer Leiste von 6 bis 22 Uhr (nachts 18 bis 10 Uhr), die Pause ist die Lücke
  function zeitleiste(e) {
    const r = e.r; if (!r || r.von === undefined) return '';
    const nacht = r.bis > 1440, a = Math.min(nacht ? 1080 : 360, Math.floor(r.von / 60) * 60), b = Math.max(nacht ? 2040 : 1320, Math.ceil(r.bis / 60) * 60), lage = m => (m - a) / (b - a) * 100, l = [], uhr = m => `${m / 60 % 24}&nbsp;Uhr`, mitte = Math.round((a + b) / 120) * 60;
    let v = r.von; for (const p of [...r.teile, [r.bis, r.bis]]) { if (p[0] > v) l.push([v, p[0]]); v = p[1]; }
    const o = dienstLage(e), nun = o && Math.abs(e.t - heute()) <= TAG ? o.nun - (e.t - heute()) / TAG * 1440 : -1;
    return `<div class="zs" aria-hidden="true">${l.map(x => `<i style="left:${lage(x[0]).toFixed(2)}%;right:${(100 - lage(x[1])).toFixed(2)}%"></i>`).join('')}${nun >= a && nun <= b ? `<b class="jetzt" style="left:${lage(nun).toFixed(2)}%"></b>` : ''}</div><div class="zl2" aria-hidden="true"><span>${uhr(a)}</span><span>${uhr(mitte)}</span><span>${uhr(b)}</span></div>`;
  }
  // Was sich im Lauf des Tages ändert: losfahren, läuft gerade, Feierabend; dazu die Notiz zum Unternehmen
  function heuteInnen(e) {
    const o = dienstLage(e); if (!o) return ''; const nah = e.t === heute() || o.laeuft, dauer = m => m < 60 ? `${m}&nbsp;Min.` : `${Math.floor(m / 60)}:${zwei(m % 60)}&nbsp;Std.`;
    const los = !o.vorbei && o.nun < o.s ? losfahren(e.firma, e.ort, uhrMin(e.tag.von)) : null, notiz = o.vorbei ? null : notizZu(e.firma); let h = '';
    if (los) { const m = los.m + (e.t - heute()) / TAG * 1440, jetzt = o.nun >= m; h += `<p class="hz${jetzt ? ' jetztlos' : ''}"><span><b>${jetzt ? 'Jetzt losfahren' : `Losfahren um ${los.um}&nbsp;Uhr`}</b>${los.fahrt}&nbsp;Min. Fahrt${jetzt ? '' : ` und ${los.puffer}&nbsp;Min. Puffer`}</span>${nah ? `<span>${jetzt ? `noch ${dauer(o.s - o.nun)}` : `in ${dauer(m - o.nun)}`}</span>` : ''}</p>`; }
    if (o.laeuft) { const p = Math.round((o.nun - o.s) / (o.e - o.s) * 100), noch = dauer(o.e - o.nun); h += `<p class="hz"><span><b>Läuft gerade</b>${p}&nbsp;% geschafft</span><span>noch ${noch}</span></p>`; }
    else if (o.vorbei && e.t === heute() && e.art === 'arbeit' && !e.r.fehler) h += '<p class="hz"><span><b>Feierabend</b></span></p>';
    const bereich = e.art === 'plan' && (daten.geplant.find(g => g.id === e.pid) || {}).notiz; if (bereich) h += `<p class="hz"><span><b>Bereich</b>${esc(bereich)}</span></p>`;
    if (notiz) h += `<button type="button" class="hz notiz" data-akt="firma" data-name="${esc(notiz.name)}" aria-label="Notiz zu ${esc(notiz.name)}"><span><b>Notiz</b>${esc(notiz.text)}</span></button>`;
    return h;
  }
  let heuteOffen = null; // Eintrag, dessen Zeilen „heute“ gerade zu sehen sind
  // Der offene Dienst: gleich in Woche und Monat
  function dienstbox(e, mehr = '') {
    const h = heute(), t = e.t, o = dienstLage(e), offen1 = !o || !o.vorbei, adresse = adresseVon(e.firma, e.ort), tel = ((infoZu(e.firma) || {}).tel || '').replace(/[^\d+]/g, ''), z = e.z, km = kmMarke(t, e.firma, e.ort).replace(/^\+ /, ''), zu = e.r.fehler ? 0 : zuschlagEuro(montag(t), (t - montag(t)) / TAG, e.tag);
    const stand = e.art === 'plan' ? t === h && offen1 ? 'steht heute an' : t <= h ? 'noch offen' : 'geplant' : e.r.fehler ? 'unvollständig' : zettelstand(z)[2];
    const wege = offen1 && t >= h - TAG ? [adresse && ['Route', wazeZiel(adresse), true], tel.length > 2 && ['Anrufen', `href="tel:${tel}"`, true]].filter(Boolean) : [], d = z && `data-id="${z.id}"`, aendern = ['Ändern', `data-akt="tagauf" data-t="${t}"${z ? ' ' + d : ''}`];
    let knoepfe;
    if (e.art === 'plan') { const g = `data-id="${e.pid}"`; knoepfe = t > h ? kKnoepfe([...wege, aendern], !!wege.length) : offen1 && wege.length ? kKnoepfe([...wege, aendern]) + kKnoepfe([['So gearbeitet', `data-akt="sogearbeitet" ${g}`], ['Andere Zeit', `data-akt="andereZeit" ${g}`]], false) : kKnoepfe([['So gearbeitet', `data-akt="sogearbeitet" ${g}`], ['Andere Zeit', `data-akt="andereZeit" ${g}`], aendern]); }
    else {
      const oeffne = ['Zettel ansehen', `data-akt="oeffne" ${d}`], schritt = e.r.fehler ? ['Ergänzen', aendern[1]] : erledigt(z) ? oeffne : bereit(z) ? ['Verschicken', `data-akt="kteile" ${d}`] : problem(z) ? ['Zettel ergänzen', `data-akt="oeffne" ${d}`] : !z.sigM ? z.sigK ? ['Unterschreiben', `data-akt="zich" ${d}`] : ['Woche fertig', `data-akt="wochefertig" ${d}`] : !z.sigK ? ['Unterschrift holen', `data-akt="zkunde" ${d}`] : oeffne;
      knoepfe = (wege.length ? kKnoepfe(wege, false) : '') + kKnoepfe([schritt, e.r.fehler || erledigt(z) && z.sigK ? null : z.sigK ? ['Zettel', `data-akt="oeffne" ${d}`] : aendern]);
    }
    const heuteteil = heuteInnen(e); if (Math.abs(t - h) <= TAG) heuteOffen = e;
    return `<div class="ob">${kachelTag(t, e.firma, e.art === 'plan' ? 'p' : '')}<div class="mitte"><p>${[t === h ? 'Heute' : o && o.laeuft ? 'Seit gestern' : '', TAGE[(t - montag(t)) / TAG], e.fest].filter(Boolean).join(', ')}</p><h2 class="name">${esc(e.wer)}</h2></div>${mehr}</div>
      <p class="uw"><b>${e.zeit ? `${esc(e.zeit[0])} bis ${esc(e.zeit[1])}` : esc(e.sonst) || 'Ohne Zeit'}</b><span class="${e.r.fehler ? 'rot' : ''}">${stand}</span></p>${zeitleiste(e)}
      ${kFakten([['Stunden', e.r.fehler ? '–' : std(e.min)], ['Pause', e.pause ? e.pause + '&nbsp;Min.' : 'keine'], km && ['Weg', km.replace(' km', '&nbsp;km')], zu && ['Zuschlag', euro(zu)]])}
      <div class="heuteteil"${heuteOffen === e ? ' id="gruss" aria-label="Heute"' : ''}>${heuteteil}</div>${knoepfe}`;
  }
  // Kleiner Kasten für einen Dienst
  function dienstklein(e, seite = 'dienstauf') {
    const t = e.t, h = heute(), n = TAGE[(t - montag(t)) / TAG], alt = e.art === 'plan' && t < h, km = istDienst(e) ? kmMarke(t, e.firma, e.ort).replace(/^\+ /, '') : '', wert = istDienst(e) && (e.r.fehler || e.r.ohne) ? '–' : std(e.min || 0), zeit = e.zeit ? `${esc(e.zeit[0])} bis ${esc(e.zeit[1])}` : e.sonst ? esc(e.sonst) : e.art === 'nach' ? 'aus der Lohnabrechnung' : '';
    const wort = [n + ' ' + kurz(t), t === h && 'heute', e.fest, e.wer, e.art === 'plan' && (alt ? 'noch offen' : 'geplant'), istDienst(e) && e.r.fehler && 'unvollständig', zeit, e.pause && e.pause + ' Minuten Pause', wert !== '–' && wert + ' Stunden'].filter(Boolean).join(', ');
    return `<button type="button" class="ka zd dz t-${e.art}" data-kk="${e.key}" data-akt="${istDienst(e) ? seite : 'tagauf'}" data-t="${t}" data-k="${e.key}"${e.id ? ` data-id="${e.id}"` : ''} aria-expanded="false" aria-label="${wort}">${kachelTag(t, e.firma, e.art === 'plan' ? 'p' : e.art === 'nach' ? 'grau' : '')}<span class="mitte"><b class="fz-name">${esc(e.wer)}</b><span class="fz-unten">${istDienst(e) && e.r.fehler ? '<span class="B-rot stark">Unvollständig</span>' : zeit}</span></span><span class="nb">${alt ? 'noch<br>offen' : [e.pause && e.pause + '&nbsp;Min.', km && km.replace(' km', '&nbsp;km').replace('Strecke fehlt', '')].filter(Boolean).join('<br>')}</span><b class="st">${wert}</b></button>`;
  }
  // Alles der Woche der Reihe nach; Tage ohne Dienst stehen klein nebeneinander
  function wochenkarten() {
    const h = heute(), l = ALLE7.flatMap(i => tageszeilen(woche + i * TAG)), gestern = woche === h ? tageszeilen(h - TAG).filter(e => istDienst(e) && (dienstLage(e) || {}).laeuft) : []; l.unshift(...gestern);
    const d = l.filter(istDienst), an = d.find(e => e.key === dienstAuf) || d.find(e => (dienstLage(e) || {}).laeuft) || d.find(e => e.t === h) || (woche === montag(h) ? d.find(e => e.t > h) || d[d.length - 1] : d[0]);
    let aus = '', klein = []; const zu = () => { if (klein.length) aus += `<div class="le n${klein.length}">${klein.join('')}</div>`; klein = []; };
    for (const e of l) {
      const n = `${TAGE[(e.t - montag(e.t)) / TAG].slice(0, 2)} ${new Date(e.t).getUTCDate()}`, heutig = e.t === h ? ' heute' : '';
      if (e.art === 'leer') klein.push(`<button type="button" class="ka dz t-leer${heutig}" data-kk="${e.key}" data-akt="tagauf" data-t="${e.t}" aria-label="${tagkurz(e.t)}${heutig && ', heute'}, ${e.wer}, eintragen"><b>${n}</b><span class="ein">Eintragen</span></button>`);
      else if (e.art === 'grund') klein.push(`<button type="button" class="ka dz t-grund${heutig}" data-kk="${e.key}" data-akt="tagauf" data-t="${e.t}" aria-label="${tagkurz(e.t)}${heutig && ', heute'}, ${e.wer}${e.min ? ', ' + std(e.min) + ' Stunden' : ''}"><b>${n}</b><span>${e.g === 'feier' ? 'Fällt aus' : e.g === 'ausgleich' ? 'Ausgleich' : e.g === 'abgelehnt' ? 'Abgelehnt' : e.g === 'ohne' ? 'Kein Einsatz' : e.wer}${e.min ? `, ${std(e.min)}` : ''}</span></button>`);
      else { zu(); aus += e.art === 'fest' ? `<div class="ka festtag" data-kk="${e.key}"><button type="button" class="dz t-fest" data-akt="tagauf" data-t="${e.t}" aria-label="${tagkurz(e.t)}, ${e.wer}, eintragen">${kachelTag(e.t, '', 'grau')}<span class="mitte"><b class="fz-name">${e.wer.replace('nachtstag', 'nachts&shy;tag')}</b><span class="fz-unten ein">Eintragen</span></span></button>${wochenstd() ? `<button type="button" class="k k-weich k-klein" data-akt="feier" data-t="${e.t}" aria-label="Dienst am ${tagkurz(e.t)} fällt wegen des Feiertags aus">Fällt aus</button>` : ''}</div>`
        : e === an ? `<section class="ka of dz-auf" data-kk="${e.key}">${dienstbox(e)}</section>` : dienstklein(e); }
    }
    zu(); return aus;
  }
  // Oben: geschaffte Stunden und der Balken bis zum Ziel
  function wochensumme(ges, planmin, etwas) {
    const s = soll(woche), vorbei = woche + 7 * TAG <= heute(), d = ges - (s || 0), p = x => x / Math.max(s, 1) * 100;
    const rechts = planmin ? `mit geplanten ${std(ges + planmin)}` : s === null || !s ? '' : !etwas && vorbei ? '' : d === 0 ? 'genau erreicht' : d > 0 ? `${std(d)} mehr` : vorbei ? `${std(-d)} weniger` : `noch ${std(-d)}`;
    return `<section class="ka sm" data-kk="sum" aria-label="Diese Woche"><p class="ze"><span><b class="zahl-gross zaehl">${std(ges)}</b> ${s ? `von ${glatt(s)}&nbsp;Stunden` : 'Stunden'}</span>${s && ges >= s && !planmin ? `<span class="geschafft">${rechts || 'geschafft'}</span>` : `<span>${rechts}</span>`}</p>${s ? kBalken([[p(Math.min(ges, s))], [p(Math.max(0, Math.min(planmin, s - ges))), 'p']]) : ''}</section>`;
  }
  const ERKLAERT = { ohne: 'Deine Firma hat keinen Einsatz für dich.', urlaub: 'Du hast bezahlten Urlaub.', krank: 'Du bist krankgemeldet.', abgelehnt: 'Du hast einen Einsatz selbst abgelehnt (Fehltag entschuldigt). Der Tag zählt 0 Stunden und wird vom Lohn abgezogen.', ausgleich: 'Du hast frei, weil du dafür am Wochenende arbeitest. Der Tag zählt 0 Std., dein fester Lohn bleibt gleich.', frei: 'Du hast einfach frei. Der Tag zählt 0 Std., die Stunden gehen also von deinem Stundenkonto ab. Dein fester Lohn bleibt gleich.' };
  const KURZ = { ohne: 'Kein Dienst für dich da.', urlaub: 'Bezahlt frei.', krank: 'Du bist krankgemeldet.', abgelehnt: 'Von dir abgesagt, ohne Lohn. Zählt 0&nbsp;Std.', ausgleich: 'Frei für Arbeit am Wochenende. Zählt 0&nbsp;Std.', frei: 'Du hast einfach frei. Zählt 0&nbsp;Std.', feier: 'Du hättest Dienst gehabt.' };
  const GRUENDE = Object.keys(GRUND).filter(k => k !== 'feier');
  const zaehltText = k => { const w = wochenstd(); return !w || !ZAEHLT.includes(k) ? '' : k === 'ohne' || k === 'feier' ? ` Zählt ${glatt(Math.round(w * 12))}&nbsp;Std.` : ' Zählt wie dein Schnitt.'; };
  const grundzeile = (k, an, akt, mehr = '') => `<button type="button" class="zeile grundzeile${an ? ' gewaehlt' : ''}" data-akt="${akt}" data-k="${k}" ${mehr} aria-pressed="${an}"><span class="rund">${sym(wochensym[k])}</span><span class="mitte"><span class="stark block">${GRUND[k][0]}</span><span class="klein leise block">${KURZ[k]}${zaehltText(k)}</span></span>${an ? sym('Erledigt') : ''}</button>`;
  const grundHilfe = () => { const w = wochenstd(), h = w && glatt(Math.round(w * 12)); return `${GRUENDE.map(k => `<b class="stark">${GRUND[k][0]}:</b> ${ERKLAERT[k]}`).join('</p><p>')}</p><p>${w ? `Kein Einsatz zählt ${h} Std. Urlaub und Krank zählen so viele Stunden, wie du in den 3 Monaten davor im Schnitt pro Arbeitstag gearbeitet hast (Tarif). Fehlen dafür Einträge, zählen sie ${h} Std. Hast du an dem Tag doch etwas gearbeitet, füllt die App nur den Rest auf. ` : ''}Samstag und Sonntag nur eintragen, wenn du da Dienst gehabt hättest. Ein Feiertag kostet keinen Urlaubstag: Mit Urlaub, Krank oder Kein Einsatz zählt er wie ein ausgefallener Dienst.`; };

  // Unternehmen zum Antippen: zuerst die Zettel dieser Woche, dann die zuletzt benutzten
  function bekannteFirmen(mo) {
    const l = [], da = new Set(), nimm = (name, ort) => { name = (name || '').trim(); const s = nk(name); if (name && !da.has(s)) { da.add(s); l.push({ name, ort: (ort || '').trim() }); } };
    for (const z of daten.zettel) if (z.mo === mo) nimm(z.kunde, z.ort);
    for (const z of [...daten.zettel].sort((a, b) => b.mo - a.mo)) nimm(z.kunde, z.ort);
    for (const k of daten.kunden) nimm(k.name, k.ort);
    return l;
  }
  // Streifen mit den sieben Tagen über dem Eintragen
  function tagstreifen(t) {
    const mo = montag(t), h = heute();
    return `<div class="ka str A-tage" data-kk="str" role="group" aria-label="Tag wählen">${ALLE7.map(j => { const x = mo + j * TAG, e = tageszeilen(x)[0]; return `<button type="button" class="kc ohne-u ${x === t ? 'an' : istDienst(e) ? e.art === 'plan' ? 'p' : '' : e.art === 'leer' || e.art === 'fest' ? 'leer' : 'grau'}${x === h ? ' heute' : ''}" ${e.firma ? u(e.firma) : ''} data-akt="tagwahl" data-t="${x}" aria-pressed="${x === t}" aria-label="${TAGE[j]}, ${kurz(x)}"><small>${TAGE[j].slice(0, 2)}</small>${new Date(x).getUTCDate()}</button>`; }).join('')}</div>`;
  }
  const tagLang = t => `${TAGE[(t - montag(t)) / TAG]}, ${new Date(t).getUTCDate()}. ${MONATE[new Date(t).getUTCMonth()]}`;
  // Offener Kasten zum Eintragen: Firma antippen, Zeit antippen, fertig. Darunter alles, was sonst noch an dem Tag war
  function blattLeer() {
    const a = ansicht, t = a.leer; if (!Number.isFinite(t)) return '';
    const mo = montag(t), i = (t - mo) / TAG, h = heute(), g = grundAm(t), fest = feiertag(t), plan = planAm(t), firmen = a.bekannt = bekannteFirmen(mo), kommt = t > h, viele = firmen.length > 5 && !a.alle;
    const schon = daten.zettel.filter(z => z.mo === mo && z.tage[i]), n = nachMin(t), fi = Math.min(a.fi || 0, Math.max(0, firmen.length - 1)), wahl = firmen[fi], zeiten = a.zeiten = wahl ? dienstzeiten({ kunde: wahl.name }) : [];
    const zk = zeiten[a.zk] ? a.zk : zeiten.reduce((x, e, k) => e.zuletzt > zeiten[x].zuletzt ? k : x, 0), zeit = zeiten[zk]; a.fiAn = fi; a.zkAn = zk;
    const woch = daten.zettel.filter(z => z.mo === mo).reduce((x, z) => x + summe(z), 0) + nachWoche(mo) + freiWoche(mo) + (kommt ? offenePlaene().filter(p => montag(p.t) === mo).reduce((x, p) => x + rechne(planTag(p)).min, 0) : 0);
    const planteil = plan.map(p => { const e = tageszeilen(t).find(x => x.pid === p.id); return `<div class="plan-block"><p class="ob">${kachelTag(t, p.kunde, 'p')}<span class="mitte"><b class="name block">${esc(p.kunde)}</b><span class="klein leise">Geplant, ${p.von} bis ${p.bis}, ${std(e.min)}&nbsp;Std.</span></span></p>${kKnoepfe([...(kommt ? [] : [['So gearbeitet', `data-akt="sogearbeitet" data-id="${p.id}"`], ['Andere Zeit', `data-akt="andereZeit" data-id="${p.id}"`]]), ['Entfernen', `data-akt="planweg" data-id="${p.id}" aria-label="Geplanten Dienst am ${datum(t)} entfernen"`]], !kommt)}</div>`; }).join('');
    const eintragen = !firmen.length ? `<div class="wa eins"><button type="button" data-akt="neu" data-i="${i}">Firma eintragen</button></div>`
      : `<p class="fr2" id="wofrage">${schon.length ? 'Noch ein Dienst bei' : kommt ? 'Wo arbeitest du?' : 'Wo hast du gearbeitet?'}</p><div class="wa" role="group" aria-labelledby="wofrage">${(viele ? firmen.slice(0, Math.max(4, fi + 1)) : firmen).map((k, j) => `<button type="button" class="ohne-u" ${u(k.name)} data-akt="wofirma" data-i="${j}" aria-pressed="${j === fi}"><i></i><span class="name">${esc(k.name)}</span></button>`).join('')}${viele ? `<button type="button" data-akt="firmenalle">Alle ${firmen.length} Firmen</button>` : ''}<button type="button" data-akt="neu" data-i="${i}">Andere Firma</button></div>
        <p class="fr2" id="wannfrage">Wann?</p><div class="wa mi" role="group" aria-labelledby="wannfrage">${zeiten.map((e, k) => `<button type="button" data-akt="wozeit" data-k="${k}" aria-pressed="${k === zk}" aria-label="${e.von} bis ${e.bis} Uhr, ${std(e.min)} Stunden">${e.von} bis ${e.bis}</button>`).join('')}<button type="button" ${kommt ? `data-akt="planen" data-t="${t}" data-i="${fi}"` : `data-akt="gearbeitetbei" data-i="${fi}"`}>${zeiten.length ? 'Andere Zeit' : 'Zeit eingeben'}</button></div>
        ${zeit ? `<p class="er" aria-live="polite"><b>${std(zeit.min)} Stunden</b>${g ? '' : `, damit ${std(woch + zeit.min)} in dieser Woche`}</p>${kKnoepfe(kommt ? [['Dienst planen', 'data-akt="woplan"'], ['Als Stunden eintragen', 'data-akt="woja"']] : [['Dienst eintragen', 'data-akt="woja"'], t === h && ['Nur planen', 'data-akt="woplan"']])}` : kommt ? kKnoepfe([['Zeiten als Stunden eintragen', `data-akt="gearbeitetbei" data-i="${fi}"`]], false) : ''}`;
    const gruende = `${erklaer('Nicht gearbeitet', grundHilfe(), 'eng', 'h3')}<div class="wa d3 gruende" role="group" aria-label="Grund">${[...(fest && (g === 'feier' || !schon.length && !n) ? ['feier'] : []), ...GRUENDE].map(k => `<button type="button" data-akt="taggrund" data-t="${t}" data-k="${k}" aria-pressed="${g === k}">${k === 'feier' ? 'Fällt wegen Feiertag aus' : GRUND[k][0]}</button>`).join('')}</div>${wochenstd() ? '' : hinweis('gelb', 'Ansehen', 'Trag noch deine Stunden pro Woche ein, damit die App freie Tage mitzählen kann.', '<button type="button" class="k k-klein" data-akt="lohn">Jetzt eintragen</button>')}<div class="wa eins"><button type="button" data-akt="zeitraum" data-t="${t}">Mehrere Tage auf einmal</button></div><p class="klein leise">Auf dem Stundenzettel steht davon nichts.</p>`;
    return `${tagstreifen(t)}<section class="ka of tagblatt drin" id="tagblatt" data-kk="tag" aria-label="${TAGE[i]}, ${kurz(t)}"><div class="ob"><div class="mitte"><p>${[t === h ? 'Heute eintragen' : 'Eintragen', fest].filter(Boolean).join(', ')}</p><h2>${tagLang(t)}</h2></div><button type="button" class="zuk" data-akt="blattzu">Schließen</button></div>
      ${schon.map(z => `<p class="schon">${kz(z.kunde)}<span class="mitte">${esc(z.kunde.trim()) || 'Ohne Namen'}</span><b class="stark">${std(rechne(z.tage[i]).min)}&nbsp;Std.</b></p>`).join('')}${n ? `<p class="schon"><span class="mitte">Aus der Abrechnung übernommen</span><b class="stark">${std(n)}&nbsp;Std.</b></p>` : ''}
      ${planteil}${eintragen}${gruende}</section>`;
  }
  /* ---------- Mehrere Tage auf einmal: Urlaub, krank, frei ---------- */
  function zeitraumTage() {
    const a = ansicht, von = Date.parse(a.von), bis = Date.parse(a.bis), l = { tage: [], arbeit: [], fehler: '' };
    if (!Number.isFinite(von) || !Number.isFinite(bis)) l.fehler = 'Bitte beide Tage wählen.'; else if (bis < von) l.fehler = 'Der letzte Tag liegt vor dem ersten.'; else if (bis - von > 92 * TAG) l.fehler = 'Bitte höchstens 3 Monate auf einmal.';
    if (!l.fehler) for (let t = von; t <= bis; t += TAG) { if (!a.we && t - montag(t) > 4 * TAG) continue; if (a.k && (zettelMin(t) || nachMin(t))) l.arbeit.push(t); else if (a.k || grundAm(t)) l.tage.push(t); }
    return l;
  }
  function zeitraumInfo() {
    const l = zeitraumTage(), n = l.tage.length; if (l.fehler) return `<span class="B-rot stark">${l.fehler}</span>`;
    return `<b class="stark">${!n ? 'Kein passender Tag dabei' : n === 1 ? '1 Tag' : n + ' Tage'}</b>${n ? `, ${tagkurz(l.tage[0])}${n > 1 ? ' – ' + tagkurz(l.tage[n - 1]) : ''}` : ''}${l.arbeit.length ? `<br><span class="klein">Mit Stunden und deshalb nicht dabei: ${l.arbeit.map(tagkurz).join(', ')}</span>` : ''}`;
  }
  function vZeitraum() {
    const a = ansicht, tag = (name, k) => `<label class="feld"><span class="feld-name">${name}</span><span class="feld-kasten"><input type="date" data-zr="${k}" value="${a[k]}"></span></label>`;
    return `${kopf('Urlaub, krank, frei', '', 'firmazu', 'Abbrechen')}<div class="blatt-unten"><div class="P-paar">${tag('Erster Tag', 'von')}${tag('Letzter Tag', 'bis')}</div>
      <div class="zeile schalterzeile"><span class="mitte" id="wename">Samstag und Sonntag auch</span><button type="button" class="schalter" role="switch" aria-checked="${!!a.we}" aria-labelledby="wename" data-akt="zrwe"></button></div>
      ${erklaer('Grund', grundHilfe())}<div class="liste gruende" role="group" aria-label="Grund">${GRUENDE.map(k => grundzeile(k, a.k === k, 'zrgrund')).join('')}<button type="button" class="zeile grundzeile${a.k ? '' : ' gewaehlt'}" data-akt="zrgrund" data-k="" aria-pressed="${!a.k}"><span class="rund">${sym('Loeschen')}</span><span class="mitte"><span class="stark block">Eintrag entfernen</span><span class="klein leise block">Die Tage sind danach wieder leer.</span></span>${a.k ? '' : sym('Erledigt')}</button></div></div>
      <div class="fest"><p class="P-info" id="zrinfo" aria-live="polite">${zeitraumInfo()}</p><button type="button" class="k k-voll k-gross" data-akt="zrspeichern">${a.k ? 'Eintragen' : 'Entfernen'}</button></div>`;
  }

  // Auffällige Zeiten der Woche, solange dazu noch ein Zettel offen ist
  function pruefliste() {
    const art = h => /überschneiden/.test(h) ? 'Zeiten überschneiden sich' : /Ruhe/.test(h) ? 'Zu wenig Ruhe' : 'Mehr als 10&nbsp;Stunden';
    const l = TAGE.flatMap((_, i) => {
      const t = woche + i * TAG, offen = daten.zettel.filter(z => z.mo === woche && z.tage[i] && !erledigt(z)); if (!offen.length) return [];
      return [...offen.filter(z => pausenhinweis(z.tage[i])).map(z => ['Zu wenig Pause', (z.kunde.trim() ? `Bei ${z.kunde.trim()}. ` : '') + pausenhinweis(z.tage[i])]), ...zeithinweise(t).map(h => [art(h), h])].map(([name, h]) => hinweis('gelb', 'Ansehen', `<b class="stark">${name}</b><br>${tagkurz(t)}: ${esc(h)}`));
    });
    return l.length ? `<details class="ka klapp" data-kk="pruef" data-auf="pruefen"${auf.pruefen ? ' open' : ''}><summary class="fz"><span class="mitte"><b class="fz-name">Bitte noch einmal ansehen</b><span class="fz-unten">Nur Hinweise, du kannst trotzdem alles verschicken</span></span><b class="fz-wert">${l.length}</b></summary><div class="stapel">${l.join('')}</div></details>` : '';
  }

  // Stand eines Zettels: drei Schritte (eingetragen, unterschrieben, verschickt) und ein Wort
  function marke(z) {
    const n = z.geteilt || z.abgegeben ? 3 : bereit(z) ? 2 : z.tage.some(Boolean) && !problem(z) ? 1 : 0;
    const [text, ton, zeichen] = z.geteilt ? ['Fertig', 'gruen', 'Erledigt'] : z.abgegeben ? ['Abgegeben', 'gruen', 'Erledigt'] : bereit(z) ? ['PDF verschicken', '', 'Verschicken'] : problem(z) ? ['Unvollständig', 'gelb', 'Ansehen'] : ['Unterschrift fehlt', 'gelb', 'Unterschrift'];
    return `<span class="stand"><span class="schritte" aria-hidden="true">${[0, 1, 2].map(k => `<i class="${k < n ? 'da' : k === n ? 'dran' : ''}"></i>`).join('')}</span><span class="marke ${ton}">${sym(zeichen, 18)}${text}</span></span>`;
  }
  // Was fehlt noch? (kurz, für Listen)
  function fehlt(z) {
    if (bereit(z)) return 'PDF noch nicht gesichert';
    if (problem(z)) return 'noch nicht vollständig';
    return !z.sigK ? 'Unterschrift vom Kunden fehlt' : 'deine Unterschrift fehlt';
  }
  function schritte(z) {
    const liste = [
      [!problem(z), 'Kunde und Zeiten eingetragen', 'Kunde und Zeiten fehlen noch'],
      [!!z.sigM, 'Von dir unterschrieben', 'Deine Unterschrift fehlt noch'],
      [!!z.sigK, 'Vom Kunden unterschrieben', 'Unterschrift des Kunden fehlt noch'],
      [z.geteilt, 'PDF gesichert oder verschickt', 'PDF noch nicht gesichert oder verschickt']];
    return `<ul class="standliste" aria-label="Stand">${liste.map(([ok, ja, nein]) => `<li class="D-schritt"><span class="D-punkt${ok ? '' : ' offen'}">${ok ? sym('Erledigt', 18) : ''}</span><span${ok ? '' : ' class="stark"'}>${ok ? ja : nein}</span></li>`).join('')}</ul>`;
  }

  const istIOS = /iPhone|iPad/.test(navigator.userAgent);
  const alsApp = navigator.standalone || matchMedia('(display-mode: standalone)').matches;

  // Kopf der blauen Tafel: Titel links, Pfeile rechts
  const gross = m => `<p class="gross">${std(m)}<small>Std.</small></p>`;
  // Leere Seite: Bild (siehe BILDER), Titel, Satz, Knopf
  const leer = (titel, text = '', knopf = '', art = '') => `<div class="leer">${BILDER[art || 'zettel']}<h2 class="titel">${titel}</h2>${text ? `<p class="leise">${text}</p>` : ''}${knopf}</div>`;

  // Ein Zettel in der Woche: Stand und immer genau ein nächster Schritt, alles andere steckt hinter „…“
  function zettelreihe(z) {
    const p = problem(z), [ton, zeichen, text] = zettelstand(z), knopf = (akt, wort) => `<button type="button" class="k k-weich k-klein" data-akt="${akt}" data-id="${z.id}">${wort}</button>`;
    const schritt = erledigt(z) ? '' : bereit(z) ? knopf('kteile', 'Verschicken') : p ? knopf('oeffne', 'Ergänzen') : !z.sigM ? z.sigK ? knopf('zich', 'Unterschreiben') : knopf('wochefertig', 'Woche fertig') : !z.sigK ? knopf('zkunde', 'Kunde unterschreibt') : knopf('oeffne', 'Öffnen');
    return `<div class="zreihe"><button type="button" class="zettelkarte" data-akt="oeffne" data-id="${z.id}">${kz(z.kunde)}<span class="mitte"><span class="stark block name">${esc(z.kunde.trim()) || 'Ohne Namen'}</span><span class="klein block"><span>${std(summe(z))}&nbsp;Std.</span> · <span class="U-stand ${ton}">${text}</span></span></span></button>${schritt}<button type="button" class="k k-symbol mehr" data-akt="kmenue" data-id="${z.id}" aria-label="Mehr zu ${esc(z.kunde.trim()) || 'diesem Zettel'}">${sym('Mehr')}</button></div>`;
  }
  function vWoche() {
    const w = kw(woche), jetzt = woche === montag(heute()), liste = daten.zettel.filter(z => z.mo === woche), fertig = liste.filter(bereit); heuteOffen = null;
    const alt = daten.zettel.filter(z => !erledigt(z) && z.mo < montag(heute()) && z.mo !== woche && (z.kunde.trim() || z.tage.some(Boolean))).sort((x, y) => x.mo - y.mo);
    const eingerichtet = vorlage() && daten.name && daten.sig, min = liste.reduce((s, z) => s + summe(z), 0) + nachWoche(woche), ges = min + freiWoche(woche);
    const planmin = offenePlaene().filter(g => montag(g.t) === woche).reduce((x, g) => x + rechne(planTag(g)).min, 0), etwas = liste.length || nachWoche(woche) || ALLE7.some(i => grundAm(woche + i * TAG));
    const d1 = new Date(woche), d2 = new Date(woche + 6 * TAG), spanne = `${d1.getUTCDate()}.${d1.getUTCMonth() === d2.getUTCMonth() ? '' : ' ' + MONATE[d1.getUTCMonth()]} bis ${d2.getUTCDate()}. ${MONATE[d2.getUTCMonth()]}`;
    const kopfW = kopfPfeile('Woche&nbsp;' + w.nr, spanne + (d2.getUTCFullYear() === new Date(heute()).getUTCFullYear() ? '' : ' ' + d2.getUTCFullYear()), ['zurueck', 'Vorige Woche'], ['vor', 'Nächste Woche'], jetzt ? '' : '<button type="button" class="k-mehr" data-akt="jetzt">Heute</button>', ['woche', ISO(woche)]), summeW = wochensumme(ges, planmin, etwas);
    const blattW = ansicht.id !== undefined ? blattTag(zettel()) : blattLeer();
    if (blattW) return `${kopfW}<div class="seite woche eng">${summeW}${blattW}</div>`;
    return `${kopfW}<div class="seite woche">
      ${istIOS && !alsApp ? hinweis('gelb', 'Info', 'Lege die App zuerst auf den Home-Bildschirm: unten auf „Teilen“ und dann auf „Zum Home-Bildschirm“ tippen. Richte sie erst danach ein, denn die Daten aus Safari werden nicht übernommen.') : ''}
      ${eingerichtet ? '' : aufgabe('rot', 'Dringend', 'App einrichten', 'Vorlage, Name und Unterschrift fehlen noch.', 'data-akt="einrichten"').replace(/^<li/, '<div').replace(/li>$/, 'div>')}${summeW}<div class="tafel">${wochenkarten()}</div>
      ${nachWoche(woche) ? `<div class="ka fz uebernommen"><span class="mitte"><b class="fz-name">Aus der Abrechnung</b><span class="fz-unten">${ALLE7.filter(i => nachMin(woche + i * TAG)).map(i => `${TAGE[i].slice(0, 2)} ${std(nachMin(woche + i * TAG))}`).join(', ')}&nbsp;Std.</span></span><button type="button" class="k k-leer k-klein" data-akt="nachweg">Entfernen</button></div>` : ''}
      ${zuErledigen(alt, eingerichtet)}${pruefliste()}
      <div class="zw"><button type="button" class="ka" data-akt="zeitraum"><b>Mehrere Tage</b>Urlaub, krank, frei</button><button type="button" class="ka" data-akt="dienstplan"><b>Plan einlesen</b>Foto oder Nachricht</button>${offenePlaene().length ? '<button type="button" class="ka" data-akt="kalender"><b>In den Kalender</b>Geplante Dienste</button>' : ''}</div>
      ${abschnitt('Stundenzettel', '<button type="button" class="k k-leer k-klein" data-akt="neu">Neuer Zettel</button>')}${liste.length ? `<div class="liste ka">${liste.map(wischkarte).join('')}</div>${fertig.length > 1 ? `<div class="doppelt"><button type="button" class="k k-weich" data-akt="allevorschau">Vorher ansehen</button><button type="button" class="k k-voll" data-akt="alle">${fertig.length} PDFs verschicken</button></div>` : ''}` : '<p class="leise zettelleer">In dieser Woche gibt es noch keinen. Er entsteht von selbst, wenn du einen Dienst einträgst.</p>'}
      ${jetzt ? kmReihe() : ''}</div>`;
  }
  const wochenraum = z => `${kurz(z.mo)} – ${datum(z.mo + 6 * TAG)}`;

  // Was fehlt, damit der Kunde unterschreiben kann? Liste aus HTML-Zeilen; ein noch ganz leerer Zettel gilt nicht als Fehler.
  function zettelLuecken(z) {
    const l = [];
    if (!z.kunde.trim()) l.push(`<label class="luecke" for="zkunde">Name des Kunden${sym('Weiter', 22)}</label>`);
    z.tage.forEach((t, i) => {
      const f = t && rechne(t).fehler && fehlerText(t); if (!f) return;
      l.push(`<button type="button" class="luecke" data-akt="tag" data-i="${i}">${/fehlt$|fehlen$/.test(f[0]) ? f[0].replace(/ fehl(t|en)$/, '') : f[0]} am ${TAGE[i].slice(0, 2)}, ${datum(z.mo + i * TAG)}${sym('Weiter', 22)}</button>`);
    });
    return l;
  }
  const lueckenKasten = z => { const l = zettelLuecken(z); return l.length ? hinweis('rot', 'Dringend', `<b class="stark">${l.length === 1 ? 'Noch 1 Angabe fehlt' : `Noch ${l.length} Angaben fehlen`}</b>`, `<p>Danach kann der Kunde unterschreiben.</p><ul>${l.map(x => `<li>${x}</li>`).join('')}</ul>`) : ''; };
  const kundenfelder = (z, name = 'Name des Kunden') => `<div class="feldgruppe kundenfelder"><div class="feld"><label><span class="feld-name">${name}</span><span class="feld-kasten"><input type="text" id="zkunde" data-feld="kunde" value="${esc(z.kunde)}" placeholder="Zum Beispiel Haus Sonnenblick" autocomplete="off"></span></label><p class="feld-hinweis rot kundefehlt">${sym('Dringend', 20)}<span>Trag ein, wo du gearbeitet hast.</span></p></div>
      <div class="feld"><label><span class="feld-name">Einsatzort (steht auf dem Stundenzettel)</span><span class="feld-kasten"><input type="text" data-feld="ort" value="${esc(z.ort)}" placeholder="Zum Beispiel Musterstadt" autocomplete="off"></span></label></div></div>`;
  const kundenzeile = z => `${z.kunde.trim() ? `<span id="zkz">${kz(z.kunde, 48)}</span>` : `<span id="zkz"><span class="rund hausrund">${sym('Unternehmen', 24)}</span></span>`}<span class="mitte"><span class="titel" id="zname" role="heading" aria-level="2">${esc(z.kunde.trim()) || 'Kunde fehlt'}</span><span class="klein leise" id="zort">${esc(z.ort)}</span></span>`;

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
  const lohnDa = () => !!(zahl(daten.lohn.basis) || zahl(daten.lohn.stunde));
  // Fehler eines Tages als [kurz, Erklärung]; der Wortlaut der Rechnung bleibt, wo er schon alles sagt
  function fehlerText(t) {
    const f = rechne(t).fehler; if (!f) return null;
    if (!t.von && !t.bis) return ['Arbeitszeit fehlt', f];
    if (!t.bis) return ['Ende fehlt', 'Trag ein, wann du fertig warst. Sonst zählt der Tag nicht.'];
    if (!t.von) return ['Beginn fehlt', 'Trag ein, wann du angefangen hast. Sonst zählt der Tag nicht.'];
    if (/fehlt eine Uhrzeit/.test(f)) { const p = t.p.find(p => !p[0] !== !p[1]); return [(p && p[0] ? 'Ende' : 'Beginn') + ' der Pause fehlt', 'Trag es ein oder entferne die Pause.']; }
    return [/gleich/.test(f) ? 'Beginn und Ende gleich' : /überschneiden/.test(f) ? 'Pausen überschneiden sich' : 'Pause passt nicht', f];
  }
  const fehlerKasten = t => { const f = fehlerText(t); return f ? /^Bitte /.test(f[1]) ? `<span class="klein leise">${f[1]}</span>` : hinweis('rot', 'Dringend', `<b class="stark">${f[0]}</b>`, `<p>${f[1]}</p>`) : ''; };
  // Hinweise eines Tages: je Hinweis eine gelbe Fläche mit kurzer Überschrift, darunter der volle Satz
  const HINWEISNAME = [[/^Dieser Tag ist schon belegt/, 'Schon belegt'], [/^Bei mehr als/, 'Zu wenig Pause'], [/Arbeit an einem Tag/, 'Mehr als 10&nbsp;Stunden'], [/überschneiden sich/, 'Zeiten überschneiden sich'], [/Std\. Ruhe/, 'Zu wenig Ruhe'], [/^An diesem Tag ist „/, 'Nicht gearbeitet?']];
  const hinweisKaesten = (z, i) => tageshinweis(z, i).split('\n').filter(Boolean).map(h => hinweis('gelb', 'Ansehen', `<b class="stark">${(HINWEISNAME.find(x => x[0].test(h)) || [0, 'Bitte ansehen'])[1]}</b>`, `<p>${esc(h)}</p>`)).join('');
  const GRUNDSYM = { feier: 'Feiertag', ohne: 'Kein-Einsatz', urlaub: 'Urlaub', krank: 'Krank', abgelehnt: 'Abgelehnt', ausgleich: 'Ausgleich', frei: 'Frei' };
  const tagMarke = (z, t, i) => { const tag = z.mo + i * TAG, ok = t && !rechne(t).fehler; return `<span class="B-tag${tag === heute() ? ' heute' : ''}${i === 6 || feiertag(tag) ? ' fest' : ''}${ok && !u(z.kunde) ? ' ohne' : ''}" ${ok ? u(z.kunde) : ''}><b>${TAGE[i].slice(0, 2)}</b><span>${kurz(tag)}</span></span>`; };
  // Der Zettel als Tabelle: Tag, von, bis, Pause, Stunden. Solange der Kunde nicht unterschrieben hat, öffnet Antippen den Tag
  function tagZeile(z, t, i) {
    const fest = !!z.sigK, offenHier = t && offen === i, r = t && rechne(t), tag = z.mo + i * TAG, g = grundAm(tag), f = t && fehlerText(t), n = `${TAGE[i].slice(0, 2)}&nbsp;${new Date(tag).getUTCDate()}.`;
    const belegt = fest ? [] : daten.zettel.filter(x => x !== z && x.mo === z.mo && x.tage[i]), wer = x => esc(x.kunde.trim()) || 'anderer Zettel', zeiten = x => { const b = x.tage[i]; return b.von && b.bis ? `${esc(b.von)} bis ${esc(b.bis)}` : ''; };
    const wann = [tag === heute() ? 'heute' : '', feiertag(tag) || ''].filter(Boolean).join(', '), grund = g && !fest ? `${GRUND[g][0]}` : ''; let mitte, unten = [];
    if (t) {
      const zu = fest ? '' : zuschlagText(zuschlagEuro(z.mo, i, t)).replace('+ ', '');
      mitte = f ? `<em class="B-rot stark">${f[0]}${t.von || t.bis ? `, ${t.von ? 'ab ' + esc(t.von) : 'bis ' + esc(t.bis)}` : ''}</em>` : r.ohne ? `<em>${esc(t.sonst)}</em>` : `<span>${esc(t.von)}</span><span>${esc(t.bis)}</span><span>${pauseMin(r) || '–'}</span><b${offenHier ? '' : ` id="std${i}"`}>${std(r.min)}</b>`;
      const pausen = r.ohne ? '' : t.p.filter(x => x[0] && x[1]).map(x => `${esc(x[0])} bis ${esc(x[1])}`).join(' und ');
      unten = [wann, pausen && 'Pause ' + pausen, !r.ohne && t.sonst && esc(t.sonst), r.bis > 1440 && 'bis ' + TAGE[(i + 1) % 7], zu && `<span${offenHier ? '' : ` id="zuschlag${i}"`}>${zu}</span>`, r.min && !fest ? kmMarke(tag, z.kunde, z.ort).replace(/^\+ /, '').replace(/ /g, '&nbsp;') : '', !fest && pausenhinweis(t) && '<span class="B-gelb stark">zu wenig Pause</span>', ...belegt.map(x => `<span class="B-gelb">auch belegt: ${wer(x)}${zeiten(x) ? ' ' + zeiten(x) : ''}</span>`), grund && grund + ' eingetragen'];
    } else if (belegt.length) { mitte = `<em>belegt, ${belegt.map(x => wer(x) + (zeiten(x) ? `, ${zeiten(x)}` : '')).join('; ')}</em>`; unten = [wann, grund]; }
    else { mitte = fest ? '<em></em>' : `<em class="${g ? '' : 'ein'}">${g ? grund : 'Eintragen'}</em>`; unten = [wann]; }
    unten = unten.filter(Boolean); const innen = `<span class="r-tag">${n}</span>${mitte}${unten.length ? `<span class="r-unten">${unten.join(', ')}</span>` : ''}`;
    return fest ? `<div class="r">${innen}</div>` : `<button type="button" class="r tagzeile" data-akt="tag" data-i="${i}" aria-expanded="${!!offenHier}" aria-label="${tagkurz(tag)}${t && !f && !r.ohne ? `, ${esc(t.von)} bis ${esc(t.bis)}, ${std(r.min)} Stunden, ändern` : ', eintragen'}">${innen}</button>`;
  }
  const zetteltabelle = z => `<div class="ka bl" data-kk="blatt"><div class="r ko" aria-hidden="true"><span>Tag</span><span>Von</span><span>Bis</span><span>Pause</span><span>Std.</span></div>${z.tage.map((t, i) => tagZeile(z, t, i)).join('')}<div class="r su2"><span>Zusammen</span><b id="gesamt">${std(summe(z))} Std.</b></div></div>`;
  // Der offene Kasten unter der Tabelle: Was fehlt noch, beide Unterschriften, der nächste Schritt
  function zettelBox(z) {
    const n = zettelLuecken(z).length, p = problem(z), titel = z.geteilt ? 'Fertig und verschickt' : z.abgegeben ? 'Abgegeben' : z.sigK && z.sigM ? 'Fertig unterschrieben' : z.sigK ? 'Deine Unterschrift fehlt' : !z.kunde.trim() ? 'Kunde fehlt noch' : p ? 'Noch nicht fertig' : !z.sigM ? 'Woche hier fertig?' : 'Der Kunde fehlt noch';
    const satz = z.geteilt ? 'Die Unterschrift des Kunden steht nur noch im PDF, nicht mehr in der App.' : z.abgegeben ? 'Du hast diesen Zettel schon abgegeben. Die Zeiten kannst du weiter ändern.' : n ? `Es ${n === 1 ? 'fehlt noch 1 Angabe' : `fehlen noch ${n} Angaben`}. Danach kann der Kunde unterschreiben.` : p && !z.sigK ? 'Trag zuerst einen Tag ein.' : !z.sigM && !z.sigK ? 'Dann unterschreibst du mit einem Tipp, und der Kunde prüft deine Stunden und unterschreibt.' : '';
    const strich = (s, k, wer) => `<div><span>${s && s.s ? `<canvas data-sig="${k}" aria-hidden="true"></canvas>` : s ? 'Fertig' : ''}</span>${wer}${s ? `<small>${s.datum}</small>` : ''}</div>`;
    const knoepfe = z.sigK ? z.geteilt ? kKnoepfe([['Zur Woche', 'data-akt="woche"'], ['Ändern', 'data-akt="aendern"']]) : z.sigM ? kKnoepfe([['Verschicken', 'data-akt="teile"'], ['PDF ansehen', 'data-akt="vorschau"']]) + kKnoepfe([['Zeiten ändern', 'data-akt="aendern"']], false) : kKnoepfe([['Unterschreiben', 'data-akt="ichrein"'], ['Ändern', 'data-akt="aendern"']])
      : z.abgegeben ? kKnoepfe([['Doch noch unterschreiben lassen', 'data-akt="nichtabgegeben"']], false)
      : kKnoepfe([z.sigM ? ['Kunden unterschreiben lassen', 'data-akt="kunde"'] : ['Woche fertig', `data-akt="wochefertig" data-id="${z.id}"`]]) + kKnoepfe([['PDF ansehen', 'data-akt="vorschau"'], ['Mehr', 'data-akt="zettelmehr"']], false);
    return `<h2>${titel}</h2>${satz ? `<p class="lb">${satz}</p>` : ''}${z.abgegeben && !z.sigM && !z.sigK ? '' : `<div class="un sigliste">${strich(z.sigM, 'm', 'Du')}${strich(z.sigK, 'k', 'Kunde')}</div>`}${knoepfe}${z.sigK ? '<p class="lb nachsatz">Nach dem Ändern müsst ihr beide noch einmal unterschreiben.</p>' : ''}`;
  }

  function vZettel() {
    const z = zettel(), w = kw(z.mo), woher = sym('Zurueck', 22) + 'Woche&nbsp;' + w.nr, da = !!z.kunde.trim();
    const weg = `<button type="button" class="kopfrot" data-akt="loeschen">Löschen</button>`, adr = adresseVon(z.kunde, z.ort), tel = ((infoZu(z.kunde.trim()) || {}).tel || '').replace(/[^\d+]/g, '');
    const wege = da ? `<div class="zw">${adr ? `<a class="ka" ${wazeZiel(adr)}><b>Route</b><span class="zeilen1">${esc(adr)}</span></a>` : ''}${adr && tel.length > 2 ? `<a class="ka" href="tel:${tel}"><b>Anrufen</b><span class="zeilen1">${esc(z.kunde.trim())}</span></a>` : ''}<button type="button" class="ka" data-akt="firma"><b>Firma</b><span class="zeilen1">${adr && tel.length > 2 ? 'Notizen und Zettel' : 'Adresse und Telefon'}</span></button></div>` : '';
    if (z.sigK) return kopf('Stundenzettel', weg, 'woche', woher) + `<div class="seite zettel"><section class="ka wer"><div class="kundekopf">${kundenzeile(z)}<span class="leise raum">${wochenraum(z)}</span></div></section>${zetteltabelle(z)}<section class="ka of" data-kk="stand" id="zfuss">${zettelBox(z)}</section>${wege}</div>`;

    const namen = new Set(), bekannt = [...daten.kunden, ...daten.zettel.filter(a => a !== z && a.kunde.trim()).map(a => ({ name: a.kunde.trim(), ort: a.ort.trim() }))]
      .filter(k => { const s = k.name + '|' + k.ort; return !namen.has(s) && namen.add(s); });
    ansicht.bekannt = bekannt; const voll = z.tage.filter(Boolean);
    // Noch ganz leer: erst fragen, wo gearbeitet wurde
    if (!da && !voll.length && !ansicht.angelegt) return kopf('Neuer Zettel', weg, 'woche', woher) + `<div class="seite zettel"><section class="ka of" data-kk="neu"><p class="lb">Woche ${w.nr}, ${wochenraum(z)}</p><h2>Wo hast du gearbeitet?</h2>${bekannt.length ? `<div class="wa mitort">${bekannt.slice(0, 12).map((k, i) => `<button type="button" class="ohne-u" ${u(k.name)} data-akt="nimm" data-i="${i}"><i></i><span class="name">${esc(k.name)}${k.ort ? `<small>${esc(k.ort)}</small>` : ''}</span></button>`).join('')}</div><p class="fr2">Oder eine andere Firma</p>` : ''}${kundenfelder(z, 'Name')}${kKnoepfe([['Zettel anlegen', 'data-akt="anlegen"']])}</section></div>`;
    return kopf(da ? 'Stundenzettel' : 'Neuer Zettel', weg, 'woche', woher) + `<div class="seite zettel">${da ? `<details class="ka wer kundeauf" data-auf="kunde${z.id}"${auf['kunde' + z.id] ? ' open' : ''}><summary>${kundenzeile(z)}<span class="ein">Ändern</span></summary>${kundenfelder(z)}</details>` : `<section class="ka wer kundeauf"><div class="kundekopf">${kundenzeile(z)}</div>${bekannt.length ? `<div class="wahlreihe" role="group" aria-label="Deine Firmen">${bekannt.slice(0, 12).map((k, i) => `<button type="button" class="wahl" data-akt="nimm" data-i="${i}">${esc(k.name)}${bekannt.filter(x => x.name === k.name).length > 1 && k.ort ? ', ' + esc(k.ort) : ''}</button>`).join('')}</div>` : ''}${kundenfelder(z)}</section>`}
      <div id="zfehlt">${lueckenKasten(z)}</div>${zetteltabelle(z)}<section class="ka of" data-kk="stand" id="zfuss">${zettelBox(z)}</section>${wege}</div>${blattTag(z)}`;
  }

  // Zettel desselben Unternehmens in derselben Woche, die der Kunde zusammen mit z unterschreibt (z zuerst)
  const geschwister = z => [z, ...daten.zettel.filter(x => x !== z && x.mo === z.mo && nk(x.kunde) === nk(z.kunde) && nk(x.ort) === nk(z.ort) && !x.sigK && !erledigt(x) && x.tage.some(Boolean))];
  const dabei = () => (ansicht.ids || [ansicht.id]).map(id => daten.zettel.find(z => z.id === id)).filter(Boolean);

  // Kundenansicht: ein Blatt mit Tabelle, je Dienst eine Zeile mit Zeit, Pausen und Stunden. Danach kommt die Unterschrift
  function vPruefen() {
    const z = zettel(), alle = dabei(), l = alle.flatMap(x => x.tage.map((t, i) => t && { t, i, r: rechne(t) }).filter(Boolean)).sort((x, y) => x.i - y.i || (x.r.von || 0) - (y.r.von || 0)), spanne = x => `<span class="spanne">${esc(x[0])}&nbsp;– ${esc(x[1])}</span>`;
    const zeile = ({ t, i, r }) => {
      const tag = `<th scope="row">${TAGE[i].slice(0, 2)} <span class="spanne">${kurz(z.mo + i * TAG)}</span></th>`; if (r.ohne) return `<tr>${tag}<td colspan="3" class="pr-text">${esc(t.sonst)}</td></tr>`;
      const unten = [r.bis > 1440 && 'Ende am ' + TAGE[(i + 1) % 7], t.sonst && esc(t.sonst)].filter(Boolean).join(', ');
      return `<tr${unten ? ' class="mitunten"' : ''}>${tag}<td>${spanne([t.von, t.bis])}</td><td>${t.p.filter(x => x[0] && x[1]).map(spanne).join('<br>') || 'keine'}</td><td><b>${std(r.min)}</b></td></tr>${unten ? `<tr class="pr-unten"><td></td><td colspan="3">${unten}</td></tr>` : ''}`;
    };
    return kopf('Bitte prüfen', '', 'abbruch') + `<div class="pruefseite pr"><article class="ka"><p>Stundenzettel Woche ${kw(z.mo).nr}, ${wochenraum(z)}</p><h2>${esc(z.kunde)}</h2>${z.ort ? `<p>${esc(z.ort)}</p>` : ''}<p>Mitarbeiter: <b>${esc(daten.name)}</b></p>
      <table><thead><tr><th scope="col">Tag</th><th scope="col">Zeit</th><th scope="col">Pause</th><th scope="col">Std.</th></tr></thead><tbody>${l.map(zeile).join('')}</tbody></table>
      <p class="pr-summe"><b>Gesamt</b><b>${std(alle.reduce((x, y) => x + summe(y), 0))}&nbsp;Std.</b></p><p class="recht">${RECHT}</p></article>
      <p class="klein leise">${alle.length > 1 ? `Die Unterschrift gilt für die ${alle.length} Stundenzettel dieser Woche und wird aus der App gelöscht, sobald die PDFs verschickt sind.` : 'Die Unterschrift gilt nur für diesen Stundenzettel und wird aus der App gelöscht, sobald das PDF verschickt ist.'}</p></div>
      <div class="fest auf-feld"><button type="button" class="k k-voll k-gross" data-akt="stift">Jetzt unterschreiben</button></div>`;
  }

  // Ganzer Bildschirm im Querformat. Wird das iPhone hochkant gehalten (oder ist die
  // Drehsperre an), dreht das CSS den Inhalt; siehe „.quer“ und stelle().
  function vStift() {
    const z = ansicht.art === 'stift' && zettel();
    return `<div class="quer"><div class="querblatt"><header class="querkopf"><button type="button" class="stark" data-akt="abbruch">Abbrechen</button><h1>${z ? `${esc(z.kunde)}, KW&nbsp;${kw(z.mo).nr}, ${std(dabei().reduce((x, y) => x + summe(y), 0))}&nbsp;Std.` : 'Deine Unterschrift'}</h1><button type="button" class="k k-klein neuansetzen" data-akt="wisch">${sym('Rueckgaengig', 22)}Neu ansetzen</button></header>
      <div class="pad D-papier"><canvas aria-label="Feld für die Unterschrift"></canvas><span class="kreuz" aria-hidden="true">${sym('Schliessen', 28)}</span><span class="padlinie" aria-hidden="true"></span><span class="padunter leise" aria-hidden="true"><span>Unterschrift</span><span>${datum(heute())}</span></span></div>
      <div class="querfuss"><p class="sagtfeld">${sym('Dringend')}<span class="sagt" role="status">${z ? 'Bitte mit dem Finger auf der Linie unterschreiben.' : 'Unterschreib mit dem Finger auf der Linie.'}</span></p><button type="button" class="k k-voll" data-akt="fertig">${z ? 'Bestätigen' : 'Speichern'}</button></div></div></div>`;
  }

  // Beim Tippen gleich mitziehen, was im Zettel davon abhängt (die Werte selbst schreibt der Eingabe-Teil in 15-start.js, der läuft vorher)
  document.addEventListener('input', e => {
    const d = e.target.dataset, z = ['zettel', 'woche'].includes(ansicht.art) && zettel(); if (!d || !d.feld && d.p === undefined || !z || z.sigK) return;
    const setze = (id, html) => { const x = $(id); if (x) x.innerHTML = html; };
    if (d.tag !== undefined) frischTag(z, +d.tag);
    else if ($('#zname')) { $('#zname').textContent = z.kunde.trim() || 'Kunde fehlt'; $('#zort').textContent = z.ort; setze('#zkz', z.kunde.trim() ? kz(z.kunde, 48) : `<span class="rund hausrund">${sym('Unternehmen', 24)}</span>`); }
    setze('#zfehlt', lueckenKasten(z)); if (ansicht.art === 'zettel') { setze('#zfuss', zettelBox(z)); maleAlle(); }
  });

  const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const euro = b => b.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
  // Fest: jeden Monat gleich viele bezahlte Stunden, der Rest geht aufs Stundenkonto. Sonst: alles, was im Monat zählt.
  // Zuschläge gibt es für wirklich gearbeitete Stunden, und zwar auf den Grundlohn.
  const festerLohn = () => !!wochenstd() && daten.lohn.art !== 'stunden';
  // Mehrarbeitszuschlag (Tarif DGB/GVP § 6.1): 25 % für jede volle Stunde, die mehr als 15 % über der Monatszeit liegt; Urlaub zählt dabei mit
  /* ---------- Netto, geschätzt ---------- */
  // Contribution values per year are in beitragswerte.js; wage tax and Soli come from lohnsteuer.js (official program flow chart).
  // Steuerfrei nach § 3b EStG bis zu diesen Prozent (Grundlohn bis 50 €), beitragsfrei nur bis 25 € Grundlohn
  const SFN = { Sonntagszuschlag: 50, Feiertagszuschlag: 125, Nachtzuschlag: 25 };
  // Firmenwagen, privat genutzt: Listenpreis auf volle 100 € abgerundet, 1 % je Monat (Hybrid die Hälfte, Elektro bis 100.000 € ein Viertel), dazu 0,03 % je km zur ersten Tätigkeitsstätte
  function firmenwagen() {
    const l = daten.lohn, lp = Math.floor((betrag(l.wagen) || 0) / 100) * 100; if (!lp) return 0;
    const teil = l.antrieb === 'e' ? (lp <= 100000 ? .25 : .5) : l.antrieb === 'h' ? .5 : 1;
    return Math.max(0, Math.round(lp * teil * (1 + .03 * (zahl(l.km) || 0))) / 100 - (zahl(l.zuz) || 0));
  }
  function netto(brutto, stfrei, svfrei, jahr) {
    const l = daten.lohn, stkl = +l.stkl, SV = Beitragswerte.forYear(jahr), steuerwerk = window[SV.lohnsteuer]; if (!stkl || !steuerwerk) return null;
    const c = b => Math.round(b * 100 + 1e-6) / 100, wagen = c(firmenwagen()), kinder = Math.min(99, Math.floor(zahl(l.kinder) || 0)), kvz = zahl(l.kvz) ?? SV.kvz;
    const sv = c(Math.max(0, brutto - svfrei + wagen)), st = c(Math.max(0, brutto - stfrei + wagen));
    if (sv <= SV.mini) return { mini: true, werte: SV };
    // Übergangsbereich (Midijob): Beiträge aus einem verringerten Betrag
    const basis = sv < SV.midi ? SV.midi / (SV.midi - SV.mini) * (sv - SV.mini) : sv, kvb = Math.min(basis, SV.bbgKv), pvb = Math.min(basis, SV.bbgPv), rvb = Math.min(basis, SV.bbgRv);
    const pvSatz = SV.pv + (kinder ? -SV.pvJeKind * Math.max(0, Math.min(kinder, 5) - 1) : SV.pvKinderlos);
    const r = steuerwerk.berechne({ LZZ: 2, RE4: Math.round(st * 100), STKL: stkl, ZKF: stkl < 5 ? Math.min(9, zahl(l.kf) || 0) : 0, KVZ: kvz, PVZ: kinder ? 0 : 1, PVA: Math.max(0, Math.min(kinder, 5) - 1), R: l.kirche === 'ja' ? 1 : 0 });
    const ab = [['Lohnsteuer', r.LSTLZZ / 100], ['Solidaritätszuschlag', r.SOLZLZZ / 100], ['Kirchensteuer', l.kirche === 'ja' ? Math.floor(r.BK * SV.kist / 100) / 100 : 0],
      ['Krankenversicherung', c(kvb * (SV.kv + kvz / 2) / 100)], ['Pflegeversicherung', c(pvb * pvSatz / 100)], ['Rentenversicherung', c(rvb * SV.rv / 100)], ['Arbeitslosenversicherung', c(rvb * SV.alv / 100)]].filter(x => x[1]);
    return { werte: SV, wagen, st, midi: sv < SV.midi, kvz, ab, netto: c(brutto - ab.reduce((x, y) => x + y[1], 0)) };
  }
  /* Bausteine von Stundenkonto und Lohn */
  const monatSym = { feier: 'Feiertag', ohne: 'Kein-Einsatz', urlaub: 'Urlaub', krank: 'Krank', abgelehnt: 'Abgelehnt', ausgleich: 'Ausgleich', frei: 'Frei' };
  const moZahl = (wert, einheit, ton = '') => `<p class="mo-zahl ${ton}"><span class="zahl-mittel zaehl">${wert}</span><span class="mo-einheit">${einheit}</span></p>`;
  const moReihe = (links, unten, rechts, summe = false) => `<div class="mo-reihe${summe ? ' summe' : ''}"><dt>${links}${unten ? `<span class="klein leise">${unten}</span>` : ''}</dt><dd>${rechts}</dd></div>`;
  const moKopf = (name, text, oben) => `<div class="mo-schaetzung${oben ? ' oben' : ''}">${erklaer(name, text, oben ? 'oben' : '')}<span class="marke">geschätzt</span></div>`;
  const moKarte = (name, text, knopf = '') => `<div class="karte mo-karte"><p class="stark">${name}</p><p>${text}</p>${knopf}</div>`;
  const moTrenn = t => t.replace('versicherung', '&shy;versicherung').replace('zuschlag', '&shy;zuschlag');
  // Leerer Monat, Stundenkonto oder Lohn ohne Angaben; art: „dienst“ oder „zettel“, flach = Bild links neben dem Text
  function monatsleer(art, name, text, knopf = '', flach = false) {
    const inhalt = art === 'dienst' ? '<rect x="78" y="46" width="38" height="50" rx="14" style="fill:var(--haupt)"/><rect x="124" y="84" width="38" height="62" rx="14" style="fill:none;stroke:var(--haupt);stroke-width:5;stroke-dasharray:9 9"/>'
      : '<g transform="rotate(-6 120 104)"><rect x="82" y="50" width="76" height="100" rx="14" style="fill:var(--haupt)"/><path d="M98 76h44M98 94h44M98 112h26" style="fill:none;stroke:var(--auf-haupt);stroke-width:5;stroke-linecap:round"/></g>';
    const b = `<svg aria-hidden="true" ${flach ? 'width="116" height="103" viewBox="34 14 172 152"' : 'width="240" height="180" viewBox="0 0 240 180"'}><clipPath id="mo-leer"><rect x="34" y="14" width="172" height="152" rx="36"/></clipPath><g clip-path="url(#mo-leer)"><rect x="34" y="14" width="172" height="152" style="fill:var(--mulde)"/><rect x="34" y="40" width="172" height="74" style="fill:var(--weich)"/><rect x="34" y="136" width="172" height="30" style="fill:var(--nacht)"/>${inhalt}</g></svg>`;
    return flach ? `<div class="mo-leerflach">${b}<div><h2 class="kartentitel">${name}</h2>${text ? `<p class="leise">${text}</p>` : ''}</div></div>${knopf}` : `<div class="mo-leer">${b}<h2 class="titel">${name}</h2><p class="leise">${text}</p>${knopf}</div>`;
  }
  // Treppe vom Brutto zum Netto: jeder Abzug ist eine Stufe, der Firmenwagen steht schraffiert oben drauf
  const nettohilfe = n => erklaer('So wird gerechnet', `Mit der amtlichen Lohnsteuer-Formel von ${n.werte.lohnsteuerJahr} und den Beiträgen von ${n.werte.jahr}. Zuschläge für Sonntag, Feiertag und Nacht sind bis zur gesetzlichen Grenze steuerfrei. Krankenkasse: ${String(n.kvz).replace('.', ',')} % Zusatzbeitrag.${n.midi ? ' Unter 2.000 € gelten verringerte Beiträge (Übergangsbereich).' : ''} Freibeträge vom Finanzamt, Einmalzahlungen und Vorschüsse kennt die App nicht.`, 'eng', 'h3');
  const bruttohilfe = l => erklaer('Was ist drin?', `Nur zum Vergleichen, es gilt deine Abrechnung. ${l.art.na || l.mehr ? 'Fallen mehrere Zuschläge zusammen, zählt nur der höchste. ' : ''}${l.mehr ? `Mehrarbeit ist jede volle Stunde über ${std(l.grenze)} Std. im Monat, Urlaub zählt mit. Ob eine dieser Stunden auf einen Sonntag oder Feiertag fällt, trennt die App nicht. ` : ''}Andere Zuschläge sind nicht dabei.`, 'eng', 'h3');
  const auszahlfeld = l => `${erklaer('Ausgezahlte Überstunden', 'Überstunden kommen aufs Stundenkonto. Lässt du dir Stunden davon auszahlen, trag sie hier ein. Es steht auf deiner Abrechnung. Bezahlt wird der Grundlohn ohne Zulagen. Die Stunden gehen vom Stundenkonto ab.', 'eng', 'h3')}<label class="feld"><span class="feld-name">Stunden aus dem Stundenkonto ausgezahlt</span><span class="feld-kasten"><input type="text" inputmode="decimal" data-ausgezahlt="${l.key}" value="${l.aus ? String(l.aus).replace('.', ',') : ''}" placeholder="keine" autocomplete="off" aria-describedby="ausgezahltfehler"><span class="stark" aria-hidden="true">Std.</span></span></label><p class="fehler-text mo-fehler" id="ausgezahltfehler" role="alert"></p>`;
  // Brutto und Netto eines Monats; nichts, wenn Stundenlohn oder Stunden fehlen
  function lohnwerte(min, art, ohne, fest, weg, urlaub, jahr, monat) {
    const l = daten.lohn, satz = zahl(l.stunde), basis = zahl(l.basis) || satz, w = wochenstd(), fix = festerLohn(); if (!satz || !(min + ohne)) return null;
    const grenze = w ? w * 260 * 1.15 : Infinity, mehr = Math.max(0, Math.floor((min + urlaub - grenze) / 60 + 1e-9));
    const cent = b => Math.round(b * 100 + 1e-6) / 100, stunden = cent((fix ? w * 260 : min + ohne + fest) / 60), grund = cent(stunden * satz), abzug = fix ? cent(weg / 60 * satz) : 0, key = schluessel(jahr, monat), aus = fix ? daten.ausgezahlt[key] || 0 : 0, auszahlung = cent(aus * basis);
    const extra = [['Sonntagszuschlag', art.zso, zahl(l.so)], ['Feiertagszuschlag', art.zft, zahl(l.ft)], ['Nachtzuschlag', art.zna, zahl(l.na)], ['Mehrarbeitszuschlag', mehr * 60, 25]].filter(x => x[1] && x[2]).map(([name, m, p]) => [name, m, p, cent(m / 60 * basis * p / 100)]);
    const brutto = cent(extra.reduce((x, e) => x + e[3], grund - abzug + auszahlung)), pro = (cap, max) => extra.filter(e => SFN[e[0]]).reduce((x, [name, m, p]) => x + m / 60 * Math.min(basis, max) * Math.min(p, SFN[name]) / 100, 0);
    return { satz, basis, fix, grenze, mehr, stunden, grund, abzug, key, aus, auszahlung, extra, brutto, art, fest, weg, jetzt: key === schluessel(new Date(heute()).getUTCFullYear(), new Date(heute()).getUTCMonth()), netto: l.stkl ? netto(brutto, pro(0, 50), pro(0, 25), jahr) : null };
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
  function monatsstand(jahr, monat, min, tage, fest, weg) {
    const w = wochenstd(), r = monatsrechnung(min, tage, fest, weg); if (!r) return '';
    const ohne = r.ohne, ziel = r.ziel, d = r.d, vorbei = Date.UTC(jahr, monat + 1, 1) <= heute(), konto = festerLohn() && !Number.isFinite((daten.geprueft[schluessel(jahr, monat)] || {}).konto);
    const null0 = Math.abs(d) < .3, ton = null0 ? '' : d > 0 ? 'plus' : vorbei ? 'minus' : '', h = konto && daten.ausgezahlt[schluessel(jahr, monat)] || 0, nachher = d - h * 60;
    const satz = null0 ? `<b>Genau deine ${std(ziel)} Std.</b> im Monat.` : d > 0 ? `<b>Im Plus.</b>${h ? '' : konto ? ' Das kommt auf dein Stundenkonto.' : ` So viel liegst du über deinen ${std(ziel)} Std. im Monat.`}` : vorbei ? `<b>Im Minus.</b>${h ? '' : konto ? ' Das geht von deinem Stundenkonto ab.' : ` So viel liegst du unter deinen ${std(ziel)} Std. im Monat.`}` : '<b>Bis jetzt im Minus.</b> Der Monat läuft noch.';
    return `${erklaer('Dein Monat', `${weg ? 'Ein abgelehnter Einsatz (Fehltag entschuldigt) zählt 0 Std., das Soll bleibt gleich. Seine Stunden werden zusätzlich vom Lohn abgezogen. ' : ''}${std(w * 260)} Std. sind der Durchschnitt übers Jahr. In kurzen Monaten landest du auch bei voller Arbeitszeit etwas darunter, in langen darüber. Das stimmt nur, wenn alle Zettel und freien Tage des Monats in der App sind.`, 'oben')}${moZahl(vzStd(d), 'Std.', ton)}<p class="mo-unter ${ton}">${satz}${h ? ` ${std(h * 60)} Std. hast du dir ausgezahlt. Auf dein Stundenkonto kommen deshalb <strong>${(nachher < 0 ? '−' : '+') + std(Math.abs(nachher))} Std.</strong>` : ''}</p><dl class="karte mo-tafel">${moReihe('Gearbeitet', '', std(min))}${Object.keys(GRUND).map(k => [GRUND[k][0], tage.reduce((x, e) => x + (e[2] === k ? e[1] : 0), 0)]).filter(x => x[1]).map(([n, m]) => moReihe('+ ' + n, '', std(m))).join('')}${fest ? moReihe('+ Feiertag', '', std(fest)) : ''}${weg ? moReihe('Abgelehnt', `Zählt nicht. ${std(weg)} Std. werden vom Lohn abgezogen.`, '0,00') : ''}${moReihe('− Soll im Monat', `${glatt(w * 60)} Std. pro Woche im Schnitt`, std(ziel))}${moReihe('= Stundenkonto', '', vzStd(d) + ' Std.', true)}</dl>`;
  }
  // Stunden am Samstag, Sonntag, Feiertag und in der Nacht. Jede Nachtstunde steht nur einmal: am Sonntag oder Feiertag nur dort.
  // Reine Anzeige: Der Lohn rechnet mit zso, zft und zna.
  function stundenarten(art, gearbeitet) {
    if (!gearbeitet) return '';
    const l = daten.lohn, nacht = !!zahl(l.na), uhr = (t, sonst) => (t || sonst).replace(/^0/, '').replace(':00', ''), da = art.sa + art.so + art.ft + art.nurna;
    return `${erklaer(`Wochenende, Feiertag${nacht ? ', Nacht' : ''}`, `Nach Mitternacht zählt der neue Tag.${nacht ? ` Nacht ist von ${uhr(l.nv, '23:00')} bis ${uhr(l.nb, '06:00')} Uhr, Nachtstunden am Sonntag oder Feiertag stehen nur dort.` : ''} Fällt ein Feiertag auf einen Sonntag, zählt er als Feiertag. Heiligabend und Silvester zählen ab 14 Uhr als Feiertag.`)}<p class="${da ? 'leise ' : ''}mo-vor">${!da ? `Bis jetzt keine. Alle Dienste waren Montag bis Freitag${nacht ? ' am Tag' : ''}.` : `Diese Stunden sind oben schon dabei.${nacht ? ' Nachtstunden am Sonntag stehen beim Sonntag.' : ''}`}</p><ul class="K-arten">${[['Samstag', art.sa], ['Sonntag', art.so], ['Feiertag', art.ft], ...(nacht ? [['Nacht', art.nurna]] : [])].map(([n, m]) => `<li><span class="klein">${n}</span><b class="titel${m ? '' : ' leise'}">${std(m)}</b></li>`).join('')}</ul>`;
  }
  function wochenliste(jahr, monat) {
    if (!wochenstd()) return '';
    const wochen = [...new Set([...daten.zettel.map(z => z.mo), ...Object.keys(GRUND).flatMap(k => daten[k]).map(montag), ...Object.keys(daten.nachtrag).map(k => montag(+k))])].filter(mo => { const d = new Date(mo + 3 * TAG); return d.getUTCFullYear() === jahr && d.getUTCMonth() === monat; }).sort((a, b) => a - b)
      .map(mo => ({ mo, ist: daten.zettel.filter(z => z.mo === mo).reduce((s, z) => s + summe(z), 0) + nachWoche(mo) + freiWoche(mo), frei: nachGrund(wochenpaare(mo)), vorbei: mo + 7 * TAG <= heute() })).filter(w => w.ist || ALLE7.some(i => grundAm(w.mo + i * TAG)));
    if (!wochen.length) return '';
    const vz = d => (d < 0 ? '−' : d ? '+' : '±') + std(Math.abs(d)), max = Math.max(240, ...wochen.filter(w => w.vorbei).map(w => Math.abs(w.ist - soll(w.mo))));
    const waage = w => { const d = w.vorbei ? w.ist - soll(w.mo) : 0; return `<span class="K-waage" aria-hidden="true">${d ? `<i class="${d < 0 ? 'minus' : 'plus'}" style="width:${Math.max(4, Math.abs(d) / max * 50).toFixed(1)}%"></i>` : ''}</span>`; };
    const voll = wochenstd() * 60, davon = w => [w.frei && `davon ${w.frei}`].filter(Boolean).join(' · ');
    return `${erklaer('Plus und Minus je Woche', 'Dein Soll ist jede Woche gleich, auch mit Feiertag. Ein Feiertag zählt nur, wenn dein Dienst deswegen ausfällt und du das in der Woche antippst. Ein abgelehnter Einsatz zählt 0 Std. und wird zusätzlich vom Lohn abgezogen. Wochen ohne Eintrag zählen nicht mit. Eine Woche gehört zu dem Monat, in dem ihr Donnerstag liegt.')}<p class="leise mo-vor">Verglichen mit deinen ${glatt(voll)} Std. pro Woche.</p><div class="karte mo-wochen"><div class="K-woche klein leise" aria-hidden="true"><span></span><span class="mo-seiten"><span>Minus</span><span>Plus</span></span><span></span></div><ul>${wochen.map(w => { const z = davon(w); return `<li class="K-woche${z ? ' K-zwei' : ''}"><span><b class="stark">KW ${kw(w.mo).nr}</b><span class="klein leise">${std(w.ist)} Std.</span></span>${waage(w)}<span class="${w.vorbei ? 'stark' : 'klein leise'}">${w.vorbei ? vz(w.ist - soll(w.mo)) : w.mo > heute() ? 'kommt noch' : 'läuft noch'}</span>${z ? `<span class="klein leise K-davon">${z}</span>` : ''}</li>`; }).join('')}</ul></div>`;
  }
  /* ---------- Unternehmen: Infos und Suche ---------- */
  const infoZu = name => daten.infos.find(k => k.name === name);
  // Notiz zu einem Unternehmen, auch wenn der Name etwas anders geschrieben ist (Groß/klein, Leerzeichen)
  const notizZu = name => { const n = nk(name), k = n && (infoZu(String(name).trim()) || daten.infos.find(x => nk(x.name) === n)); return k && (k.treff || '').trim() ? { name: k.name, text: k.treff.trim() } : null; };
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
    const worte = suche.toLowerCase().split(/\s+/).filter(Boolean), alle = unternehmen(), h = heute();
    const l = alle.filter(f => { const text = [f.name, ...f.orte, f.info.person, f.info.adresse, f.info.treff].join(' ').toLowerCase(); return worte.every(w => text.includes(w)); });
    if (!l.length) return alle.length ? leer('Nichts gefunden', 'Versuch es mit einem anderen Wort.', '', 'lupe') : leer('Noch keine Firmen', 'Sie erscheinen hier, sobald du einen Stundenzettel anlegst. Du kannst sie auch selbst hinzufügen.', '', 'firma');
    return alleKaesten('firmen', l.map(f => {
      const orte = [...f.orte].slice(0, 2).map(esc).join(', '), plan = offenePlaene().filter(p => nk(p.kunde) === nk(f.name)), pm = plan.reduce((x, p) => x + rechne(planTag(p)).min, 0), s = kmAn() && streckeZu(f.name, ortVon(f)), offenZ = f.zettel.filter(z => !erledigt(z)).length;
      return { k: f.name, farbe: u(f.name), name: esc(f.name), unten: orte || (f.zettel.length ? `${f.zettel.length} Zettel` : 'noch kein Zettel'), wert: f.min ? `${std(f.min)}<small>Stunden</small>` : pm ? `${std(pm)}<small>geplant</small>` : '', auf: () => {
        const adresse = adresseVon(f.name, ortVon(f)), tel = (f.info.tel || '').replace(/[^\d+]/g, ''), ab = new Map(), tage = [...[...f.tage].sort((a, b) => b - a).slice(0, 7).reverse().map(t => [t, '']), ...plan.map(p => p.t).sort((a, b) => a - b).slice(0, 7).map(t => [t, 'p'])], d = `data-akt="firma" data-name="${esc(f.name)}"`;
        for (const z of f.zettel) for (const t of z.tage) if (t && t.von) ab.set(t.von, (ab.get(t.von) || 0) + 1);
        const meist = [...ab].sort((a, b) => b[1] - a[1])[0];
        return `<div class="ob"><div class="mitte">${orte ? `<p>${orte}</p>` : ''}<h2 class="name">${esc(f.name)}</h2></div></div>${kFakten([['Gearbeitet', std(f.min)], pm && ['Geplant', std(pm)], s && Number.isFinite(s.km) && ['Weg', `${kmZeig(s.km)}&nbsp;km`], meist && ['Meist ab', esc(meist[0])], ['Zettel', f.zettel.length + (offenZ ? `, ${offenZ} offen` : '')]])}${tage.length ? `<div class="dt">${tage.map(([t, art]) => kachelTag(t, f.name, art)).join('')}</div>` : ''}${f.info.treff && f.info.treff.trim() ? `<p class="hz"><span><b>Notiz</b>${esc(f.info.treff.trim())}</span></p>` : ''}${kKnoepfe([adresse && ['Route', wazeZiel(adresse), true], tel.length > 2 && ['Anrufen', `href="tel:${tel}"`, true], ['Infos und Zettel', d]])}`;
      } };
    }));
  }
  const suchfeld = (id, wert, platz, name) => `<div class="feld suchfeld"><span class="feld-kasten">${sym('Suchen', 22)}<input type="text" id="${id}" value="${esc(wert)}" placeholder="${platz}" aria-label="${name}" autocomplete="off" enterkeyhint="search"></span></div>`;
  function vFirmen() {
    const da = unternehmen().length;
    return `${hauptkopf('Firmen', 'Wo du gearbeitet hast')}<div class="seite">${da > 3 ? suchfeld('suche', suche, 'Name, Ort, Person', 'Firma suchen') : ''}<div id="firmenliste">${firmenliste()}</div><div class="zw"><button type="button" class="ka" data-akt="firmaneu"><b>Neue Firma</b>selbst anlegen</button><button type="button" class="ka" data-akt="suchen"><b>Alle Zettel</b>suchen und ansehen</button></div></div>`;
  }
  // Adresse zu einem Unternehmen: aus seinen Infos, sonst aus der Strecke des Dienstwagens
  function adresseVon(name, ort = '') {
    const n = nk(name); if (!n) return '';
    const i = infoZu(String(name).trim()) || daten.infos.find(x => nk(x.name) === n), s = streckeZu(name, ort);
    return (i && i.adresse || '').trim() || (s && s.adr || '').trim();
  }
  const wazeZiel = adresse => `href="https://waze.com/ul?q=${encodeURIComponent(adresse)}&amp;navigate=yes" target="_blank" rel="noopener"`;
  // Route mit Waze (öffnet die App, ohne Waze die Internetseite) oder Apple Karten. Ziel ist nur die Adresse für die Route; der Einsatzort steht nur auf dem Stundenzettel
  function firmenknoepfe(f) {
    const tel = (f.info.tel || '').replace(/[^\d+]/g, ''), adresse = (f.info.adresse || '').trim(), ziel = encodeURIComponent(adresse);
    const l = [adresse ? `<a class="k k-weich U-glas" href="https://maps.apple.com/?q=${ziel}" target="_blank" rel="noopener">${sym('Ort', 22)}Karten</a>` : '', tel.length > 2 ? `<a class="k k-weich U-glas" href="tel:${tel}">${sym('Anrufen', 22)}Anrufen</a>` : ''].join('');
    return `<p class="klein U-weg">${sym('Route', 20)}<span class="U-text">${adresse ? `<span class="nurvor">Route nach: </span>${esc(adresse)}` : 'Für die Route trag unten die Adresse ein.'}</span></p>${l ? `<div class="U-knoepfe">${l}</div>` : ''}`;
  }
  // Fester Knopf unten; ohne Adresse leer (dann ist er ausgeblendet)
  function firmenroute(f) {
    const adresse = (f.info.adresse || '').trim();
    return adresse ? `<a class="k k-voll k-gross" ${wazeZiel(adresse)}>${sym('Route', 22)}Route mit Waze</a>` : '';
  }
  // Zeile „Dienstwagen“: Strecke zu diesem Unternehmen oder was dafür noch fehlt
  function firmenkm(f) {
    if (!kmAn()) return '';
    const s = streckeZu(f.name, ortVon(f)), adr = (f.info.adresse || '').trim();
    const zeile = (zeichen, ton, oben, unten) => `<div class="zeile U-km"><span class="rund ${ton}">${zeichen === 'kreisel' ? '<span class="kreisel"></span>' : sym(zeichen)}</span><span class="mitte"><span class="stark">${oben}</span>${unten ? `<span class="klein leise">${unten}</span>` : ''}</span></div>`;
    if (s && Number.isFinite(s.km)) return zeile('Dienstwagen', '', `${tachoText(s.km)}&nbsp;km${Number.isFinite(s.min) ? `, ${s.min}&nbsp;Min.` : ''}`, 'Dienstwagen, hin und zurück' + (s.auto ? ', von der App ausgerechnet' : ''));
    if (!adr) return zeile('Dienstwagen', 'gelb', 'Strecke fehlt', 'Trag unten die Adresse ein, dann rechnet die App die Kilometer für den Dienstwagen selbst aus.');
    if (!(daten.km.heim || '').trim()) return zeile('Dienstwagen', 'gelb', 'Strecke fehlt', 'Trag erst deine eigene Adresse ein: unten auf „Auto“, dann „Strecken selbst ausrechnen“.');
    if (nichtGefunden.has(f.name + '|' + adr)) return zeile('Ansehen', 'gelb', 'Adresse nicht gefunden', 'Versuch es mit Straße, PLZ und Ort.');
    return navigator.onLine === false ? zeile('Ohne-Internet', '', 'Kein Internet', 'Die Strecke wird ausgerechnet, sobald du wieder Internet hast.') : zeile('kreisel', '', 'Strecke wird ausgerechnet …', '');
  }
  const feldrot = id => `<p class="feld-hinweis rot">${sym('Dringend', 20)}<span id="${id}"></span></p>`;
  const vFirmaNeu = () => `${kopf('Neue Firma', '', 'firmazu', 'Abbrechen')}<div class="oben-feld"><div class="U-frage"><h2 class="zahl-klein">Wo arbeitest du?</h2><p class="leise">Beim nächsten neuen Stundenzettel kannst du es dann einfach antippen.</p></div></div>
      <div class="blatt-unten"><div class="feldgruppe U-felder"><div class="feld"><label><span class="feld-name">Name der Firma</span><span class="feld-kasten"><input type="text" id="neuname" placeholder="Zum Beispiel Haus Sonnenblick" autocomplete="off" enterkeyhint="next"></span></label>${feldrot('neufehler')}</div>
      <div class="feld"><label><span class="feld-name">Einsatzort</span><span class="feld-kasten"><input type="text" id="neuort" placeholder="Zum Beispiel Musterstadt" autocomplete="off" enterkeyhint="done"></span></label></div></div><p class="klein leise U-unter">Der Einsatzort steht so auf dem Stundenzettel.</p></div>
      <div class="fest"><button type="button" class="k k-voll k-gross" data-akt="firmaspeichern">Speichern</button></div>`;
  const firma = () => unternehmen().find(f => f.name === ansicht.name) || { name: ansicht.name, orte: new Set(), zettel: [], min: 0, tage: new Set(), info: {} };
  // Stand eines Zettels für die Liste: [Farbe, Symbol, Text]
  const zettelstand = z => z.geteilt ? ['gut', 'Erledigt', 'Fertig'] : z.abgegeben ? ['gut', 'Erledigt', 'Abgegeben'] : bereit(z) ? ['', 'Verschicken', 'PDF verschicken'] : problem(z) ? ['achtung', 'Ansehen', 'Unvollständig'] : ['achtung', 'Unterschrift', z.sigK ? 'Deine Unterschrift fehlt' : z.sigM ? 'Kunde fehlt noch' : 'Unterschrift fehlt'];
  const zettelzeile = z => { const [ton, zeichen, text] = zettelstand(z); return `<button type="button" class="zeile zeile-frei U-zettel" data-akt="oeffne" data-id="${z.id}"><span class="U-kw"><span>KW</span><b>${kw(z.mo).nr}</b></span><span class="mitte U-mitte"><span class="U-zz"><span><span class="stark U-zeitraum">${kurz(z.mo)} – ${datum(z.mo + 6 * TAG)}</span><span class="klein U-stand ${ton}">${sym(zeichen, 20)}${text}</span></span><span class="stark U-zeitraum">${std(summe(z))}&nbsp;Std.</span></span></span>${sym('Weiter', 22)}</button>`; };
  // Lange Listen kürzen: die letzten fünf und alles, was noch nicht fertig ist
  function zettelliste(f) {
    const kurzL = f.zettel.filter((z, i) => i < 5 || zettelstand(z)[0] !== 'gut'), weg = f.zettel.length - kurzL.length, lang = auf['zettel' + f.name];
    return weg < 2 ? f.zettel.map(zettelzeile).join('') : `${(lang ? f.zettel : kurzL).map(zettelzeile).join('')}<button type="button" class="k k-weich k-gross U-alle" data-akt="allezettel" aria-expanded="${!!lang}">${lang ? 'Weniger anzeigen' : `Alle ${f.zettel.length} anzeigen`}</button>`;
  }
  const infofeld = (name, feld) => `<div class="feld"><label><span class="feld-name">${name}</span><span class="feld-kasten">${feld}</span></label></div>`;
  function vFirma() {
    const f = firma(), i = f.info, ton = `U-farbe ohne-u" ${u(f.name)}`;
    return `${kopf('Firma', f.zettel.length ? '' : `<button type="button" class="U-weg-knopf" data-akt="firmaweg">${sym('Loeschen', 20)}Entfernen</button>`).replace('class="kopf-klein"', `class="kopf-klein ${ton}`)}
      <section class="oben-feld ${ton}><div class="U-wer-kopf">${kz(f.name, 48)}<div><h2 class="titel U-text">${esc(f.name)}</h2>${f.orte.size ? `<p class="klein U-text"><span class="nurvor">Einsatzort: </span>${[...f.orte].map(esc).join('<br>')}</p>` : ''}</div></div>
      ${f.zettel.length ? `${grosseZahl(std(f.min))}<p class="stark U-anzahl">${f.zettel.length}&nbsp;Zettel · ${f.tage.size}&nbsp;${f.tage.size === 1 ? 'Tag' : 'Tage'}</p>` : ''}<div id="firmenknoepfe">${firmenknoepfe(f)}</div></section>
      <div class="blatt-unten">${kmAn() ? `<div id="firmenkm" role="status">${firmenkm(f)}</div>` : ''}
      ${erklaer('Infos', 'Steht nie auf dem Stundenzettel und bleibt auf diesem iPhone. Erst wenn du „Route mit Waze“ oder „Karten“ antippst, bekommt Waze oder Apple die Adresse.', kmAn() ? 'U-infos' : 'oben')}<div class="feldgruppe U-felder">
      ${infofeld('Adresse für die Route', `<input type="text" data-info="adresse" value="${esc(i.adresse)}" placeholder="Straße, Hausnummer, PLZ, Ort" autocomplete="off">`)}
      ${infofeld('Ansprechpartner', `<input type="text" data-info="person" value="${esc(i.person)}" autocomplete="off">`)}
      ${infofeld('Telefon', `<input type="tel" data-info="tel" value="${esc(i.tel)}" autocomplete="off">`)}
      ${infofeld('Treffpunkt und Notizen', `<textarea data-info="treff" rows="4" maxlength="1000" placeholder="Parkplatz, Eingang, Station, Umkleide …">${esc(i.treff)}</textarea>`)}</div>
      <p class="klein leise U-unter">Die Notiz siehst du am Tag des Dienstes in der Woche und bei geplanten Diensten. Bitte keine Türcodes und nichts über Patienten eintragen.</p>
      ${f.zettel.length ? `${abschnitt('Stundenzettel')}${zettelliste(f)}` : ''}</div>
      <div class="fest" id="firmenroute">${firmenroute(f)}</div>`;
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
  // Bild mit Tagesband; was = 'zettel' oder 'suche'
  const tagbild = (was = 'zettel') => `<svg class="tagbild" aria-hidden="true" width="240" height="180" viewBox="0 0 240 180"><clipPath id="tb-${was}"><rect x="34" y="14" width="172" height="152" rx="36"/></clipPath><g clip-path="url(#tb-${was})"><rect x="34" y="14" width="172" height="152" style="fill:var(--mulde)"/><rect x="34" y="14" width="172" height="28" style="fill:var(--frueh)"/><rect x="34" y="40" width="172" height="74" style="fill:var(--weich)"/><rect x="34" y="136" width="172" height="30" style="fill:var(--nacht)"/></g>${was === 'suche' ? '<circle cx="112" cy="92" r="32" style="fill: var(--tag-heute); stroke: var(--haupt); stroke-width: 12"/><path d="M136 118l24 26" style="fill: none; stroke: var(--haupt); stroke-width: 14; stroke-linecap: round; stroke-linejoin: round"/>'
    : '<g transform="rotate(-6 120 104)"><rect x="82" y="50" width="76" height="100" rx="14" style="fill:var(--haupt)"/><path d="M98 76h44M98 94h44M98 112h26" style="fill:none;stroke:var(--auf-haupt);stroke-width:5;stroke-linecap:round;stroke-linejoin:round"/></g>'}</svg>`;
  const tagzahl = n => n === 1 ? '1 Tag' : n + ' Tage';
  const GRUNDBILD = { feier: 'Feiertag', ohne: 'Kein-Einsatz', urlaub: 'Urlaub', krank: 'Krank', abgelehnt: 'Abgelehnt', ausgleich: 'Ausgleich', frei: 'Frei' };
  // Jedes Kästchen ein Tag: je kräftiger, desto mehr Stunden. Ein Monat ist ein Knopf und öffnet sich
  function jahresraster(jahr, j) {
    if (!j.l.length) return '';
    const tag = new Map(); for (const e of j.l) tag.set(e.t, (tag.get(e.t) || 0) + e.r.min);
    const plan = new Set(offenePlaene().map(g => g.t)), stufe = m => m < 300 ? 1 : m < 480 ? 2 : m < 600 ? 3 : 4, da = new Set();
    const feld = (t, i) => {
      const m = tag.get(t), g = grundAm(t), art = m ? 's' + stufe(m) : feiertag(t) ? 'fest' : plan.has(t) ? 'plan' : g === 'urlaub' || g === 'krank' ? g : g ? 'grund' : '';
      if (art) da.add(art); if (t === heute()) da.add('heute');
      return `<i class="I-k${/^s\d|grund|plan/.test(art) ? ' I-' + art : ''}${t === heute() ? ' I-heute' : ''}"${i ? ` style="grid-column:${i}"` : ''}>${art === 'fest' ? sym('Feiertag', 14) : art === 'urlaub' || art === 'krank' ? sym(GRUNDBILD[art], 14) : ''}</i>`;
    };
    const monate = MONATE.map((n, m) => {
      const von = Date.UTC(jahr, m, 1), l = Array.from({ length: new Date(Date.UTC(jahr, m + 1, 0)).getUTCDate() }, (_, d) => von + d * TAG), ja = l.filter(t => tag.get(t));
      const worte = [ja.length ? `${tagzahl(ja.length)} gearbeitet, ${deut(ja.reduce((x, t) => x + tag.get(t), 0) / 60)} Stunden` : 'nichts gearbeitet', ...Object.keys(GRUND).map(k => [GRUND[k][0], l.filter(t => !tag.get(t) && !feiertag(t) && grundAm(t) === k).length]).filter(x => x[1]).map(([w, z]) => `${tagzahl(z)} ${w}`)];
      return `<button type="button" data-akt="zumonat" data-m="${m}" aria-label="${n}, ${worte.join(', ')}. Monat öffnen"><span class="klein stark">${n}</span><span class="I-tage" aria-hidden="true">${l.map((t, d) => feld(t, d ? 0 : (t - montag(t)) / TAG + 1)).join('')}</span></button>`;
    }).join('');
    const legende = [['s1', 'unter 5 Std.'], ['s2', '5 bis 8'], ['s3', '8 bis 10'], ['s4', 'ab 10 Std.'], ['urlaub', 'Urlaub', 'Urlaub'], ['krank', 'Krank', 'Krank'], ['fest', 'Feiertag', 'Feiertag'], ['grund', 'Anderer Grund'], ['plan', 'Geplant'], ['heute', 'Heute']].filter(([k]) => /^s/.test(k) || da.has(k));
    return `${abschnitt('Jeder Tag')}<p class="leise">Je kräftiger, desto mehr Stunden. Tipp auf einen Monat, dann öffnet er sich.</p><div class="I-jahr">${monate}</div>
      <ul class="I-legende">${legende.map(([k, n, z]) => `<li${k === 'heute' ? ' class="weit"' : ''}><i class="I-k${z ? '' : ' I-' + k}">${z ? sym(z, 14) : ''}</i>${n}</li>`).join('')}</ul>`;
  }
  // Zwölf Balken, gestapelt nach Unternehmen; geplante Dienste schraffiert obendrauf
  function jahresbalken(jahr, j) {
    const monate = MONATE.map(() => new Map()), plan = MONATE.map(() => new Map()), namen = [];
    const dazu = (l, t, n, m) => { const x = l[new Date(t).getUTCMonth()]; x.set(n, (x.get(n) || 0) + m); };
    for (const e of j.l) dazu(monate, e.t, e.name, e.r.min);
    for (const g of offenePlaene()) { const m = rechne(planTag(g)).min; if (m && new Date(g.t).getUTCFullYear() === jahr) dazu(plan, g.t, g.kunde.trim() || 'Ohne Namen', m); }
    const summe = x => [...x.values()].reduce((a, b) => a + b, 0), hoch = monate.map(summe), vor = plan.map(summe), max = Math.max(1, ...hoch.map((h, m) => h + vor[m]));
    for (const x of [...monate, ...plan]) for (const n of x.keys()) if (!namen.includes(n)) namen.push(n);
    const reihe = [...j.je.map(f => f.name), ...namen.filter(n => !j.je.some(f => f.name === n))], jetzt = new Date(heute()), leerjahr = !namen.length;
    const stueck = (n, m, art) => { const h = Math.max(3, Math.round(m / max * 1840) / 10), f = u(n); return `<span ${f} class="${f ? '' : 'ohne-u '}${art}" style="${h < 30 ? '--I-r:9px;' : ''}height:${h}px;line-height:${h}px">${h < 16 || n === NACH ? '' : kurzname(n)}</span>`; };
    return `<div class="I-balken" role="group" aria-label="Stunden je Monat">${MONATE.map((n, m) => { const laeuft = jetzt.getUTCFullYear() === jahr && jetzt.getUTCMonth() === m;
      return `<button type="button" data-akt="zumonat" data-m="${m}"${laeuft ? ' class="I-jetzt"' : ''} aria-label="${n}, ${deut(hoch[m] / 60)} Stunden${laeuft ? ', läuft noch' : ''}${vor[m] ? `, ${deut(vor[m] / 60)} geplant` : ''}"><span class="I-kopf">${n[0]}</span><span class="I-spur${leerjahr ? ' I-kurz' : ''}">${reihe.map(f => monate[m].get(f) ? stueck(f, monate[m].get(f), '') : '').join('')}${reihe.map(f => plan[m].get(f) ? stueck(f, plan[m].get(f), 'geplant') : '').join('')}</span><span class="I-std">${hoch[m] ? Math.round(hoch[m] / 60) : '–'}</span></button>`; }).join('')}</div>${leerjahr ? '' : `
      <ul class="legende">${reihe.map(n => `<li><i ${u(n) || 'class="ohne-u"'}></i>${esc(n)}</li>`).join('')}${vor.some(Boolean) ? '<li><i class="J-geplant"></i>Geplant</li>' : ''}${jetzt.getUTCFullYear() === jahr ? '<li><i class="J-laeuft"></i>Läuft noch</li>' : ''}<li>Zahlen unter den Balken: Stunden, gerundet</li></ul>`}`;
  }
  function vJahr() {
    const { jahr } = ansicht, j = jahreszahlen(jahr), diesjahr = new Date(heute()).getUTCFullYear(), firmen = j.je.filter(f => f.name !== NACH).length, anteil = m => Math.round(m / j.min * 100);
    const pfeil = (akt, name, zeichen) => `<button type="button" class="k k-symbol" data-akt="${akt}" aria-label="${name}">${sym(zeichen)}</button>`;
    return `${kopf(jahr, `<span class="J-pfeile">${pfeil('jahrzurueck', 'Voriges Jahr', 'Zurueck')}${pfeil('jahrvor', 'Nächstes Jahr', 'Weiter')}</span>`, 'jahrzu')}
      <div class="oben-feld J-oben"><p class="klein">Gearbeitet</p>${grosseZahl(deut(j.min / 60))}${kacheln([kachel(`<span class="stark">${j.tage === 1 ? 'Arbeitstag' : 'Arbeitstage'} ${j.tage}</span>`, firmen ? `bei ${firmen} ${firmen === 1 ? 'Firma' : 'Firmen'}` : j.l.length ? 'aus Abrechnungen' : 'noch keine Firma')])}${jahresbalken(jahr, j)}</div>
      <div class="blatt-unten J-blatt">${jahresraster(jahr, j)}${!j.l.length ? `<div class="J-leer">${tagbild()}<h2 class="titel">${jahr < diesjahr ? 'Keine' : 'Noch keine'} Stunden in ${jahr}</h2><p class="leise">Sobald du einen Stundenzettel ausfüllst, siehst du hier dein Jahr.</p></div>`
      : `${abschnitt('Firmen')}<div class="I-anteil" role="img" aria-label="Anteile: ${j.je.map(f => `${esc(f.name)} ${anteil(f.min)} %`).join(', ')}">${j.je.map(f => `<i ${u(f.name) || 'class="ohne-u"'} style="flex:${f.min} 1 0"></i>`).join('')}</div>
      ${j.je.map(f => `<button type="button" class="zeile zeile-frei J-firma" ${f.name === 'Ohne Namen' || f.name === NACH ? 'disabled' : `data-akt="firma" data-name="${esc(f.name)}"`}>${f.name === NACH ? `<span class="rund J-rund">${sym('Lohn')}</span>` : kz(f.name)}<span class="mitte rahmen-name"><span class="stark name">${esc(f.name)}</span>${f.orte.size ? `<span class="leise">${[...f.orte].map(esc).join(', ')}</span>` : ''}<span class="leise">${tagzahl(f.tage.size)}</span></span><span class="ende"><span class="stark">${deut(f.min / 60)}&nbsp;Std.</span><span class="leise">${anteil(f.min)}&nbsp;%</span></span></button>`).join('')}
      ${erklaer('Für die Steuer', 'Gezählt von Beginn bis Ende, mit Pausen, ohne Fahrt. Wer in der Zeitarbeit an wechselnden Orten arbeitet, kann oft Fahrten und Verpflegung absetzen. Dabei zählt die Zeit von zu Hause bis wieder nach Hause, also auch die Fahrt. Was bei dir gilt, weiß ein Lohnsteuerhilfeverein.')}<div class="I-zwei"><div class="karte"><p class="zahl-klein">${j.tage}</p><p>${j.tage === 1 ? 'Arbeitstag' : 'Arbeitstage'}</p></div><div class="karte"><p class="zahl-klein">${j.lang}</p><p>davon über 8&nbsp;Stunden</p></div></div>`}
      ${j.frei.length ? `${abschnitt('Nicht gearbeitet')}<ul class="karte J-frei">${j.frei.map(([n, x]) => `<li>${sym(GRUNDBILD[Object.keys(GRUND).find(k => GRUND[k][0] === n)], 22)}<span>${n}</span><span class="stark">${tagzahl(x)}</span></li>`).join('')}</ul>` : ''}</div>
      ${j.l.length ? `<div class="fest"><button type="button" class="k k-voll k-gross" data-akt="jahrexcel">${sym('Excel', 22)}Als Excel teilen</button></div>` : jahr !== diesjahr ? `<div class="fest"><button type="button" class="k k-voll k-gross" data-akt="${jahr > diesjahr ? 'jahrzurueck' : 'jahrvor'}">${jahr + (jahr > diesjahr ? -1 : 1)} ansehen</button></div>` : ''}`;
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
    if (!l.length) return Date.UTC(jahr, monat + 1, 1) <= heute() ? `<div class="J-abstand">${hinweis('gruen', 'Erledigt', '<b>Alle Arbeitstage haben einen Eintrag.</b>')}</div>` : '';
    return `${erklaer(`${tagzahl(l.length)} ohne Eintrag`, 'Für diese Tage gibt es weder einen Zettel noch einen Grund. Hattest du einfach frei, wähle „Frei“. Hattest du frei, weil du am Wochenende arbeitest, wähle „Ausgleichstag“.')}<div class="J-liste">${bloecke(l).map(b => `<button type="button" class="zeile" data-akt="zurwoche" data-t="${b.von}" data-frei><span class="rund gelb">${sym('Ansehen')}</span><span class="mitte stark">${tagkurz(b.von)}${b.n > 1 ? ' – ' + tagkurz(b.bis) : ''}</span><span>Nachtragen</span>${sym('Weiter', 22)}</button>`).join('')}</div>`;
  }
  const schluessel = (jahr, monat) => `${jahr}-${zwei(monat + 1)}`;
  // Ab der letzten geprüften Abrechnung weitergerechnet, sonst ab 0. Der laufende Monat zählt noch nicht mit.
  // Verlauf des Stundenkontos über die letzten Monate; k = [Monatsnummer, Stand in Minuten], offen = Name des laufenden Monats
  function kontoKurve(k, name, offen = '') {
    k = k.slice(-12); if (k.length < 2) return '';
    const w = k.map(x => x[1] / 60), n = k.length + (offen ? 1 : 0), letzt = w.length - 1, tief = Math.min(...w), hoch = Math.max(...w), sp = Math.max(1, Math.max(0, hoch) - Math.min(0, tief)), oben = Math.max(0, hoch) + sp * .19, unten = Math.min(0, tief) - sp * .19;
    const x = i => (i + .5) / n * 100, y = v => (oben - v) / (oben - unten) * 100, pkt = w.map((v, i) => `${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(' '), vz = v => vzStd(v * 60);
    const schritt = [1, 2, 5, 10, 20, 50, 100, 200, 500].find(s => sp / s <= 4) || 1000, netz = [];
    for (let v = Math.ceil(unten / schritt) * schritt; v <= oben; v += schritt) if (v) netz.push(v);
    const linie = v => `<i class="netz${v ? '' : ' null'}" style="top:${y(v).toFixed(2)}%"></i><span class="y" style="top:${y(v).toFixed(2)}%">${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}</span>`;
    // Beschriftet: zuletzt, höchster und tiefster Stand, wenn sie sich nicht in die Quere kommen
    const wert = (i, runter) => `<span class="wert" style="left:${x(i).toFixed(2)}%;top:calc(${y(w[i]).toFixed(2)}% ${runter ? '+ 11px' : '- 31px'})${i === 0 ? ';transform:translateX(-18%)' : i === n - 1 || i === letzt && letzt > 1 ? ';transform:translateX(-84%)' : ''}">${vz(w[i])}</span>`;
    const th = w.indexOf(hoch), tt = w.indexOf(tief), tiefLetzt = letzt && w[letzt] < w[letzt - 1], marken = [wert(letzt, tiefLetzt)], frueher = w.slice(0, -2), fern = w.slice(0, -3);
    const frei = (i, runter) => { const p = (y(w[i]) - y(0)) * 1.9 + (runter ? 21 : -21); return Math.abs(p) > 11; }; // Schrift nicht auf der Nulllinie
    const h2 = (tiefLetzt ? frueher : fern), t2 = (tiefLetzt ? fern : frueher), ih = h2.indexOf(Math.max(...h2)), it = t2.indexOf(Math.min(...t2));
    if (ih >= 0 && w[ih] >= w[ih + 1] && (th === letzt || w[ih] === hoch) && frei(ih, false)) marken.push(wert(ih, false));
    if (it >= 0 && w[it] <= w[it + 1] && it !== ih && (tt === letzt || w[it] === tief) && frei(it, true)) marken.push(wert(it, true));
    return `<div role="img" aria-label="Verlauf des Stundenkontos. Tiefster Stand ${name(k[tt][0])} ${vz(tief)} Stunden, höchster Stand ${name(k[th][0])} ${vz(hoch)} Stunden, zuletzt Ende ${name(k[letzt][0])} ${vz(w[letzt])} Stunden.${offen ? ` ${offen} ist noch offen.` : ''}"><div class="K-kurve"><svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none"><polygon points="${x(0).toFixed(2)},${y(0).toFixed(2)} ${pkt} ${x(letzt).toFixed(2)},${y(0).toFixed(2)}" style="fill:var(--mulde)"/></svg>${netz.map(linie).join('')}${linie(0)}<svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" fill="none"><polyline points="${pkt}" vector-effect="non-scaling-stroke" style="stroke:var(--haupt);stroke-width:3;stroke-linejoin:round;stroke-linecap:round"/></svg>${offen ? `<i class="offen K-offen" style="left:${(x(n - 1) - 40 / n).toFixed(2)}%;width:${(80 / n).toFixed(2)}%"></i>` : ''}${w.map((v, i) => `<i class="punkt${v < 0 ? ' unter' : ''}${i === letzt ? ' zuletzt' : ''}" style="left:${x(i).toFixed(2)}%;top:${y(v).toFixed(2)}%"></i>`).join('')}${marken.join('')}</div><div class="K-achse" aria-hidden="true">${[...k.map(e => MONATE[e[0] % 12]), ...(offen ? [offen] : [])].map((m, i) => `<span style="left:${x(i).toFixed(2)}%">${m[0]}</span>`).join('')}</div></div><ul class="K-legende klein"><li><i></i>im Plus</li><li><i class="unter"></i>im Minus</li>${offen ? `<li><i class="K-offen"></i>${offen} ist offen</li>` : ''}</ul>`;
  }
  function kontoliste(jahr, monat) {
    if (!festerLohn()) return '';
    const nr = t => { const d = new Date(t); return d.getUTCFullYear() * 12 + d.getUTCMonth(); }, name = n => `${MONATE[n % 12]}${Math.floor(n / 12) === jahr ? '' : ' ' + Math.floor(n / 12)}`;
    const ende = Math.min(jahr * 12 + monat, nr(heute()) - 1), vz = m => (Math.round(m) < 0 ? '−' : Math.round(m) ? '+' : '±') + std(Math.abs(Math.round(m)));
    const anker = Object.entries(daten.geprueft).filter(([, g]) => Number.isFinite(g.konto)).map(([k, g]) => [+k.slice(0, 4) * 12 + +k.slice(5) - 1, g.konto * 60]).filter(x => x[0] <= ende).sort((x, y) => y[0] - x[0])[0];
    const monate = [...new Set([...daten.zettel.flatMap(z => z.tage.flatMap((x, i) => x ? [z.mo + i * TAG] : [])), ...Object.keys(GRUND).flatMap(k => daten[k]), ...Object.keys(daten.nachtrag).map(Number), ...Object.keys(daten.ausgezahlt).map(k => Date.UTC(+k.slice(0, 4), +k.slice(5) - 1, 1))].map(nr))].filter(n => n <= ende && (!anker || n > anker[0])).sort((x, y) => x - y);
    if (!anker && !monate.length) return '';
    const l = monate.map(n => [n, [...monatstage(Math.floor(n / 12), n % 12).tage.values()].reduce((x, e) => x + e.min + e.frei, 0) - wochenstd() * 260 - (daten.ausgezahlt[schluessel(Math.floor(n / 12), n % 12)] || 0) * 60]), stand = (anker ? anker[1] : 0) + l.reduce((x, e) => x + e[1], 0);
    // Kurve: die Stände der abgehakten Abrechnungen davor, dann ab dem letzten Stand weitergerechnet
    const alt = anker ? Object.entries(daten.geprueft).filter(([, g]) => Number.isFinite(g.konto)).map(([k, g]) => [+k.slice(0, 4) * 12 + +k.slice(5) - 1, g.konto * 60]).filter(x => x[0] <= anker[0]).sort((x, y) => x[0] - y[0]) : [];
    const kurve = [...alt, ...(s => l.map(([n, m]) => [n, s += m]))(anker ? anker[1] : 0)], bis = monate.length ? monate[monate.length - 1] : anker[0], offen = jahr * 12 + monat === nr(heute()) ? MONATE[monat] : '';
    const davor = l.splice(0, Math.max(0, l.length - 6)), luecke = monate.length && ende - (anker ? anker[0] : monate[0] - 1) > monate.length;
    const reihe = (a, unten, b) => `<div class="mo-reihe eng"><dt>${a}${unten ? `<span class="klein leise">${unten}</span>` : ''}</dt><dd>${b}</dd></div>`, r0 = Math.round(stand); if (auf['Monat für Monat'] === undefined) auf['Monat für Monat'] = true;
    return `${erklaer('Stundenkonto', `${anker ? '' : 'Die App fängt bei 0 an. '}Der laufende Monat zählt erst mit, wenn er vorbei ist. Hakst du eine Abrechnung ab, rechnet die App ab dem Stand darauf weiter. Es gilt der Stand auf deiner Abrechnung.`)}<div class="karte mo-konto"><p class="mo-stand"><span>Stand Ende ${name(bis)}</span><span class="${r0 > 0 ? 'plus' : r0 < 0 ? 'minus' : ''}"><span class="zahl-klein">${vz(stand)}</span> <b>Std.${r0 > 0 ? ' im Plus' : r0 < 0 ? ' im Minus' : ''}</b></span></p>${kontoKurve(kurve, name, offen)}${luecke ? '<p class="klein leise mo-luecke">Mindestens ein Monat dazwischen hat keine Einträge und fehlt hier.</p>' : ''}<details class="mo-klappe" data-auf="Monat für Monat"${auf['Monat für Monat'] ? ' open' : ''}><summary class="stark">Monat für Monat${sym('Auf', 22)}</summary><dl>${anker ? reihe('Stand Ende ' + name(anker[0]), 'laut Abrechnung', vz(anker[1])) : ''}${davor.length ? reihe('Bis ' + name(davor[davor.length - 1][0]), '', vz(davor.reduce((x, e) => x + e[1], 0))) : ''}${l.map(([n, m]) => reihe(name(n), (h => h ? `davon ${std(h * 60)} Std. ausgezahlt` : '')(daten.ausgezahlt[schluessel(Math.floor(n / 12), n % 12)]), vz(m))).join('')}${l.length ? `<div class="mo-reihe eng summe"><dt>= Stand Ende ${name(monate[monate.length - 1])}</dt><dd>${vz(stand)} Std.</dd></div>` : ''}</dl></details></div>`;
  }
  const gepruefttext = g => `Geprüft am ${datum(g.am)}${g.anders ? `, ${g.anders === 1 ? '1 Tag wich' : g.anders + ' Tage wichen'} ab` : ''}`;
  // Zwölf Felder: geprüft, offen (Monat vorbei und etwas eingetragen), folgt (läuft noch oder kommt erst)
  function pruefjahr(jahr, monat) {
    const g = daten.geprueft[schluessel(jahr, monat)];
    return `${abschnitt('Abrechnung geprüft', `<span class="leise">${jahr}</span>`)}<div class="K-zwoelf">${MONATE.map((n, m) => {
      const ok = daten.geprueft[schluessel(jahr, m)], vorbei = Date.UTC(jahr, m + 1, 1) <= heute(), offen = !ok && vorbei && eintraege(Date.UTC(jahr, m, 1), Date.UTC(jahr, m + 1, 1)).length;
      return `<button type="button" data-akt="zumonat" data-m="${m}" class="${ok ? 'ok' : offen ? 'offen' : 'spaeter'}"${m === monat ? ' aria-current="true"' : ''} aria-label="${n}, Abrechnung ${ok ? 'geprüft' : vorbei ? 'nicht geprüft' : 'noch nicht da'}"><b>${ok ? sym('Erledigt', 17) : offen ? sym('Ansehen', 17) : ''}${n.slice(0, 3)}</b><span class="klein">${ok ? 'geprüft' : offen ? 'offen' : vorbei ? '–' : 'folgt'}</span></button>`;
    }).join('')}</div>
      <p class="J-prueftext">${g ? `${MONATE[monat]}: ${gepruefttext(g)}.` : `Die Abrechnung für ${MONATE[monat]} ist noch nicht geprüft.`}</p><button type="button" class="k ${g ? 'k-weich' : 'k-voll'} k-gross J-breit" data-akt="pruefen">Abrechnung prüfen</button>`;
  }
  // Der Monat als Kalender: Farbe und Kürzel = Unternehmen, schraffiert = geplant, Symbol = freier Tag, Zahl = Stunden; antippen führt zur Woche
  function monatskalender(jahr, monat) {
    const tage = [...monatstage(jahr, monat).tage.values()], je = new Map(), erfasst = tage.some(e => e.da), farbig = new Map(), zeigt = { plan: false, nach: false };
    for (const z of daten.zettel) z.tage.forEach((x, i) => { if (x) { const t = z.mo + i * TAG; je.set(t, [...(je.get(t) || []), z.kunde.trim() || 'Ohne Namen']); } });
    // Das Kürzel im Kästchen braucht es nur, wenn zwei Unternehmen im Monat dieselbe Farbe haben
    const alleN = [...new Set([...[...je].filter(([t]) => t >= tage[0].t && t <= tage[tage.length - 1].t).flatMap(x => x[1]), ...offenePlaene().filter(p => p.t >= tage[0].t && p.t <= tage[tage.length - 1].t).map(p => p.kunde.trim() || 'Ohne Namen')])], schlicht = new Set(alleN.map(n => u(n))).size === alleN.length;
    const felder = tage.map((e, k) => {
      const i = (e.t - montag(e.t)) / TAG, namen = [...new Set(je.get(e.t) || [])], g = grundAm(e.t), nach = !namen.length && nachMin(e.t), fest = feiertag(e.t), fehlt = erfasst && !e.da && e.t < heute() && i < 5 && !fest;
      const plan = namen.length || nach ? [] : offenePlaene().filter(p => p.t === e.t), pn = [...new Set(plan.map(p => p.kunde.trim() || 'Ohne Namen'))], pm = plan.reduce((x, p) => x + rechne(planTag(p)).min, 0), da = namen.length ? namen : pn;
      for (const n of da) farbig.set(n, (farbig.get(n) || 0) + e.min + pm); if (plan.length) zeigt.plan = true; if (nach) zeigt.nach = true;
      const art = namen.length > 1 ? 'G-drei G-zwei' : namen.length ? '' : nach ? 'G-ueber' : pn.length ? 'geplant' + (pn.length > 1 ? ' G-drei' : '') : fest ? 'feiertag' : fehlt ? 'fehlt' : i > 4 ? 'wochenende' : '';
      const zeichen = da.length ? (schlicht && da.length === 1 ? '' : kurzname(da[0])) : nach ? sym('Lohn', 16) : g && !festfrei(e.t) ? sym(monatSym[g], 16) : fest ? sym('Feiertag', 16) : fehlt ? sym('Ansehen', 16) : '';
      const zahl = namen.length || nach ? (e.min ? std(e.min) : '') : pn.length ? (pm ? std(pm) : '') : e.frei ? std(e.frei) : fehlt ? 'fehlt' : '';
      const worte = [e.t === heute() && 'Heute', tagkurz(e.t), fest, ...namen, nach && NACH, ...pn.map(n => n + ', geplant'), !namen.length && g && GRUND[g][0], fehlt && !pn.length ? 'fehlt' : /\d/.test(zahl) && zahl + ' Stunden'].filter(Boolean).map(esc).join(', ');
      return `<button type="button" data-akt="monatstag" data-t="${e.t}" class="tag${ansicht.tag === e.t ? ' an' : ''} ${art}${g && !da.length && !nach && !festfrei(e.t) ? ' g-' + g : ''}${schlicht && da.length === 1 ? ' schlicht' : ''}${da.length ? ' ohne-u' : ''}${e.t === heute() ? ' heute' : ''}" ${da.length ? u(da[0]) : ''}${k ? '' : ` style="grid-column:${i + 1}"`} aria-label="${worte}">${namen.length > 1 ? namen.slice(0, 2).map(n => `<i class="G-haelfte ohne-u" ${u(n)}></i>`).join('') : ''}<span class="oben"><span>${k + 1}</span>${zeichen}</span><span class="std">${zahl}</span>${da.length > 1 ? `<span class="G-unten" ${u(da[1])}>${kurzname(da[1])}${da.length > 2 ? ' +' + (da.length - 2) : ''}</span>` : ''}</button>`;
    }).join('');
    const feste = tage.filter(e => feiertag(e.t)), leerer = !farbig.size && !zeigt.nach, l = [...[...farbig].sort((x, y) => y[1] - x[1]).map(([n]) => `<li><i class="ohne-u" ${u(n)}></i>${esc(n)}</li>`), zeigt.plan && '<li><i class="mo-plan"></i>Geplant</li>', zeigt.nach && `<li>${sym('Lohn', 16)}Aus Abrechnung</li>`,
      ...(leerer ? feste.map(e => `<li>${sym('Feiertag', 16)}${feiertag(e.t)}${e.frei ? ` zählt ${std(e.frei)} Std.` : ''}</li>`) : feste.length ? [`<li>${sym('Feiertag', 16)}Feiertag</li>`] : [])].filter(Boolean);
    return `<div class="kalender">${TAGE.map(n => `<span class="wt" aria-hidden="true">${n.slice(0, 2)}</span>`).join('')}${felder}</div>${l.length ? `<ul class="legende">${l.join('')}</ul>` : ''}`;
  }
  // Unternehmen mit Kürzel, Stunden und Anteil; liste = [Name, Minuten, Text darunter]. kopf = Text links neben dem Ring, mitte wie bei firmenring
  function firmenanteile(liste, alles, kopf = '', mitte) {
    const l = liste.filter(x => x[1] > 0), balken = l.length > 1 && alles ? `<div class="anteilbalken" aria-hidden="true">${l.map(([n, m]) => `<i class="ohne-u" ${u(n)} style="flex:${m} 1 0"></i>`).join('')}</div>` : '';
    return `${kopf ? `<div class="mo-firmenkopf"><div>${kopf}</div></div>` : ''}${balken}<div class="liste">${liste.map(([name, m, unten]) => `<button type="button" class="zeile zeile-frei" ${name === 'Ohne Namen' || name === NACH ? 'disabled' : `data-akt="firma" data-name="${esc(name)}"`}>${name === NACH ? '<span class="kz"></span>' : kz(name)}<span class="mitte rahmen-name"><span class="stark name mo-block">${esc(name)}</span><span class="klein leise mo-block">${unten}</span></span><span class="ende"><span class="stark mo-block">${std(m)} Std.</span><span class="klein leise mo-block">${alles ? Math.round(m / alles * 100) : 0} %</span></span></button>`).join('')}</div>`;
  }

  // Alles, was Monat und Lohn für einen Monat brauchen
  function monatswerte(jahr, monat) {
    const firmen = new Map(), art = { ...LEERART }, tage = new Set(); let alles = 0, offene = 0;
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
    const liste = [...firmen].sort((x, y) => y[1].min - x[1].min), feste = [...feiertage(jahr)].filter(([ms]) => new Date(ms).getUTCMonth() === monat);
    const ohne = Object.keys(GRUND).flatMap(k => daten[k]).filter(t => { const d = new Date(t); return d.getUTCFullYear() === jahr && d.getUTCMonth() === monat && !festfrei(t) && !daten.feier.includes(t); }).sort((a, b) => a - b).map(t => [t, freiMin(montag(t), (t - montag(t)) / TAG), grundAm(t)]), frei = ohne.reduce((x, e) => x + e[1], 0), weg = ohne.reduce((x, e) => x + unbezahlt(montag(e[0]), (e[0] - montag(e[0])) / TAG), 0), festMin = ms => grundZaehlt(ms) === 'feier' ? freiMin(montag(ms), (ms - montag(ms)) / TAG) : 0, fest = feste.reduce((x, [ms]) => x + festMin(ms), 0);
    return { alles, art, tage, liste, feste, ohne, frei, weg, fest, festMin, offene };
  }
  const lohnFuer = (jahr, monat, w = monatswerte(jahr, monat)) => zahl(daten.lohn.stunde) ? lohnwerte(w.alles, w.art, w.frei, w.fest, w.weg, w.ohne.filter(e => e[2] === 'urlaub').reduce((x, e) => x + e[1], 0), jahr, monat) : null;

  function vMonat() {
    const { jahr, monat } = ansicht, w = monatswerte(jahr, monat), { alles, art, tage, liste, feste, ohne, frei, weg, fest, festMin, offene } = w, tagzahl = n => n === 1 ? '1 Tag' : n + ' Tage', name = MONATE[monat];
    const zeile = (links, unten, rechts) => `<div class="zeile"><span class="mitte"><span class="stark mo-block">${links}</span><span class="klein leise mo-block">${unten}</span></span><span class="ende stark mo-ende">${rechts}</span></div>`;
    const kommt = Date.UTC(jahr, monat + 1, 1) > heute(), planT = Math.max(Date.UTC(jahr, monat, 1), heute()), nichts = !liste.length && !ohne.length, imMonat = t => t >= Date.UTC(jahr, monat, 1) && t < Date.UTC(jahr, monat + 1, 1);
    if (ansicht.art === 'lohnseite') {
      const kopfL = kopfPfeile('Lohn', `${name} ${jahr}`, ['monatzurueck', 'Voriger Monat'], ['monatvor', 'Nächster Monat'], '', ['monat', ISO(Date.UTC(jahr, monat, 1))]);
      return `${kopfL}<div class="seite"><div class="reiter" role="tablist" aria-label="Auswertung">${[['lohn', 'Lohn'], ['konto', 'Stundenkonto']].map(([k, n]) => `<button type="button" role="tab" data-akt="reiter" data-k="${k}" aria-selected="${k === reiter}">${n}</button>`).join('')}</div>${reiter === 'konto' ? kontokaesten(jahr, monat, w) : lohnkaesten(jahr, monat, w)}<button type="button" class="ka fz lohnlink" data-akt="lohn"><span class="mitte"><b class="fz-name">Lohn und Arbeitszeit</b><span class="fz-unten">Vertrag, Zuschläge und Steuer eintragen</span></span></button></div>`;
    }
    const s = wochenstd() ? wochenstd() * 260 : 0, ges = alles + frei + fest, plan = offenePlaene().filter(p => imMonat(p.t)).reduce((x, p) => x + rechne(planTag(p)).min, 0), p100 = x => x / Math.max(s, 1) * 100;
    // Womit die Stunden über „Gearbeitet“ hinaus zusammenkommen: Feiertag, Urlaub, krank, ohne Einsatz
    const neben = [...ZAEHLT.map(k => [GRUND[k][0], ohne.reduce((x, e) => x + (e[2] === k ? e[1] : 0), 0)]), ['Feiertag', fest]].filter(x => x[1]);
    const tagE = ansicht.tag && imMonat(ansicht.tag) ? tageszeilen(ansicht.tag).filter(istDienst) : [], eT = tagE.find(e => e.key === ansicht.tagk) || tagE[0]; heuteOffen = null;
    const zettelM = daten.zettel.filter(z => z.tage.some((t, i) => t && imMonat(z.mo + i * TAG))).sort((a, b) => b.mo - a.mo), offenZ = zettelM.filter(z => !erledigt(z)).length;
    const r = monatsrechnung(alles, ohne, fest, weg), vorbei = !kommt, fl = fehlliste(jahr, monat), fn = +(/>(\d+) Tage? ohne Eintrag/.exec(fl) || [])[1] || 0, km = kmMonatZeile(jahr, monat);
    const k = kaesten('monat', [
      { k: 'haupt', name: `Stunden im ${name}`, unten: s ? `von ${std(s)} Stunden` : 'gearbeitet und geplant', wert: std(ges), auf: () => eT ? dienstbox(eT, '<button type="button" class="zuk" data-akt="monatssumme">Monat</button>') + (tagE.length > 1 ? `<div class="wa">${tagE.filter(e => e !== eT).map(e => `<button type="button" class="ohne-u" ${u(e.firma)} data-akt="monatstag" data-t="${e.t}" data-k="${e.key}"><i></i><span class="name">${esc(e.wer)}</span></button>`).join('')}</div>` : '')
        : `${kLab(`Stunden im ${name}`)}${kGross(std(ges), s ? `<small>von ${std(s)}</small>` : '<small>Stunden</small>')}${s ? kBalken([[p100(Math.min(ges, s))], [p100(Math.max(0, Math.min(plan, s - ges))), 'p']]) : ''}${nichts ? `<p class="lb">${kommt ? 'Noch ist nichts eingetragen. Tipp im Kalender auf einen Tag.' : 'In diesem Monat ist nichts eingetragen.'}</p>${kommt ? kKnoepfe([['Dienst planen', `data-akt="planen" data-t="${planT}"`]]) : ''}` : ''}${kFakten([['Gearbeitet', std(alles)], ...neben.map(([n, m]) => [n, std(m)]), ['Arbeitstage', tage.size], plan && ['Geplant', std(plan)], r && ['Konto', !vorbei && r.d < 0 ? 'läuft noch' : vzStd(r.d)]])}${offene ? `<p class="lb mo-offen">Davon ${std(offene)} Std. noch ohne Unterschrift vom Kunden.</p>` : ''}` },
      fl && fn ? { k: 'fehlt', name: `${tagzahl(fn)} ohne Eintrag`, unten: 'Bitte noch nachtragen', ton: 'gelb', auf: () => fl } : null,
      zettelM.length ? { k: 'zettel', name: 'Stundenzettel', unten: offenZ ? `${offenZ} noch offen` : 'Alle fertig', wert: zettelM.length, auf: () => `${abschnitt('Stundenzettel')}${zettelM.map(zettelzeile).join('')}` } : null,
      r ? { k: 'konto', name: 'Stundenkonto', unten: `${std(r.ist)} von ${std(r.ziel)} Std.${vorbei || r.d >= 0 ? '' : ', es fehlen noch'}`, wert: vorbei || r.d >= 0 ? vzStd(r.d) : std(-r.d), ton: Math.abs(r.d) < .3 || !vorbei && r.d < 0 ? '' : r.d > 0 ? 'plus' : 'minus', auf: () => `${monatsstand(jahr, monat, alles, ohne, fest, weg)}${kKnoepfe([['Ganzes Stundenkonto', 'data-akt="zumkonto"']])}` } : null,
      liste.length ? { k: 'firmen', name: 'Firmen', unten: `Bei ${liste.filter(x => x[0] !== NACH).length} gearbeitet`, wert: `${std(alles)}`, auf: () => `${abschnitt('Firmen')}${firmenanteile(liste.map(([n, e]) => [n, e.min, tagzahl(e.tage.size)]), alles)}` } : null,
      ohne.length ? { k: 'ohne', name: 'Nicht gearbeitet', unten: tagzahl(ohne.length), wert: frei ? std(frei) : '', auf: () => `${abschnitt('Nicht gearbeitet')}${bloecke(ohne).map(b => zeile(GRUND[b.g][0], b.n > 1 ? `${tagkurz(b.von)} – ${tagkurz(b.bis)}, ${b.n} Tage` : tagkurz(b.von), b.g === 'abgelehnt' ? 'unbezahlt' : b.g === 'ausgleich' || b.g === 'frei' ? '0,00 Std.' : wochenstd() ? std(b.min) + ' Std.' : '–')).join('')}` } : null,
      feste.length ? { k: 'feste', name: feste.length === 1 ? feste[0][1] : 'Feiertage', unten: feste.length === 1 ? tagkurz(feste[0][0]) : feste.map(([ms]) => kurz(ms)).join(', '), wert: fest ? std(fest) : '', auf: () => `${abschnitt('Feiertage', '<span class="leise">NRW</span>')}${feste.map(([ms, n]) => zeile(n.replace('nachtstag', 'nachts&shy;tag'), `${TAGE[(ms - montag(ms)) / TAG].slice(0, 2)} ${datum(ms)}${festMin(ms) ? ', Dienst ausgefallen' : zettelMin(ms) ? ', gearbeitet' : ''}`, wochenstd() ? std(zettelMin(ms) || festMin(ms)) + ' Std.' : '–')).join('')}` } : null,
      km ? { k: 'auto', name: 'Auto', unten: 'Zur Arbeit und privat', wert: '', auf: () => km } : null,
      { k: 'listen', name: 'Monatsbericht', unten: 'Als Excel ansehen und verschicken', auf: () => `${abschnitt('Monatsbericht')}<p class="lb">Jeder Tag in einer Zeile. Die Jahresliste hilft auch bei der Steuer.</p><div class="wa eins"><button type="button" data-akt="monatexcel">Excel-Liste ${name}</button><button type="button" data-akt="jahr">Jahresliste ${jahr}</button>${monatsinhalt(jahr, monat).leer ? '' : `<button type="button" class="rot" data-akt="monatweg">${name} komplett löschen</button>`}</div>` }
    ]);
    const { haupt, ...rest } = k;
    return `${kopfPfeile(name, String(jahr), ['monatzurueck', 'Voriger Monat'], ['monatvor', 'Nächster Monat'], '', ['monat', ISO(Date.UTC(jahr, monat, 1))])}<div class="seite">${haupt}<div class="ka kalkarte" data-kk="kal">${monatskalender(jahr, monat)}</div>${Object.values(rest).join('')}</div>`;
  }
  // Lohn: was am Ende bleibt, darunter der Weg dahin
  function lohnkaesten(jahr, monat, w) {
    const l = lohnFuer(jahr, monat, w), im = `${MONATE[monat]}`, g = daten.geprueft[schluessel(jahr, monat)], zeilen = l && [[l.fix ? 'Fester Monatslohn' : 'Stundenlohn', euro(l.grund), `${std(l.stunden * 60)} Std. × ${euro(l.satz)}${!l.fix && l.fest ? ', mit Feiertag' : ''}`], l.abzug && ['− Fehltag entschuldigt', euro(l.abzug), `${std(l.weg)} Std. × ${euro(l.satz)}`], l.aus && ['+ Aus dem Stundenkonto', euro(l.auszahlung), `${std(l.aus * 60)} Std. × ${euro(l.basis)}`], ...l.extra.map(([n, m, p, b]) => ['+ ' + n, euro(b), `${std(m)} Std. × ${String(p).replace('.', ',')} % von ${euro(l.basis)}`]), ['= Brutto', euro(l.brutto)]].filter(Boolean);
    const n = l && l.netto, da = n && !n.mini, vers = da ? n.ab.filter(x => /versicherung/.test(x[0])) : [], steuer = da ? n.ab.filter(x => !/versicherung/.test(x[0])) : [], sum = x => x.reduce((a, e) => a + e[1], 0), hundert = da ? Math.round(n.netto / l.brutto * 100) : 0;
    const pruefen = { k: 'pruefen', name: 'Lohnabrechnung', unten: g ? gepruefttext(g).split(',')[0] : 'Mit deinen Zetteln vergleichen', auf: () => pruefjahr(jahr, monat) };
    const leerer = !l ? { k: 'netto', name: 'Lohn', unten: '', auf: () => zahl(daten.lohn.stunde) ? `${kLab('Lohn im ' + im)}<h2>Noch keine Stunden</h2><p class="lb">In diesem Monat ist noch nichts eingetragen.</p>` : `<h2>Was bleibt dir übrig?</h2><p class="lb">Trag deinen Stundenlohn ein. Dann schätzt die App dein Brutto und Netto.</p>${kKnoepfe([['Lohn eintragen', 'data-akt="lohn"']])}` } : null;
    const mehrsteuer = da && steuer.length;
    const alt = l ? [1, 2, 3].map(x => { const d = new Date(Date.UTC(jahr, monat - x, 1)), a = lohnFuer(d.getUTCFullYear(), d.getUTCMonth()); return a && [d, a.netto && !a.netto.mini ? a.netto.netto : a.brutto]; }).filter(Boolean) : [];
    return alleKaesten('lohn', [leerer,
      l && { k: 'netto', name: 'Das bleibt dir', unten: 'geschätzt aus deinen Stunden', wert: da ? euro(n.netto) : '–', auf: () => da ? `${kLab(`Im ${im} bleiben dir`)}${kGross(deut(n.netto), '€')}<p class="lb">geschätzt aus deinen Stunden${l.fix ? '' : jahr * 12 + monat === new Date(heute()).getUTCFullYear() * 12 + new Date(heute()).getUTCMonth() ? ' bis heute' : ''}</p>${kBalken([[n.netto / l.brutto * 100], [sum(vers) / l.brutto * 100, 'b2'], [sum(steuer) / l.brutto * 100, 'b3']])}<p class="lb unterbalken">${hundert} von 100 Euro bleiben bei dir, ${euro(sum(vers) + sum(steuer))} gehen ab</p>${n.wagen ? `<p class="lb">Dein Firmenwagen wird mit ${euro(n.wagen)} versteuert, aber nicht ausgezahlt. Steuerpflichtig zusammen: ${euro(n.st)}</p>` : ''}${jahr !== n.werte.jahr ? hinweis('gelb', 'Ansehen', `<b>Gerechnet mit den Werten von ${n.werte.jahr}</b><br>Für ${jahr} hat die App keine eigenen Steuerwerte und Beiträge.`) : n.werte.vorlaeufig ? hinweis('gelb', 'Ansehen', `<b>Noch nicht endgültig</b><br>${n.werte.vorlaeufig}`) : ''}${kKnoepfe([['Abrechnung prüfen', 'data-akt="pruefen"']])}${nettohilfe(n)}` : n ? `${kLab('Netto im ' + im)}<h2>Minijob</h2><p class="lb">Bis ${n.werte.mini} € im Monat rechnet die App kein Netto.</p>` : `${kLab('Netto im ' + im)}<h2>Deine Steuerklasse fehlt</h2><p class="lb">Für das Netto trag deine Steuerklasse ein.</p>${kKnoepfe([['Steuer und Firmenwagen eintragen', 'data-akt="lohn"']])}` },
      l && { k: 'brutto', name: 'Brutto', unten: l.fix ? 'Monatslohn und Zuschläge' : 'nach echten Stunden', wert: euro(l.brutto), auf: () => `${kLab(`Brutto im ${im}${l.fix || !l.jetzt ? '' : ' bis heute'}`)}${kGross(deut(l.brutto), '€')}${kListe(zeilen)}${wochenstd() || daten.lohn.art === 'stunden' ? '' : '<p class="lb">Trag unten bei „Lohn und Arbeitszeit“ deine Stunden pro Woche ein, dann rechnet die App mit dem festen Monatslohn.</p>'}${bruttohilfe(l)}${l.fix ? auszahlfeld(l) : ''}` },
      vers.length && { k: 'vers', name: 'Versicherungen', unten: 'werden abgezogen', wert: '− ' + euro(sum(vers)), auf: () => `${kLab(`Versicherungen im ${im}`)}${kGross(deut(sum(vers)), '€')}${kListe(vers.map(([a, b]) => [a, euro(b)]))}` },
      da && { k: 'steuer', name: 'Lohnsteuer', unten: mehrsteuer ? 'wird abgezogen' : 'fällt nicht an', wert: '− ' + euro(sum(steuer)), auf: () => `${kLab(`Steuer im ${im}`)}${kGross(deut(sum(steuer)), '€')}${kListe((steuer.length ? steuer : [['Lohnsteuer', 0]]).map(([a, b]) => [a, euro(b)]))}` },
      pruefen]) + (alt.length ? `<h2 class="ue">Frühere Monate</h2><div class="zw">${alt.map(([d, b]) => `<button type="button" class="ka klm" data-akt="zumonat" data-m="${d.getUTCMonth()}" data-j="${d.getUTCFullYear()}">${MONATE[d.getUTCMonth()]}<b>${euro(b)}</b></button>`).join('')}</div>` : '');
  }
  function kontokaesten(jahr, monat, w) {
    if (!wochenstd()) return alleKaesten('konto', [{ k: 'leer', name: '', auf: () => `<h2>Dein Stundenkonto</h2><p class="lb">Trag deine Stunden pro Woche ein. Dann siehst du hier Plus und Minus.</p>${kKnoepfe([['Stunden eintragen', 'data-akt="lohn"']])}` }]);
    const { alles, art, ohne, fest, weg } = w, r = monatsrechnung(alles, ohne, fest, weg), konto = kontoliste(jahr, monat), wochen = wochenliste(jahr, monat), arten = stundenarten(art, alles), vorbei = Date.UTC(jahr, monat + 1, 1) <= heute(), stand = (/<span class="zahl-klein">([^<]+)</.exec(konto) || [])[1] || '', summeA = art.sa + art.so + art.ft + art.nurna;
    return alleKaesten('konto', [
      r && { k: 'monat', name: MONATE[monat], unten: `${std(r.ist)} von ${std(r.ziel)} Std.`, wert: vzStd(r.d), ton: Math.abs(r.d) < .3 ? '' : r.d > 0 ? 'plus' : vorbei ? 'minus' : '', auf: () => monatsstand(jahr, monat, alles, ohne, fest, weg) },
      konto && { k: 'konto', name: 'Stundenkonto', unten: 'alle Monate zusammen', wert: stand, ton: stand.startsWith('+') ? 'plus' : stand.startsWith('−') ? 'minus' : '', auf: () => konto },
      wochen && { k: 'wochen', name: 'Woche für Woche', unten: 'Plus und Minus', auf: () => wochen },
      arten && { k: 'arten', name: `Wochenende, Feiertag${zahl(daten.lohn.na) ? ', Nacht' : ''}`, unten: 'Stunden mit Zuschlag', wert: std(summeA), auf: () => arten },
      !r && !konto && !wochen && !arten && { k: 'leer', name: '', auf: () => '<h2>Noch nichts zu rechnen</h2><p class="lb">Sobald in diesem Monat etwas eingetragen ist, siehst du hier dein Stundenkonto.</p>' }]);
  }

  /* ---------- Abrechnung prüfen ---------- */
  async function pruefeAbrechnung(bytes, passwort, datei) {
    const { jahr, monat } = ansicht.a || ansicht, laedt = { art: 'abrechnung', jahr, monat, laedt: true };
    ansicht = laedt; zeige(); await new Promise(r => setTimeout(r, 40)); let neu;
    try { neu = { art: 'abrechnung', a: await Abrechnung.lesen(bytes, passwort) }; }
    catch (e) {
      neu = { art: 'abrechnung', jahr, monat, datei, bytes: e.message === 'passwort' ? bytes : null, grund: e.message, fehler: { passwort: passwort ? 'Das Passwort stimmt nicht.' : '', verschluesselung: 'Diese Art Passwortschutz kann die App nicht öffnen.', unbekannt: 'Darin habe ich keine Abrechnung erkannt. Die App kann nur Abrechnungen lesen, die so aufgebaut sind wie die von LeViva, und keine Fotos oder Scans.' }[e.message] ?? 'Die Datei lässt sich nicht lesen.' };
    }
    if (ansicht !== laedt) return; // inzwischen abgebrochen
    ansicht = neu; zeige(); const f = $('#pw'); if (f) f.focus();
  }
  // Was die App für einen Monat kennt, je Tag: gearbeitete Minuten und freie Minuten mit Grund
  // Alles, was in einem Monat eingetragen ist (für „Monat löschen“)
  function monatsinhalt(jahr, monat) {
    const drin = t => { const d = new Date(t); return d.getUTCFullYear() === jahr && d.getUTCMonth() === monat; }, k = schluessel(jahr, monat);
    const tage = daten.zettel.reduce((x, z) => x + z.tage.filter((v, i) => v && drin(z.mo + i * TAG)).length, 0);
    const gruende = Object.keys(GRUND).reduce((x, g) => x + daten[g].filter(drin).length, 0), nach = Object.keys(daten.nachtrag).filter(t => drin(+t)).length;
    const leerzettel = daten.zettel.filter(z => !z.tage.some(Boolean) && drin(z.mo)).length;
    const geplant = offenePlaene().filter(g => drin(g.t)).length;
    return { drin, k, tage, gruende, nach, leerzettel, geplant, leer: !tage && !gruende && !nach && !leerzettel && !geplant && !daten.geprueft[k] && !daten.ausgezahlt[k] };
  }
  function monatstage(jahr, monat) {
    const tage = new Map(), art = { ...LEERART };
    for (let t = Date.UTC(jahr, monat, 1); new Date(t).getUTCMonth() === monat; t += TAG) {
      const mo = montag(t), i = (t - mo) / TAG, e = { t, min: 0, zettel: false, grund: grundZaehlt(t) && grundZaehlt(t) !== 'feier' ? GRUND[grundZaehlt(t)][0] : grundZaehlt(t) ? 'Feiertag frei' : feiertag(t) && i < 5 ? 'Feiertag frei' : '' };
      for (const z of daten.zettel) if (z.mo === mo && z.tage[i]) { e.zettel = true; e.min += rechne(z.tage[i]).min; const b = besondere(mo, i, z.tage[i]); for (const k in art) art[k] += b[k]; }
      const n = nachMin(t); if (n) { e.min += n; e.nach = true; const b = tagart(t, n); for (const k in art) art[k] += b[k]; }
      e.weg = unbezahlt(mo, i); e.frei = freiMin(mo, i); e.da = e.zettel || !!grundAm(t) || !!e.nach; tage.set(new Date(t).getUTCDate(), e);
    }
    return { tage, art };
  }
  const deut = (z, st = 2) => z.toLocaleString('de-DE', { minimumFractionDigits: st, maximumFractionDigits: st });
  // Zeile „Name … Wert“ in einer Karte; art 'summe' = mit Strich darüber
  const wertzeile = (name, unten, wert, art = '') => `<div class="J-wert ${art}"><dt>${name}${unten ? `<span class="klein leise">${unten}</span>` : ''}</dt><dd>${wert}</dd></div>`;
  // Tabelle App gegen Abrechnung; zeilen = [Name, App, Abrechnung, Unterschied, fett]
  const vergleichstabelle = (zeilen, erste = '') => `<div class="karte J-tab"><div class="H-rahmen"><table class="H-tab"><thead><tr><th scope="col">${erste}</th><th scope="col">App</th><th scope="col">Abrechnung</th><th scope="col" aria-label="Unterschied">+/−</th></tr></thead><tbody>${zeilen.map(([n, x, y, d, fett]) => `<tr${fett ? ' class="H-stark"' : ''}><th scope="row">${n}</th><td>${x}</td><td>${y}</td><td>${d}</td></tr>`).join('')}</tbody></table></div></div>`;
  // Alles rund um die Datei: wählen, Passwort, lesen, unlesbar
  function vAbrechnungDatei() {
    const name = 'Abrechnung prüfen';
    if (ansicht.laedt) return `${kopf(name, '', 'pruefen', 'Abbrechen')}<div class="oben-feld J-schmal"></div><div class="blatt-unten J-mitte"><div role="status">${tagbild()}<span class="kreisel kreisel-gross" aria-hidden="true"></span><h2 class="titel">Abrechnung wird gelesen&nbsp;…</h2><p class="leise">Alles bleibt auf diesem Gerät.</p></div></div>`;
    if (ansicht.bytes) return `${kopf(name, '', 'pruefen', 'Abbrechen')}
      <div class="oben-feld J-geschuetzt"><span class="rund">${sym('Passwort')}</span><div><p class="stark">Die PDF ist geschützt</p>${ansicht.datei ? `<p class="klein">${esc(ansicht.datei)}</p>` : ''}</div></div>
      <div class="blatt-unten"><div class="feld J-pw${ansicht.fehler ? ' fehler' : ''}"><label><span class="feld-name">Passwort der PDF</span><span class="feld-kasten"><input type="password" id="pw" autocomplete="off" placeholder="Passwort eingeben"${ansicht.fehler ? ' aria-invalid="true" aria-describedby="pwfehler"' : ''}></span></label>${ansicht.fehler ? `<p class="feld-hinweis rot" id="pwfehler" role="alert">${sym('Dringend', 20)}<span>${ansicht.fehler}</span></p>` : ''}</div>
      <p class="leise J-rat">${ansicht.fehler ? 'Prüf große und kleine Buchstaben.' : 'Du bekommst es von deiner Firma.'} Die App speichert es nicht.</p></div>
      <div class="fest"><button type="button" class="k k-voll k-gross haupt" data-akt="pwoeffnen">Öffnen</button></div>`;
    const waehlen = text => `<div class="fest"><button type="button" class="k k-voll k-gross" data-akt="abrechnung">${sym('Einlesen', 22)}${text}</button></div>`;
    if (ansicht.fehler) {
      const [t, text, rat] = ansicht.grund === 'unbekannt' ? ['Keine Abrechnung erkannt', 'Die App kann nur Abrechnungen lesen, die so aufgebaut sind wie die von LeViva, und keine Fotos oder Scans.', 'Öffne die Mail oder das Portal deiner Firma und sichere die Abrechnung als PDF in „Dateien“. Wähl sie danach hier aus.']
        : ansicht.grund === 'verschluesselung' ? ['Diese PDF lässt sich nicht öffnen', 'Diese Art Passwortschutz kann die App nicht öffnen.', 'Frag deine Firma nach einer PDF mit anderem Schutz.'] : ['Die Datei lässt sich nicht lesen', 'Vielleicht ist sie beschädigt.', 'Lade die Abrechnung noch einmal herunter und wähl sie dann neu aus.'];
      return `${kopf(name, '', 'monatauf')}<div class="oben-feld J-schmal"></div><div class="blatt-unten J-mitte"><div role="alert">${tagbild('suche')}<h2 class="titel">${t}</h2><p class="leise">${text}</p></div><div class="karte"><p class="stark">So geht es weiter</p><p>${rat}</p></div></div>${waehlen('Andere PDF auswählen')}`;
    }
    const punkt = (z, t, text) => `<li><span class="rund">${sym(z)}</span><span><span class="stark">${t}</span><span class="leise">${text}</span></span></li>`;
    return `${kopf(name, '', 'monatauf')}<div class="oben-feld J-bild">${tagbild()}</div>
      <div class="blatt-unten"><h2 class="zahl-klein J-frage">Stimmt deine Abrechnung?</h2><p class="leise">Die App vergleicht jeden Tag mit deinen Stundenzetteln. Den Monat erkennt sie selbst.</p>
      <ul class="J-punkte">${punkt('Passwort', 'Datei und Passwort bleiben geheim', 'Beides wird nicht gespeichert. Beim Abhaken merkt sich die App nur das Datum, die Zahl der abweichenden Tage und den Stand deines Stundenkontos.')}${punkt('Ohne-Internet', 'Alles bleibt auf diesem Gerät', 'Die Datei wird nirgends hingeschickt.')}${punkt('Stundenzettel', 'Nur die PDF aus dem Lohnprogramm', 'Sie muss so aufgebaut sein wie die von LeViva. Fotos und Scans kann die App nicht lesen.')}</ul></div>${waehlen('PDF auswählen')}`;
  }
  // Direkt nach dem Abhaken: Bestätigung mit dem, was gespeichert ist
  function vGeprueft(a, g) {
    const n = g.anders, wort = n ? `${tagzahl(n)} ${n === 1 ? 'weicht' : 'weichen'} ab` : n === 0 ? 'Alle Tage stimmen überein' : 'Ohne Zettel konnte die App nur den Lohn vergleichen';
    return `${kopf('Abrechnung prüfen', '', 'monatauf')}
      <div class="oben-feld J-fertig">${n === 0 ? `<div class="A-konfetti H-konfetti" aria-hidden="true">${[['mint', 7, 40, 9, 14, 20], ['koralle', 17, 12, 8, 12, -24], ['himmel', 26, 66, 12, 7, 35], ['gelb', 35, 22, 9, 13, 12], ['rosa', 66, 16, 8, 12, -18], ['limette', 74, 60, 12, 7, -40], ['mint', 83, 26, 8, 12, 28], ['koralle', 92, 58, 11, 7, 16], ['himmel', 89, 108, 8, 8, 45], ['gelb', 10, 104, 12, 7, -15], ['rosa', 20, 136, 8, 12, 30], ['limette', 78, 132, 9, 13, -30]].map(([f, x, y, w, h, r], i) => `<i data-u="${f}" style="left:${x}%;top:${y}px;width:${w}px;height:${h}px;rotate:${r}deg;animation-delay:${i * 30}ms"></i>`).join('')}</div>` : ''}<span class="H-punkt gruen">${sym('Erledigt', 60)}</span><h2 class="zahl-klein" role="status">${MONATE[a.monat]} ist geprüft</h2><p>${wort}</p></div>
      <div class="blatt-unten J-blatt">${abschnitt('Das merkt sich die App')}<dl class="karte J-werte">${wertzeile('Geprüft am', '', datum(g.am))}${wertzeile('Abweichende Tage', '', n ? n : n === 0 ? 'Keine' : 'Nicht verglichen')}${Number.isFinite(g.konto) ? wertzeile('Stundenkonto laut Abrechnung', '', vorz(g.konto) + '&nbsp;Std.', 'summe') : ''}</dl>
      <p class="leise J-rat">Datei und Passwort sind nicht gespeichert.${n ? ` Klär ${n === 1 ? 'den abweichenden Tag' : 'die abweichenden Tage'} am besten mit deiner Firma.` : ''}</p>
      <button type="button" class="k k-weich J-breit J-luft" data-akt="vergleich">Vergleich ansehen</button><button type="button" class="k k-leer J-breit" data-akt="hakenweg">Haken entfernen</button></div>
      <div class="fest"><button type="button" class="k k-voll k-gross" data-akt="monatauf">Zurück zum Lohn</button></div>`;
  }
  const vorz = (z, st = 2) => (z < 0 ? '−' : z > 0 ? '+' : '±') + deut(Math.abs(z), st);
  function vAbrechnung() {
    const a = ansicht.a, l = daten.lohn; if (!a) return vAbrechnungDatei();
    const { tage, art } = monatstage(a.jahr, a.monat), liste = [...tage.values()], da = liste.some(e => e.da), name = MONATE[a.monat];
    // Tage mit Stunden (oder „FE“) auf der Abrechnung, an denen die App noch gar nichts hat
    const fehlen = ansicht.fehlen = [...a.tage].filter(([nr, p]) => { const e = tage.get(nr); return e && !e.da && !e.frei && !e.weg && !festfrei(e.t) && (typeof p === 'number' ? p > 0 && p <= 24 : p === 'FE'); });
    const schonda = liste.filter(e => e.nach), fe = fehlen.some(x => x[1] === 'FE'), fehlt = new Set(fehlen.map(x => x[0]));
    const anders = [], gleich = []; let app = 0;
    for (const [nr, e] of tage) {
      const p = a.tage.get(nr), soll = (e.min + e.frei) / 60; app += soll;
      if (typeof p === 'string' ? e.min || (soll && !a.freiBezahlt) : Math.abs((p || 0) - soll) > .009) anders.push([e, p, soll, nr]);
      else if ((soll || p) && !fehlt.has(nr)) gleich.push([e, p, soll]);
    }
    if (da) ansicht.anders = anders.length;
    const haken = daten.geprueft[schluessel(a.jahr, a.monat)], vorher = daten.geprueft[a.monat ? schluessel(a.jahr, a.monat - 1) : schluessel(a.jahr - 1, 11)];
    if (haken && ansicht.fertig) return vGeprueft(a, haken);
    const stimmt = `<span role="img" aria-label="stimmt">${sym('Erledigt')}</span>`, diff = (x, y) => Math.abs(x - y) < .009 ? stimmt : `<span class="H-anders">${vorz(y - x)}</span>`;
    const wert = p => typeof p === 'string' ? `„${esc(p)}“` : p ? deut(p) : 'nichts', std2 = p => typeof p === 'number' && p ? deut(p) + '&nbsp;Std.' : wert(p), tag = t => TAGE[(t - montag(t)) / TAG].slice(0, 2) + ' ' + datum(t);
    const zeile = (n, m, x) => m || x ? [[n, deut(m / 60), deut(x ? x.stunden : 0), diff(m / 60, x ? x.stunden : 0)]] : [];
    const eigen = zahl(l.stunde), basis = zahl(l.basis) || eigen, neu = [['stunde', a.stundenlohn], ['basis', a.grundlohn], ['so', a.prozent.so], ['ft', a.prozent.ft], ['na', a.prozent.na]].filter(([k, v]) => v && zahl(l[k]) !== v);
    const ziel = (wochenstd() || 0) * 260 - liste.reduce((x, e) => x + e.weg, 0), fixzuwenig = festerLohn() && a.stunden < ziel / 60 - .02, rechen = a.arten.filter(x => !x.stimmt);
    const abweichend = anders.filter(x => !fehlt.has(x[3])), nurfehlt = fehlen.length && !abweichend.length, firmen = t => [...new Set(daten.zettel.filter(z => z.mo === montag(t) && z.tage[(t - z.mo) / TAG]).map(z => z.kunde.trim() || 'Ohne Namen'))];
    const kopfzeile = !da ? `Noch keine Zettel` : nurfehlt ? `${tagzahl(fehlen.length)} ${fehlen.length === 1 ? 'fehlt' : 'fehlen'} in der App` : anders.length ? `${tagzahl(anders.length)} ${anders.length === 1 ? 'weicht' : 'weichen'} ab` : 'Alle Tage stimmen überein', gut = da && !anders.length && !fehlen.length;
    const abhaken = art => `<button type="button" class="k ${art}" data-akt="abhaken">${sym('Erledigt', 22)}${name} als geprüft abhaken</button>`;
    return `${kopf('Abrechnung prüfen', '', 'monatauf')}
      <div class="oben-feld J-ergebnis"><section role="status" class="H-ergebnis ${gut ? 'gruen' : 'gelb'}"><span class="H-punkt">${sym(gut ? 'Erledigt' : 'Ansehen', 32)}</span><div><h2 class="zahl-klein">${kopfzeile}</h2><p>Abrechnung ${name} ${a.jahr}</p></div></section>
      ${kacheln([da ? kachel('App', `<span class="stark">${deut(app)}&nbsp;Std.</span>`) : '', kachel('Abrechnung', `<span class="stark">${deut(a.stunden)}&nbsp;Std.</span>`), da ? kachel('Unterschied', `<span class="stark">${Math.abs(app - a.stunden) < .009 ? 'Kein' : vorz(a.stunden - app) + '&nbsp;Std.'}</span>`) : ''])}</div>
      <div class="blatt-unten J-blatt">${haken ? hinweis('gruen', 'Erledigt', `<b>${gepruefttext(haken)}</b>`, '<button type="button" class="k k-weich k-klein J-imhinweis" data-akt="hakenweg">Haken entfernen</button>') : ''}
      ${da ? '' : hinweis('gelb', 'Ansehen', `<b>Noch keine Zettel für ${name}</b><br>Die App kann nur den Lohn vergleichen. Unten stehen die Stunden laut Abrechnung.`)}
      ${da && abweichend.length ? `${abschnitt('Abweichende Tage')}<p class="leise J-vor">Prüf zuerst, ob alle Zettel und freien Tage in der App sind.</p><div class="J-tage">${abweichend.map(([e, p, s]) => { const f = firmen(e.t), d = (typeof p === 'number' ? p : 0) - s, unten = [...f.map(esc), e.nach ? NACH : '', e.grund && (e.frei || !e.min) ? e.grund : ''].filter(Boolean).join(', ') || 'Kein Zettel', g = grundAm(e.t);
        return `<section class="karte"><div class="J-tagkopf">${f.length ? kz(f[0], 48) : `<span class="rund J-rund48">${sym(e.nach ? 'Lohn' : e.grund === 'Feiertag frei' ? 'Feiertag' : g ? GRUNDBILD[g] : 'Ansehen')}</span>`}<span><h3 class="titel">${tag(e.t)}</h3><span class="leise">${unten}</span></span></div><dl>${wertzeile('App', '', wert(s))}${wertzeile('Abrechnung', '', wert(p))}${wertzeile(d < 0 ? 'Weniger abgerechnet' : d > 0 ? 'Mehr abgerechnet' : 'Unterschied', '', `<span class="zahl-klein H-anders">${vorz(d)}</span>`, 'summe')}</dl></section>`; }).join('')}</div>${abweichend.some(x => typeof x[1] === 'string') ? '<p class="leise J-nach">Buchstaben wie „FE“ sind Kürzel der Firma für Tage ohne bezahlte Stunden. Frag nach, was sie bedeuten.</p>' : ''}` : ''}
      ${fehlen.length ? `${abschnitt(`Fehlende${fehlen.length === 1 ? 'n Tag' : ' Tage'} übernehmen`)}<p class="leise J-vor">${fehlen.length === 1 ? 'Er zählt' : 'Sie zählen'} dann in Monat, Jahr und Stundenkonto mit, ohne Uhrzeit und ohne Firma.</p>${da || fe ? `<dl class="karte J-werte">${fehlen.map(([nr, p]) => wertzeile(tag(Date.UTC(a.jahr, a.monat, nr)), p === 'FE' ? 'Wird als „Abgelehnt“ eingetragen' : '', std2(p))).join('')}</dl>` : ''}<div class="J-info">${sym('Info')}<p>Warst du krank oder im Urlaub? Trag das zuerst in der Woche ein, sonst ${fehlen.length === 1 ? 'zählt der Tag' : 'zählen die Tage'} als gearbeitet.</p></div>` : ''}
      ${schonda.length ? `${abschnitt('Übernommen', `<span class="anzahl">${schonda.length}</span>`)}<div class="karte J-uebernommen"><ul>${schonda.map(e => `<li><span class="rund gruen">${sym('Erledigt', 20)}</span><span class="stark">${tag(e.t)}</span><span class="stark">${deut(nachMin(e.t) / 60)}&nbsp;Std.</span></li>`).join('')}</ul><button type="button" class="k k-rot J-breit" data-akt="nachalle">${sym('Loeschen', 22)}Wieder entfernen</button></div><p class="leise J-nach">Aus einer Abrechnung. Trägst du später einen Zettel für einen dieser Tage ein, zählt nur der Zettel.</p>` : ''}
      ${fixzuwenig ? `<div class="J-abstand">${hinweis('gelb', 'Ansehen', `<b>Weniger Stunden bezahlt</b><br>Bezahlt sind ${deut(a.stunden)}&nbsp;Std., fest vereinbart ${std(ziel)}. Hast du einen Einsatz abgelehnt? Dann trag ihn in der Woche als „Abgelehnt“ ein. Sonst schau in deinen Vertrag oder frag nach.`, '<button type="button" class="k k-weich k-klein J-imhinweis" data-akt="nachstunden">Mit echten Stunden rechnen</button>')}</div>` : ''}
      ${da && gleich.length ? `<details class="J-gleich" data-auf="gleichetage"${auf.gleichetage ? ' open' : ''}><summary class="zeile"><span class="rund gruen">${sym('Erledigt')}</span><span class="mitte stark">${gleich.length === 1 ? '1 Tag stimmt' : gleich.length + ' Tage stimmen'} überein</span>${sym('Auf')}</summary>${vergleichstabelle(gleich.map(([e, p, s]) => [tagkurz(e.t).replace(' ', '&nbsp;') + (e.grund && e.frei ? `<span class="klein leise">${e.grund}</span>` : ''), wert(s), wert(p), stimmt]), 'Tag')}</details>` : ''}
      ${da ? `${abschnitt('Stunden')}${vergleichstabelle([['Gesamt', deut(app), deut(a.stunden), diff(app, a.stunden), true], ...zeile('Sonntag', zahl(l.so) ? art.zso : art.so, a.so), ...zeile('Feiertag', zahl(l.ft) ? art.zft : art.ft, a.ft), ...zeile('Nacht', art.zna, a.na), ...(a.konto === undefined ? [] : vorher && Number.isFinite(vorher.konto) ? [['Stunden&shy;konto', vorz(vorher.konto + app - a.stunden), vorz(a.konto), diff(vorher.konto + app - a.stunden, a.konto)]] : [['Stunden&shy;konto', '–', vorz(a.konto), '']])])}` : ''}
      ${abschnitt('Lohn laut Abrechnung')}<dl class="karte J-werte">${a.arten.map(x => wertzeile(esc(x.name), x.stunden ? `${deut(x.stunden)}&nbsp;Std. × ${euro(x.preis)}${x.stimmt ? '' : `<span class="feld-hinweis gelb">${sym('Ansehen', 20)}<span>Ergibt nach App ${euro(Math.round(x.stunden * x.preis * 100) / 100)}</span></span>`}` : '', euro(x.brutto))).join('')}${wertzeile('Brutto', '', euro(a.arten.reduce((x, y) => x + y.brutto, 0)), 'summe')}</dl>
      <p class="leise J-nach">${rechen.length ? 'Mindestens eine Zeile ist nicht richtig ausgerechnet.' : 'Alle Zeilen sind richtig ausgerechnet.'} Steuern und Netto prüft die App nicht.</p>
      ${a.stundenlohn ? `${abschnitt('Deine Lohnwerte')}${vergleichstabelle([['Stunden&shy;lohn', eigen, a.stundenlohn, euro], ['Grund&shy;lohn', basis, a.grundlohn, euro], ['Sonntag', zahl(l.so), a.prozent.so, x => x + '&nbsp;%'], ['Feiertag', zahl(l.ft), a.prozent.ft, x => x + '&nbsp;%'], ['Nacht', zahl(l.na), a.prozent.na, x => x + '&nbsp;%']].filter(x => x[2]).map(([n, x, y, f]) => [n, x ? f(x) : 'leer', f(y), x === y ? stimmt : `<span class="H-anders">${x ? vorz(y - x, f === euro ? 2 : 0) : 'anders'}</span>`]))}<p class="leise J-nach">Zuschläge rechnen mit dem Grundlohn.</p>${neu.length ? '<button type="button" class="k k-weich J-breit J-luft" data-akt="uebernimm">Werte der Abrechnung übernehmen</button>' : ''}` : ''}
      ${da ? '' : `${abschnitt('Stunden je Tag laut Abrechnung')}<dl class="karte J-werte">${[...a.tage].filter(x => x[1]).map(([nr, p]) => wertzeile(tag(Date.UTC(a.jahr, a.monat, nr)), '', std2(p))).join('')}${wertzeile('Gesamt', '', deut(a.stunden) + '&nbsp;Std.', 'summe')}</dl>`}
      ${!haken && fehlen.length ? abhaken('k-weich J-breit J-abstand') : ''}
      ${abschnitt('Deine Datei')}<p class="leise">Die App liest die Datei nur auf diesem Gerät. Datei und Passwort werden nicht gespeichert. Beim Abhaken merkt sie sich nur das Datum, die Zahl der abweichenden Tage und den Stand deines Stundenkontos.</p>
      <button type="button" class="k k-weich J-breit J-luft" data-akt="abrechnung">Andere Abrechnung wählen</button></div>
      <div class="fest">${fehlen.length ? `<button type="button" class="k k-voll k-gross" data-akt="nachholen">${sym('Plus', 22)}${tagzahl(fehlen.length)} übernehmen</button>` : haken ? '<button type="button" class="k k-voll k-gross" data-akt="monatauf">Zurück zum Lohn</button>' : abhaken('k-voll k-gross')}</div>`;
  }

  const monatstext = () => wochenstd() ? `${glatt(wochenstd() * 60)} Std. pro Woche sind im Schnitt ${std(wochenstd() * 260)} Std. im Monat.` : '';
  const lohnfehler = () => zahl(daten.lohn.woche) > 60 ? 'Bitte die Stunden pro Woche eintragen, nicht pro Monat.' : zahl(daten.lohn.na) && (daten.lohn.nv || '23:00') === (daten.lohn.nb || '06:00') ? 'Beginn und Ende der Nacht sind gleich.' : ['woche', 'stunde', 'basis', 'so', 'ft', 'na', 'kf', 'kinder', 'kvz', 'zuz', 'km'].some(k => String(daten.lohn[k] ?? '').trim() && zahl(daten.lohn[k]) === null) || (String(daten.lohn.wagen ?? '').trim() && betrag(daten.lohn.wagen) === null) ? 'Bitte nur Zahlen eintragen, zum Beispiel 7,5.' : '';

  /* ---------- Sicherung mit Passwort ---------- */
  // Oberer Teil von „Sicherung speichern“ und „Sicherung öffnen“
  const schloss = (name, text) => `<div class="oben-feld einr-kopf"><div class="einr-schloss"><span class="rund glas">${sym('Passwort')}</span><div><p><b>${name}</b></p><p class="klein">${text}</p></div></div></div>`;
  const pwfeld = (id, name, leer, auto, fehler = '') => `<div class="feld${fehler ? ' fehler' : ''}"><label><span class="feld-name">${name}</span><span class="feld-kasten"><input type="password" id="${id}" autocomplete="${auto}" placeholder="${leer}" enterkeyhint="go" aria-invalid="${!!fehler}"></span></label><p class="feld-hinweis rot" id="${id}fehler" role="alert">${fehlersatz(fehler)}</p></div>`;
  function vSichern() {
    return `${kopf('Sicherung speichern', '', 'abbruch', 'Abbrechen')}${schloss('Schütz deine Sicherung', 'Darin stehen deine Unterschrift, deine Zettel und dein Lohn. Mit Passwort kannst nur du sie lesen. Ohne Passwort kann das jeder, der die Datei hat.')}
      <div class="blatt-unten einr-pw"><div class="feldgruppe">${pwfeld('pw', 'Neues Passwort (mindestens 8 Zeichen)', 'Passwort eingeben', 'new-password')}${pwfeld('pw2', 'Passwort wiederholen', 'Noch einmal eingeben', 'new-password')}</div>
      ${hinweis('gelb', 'Ansehen', '<b>Schreib dir das Passwort auf.</b>', '<p>Die App speichert es nicht. Weißt du es nicht mehr, lässt sich diese Sicherung nie wieder öffnen.</p>')}</div>
      <div class="fest"><button type="button" class="k k-voll k-gross" data-akt="sichernmit">${sym('Sichern', 22)}Mit Passwort speichern</button><button type="button" class="k k-leer einr-breit" data-akt="sichernohne">Ohne Passwort speichern</button></div>`;
  }
  function vEntsperren() {
    return `${kopf('Sicherung öffnen', '', 'einrichten', 'Abbrechen')}${schloss('Diese Sicherung ist geschützt', esc(ansicht.datei || 'Gib das Passwort ein, mit dem du sie gespeichert hast.'))}
      <div class="blatt-unten einr-pw">${pwfeld('pw', 'Passwort dieser Sicherung', 'Passwort eingeben', 'off', ansicht.fehler)}${ansicht.fehler ? '<p class="leise">Prüf große und kleine Buchstaben.</p>' : ''}</div>
      <div class="fest"><button type="button" class="k k-voll k-gross" data-akt="entsperre">Öffnen</button></div>`;
  }

  /* ---------- Anleitung ---------- */
  const ANLEITUNGSBILD = '<svg aria-hidden="true" width="107" height="80" viewBox="0 0 240 180"><clipPath id="f-zettel"><rect x="34" y="14" width="172" height="152" rx="36"/></clipPath><g clip-path="url(#f-zettel)"><rect x="34" y="14" width="172" height="152" style="fill:var(--mulde)"/><rect x="34" y="40" width="172" height="74" style="fill:var(--weich)"/><rect x="34" y="136" width="172" height="30" style="fill:var(--nacht)"/></g><g transform="rotate(-6 120 104)"><rect x="82" y="50" width="76" height="100" rx="14" style="fill:var(--haupt)"/><path d="M98 76h44M98 94h44M98 112h26" style="fill:none;stroke:var(--auf-haupt);stroke-width:5;stroke-linecap:round;stroke-linejoin:round"/></g></svg>';
  function vAnleitung() {
    const l = [
      istIOS && !alsApp && ['Auf den Home-Bildschirm legen', 'Tippe unten auf „Teilen“ und dann auf „Zum Home-Bildschirm“. Öffne die App danach immer von dort.'],
      ['Einrichten', 'Trag deinen Namen ein und unterschreibe mit dem Finger. Wähle einmal das leere PDF „Zeitnachweise“ von LeViva aus.'],
      ['Stunden eintragen', 'Tippe in der Woche auf einen Tag, dann auf die Firma und die Zeit. Den Stundenzettel legt die App dabei selbst an. Zur nächsten Woche kannst du wischen.'],
      ['Unterschreiben lassen', 'Bist du bei einem Unternehmen für die Woche durch, tippe auf „Woche fertig“ und gib dem Kunden dein Handy. Er prüft Zeiten und Pausen und unterschreibt mit dem Finger. Deine Unterschrift setzt die App ein.'],
      ['PDF verschicken', 'Tippe auf „Verschicken“. Schick es deiner Firma und heb es selbst auf. Dann löscht die App die Kundenunterschrift.'],
      ['Sicherung machen', 'Speichere ab und zu eine Sicherung in den Einstellungen (oben auf „Mehr“). Ist das Handy weg, sind sonst auch deine Zettel weg.']].filter(Boolean);
    const satz = 'Zeiten eintragen, unterschreiben lassen, PDF verschicken.', da = ansicht.zurueck;
    return `${da ? `${kopf('Anleitung', '', da.art ? 'firmazu' : 'einrichten')}<div class="oben-feld einr-lohnkopf"><h2 class="zahl-klein">So funktioniert die App</h2><p class="leise">${satz}</p></div>`
      : `<div class="oben-feld einr-start"><div class="E-bild">${ANLEITUNGSBILD}</div><h1 class="zahl-klein">So funktioniert die App</h1><p>${satz}</p></div>`}
      <div class="blatt-unten"><ol class="E-schritte">${l.map(([n, x], i) => `<li><span class="rund" aria-hidden="true">${i + 1}</span><div><h3 class="kartentitel">${n}</h3><p>${x}</p></div></li>`).join('')}</ol>
      <p class="klein leise einr-schluss">Alles bleibt auf diesem Gerät. Es gibt kein Konto und keine Anmeldung. Die App passt nur zur Vorlage von LeViva und kennt die Feiertage in Nordrhein-Westfalen.</p></div>
      ${da ? '' : '<div class="fest"><button type="button" class="k k-voll k-gross" data-akt="los">Los geht’s</button></div>'}`;
  }

  const planTag = g => ({ von: g.von, bis: g.bis, p: g.p, sonst: '' });
  // Geplante Dienste sind nur eine Vorschau. Sobald der Nutzer den Tag selbst einträgt (gleiches Unternehmen oder sich überschneidende Zeit)
  // oder der Tag vorbei ist, zeigt und zählt die App den geplanten nicht mehr. Gespeichert bleibt er: Wird der Eintrag gelöscht, ist er wieder da.
  function planErledigt(g) {
    const mo = montag(g.t), i = (g.t - mo) / TAG, r = rechne(planTag(g)), s = streckeZu(g.kunde, g.ort);
    return daten.zettel.some(z => {
      const t = z.mo === mo && z.tage[i]; if (!t) return false;
      if (nk(z.kunde) === nk(g.kunde) || s && streckeZu(z.kunde, z.ort) === s) return true;
      const e = rechne(t); return e.von !== undefined && r.von !== undefined && e.von < r.bis && r.von < e.bis;
    });
  }
  const offenePlaene = () => daten.geplant.filter(g => g.t >= heute() && !planErledigt(g));
  /* ---------- Geplante Dienste in den iPhone-Kalender ---------- */
  // Die App kann den Kalender weder lesen noch ändern. Sie merkt sich deshalb, welche Termine übergeben wurden (daten.kalender),
  // gibt nur neue weiter und sagt, welche alten von Hand zu löschen sind.
  function kalenderStand() {
    const gleich = (k, g) => k.t === g.t && k.von === g.von && k.bis === g.bis && nk(k.kunde) === nk(g.kunde) && (!k.notiz || k.notiz === (g.notiz || '')), drin = daten.kalender || [];
    return { neu: offenePlaene().filter(g => !drin.some(k => gleich(k, g))).sort((x, y) => x.t - y.t || x.von.localeCompare(y.von)), da: drin.filter(k => k.t >= heute() && daten.geplant.some(g => gleich(k, g))), alt: drin.filter(k => k.t >= heute() && !daten.geplant.some(g => gleich(k, g))).sort((x, y) => x.t - y.t) };
  }
  // Ohne Ort und Adresse, damit das iPhone nicht ans Losfahren erinnert. Auch keine eigene Erinnerung
  function kalenderDatei(l) {
    const e = t => String(t).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1'), wann = (t, uhr, plus) => { const d = new Date(t), [h, m] = uhr.split(':'); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + plus, +h, +m).toISOString().replace(/[-:]|\.\d+/g, ''); };
    // Zeilen dürfen höchstens 75 Bytes lang sein, der Rest rückt in die nächste
    const falte = z => { const o = []; let k = '', n = 0; for (const c of z) { const b = new TextEncoder().encode(c).length; if (n + b > 73) { o.push(k); k = ' '; n = 1; } k += c; n += b; } return [...o, k].join('\r\n'); };
    const zeilen = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Stundenzettel//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...l.flatMap(g => {
      const text = [g.notiz, g.p.filter(p => p[0] && p[1]).map(p => `Pause ${p[0]} – ${p[1]}`).join(', ')].filter(Boolean).join('\n');
      return ['BEGIN:VEVENT', `UID:${g.id}@stundenzettel`, 'DTSTAMP:' + new Date().toISOString().replace(/[-:]|\.\d+/g, ''), 'DTSTART:' + wann(g.t, g.von, 0), 'DTEND:' + wann(g.t, g.bis, g.bis <= g.von ? 1 : 0), 'SUMMARY:' + e(g.kunde), ...(text ? ['DESCRIPTION:' + e(text)] : []), 'X-APPLE-TRAVEL-ADVISORY-BEHAVIOR:DISABLED', 'END:VEVENT'];
    }), 'END:VCALENDAR'];
    return new File([zeilen.map(falte).join('\r\n') + '\r\n'], 'Dienste.ics', { type: 'text/calendar' });
  }
  // Weg über Apples App „Kurzbefehle“: Der Nutzer legt den Kurzbefehl einmal selbst an, die App gibt ihm je Zeile einen Termin als JSON.
  // daten.kurz = eingerichtet und mit dem Probelauf geprüft (nur auf diesem Gerät, nicht in der Sicherung)
  const KURZNAME = 'Dienste eintragen';
  const wannIso = (t, uhr, plus = 0) => { const d = new Date(t), [h, m] = uhr.split(':'), x = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + plus, +h, +m), z = n => String(Math.abs(n)).padStart(2, '0'), o = -x.getTimezoneOffset(); return `${x.getFullYear()}-${z(x.getMonth() + 1)}-${z(x.getDate())}T${z(x.getHours())}:${z(x.getMinutes())}:00${o < 0 ? '-' : '+'}${z(Math.trunc(o / 60))}:${z(o % 60)}`; };
  const kurzTermin = g => JSON.stringify({ titel: g.kunde + (g.notiz ? ', ' + g.notiz : ''), start: wannIso(g.t, g.von), ende: wannIso(g.t, g.bis, g.bis <= g.von ? 1 : 0) });
  function starteKurzbefehl(l) {
    const k = document.createElement('a'); k.href = `shortcuts://run-shortcut?name=${encodeURIComponent(KURZNAME)}&input=text&text=${encodeURIComponent(l.map(kurzTermin).join('\n'))}`; document.body.append(k); k.click(); k.remove();
  }
  function vKurzbefehl() {
    const b = x => `<b class="stark">${x}</b>`, schritte = [
      ['Neuen Kurzbefehl anlegen', `Öffne Apples App ${b('Kurzbefehle')} und tippe oben rechts auf ${b('+')}. Tippe oben auf den Namen, dann auf „Umbenennen“, und nenn ihn genau so: ${b(KURZNAME)}`],
      ['Text aufteilen', `Such unten nach ${b('Text aufteilen')} und tippe es an. Tippe im Baustein auf das blasse Wort „Text“ und wähl ${b('Kurzbefehleingabe')}. Dahinter muss ${b('Neue Zeilen')} stehen.`],
      ['Wiederholen mit jedem', `Such nach ${b('Wiederholen mit jedem')} und tippe es an. Es nimmt von selbst den aufgeteilten Text. Darunter erscheint „Wiederholen beenden“.`],
      ['Wörterbuch aus Eingabe', `Such nach ${b('Wörterbuch aus Eingabe abrufen')} und tippe es an. Schieb es ${b('zwischen')} „Wiederholen“ und „Wiederholen beenden“. Im Baustein muss ${b('Objekt wiederholen')} stehen.`],
      ['Neues Ereignis', `Such nach ${b('Neues Ereignis hinzufügen')} und schieb es direkt unter das Wörterbuch, auch noch vor „Wiederholen beenden“.`],
      ['Die drei Felder füllen', `Setz bei Titel, Startdatum und Enddatum jeweils die Variable ${b('Wörterbuch')} ein. Tippe sie danach an und trag beim Schlüssel ein:</p><ul class="K-felder"><li>Titel: ${b('titel')}</li><li>Startdatum: ${b('start')}</li><li>Enddatum: ${b('ende')}</li></ul><p>Alles klein geschrieben. Den Ort lässt du leer.`],
      ['Fertig und testen', 'Tippe auf den Haken oder „Fertig“, komm hierher zurück und starte den Probelauf. Fragt das iPhone, ob der Kurzbefehl in den Kalender darf, erlaub es.']];
    return `${kopf('Einmal einrichten', '', 'kalender', 'Zurück')}<div class="oben-feld P-oben"><p class="leise">Das machst du nur einmal, es dauert ungefähr 10 Minuten. Danach reicht ein Tipp. Die Namen können auf deinem iPhone etwas anders heißen.</p><button type="button" class="k k-weich U-glas K-name" data-akt="kurzname">Namen „${KURZNAME}“ kopieren</button></div>
      <div class="blatt-unten"><ol class="E-schritte">${schritte.map(([n, x], i) => `<li><span class="rund" aria-hidden="true">${i + 1}</span><div><h3 class="kartentitel">${n}</h3><p>${x}</p></div></li>`).join('')}</ol><p class="klein leise einr-schluss">Der Probelauf trägt für morgen um 12 Uhr einen Termin „Test Stundenzettel“ ein. Den kannst du danach löschen.</p></div>
      <div class="fest"><button type="button" class="k k-voll k-gross" data-akt="kurztest">Probelauf starten</button></div>`;
  }
  function vKalender() {
    const { neu, da, alt } = kalenderStand(), zeile = g => `<span class="P-text"><span class="stark U-text">${esc(g.kunde)}</span>${g.notiz ? `<span class="klein leise U-text">${esc(g.notiz)}</span>` : ''}<span class="U-text">${tagvoll(g.t)}, ${g.von} – ${g.bis}</span></span>`;
    return `${kopf('In den Kalender', '', 'woche', 'Fertig')}<div class="oben-feld P-oben"><p class="P-zahl"><span class="zahl-mittel">${neu.length}</span><span class="titel">${neu.length === 1 ? 'neuer Dienst' : 'neue Dienste'}</span></p><p>${neu.length ? 'Noch nicht im Kalender von deinem iPhone.' : da.length ? 'Alle geplanten Dienste sind im Kalender.' : 'Plane zuerst einen Dienst oder lies deinen Plan ein.'}</p></div><div class="blatt-unten">
      ${alt.length ? `${abschnitt('Bitte im Kalender löschen')}<p class="leise">Diese Termine gelten nicht mehr. Die App kann sie nicht selbst entfernen. Lösch sie im Kalender und tippe sie dann hier an.</p><ul class="P-liste P-abstand">${alt.map(g => `<li class="karte fund kurz"><button type="button" class="P-kopf" data-akt="kalweg" data-i="${daten.kalender.indexOf(g)}" aria-label="Termin am ${datum(g.t)} ist gelöscht"><span class="haken" aria-hidden="true"><span></span></span>${zeile(g)}</button></li>`).join('')}</ul>` : ''}
      ${neu.length ? `${alt.length ? abschnitt('Neu für den Kalender') : ''}<ul class="P-liste">${neu.map(g => `<li class="karte fund kurz"><div class="P-kopf">${zeile(g)}</div></li>`).join('')}</ul><p class="leise P-hilfe">${daten.kurz ? 'Tippe unten auf den Knopf. Die App „Kurzbefehle“ geht kurz auf und trägt alles ein. Komm danach hierher zurück.' : 'Dein iPhone lässt unsere App nicht selbst in den Kalender schreiben. Mit Apples App „Kurzbefehle“ geht es. Das richtest du einmal ein.'}</p><div class="K-wege">${daten.kurz ? '<button type="button" class="k k-leer k-klein" data-akt="kurzbefehl">Anleitung ansehen</button>' : ''}<button type="button" class="k k-leer k-klein" data-akt="kaldatei">Als Datei teilen</button></div>` : ''}
      ${da.length ? `<p class="leise P-hilfe">Schon im Kalender: ${anzahl(da.length, 'Dienst', 'Dienste')}. ${da.length === 1 ? 'Er wird' : 'Sie werden'} nicht noch einmal übergeben.</p><button type="button" class="k k-leer k-klein" data-akt="kalneu">Doch noch einmal übergeben</button>` : ''}
      <p class="klein leise P-hilfe">Adresse und Ort stehen nicht im Termin, damit dich das iPhone nicht ans Losfahren erinnert.</p></div>
      ${neu.length ? `<div class="fest"><button type="button" class="k k-voll k-gross" data-akt="${daten.kurz ? 'kalgeben' : 'kurzbefehl'}">${daten.kurz ? 'In den Kalender' : 'Einmal einrichten'}</button></div>` : ''}`;
  }
  function planKarte(g) {
    const r = rechne(planTag(g)), mo = montag(g.t), zs = zuschlagEuro(mo, (g.t - mo) / TAG, planTag(g));
    const los = losfahren(g.kunde, g.ort, uhrMin(g.von)), notiz = notizZu(g.kunde), mehr = [los ? `Losfahren ${los.um}` : '', zs ? zuschlagText(zs).replace(' €', '&nbsp;€') : '', kmMarke(g.t, g.kunde, g.ort)].filter(Boolean).join(' · ');
    return `<article class="karte plankarte"><div class="plan-kopf">${kz(g.kunde, 48, 'geplant')}<div><h3 class="kartentitel zwischen"><span>${tagkurz(g.t).slice(0, 3)}${datum(g.t)}</span><span class="plan-std">${std(r.min)}&nbsp;Std.</span></h3><p class="name">${esc(g.kunde)}</p><div class="plan-unten"><div><p>${g.von} – ${g.bis}&nbsp;Uhr</p>${mehr ? `<p class="klein leise">${mehr}</p>` : ''}</div><button type="button" class="plan-weg" data-akt="planweg" data-id="${g.id}" aria-label="Geplanten Dienst am ${datum(g.t)} entfernen">${sym('Loeschen', 22)}</button></div></div></div>${notiz ? `<p class="plan-notiz klein">${sym('Ort', 20)}<span>${esc(notiz.text)}</span></p>` : ''}</article>`;
  }
  function planinfo() {
    const a = ansicht; if (!a.von || !a.bis) return `<span class="leise">${(a.kunde || '').trim() ? 'Trag noch Beginn und Ende ein.' : 'Wähl eine Firma und trag die Zeit ein.'}</span>`; const t = planTag(a), r = rechne(t); if (r.fehler) return '';
    const mo = montag(a.tag), km = kmMarke(a.tag, a.kunde || '', a.ort || ''), st = kmAn() && streckeZu(a.kunde || '', a.ort || ''), s = st && Number.isFinite(st.km) && kmStand();
    const budget = s ? ` · Privat-Budget + ${kmText(st.km, 0)} km${a.tag >= heute() && a.tag <= s.ende && s.tage ? `, dann ${kmText(Math.max(0, s.rest + st.km), 0)} km frei bis ${kurz(s.ende)}` : ''}` : '';
    return `<b>${std(r.min)}&nbsp;Std.</b>` + (zuschlagEuro(mo, (a.tag - mo) / TAG, t) ? ' · ' + zuschlagText(zuschlagEuro(mo, (a.tag - mo) / TAG, t)) : '') + (km ? ' · ' + km : '') + budget;
  }
  // „Do 17.12.2026“
  const tagvoll = t => TAGE[(t - montag(t)) / TAG].slice(0, 2) + ' ' + datum(t);
  const zeitfeld = (name, attr, wert) => `<label class="feld"><span class="feld-name">${name}</span><span class="feld-kasten P-zeit"><input type="time" ${attr} value="${esc(wert)}"></span></label>`;
  // Gewählter Tag und seine Woche zum Antippen (gleicher Wert wie das Datumsfeld darüber)
  const plantag = () => `<span class="titel">${tagvoll(ansicht.tag)}${sym('Auf', 20)}</span><span class="klein leise">KW&nbsp;${kw(montag(ansicht.tag)).nr}</span>`;
  function planwoche() {
    const t = ansicht.tag, mo = montag(t), pfeil = (um, zeichen, name) => `<button type="button" class="k k-symbol U-glas" data-akt="plantag" data-t="${t + um * TAG}" aria-label="${name}">${sym(zeichen)}</button>`;
    return `<div class="P-pfeile">${pfeil(-7, 'Zurueck', 'Vorige Woche')}${pfeil(7, 'Weiter', 'Nächste Woche')}</div><div class="P-tage" role="group" aria-label="Tag">${ALLE7.map(i => { const x = mo + i * TAG; return `<button type="button" class="wahl${x === heute() ? ' heute' : ''}" data-akt="plantag" data-t="${x}" aria-pressed="${x === t}" aria-label="${tagvoll(x)}${x === heute() ? ', heute' : ''}"><span class="klein">${TAGE[i].slice(0, 2)}</span><span class="kartentitel">${new Date(x).getUTCDate()}</span></button>`; }).join('')}</div>`;
  }
  function plantagNeu() { $('#plantag').innerHTML = plantag(); $('#planwoche').innerHTML = planwoche(); $('#planinfo').innerHTML = planinfo(); }
  function vPlanen() {
    const a = ansicht, d = dienstzeiten({ kunde: a.kunde || '' });
    const bekannt = a.bekannt = [...daten.kunden, ...[...daten.zettel].sort((x, y) => y.mo - x.mo).map(z => ({ name: z.kunde.trim(), ort: z.ort.trim() }))].filter((k, i, l) => k.name && l.findIndex(x => x.name.toLowerCase() === k.name.toLowerCase()) === i).slice(0, 12);
    return `${kopf('Dienst planen', '', 'firmazu', 'Abbrechen')}<div class="oben-feld P-tagwahl"><button type="button" class="k k-weich U-glas" data-akt="dienstplan">${sym('Einlesen', 22)}Aus Foto oder Nachricht einlesen</button><div class="kopfwahl"><span id="plantag">${plantag()}</span><input type="date" class="sprung" data-plan="tag" value="${ISO(a.tag)}" aria-label="Tag"></div><div id="planwoche">${planwoche()}</div></div>
      <div class="blatt-unten"><h2 class="titel">Firma</h2>${bekannt.length ? `<div class="P-chips">${bekannt.map((k, i) => `<button type="button" class="wahl P-firma" data-akt="plannimm" data-i="${i}" aria-pressed="${nk(k.name) === nk(a.kunde)}">${kz(k.name, 34)}<span class="U-text">${esc(k.name)}</span></button>`).join('')}</div>` : ''}
      <div class="feldgruppe P-paar${(a.kunde + a.ort).length > 34 || a.kunde.length > 18 ? ' lang' : ''}"><label class="feld"><span class="feld-name">Name</span><span class="feld-kasten"><input type="text" data-plan="kunde" value="${esc(a.kunde)}" placeholder="Name eingeben" autocomplete="off"></span></label><label class="feld"><span class="feld-name">Einsatzort</span><span class="feld-kasten"><input type="text" data-plan="ort" value="${esc(a.ort)}" placeholder="Ort eingeben" autocomplete="off"></span></label></div>
      ${d.length ? `<h2 class="kartentitel P-dienste U-text">Deine Dienste bei ${esc(a.kunde.trim())}</h2><div class="P-chips">${d.map((e, k) => { const an = dienstSchluessel(e) === dienstSchluessel(planTag(a)); return `<button type="button" class="wahl" data-akt="plandienst" data-k="${k}" aria-pressed="${an}">${an ? sym('Erledigt', 18) : ''}<span>${e.von} – ${e.bis}</span><span class="klein">${std(e.min)}&nbsp;Std.</span></button>`; }).join('')}</div>` : '<h2 class="titel P-dienste">Uhrzeit</h2>'}
      <div class="P-paar">${zeitfeld('Beginn', 'data-plan="von"', a.von)}${zeitfeld('Ende', 'data-plan="bis"', a.bis)}</div>
      <div class="P-paar">${zeitfeld('Pause von', 'data-plan="p0"', a.p[0][0])}${zeitfeld('Pause bis', 'data-plan="p1"', a.p[0][1])}</div>
      <p class="klein leise P-hilfe">Geplante Dienste sind nur eine Vorschau und kommen nicht auf den Stundenzettel. Deine Zeiten trägst du selbst ein. Danach verschwindet der geplante Dienst von allein.</p></div>
      <div class="fest"><p class="P-fehler" role="alert">${sym('Dringend')}<span id="planfehler"></span></p><p class="P-info" id="planinfo" aria-live="polite">${planinfo()}</p><button type="button" class="k k-voll k-gross" data-akt="planspeichern">Dienst planen</button></div>`;
  }
  /* ---------- Dienstplan aus einer Nachricht einlesen (dienstplan.js) ---------- */
  // ansicht: { text, l (gefundene Dienste, noch nicht gespeichert), rest (nicht verstandene Zeilen) }. Die Nachricht selbst wird nie gespeichert.
  const dpTag = e => ({ von: e.von, bis: e.bis, p: e.p, sonst: '' });
  const dpFehler = e => !e.firma.trim() ? 'Die Firma fehlt.' : !e.von || !e.bis ? 'Die Uhrzeit fehlt.' : rechne(dpTag(e)).fehler || '';
  // Steht der Dienst schon in der App?
  function dpSchon(e) {
    const n = nk(e.firma), mo = montag(e.t), i = (e.t - mo) / TAG;
    if (daten.geplant.some(g => g.t === e.t && nk(g.kunde) === n && g.von === e.von && g.bis === e.bis)) return 'Dieser Dienst ist schon geplant.';
    if (daten.zettel.some(z => z.mo === mo && z.tage[i] && nk(z.kunde) === n)) return 'Dieser Tag steht schon im Stundenzettel.';
    return '';
  }
  // Monatsplan mit dem abgleichen, was schon geplant ist. Der Plan gilt für jeden Tag, der darin steht:
  // gleich = steht schon da, ersetzt = alte Dienste an dem Tag, die der neue ablöst, weg = geplant, aber nicht mehr im Plan
  const dpGleich = (g, e) => g.t === e.t && g.von === e.von && g.bis === e.bis && Dienstplan.gleich(g.kunde, e.firma);
  function dpAbgleich(a) {
    const frei = new Set(), tage = new Set([...a.l.map(e => e.t), ...a.frei.map(f => f.t), ...a.offen]), belegt = t => daten.zettel.some(z => z.mo === montag(t) && z.tage[(t - montag(t)) / TAG]);
    for (const e of a.l) { e.schon = false; e.ersetzt = []; const g = daten.geplant.find(g => !frei.has(g.id) && dpGleich(g, e)); if (g) { frei.add(g.id); e.schon = !e.notiz || !g.notiz || Dienstplan.gleich(g.notiz, e.notiz) ? 'plan' : false; if (!e.schon) e.ersetzt = [g]; else if (e.notiz && !g.notiz) e.ergaenzt = g.id; } else if (belegt(e.t)) e.schon = 'zettel'; }
    const nein = new Set((a.weg || []).filter(w => !w.an).map(w => w.g.id)); a.weg = [];
    for (const g of daten.geplant) {
      if (frei.has(g.id) || !tage.has(g.t) || g.t < heute() || planErledigt(g)) continue;
      const e = a.l.filter(e => e.t === g.t && !e.schon).sort((x, y) => Dienstplan.gleich(y.firma, g.kunde) - Dienstplan.gleich(x.firma, g.kunde))[0]; if (e) e.ersetzt.push(g); else a.weg.push({ g, an: !nein.has(g.id) });
    }
    for (const e of a.l) { const g = e.ersetzt.find(g => g.von === e.von && g.bis === e.bis); if (g && !e.p.length) e.p = g.p.map(p => [...p]); }
    a.frei = a.frei.filter(f => ['urlaub', 'krank', 'frei'].includes(f.art) && !grundAm(f.t) && !belegt(f.t));
  }
  function dpHinweise(e) {
    if (e.plan) {
      const l = e.hinweise.map(x => [x]); if (e.t < heute()) l.push(['Der Tag ist schon vorbei.']);
      if (e.ersetzt.length) l.push(['Geändert. Bisher geplant:', e.ersetzt.map(g => `${g.von} – ${g.bis} bei ${g.kunde}${g.notiz ? ', ' + g.notiz : ''}`).join(', ')]);
      if (e.unsicher) l.push(['Der Name steht etwas anders im Plan.', 'Ist diese Firma gemeint?']);
      const g = grundAm(e.t); if (g) l.push(['An dem Tag ist „' + GRUND[g][0] + '“ eingetragen.', e.an ? 'Das wird durch den Dienst ersetzt.' : 'Wählst du den Dienst aus, wird das ersetzt.']);
      return l;
    }
    const l = e.hinweise.map(x => [x]), schon = dpSchon(e); if (schon) return [[schon]];
    if (e.t < heute()) l.push(['Der Tag ist schon vorbei.']);
    const da = offenePlaene().filter(g => g.t === e.t); if (da.length) l.push(['An dem Tag ist schon etwas geplant.', da.map(g => g.von + ' – ' + g.bis + ' bei ' + g.kunde).join(', ')]);
    if (e.neu) l.push(['Diese Firma kennt die App noch nicht.', 'Stimmt der Name?']); else if (e.unsicher) l.push(['Der Name steht etwas anders in der Nachricht.', 'Ist diese Firma gemeint?']);
    if (e.geraten) l.push(['Keine Uhrzeit in der Nachricht.', `Eingesetzt ist dein häufigster ${{ frueh: 'Frühdienst', spaet: 'Spätdienst', nacht: 'Nachtdienst' }[e.art]} dort.`]);
    if (e.von && e.bis && !rechne(dpTag(e)).fehler) { if (e.pause && !e.p.length) l.push([e.pause + ' Minuten Pause stehen in der Nachricht.', 'Trag ein, von wann bis wann.']); else if (pausenhinweis(dpTag(e))) l.push(['Es ist noch keine passende Pause eingetragen.']); }
    const g = grundAm(e.t); if (g) l.push(['An dem Tag ist „' + GRUND[g][0] + '“ eingetragen.']);
    return l;
  }
  function dpLesen(text, unsicher = [], foto = false) {
    const mit = { heute: heute(), firmen: unternehmen().map(f => ({ name: f.name, orte: [...f.orte], adresse: (f.info.adresse || '').trim() })), unsicher }, p = Dienstplan.plan(text, mit), n = foto && p ? null : Dienstplan.lies(text, mit), plan = p && (p.l.length || p.frei.length) && !(n && Dienstplan.istNachricht(p, n)) ? p : null, r = plan || n || Dienstplan.lies(text, mit);
    for (const e of r.l) {
      const d = dienstzeiten({ kunde: e.firma });
      if (!e.von && !e.bis && e.art) { // nur „Frühdienst“: Zeit vom häufigsten passenden Dienst bei diesem Unternehmen
        const passt = d.filter(x => { const v = min(x.von); return e.art === 'frueh' ? v >= 240 && v < 660 : e.art === 'spaet' ? v >= 660 && v < 1080 : v >= 1080 || v < 240; }).map(x => ({ x, n: daten.zettel.filter(z => nk(z.kunde) === nk(e.firma)).flatMap(z => z.tage).filter(t => t && t.von === x.von && t.bis === x.bis).length })).sort((a, b) => b.n - a.n)[0];
        if (passt) { e.von = passt.x.von; e.bis = passt.x.bis; e.geraten = true; }
      }
      if (!e.p.length) { const x = d.find(x => x.von === e.von && x.bis === e.bis && (!e.pause || x.p.reduce((s, p) => s + (min(p[1]) - min(p[0]) + 1440) % 1440, 0) === e.pause)); if (x) e.p = x.p.map(p => [...p]); }
      if (r === plan) e.plan = true; else e.an = !dpSchon(e);
    }
    if (r === plan) { r.plan = true; dpAbgleich(r); for (const e of r.l) e.an = !e.schon && e.t >= heute() && !['urlaub', 'krank'].includes(grundAm(e.t)); for (const f of r.frei) f.an = f.t >= heute(); }
    return r;
  }
  function dpKarte(e, i) {
    const f = dpFehler(e), h = dpHinweise(e), auf = e.auf, r = rechne(dpTag(e)), name = esc(e.firma) || 'Firma fehlt';
    const text = (name, wert, attr) => `<label class="feld"><span class="feld-name">${name}</span><span class="feld-kasten"><input type="text" ${attr} data-i="${i}" value="${esc(wert)}" autocomplete="off"></span></label>`;
    return `<li class="karte fund${e.an ? '' : ' aus'}"><div class="P-reihe"><button type="button" class="P-kopf" role="checkbox" aria-checked="${!!e.an}" data-akt="dpan" data-i="${i}"><span class="haken" aria-hidden="true"><span>${sym('Erledigt', 20)}</span></span>${e.plan ? '' : kz(e.firma, 44, 'geplant')}<span class="P-text"><span class="stark U-text">${name}</span>${e.notiz ? `<span class="klein leise U-text">${esc(e.notiz)}</span>` : ''}<span>${tagvoll(e.t)}</span><span class="P-dauer"><span>${e.von || '?'} – ${e.bis || '?'}</span>${!f ? `<span class="leise">${std(r.min)}&nbsp;Std.</span>` : ''}</span></span></button><button type="button" class="k k-leer k-klein P-auf" data-akt="dpauf" data-i="${i}" aria-expanded="${!!auf}" aria-label="${name}, ${tagvoll(e.t)} ${auf ? 'fertig' : 'ändern'}">${auf ? 'Fertig' : 'Ändern'}</button></div>
      ${f ? `<div class="hinweis rot klein P-hinweis">${sym('Dringend', 20)}<p class="stark">${esc(f)}</p></div>` : ''}${h.length ? `<div class="hinweis gelb klein P-hinweis">${sym('Ansehen', 20)}<div>${h.map(x => `<p><span class="stark">${esc(x[0])}</span>${x[1] ? '<br>' + esc(x[1]) : ''}</p>`).join('')}</div></div>` : ''}
      ${auf ? `<div class="feldgruppe P-felder">${text('Name', e.firma, 'data-dp="firma" list="dpfirmen"')}${text('Einsatzort', e.ort, 'data-dp="ort"')}${e.plan ? text('Bereich', e.notiz, 'data-dp="notiz"') : ''}<label class="feld"><span class="feld-name">Tag</span><span class="feld-kasten">${sym('Monat', 22)}<input type="date" data-dp="t" data-i="${i}" value="${ISO(e.t)}"></span></label>
        <div class="P-paar">${zeitfeld('Beginn', `data-dp="von" data-i="${i}"`, e.von)}${zeitfeld('Ende', `data-dp="bis" data-i="${i}"`, e.bis)}</div>
        <div class="P-paar">${zeitfeld('Pause von', `data-dp="p0" data-i="${i}"`, (e.p[0] || [''])[0])}${zeitfeld('Pause bis', `data-dp="p1" data-i="${i}"`, (e.p[0] || ['', ''])[1])}</div></div>` : ''}</li>`;
  }
  // Gelesener Monatsplan: neu und geändert als Karten, der Rest kurz
  const dpZahl = a => a.l.filter(e => !e.schon && e.an).length + a.frei.filter(f => f.an).length + a.weg.filter(w => w.an).length;
  function vMonatsplan(name) {
    const a = ansicht, neu = a.l.filter(e => !e.schon), da = a.l.filter(e => e.schon), geaendert = neu.filter(e => e.ersetzt.length).length, n = dpZahl(a), tage = l => l.map(t => tagkurz(t).replace(' ', '&nbsp;')).join(', ');
    const haken = (akt, i, an, oben, unten) => `<li class="karte fund kurz${an ? '' : ' aus'}"><button type="button" class="P-kopf" role="checkbox" aria-checked="${!!an}" data-akt="${akt}" data-i="${i}"><span class="haken" aria-hidden="true"><span>${sym('Erledigt', 20)}</span></span><span class="P-text"><span class="stark U-text">${oben}</span><span class="U-text">${unten}</span></span></button></li>`;
    const neueFirmen = [...new Map(neu.filter(e => e.an && !daten.kunden.concat(daten.infos).some(k => nk(k.name) === nk(e.firma)) && e.firma.trim()).map(e => [nk(e.firma), e])).values()];
    return `${kopf(name, '', 'dpzurueck')}<div class="oben-feld P-oben"><p class="P-zahl"><span class="zahl-mittel">${a.l.length}</span><span class="titel">${a.l.length === 1 ? 'Dienst' : 'Dienste'} im Plan</span></p><p>${[neu.length - geaendert && (neu.length - geaendert) + ' neu', geaendert && geaendert + ' geändert', da.length && da.length + (da.length === 1 ? ' steht' : ' stehen') + ' schon in der App', a.weg.length && a.weg.length + ' nicht mehr im Plan'].filter(Boolean).join(', ')}${neu.length || a.weg.length ? '. Bitte kurz mit dem Plan vergleichen.' : '.'}</p></div>
      <datalist id="dpfirmen">${unternehmen().map(f => `<option value="${esc(f.name)}"></option>`).join('')}</datalist><div class="blatt-unten">
      ${a.fehlt.length || a.rest.length ? `<div class="hinweis gelb klein P-hinweis">${sym('Ansehen', 20)}<div>${a.fehlt.length ? `<p><span class="stark">${a.fehlt.length > 8 ? a.fehlt.length + ' Tage' : tage(a.fehlt)} nicht gefunden.</span><br>Sieh dort bitte selbst im Plan nach.</p>` : ''}${a.rest.length ? `<p><span class="stark">Nicht verstanden:</span> ${a.rest.map(esc).join('; ')}</p>` : ''}</div></div>` : ''}
      ${neueFirmen.length ? `<div class="hinweis gelb klein P-hinweis">${sym('Ansehen', 20)}<div><p><span class="stark">${neueFirmen.length === 1 ? 'Neue Firma' : 'Neue Firmen'}, stimmt der Name?</span></p>${neueFirmen.map(e => `<p class="U-text">${esc(e.firma)}${e.adresse ? '<br>' + esc(e.adresse) : ''}</p>`).join('')}<p>Ändere den Namen einmal, dann gilt er für alle Tage.</p></div></div>` : ''}
      ${neu.length ? `<ul class="P-liste">${a.l.map((e, i) => e.schon ? '' : dpKarte(e, i)).join('')}</ul>` : ''}
      ${a.weg.length ? `${abschnitt('Nicht mehr im Plan')}<p class="leise">Diese Dienste sind in der App geplant, stehen aber nicht mehr im Plan. Mit Haken werden sie entfernt.</p><ul class="P-liste P-abstand">${a.weg.map((w, i) => haken('dpweg', i, w.an, esc(w.g.kunde), `${tagvoll(w.g.t)}, ${w.g.von} – ${w.g.bis}`)).join('')}</ul>` : ''}
      ${a.frei.length ? `${abschnitt('Freie Tage')}<ul class="P-liste">${a.frei.map((f, i) => haken('dpfrei', i, f.an, GRUND[f.art][0], tagvoll(f.t))).join('')}</ul>` : ''}
      ${da.length ? `<p class="leise P-hilfe">Schon in der App: ${tage(da.map(e => e.t))} Diese Dienste werden nicht noch einmal angelegt.</p>` : ''}${a.offen.length ? `<p class="leise P-hilfe">Noch offen im Plan: ${tage(a.offen)}</p>` : ''}
      <p class="klein leise P-hilfe">Pausen stehen nicht im Plan, die trägst du nach dem Dienst ein. Übernommen wird erst, wenn du unten auf den Knopf tippst.</p></div>
      <div class="fest"><button type="button" class="k k-voll k-gross" data-akt="${n || neu.length || a.weg.length || a.frei.length ? 'dpspeichern' : 'woche'}"${n || !(neu.length || a.weg.length || a.frei.length) ? '' : ' disabled'}>${n ? 'Plan übernehmen' : neu.length || a.weg.length || a.frei.length ? 'Nichts ausgewählt' : 'Alles aktuell'}</button></div>`;
  }
  function vDienstplan() {
    const a = ansicht, name = 'Dienstplan einlesen'; if (a.l && a.plan) return vMonatsplan(name);
    if (a.nichts) return a.foto ? `${kopf(name, '', 'dpzurueck')}<div class="oben-feld"></div><div class="blatt-unten P-nichts">${leer('Plan nicht erkannt', 'Fotografiere den ganzen Plan gerade von oben, bei gutem Licht und ohne Schatten. Am besten klappt ein Bildschirmfoto.', '<button type="button" class="k k-leer" data-akt="planen">Dienst selbst planen</button>', 'lupe')}</div><div class="fest"><button type="button" class="k k-voll k-gross" data-akt="dpfoto">Neues Foto</button></div>` : `${kopf(name, '', 'dpzurueck')}<div class="oben-feld"></div><div class="blatt-unten P-nichts">${leer('Keine Dienste gefunden', 'Es müssen Tag und Uhrzeit in der Nachricht stehen. Am besten klappt es so:<br><span class="stark">Di 22.12. Musterhaus<br>06:00 – 14:00</span>', '<button type="button" class="k k-leer" data-akt="planen">Dienst selbst planen</button>', 'lupe')}</div>
      <div class="fest"><button type="button" class="k k-voll k-gross" data-akt="dpzurueck">Nachricht ändern</button></div>`;
    if (!a.l) return `${kopf(name, '', 'firmazu', 'Abbrechen')}<div class="P-nachricht"><button type="button" class="k k-voll k-gross" data-akt="dpfoto">Foto vom Monatsplan</button><p class="klein leise P-privat">Fotografiere den Plan gerade von oben oder nimm ein Bildschirmfoto. Das Bild bleibt auf deinem iPhone und wird nicht gespeichert.</p><div class="feld"><label><span class="feld-name">Oder Nachricht vom Büro</span><span class="feld-kasten"><textarea id="dptext" rows="9" maxlength="20000" placeholder="Nachricht hier einfügen, zum Beispiel:&#10;Di 22.12. 06:00 – 14:00 Musterhaus">${esc(a.text || '')}</textarea></span></label></div><p class="feld-hinweis rot F-fehler">${sym('Dringend', 20)}<span id="dpfehler" role="alert"></span></p>
      ${navigator.clipboard && navigator.clipboard.readText ? `<button type="button" class="k k-weich U-glas" data-akt="dpeinfuegen">${sym('Einfuegen', 22)}Kopierte Nachricht einfügen</button>` : ''}<p class="klein leise P-privat">Die Nachricht bleibt auf deinem iPhone und wird nicht gespeichert.</p></div>
      <div class="fest P-fest"><button type="button" class="k k-voll k-gross" data-akt="dplesen">${sym('Suchen', 22)}Dienste suchen</button></div>`;
    const n = a.l.filter(e => e.an).length;
    return `${kopf(name, '', 'dpzurueck')}<div class="oben-feld P-oben"><p class="P-zahl"><span class="zahl-mittel">${a.l.length}</span><span class="titel">${a.l.length === 1 ? 'Dienst' : 'Dienste'} gefunden</span></p><p>${n ? n === 1 ? '1 ist ausgewählt.' : n + ' sind ausgewählt.' : 'Keiner ist ausgewählt.'} Bitte kurz mit der Nachricht vergleichen.</p></div>
      <datalist id="dpfirmen">${unternehmen().map(f => `<option value="${esc(f.name)}"></option>`).join('')}</datalist>
      <div class="blatt-unten"><ul class="P-liste">${a.l.map(dpKarte).join('')}</ul>
      ${a.rest.length ? `${abschnitt('Nicht übernommen')}<p class="leise">${a.rest.length === 1 ? 'Diese Zeile hat' : 'Diese Zeilen hat'} die App nicht verstanden. Bitte selbst ansehen:</p><ul class="P-rest">${a.rest.map(z => `<li class="karte U-text">${esc(z)}</li>`).join('')}</ul>` : ''}
      <p class="klein leise P-hilfe">Übernommen wird erst, wenn du unten auf den Knopf tippst.</p></div>
      <div class="fest"><button type="button" class="k k-voll k-gross" data-akt="dpspeichern"${n ? '' : ' disabled'}>${n ? n === 1 ? '1&nbsp;Dienst planen' : n + '&nbsp;Dienste planen' : 'Dienste planen'}</button></div>`;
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
  // Losfahren: Beginn minus halbe Fahrzeit (die Strecke steht für hin und zurück) minus 10 bis 15 Minuten Puffer: auf volle 5 Minuten abgerundet. Ohne Fahrzeit: null
  function losfahren(name, ort, beginn) {
    const s = streckeZu(name, ort); if (beginn === null || !s || !(s.min > 0)) return null;
    const fahrt = Math.ceil(s.min / 2), m = Math.floor((beginn - fahrt - 10) / 5) * 5, t = (m + 1440) % 1440;
    return { m, fahrt, puffer: beginn - fahrt - m, um: `${zwei(Math.floor(t / 60))}:${zwei(t % 60)}` };
  }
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
    const plan = offenePlaene().filter(g => g.t >= h && g.t <= ende && !schon.has(g.t + '|' + nk(g.kunde))).map(g => { const s = streckeZu(g.kunde, g.ort); return { g, km: s && Number.isFinite(s.km) ? s.km : null }; });
    const plankm = plus(plan), arbeitEnde = arbeit + danach + plankm, start = Math.max(z.t + TAG, h), tage = Math.max(0, (ende - start) / TAG + 1), rest = 2 * arbeit + danach + plankm - gefahren;
    // Frühwarnung: Privat-km pro Tag bisher in diesem Monat (ab 5 Tagen), so weiter bis Monatsende
    const vonM = Math.max(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - TAG, a.t - TAG), tageM = (z.t - vonM) / TAG;
    const tempo = tageM >= 5 && z.t < ende ? Math.max(0, (z.km - tachoAm(vonM).km - plus(f.filter(e => e.t > vonM && e.t <= z.t))) / tageM) : null;
    const anteilEnde = tempo === null ? null : arbeitEnde / (arbeitEnde + gefahren - arbeit + tempo * (ende - z.t) / TAG) * 100;
    return { a, z, l, f, gefahren, arbeit, privat: gefahren - arbeit, anteil, farbe: ampel(anteil), ende, danach, plan, plankm, arbeitEnde, maxTacho: a.km + 2 * arbeitEnde, rest, tage, proTag: tage ? rest / tage : null, fehlt: f.filter(e => e.km === null), alt: h - z.t >= 7 * TAG, tempo, anteilEnde, warnung: anteilEnde !== null && tage > 0 && ampel(anteilEnde) !== 'gruen' };
  }
  // Monate seit der Übernahme bis zum letzten Tachostand; Monatsgrenzen ohne eigenen Stand sind geschätzt
  function kmMonate(s) {
    if (s.l.length < 2) return []; // nur die Übernahme: noch nichts zu rechnen (stürzte hier früher ab)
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
  // Kilometer zum Lesen: 41,2 oder 28 (ohne „,0“)
  const kmZeig = x => tachoText(Math.round((+x || 0) * 10) / 10 || 0);
  const AMPELZEICHEN = { gruen: 'Erledigt', gelb: 'Ansehen', rot: 'Dringend' };
  const farbmarke = (f, text) => f ? `<span class="marke ${f}">${sym(AMPELZEICHEN[f], 18)}${text}</span>` : '';
  const anzahl = (n, eins, viele) => `${n}&nbsp;${n === 1 ? eins : viele}`;
  const prozent = p => p === null ? '–' : kmText(p) + ' %';
  // Zeile oben in der aktuellen Woche
  const bereich = f => ({ gruen: 'grüner Bereich', gelb: 'gelber Bereich', rot: 'roter Bereich' }[f] || '');
  // Zeile „Privat noch frei“ in Woche und Monat: antippen öffnet die Seite Dienstwagen, daneben gleich der Tachostand
  function kmReihe() {
    const s = kmStand(); if (!s) return '';
    const wert = s.tage && s.anteil !== null ? `${s.rest < 0 ? '−' : ''}${kmText(Math.abs(s.rest), 0)}&nbsp;km` : '–';
    return `<div class="kmreihe"><button type="button" class="zeile zeile-frei" data-akt="kilometer">${sym('Dienstwagen')}<span class="mitte"><span class="stark block">Privat noch frei</span><span class="klein leise block">${s.anteil === null ? 'Es fehlt noch ein zweiter Tachostand' : `bis ${kurz(s.ende)}, ${bereich(s.farbe)}`}</span></span><span class="ende stark${s.rest < 0 ? ' B-rot' : ''}">${wert}</span></button><button type="button" class="k k-weich k-klein" data-akt="tachoschnell" aria-label="Tachostand eintragen">Tacho</button></div>`;
  }
  // Fahrzeit (aus den Strecken) für einen Zeitraum, nur Tage bis heute
  const kmFahrzeit = (von, bis) => kmFahrten().filter(e => e.t >= von && e.t <= bis && e.s && Number.isFinite(e.s.min)).reduce((x, e) => x + e.s.min, 0);
  const warnText = s => s.warnung ? `Du fährst gerade etwa ${kmText(s.tempo, 0)}&nbsp;km am Tag privat, ${s.proTag > 0 ? `erlaubt sind noch ${kmText(s.proTag, 0)}&nbsp;km` : 'erlaubt ist gerade nichts mehr'}. Machst du so weiter, bist du am ${kurz(s.ende)} im ${{ gruen: 'grünen', gelb: 'gelben', rot: 'roten' }[ampel(s.anteilEnde)]} Bereich.` : '';
  const warnHinweis = s => s.warnung ? hinweis('rot', 'Dringend', `<b class="stark">${s.rest < 0 ? 'Zu viel privat gefahren' : 'Dienstwagen wird knapp'}</b><br>${warnText(s)}`) : '';
  // Vergleich mit dem Monat davor
  function kmTrend(s) {
    const l = kmMonate(s).filter(x => x.anteil !== null); if (l.length < 2) return '';
    const [v, j] = l.slice(-2), d = j.anteil - v.anteil, etwa = j.genau && v.genau ? '' : ', geschätzt';
    return `<p class="klein leise wagentrend">${Math.abs(d) < .05 ? `${MONATE[j.m]} ist gleich wie ${MONATE[v.m]}: ${prozent(j.anteil)} Arbeit` : `${MONATE[j.m]} ist ${d > 0 ? 'besser' : 'schlechter'} als ${MONATE[v.m]}: ${prozent(j.anteil)} statt ${prozent(v.anteil)} Arbeit`}${etwa}</p>`;
  }
  // Aufgaben rund um den Dienstwagen für die Karte „Zu erledigen“
  function kmAufgaben() {
    const s = kmStand(); if (!s) return [];
    const namen = [...new Set([...s.fehlt.map(e => e.name), ...s.plan.filter(e => e.km === null).map(e => e.g.kunde)])], ende = monatsende(s), l = [];
    if (s.warnung) l.push(aufgabe('rot', 'Dienstwagen', 'Dienstwagen wird knapp', `Erlaubt sind noch etwa ${kmText(Math.max(0, s.proTag), 0)} km privat am Tag.`, 'data-akt="kilometer"'));
    if (ende) l.push(aufgabe('gelb', 'Tacho', 'Tachostand eintragen', ende.startsWith('Heute') ? 'Heute ist Monatsende.' : 'Der Stand vom Monatsende fehlt noch.', 'data-akt="tachoschnell"'));
    else if (s.alt) l.push(aufgabe('gelb', 'Tacho', 'Tachostand eintragen', `Der letzte ist vom ${datum(s.z.t)}.`, 'data-akt="tachoschnell"'));
    if (namen.length) l.push(aufgabe('gelb', 'Route', 'Strecke fehlt', `Für ${namen.map(esc).join(', ')}. Bis dahin zählen diese Dienste 0 km.`, 'data-akt="kilometer"'));
    return l;
  }
  const AUTOBILD = '<svg aria-hidden="true" width="240" height="180" viewBox="0 0 240 180"><clipPath id="f-auto"><rect x="34" y="14" width="172" height="152" rx="36"/></clipPath><g clip-path="url(#f-auto)"><rect x="34" y="14" width="172" height="28" style="fill: var(--frueh)"/><rect x="34" y="14" width="172" height="152" style="fill: var(--mulde)"/><rect x="34" y="40" width="172" height="74" style="fill: var(--weich)"/><rect x="34" y="136" width="172" height="30" style="fill: var(--nacht)"/></g><path d="M62 134v-26l16-34a12 12 0 0 1 11-7h62a12 12 0 0 1 11 7l16 34v26a8 8 0 0 1-8 8H70a8 8 0 0 1-8-8z" style="fill: var(--haupt)"/><path d="M82 100l9-19h58l9 19z" style="fill: var(--auf-haupt)"/><circle cx="84" cy="142" r="13" style="fill: var(--tinte)"/><circle cx="156" cy="142" r="13" style="fill: var(--tinte)"/></svg>';
  // Balken Arbeit gegen Privat mit den Kilometern darunter; für die Monate auf der Dienstwagen-Seite und im Monat
  function kmBalken(arbeit, privat) {
    const p = Math.max(0, privat), g = arbeit + p, teil = (art, name, km) => `<span><i class="${art}" aria-hidden="true"></i>${name} <b class="stark">${kmZeig(km).replace(/^-/, '−')}&nbsp;km</b></span>`;
    return `<div class="W-teil" aria-hidden="true">${arbeit > 0 ? `<i class="arbeit" style="flex-grow:${(arbeit / g).toFixed(4)}"></i>` : ''}${p > 0 ? `<i class="privat" style="flex-grow:${(p / g).toFixed(4)}"></i>` : ''}</div><p class="W-teilname">${teil('arbeit', 'Arbeit', arbeit)}${teil('privat', 'Privat', privat)}</p>`;
  }
  // Was man zu den Zahlen eines Monats wissen muss
  function kmMonatInfo(s, x) {
    const im = s.f.filter(e => { const d = new Date(e.t); return d.getUTCFullYear() === x.j && d.getUTCMonth() === x.m; }), ohne = im.filter(e => e.km === null).length, spaeter = im.filter(e => e.t > x.bis).reduce((n, e) => n + (e.km || 0), 0);
    const ab = new Date(s.a.t), erster = ab.getUTCFullYear() === x.j && ab.getUTCMonth() === x.m && ab.getUTCDate() > 1;
    return [erster ? `Seit der Übernahme am ${kurz(s.a.t)}` : '', x.voll ? '' : `Bis zum letzten Tachostand am ${kurz(x.bis)}${spaeter ? `, danach noch ${kmZeig(spaeter)}&nbsp;km Arbeit.` : ''}`, x.genau ? '' : 'Geschätzt, weil ein Tachostand am Monatsende fehlt.', x.privat < -.05 ? 'Der Tacho zeigt weniger als deine Arbeitswege.' : '', ohne ? `Bei ${anzahl(ohne, 'Fahrt', 'Fahrten')} fehlt die Strecke.` : ''].filter(Boolean).join(' ');
  }
  function kmMonatZeile(j, m) {
    const s = kmStand(); if (!s) return '';
    const x = kmMonate(s).find(e => e.j === j && e.m === m), arbeit = s.f.filter(e => { const d = new Date(e.t); return d.getUTCFullYear() === j && d.getUTCMonth() === m; }).reduce((a, e) => a + (e.km || 0), 0);
    const jetzt = new Date(heute()), diesmal = jetzt.getUTCFullYear() === j && jetzt.getUTCMonth() === m, fz = kmFahrzeit(Date.UTC(j, m, 1), Date.UTC(j, m + 1, 0));
    if (!x && !arbeit && !diesmal) return '';
    const zahlen = diesmal && s.tage && s.anteil !== null, geteilt = x && x.anteil !== null, info = geteilt ? kmMonatInfo(s, x) : '';
    return `${abschnitt('Dienstwagen')}<div class="wagenliste">${geteilt ? `<div class="karte wagenteil"><p class="wagenteilkopf"><span>Gefahren im ${MONATE[m]}</span><span class="kartentitel">${kmZeig(x.gef)}&nbsp;km</span></p>${kmBalken(x.arbeit, x.privat)}${info ? `<p class="klein leise">${info}</p>` : ''}</div>` : ''}${zahlen ? `<div class="karte karte-feld wagenmonat"><div><div><p>${s.rest < 0 ? 'Zu viel privat gefahren' : 'Privat noch frei'}</p><p><span class="zahl-klein">${s.rest < 0 ? kmZeig(-s.rest) : kmText(s.rest, 0)}</span> <span class="kartentitel">km</span></p></div>${sym('Dienstwagen', 46)}</div><div class="G-paar"><div><p>Pro Tag bis ${kurz(s.ende)}</p><p class="kartentitel">${s.rest < 0 ? 'nichts mehr frei' : `${kmText(Math.max(0, s.proTag || 0), 0)}&nbsp;km`}</p></div><div><p>Tacho höchstens</p><p class="kartentitel">${tachoText(Math.floor(s.maxTacho))}&nbsp;km</p></div></div></div>${warnHinweis(s)}` : ''}
      <button type="button" class="zeile" data-akt="kilometer"><span class="rund">${sym('Dienstwagen')}</span><span class="mitte"><span class="stark block">${geteilt ? 'Alle Monate ansehen' : `${kmZeig(arbeit)}&nbsp;km für die Arbeit`}</span><span class="klein leise block">${[geteilt ? '' : 'Für Privat fehlt noch ein Tachostand', fz ? `Fahrzeit im ${MONATE[m]} ${std(fz)}&nbsp;Std.` : geteilt ? 'Arbeit und privat' : ''].filter(Boolean).join(' · ')}</span></span>${sym('Weiter', 22)}</button></div>`;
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
    const weg = async (x, y) => { const r = await fetch(`https://routing.openstreetmap.de/routed-car/route/v1/driving/${x};${y}?overview=false&alternatives=false&steps=false`, zeit()), j = await r.json(); if (j.code !== 'Ok' || !j.routes || !j.routes[0]) throw new Error('netz'); return j.routes[0]; };
    const h = await weg(a, b), z = await weg(b, a);
    return { hin: h.distance / 1000, zurueck: z.distance / 1000, min: Math.round((h.duration + z.duration) / 60) };
  }
  const ISO = t => new Date(t).toISOString().slice(0, 10);
  // Strecken selbst ausrechnen: Ist deine Adresse eingetragen und hat ein Unternehmen eine Adresse, aber noch keine Strecke,
  // rechnet die App sie im Hintergrund aus (höchstens 3 auf einmal, nur mit Internet, jede Adresse nur einmal pro Start).
  let rechnetAuto = false; const versucht = new Map(), nichtGefunden = new Set();
  const ortVon = f => [...f.orte][0] || '';
  const zeigeFirmenkm = () => { const e = $('#firmenkm'); if (e && ansicht.art === 'firma') e.innerHTML = firmenkm(firma()); };
  async function autoStrecken() {
    const heim = (daten.km.heim || '').trim(); if (rechnetAuto || !heim || !kmAn() || navigator.onLine === false) return;
    const offen = unternehmen().filter(f => { const adr = (f.info.adresse || '').trim(); return adr && !streckeZu(f.name, ortVon(f)) && versucht.get(f.name) !== heim + '|' + adr; }).slice(0, 3);
    if (!offen.length) return; rechnetAuto = true; const fertig = [];
    try {
      for (const f of offen) {
        const adr = f.info.adresse.trim(); versucht.set(f.name, heim + '|' + adr); zeigeFirmenkm();
        try {
          const r = await route(heim, adr); if (streckeZu(f.name, ortVon(f))) continue;
          const km = Math.round((r.hin + r.zurueck) * 10) / 10;
          daten.km.strecken.push({ id: neueId(), name: f.name, km, min: r.min, vorl: false, adr, namen: [], auto: true }); speichern(); fertig.push(`${f.name} ${kmText(km)} km`);
        } catch (e) { if (e && e.message === 'adresse') nichtGefunden.add(f.name + '|' + adr); else { versucht.delete(f.name); break; } }
        await new Promise(r => setTimeout(r, 1100));
      }
    } finally { rechnetAuto = false; }
    zeigeFirmenkm();
    if (fertig.length) { melde('Strecke ausgerechnet: ' + fertig.join(', ') + '.'); const fokus = document.activeElement; if (['kilometer', 'woche', 'monat'].includes(ansicht.art) && !(fokus && fokus.matches('input,textarea,select'))) zeige(false); }
  }
  // Am letzten Tag im Monat (und an den ersten zwei Tagen danach, wenn er fehlt): Tachostand für eine genaue Monatsrechnung
  function monatsende(s) {
    const h = heute(), d = new Date(h), letzter = new Date(h + TAG).getUTCDate() === 1, e = letzter ? h : d.getUTCDate() <= 2 ? h - d.getUTCDate() * TAG : null;
    if (e === null || e < s.a.t || s.l.some(x => x.t >= e)) return '';
    return e === h ? `Heute ist Monatsende. Trag deinen Tachostand ein, dann stimmen die Kilometer für ${MONATE[d.getUTCMonth()]} genau.` : `Der Tachostand vom Monatsende fehlt noch. Trag den aktuellen ein, dann stimmt ${MONATE[new Date(e).getUTCMonth()]} fast genau.`;
  }
  // Kilometer-Liste: alle Fahrten seit der Übernahme, Monate und Tachostände
  function kmBlaetter(s) {
    const z1 = [kopfzeile(['Datum', 'Tag', 'Unternehmen', 'km', 'Bemerkung'])];
    for (const e of s.f) z1.push([{ tag: e.t }, wochentag(e.t), e.name, e.km === null ? '' : e.km, [e.anders && 'abweichend', e.alt && 'Startdaten', e.km === null && 'Strecke fehlt'].filter(Boolean).join(', ')]);
    z1.push([{ fett: 'Gesamt' }, '', '', { summe: `SUM(D2:D${z1.length})`, wert: Math.round(s.f.reduce((x, e) => x + (e.km || 0), 0) * 100) / 100 }, '']);
    const z2 = [kopfzeile(['Monat', 'Gefahren km', 'Arbeit km', 'Privat km', 'Arbeit %', 'Bemerkung'])];
    for (const x of kmMonate(s)) z2.push([`${MONATE[x.m]} ${x.j}`, x.gef, x.arbeit, x.privat, x.anteil === null ? '' : x.anteil, [x.voll ? '' : 'bis ' + datum(x.bis), x.genau ? '' : 'geschätzt'].filter(Boolean).join(', ')]);
    z2.push([{ fett: 'Gesamt' }, s.gefahren, s.arbeit, s.privat, s.anteil === null ? '' : s.anteil, 'bis ' + datum(s.z.t)]);
    const z3 = [kopfzeile(['Datum', 'Tachostand km', 'Bemerkung'])]; s.l.forEach((e, i) => z3.push([{ tag: e.t }, e.km, i ? '' : 'Übernahme']));
    return [{ name: 'Fahrten', breiten: [12, 12, 32, 10, 26], zeilen: z1 }, { name: 'Monate', breiten: [18, 13, 12, 12, 10, 26], zeilen: z2 }, { name: 'Tachostände', breiten: [12, 15, 14], zeilen: z3 }];
  }
  // Einfaches PDF (A4, Helvetica) ohne Vorlage
  function kmPdf(s) {
    const W = { ' ': 278, ',': 278, '.': 278, '%': 889, '-': 333, '+': 584, '(': 333, ')': 333, ':': 278, k: 500, m: 833, i: 222, l: 222, t: 278, f: 278, r: 333, j: 222, I: 278, W: 944, M: 833 };
    const breite = (t, g) => [...t].reduce((x, c) => x + (W[c] ?? 556), 0) * g / 1000;
    const kuerze = (t, g, max) => { if (breite(t, g) <= max) return t; while (t.length > 1 && breite(t + '…', g) > max) t = t.slice(0, -1); return t + '…'; };
    const enc = t => [...String(t)].map(c => ({ '–': '\x96', '€': '\x80', '„': '\x84', '“': '\x93', '’': '\x92', '…': '\x85', '→': '->' }[c] || (c.charCodeAt(0) < 256 ? c : '?'))).join('').replace(/[\\()]/g, '\\$&');
    const seiten = []; let ops = [], y = 0;
    const neu = () => { ops = []; seiten.push(ops); y = 795; };
    const text = (x, t, g = 10, fett = false, rechts = false) => ops.push(`BT /${fett ? 'F2' : 'F1'} ${g} Tf ${(rechts ? x - breite(String(t), g) : x).toFixed(1)} ${y.toFixed(1)} Td (${enc(t)}) Tj ET`);
    const linie = () => ops.push(`0.75 g 40 ${(y - 5).toFixed(1)} 515 0.7 re f 0 g`);
    const kopf = () => { text(40, 'Datum', 9, true); text(108, 'Tag', 9, true); text(136, 'Unternehmen', 9, true); text(462, 'km', 9, true, true); text(474, 'Bemerkung', 9, true); linie(); y -= 17; };
    const platz = n => { if (y - n >= 55) return false; neu(); return true; };
    neu();
    text(40, 'Dienstwagen – Kilometer', 18, true); y -= 20;
    text(40, [daten.name.trim(), `Übernahme am ${datum(s.a.t)} bei ${tachoText(s.a.km)} km`, `Stand am ${datum(s.z.t)}: ${tachoText(s.z.km)} km`].filter(Boolean).join(' · '), 10); y -= 26;
    for (const [n, w] of [['Selbst gefahren', kmText(s.gefahren) + ' km'], ['Arbeit (Hin- und Rückweg zum Einsatz)', kmText(s.arbeit) + ' km' + (s.anteil === null ? '' : ` (${prozent(s.anteil)})`)], ['Privat', kmText(s.privat) + ' km' + (s.anteil === null ? '' : ` (${prozent(100 - s.anteil)})`)]]) { text(40, n, 11); text(555, w, 11, true, true); y -= 16; }
    y -= 14;
    const monate = kmMonate(s), gruppen = new Map();
    for (const e of s.f) { const d = new Date(e.t), k = d.getUTCFullYear() * 12 + d.getUTCMonth(); if (!gruppen.has(k)) gruppen.set(k, []); gruppen.get(k).push(e); }
    for (const [k, l] of gruppen) {
      const j = Math.floor(k / 12), m = k % 12, x = monate.find(e => e.j === j && e.m === m);
      platz(70); text(40, `${MONATE[m]} ${j}`, 12, true); y -= 18; kopf();
      for (const e of l) {
        if (platz(16)) kopf();
        text(40, datum(e.t), 10); text(108, TAGE[(e.t - montag(e.t)) / TAG].slice(0, 2), 10); text(136, kuerze(e.name, 10, 300), 10); text(462, e.km === null ? '–' : kmText(e.km), 10, false, true);
        text(474, [e.anders && 'abweichend', e.alt && 'Startdaten', e.km === null && 'Strecke fehlt'].filter(Boolean).join(', '), 8); y -= 15;
      }
      const summe = l.reduce((a, e) => a + (e.km || 0), 0), teil = x && x.anteil !== null ? `Privat ${kmText(x.privat)} km · ${prozent(x.anteil)} Arbeit${x.genau ? '' : ', geschätzt'}` : '';
      platz(20); text(40, `Arbeit ${kmText(summe)} km` + (teil ? (Math.abs(summe - x.arbeit) < .05 ? ' · ' + teil : ` · bis ${kurz(x.bis)} (letzter Tachostand): Arbeit ${kmText(x.arbeit)} km · ${teil}`) : ''), 10, true); y -= 26;
    }
    platz(60); text(40, 'Tachostände', 12, true); y -= 18;
    s.l.forEach((e, i) => { platz(16); text(40, datum(e.t), 10); text(200, tachoText(e.km) + ' km', 10, false, true); if (!i) text(214, 'Übernahme', 8); y -= 15; });
    y -= 10; platz(30); text(40, 'Arbeit = Hin- und Rückweg zwischen Wohnung und Einsatzort an Tagen mit Stunden im Stundenzettel. Privat = Tacho minus Arbeit.', 8);
    seiten.forEach((o, i) => { ops = o; y = 30; text(40, `Erstellt am ${datum(heute())}`, 8); text(555, `Seite ${i + 1} von ${seiten.length}`, 8, false, true); });
    const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
    const kids = seiten.map(o => { const inhalt = o.join('\n'); objs.push(`<< /Length ${inhalt.length} >>\nstream\n${inhalt}\nendstream`); objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${objs.length} 0 R >>`); return objs.length; });
    objs[1] = `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
    let pdf = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'; const pos = [];
    objs.forEach((o, i) => { pos.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = pdf.length; pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${pos.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return new File([Uint8Array.from(pdf, c => c.charCodeAt(0) & 255)], `Kilometer_${ISO(heute())}.pdf`, { type: 'application/pdf' });
  }
  // Bausteine der Dienstwagen-Seite
  const wagenklappe = (name, zeichen, oben, unten, innen) => `<details class="W-klappe" data-auf="${name}"${auf[name] ? ' open' : ''}><summary class="zeile"><span class="rund">${sym(zeichen)}</span><span class="mitte"><span class="stark block">${oben}</span><span class="klein leise block">${unten}</span></span>${sym('Auf', 22)}</summary><div class="W-innen">${innen}</div></details>`;
  const wagenknopf = (akt, zeichen, oben, unten) => `<button type="button" class="zeile" data-akt="${akt}"><span class="rund">${sym(zeichen)}</span><span class="mitte"><span class="stark block">${oben}</span>${unten ? `<span class="klein leise block">${unten}</span>` : ''}</span>${sym('Weiter', 22)}</button>`;
  // Fehlertext unter das Feld setzen, zu dem er gehört, und das Feld rot umranden
  function streckenfehler(id, text, feld) { const e = $(id), f = $(feld), h = f && f.closest('.feld'); if (!e) return; if (h) h.append(e); e.textContent = text; wackle(f); }
  const fehlerzeile = id => `<p class="feld-hinweis rot wagenfehler" id="${id}" role="alert"></p>`;
  const heimfeld = (name, art = '') => `<div class="feld ${art}"><label><span class="feld-name">${name}</span><span class="feld-kasten"><input type="text" data-heim="1" value="${esc(daten.km.heim)}" placeholder="Straße, PLZ, Ort" autocomplete="off"></span></label></div>`;
  // Felder für einen Tachostand: beim ersten Start auf der Seite, sonst im Fenster von unten
  const tachofelder = (a, s) => `<div class="feldgruppe wagenfelder"><div class="feld"><label><span class="feld-name">Tachostand</span><span class="feld-kasten wagenzahl"><input type="text" inputmode="decimal" data-tacho="km" value="${esc(a.tk)}" autocomplete="off" placeholder="${s ? tachoText(s.z.km) : 'z. B. 11.000'}"><span class="stark">km</span></span></label>${fehlerzeile('tachofehler')}</div>
      <div class="feld"><label><span class="feld-name">Tag</span><span class="feld-kasten">${sym('Monat', 22)}<input type="date" data-tacho="t" value="${ISO(a.tt)}" max="${ISO(heute())}"></span></label></div></div>`;
  function tachoBlatt() {
    const s = ansicht.tacho && kmStand(); if (!s) return '';
    return `<div class="tagblatt" id="tagblatt"><div class="blattgrund" data-akt="blattzu"></div><div class="bogen blattbox" role="dialog" aria-modal="true" aria-label="Tachostand eintragen"><div class="griff" aria-hidden="true"></div>
      <div class="blattkopf2"><span class="rund">${sym('Tacho')}</span><div class="mitte"><h2 class="titel">Tachostand eintragen</h2><p class="klein leise">Zuletzt ${tachoText(s.z.km)}&nbsp;km am ${datum(s.z.t)}</p></div></div>
      <div class="B-inhalt">${tachofelder(ansicht, s)}</div><div class="B-fuss"><button type="button" class="k k-voll k-gross" data-akt="tachospeichern">Speichern</button></div></div></div>`;
  }
  function vKilometer() {
    const a = ansicht, s = kmStand(), k = daten.km, km = x => kmZeig(x) + '&nbsp;km';
    const oben = hauptkopf('Auto', 'Dein Dienstwagen');
    if (!s) return `${oben}<div class="seite"><section class="ka of" data-kk="start"><h2>Dein Dienstwagen</h2><p class="lb">Trag den Tachostand ein, mit dem du den Wagen bekommen hast. Ab diesem Tag zählt die App.</p>${tachofelder(a, s)}${kKnoepfe([['Als Übernahme speichern', 'data-akt="tachospeichern"']])}</section>
      <button type="button" class="ka fz" data-akt="einlesen"><span class="mitte"><b class="fz-name">Kilometer-Datei laden</b><span class="fz-unten">Mit früheren Fahrten und Ständen</span></span></button></div>`;
    const monate = kmMonate(s).reverse(), offen = [...new Set(s.fehlt.map(e => e.name))], zaehl = st => s.f.filter(e => e.s === st).length, drueber = s.rest < 0, seit = datum(s.a.t);
    const noch = s.warnung && s.farbe !== 'rot' && ampel(s.anteilEnde) !== s.farbe, jahrGleich = new Date(s.a.t).getUTCFullYear() === new Date(s.z.t).getUTCFullYear();
    const [endeKopf, endeText] = (x => x ? [x.slice(0, x.indexOf('. ')), x.slice(x.indexOf('. ') + 2)] : [])(monatsende(s));
    const hinweise = [warnHinweis(s),
      endeKopf ? hinweis('gelb', 'Tacho', `<b class="stark">${endeKopf}</b><br>${endeText}`) : s.alt ? hinweis('gelb', 'Tacho', `<b class="stark">Tachostand eintragen</b><br>Dein letzter ist vom ${datum(s.z.t)}.`) : '',
      ...offen.map(n => { const z = s.fehlt.filter(e => e.name === n).length; return `<div class="hinweis gelb wagenfehlt"><div>${sym('Route')}<p><b class="stark">Strecke fehlt: ${esc(n)}</b><br>${z === 1 ? '1&nbsp;Dienst zählt' : `${z}&nbsp;Dienste zählen`} noch 0&nbsp;km. Trägst du bei der Firma die Adresse ein, rechnet die App die Strecke selbst aus.</p></div>
        <div>${k.strecken.length ? `<span class="wagenwahl"><select class="W-auswahl" data-kmname="${esc(n)}" aria-label="Gleiche Strecke wie"><option value="">Gleiche Strecke wie …</option>${k.strecken.map(x => `<option value="${esc(x.id)}">${esc(x.name)} (${kmZeig(x.km)} km)</option>`).join('')}</select>${sym('Auf', 22)}</span>` : ''}<button type="button" class="k k-weich" data-akt="strecke" data-name="${esc(n)}">${sym('Plus', 22)}Strecke eintragen</button></div></div>`; })].filter(Boolean);
    // Kästen: einer offen, der Rest klein
    const drei = (oben1, wert, unten1, rot = '') => `<div><p class="klein">${oben1}</p><p class="kartentitel ${rot}">${wert}</p><p class="klein leise">${unten1}</p></div>`;
    const rechen = (n, unten, wert, art = '') => `<div class="${art}"><dt>${n}${unten ? `<span class="klein leise block">${unten}</span>` : ''}</dt><dd class="stark">${wert}</dd></div>`;
    const heim = (k.heim || '').trim(), d0 = new Date(heute()), mo = monate.find(x => x.j === d0.getUTCFullYear() && x.m === d0.getUTCMonth()), privat = Math.max(0, mo ? mo.privat : s.privat), erlaubt = privat + Math.max(0, s.rest), tageHer = Math.round((heute() - s.z.t) / TAG), her = tageHer === 0 ? 'heute eingetragen' : tageHer === 1 ? 'gestern eingetragen' : `vor ${tageHer} Tagen eingetragen`, eintragen = ['Tacho eintragen', 'data-akt="tachoschnell"'];
    const jeFirma = [...s.f.reduce((m, e) => { const n = e.s ? e.s.name : e.name, x = m.get(n) || { n: 0, km: 0, min: 0, weit: 0 }; x.n++; x.km += e.km || 0; x.min += e.s && Number.isFinite(e.s.min) ? e.s.min : 0; x.weit = Math.max(x.weit, e.km || 0); return m.set(n, x); }, new Map())].sort((x, y) => y[1].km - x[1].km), weit = Math.max(0, ...jeFirma.map(x => x[1].weit));
    const fahrtzeile = e => { const normal = e.s && Number.isFinite(e.s.km) ? e.s.km : null, fehlt = e.km === null; return `<div class="W-reihe">${kz(e.name, 44)}<span class="mitte rahmen-name"><span class="stark block">${tagkurz(e.t)}</span><span class="klein leise name block">${esc(e.name)}${e.alt ? ' (Startdaten)' : ''}</span>${e.anders ? `<span class="klein wagenzusatz">Geändert${normal === null ? '' : `, sonst ${km(normal)}`}</span>` : fehlt ? `<span class="klein wagenzusatz fehlt">Strecke fehlt, zählt 0&nbsp;km</span>` : ''}</span><label class="W-km${e.anders ? ' anders' : ''}${fehlt ? ' fehlt' : ''}"><input type="text" inputmode="decimal" data-kmabw="${esc(e.k)}" value="${fehlt ? '' : kmZeig(e.km)}" placeholder="${normal === null ? 'fehlt' : kmZeig(normal)}" aria-label="Kilometer am ${tagkurz(e.t)}, ${esc(e.name)}" autocomplete="off">${fehlt ? '' : 'km'}</label></div>`; };
    const proMonat = new Map(); for (const e of [...s.f].reverse()) { const d = new Date(e.t), key = d.getUTCFullYear() + '-' + d.getUTCMonth(); if (!proMonat.has(key)) proMonat.set(key, []); proMonat.get(key).push(e); }
    const monatzeile = x => { const info = kmMonatInfo(s, x); return `<div class="karte wagenteil"><div class="wagenteilkopf"><div><h3 class="kartentitel">${MONATE[x.m]} ${x.j}</h3><p class="klein leise">${kmZeig(x.gef)}&nbsp;km gefahren</p></div>${x.anteil === null ? '' : `<span class="wagenanteil"><span class="klein leise block">${prozent(Math.min(100, x.anteil))} Arbeit</span>${farbmarke(ampel(x.anteil), { gruen: 'Grün', gelb: 'Gelb', rot: 'Rot' }[ampel(x.anteil)])}</span>`}</div>${kmBalken(x.arbeit, x.privat)}${info ? `<p class="klein leise">${info}</p>` : ''}</div>`; };
    const rechnung = s.tage ? `<dl class="wagenrechnung">${rechen('Arbeit bis heute', s.danach ? `davon ${km(s.danach)} seit dem letzten Tachostand` : '', km(s.arbeit + s.danach))}${rechen('+ Geplante Dienste', s.plan.length ? `${anzahl(s.plan.length, 'Dienst', 'Dienste')}${s.plan.some(e => e.km === null) ? ', bei manchen fehlt die Strecke' : ''}` : 'Noch nichts geplant', km(s.plankm))}${rechen('− Privat', s.privat < -.05 ? 'Der Tacho zeigt weniger als deine Arbeitswege' : '', km(s.privat).replace(/^-/, '−'))}${rechen(drueber ? '= Zu viel privat' : '= Privat noch frei', '', drueber ? km(-s.rest) : kmText(s.rest, 0) + '&nbsp;km', drueber ? 'summe W-rot' : 'summe')}</dl><p class="lb">Deine geplanten Dienste sind schon mitgezählt. Fällt einer aus, wird es weniger.</p>` : '';
    const alles = kaesten('auto', [
      { k: 'frei', name: drueber ? 'Zu viel privat gefahren' : 'Privat noch frei', unten: s.tage ? `bis ${kurz(s.ende)}${s.anteil === null ? '' : ', ' + bereich(s.farbe)}` : '', wert: s.tage && s.anteil !== null ? (drueber ? kmZeig(-s.rest) : kmText(s.rest, 0)) + '&nbsp;km' : '–', ton: drueber ? 'minus' : '', auf: () => `${kLab(s.tage && drueber ? `Bis ${kurz(s.ende)} hast du zu viel privat gefahren` : `Bis ${kurz(s.ende)} darfst du privat noch fahren`)}${kGross(!s.tage || s.anteil === null ? '–' : drueber ? kmZeig(-s.rest) : kmText(s.rest, 0), 'km').replace('class="zaehl"', 'class="zaehl ganz"')}${s.anteil === null ? '<p class="lb">Sobald du einen zweiten Tachostand einträgst, rechnet die App Arbeit und Privat aus.</p>' : `${kBalken([[drueber ? 100 : privat / Math.max(1, erlaubt) * 100, drueber ? 'rot' : '']])}<p class="lb unterbalken ampel-${s.farbe}">${noch ? 'Noch ' + bereich(s.farbe) : bereich(s.farbe).replace(/^./, c => c.toUpperCase())}, ${prozent(s.anteil)} für die Arbeit</p>`}${s.tage && s.anteil !== null ? kFakten([['Je Tag', drueber ? 'nichts' : `${kmText(s.proTag, 0)}&nbsp;km`], ['Privat gefahren', km(privat)], ['Tacho bis', tachoText(Math.floor(s.maxTacho))]]) : ''}${kKnoepfe([eintragen])}${erklaer('So rechnet die App', `Privat darfst du höchstens so viel fahren wie für die Arbeit.</p><p><b>Arbeit</b> ist der Weg von zu Hause zum Einsatz und zurück. Gezählt wird jeder Tag mit Stunden im Stundenzettel, mit der Strecke der Firma. Urlaub, Krank, Frei und Abgelehnt zählen 0&nbsp;km. Geplante Dienste zählen nur in der Vorschau, bis du den Tag selbst einträgst.</p><p><b>Privat</b> ist alles, was der Tacho mehr anzeigt. Das ist kein Fahrtenbuch für das Finanzamt.</p>${rechnung}<p>`, 'eng', 'h3')}` },
      { k: 'tacho', name: 'Tacho', unten: her, wert: tachoText(s.z.km), auf: () => `${kLab(`Tacho am ${datum(s.z.t)}`)}${kGross(tachoText(s.z.km), 'km').replace('class="zaehl"', 'class="zaehl ganz"')}${kKnoepfe([eintragen])}<h3 class="fr2">Alle Stände</h3>${[...s.l].reverse().map((e, i, l) => `<div class="W-reihe"><span class="mitte"><span class="stark block">${tachoText(e.km)}&nbsp;km</span><span class="klein leise block">${datum(e.t)}${i === l.length - 1 ? ', Übernahme' : ''}</span></span><button type="button" class="wagenrot" data-akt="tachoweg" data-t="${e.t}" aria-label="Tachostand vom ${datum(e.t)} löschen">Löschen</button></div>`).join('')}` },
      s.anteil !== null && { k: 'arbeit', name: 'Arbeit und privat', unten: `seit ${jahrGleich ? kurz(s.a.t) : seit}`, wert: `${prozent(s.anteil)}`, auf: () => `${kLab(`Seit ${jahrGleich ? kurz(s.a.t) : seit} für die Arbeit gefahren`)}${kGross(kmText(s.anteil, 1), '%')}${kBalken([[s.anteil], [100 - s.anteil, 'b3']])}<p class="lb unterbalken">${AMPEL[s.farbe]} Grün ist es ab 52&nbsp;%.</p>${kFakten([['Gefahren', `${kmText(s.gefahren, 0)}&nbsp;km`], ['Arbeit', km(s.arbeit)], [`Privat, ${prozent(100 - s.anteil)}`, km(s.privat), s.privat > s.arbeit ? 'minus' : '']])}${kmTrend(s)}` },
      monate.length && s.anteil !== null && { k: 'monate', name: 'Monat für Monat', unten: 'Zur Arbeit und privat', wert: anzahl(monate.length, 'Monat', 'Monate'), auf: () => `${erklaer('Monat für Monat', 'Für einen genauen Monat braucht die App deinen Tachostand am Monatsende. Fehlt er, schätzt sie ihn aus den Ständen davor und danach.')}<div class="wagenliste">${monate.slice(0, 6).map(monatzeile).join('')}${monate.length > 6 ? wagenklappe('wagenmonate', 'Monat', 'Ältere Monate', `${MONATE[monate[monate.length - 1].m]} ${monate[monate.length - 1].j} bis ${MONATE[monate[6].m]} ${monate[6].j}`, monate.slice(6).map(monatzeile).join('')) : ''}</div>` },
      s.f.length && { k: 'fahrten', name: 'Fahrten', unten: 'Zur Arbeit, Zahlen änderbar', wert: km(s.f.reduce((x, e) => x + (e.km || 0), 0)), auf: () => `${erklaer('Fahrten', 'Jeder Tag mit Stunden im Stundenzettel. Bist du anders gefahren, zum Beispiel mit Umweg, ändere die Zahl. Machst du das Feld leer, gilt wieder die normale Strecke.')}<div class="wagenliste">${[...proMonat].map(([key, l]) => { const d = new Date(l[0].t); return wagenklappe('km' + key, 'Dienstwagen', `${MONATE[d.getUTCMonth()]} ${d.getUTCFullYear()}`, `${anzahl(l.length, 'Fahrt', 'Fahrten')}, ${km(l.reduce((x, e) => x + (e.km || 0), 0))}`, l.map(fahrtzeile).join('')); }).join('')}</div>` },
      jeFirma.length && { k: 'firmen', name: 'Je Firma', unten: 'Kilometer und Fahrzeit', wert: jeFirma.length, auf: () => `${abschnitt('Je Firma')}<p class="lb">seit ${seit}</p>${jeFirma.map(([n, e]) => `<div class="W-reihe">${kz(n, 44)}<span class="mitte rahmen-name"><span class="stark name block">${esc(n)}</span><span class="klein leise block">${anzahl(e.n, 'Fahrt', 'Fahrten')}${e.min ? `, ${std(e.min)}&nbsp;Std. Fahrzeit` : ''}${e.weit === weit && jeFirma.length > 1 ? ', weitester Einsatz' : ''}</span></span><span class="stark">${km(e.km)}</span></div>`).join('')}` },
      { k: 'strecken', name: 'Strecken', unten: 'Von zu Hause hin und zurück', wert: k.strecken.length || '', auf: () => `${abschnitt('Strecken', '<button type="button" class="k k-weich k-klein" data-akt="strecke">Hinzufügen</button>')}${k.strecken.length ? [...k.strecken].sort((x, y) => x.name.localeCompare(y.name, 'de')).map(x => `<button type="button" class="zeile zeile-frei" data-akt="strecke" data-id="${esc(x.id)}">${kz(x.name)}<span class="mitte rahmen-name"><span class="stark name block">${esc(x.name)}</span><span class="klein leise block">${anzahl(zaehl(x), 'Dienst', 'Dienste')}${Number.isFinite(x.min) ? `, ${x.min}&nbsp;Min. Fahrzeit` : ''}${x.vorl ? ', vorläufig' : ''}${x.auto ? ', ausgerechnet' : ''}</span></span><span class="ende stark">${km(x.km)}</span></button>`).join('') : '<p class="lb">Noch keine Strecke. Trag für jede Firma einmal ein, wie weit es hin und zurück ist.</p>'}` },
      { k: 'heim', name: 'Strecken selbst ausrechnen', unten: heim ? 'Deine Adresse ist eingetragen' : 'Deine Adresse fehlt noch', auf: () => `<h2>Strecken selbst ausrechnen</h2><p class="lb">Steht hier deine Adresse und bei einer Firma auch eine, rechnet die App fehlende Strecken selbst aus. Dafür braucht sie Internet.</p>${heimfeld('Deine Adresse', 'feldgruppe wagenheim')}<p class="lb">Beide Adressen gehen dafür an OpenStreetMap, einen gemeinnützigen Kartendienst. Gespeichert werden sie nur auf diesem Gerät. Die App nimmt den schnellsten Weg. Fährst du anders, ändere die Zahl in der Strecke.</p>` },
      { k: 'liste', name: 'Kilometer-Liste', unten: 'PDF, Excel und Startdaten', auf: () => `<h2>Kilometer-Liste</h2><p class="lb">Alle Fahrten seit der Übernahme, mit Monaten und Tachoständen. Zum Beispiel als Nachweis für deine Firma.</p>${kKnoepfe([['Als PDF', 'data-akt="kmpdf"'], ['Als Excel', 'data-akt="kmexcel"']])}<p class="fr2">Startdaten</p><p class="lb">Aus einer Kilometer-Datei übernimmt die App Tachostände, Strecken und frühere Dienste. Es wird nur ergänzt, nichts doppelt angelegt.</p><div class="wa eins"><button type="button" data-akt="einlesen">Kilometer-Datei laden</button></div>` }
    ]);
    return `${oben}<div class="seite">${alles.frei}${hinweise.length ? `<div class="wagenliste wagenhinweise">${hinweise.join('')}</div>` : ''}${Object.entries(alles).filter(([n]) => n !== 'frei').map(x => x[1]).join('')}</div>`;
  }
  // „Strecke ausrechnen lassen“: Knopf dreht sich beim Warten, das Ergebnis steht darüber
  const rechenknopf = a => a.info && a.info.art === 'laedt' ? '<span class="kreisel" aria-hidden="true"></span><span role="status">Wird ausgerechnet …</span>' : `${sym('Route', 22)}Strecke ausrechnen lassen`;
  const streckeninfo = a => a.info && a.info.art !== 'laedt' ? hinweis(a.info.art === 'gut' ? 'gruen' : 'rot', a.info.art === 'gut' ? 'Erledigt' : 'Ohne-Internet', `<b class="stark">${a.info.name}</b><br>${a.info.text}`) : '';
  function zeigeStreckeninfo(a) { const k = $('#rechenknopf'), e = $('#routeinfo'); if (k) { k.innerHTML = rechenknopf(a); k.setAttribute('aria-busy', !!a.info && a.info.art === 'laedt'); } if (e) e.innerHTML = streckeninfo(a); }
  const streckenwaze = a => (a.adr || '').trim() ? `<a class="k k-weich k-gross" ${wazeZiel(a.adr.trim())}>${sym('Route', 22)}Route mit Waze</a>` : '';
  function vStrecke() {
    const a = ansicht, feld = (n, k, mehr, einheit = '') => `<div class="feld"><label><span class="feld-name">${n}</span><span class="feld-kasten"><input type="text" data-strecke="${k}" value="${esc(a[k])}" autocomplete="off" ${mehr}>${einheit ? `<span class="stark">${einheit}</span>` : ''}</span></label></div>`;
    return `${kopf(a.id ? 'Strecke' : 'Neue Strecke', a.id ? `<button type="button" class="wagenrot" data-akt="streckeweg">${sym('Loeschen', 20)}Entfernen</button>` : '', 'kilometer')}<div class="oben-feld wagenschmal"></div>
      <div class="blatt-unten"><div class="feldgruppe wagenfelder">${feld('Firma oder Einrichtung', 'name', 'placeholder="Zum Beispiel Haus Sonnenblick"')}
        <div class="wagenpaar">${feld('Kilometer', 'kmw', 'inputmode="decimal" placeholder="z. B. 41,2" aria-describedby="hinzurueck"', 'km')}${feld('Fahrzeit (freiwillig)', 'minw', 'inputmode="numeric" placeholder="z. B. 50" aria-describedby="hinzurueck"', 'Min.')}</div>
        <p class="klein leise wagenbeides" id="hinzurueck">Beides für hin und zurück zusammen</p>
        ${a.vorl ? hinweis('gelb', 'Ansehen', '<b class="stark">Noch vorläufig</b><br>Stimmt die Zahl?', '<button type="button" class="k k-weich k-klein" data-akt="streckeok">Bestätigen</button>') : ''}</div>
      ${erklaer('Ausrechnen lassen', 'Lässt du die Kilometer leer, rechnet die App sie beim Speichern selbst aus. Beide Adressen gehen dafür einmal an OpenStreetMap, einen gemeinnützigen Kartendienst. Gespeichert werden sie nur auf diesem Gerät.</p><p>Die App nimmt den schnellsten Weg. Fährst du anders, ändere die Zahl. Wenn du magst, lass die Hausnummern weg.')}
      <div class="feldgruppe wagenfelder">${heimfeld('Deine Adresse (Start)')}${feld('Adresse des Einsatzorts', 'adr', 'placeholder="Straße, PLZ, Ort"')}
        <div id="routeinfo" aria-live="polite">${streckeninfo(a)}</div><button type="button" class="k k-weich" id="rechenknopf" data-akt="streckerechnen" aria-busy="${!!a.info && a.info.art === 'laedt'}">${rechenknopf(a)}</button></div>${fehlerzeile('streckefehler')}<p id="streckewaze" class="streckewaze">${streckenwaze(a)}</p></div>
      <div class="fest"><button type="button" class="k k-voll k-gross" data-akt="streckespeichern">Speichern</button></div>`;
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
    ansicht = { art: 'kilometer', tt: heute(), tk: '' }; zeige();
    melde(!n.tacho && !n.strecken && !n.fahrten && !n.plan ? 'Nichts Neues: Alles aus der Datei steht schon in der App.' : `Geladen: ${[zahl(n.tacho, 'Tachostand', 'Tachostände'), zahl(n.strecken, 'Strecke', 'Strecken'), zahl(n.fahrten, 'Dienst', 'Dienste'), n.plan && zahl(n.plan, 'geplanter', 'geplante')].filter(Boolean).join(', ')}.`);
  }
  // Kilometer aus einer Sicherung streng prüfen
  function kmPruefe(k) {
    k = k && typeof k === 'object' ? k : {}; const tag = t => Number.isInteger(t) && t % TAG === 0, n = x => Number.isFinite(x) && x >= 0 && x < 1e7, txt = s => typeof s === 'string' ? s.slice(0, 200) : '', l = x => Array.isArray(x) ? x : [];
    return {
      tacho: l(k.tacho).filter(e => e && tag(e.t) && n(e.km)).slice(0, 2000).map(e => ({ t: e.t, km: e.km })).filter((e, i, a) => a.findIndex(x => x.t === e.t) === i),
      strecken: l(k.strecken).filter(s => s && txt(s.name).trim() && n(s.km)).slice(0, 300).map((s, i) => ({ id: txt(s.id).slice(0, 30) || neueId() + i, name: txt(s.name).trim(), km: s.km, vorl: s.vorl === true, auto: s.auto === true, min: Number.isInteger(s.min) && s.min >= 0 && s.min < 10000 ? s.min : undefined, adr: txt(s.adr), namen: l(s.namen).filter(x => typeof x === 'string' && x.trim()).slice(0, 30).map(txt) })),
      abw: Object.fromEntries(Object.entries(k.abw && typeof k.abw === 'object' ? k.abw : {}).filter(([x, v]) => /^\d+(\|.{0,200})?$/.test(x) && tag(+x.split('|')[0]) && n(v))),
      fahrten: l(k.fahrten).filter(f => f && tag(f.t) && txt(f.name).trim()).slice(0, 5000).map(f => ({ t: f.t, name: txt(f.name).trim() })),
      heim: txt(k.heim)
    };
  }
  /* ---------- Mitteilungen ---------- */
  function vMitteilungen() {
    const geht = pushGeht() && (!istIOS || alsApp), aus = geht && Notification.permission === 'denied', an = geht && !aus && !!ansicht.abo;
    const [ton, zeichen, stand] = !geht ? ['gelb', 'Info', 'Hier nicht möglich'] : aus ? ['gelb', 'Abgelehnt', 'Vom iPhone gesperrt'] : an ? ['gruen', 'Erledigt', 'Eingeschaltet'] : ['glas', 'Mitteilung', 'Ausgeschaltet'];
    const punkte = [['Mitteilung', 'Montags gegen 9&nbsp;Uhr', 'Ob Zettel aus früheren Wochen offen sind.'], ['Stundenzettel', 'Rote Zahl am App-Symbol', 'So viele dieser Zettel sind noch offen.'], ['Tacho', 'Tachostand', 'Mit Dienstwagen: montags, wenn er älter als eine Woche ist, und am letzten Tag im Monat.']];
    return `${kopf('Mitteilungen')}<div class="oben-feld einr-kopf"><div class="M-stand einr-stand"><span class="rund ${ton}">${sym(zeichen, 30)}</span><div><p>Mitteilungen</p><p class="zahl-klein">${stand}</p></div></div></div>
      <div class="blatt-unten">${!geht ? hinweis('gelb', 'Ansehen', '<b>Öffne die App vom Home-Bildschirm</b>', '<p>Nur dort gehen Mitteilungen, auf dem iPhone ab iOS 16.4.</p>')
        : aus ? hinweis('gelb', 'Ansehen', '<b>So schaltest du sie ein</b>', '<p>Mitteilungen sind für diese App ausgeschaltet. Öffne die iPhone-Einstellungen, dann Mitteilungen, dann Stundenzettel.</p>') : ''}
      ${erklaer('Das kommt', 'Den Anstoß gibt jeden Montag ein kleiner Auftrag im Internet, bei GitHub. Er weiß nichts über deine Zettel. Was offen ist, schaut die App selbst auf dem iPhone nach. Apple verlangt bei jedem Anstoß eine Anzeige. Deshalb kommt auch eine Mitteilung, wenn alles erledigt ist.', geht && !aus ? 'oben' : 'einr-nah')}
      <ul class="M-punkte">${punkte.map(([z, n, x]) => `<li><span class="rund">${sym(z)}</span><span><b class="einr-zeile">${n}</b><span class="leise einr-zeile">${x}</span></span></li>`).join('')}</ul>
      ${an ? `<div class="einr-code">${abschnitt('Dein Code')}<ol class="M-schritte"><li><b>1.</b><span>Tipp unten auf „Code kopieren“.</span></li><li><b>2.</b><span>Öffne bei GitHub den Montags-Auftrag.</span></li><li><b>3.</b><span>Füg den Code dort ein. Das ist nur einmal nötig, damit die Montags-Mitteilung kommt.</span></li></ol>
      <textarea class="M-code pushcode" readonly aria-label="Code für den Montags-Auftrag">${esc(ansicht.abo)}</textarea>
      <p class="klein leise">Schaltest du aus und wieder ein, entsteht ein neuer Code.</p></div>
      <div class="einr-knoepfe"><button type="button" class="k k-weich" data-akt="pushprobe">${sym('Mitteilung', 22)}Probe-Mitteilung</button><button type="button" class="k k-rot" data-akt="pushaus">Mitteilungen ausschalten</button></div>` : ''}</div>
      ${an ? `<div class="fest"><button type="button" class="k k-voll k-gross" data-akt="pushcode">${sym('Einfuegen', 22)}Code kopieren</button></div>` : geht && !aus ? `<div class="fest"><button type="button" class="k k-voll k-gross" data-akt="pushan">${sym('Mitteilung', 22)}Mitteilungen einschalten</button></div>` : ''}`;
  }

  /* ---------- Einrichten ---------- */
  // Der Name wächst mit; iPhones ohne field-sizing bekommen die Höhe von hier
  function nameHoehe() { const t = $('#app textarea[data-feld=name]'); if (t && !(window.CSS && CSS.supports('field-sizing', 'content'))) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; } }
  function vEinrichten() {
    const v = localStorage.getItem('sz.vorlage'), w = wochenstd(), satz = zahl(daten.lohn.stunde), s = kmStand();
    const zeile = (akt, zeichen, name, unten, rechts = sym('Weiter', 22)) => `<button type="button" class="zeile" data-akt="${akt}"><span class="rund">${sym(zeichen)}</span><span class="mitte"><b class="einr-zeile">${name}</b><span class="klein leise einr-zeile">${unten}</span></span>${rechts}</button>`;
    requestAnimationFrame(nameHoehe);
    return `${kopf('Einstellungen', '', 'zurhaupt')}
      <div class="oben-feld einr-oben"><section class="M-ausweis" aria-label="Dein Ausweis">
      ${daten.name.trim() ? `<label class="M-name"><span class="klein leise einr-zeile">Dein Name</span><span class="einr-name"><textarea class="zahl-klein" rows="1" data-feld="name" autocomplete="name" enterkeyhint="done" placeholder="Vorname Nachname">${esc(daten.name)}</textarea><span class="stift">${sym('Aendern', 22)}</span></span></label>`
        : `<label class="feld"><span class="feld-name">Dein Name</span><span class="feld-kasten"><input type="text" data-feld="name" value="${esc(daten.name)}" autocomplete="name" placeholder="Vorname Nachname"></span></label>`}
      ${daten.sig ? `<div class="M-linie"><canvas data-sig="ich" aria-hidden="true"></canvas></div><div class="einr-unter"><span class="klein leise">Deine Unterschrift</span><button type="button" class="k k-weich k-klein" data-akt="ich">${sym('Unterschrift', 22)}Neu unterschreiben</button></div>`
        : `<div class="M-linie fehlt"><span class="leise">${sym('Schliessen', 26)}</span></div><p class="klein leise einr-fehlt">Deine Unterschrift fehlt noch.</p><button type="button" class="k k-voll einr-breit" data-akt="ich">${sym('Unterschrift', 22)}Unterschreiben</button>`}</section>
      <p class="klein einr-dazu">So steht beides auf deinen Stundenzetteln.</p></div>
      <div class="blatt-unten">${v ? '' : hinweis('gelb', 'Ansehen', '<b>Die Vorlage fehlt noch.</b>', `<p>Wähl einmal das leere PDF „Zeitnachweise“ von LeViva aus.</p><button type="button" class="k k-weich k-klein einr-pdf" data-akt="vorlage">${sym('Einlesen', 22)}PDF auswählen</button>`)}
      <div class="einr-gruppe${v ? ' erste' : ''}">${abschnitt('Einstellungen')}<div class="einr-liste">${v ? zeile('vorlage', 'Stundenzettel', 'LeViva-Vorlage', 'Zum Wechseln antippen', `<span class="marke gruen">${sym('Erledigt', 18)}Geladen</span>`) : ''}
      ${zeile('lohn', 'Lohn', 'Lohn und Arbeitszeit', [w && glatt(w * 60) + '&nbsp;Std. pro Woche', satz && euro(satz)].filter(Boolean).join(', ') || 'Für Plusstunden und Lohnschätzung')}
      ${zeile('mitteilungen', 'Mitteilung', 'Mitteilungen', 'Jeden Montag: Sind noch Zettel offen?')}
      ${zeile('sicherung', 'Sichern', 'Sicherung', daten.gesichert ? 'Zuletzt am ' + datum(daten.gesichert) : 'Du hast noch keine Sicherung')}</div></div>
      <div class="einr-gruppe">${abschnitt('Farbe der App')}${farbkarte()}</div>
      <div class="einr-gruppe">${abschnitt('Hell oder dunkel')}<div class="reiter" role="group" aria-label="Hell oder dunkel">${HELLWAHL.map(([k, n]) => `<button type="button" data-akt="hell" data-k="${k}" aria-selected="${k === (daten.hell || '')}" aria-pressed="${k === (daten.hell || '')}">${n}</button>`).join('')}</div></div>
      <div class="einr-gruppe">${abschnitt('Hilfe')}<div class="einr-liste">${zeile('anleitung', 'Hilfe', 'Anleitung', 'So funktioniert die App')}${zeile('updateSuchen', 'Neu-laden', 'Nach Update suchen', 'App-Version ' + APP_VERSION, '')}</div></div>
      <p class="leise einr-schluss">Alles bleibt auf diesem Gerät. Wenn du die App löschst, sind auch die Stundenzettel weg. Teil oder sichere fertige PDFs deshalb gleich.</p></div>`;
  }
  const zurueck = () => `<div class="kopf"><button class="zurueck" data-akt="firmazu">${LINKS}Zurück</button></div>`;

  /* ---------- Lohn und Arbeitszeit ---------- */
  // Fehler unter dem Feld zeigen oder wegnehmen, ohne das Feld neu zu bauen
  const fehlersatz = t => t ? sym('Dringend', 20) + `<span>${t}</span>` : '';
  function feldfehler(f, t) {
    const k = f.closest('.feld'), h = k.querySelector('.feld-hinweis'); k.classList.toggle('fehler', !!t); f.setAttribute('aria-invalid', !!t);
    if (h.textContent !== (t || '')) h.innerHTML = fehlersatz(t);
  }
  const LOHNFELD = { woche: 'Stunden pro Woche', stunde: 'Stundenlohn', basis: 'Grundlohn', so: 'Sonntag', ft: 'Feiertag', na: 'Nacht', nb: 'Nacht von und bis', kf: 'Kinderfreibeträge', kinder: 'Kinder', kvz: 'Zusatzbeitrag', wagen: 'Bruttolistenpreis', km: 'Kilometer', zuz: 'Eigene Zuzahlung' };
  const LOHNGRUPPEN = { zeit: ['woche'], lohn: ['stunde', 'basis'], zuschlag: ['so', 'ft', 'na', 'nb'], steuer: ['kf', 'kinder', 'kvz'], wagen: ['wagen', 'km', 'zuz'] };
  // Welche Felder nicht passen: { Feld: Satz }, dieselben Regeln wie lohnfehler()
  function lohnfehlerListe() {
    const l = daten.lohn, r = {};
    for (const k in LOHNFELD) if (k !== 'nb' && String(l[k] ?? '').trim() && (k === 'wagen' ? betrag(l[k]) : zahl(l[k])) === null) r[k] = 'Bitte nur Zahlen eintragen, zum Beispiel 7,5.';
    if (zahl(l.woche) > 60) r.woche = 'Bitte die Stunden pro Woche eintragen, nicht pro Monat.';
    if (zahl(l.na) && (l.nv || '23:00') === (l.nb || '06:00')) r.nb = 'Beginn und Ende der Nacht sind gleich.';
    return r;
  }
  // Kurzfassung einer zugeklappten Gruppe
  function lohnkurz(g) {
    const l = daten.lohn, z = k => zahl(l[k]), zeig = k => String(z(k)).replace('.', ','), nichts = 'Noch nichts eingetragen';
    if (g === 'zeit') return wochenstd() ? `${glatt(wochenstd() * 60)}&nbsp;Std. pro Woche, ${l.art === 'stunden' ? 'echte' : 'feste'} Stunden` : l.art === 'stunden' ? 'Echte Stunden' : nichts;
    if (g === 'lohn') return [z('stunde') !== null && euro(z('stunde')) + ' pro Stunde', z('basis') !== null && 'Grundlohn ' + euro(z('basis'))].filter(Boolean).join(', ') || nichts;
    if (g === 'zuschlag') return [z('so') !== null && `Sonntag ${zeig('so')}&nbsp;%`, z('ft') !== null && `Feiertag ${zeig('ft')}&nbsp;%`, z('na') !== null && `Nacht ${zeig('na')}&nbsp;% von ${esc(l.nv || '23:00')} bis ${esc(l.nb || '06:00')} Uhr`].filter(Boolean).join(', ') || nichts;
    if (g === 'steuer') return !l.stkl && !z('kinder') && !z('kf') && z('kvz') === null && l.kirche !== 'ja' ? nichts : [l.stkl ? 'Steuerklasse ' + esc(l.stkl) : 'Keine Steuerklasse', z('kinder') ? (z('kinder') === 1 ? '1 Kind' : zeig('kinder') + ' Kinder') : 'keine Kinder', l.kirche === 'ja' ? 'Kirchensteuer' : 'keine Kirchensteuer'].join(', ');
    const p = betrag(l.wagen); return !p ? 'Kein Firmenwagen eingetragen' : [p.toLocaleString('de-DE') + '&nbsp;€', { h: 'Hybrid', e: 'Elektro' }[l.antrieb] || 'Benzin, Diesel', z('km') && zeig('km') + '&nbsp;km', z('zuz') && zeig('zuz') + '&nbsp;€ Zuzahlung'].filter(Boolean).join(', ');
  }
  const lohnunter = (g, f) => (l => l.length ? `<span class="E-rot">${sym('Dringend', 20)}<span>Bitte ansehen: ${l.map(k => LOHNFELD[k]).join(', ')}</span></span>` : lohnkurz(g))(LOHNGRUPPEN[g].filter(k => f[k]));
  // Oberer Teil: Stunden im Monat, Hinweis auf Fehler oder Einladung
  function lohnkopf(f) {
    const n = Object.keys(f).length, w = wochenstd();
    if (n) return `<h2 class="zahl-klein">Bitte noch einmal ansehen</h2><p class="leise">${n === 1 ? 'Eine Angabe passt nicht. Sie ist unten markiert.' : n + ' Angaben passen nicht. Sie sind unten markiert.'}</p>`;
    if (!w) return '<h2 class="zahl-klein">Was steht in deinem Vertrag?</h2><p class="leise">Freiwillig. Fang mit den Stunden pro Woche an.</p>';
    return `<p class="einr-zahl"><span class="zahl-mittel zaehl">${std(w * 260)}</span><span class="einheit">Std.</span></p><p>im Monat. So viel sind ${glatt(w * 60)}&nbsp;Std. pro Woche im Schnitt.</p>`;
  }
  // Beim Tippen alles Drumherum nachführen, die Felder selbst bleiben stehen
  function lohnLive() {
    const f = lohnfehlerListe(); $('#monatstext').innerHTML = lohnkopf(f); $('#lohnfehler').textContent = lohnfehler();
    app.querySelectorAll('[data-lohn]').forEach(e => { if (e.dataset.lohn !== 'nv') feldfehler(e, f[e.dataset.lohn]); });
    $('#lohnnacht').classList.toggle('fehler', !!f.nb);
    for (const g in LOHNGRUPPEN) { $('#lohnkurz-' + g).innerHTML = lohnunter(g, f); $('#lohnkurz-' + g).closest('summary').querySelector('.rund').classList.toggle('rot', LOHNGRUPPEN[g].some(k => f[k])); }
  }
  function vLohn() {
    const L = daten.lohn, f = lohnfehlerListe();
    const wahlknopf = (n, an, akt, mehr = '') => `<button type="button" class="wahl" data-akt="${akt}" ${mehr} aria-pressed="${an}">${an ? sym('Erledigt', 18) : ''}${n}</button>`;
    const wahl = (k, liste, art, name) => `<div><span class="feld-name">${name}</span><div role="group" aria-label="${name}" class="${art}">${liste.map(([w, n]) => wahlknopf(n, (L[k] || '') === w, 'lohnwahl', `data-f="${k}" data-k="${w}"`)).join('')}</div></div>`;
    const feld = (k, name, einheit, leer = '', dazu = '') => `<div class="feld${f[k] ? ' fehler' : ''}"><label><span class="feld-name">${name}</span><span class="feld-kasten"><input type="text" inputmode="decimal" data-lohn="${k}" value="${esc(L[k])}" placeholder="${leer}" autocomplete="off" aria-invalid="${!!f[k]}">${einheit ? `<span class="E-einheit">${einheit}</span>` : ''}</span></label><p class="feld-hinweis rot" aria-live="polite">${fehlersatz(f[k])}</p>${dazu}</div>`;
    const uhr = (k, name, sonst) => `<label class="einr-uhr"><span class="feld-name">${name}</span><span class="feld-kasten"><input type="time" data-lohn="${k}" value="${esc(L[k] || sonst)}"></span></label>`;
    const info = (id, name) => `<button type="button" class="E-info" data-akt="erklaerung" aria-controls="${id}" aria-expanded="${!!auf[id]}" aria-label="Erklärung${name ? ' zu ' + name : ''}">${sym('Info')}</button>`;
    const text = (id, art, saetze) => `<div class="karte ${art}" id="${id}"${auf[id] ? '' : ' hidden'}>${saetze.map(s => `<p>${s}</p>`).join('')}</div>`;
    const gruppe = (g, zeichen, name, saetze, felder) => `<details class="E-klappe" data-auf="lohn-${g}"${auf['lohn-' + g] ?? g === 'zeit' ? ' open' : ''}><summary><span class="rund${LOHNGRUPPEN[g].some(k => f[k]) ? ' rot' : ''}">${sym(zeichen)}</span><span class="mitte"><h2>${name}</h2><span class="klein leise kurz" id="lohnkurz-${g}">${lohnunter(g, f)}</span></span>${saetze ? info('lohninfo-' + g, name) : ''}<span class="pfeil">${sym('Auf', 22)}</span></summary>
      ${saetze ? text('lohninfo-' + g, 'E-mehr', saetze) : ''}<div class="E-felder feldgruppe">${felder}</div></details>`;
    return `${kopf('Lohn und Arbeitszeit', info('lohninfo', ''))}<div class="oben-feld einr-lohnkopf" id="monatstext">${lohnkopf(f)}</div>
      <div class="blatt-unten"><p class="nurvor" id="lohnfehler">${lohnfehler()}</p>${text('lohninfo', 'karte-feld E-mehr', ['Alles hier ist freiwillig. Die App rechnet damit deine Plus- und Minusstunden aus und schätzt deinen Lohn im Monat.', 'Es steht nie auf dem Stundenzettel und bleibt auf diesem Gerät.'])}
      <div class="E-gruppen">
      ${gruppe('zeit', 'Uhrzeit', 'Arbeitszeit', null, `${feld('woche', 'Stunden pro Woche', 'Std.', 'Zum Beispiel 35')}
        <div><span class="feld-name">Was bekommst du jeden Monat bezahlt?</span><div role="group" aria-label="Bezahlung" class="E-wahl zwei">${wahlknopf('Feste Stunden', L.art !== 'stunden', 'lohnart', 'data-k=""')}${wahlknopf('Echte Stunden', L.art === 'stunden', 'lohnart', 'data-k="stunden"')}</div><p class="klein leise einr-satz">${L.art === 'stunden' ? 'Alle Stunden, die in diesem Monat zählen.' : 'Jeden Monat gleich viel. Der Rest geht aufs Stundenkonto.'}</p></div>`)}
      ${gruppe('lohn', 'Lohn', 'Lohn', ['Der Grundlohn ist dein Lohn ohne Zulage. Er steht auf der Abrechnung. Zuschläge gibt es oft nur darauf.'], `<div class="E-paar">${feld('stunde', 'Stundenlohn', '€')}${feld('basis', 'Grundlohn', '€')}</div>`)}
      ${gruppe('zuschlag', 'Nacht', 'Zuschläge', ['Den Nachtzuschlag nur ausfüllen, wenn du einen bekommst.'], `<div class="E-paar">${feld('so', 'Sonntag', '%')}${feld('ft', 'Feiertag', '%')}</div>${feld('na', 'Nacht', '%')}
        <div class="feld${f.nb ? ' fehler' : ''}" id="lohnnacht"><div class="E-paar">${uhr('nv', 'Nacht von', '23:00')}${uhr('nb', 'Nacht bis', '06:00')}</div><p class="feld-hinweis rot" aria-live="polite">${fehlersatz(f.nb)}</p></div>`)}
      ${gruppe('steuer', 'Ausweis', 'Steuer und Kasse', ['Damit schätzt die App dein Netto im Monat. Alles steht auf deiner Abrechnung.', 'Kinderfreibeträge sind zum Beispiel 0,5 oder 1. Bei „Kinder“ zählst du alle eigenen Kinder. Das senkt die Pflegeversicherung.'], `${wahl('stkl', [['', 'Keine'], ...'123456'.split('').map(k => [k, k])], 'E-wahl vier', 'Steuerklasse')}
        <div class="E-paar">${feld('kf', 'Kinderfreibeträge', '')}${feld('kinder', 'Kinder', '')}</div>${wahl('kirche', [['', 'Nein'], ['ja', 'Ja']], 'E-wahl zwei', 'Kirchensteuer')}
        ${feld('kvz', 'Zusatzbeitrag deiner Krankenkasse', '%', 'leer: Durchschnitt 2,9', '<p class="klein leise einr-satz">Steht auf der Internetseite deiner Kasse.</p>')}`)}
      ${gruppe('wagen', 'Dienstwagen', 'Firmenwagen', ['Darfst du den Wagen privat fahren, zählt jeden Monat ein Teil des Listenpreises als Lohn: 1 %, beim Hybrid 0,5 %, beim Elektroauto 0,25 % (über 100.000 € 0,5 %). Ausgezahlt wird das nicht, es erhöht nur Steuern und Beiträge.', 'Kilometer: der einfache Weg zu deiner ersten Tätigkeitsstätte, also deinem festen Arbeitsort. Je Kilometer kommen 0,03 % dazu. In der Zeitarbeit hast du oft keine, dann bleibt das Feld leer. Frag im Zweifel im Büro nach.'], `${feld('wagen', 'Bruttolistenpreis', '€', 'leer: kein Firmenwagen')}
        ${wahl('antrieb', [['', 'Benzin, Diesel'], ['h', 'Hybrid'], ['e', 'Elektro']], 'E-fliess', 'Antrieb')}<div class="E-paar">${feld('km', 'Kilometer', 'km')}${feld('zuz', 'Eigene Zuzahlung', '€')}</div>`)}</div>
      <p class="klein leise einr-gespeichert">Jede Änderung ist sofort gespeichert.</p></div>`;
  }

  /* ---------- Sicherung ---------- */
  function vSicherung() {
    const g = daten.gesichert, marke = !g ? ['gelb', 'Ansehen', 'Bitte einmal sichern'] : g === heute() ? ['gruen', 'Erledigt', 'Heute gesichert'] : heute() > g + 30 * TAG ? ['gelb', 'Ansehen', 'Älter als 30&nbsp;Tage'] : null;
    const inhalt = [['Stundenzettel', 'Zettel, freie Tage und geprüfte Monate'], ['Unternehmen', 'Unternehmen mit allen Infos'], ['Dienstwagen', 'Dienstwagen und geplante Dienste'], ['Ausweis', 'Name, Unterschrift und Vorlage'], ['Lohn', 'Lohn und Arbeitszeit']];
    return `${kopf('Sicherung')}<div class="oben-feld einr-kopf"><p>Letzte Sicherung</p>${g ? `<p class="zahl-mittel M-datum">${datum(g)}</p>` : '<p class="zahl-klein">Noch keine</p>'}${marke ? `<div class="M-stand einr-marke"><span class="marke ${marke[0]}">${sym(marke[1], 18)}${marke[2]}</span></div>` : ''}</div>
      <div class="blatt-unten"><details class="erklaer oben" data-auf="sicherinhalt"${auf.sicherinhalt ? ' open' : ''}><summary><h2 class="titel">Was wird gesichert?</h2><span class="i">${sym('Info', 22)}</span><span class="nurvor">, Erklärung</span></summary><div class="karte einr-inhalt"><ul>${inhalt.map(([z, t]) => `<li>${sym(z)}<span>${t}</span></li>`).join('')}</ul><p>Unterschriften von Kunden sind nie dabei.</p></div></details>
      <p class="leise einr-ablage">Am sichersten liegt sie in iCloud Drive, nicht nur auf dem iPhone.</p>
      <div class="einr-gruppe">${abschnitt('Zurückholen')}<button type="button" class="zeile" data-akt="einlesen"><span class="rund">${sym('Einlesen')}</span><span class="mitte"><b class="einr-zeile">Sicherung einlesen</b><span class="klein leise einr-zeile">Ersetzt alles, was jetzt in der App steht</span></span>${sym('Weiter', 22)}</button></div></div>
      <div class="fest"><button type="button" class="k k-voll k-gross" data-akt="sichern">${sym('Sichern', 22)}Sicherung speichern</button></div>`;
  }

  /* ---------- Unterschrift zeichnen ---------- */
  let striche = [];
  function male(c, s, einpassen, anteil = 1) { // anteil: nur so viel vom Schriftzug, siehe schreibeSig
    const r = { width: c.offsetWidth, height: c.offsetHeight }, d = devicePixelRatio || 1; // Maße ohne Drehung
    c.width = r.width * d; c.height = r.height * d;
    const g = c.getContext('2d'); g.scale(d, d); g.lineWidth = einpassen ? 2 : 2.8; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = getComputedStyle(c).color; // Tinte passend zu hell oder dunkel, gespeichert werden nur die Punkte
    let f = 1, dx = 0, dy = 0;
    if (einpassen) {
      const xs = s.flat().map(p => p[0]), ys = s.flat().map(p => p[1]);
      const x0 = Math.min(...xs), y0 = Math.min(...ys), b = Math.max(...xs) - x0 || 1, h = Math.max(...ys) - y0 || 1;
      f = Math.min((r.width - 12) / b, (r.height - 10) / h, 1); dx = (r.width - b * f) / 2 - x0 * f; dy = (r.height - h * f) / 2 - y0 * f;
    }
    let rest = Math.ceil(s.reduce((n, l) => n + l.length, 0) * anteil);
    for (const ganz of s) {
      const l = ganz.slice(0, rest); rest -= l.length; if (!l.length) break;
      g.beginPath(); g.moveTo(l[0][0] * f + dx, l[0][1] * f + dy);
      if (l.length === 1) g.lineTo(l[0][0] * f + dx + 0.1, l[0][1] * f + dy);
      for (const p of l.slice(1)) g.lineTo(p[0] * f + dx, p[1] * f + dy);
      g.stroke();
    }
  }
  function starteStift() {
    const c = $('.pad canvas'); striche = []; male(c, striche);
    let aktiv = null; const sagt = $('.sagt').textContent;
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
      striche.push([stelle(e)]); male(c, striche); c.parentNode.classList.remove('falsch'); if ($('.sagt').textContent !== sagt) $('.sagt').textContent = sagt;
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
  // Eine gerade eingefügte Unterschrift schreibt sich einmal selbst
  function schreibeSig(k) {
    const c = app.querySelector(`canvas[data-sig="${k}"]`), z = zettel(), s = z && { m: z.sigM, k: z.sigK }[k]; if (!c || !s || !s.s || !bewegung()) return;
    let ab = 0; const schritt = t => { if (!c.isConnected) return; ab = ab || t; const a = Math.min(1, (t - ab) / 700); male(c, s.s, true, Math.max(.01, a)); if (a < 1) requestAnimationFrame(schritt); }; requestAnimationFrame(schritt);
  }
  // Beim Drehen des iPhones die Zeichnung behalten
  addEventListener('resize', () => { const c = $('.pad canvas'); if (c) male(c, striche); maleAlle(); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { const c = $('.pad canvas'); if (c) male(c, striche); maleAlle(); });
  // Hochformat bleibt: Dreht man das Handy quer, dreht die App ihren Inhalt mit, wie bei der Drehsperre. Nur die Unterschrift darf quer.
  function drehen() {
    const h = document.documentElement, o = screen.orientation && screen.orientation.type || '', w = typeof window.orientation === 'number' ? window.orientation : o.startsWith('landscape') ? (o === 'landscape-primary' ? 90 : -90) : 0;
    const an = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 560 && innerWidth > innerHeight && Math.abs(w) === 90 && ansicht.art !== 'stift' && ansicht.art !== 'ich';
    h.classList.toggle('dreh', an); h.classList.toggle('links', an && w === 90); h.classList.toggle('rechts', an && w === -90);
  }
  addEventListener('resize', drehen); addEventListener('orientationchange', () => setTimeout(drehen, 80));
  // Bewegte Grafiken (Tacho-Zeiger, Ringe, Kilometerzähler): bewegen sich nur, wenn sich der Wert geändert hat
  function bewege() {
    let neu = false;
    app.querySelectorAll('[data-merk]').forEach(el => {
      const k = 'b:' + el.dataset.merk, ziel = +el.dataset.w, alt = zuletzt[k]; if (alt === ziel) return;
      zuletzt[k] = ziel; neu = true; if (!bewegung() || !el.animate) return;
      const art = el.dataset.art, von = alt === undefined ? +(el.dataset.von || 0) : alt;
      if (art === 'dreh') el.animate([{ transform: `rotate(${von}deg)` }, { transform: `rotate(${ziel}deg)` }], { duration: 1200, delay: 150, easing: 'cubic-bezier(.3,1.4,.45,1)', fill: 'backwards' });
      if (art === 'ring') el.animate([{ strokeDashoffset: von }, { strokeDashoffset: ziel }], { duration: 950, delay: 120, easing: 'cubic-bezier(.3,.8,.3,1)', fill: 'backwards' });
      if (art === 'zaehler') { const d = [...el.querySelectorAll('i')], a = String(Math.round(von)).padStart(d.length, '0'); d.forEach((x, n) => { if (a[n] !== x.textContent) x.animate([{ transform: 'translateY(-90%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 480, delay: 120 + n * 70, easing: 'cubic-bezier(.3,1.35,.5,1)', fill: 'backwards' }); }); }
    });
    if (neu) try { localStorage.setItem('sz.zahlen', JSON.stringify(zuletzt)); } catch (e) { }
  }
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

  // Ein neuer Tag wird erst gesichert, wenn der Nutzer etwas ändert oder auf „Speichern“ tippt. Nur angesehen: verschwindet wieder.
  function tagBeginnen(z, i, t, zettelneu = false) { z.tage[i] = t; neuTag = { z, i, stand: JSON.stringify(t), zettelneu }; offen = i; }
  function tagBeenden(weg) {
    const n = neuTag; neuTag = null; if (!n || !daten.zettel.includes(n.z)) return;
    if (!weg && JSON.stringify(n.z.tage[n.i]) !== n.stand) return;
    n.z.tage[n.i] = null; if (n.zettelneu && !n.z.tage.some(Boolean)) daten.zettel = daten.zettel.filter(z => z !== n.z); speichern();
  }
  // Gerade angelegte Zettel ohne jeden Eintrag nicht liegen lassen
  function leereWeg() {
    if (!frischId || ansicht.id === frischId || ansicht.zurueck && ansicht.zurueck.id === frischId) return;
    const id = frischId; frischId = ''; const vor = daten.zettel.length;
    daten.zettel = daten.zettel.filter(z => z.id !== id || z.kunde.trim() || z.ort.trim() || z.tage.some(Boolean)); if (daten.zettel.length !== vor) speichern();
  }
  const neuerZettel = (mo, kunde = '', ort = '') => ({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), mo, kunde, ort, tage: Array(7).fill(null), sigM: null, sigK: null, geteilt: false });
  // Zettel dieses Unternehmens in der Woche: vorhandenen nehmen, nie doppelt anlegen. Liefert [Zettel, neu?] oder nichts
  async function zettelFuer(mo, i, name, ort) {
    const n = nk(name), s = streckeZu(name, ort), l = daten.zettel.filter(z => z.mo === mo && (nk(z.kunde) === n || s && streckeZu(z.kunde, z.ort) === s)), z = l.find(x => !x.sigK && !x.tage[i]);
    if (z) return [z, false];
    if (l.length && !await frage(l.some(x => x.sigK) ? 'Schon unterschrieben' : 'Tag schon eingetragen', l.some(x => x.sigK) ? `Der Zettel für ${name} ist in dieser Woche schon vom Kunden unterschrieben. Soll die App dafür einen zweiten Zettel anlegen?` : `Auf dem Zettel für ${name} steht an diesem Tag schon etwas. Soll die App für den zweiten Dienst einen neuen Zettel anlegen?`, 'Zweiten Zettel anlegen', 'Abbrechen', 'sanft')) return null;
    const neu = neuerZettel(mo, name, ort); daten.zettel.push(neu); return [neu, true];
  }

  // Offener Tag wird neu gezeichnet: Der Kasten passt sich weich an
  const neuzeichnen = () => { const alt = kastenStand(); zeige(false); kastenBewegen(alt); };
  const andereWoche = () => { tagBeenden(); offen = -1; dienstAuf = ''; ansicht = { art: 'woche' }; };
  const tu = {
    // Oben rechts „Mehr“: alles, was man seltener braucht
    mehr() {
      menue('Mehr', [['suchen', 'Zettel suchen', 'Suchen', 'Name, Ort, Datum oder Woche'], ['planen', 'Dienst planen', 'Monat', 'Kommt noch, zählt noch nicht'], ['zumkonto', 'Stundenkonto', 'Lohn', 'Plus und Minus'], ['lohn', 'Lohn und Arbeitszeit', 'Lohn', 'Vertrag, Zuschläge, Steuer'], ['sicherung', 'Sicherung', 'Sichern', 'Speichern und zurückholen'], ['hellwahl', 'Hell oder dunkel', 'Ansehen', HELLWAHL.find(x => x[0] === (daten.hell || ''))[1]], ['einrichten', 'Einstellungen', 'Zahnrad', 'Name, Unterschrift, Farbe, Mitteilungen'], ['anleitung', 'Anleitung', 'Hilfe', 'So funktioniert die App']], w => {
        if (w === 'planen' && ansicht.art !== 'woche') woche = montag(heute());
        if (w === 'anleitung') { ansicht = { art: 'anleitung', zurueck: ansicht }; zeige(); } else tu[w]();
      });
    },
    hellwahl() { menue('Hell oder dunkel', HELLWAHL.map(([k, n]) => [k || 'auto', n, 'Ansehen', k ? 'Immer so' : 'Wechselt mit dem iPhone']), w => tu.hell({ dataset: { k: w === 'auto' ? '' : w } })); },
    hell(b) { if (b.dataset.k) daten.hell = b.dataset.k; else delete daten.hell; speichern(); setzeFarbe(); zeige(false); },
    kasten(b) { const alt = kastenStand(); kastenAuf[b.dataset.s] = b.dataset.k; zeige(false); kastenBewegen(alt); },
    dienstauf(b) { const alt = kastenStand(); dienstAuf = b.dataset.k; zeige(false); kastenBewegen(alt); },
    monatstag(b) {
      const t = +b.dataset.t, l = tageszeilen(t).filter(istDienst);
      if (!l.length) { woche = montag(t); ansicht = { art: 'woche', leer: t }; offen = -1; zeige(); return; }
      const alt = kastenStand(); ansicht.tag = t; ansicht.tagk = b.dataset.k || ''; kastenAuf.monat = 'haupt'; zeige(false); kastenBewegen(alt);
    },
    monatssumme() { const alt = kastenStand(); delete ansicht.tag; zeige(false); kastenBewegen(alt); },
    offenalle() { const alt = kastenStand(); auf.offenalle = !auf.offenalle; zeige(false); kastenBewegen(alt); },
    wofirma(b) { ansicht.fi = +b.dataset.i; delete ansicht.zk; neuzeichnen(); },
    wozeit(b) { ansicht.zk = +b.dataset.k; neuzeichnen(); },
    async woja() {
      const a = ansicht, k = a.bekannt[a.fiAn], d = a.zeiten[a.zkAn], t = a.leer, mo = montag(t), i = (t - mo) / TAG; if (!k || !d) return;
      const vorher = JSON.stringify(daten), e = await zettelFuer(mo, i, k.name, k.ort); if (!e || ansicht !== a) return;
      const tag = { von: d.von, bis: d.bis, p: d.p.length ? d.p.map(p => [...p]) : [['', '']], sonst: '' };
      e[0].tage[i] = tag; merkeKunde(e[0]); if (!speichern()) return; blattZu(); meldeRueck(`${TAGE[i]} eingetragen: ${std(rechne(tag).min)} Std.`, vorher);
    },
    woplan() {
      const a = ansicht, k = a.bekannt[a.fiAn], d = a.zeiten[a.zkAn], t = a.leer; if (!k || !d) return; const vorher = JSON.stringify(daten);
      daten.geplant.push({ id: neueId(), t, kunde: k.name, ort: k.ort, von: d.von, bis: d.bis, p: d.p.map(p => [...p]) }); merkeKunde({ kunde: k.name, ort: k.ort }); if (!speichern()) return;
      blattZu(); meldeRueck(`Dienst am ${tagkurz(t)} geplant.`, vorher);
    },
    tagauf(b) {
      if (klappt) return; const t = +b.dataset.t, z = b.dataset.id && daten.zettel.find(x => x.id === b.dataset.id), schon = !!$('#tagblatt'); if (z && z.sigK) { tu.oeffne(b); return; }
      tagBeenden(); if (z) { ansicht = { art: 'woche', id: z.id }; offen = (t - z.mo) / TAG; } else { ansicht = { art: 'woche', leer: t }; offen = -1; }
      const alt = kastenStand(); woche = montag(t); zeige(false); kastenBewegen(alt);
    },
    tagwahl(b) { tu.tagauf({ dataset: { t: b.dataset.t } }); },
    tagmehr() { const z = zettel(), t = z.mo + offen * TAG; tagBeenden(); ansicht = { art: 'woche', leer: t }; offen = -1; neuzeichnen(); },
    firmenalle() { ansicht.alle = true; zeige(false); },
    async gearbeitetbei(b) {
      const k = ansicht.bekannt[b.dataset.i], t = ansicht.leer, mo = montag(t), i = (t - mo) / TAG, a = ansicht, e = await zettelFuer(mo, i, k.name, k.ort); if (!e || ansicht !== a) return;
      tagBeginnen(e[0], i, vorschlag(e[0], i), e[1]); ansicht = { art: 'woche', id: e[0].id }; neuzeichnen();
    },
    async sogearbeitet(b, aendern) {
      const g = daten.geplant.find(x => x.id === b.dataset.id); if (!g) return; const vorher = JSON.stringify(daten), mo = montag(g.t), i = (g.t - mo) / TAG, a = ansicht, e = await zettelFuer(mo, i, g.kunde.trim(), g.ort || ''); if (!e || ansicht !== a) return;
      const tag = { von: g.von, bis: g.bis, p: g.p.map(p => [...p]), sonst: '' };
      if (aendern) { tagBeginnen(e[0], i, tag, e[1]); woche = mo; ansicht = { art: 'woche', id: e[0].id }; neuzeichnen(); return; }
      e[0].tage[i] = tag; merkeKunde(e[0]); if (!speichern()) return; blattZu(); meldeRueck(`${TAGE[i]} eingetragen: ${std(rechne(tag).min)} Std.`, vorher);
    },
    andereZeit(b) { tu.sogearbeitet(b, true); },
    tagspeichern() { const z = neuTag && neuTag.z; neuTag = null; if (z) merkeKunde(z); speichern(); blattZu(); },
    tagverwerfen() { blattZu(() => tagBeenden(true)); },
    taggrund(b) {
      const t = +b.dataset.t, k = b.dataset.k, weg = grundAm(t) === k, vorher = JSON.stringify(daten);
      for (const x in GRUND) daten[x] = daten[x].filter(y => y !== t); if (!weg) daten[k].push(t); // ein Tag hat immer nur einen Grund
      speichern(); blattZu(); meldeRueck(weg ? `„${GRUND[k][0]}“ entfernt.` : `${TAGE[(t - montag(t)) / TAG]}: ${GRUND[k][0]} eingetragen.`, vorher);
    },
    zeitraum(b) { const t = b && b.dataset && +b.dataset.t || (woche === montag(heute()) ? heute() : woche), g = grundAm(t); ansicht = { art: 'zeitraum', zurueck: { ...letzteHaupt }, k: GRUENDE.includes(g) ? g : 'urlaub', von: ISO(t), bis: ISO(t), we: false }; zeige(); },
    zrgrund(b) { ansicht.k = b.dataset.k; zeige(false); },
    zrwe() { ansicht.we = !ansicht.we; zeige(false); },
    zrspeichern() {
      const l = zeitraumTage(), n = l.tage.length, k = ansicht.k, vorher = JSON.stringify(daten); if (l.fehler || !n) { melde(l.fehler || 'In diesem Zeitraum ist kein passender Tag.'); return; }
      const s = new Set(l.tage); for (const x in GRUND) daten[x] = daten[x].filter(y => !s.has(y)); if (k) daten[k].push(...l.tage); if (!speichern()) return;
      const z = ansicht.zurueck; if (z.art === 'woche') woche = montag(l.tage[0]); ansicht = z; zeige(); meldeRueck(k ? `${GRUND[k][0]} an ${n === 1 ? '1 Tag' : n + ' Tagen'} eingetragen.` : `${n === 1 ? '1 Eintrag' : n + ' Einträge'} entfernt.`, vorher);
    },
    zkunde(b) { ansicht = { art: 'zettel', id: b.dataset.id }; woche = zettel().mo; offen = -1; tu.kunde(); if (ansicht.art === 'zettel') zeige(); },
    // „Woche fertig“: Der Nutzer hält die Woche bei diesem Unternehmen für fertig. Eigene Unterschrift einsetzen, dann prüft und unterschreibt der Kunde.
    // Seltenes im Zettel: Menü statt vieler Knöpfe
    zettelmehr() {
      const z = zettel();
      menue('Mehr', [!z.sigM ? !problem(z) && ['ichrein', 'Nur ich unterschreibe', 'Unterschrift', 'Der Kunde kommt später dran'] : ['ichraus', 'Meine Unterschrift entfernen', 'Loeschen'], ['teile', 'Ohne Kunden verschicken', 'Verschicken', 'PDF ohne Unterschrift des Kunden'], ['abgegeben', 'Schon abgegeben', 'Erledigt', 'Keine Unterschrift nötig']].filter(Boolean), w => tu[w]());
    },
    async wochefertig(b) {
      const z = daten.zettel.find(x => x.id === b.dataset.id); if (!z) return;
      if (!daten.sig && !problem(z)) { ansicht = { art: 'ich', zurueck: ansicht }; zeige(); return; }
      if (ansicht.art !== 'zettel') { ansicht = { art: 'zettel', id: z.id }; woche = z.mo; offen = -1; zeige(); }
      await tu.kunde(null, true); if (ansicht.art !== 'kunde') return;
      const neu = dabei().filter(x => !x.sigM); for (const x of neu) x.sigM = { datum: datum(heute()), s: daten.sig };
      if (!speichern()) for (const x of neu) x.sigM = null;
    },
    // eigene Unterschrift direkt aus der Woche einsetzen, ohne den Zettel zu öffnen
    zich(b) {
      const z = daten.zettel.find(x => x.id === b.dataset.id); if (!z) return; const p = problem(z); if (p) { melde(p); return; }
      if (!daten.sig) { ansicht = { art: 'ich', zurueck: ansicht }; zeige(); return; }
      const vorher = JSON.stringify(daten); z.sigM = { datum: datum(heute()), s: daten.sig }; speichern(); zeige(false); meldeRueck(z.sigK ? 'Unterschrieben. Fertig zum Verschicken.' : 'Unterschrieben. Jetzt fehlt nur noch der Kunde.', vorher);
    },
    kmenue(b) { kartenmenue(b.dataset.id, b, false); },
    zurhaupt() { ansicht = letzteHaupt; zeige(); },
    kteile(b) { const z = daten.zettel.find(x => x.id === b.dataset.id); if (!z) return; const p = problem(z); if (p) { melde(p); return; } teilen([z]); },
    kweg(b) {
      const z = daten.zettel.find(x => x.id === b.dataset.id); if (!z) return;
      const vorher = JSON.stringify(daten), h = app.querySelector(`.kartenhalter[data-id="${z.id}"]`), los = () => { daten.zettel = daten.zettel.filter(a => a !== z); speichern(); zeige(false); meldeRueck('Stundenzettel gelöscht.', vorher); };
      if (!h || !bewegung()) return los();
      h.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(-60px) scale(.96)' }], { duration: 220, easing: 'ease-in', fill: 'forwards' }).onfinish = los;
    },
    blattzu() { blattZu(); },
    suchen() { ansicht = { art: 'suche', q: '', zurueck: ansicht.art === 'suche' ? ansicht.zurueck : ansicht }; zeige(); const f = $('#zsuche'); if (f) f.focus(); },
    suchezu() { ansicht = ansicht.zurueck || { art: 'woche' }; zeige(); },
    farbe(b) { const los = () => { daten.farbe = b.dataset.f === 'blau' ? '' : b.dataset.f; speichern(); setzeFarbe(); zeige(false); }; if (document.startViewTransition && bewegung()) document.startViewTransition(los); else los(); },
    zurueck() { andereWoche(); woche -= 7 * TAG; blaettere(-1); }, vor() { andereWoche(); woche += 7 * TAG; blaettere(1); }, jetzt() { andereWoche(); const r = Math.sign(montag(heute()) - woche); woche = montag(heute()); r ? blaettere(r) : zeige(); },
    woche() { ansicht = { art: 'woche' }; zeige(); }, einrichten() { ansicht = { art: 'einrichten' }; zeige(); },
    // Monat und Lohn bleiben beim Hin- und Herwechseln im selben Monat
    monat(_, art = 'monat') { const a = ['monat', 'lohnseite'].includes(ansicht.art) ? new Date(Date.UTC(ansicht.jahr, ansicht.monat, 1)) : new Date(woche + 3 * TAG); ansicht = { art, jahr: a.getUTCFullYear(), monat: a.getUTCMonth() }; zeige(); },
    lohnseite() { tu.monat(null, 'lohnseite'); }, zumkonto() { reiter = 'konto'; tu.lohnseite(); },
    monatvor(_, um = 1) { const d = new Date(Date.UTC(ansicht.jahr, ansicht.monat + um, 1)); ansicht = { art: ansicht.art, jahr: d.getUTCFullYear(), monat: d.getUTCMonth() }; blaettere(Math.sign(um)); },
    monatzurueck() { tu.monatvor(null, -1); },
    reiter(b) { const neu = reiter !== b.dataset.k; reiter = b.dataset.k; const alt = kastenStand(); zeige(false); zaehle(); if (neu) kastenBewegen(alt); }, lohn() { ansicht = { art: 'lohn', zurueck: ansicht }; zeige(); }, sicherung() { ansicht = { art: 'sicherung', zurueck: ansicht }; zeige(); },
    // Dienst wegen Feiertag ausgefallen: an und aus
    feier(b) {
      const t = +b.dataset.t, weg = daten.feier.includes(t); if (!feiertag(t)) return;
      daten.feier = daten.feier.filter(x => x !== t); if (!weg) daten.feier.push(t);
      speichern(); zeige(false); zaehle(); melde(weg ? 'Feiertag zählt nicht mehr mit.' : `${feiertag(t)} eingetragen: Dienst ausgefallen.`);
    },
    neu(b) {
      const z = neuerZettel(woche), tag = b && b.dataset && b.dataset.i; frischId = z.id; daten.zettel.push(z); offen = -1; ansicht = { art: 'zettel', id: z.id, ...(tag === undefined ? {} : { fuerTag: +tag }) }; zeige();
    },
    oeffne(b) {
      const los = () => { ansicht = { art: 'zettel', id: b.dataset.id }; const z = zettel(); offen = -1; woche = z.mo; zeige(); };
      if (!document.startViewTransition || !bewegung() || !b.classList.contains('zettelkarte')) return los();
      b.style.viewTransitionName = 'zettel'; // die Karte wächst zur Seite
      document.startViewTransition(() => { los(); app.style.viewTransitionName = 'zettel'; }).finished.finally(() => { app.style.viewTransitionName = ''; });
    },
    async loeschen() {
      const z = zettel(), leer = !z.kunde && !z.tage.some(Boolean);
      const vorher = JSON.stringify(daten);
      daten.zettel = daten.zettel.filter(a => a !== z); speichern(); if (!leer) meldeRueck('Stundenzettel gelöscht.', vorher);
      if (!bewegung() || !app.animate) { tu.woche(); return; }
      app.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateX(-40px) scale(.94)', opacity: 0 }], { duration: 220, easing: 'ease-in' }).onfinish = () => tu.woche();
    },
    nimm(b) { const k = ansicht.bekannt[b.dataset.i], z = zettel(); z.kunde = k.name; z.ort = k.ort; speichern(); const i = ansicht.fuerTag; delete ansicht.fuerTag; zeige(z.tage.some(Boolean) ? false : undefined); if (i >= 0) tu.tag({ dataset: { i } }); },
    anlegen() { ansicht.angelegt = true; const i = ansicht.fuerTag; delete ansicht.fuerTag; zeige(); if (i >= 0) tu.tag({ dataset: { i } }); },
    tag(b) {
      if (klappt) return;
      const i = +b.dataset.i, z = zettel();
      if (z.tage[i] && offen === i) { blattZu(); return; }
      if (!z.tage[i]) tagBeginnen(z, i, vorschlag(z, i)); offen = i;
      zeige(false); blattAuf();
    },
    planen(b) { const k = b && b.dataset && b.dataset.i !== undefined && (ansicht.bekannt || [])[b.dataset.i]; ansicht = { art: 'planen', zurueck: ansicht, tag: b && b.dataset && +b.dataset.t || (woche > heute() ? woche : heute() + TAG), kunde: k ? k.name : '', ort: k ? k.ort : '', von: '', bis: '', p: [['', '']] }; zeige(); },
    dienstplan() { ansicht = { art: 'dienstplan', zurueck: ansicht, text: '' }; zeige(); },
    dpzurueck() { ansicht.l = null; ansicht.nichts = ansicht.plan = ansicht.foto = false; zeige(); },
    async dpeinfuegen() {
      const a = ansicht; let t = ''; try { t = await navigator.clipboard.readText(); } catch (e) { }
      if (ansicht !== a || a.l) return;
      if (!t.trim()) { $('#dpfehler').textContent = 'Das hat nicht geklappt. Tippe lange in das Feld und wähle „Einsetzen“.'; return; }
      a.text = t; tu.dplesen();
    },
    dplesen() {
      const a = ansicht; if (!a.text.trim()) { $('#dpfehler').textContent = 'Bitte zuerst die Nachricht einfügen.'; wackle($('#dptext')); return; }
      const r = dpLesen(a.text); if (!r.l.length && !r.plan) { a.nichts = true; zeige(); return; }
      Object.assign(a, r); zeige();
    },
    kalender() { ansicht = { art: 'kalender' }; zeige(); },
    kurzbefehl() { ansicht = { art: 'kurzbefehl' }; zeige(); },
    kurzname() { (navigator.clipboard ? navigator.clipboard.writeText(KURZNAME) : Promise.reject()).then(() => melde('Name kopiert.'), () => melde('Kopieren ging nicht. Tippe den Namen bitte ab.')); },
    async kurztest() {
      const a = ansicht; starteKurzbefehl([{ kunde: 'Test Stundenzettel', t: heute() + TAG, von: '12:00', bis: '12:30' }]);
      if (!await frage('Hat der Probelauf geklappt?', 'Schau im Kalender nach: Morgen um 12 Uhr muss „Test Stundenzettel“ stehen. Den Termin kannst du danach löschen.', 'Ja, steht drin', 'Nein')) { melde('Vergleich die Schritte noch einmal in Ruhe.'); return; }
      daten.kurz = true; if (!speichern()) return; if (ansicht === a) tu.kalender(); melde('Kurzbefehl ist fertig, die Übergabe geht jetzt.');
    },
    kalgeben() { const l = kalenderStand().neu; if (!l.length) return; starteKurzbefehl(l); return tu.kalfrage(l); },
    async kaldatei() { const l = kalenderStand().neu, a = ansicht; if (l.length && await ausgeben([kalenderDatei(l)]) && ansicht === a) return tu.kalfrage(l); },
    async kalfrage(l) {
      const a = ansicht;
      if (!await frage('Sind die Termine im Kalender?', `Bei „Ja“ merkt sich die App ${l.length === 1 ? 'den Dienst' : 'die ' + l.length + ' Dienste'} und gibt ${l.length === 1 ? 'ihn' : 'sie'} nicht noch einmal weiter. So steht nichts doppelt im Kalender.`, 'Ja, sind drin', 'Nein, noch nicht')) return;
      daten.kalender = [...(daten.kalender || []).filter(k => k.t >= heute()), ...l.map(g => ({ t: g.t, kunde: g.kunde, von: g.von, bis: g.bis, notiz: g.notiz || '' }))]; if (!speichern()) return; if (ansicht === a) zeige(); melde('Im Kalender eingetragen.');
    },
    kalweg(b) { const k = (daten.kalender || [])[b.dataset.i]; if (!k) return; const vorher = JSON.stringify(daten); daten.kalender = daten.kalender.filter(x => x !== k); if (!speichern()) return; zeige(false); meldeRueck('Termin abgehakt.', vorher); },
    async kalneu() {
      if (!await frage('Noch einmal übergeben?', 'Stehen die Termine schon im Kalender, sind sie danach doppelt. Lösch sie vorher dort.', 'Noch einmal übergeben', 'Abbrechen', 'sanft')) return;
      const { da } = kalenderStand(); daten.kalender = daten.kalender.filter(k => !da.includes(k)); if (speichern()) zeige();
    },
    dpfoto() { const f = $('#planbild'); f.value = ''; f.click(); },
    dpweg(b) { const w = ansicht.weg[b.dataset.i]; w.an = !w.an; zeige(false); },
    dpfrei(b) { const f = ansicht.frei[b.dataset.i]; f.an = !f.an; zeige(false); },
    dpan(b) { const e = ansicht.l[b.dataset.i]; e.an = !e.an; zeige(false); },
    dpauf(b) { const e = ansicht.l[b.dataset.i]; e.auf = !e.auf; zeige(false); },
    dpspeichern() {
      const a = ansicht; if (a.plan) dpAbgleich(a); const l = a.l.filter(e => e.an && !e.schon), f = l.find(dpFehler); if (a.plan ? !dpZahl(a) : !l.length) { if (a.plan) zeige(false); return; }
      if (f) { f.auf = true; zeige(false); const k = app.querySelectorAll('.fund')[ansicht.l.indexOf(f)]; k.scrollIntoView({ block: 'center' }); wackle(k); melde(`${tagkurz(f.t)}: ${dpFehler(f)}`); return; }
      const vorher = JSON.stringify(daten);
      if (a.plan) {
        const weg = new Set([...l.flatMap(e => e.ersetzt.map(g => g.id)), ...a.weg.filter(w => w.an).map(w => w.g.id)]), frei = a.frei.filter(f => f.an), tage = new Set(l.map(e => e.t));
        daten.geplant = daten.geplant.filter(g => !weg.has(g.id)); for (const k in GRUND) if (k !== 'feier') daten[k] = daten[k].filter(t => !tage.has(t));
        for (const f of frei) if (!tage.has(f.t)) daten[f.art].push(f.t);
        for (const e of a.l) if (e.ergaenzt) { const g = daten.geplant.find(g => g.id === e.ergaenzt); if (g) g.notiz = e.notiz; }
        for (const e of l) {
          // Zweimal derselbe Dienst im Plan oder nach dem Ändern: nur einmal anlegen
          if (daten.geplant.some(g => dpGleich(g, e))) continue;
          const name = e.firma.trim(), ort = e.ort.trim(); daten.geplant.push({ id: neueId(), t: e.t, kunde: name, ort, von: e.von, bis: e.bis, p: e.p.filter(p => p[0] && p[1]).map(p => [...p]), ...(e.notiz.trim() ? { notiz: e.notiz.trim() } : {}) }); merkeKunde({ kunde: name, ort });
          if (e.adresse) { let k = infoZu(name); if (!k) daten.infos.push(k = { name, person: '', tel: '', adresse: '', treff: '' }); if (!k.adresse) k.adresse = e.adresse; }
        }
        const alle = [...l, ...frei, ...a.weg.filter(w => w.an).map(w => w.g)]; woche = montag(Math.min(...alle.map(e => e.t))); if (!speichern()) return; const { neu, alt } = kalenderStand(); ansicht = { art: neu.length || alt.length ? 'kalender' : 'woche' }; zeige(); meldeRueck('Plan übernommen.', vorher); return;
      }
      for (const e of l) { daten.geplant.push({ id: neueId(), t: e.t, kunde: e.firma.trim(), ort: e.ort.trim(), von: e.von, bis: e.bis, p: e.p.filter(p => p[0] && p[1]).map(p => [...p]) }); merkeKunde({ kunde: e.firma, ort: e.ort }); }
      woche = montag(Math.min(...l.map(e => e.t))); speichern(); ansicht = { art: 'woche' }; zeige(); meldeRueck(l.length === 1 ? '1 Dienst geplant.' : l.length + ' Dienste geplant.', vorher);
    },
    plantag(b) { ansicht.tag = +b.dataset.t; $('[data-plan=tag]').value = ISO(ansicht.tag); plantagNeu(); const w = $(`#planwoche .wahl[data-t="${ansicht.tag}"]`); if (w) w.focus({ preventScroll: true }); },
    plannimm(b) { const k = (ansicht.bekannt || [])[b.dataset.i]; if (!k) return; ansicht.kunde = k.name; ansicht.ort = k.ort; zeige(false); },
    plandienst(b) { const e = dienstzeiten({ kunde: ansicht.kunde })[b.dataset.k]; if (!e) return; ansicht.von = e.von; ansicht.bis = e.bis; ansicht.p = e.p.length ? e.p.map(p => [...p]) : [['', '']]; zeige(false); },
    planspeichern() {
      const a = ansicht, r = rechne(planTag(a));
      const f = !a.kunde.trim() ? ['Bitte trag ein, bei welcher Firma.', '[data-plan=kunde]'] : !a.von || !a.bis ? ['Bitte Beginn und Ende eintragen.', a.von ? '[data-plan=bis]' : '[data-plan=von]'] : r.fehler ? [r.fehler, '[data-plan=p0]'] : null;
      if (f) { $('#planfehler').textContent = f[0]; wackle($(f[1])); return; }
      daten.geplant.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: a.tag, kunde: a.kunde.trim(), ort: a.ort.trim(), von: a.von, bis: a.bis, p: a.p.filter(p => p[0] || p[1]).map(p => [...p]) });
      merkeKunde({ kunde: a.kunde, ort: a.ort }); woche = montag(a.tag); speichern(); ansicht = { art: 'woche' }; zeige(); melde(`Dienst am ${tagkurz(a.tag)} geplant.`);
    },
    async planweg(b) {
      const g = daten.geplant.find(x => x.id === b.dataset.id); if (!g) return;
      const vorher = JSON.stringify(daten);
      daten.geplant = daten.geplant.filter(x => x !== g); speichern(); zeige(false); meldeRueck('Geplanter Dienst entfernt.', vorher);
    },
    kilometer() { if (ansicht.art === 'strecke') { ansicht = ansicht.km; return zeige(); } ansicht = { art: 'kilometer', tt: heute(), tk: '' }; zeige(); },
    async kmpdf() { const s = kmStand(); if (!s || !s.f.length) { melde('Noch keine Fahrten für die Liste.'); return; } if (await ausgeben([kmPdf(s)])) melde('Kilometer-Liste erstellt.'); },
    async kmexcel() { const s = kmStand(); if (!s || !s.f.length) { melde('Noch keine Fahrten für die Liste.'); return; } if (await ausgeben([alsTabelle(`Kilometer_${ISO(heute())}.xlsx`, kmBlaetter(s))])) melde('Excel-Liste erstellt.'); },
    tachoschnell() { if (!kmStand()) { if (ansicht.art !== 'kilometer') tu.kilometer(); } else { ansicht.tacho = true; ansicht.tk = ''; ansicht.tt = heute(); zeige(false); blattAuf(); } const e = $('[data-tacho=km]'); if (e) { if (!ansicht.tacho) e.scrollIntoView({ block: 'center' }); e.focus({ preventScroll: true }); } },
    allezettel() { const k = 'zettel' + firma().name; auf[k] = !auf[k]; zeige(false); const b = $('.U-alle'); if (b) { b.focus({ preventScroll: true }); if (!auf[k]) b.scrollIntoView({ block: 'center' }); } },
    async tachospeichern() {
      const a = ansicht, km = kmZahl(a.tk), t = a.tt, l = tachoListe(), vor = l.filter(e => e.t < t).pop(), nach = l.find(e => e.t > t);
      const f = km === null ? 'Bitte den Tachostand als Zahl eintragen, zum Beispiel 2250.' : t > heute() ? 'Dieser Tag liegt in der Zukunft.' : vor && km < vor.km ? `Das ist weniger als am ${datum(vor.t)} (${tachoText(vor.km)} km).` : nach && km > nach.km ? `Das ist mehr als am ${datum(nach.t)} (${tachoText(nach.km)} km).` : '';
      if (f) { $('#tachofehler').textContent = f; wackle($('[data-tacho=km]')); return; }
      // Unplausibel: im Schnitt über 500 km am Tag seit dem Stand davor oder bis zum Stand danach
      const sprung = [vor && [km - vor.km, (t - vor.t) / TAG, vor.t], nach && [nach.km - km, (nach.t - t) / TAG, nach.t]].find(x => x && x[1] > 0 && x[0] / x[1] > 500);
      if (sprung && !await frage('Stimmt der Tachostand?', `${tachoText(km)} km wären ${kmText(sprung[0], 0)} km in ${sprung[1] === 1 ? '1 Tag' : sprung[1] + ' Tagen'} (Stand vom ${datum(sprung[2])}), also etwa ${kmText(sprung[0] / sprung[1], 0)} km am Tag. Vielleicht vertippt?`, 'Ja, stimmt', 'Ändern', 'sanft')) { wackle($('[data-tacho=km]')); return; }
      if (ansicht !== a) return;
      daten.km.tacho = [...daten.km.tacho.filter(e => e.t !== t), { t, km }]; if (!speichern()) return;
      a.tk = ''; a.tt = heute(); a.tacho = false; zeige(false); haken(); melde(l.length ? `Tachostand ${tachoText(km)} km gespeichert.` : 'Übernahme gespeichert. Ab diesem Tag zählt die App.');
    },
    async tachoweg(b) {
      const t = +b.dataset.t, e = daten.km.tacho.find(x => x.t === t); if (!e) return;
      const vorher = JSON.stringify(daten);
      daten.km.tacho = daten.km.tacho.filter(x => x !== e); speichern(); zeige(false); meldeRueck('Tachostand gelöscht.', vorher);
    },
    strecke(b) {
      const s = daten.km.strecken.find(x => x.id === b.dataset.id), name = s ? s.name : b.dataset.name || '';
      ansicht = { art: 'strecke', km: ansicht.art === 'kilometer' ? ansicht : ansicht.km, id: s ? s.id : '', name, kmw: s && Number.isFinite(s.km) ? kmZeig(s.km) : '', minw: s && Number.isFinite(s.min) ? String(s.min) : '', autoKm: s && s.auto ? s.km : null, adr: s && s.adr || (infoZu(name) || {}).adresse || '', vorl: !!(s && s.vorl), info: null }; zeige();
    },
    async streckespeichern() {
      if (!String(ansicht.kmw || '').trim() && ansicht.name.trim() && ansicht.adr.trim() && (daten.km.heim || '').trim()) { const a = ansicht; await tu.streckerechnen(); if (ansicht !== a || kmZahl(a.kmw) === null) return; }
      const a = ansicht, km = kmZahl(a.kmw), name = a.name.trim(), mi = String(a.minw || '').trim(), min = !mi ? null : /^\d{1,4}$/.test(mi) ? +mi : NaN, doppelt = daten.km.strecken.some(x => x.id !== a.id && nk(x.name) === nk(name));
      const f = !name ? ['Bitte den Namen eintragen.', 'name'] : doppelt ? ['Diese Strecke gibt es schon.', 'name'] : km === null ? ['Bitte die Kilometer hin und zurück als Zahl eintragen, zum Beispiel 41,2.', 'kmw'] : Number.isNaN(min) ? ['Bitte die Fahrzeit in ganzen Minuten eintragen, zum Beispiel 50.', 'minw'] : null;
      if (f) { streckenfehler('#streckefehler', f[0], `[data-strecke=${f[1]}]`); return; }
      let s = daten.km.strecken.find(x => x.id === a.id); if (!s) daten.km.strecken.push(s = { id: neueId(), namen: [] });
      Object.assign(s, { name, km, min: min === null ? undefined : min, adr: a.adr.trim(), vorl: a.vorl, auto: a.autoKm === km }); if (!speichern()) return; ansicht = a.km; zeige(); melde('Strecke gespeichert.');
    },
    streckeok() { ansicht.vorl = false; const s = daten.km.strecken.find(x => x.id === ansicht.id); if (s) { s.vorl = false; speichern(); } zeige(false); melde('Strecke bestätigt.'); },
    async streckeweg() {
      const s = daten.km.strecken.find(x => x.id === ansicht.id); if (!s) return;
      const vorher = JSON.stringify(daten);
      daten.km.strecken = daten.km.strecken.filter(x => x !== s); speichern(); ansicht = ansicht.km; zeige(); meldeRueck('Strecke entfernt.', vorher);
    },
    async streckerechnen() {
      const a = ansicht, von = (daten.km.heim || '').trim(), nach = a.adr.trim(), info = (art, name, text) => { a.info = art && { art, name, text }; if (ansicht === a) zeigeStreckeninfo(a); };
      if (!von || !nach) { streckenfehler('#streckefehler', !von ? 'Bitte zuerst deine Adresse eintragen.' : 'Bitte die Adresse des Einsatzorts eintragen.', !von ? '[data-heim]' : '[data-strecke=adr]'); return; }
      if (a.rechnet) return; a.rechnet = true; $('#streckefehler').textContent = ''; app.querySelectorAll('.falsch').forEach(x => x.classList.remove('falsch')); info('laedt');
      try {
        const r = await route(von, nach); if (ansicht !== a) return;
        a.autoKm = Math.round((r.hin + r.zurueck) * 10) / 10; a.kmw = kmZeig(a.autoKm); a.minw = String(r.min); a.vorl = false;
        info('gut', `${a.kmw}&nbsp;km, etwa ${r.min}&nbsp;Min.`, `Hin ${kmZeig(r.hin)}&nbsp;km, zurück ${kmZeig(r.zurueck)}&nbsp;km. Zum Übernehmen auf „Speichern“ tippen.`); zeige(false);
      } catch (e) {
        if (!e || e.message !== 'adresse') info('netz', 'Das hat nicht geklappt', 'Prüf das Internet und versuch es noch einmal. Du kannst die Kilometer auch selbst eintragen.');
        else { info(null); if (ansicht === a) streckenfehler('#streckefehler', 'Nicht gefunden. Versuch es mit Straße, PLZ und Ort.', e.wo === von ? '[data-heim]' : '[data-strecke=adr]'); }
      }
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
      if (!await frage('Mitteilungen ausschalten?', 'Montags kommt dann keine Mitteilung mehr. Zum Einschalten brauchst du danach einen neuen Code.', 'Ausschalten', 'Abbrechen', 'gefahr', 'Mitteilung')) return;
      const abo = await pushAbo().catch(() => null); if (abo) await abo.unsubscribe().catch(() => {});
      if (navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {}); melde('Mitteilungen sind aus.'); tu.mitteilungen();
    },
    dienst(b) {
      if (neuTag) neuTag.stand = ''; // bewusst gewählt: auch beim Zuziehen behalten
      const z = zettel(), t = z.tage[b.dataset.i], d = dienstzeiten(z)[b.dataset.k]; if (!t || !d) return;
      t.von = d.von; t.bis = d.bis; t.p = d.p.map(p => [...p]); speichern(); zeige(false);
      if (setzeZahl($('#gesamt'), std(summe(z)) + ' Std.')) huepf($('#gesamt'));
    },
    tagweg(b) { const vorher = JSON.stringify(daten), i = +b.dataset.i; blattZu(() => { zettel().tage[i] = null; speichern(); meldeRueck(`${TAGE[i]} entfernt.`, vorher); }); },
    tagkopie(b) { const z = zettel(), i = +b.dataset.i, j = +b.dataset.j; if (!z.tage[i] || z.tage[j]) return; z.tage[j] = Object.assign(JSON.parse(JSON.stringify(z.tage[i])), { sonst: '' }); neuTag = null; speichern(); zeige(false); melde(`Auch am ${TAGE[j]} eingetragen.`); },
    pause(b) { if (klappt) return; zettel().tage[b.dataset.i].p.push(['', '']); speichern(); zeige(false); const l = $$('#tagblatt .paar.mitweg'); aufklappen(l[l.length - 1]); },
    pauseweg(b) { zuklappen(b.closest('.paar'), () => { zettel().tage[b.dataset.i].p.splice(b.dataset.j, 1); speichern(); zeige(false); }); },
    ichrein() {
      const z = zettel();
      if (!daten.sig) { ansicht = { art: 'ich', zurueck: ansicht }; zeige(); return; }
      const p = problem(z); if (p) { melde(p); return; }
      z.sigM = { datum: datum(heute()), s: daten.sig }; speichern(); zeige(false); schreibeSig('m'); if (z.sigK) haken();
    },
    ichraus() { zettel().sigM = null; speichern(); zeige(false); },
    // Mehrere Zettel desselben Unternehmens in einer Woche: eine Unterschrift für alle. Ohne „Woche fertig“ nur die, die der Nutzer genauso weit hat
    async kunde(b, fertig) {
      const z = zettel(), p = problem(z); if (p) { zeigeProblem(z, p); return; }
      let alle = geschwister(z).filter(x => fertig === true || !x.sigM === !z.sigM); const halb = alle.filter(problem);
      if (halb.length && !await frage('Zweiter Zettel nicht fertig', `Für ${z.kunde.trim()} gibt es in dieser Woche noch einen Zettel, auf dem etwas fehlt. Er wird jetzt nicht mit unterschrieben.`, 'Trotzdem weiter', 'Abbrechen', 'sanft')) return;
      alle = alle.filter(x => !halb.includes(x));
      const knapp = alle.flatMap(z => [...(geprueftOk.get(z.id) === pruefSpur(z) ? [] : auffaellig(z)), ...z.tage.flatMap((x, i) => !x ? [] : [pausenhinweis(x) && 'Zu wenig Pause eingetragen.', ...zeithinweise(z.mo + i * TAG, z)].filter(Boolean).map(h => `${TAGE[i]}: ${h}`))]);
      if (knapp.length && !await frage('Bitte noch einmal ansehen', [...new Set(knapp)].join('\n\n'), 'Trotzdem weiter', 'Zeiten prüfen', 'sanft')) return;
      for (const x of alle) geprueftOk.set(x.id, pruefSpur(x));
      ansicht = { art: 'kunde', id: z.id, ids: alle.map(x => x.id) }; zeige();
    },
    ich() { ansicht = { art: 'ich', zurueck: ansicht }; zeige(); },
    abbruch() { ansicht = ansicht.art === 'stift' ? { art: 'kunde', id: ansicht.id, ids: ansicht.ids } : ansicht.art === 'kunde' ? { art: 'zettel', id: ansicht.id } : ansicht.zurueck; zeige(); },
    stift() { ansicht = { art: 'stift', id: ansicht.id, ids: ansicht.ids }; zeige(); },
    wisch() { striche = []; male($('.pad canvas'), striche); },
    fertig() {
      if (!genug(striche)) { $('.sagt').textContent = 'Hier fehlt noch die Unterschrift.'; wackle($('.pad')); return; }
      if (ansicht.art === 'ich') { daten.sig = striche; if (speichern()) tu.abbruch(); return; }
      const z = zettel(), alle = dabei(); for (const x of alle) x.sigK = { datum: datum(heute()), s: striche }; merkeKunde(z);
      if (!speichern()) { for (const x of alle) x.sigK = null; return; }
      ansicht = { art: 'zettel', id: z.id }; zeige(); schreibeSig('k'); if (z.sigM) haken(); melde(alle.length > 1 ? `Unterschrift für ${alle.length} Zettel gespeichert.` : 'Unterschrift gespeichert.');
    },
    async aendern() {
      const z = zettel(); if (!await frage('Zettel ändern?', 'Beide Unterschriften werden entfernt. Der Kunde muss danach neu unterschreiben.', 'Ändern', 'Abbrechen', 'gefahr')) return;
      z.sigK = z.sigM = null; z.geteilt = false; delete z.fertigAm; speichern(); zeige();
    },
    abgegeben() { const z = zettel(); if (z.sigK) return; z.abgegeben = true; speichern(); zeige(); haken(); melde('Als abgegeben markiert.'); },
    nichtabgegeben() { const z = zettel(); delete z.abgegeben; speichern(); zeige(); },
    teile() { const z = zettel(), p = problem(z); if (p) { zeigeProblem(z, p); return; } teilen([z]); },
    vorschau() { const z = zettel(), p = problem(z); if (p) { zeigeProblem(z, p); return; } vorschau([z]); },
    allevorschau() { vorschau(daten.zettel.filter(z => z.mo === woche && bereit(z))); },
    alle() { teilen(daten.zettel.filter(z => z.mo === woche && bereit(z))); },
    zurwoche(b) { woche = montag(+b.dataset.t); tu.woche(); if ('frei' in b.dataset) tu.tagauf({ dataset: { t: b.dataset.t } }); },
    zumonat(b) { ansicht = { art: ansicht.art === 'lohnseite' ? 'lohnseite' : 'monat', jahr: +b.dataset.j || ansicht.jahr, monat: +b.dataset.m }; zeige(); },
    nachholen() {
      const a = ansicht.a; let n = 0;
      for (const [nr, p] of ansicht.fehlen || []) { const t = Date.UTC(a.jahr, a.monat, nr); if (typeof p === 'number') { daten.nachtrag[t] = p; n++; } else if (!grundAm(t)) { daten.abgelehnt.push(t); n++; } }
      speichern(); zeige(false); melde(n === 1 ? '1 Tag übernommen.' : n + ' Tage übernommen.');
    },
    nachalle() { const a = ansicht.a; for (const k of Object.keys(daten.nachtrag)) { const d = new Date(+k); if (d.getUTCFullYear() === a.jahr && d.getUTCMonth() === a.monat) delete daten.nachtrag[k]; } speichern(); zeige(false); melde('Übernommene Tage entfernt.'); },
    nachweg() { const vorher = JSON.stringify(daten); for (const i of ALLE7) delete daten.nachtrag[woche + i * TAG]; speichern(); zeige(false); meldeRueck('Übernommene Stunden entfernt.', vorher); },
    abhaken() { const a = ansicht.a; daten.geprueft[schluessel(a.jahr, a.monat)] = { am: heute(), konto: a.konto, anders: ansicht.anders }; ansicht.fertig = true; speichern(); zeige(); if (ansicht.anders === 0) konfetti(); melde(MONATE[a.monat] + ' ist abgehakt.'); },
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
    hakenweg() { const a = ansicht.a; delete daten.geprueft[schluessel(a.jahr, a.monat)]; const oben = ansicht.fertig ? undefined : false; ansicht.fertig = false; speichern(); zeige(oben); },
    vergleich() { ansicht.fertig = false; zeige(); },
    pruefen() { const { jahr, monat } = ansicht; ansicht = { art: 'abrechnung', jahr, monat }; zeige(); },
    abrechnung() { $('#abrechnung').click(); },
    pwoeffnen() { const p = $('#pw').value; if (p) pruefeAbrechnung(ansicht.bytes, p, ansicht.datei); },
    monatauf() { const a = ansicht.a || ansicht; if (a.jahr) { ansicht = { art: 'lohnseite', jahr: a.jahr, monat: a.monat }; zeige(); } else tu.lohnseite(); },
    lohnwahl(b) { daten.lohn[b.dataset.f] = b.dataset.k; speichern(); zeige(false); },
    erklaerung(b) { const e = document.getElementById(b.getAttribute('aria-controls')); e.hidden = !e.hidden; auf[e.id] = !e.hidden; b.setAttribute('aria-expanded', !e.hidden); }, // „i“ auf der Lohn-Seite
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
      const p = $('#pw').value, kurz = p.length < 8, anders = !kurz && p !== $('#pw2').value;
      feldfehler($('#pw'), kurz ? 'Das Passwort braucht mindestens 8 Zeichen.' : ''); feldfehler($('#pw2'), anders ? 'Die beiden Passwörter sind nicht gleich.' : ''); if (kurz || anders || b.disabled) return;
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
      if (unternehmen().some(f => f.name.toLowerCase() === name.toLowerCase())) { const f = unternehmen().find(f => f.name.toLowerCase() === name.toLowerCase()); ansicht = { art: 'firma', name: f.name, zurueck: { art: 'firmen' } }; zeige(); melde('Diese Firma gibt es schon.'); return; }
      daten.kunden = [{ name, ort }, ...daten.kunden].slice(0, 100);
      if (!speichern()) { daten.kunden = daten.kunden.slice(1); return; }
      ansicht = { art: 'firma', name, zurueck: { art: 'firmen' } }; zeige(); melde('Firma gespeichert.');
    },
    async firmaweg() {
      const vorher = JSON.stringify(daten);
      daten.infos = daten.infos.filter(k => k.name !== ansicht.name); daten.kunden = daten.kunden.filter(k => k.name !== ansicht.name); speichern(); tu.firmen(); meldeRueck('Firma entfernt.', vorher);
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
  const BLAETTERN = { woche: ['zurueck', 'vor'], monat: ['monatzurueck', 'monatvor'], lohnseite: ['monatzurueck', 'monatvor'], jahr: ['jahrzurueck', 'jahrvor'] }, ruhig = matchMedia('(prefers-reduced-motion: reduce)');
  let zug = null, gewischt = 0;
  const schiebe = (px, dauer) => { for (const { style: s } of wandert()) { s.transition = dauer ? `transform ${dauer}ms ease-out, opacity ${dauer}ms ease-out` : px ? 'none' : ''; s.transform = px ? `translateX(${px}px)` : ''; s.opacity = px ? Math.max(.2, 1 - Math.abs(px) / 420) : ''; } };
  // Ziel einer Wischbewegung: [Aktion, Richtung] oder nichts
  function wischziel(nachRechts) {
    const zurueckknopf = $('#app .zurueck');
    if (nachRechts && zug.rand && zurueckknopf) return () => zurueckknopf.click();
    const b = BLAETTERN[ansicht.art]; return b && (() => tu[b[nachRechts ? 0 : 1]]());
  }
  // Wisch-Richtung im Inhalt, auch wenn die App gerade mitgedreht ist (siehe drehen)
  const pos = e => { const h = document.documentElement.classList; return h.contains('links') ? { x: innerHeight - e.clientY, y: e.clientX } : h.contains('rechts') ? { x: e.clientY, y: innerWidth - e.clientX } : { x: e.clientX, y: e.clientY }; };
  let gezogen = null; // Zettelkarte, die gerade zur Seite gezogen wird (dahinter: PDF und Löschen)
  app.addEventListener('pointerdown', e => {
    app.querySelectorAll('.kartenhalter.wisch').forEach(h => { if (!h.contains(e.target)) h.classList.remove('wisch'); });
    const p = pos(e); zug = e.pointerType === 'mouse' || !e.isPrimary || e.target.closest('.quer,input,textarea,.tagblatt') ? null : { id: e.pointerId, x: p.x, y: p.y, t: e.timeStamp, rand: p.x < 36, quer: false, karte: e.target.closest('.kartenhalter') };
  });
  app.addEventListener('pointermove', e => {
    if (gezogen && e.pointerId === gezogen.id) { gezogen.dx = Math.min(0, Math.max(-gezogen.w - 40, gezogen.start + pos(e).x - gezogen.x)); gezogen.el.lastChild.style.transform = `translateX(${gezogen.dx}px)`; return; }
    if (!zug || e.pointerId !== zug.id) return;
    const p = pos(e), dx = p.x - zug.x, dy = p.y - zug.y;
    if (!zug.quer) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { zug = null; return; }
      if (Math.abs(dx) < 12) return;
      const h = zug.karte;
      if (h && (dx < 0 || h.classList.contains('wisch'))) { clearTimeout(halte); const w = h.firstChild.offsetWidth; gezogen = { id: e.pointerId, x: zug.x, start: h.classList.contains('wisch') ? -w : 0, w, el: h, dx: 0 }; h.classList.add('zieht'); zug = null; app.setPointerCapture(e.pointerId); return; }
      if (!wischziel(dx > 0)) return; zug.quer = true; app.setPointerCapture(e.pointerId);
    }
    schiebe(wischziel(dx > 0) ? dx * .7 : dx * .15);
  });
  app.addEventListener('pointerup', e => {
    if (gezogen && e.pointerId === gezogen.id) { const k = gezogen; gezogen = null; gewischt = Date.now(); k.el.classList.remove('zieht'); k.el.lastChild.style.transform = ''; k.el.classList.toggle('wisch', k.dx < -k.w / 2); return; }
    const z = zug; if (!z || e.pointerId !== z.id) return;
    const dx = pos(e).x - z.x, schnell = Math.abs(dx) / Math.max(1, e.timeStamp - z.t) > .45, los = z.quer && (Math.abs(dx) > 90 || (Math.abs(dx) > 36 && schnell)) && wischziel(dx > 0); zug = null;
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
  app.addEventListener('pointercancel', () => { if (gezogen) { gezogen.el.classList.remove('zieht'); gezogen.el.lastChild.style.transform = ''; gezogen = null; } if (zug && zug.quer) schiebe(0, 200); zug = null; });  app.addEventListener('transitionend', e => { if (e.target.parentNode === app && !zug) e.target.style.transition = ''; });
  app.addEventListener('click', e => { if (e.isTrusted && Date.now() - gewischt < 350) { e.stopPropagation(); e.preventDefault(); } }, true); // nach dem Wischen nicht auch noch antippen
  $('#tabs').addEventListener('click', e => {
    const b = e.target.closest('[data-akt]'); if (!b) return;
    for (const k in kastenAuf) delete kastenAuf[k]; // jede Seite beginnt mit ihrem wichtigsten Kasten
    // nochmal auf „Woche“ tippen springt zur aktuellen Woche; sonst wechselt die Seite sofort (kein Überblenden: das iPhone braucht dafür einen Moment)
    tu[b.dataset.akt === 'woche' && ansicht.art === 'woche' ? 'jetzt' : b.dataset.akt](b);
  });

  /* ---------- Modern: Blatt von unten, Wischkarten, Menü, Suche, Begrüßung, Farben ---------- */
  const SYM = {
    kal: '<rect x="3.500" y="5" width="17" height="15" rx="3.500"/><path d="M3.500 10h17M8 3v4M16 3v4"/>',
    teilen: '<path d="M12 3v12M7.500 7.500L12 3l4.500 4.500"/><path d="M5 12v6.500A2.500 2.500 0 0 0 7.500 21h9a2.500 2.500 0 0 0 2.500-2.500V12"/>',
    weg: '<path d="M4 7h16M9.500 7V4.500h5V7M6.500 7l1 12.500A1.500 1.500 0 0 0 9 21h6a1.500 1.500 0 0 0 1.500-1.500l1-12.500"/>',
    farbe: '<path d="M12 3.500a8.500 8.500 0 1 0 0 17c1.300 0 1.900-.900 1.900-1.800 0-1.400-1.400-1.700-1.400-3 0-1 .800-1.700 1.900-1.700H17a3.500 3.500 0 0 0 3.500-3.500C20.500 6.900 16.700 3.500 12 3.500z"/><circle cx="7.800" cy="11" r="1.200"/><circle cx="10.500" cy="7.500" r="1.200"/><circle cx="14.800" cy="7.800" r="1.200"/>',
    firma: '<path d="M4 20V6.500A1.500 1.500 0 0 1 5.500 5h7A1.500 1.500 0 0 1 14 6.500V20M14 10h4.500a1.500 1.500 0 0 1 1.500 1.500V20M2.500 20h19M7.500 9h3M7.500 13h3"/>'
  };
  // Bilder für leere Seiten: immer dasselbe Fenster mit Tageslicht, davor ein Gegenstand
  const fenster = (name, ding) => `<svg class="leerbild" viewBox="34 14 172 152" aria-hidden="true">${ding}</svg>`;
  const BILDER = {
    zettel: fenster('zettel', '<g transform="rotate(-6 120 104)"><rect x="82" y="50" width="76" height="100" rx="4" class="b-haupt"/><path d="M98 76h44M98 94h44M98 112h26" class="b-strich" stroke-width="5"/></g>'),
    lupe: fenster('lupe', '<circle cx="112" cy="92" r="32" class="b-glas" stroke-width="12"/><path d="M136 118l24 26" class="b-stiel" stroke-width="14"/>'),
    firma: fenster('firma', '<path d="M72 92 120 54l48 38v50a10 10 0 0 1-10 10H82a10 10 0 0 1-10-10z" class="b-haupt"/><rect x="107" y="112" width="26" height="40" rx="8" class="b-auf"/>'),
    jahr: fenster('jahr', '<rect x="78" y="46" width="38" height="50" rx="14" class="b-haupt"/><rect x="124" y="84" width="38" height="62" rx="14" class="b-stiel" stroke-width="5" stroke-dasharray="9 9"/>'),
    konto: fenster('konto', '<circle cx="120" cy="98" r="44" class="b-haupt"/><path d="M120 72v26l17 11" class="b-strich" stroke-width="7"/>')
  };
  // Zettelkarte in der Woche: nach links wischen zeigt PDF und Löschen
  const wischkarte = z => `<div class="kartenhalter" data-id="${z.id}" style="--aw:${erledigt(z) ? 84 : 168}px"><div class="kartenaktionen">${erledigt(z) ? '' : `<button type="button" class="klein stark" data-akt="kteile" data-id="${z.id}">${sym('Verschicken')}PDF</button>`}<button type="button" class="klein stark rot" data-akt="kweg" data-id="${z.id}">${sym('Loeschen')}Löschen</button></div>${zettelreihe(z)}</div>`;
  app.addEventListener('click', e => { const h = e.target.closest('.kartenhalter.wisch'); if (h && e.target.closest('.zettelkarte')) { e.stopPropagation(); e.preventDefault(); h.classList.remove('wisch'); } }, true);

  // Menü von unten (wie bei iOS). wahl() läuft gleich beim Antippen, damit Teilen erlaubt bleibt.
  function menue(titel, liste, wahl, nachHalten) {
    const d = document.createElement('dialog'); d.className = 'menue bogen';
d.innerHTML = `<div class="griff" aria-hidden="true"></div>${titel ? `<p class="titel menukopf" tabindex="-1" autofocus>${titel}</p>` : '<span tabindex="-1" autofocus></span>'}${liste.map(([w, text, z, unten]) => [w, text, z, unten === true, unten === true ? '' : unten]).map(([w, text, z, rot, unten]) => `<button type="button" data-w="${w}" class="zeile zeile-frei${rot ? ' rot' : ''}"><span class="rund${rot ? ' rot' : ''}">${sym(z)}</span><span class="mitte"><span class="stark block">${text}</span>${unten ? `<span class="klein leise block">${unten}</span>` : ''}</span></button>`).join('')}<div style="margin-top:12px"><button type="button" class="k k-weich k-gross" data-w="">Abbrechen</button></div>`;
    let bereit = !nachHalten; if (nachHalten) addEventListener('pointerup', () => setTimeout(() => { bereit = true; }, 40), { once: true });
    d.addEventListener('click', e => { if (!bereit) return; const b = e.target.closest('[data-w]'); if (!b && e.target !== d) return; d.close(); if (b && b.dataset.w) wahl(b.dataset.w); });
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
  }
  function kartenmenue(id, karte, halten = true) {
    const z = daten.zettel.find(x => x.id === id); if (!z) return;
    menue(`${esc(z.kunde.trim() || 'Ohne Namen')}<br><small class="klein leise" style="font-weight:500">KW ${kw(z.mo).nr}, ${std(summe(z))} Std.</small>`, [
      ['auf', 'Öffnen', 'Stundenzettel'],
      ...(erledigt(z) ? [] : [['teile', bereit(z) ? 'PDF verschicken' : 'Als PDF teilen', 'Verschicken']]),
      ...(problem(z) || z.geteilt ? [] : [['vorschau', 'PDF ansehen', 'Suchen']]),
      ...(z.kunde.trim() ? [['firma', 'Infos zum Kunden', 'Unternehmen']] : []),
      ['weg', 'Löschen', 'Loeschen', true]], w => {
      if (w === 'auf') tu.oeffne(karte.isConnected ? karte : { dataset: { id }, classList: { contains: () => false } });
      if (w === 'teile') tu.kteile({ dataset: { id } });
      if (w === 'vorschau') vorschau([z]);
      if (w === 'firma') { ansicht = { art: 'firma', name: z.kunde.trim(), zurueck: ansicht }; zeige(); }
      if (w === 'weg') tu.kweg({ dataset: { id } });
    }, halten);
  }
  // Lange auf eine Zettelkarte drücken: Menü
  let halte = null;
  app.addEventListener('pointerdown', e => {
    clearTimeout(halte); const k = e.target.closest('.zettelkarte'); if (!k || !e.isPrimary || e.button > 0) return;
    const x = e.clientX, y = e.clientY;
    const aus = ev => { if (ev.type === 'pointermove' && Math.hypot(ev.clientX - x, ev.clientY - y) < 9) return; clearTimeout(halte); removeEventListener('pointermove', aus); removeEventListener('pointerup', aus); removeEventListener('pointercancel', aus); };
    addEventListener('pointermove', aus); addEventListener('pointerup', aus); addEventListener('pointercancel', aus);
    halte = setTimeout(() => { zug = null; kartenmenue(k.dataset.id, k); }, 480);
  });
  // Tag im Zettel: Zeiten in einem Blatt von unten eintragen (zum Schließen runterziehen)
  function blattTag(z) {
    const i = offen, t = z && !z.sigK && i >= 0 && z.tage[i]; if (!t) return '';
    const neu = neuTag && neuTag.z === z && neuTag.i === i, tag = z.mo + i * TAG, r = rechne(t), d = dienstzeiten(z), nr = j => t.p.length > 1 ? j + 1 + '. ' : '';
    const zeit = (name, wert, attr, art = '') => `<div class="feld ${art}"><label><span class="feld-name">${name}</span><span class="feld-kasten feld-zeit"><input type="time" data-tag="${i}" ${attr} value="${esc(wert)}"></span></label></div>`;
    const auch = t.von && t.bis && !r.fehler && !r.ohne ? ALLE7.filter(j => j !== i && !z.tage[j] && !grundAm(z.mo + j * TAG) && !belegtVon(z, j).length) : [];
    const drin = ansicht.art === 'woche', vor = drin ? `${tagstreifen(tag)}<section class="ka of tagblatt drin" id="tagblatt" data-kk="tag" aria-label="${TAGE[i]}, ${kurz(tag)}"><div class="ob"><div class="mitte"><p>${tagLang(tag)}${tag === heute() ? ', heute' : ''}${feiertag(tag) ? ', ' + feiertag(tag) : ''}</p><h2 class="name">${esc(z.kunde.trim()) || 'Ohne Namen'}</h2></div>${neu ? '' : '<button type="button" class="zuk" data-akt="blattzu">Schließen</button>'}</div><p class="uw"><b id="std${i}">${stdText(r)}</b><span id="zuschlag${i}">${zuschlagText(zuschlagEuro(z.mo, i, t))}</span></p>` : '';
    return `${drin ? vor : `<div class="tagblatt" id="tagblatt"><div class="blattgrund" data-akt="blattzu"></div><div class="bogen blattbox" role="dialog" aria-modal="true" aria-label="${TAGE[i]}, ${kurz(tag)}"><div class="griff" aria-hidden="true"></div>
      <div class="blattkopf2"><span id="tagmarke">${tagMarke(z, t, i)}</span><div class="mitte"><h2 class="titel">${TAGE[i]}</h2>${ansicht.art === 'woche' ? `<p class="stark">${esc(z.kunde.trim())}</p>` : ''}<p class="klein leise">${datum(tag)}${tag === heute() ? ', heute' : ''}${feiertag(tag) ? ', ' + feiertag(tag) : ''}</p></div><div class="tagstd"><p id="std${i}">${stdText(r)}</p><p class="klein leise" id="zuschlag${i}"${lohnDa() ? ' data-kein' : ''}>${zuschlagText(zuschlagEuro(z.mo, i, t))}</p></div></div>`}
      <div class="B-inhalt tagfelder">${d.length ? `<h3 class="klein">Deine Dienste bei ${esc(z.kunde.trim())}</h3><div class="B-dienste" role="group" aria-label="Dienst übernehmen">${d.map((e, k) => `<button type="button" class="B-dienst" data-akt="dienst" data-i="${i}" data-k="${k}" aria-pressed="${dienstSchluessel(e) === dienstSchluessel(t)}" aria-label="${e.von} bis ${e.bis} Uhr, ${std(e.min)} Stunden">${sym('Erledigt', 20)}<span class="titel">${e.von} –<br>${e.bis}</span><span class="klein">${std(e.min)}&nbsp;Std.</span></button>`).join('')}</div>` : ''}
      <div class="taghinweise" id="fehler${i}" aria-live="polite">${fehlerKasten(t)}</div>
      <div class="zeitpaar">${zeit('Beginn', t.von, 'data-feld="von"')}${zeit('Ende', t.bis, 'data-feld="bis"')}</div><p class="klein stark B-sym nachtzeile" id="bismorgen">${bisMorgen(r, i)}</p>
      ${t.p.map((p, j) => `<div class="B-pause paar mitweg">${zeit(nr(j) + 'Pause von', p[0], `data-p="${j}" data-k="0"`)}${zeit('bis', p[1], `data-p="${j}" data-k="1"`)}<button type="button" class="k k-symbol pauseweg" data-akt="pauseweg" data-i="${i}" data-j="${j}" aria-label="${nr(j)}Pause entfernen">${sym('Schliessen', 22)}</button></div>`).join('')}
      ${t.p.length < 2 ? `<button type="button" class="k k-leer k-klein pausedazu" data-akt="pause" data-i="${i}" aria-label="Pause hinzufügen">${sym('Plus', 22)}${t.p.length ? 'Zweite Pause' : 'Pause'}</button>` : ''}
      <div class="taghinweise" id="hinweis${i}" aria-live="polite">${hinweisKaesten(z, i)}</div>
      <div class="feld sonstfeld"><label><span class="feld-name">Sonstiges</span><span class="feld-kasten"><input type="text" data-tag="${i}" data-feld="sonst" value="${esc(t.sonst)}" placeholder="Steht so auf dem Zettel" autocomplete="off"></span></label></div>
      ${auch.length ? `<h3 class="klein">Gleich auch eintragen am</h3><div class="auchtage" role="group" aria-label="Für andere Tage übernehmen">${auch.map(j => `<button type="button" class="wahl" data-akt="tagkopie" data-i="${i}" data-j="${j}" aria-label="${TAGE[j]}, ${kurz(z.mo + j * TAG)}">${TAGE[j].slice(0, 2)}</button>`).join('')}</div>` : ''}
      <div class="tagende">${ansicht.art === 'woche' ? '<button type="button" class="k k-leer k-klein" data-akt="tagmehr">Zweiter Dienst, krank oder frei</button>' : ''}${neu ? '' : `<button type="button" class="k k-leer k-klein tagweg" data-akt="tagweg" data-i="${i}">${sym('Loeschen', 22)}Tag entfernen</button>`}</div></div>
      <div class="B-fuss">${neu ? '<div class="v-paar"><button type="button" class="k k-weich k-gross" data-akt="tagverwerfen">Verwerfen</button><button type="button" class="k k-voll k-gross" data-akt="tagspeichern">Speichern</button></div>' : '<button type="button" class="k k-voll k-gross" data-akt="blattzu">Fertig</button>'}</div>${drin ? '</section>' : '</div></div>'}`;
  }
  // Stunden im Kopf: große Zahl mit kleinem „Std.“ (der reine Text bleibt wie in 15-start.js, sonst rollt die Zahl bei jeder Eingabe)
  const stdText = r => r.fehler ? '<span class="stark">unvollständig</span>' : r.ohne ? '<span class="stark">ohne Stunden</span>' : `<span class="zahl-klein">${std(r.min)}</span><span class="stark"> Std.</span>`;
  const bisMorgen = (r, i) => !r.fehler && r.bis > 1440 ? `${sym('Nacht', 20)}Geht bis ${TAGE[(i + 1) % 7]}` : '';
  // Nach jeder Eingabe im offenen Tag: Text aus 15-start.js in die gestaltete Form bringen
  function frischTag(z, i) {
    const t = z.tage[i], b = $('#tagblatt'); if (!t || !b || i !== offen) return;
    const r = rechne(t), setze = (id, h) => { const x = $(id); if (x) x.innerHTML = h; };
    setze('#std' + i, stdText(r)); setze('#fehler' + i, fehlerKasten(t)); setze('#hinweis' + i, hinweisKaesten(z, i)); setze('#tagmarke', tagMarke(z, t, i)); setze('#bismorgen', bisMorgen(r, i)); zeitFehler();
    const d = dienstzeiten(z); b.querySelectorAll('.B-dienst').forEach(k => k.setAttribute('aria-pressed', !!d[k.dataset.k] && dienstSchluessel(d[k.dataset.k]) === dienstSchluessel(t)));
  }
  // Fehlt genau eine Uhrzeit eines Paares, bekommt ihr Feld den roten Rand
  function zeitFehler() {
    $$('#tagblatt .zeitpaar, #tagblatt .B-pause').forEach(p => { const [a, b] = p.querySelectorAll('input'); a.closest('.feld').classList.toggle('fehler', !a.value && !!b.value); b.closest('.feld').classList.toggle('fehler', !!a.value && !b.value); });
  }
  function passeBlatt() {
    const b = $('#tagblatt .blattbox'), vv = window.visualViewport; document.documentElement.classList.toggle('blattoffen', !!b); if (!b) { zeitFehler(); return; }
    const inhalt = b.querySelector('.B-inhalt'); inhalt.scrollTop = blattY; zeitFehler(); if (!vv) return;
    const taste = Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop));
    b.style.bottom = taste + 'px'; b.style.maxHeight = Math.round(vv.height * .92) + 'px'; b.classList.toggle('tasten', taste > 80);
    const f = document.activeElement; if (taste > 80 && inhalt.contains(f)) { const a = f.closest('.feld').getBoundingClientRect(), c = inhalt.getBoundingClientRect(); if (a.bottom > c.bottom - 8) inhalt.scrollTop += a.bottom - c.bottom + 8; else if (a.top < c.top) inhalt.scrollTop -= c.top - a.top + 8; }
  }
  // Wird das Fenster neu gezeichnet (Pause dazu, Dienst gewählt), bleibt es an derselben Stelle gescrollt
  let blattY = 0;
  app.addEventListener('scroll', e => { if (e.target.matches && e.target.matches('#tagblatt .B-inhalt')) blattY = e.target.scrollTop; }, true);
  if (window.visualViewport) { visualViewport.addEventListener('resize', passeBlatt); visualViewport.addEventListener('scroll', passeBlatt); }
  function blattAuf() {
    blattY = 0; passeBlatt(); const b = $('#tagblatt'); if (!b || b.matches('.drin') || !bewegung()) return;
    b.lastChild.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,.9,.25,1)' });
    b.firstChild.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
  }
  // Der gerade eingetragene Tag hebt sich in der Liste kurz hervor
  function betone(i) { if (ansicht.art === 'zettel') zaehle(); const z = ansicht.art === 'zettel' && zettel(), e = z && i >= 0 && z.tage[i] && $(`#app [data-akt=tag][data-i="${i}"]`); if (e && bewegung()) e.animate([{ transform: 'none' }, { transform: 'scale(1.035)' }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
  function blattZu(dann) {
    if (klappt) return;
    const b = $('#tagblatt'), i = offen, drin = !!b && b.matches('.drin'), a = ansicht, tagT = Number.isFinite(a.leer) ? a.leer : zettel() && i >= 0 ? zettel().mo + i * TAG : null, alt = drin && kastenStand();
    const fertig = () => { klappt = false; offen = -1; ansicht.tacho = false; if (dann) dann(); tagBeenden(); const w = ansicht.art === 'woche'; if (w) ansicht = { art: 'woche' }; if (w && tagT !== null) dienstAuf = (tageszeilen(tagT).filter(istDienst).pop() || {}).key || dienstAuf; zeige(false); betone(i); if (w) { zaehle(); wocheGeschafft(); } if (drin) kastenBewegen(alt); };
    if (!b || drin || !bewegung()) return fertig();
    klappt = true; const box = b.lastChild;
    box.animate([{ transform: box.style.transform || 'none' }, { transform: 'translateY(105%)' }], { duration: 230, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }).onfinish = fertig;
    b.firstChild.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 230, fill: 'forwards' });
  }
  let ziehen = null;
  app.addEventListener('pointerdown', e => {
    const g = e.target.closest('.blattbox .griff, .blattbox .blattkopf2'); if (!g || klappt) return;
    const box = g.closest('.blattbox'); ziehen = { id: e.pointerId, y: pos(e).y, t: e.timeStamp, box, dy: 0 }; box.style.transition = 'none';
    try { box.setPointerCapture(e.pointerId); } catch (x) { }
  });
  app.addEventListener('pointermove', e => { if (!ziehen || e.pointerId !== ziehen.id) return; ziehen.dy = Math.max(0, pos(e).y - ziehen.y); ziehen.box.style.transform = ziehen.dy ? `translateY(${ziehen.dy}px)` : ''; });
  const losZiehen = e => {
    const z = ziehen; if (!z || e.pointerId !== z.id) return; ziehen = null;
    if (z.dy > 110 || z.dy > 30 && z.dy / Math.max(1, e.timeStamp - z.t) > .5) { gewischt = Date.now(); blattZu(); return; }
    z.box.style.transition = 'transform .28s cubic-bezier(.2,.9,.3,1.2)'; z.box.style.transform = '';
  };
  app.addEventListener('pointerup', losZiehen); app.addEventListener('pointercancel', losZiehen);

  // Zettel suchen: nach Unternehmen, Ort, Datum oder KW
  const heuhaufen = z => [z.kunde, z.ort, 'kw ' + kw(z.mo).nr, ...z.tage.flatMap((t, i) => t ? [datum(z.mo + i * TAG), TAGE[i], MONATE[new Date(z.mo + i * TAG).getUTCMonth()] + ' ' + new Date(z.mo + i * TAG).getUTCFullYear()] : [])].join(' ').toLowerCase();
  function treffer(q) {
    const w = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!w.length) return leer('In allen Zetteln suchen', 'Zum Beispiel nach einer Firma, einem Ort, „17.12.“ oder „KW 51“.', '', 'lupe');
    const l = daten.zettel.filter(z => (z.kunde.trim() || z.tage.some(Boolean)) && w.every(x => heuhaufen(z).includes(x))).sort((a, b) => b.mo - a.mo);
    if (!l.length) return leer('Nichts gefunden', 'Versuch es mit einem anderen Wort.', '', 'lupe');
    return `<p class="leise U-anzahl" role="status">${l.length}&nbsp;Zettel gefunden</p>${l.slice(0, 60).map(z => `<h2 class="klein P-woche"><span class="stark">KW&nbsp;${kw(z.mo).nr}</span> <span class="leise">${kurz(z.mo)} – ${datum(z.mo + 6 * TAG)}</span></h2>${zettelkarte(z)}`).join('')}`;
  }
  function vSuche() {
    return `${kopf('Zettel suchen', '', 'suchezu')}<div class="oben-feld">${suchfeld('zsuche', ansicht.q, 'Name, Ort, Datum, KW', 'Zettel suchen')}</div><div class="blatt-unten" id="treffer">${treffer(ansicht.q)}</div>`;
  }
  app.addEventListener('input', e => { if (e.target.id === 'zsuche') { ansicht.q = e.target.value; $('#treffer').innerHTML = treffer(ansicht.q); } });
  app.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'zsuche') { e.preventDefault(); e.target.blur(); } });


  /* ---------- Vorschau: genau das PDF, das verschickt wird ---------- */
  // pdfjs-4.js (Mozilla, Lizenz in pdfjs-Lizenz.txt) wird erst beim ersten Öffnen geladen und liegt danach offline bereit
  let pdfWerk = null;
  const holePdfWerk = () => pdfWerk = pdfWerk || import('./pdfjs-4.js').then(m => { m.GlobalWorkerOptions.workerSrc = './pdfjs-4-worker.js'; return m; }).catch(e => { pdfWerk = null; throw e; });
  // Leeren weißen Rand rundherum weglassen, dann ist die Schrift größer
  function ohneRand(c) {
    const f = 8, b = Math.ceil(c.width / f), h = Math.ceil(c.height / f), k = document.createElement('canvas'); k.width = b; k.height = h;
    const x = k.getContext('2d'); x.drawImage(c, 0, 0, b, h); const p = x.getImageData(0, 0, b, h).data; let l = b, r = -1, o = h, u = -1;
    for (let j = 0; j < h; j++) for (let i = 0; i < b; i++) { const n = (j * b + i) * 4; if (p[n] + p[n + 1] + p[n + 2] < 740) { l = Math.min(l, i); r = Math.max(r, i); o = Math.min(o, j); u = Math.max(u, j); } }
    if (r < 0) return c;
    const rand = b * .045; l = Math.max(0, l - rand); o = Math.max(0, o - rand); r = Math.min(b, r + 1 + rand); u = Math.min(h, u + 1 + rand);
    const z = document.createElement('canvas'); z.width = Math.round((r - l) * f); z.height = Math.round((u - o) * f); z.getContext('2d').drawImage(c, -Math.round(l * f), -Math.round(o * f)); return z;
  }
  async function vorschau(liste) {
    if (!vorlage()) { teilen(liste); return; }
    let dateien; try { dateien = liste.map(alsDatei); } catch (e) { melde(e.message); return; }
    const fertig = liste.every(bereit), viele = liste.length > 1, d = document.createElement('dialog'); d.id = 'vorschau'; d.setAttribute('aria-labelledby', 'vorschautitel');
    d.innerHTML = `<header><button type="button" class="stark" data-v="zu">Schließen</button><h2 id="vorschautitel">Vorschau</h2><button type="button" class="k k-symbol" data-v="gross" aria-pressed="false" aria-label="Vergrößern">${sym('Suchen', 24)}</button></header>
      <div class="v-raum"><div class="v-seiten">${dateien.map((f, i) => `<figure>${viele ? `<figcaption class="stark">${esc(liste[i].kunde.trim())}</figcaption>` : ''}<div class="v-blatt" role="img" aria-label="PDF ${esc(f.name)}"><span class="kreisel" aria-hidden="true"></span></div><p class="klein v-name">${esc(f.name).replace(/_/g, '_<wbr>')}</p></figure>`).join('')}</div></div>
      <footer>${fertig ? `<button type="button" class="k k-voll k-gross" data-v="los">${sym('Verschicken', 22)}${viele ? `${liste.length} PDFs verschicken` : 'PDF verschicken'}</button>` : `<p class="klein">${sym('Unterschrift', 20)}<span>${liste[0].sigM ? 'So sieht das PDF gerade aus. Die Unterschrift des Kunden fehlt noch.' : 'So sieht das PDF gerade aus. Es ist noch nicht fertig unterschrieben.'}</span></p>`}</footer>`;
    document.body.append(d); document.documentElement.classList.add('blattoffen'); d.showModal();
    const raum = d.querySelector('.v-raum'), knopf = d.querySelector('[data-v=gross]'), zu = () => d.close();
    d.addEventListener('close', () => { document.documentElement.classList.remove('blattoffen'); d.remove(); });
    // Antippen vergrößert genau an der Stelle, noch einmal zeigt wieder das ganze Blatt
    const zoom = (x, y) => {
      const r = raum.getBoundingClientRect(), g = !d.classList.contains('gross'), vor = raum.scrollWidth, vh = raum.scrollHeight, px = x - r.left, py = y - r.top, sx = raum.scrollLeft + px, sy = raum.scrollTop + py;
      d.classList.toggle('gross', g); knopf.setAttribute('aria-pressed', g); knopf.setAttribute('aria-label', g ? 'Verkleinern' : 'Vergrößern');
      raum.scrollLeft = sx * raum.scrollWidth / vor - px; raum.scrollTop = sy * raum.scrollHeight / vh - py;
    };
    d.addEventListener('click', e => {
      const a = e.target.closest('[data-v]'), r = raum.getBoundingClientRect();
      if (a) { if (a.dataset.v === 'zu') zu(); else if (a.dataset.v === 'gross') zoom(r.left + r.width / 2, r.top + r.height / 3); else { zu(); teilen(liste); } }
      else if (e.target.closest('.v-blatt canvas')) zoom(e.clientX, e.clientY);
    });
    try {
      const werk = await holePdfWerk();
      for (const [i, f] of dateien.entries()) {
        const lade = werk.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false, useSystemFonts: true }), pdf = await lade.promise, blatt = d.querySelectorAll('.v-blatt')[i];
        for (let n = 1; n <= pdf.numPages && d.open; n++) {
          const s = await pdf.getPage(n), c = document.createElement('canvas'), v = s.getViewport({ scale: 2200 / s.getViewport({ scale: 1 }).width }); c.width = v.width; c.height = v.height;
          await s.render({ canvasContext: c.getContext('2d'), viewport: v }).promise; if (n === 1) blatt.textContent = ''; blatt.classList.add('da'); blatt.append(ohneRand(c));
        }
        lade.destroy(); if (!d.open) return;
      }
    } catch (e) {
      if (d.open) d.querySelectorAll('.v-blatt').forEach(b => { if (!b.querySelector('canvas')) b.innerHTML = `<p>${navigator.onLine === false ? 'Die Vorschau braucht beim ersten Mal Internet.' : 'Die Vorschau konnte nicht geladen werden.'} Das PDF selbst ist davon nicht betroffen.</p>`; });
    }
  }
  const uhrMin = s => { const m = /^(\d{1,2}):(\d{2})/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : null; };
  // Der offene Dienst von heute rechnet mit: losfahren, läuft gerade, Feierabend und der Strich „jetzt“
  setInterval(() => {
    const e = $('#gruss'); if (!e || !heuteOffen || document.hidden) return; e.innerHTML = heuteInnen(heuteOffen);
    const j = e.closest('.of').querySelector('.zs'), n = document.createElement('div'); n.innerHTML = zeitleiste(heuteOffen); if (j && n.firstChild) j.replaceWith(n.firstChild);
  }, 30000);

  // Ist die große Zahl weggescrollt, wird der Kopf von Woche und Monat zur kleinen Zeile (siehe html.gerollt)
  function kopfleiste() { rolleLeiste(); }
  function rolleLeiste() { document.documentElement.classList.toggle('gerollt', (window.scrollY || document.body.scrollTop) > 12); }
  addEventListener('scroll', () => requestAnimationFrame(rolleLeiste), { passive: true });
  app.addEventListener('click', e => { const k = e.target.closest('.kopf, .kopf-klein'); if (k && !e.target.closest('button, input, a')) scrollTo({ top: 0, behavior: bewegung() ? 'smooth' : 'auto' }); });

  // PDF-Erstellung: ein Blatt kommt aus dem Drucker
  function drucke() {
    const alt = $('#drucker'); if (alt) alt.remove(); if (!bewegung()) return () => { };
    const d = document.createElement('div'), ab = Date.now(); d.id = 'drucker'; d.setAttribute('aria-hidden', 'true');
    d.innerHTML = '<div><svg width="120" height="110" viewBox="0 0 120 110"><defs><clipPath id="druckraus"><rect x="0" y="62" width="120" height="48"/></clipPath></defs><rect x="30" y="8" width="60" height="30" rx="6" fill="var(--platte)" stroke="var(--leise)" stroke-width="3"/><rect x="12" y="30" width="96" height="40" rx="14" fill="var(--haupt)"/><rect x="26" y="58" width="68" height="6" rx="3" fill="var(--tinte)" opacity=".5"/><circle cx="94" cy="44" r="4" fill="var(--mint)"/><g clip-path="url(#druckraus)"><g class="raus"><rect x="32" y="22" width="56" height="44" rx="4" fill="var(--platte)" stroke="var(--leise)" stroke-width="2"/><path d="M40 32h26M40 40h40M40 48h40" stroke="var(--mulde)" stroke-width="3" stroke-linecap="round"/><path d="M58 57h22" stroke="var(--mint)" stroke-width="6" stroke-linecap="round"/></g></g></svg><span>PDF wird erstellt …</span></div>';
    document.body.append(d);
    return () => setTimeout(() => { d.classList.add('weg'); setTimeout(() => d.remove(), 260); }, Math.max(0, 1150 - (Date.now() - ab)));
  }

  // Farbe der App
  const FARBWAHL = [['blau', 'Blau', '#3036E8', '#ABB4FF'], ['gruen', 'Grün', '#007A4D', '#7FE0B0'], ['lila', 'Lila', '#7A2BD6', '#D3B2FF'], ['koralle', 'Koralle', '#C73420', '#FFB3A3']]; // Schlüssel, Name, Hauptfarbe hell und dunkel
  const FARBGRUND = { '': ['#E1E7F9', '#090A12'], gruen: ['#DDEFE7', '#080D0B'], lila: ['#ECE4FA', '#0C0912'], koralle: ['#FBE6E0', '#110A09'] }; // Farbe hinter der Uhr oben, gleich wie --feld
  // Hell oder dunkel: folgt dem iPhone oder steht fest. Dafür gelten die Regeln für „dunkel“ in stil.css immer oder nie
  const HELLWAHL = [['', 'Wie iPhone'], ['hell', 'Hell'], ['dunkel', 'Dunkel']];
  function setzeHell() {
    const an = daten.hell === 'dunkel' ? 'all' : daten.hell === 'hell' ? 'not all' : '(prefers-color-scheme: dark)';
    const los = l => { for (const r of l) { if (r.media && (r.dunkel || /prefers-color-scheme: ?dark/.test(r.media.mediaText))) { r.dunkel = true; if (r.media.mediaText !== an) r.media.mediaText = an; } else if (r.cssRules && r.cssRules.length) los(r.cssRules); } };
    for (const b of document.styleSheets) try { los(b.cssRules); } catch (e) { }
    if (daten.hell) document.documentElement.dataset.hell = daten.hell; else delete document.documentElement.dataset.hell;
  }
  function setzeFarbe() {
    const f = FARBGRUND[daten.farbe] ? daten.farbe : ''; if (f) document.documentElement.dataset.farbe = f; else delete document.documentElement.dataset.farbe;
    document.querySelectorAll('meta[name=theme-color]').forEach(m => { m.content = FARBGRUND[f][daten.hell === 'dunkel' ? 1 : daten.hell === 'hell' ? 0 : /dark/.test(m.dataset.m = m.dataset.m || m.media) ? 1 : 0]; });
    setzeHell();
  }
  // Vier Farben zur Auswahl, jede zeigt sich hell oder dunkel so wie später die App
  const farbkarte = () => { const jetzt = daten.farbe && FARBGRUND[daten.farbe] ? daten.farbe : 'blau'; return `<div class="M-rahmen"><div class="M-farben" role="group" aria-label="Farbe wählen">${FARBWAHL.map(([k, n, h, d]) => { const [gh, gd] = FARBGRUND[k === 'blau' ? '' : k]; return `<button type="button" class="M-farbe" data-akt="farbe" data-f="${k}" aria-pressed="${k === jetzt}" style="--fh:${h};--fd:${d};--gh:${gh};--gd:${gd}"><span class="einr-probe" aria-hidden="true"><i>${k === jetzt ? sym('Erledigt') : ''}</i></span>${n}</button>`; }).join('')}</div></div>`; };
  setzeFarbe(); try { localStorage.removeItem('sz.himmel'); } catch (e) { }
  app.addEventListener('toggle', e => { auf[e.target.dataset.auf] = e.target.open; }, true);
  app.addEventListener('click', e => {
    const s = e.target.closest('summary'); if (s && e.target.closest('button')) { e.preventDefault(); return; } if (!s || !bewegung()) return; // Knopf in der Überschrift („i“) klappt nicht auf und zu
    requestAnimationFrame(() => { if (s.parentElement.open) [...s.parentElement.children].filter(c => c !== s).forEach(c => c.animate([{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.3,1)' })); });
  });
  app.addEventListener('change', e => {
    if (e.target.dataset.sprung) { // Tipp auf „KW …“ oder den Monat: Kalender, dann dorthin springen
      const t = Date.parse(e.target.value + 'T00:00:00Z'); if (!Number.isFinite(t)) return;
      if (e.target.dataset.sprung === 'woche') woche = montag(t); else { const d = new Date(t); ansicht = { art: ansicht.art === 'lohnseite' ? 'lohnseite' : 'monat', jahr: d.getUTCFullYear(), monat: d.getUTCMonth() }; }
      zeige(); return;
    }
    if (e.target.dataset.plan === 'kunde') { zeige(false); return; }
    if (e.target.dataset.info === 'adresse' || e.target.dataset.heim) { autoStrecken(); zeigeFirmenkm(); return; }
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
    if (t && !h) { melde('Bitte nur Zahlen eintragen, zum Beispiel 20 oder 7,5.'); const f = $('#ausgezahltfehler'); if (f) f.innerHTML = sym('Dringend', 18) + 'Bitte nur Stunden eintragen, zum Beispiel 20 oder 7,5.'; e.target.classList.add('falsch'); return; }
    if (h) daten.ausgezahlt[k] = h; else delete daten.ausgezahlt[k];
    speichern(); zeige(false); melde(h ? `${std(h * 60)} Std. vom Stundenkonto abgezogen.` : 'Keine ausgezahlten Stunden.');
  });
  app.addEventListener('input', e => {
    const f = e.target, d = f.dataset;
    if (d.lohn) { daten.lohn[d.lohn] = f.value; speichern(); lohnLive(); return; }
    if (d.plan) {
      const a = ansicht; if (d.plan === 'tag') { const v = Date.parse(f.value); if (Number.isFinite(v)) a.tag = v; } else if (d.plan === 'p0' || d.plan === 'p1') a.p[0][+d.plan[1]] = f.value; else a[d.plan] = f.value;
      if (d.plan === 'tag') plantagNeu(); $('#planinfo').innerHTML = planinfo(); $('#planfehler').textContent = ''; return;
    }
    if (f.id === 'dptext') { ansicht.text = f.value; $('#dpfehler').textContent = ''; return; }
    if (d.dp) {
      const e = ansicht.l[d.i]; if (d.dp === 't') { const v = Date.parse(f.value); if (Number.isFinite(v)) e.t = v; } else if (d.dp[0] === 'p') { if (!e.p.length) e.p = [['', '']]; e.p[0][+d.dp[1]] = f.value; if (!e.p[0][0] && !e.p[0][1]) e.p.shift(); } else { if (ansicht.plan && d.dp === 'firma') { const alt = e.firma; for (const x of ansicht.l) if (x !== e && x.firma === alt) { x.firma = f.value; x.neu = x.unsicher = false; } } e[d.dp] = f.value; }
      if (d.dp === 'firma') e.neu = e.unsicher = false; if (d.dp === 'von' || d.dp === 'bis') e.geraten = false; if (d.dp === 't') e.hinweise = []; return;
    }
    if (d.zr) { ansicht[d.zr] = f.value; if (d.zr === 'von' && ansicht.bis < f.value) { ansicht.bis = f.value; $('[data-zr=bis]').value = f.value; } $('#zrinfo').innerHTML = zeitraumInfo(); return; }
    if (d.tacho) { if (d.tacho === 't') { const v = Date.parse(f.value); if (Number.isFinite(v)) ansicht.tt = v; } else ansicht.tk = f.value; $('#tachofehler').textContent = ''; return; }
    if (d.strecke) { ansicht[d.strecke] = f.value; if (d.strecke === 'adr') $('#streckewaze').innerHTML = streckenwaze(ansicht); $('#streckefehler').textContent = ''; return; }
    if (d.heim) { daten.km.heim = f.value; speichern(); const e = $('#streckefehler'); if (e) e.textContent = ''; return; }
    if (f.id === 'suche') { suche = f.value; $('#firmenliste').innerHTML = firmenliste(); return; }
    if (d.info) {
      let k = infoZu(ansicht.name); if (!k) daten.infos.push(k = { name: ansicht.name, person: '', tel: '', adresse: '', treff: '' });
      k[d.info] = f.value; if (!k.person && !k.tel && !k.adresse && !k.treff) daten.infos = daten.infos.filter(x => x !== k);
      speichern(); $('#firmenknoepfe').innerHTML = firmenknoepfe(firma()); $('#firmenroute').innerHTML = firmenroute(firma()); if (d.info === 'adresse') zeigeFirmenkm(); return;
    }
    if (d.feld === 'name') { if (/\n/.test(f.value)) f.value = f.value.replace(/\s*\n\s*/g, ' '); daten.name = f.value; speichern(); nameHoehe(); return; }
    const z = ['zettel', 'woche'].includes(ansicht.art) && zettel(); if (!z || z.sigK) return;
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

  // Foto vom Monatsplan: lesen und zum Prüfen zeigen. Das Bild wird nicht gespeichert
  $('#planbild').addEventListener('change', async e => {
    const f = e.target.files[0], a = ansicht; e.target.value = ''; if (!f || a.art !== 'dienstplan') return;
    warten('Plan wird gelesen<br><span class="klein leise">Beim ersten Mal dauert es etwas länger.</span>'); let g = null, fehler = '';
    try { await new Promise(r => setTimeout(r, 60)); g = await Planfoto.lies(f); } catch (x) { fehler = !navigator.onLine ? 'Beim ersten Foto braucht die App einmal Internet.' : 'Das Foto ließ sich nicht lesen. Versuch es bitte noch einmal.'; }
    warten(''); if (ansicht !== a) return; if (!g) { melde(fehler); return; }
    a.l = null; a.plan = a.nichts = false; a.foto = true; const r = dpLesen(g.text, g.unsicher, true);
    if (!r.l.length && !r.plan) a.nichts = true; else Object.assign(a, r); zeige();
  });
  $('#abrechnung').addEventListener('change', async e => { const d = e.target.files[0]; e.target.value = ''; if (d) pruefeAbrechnung(new Uint8Array(await d.arrayBuffer()), '', d.name); });
  app.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return; if (e.target.id === 'suche') { e.target.blur(); return; } if (['pw', 'pw2'].includes(e.target.id)) { const b = $('#app :is([data-akt=sichernmit], [data-akt=entsperre], [data-akt=pwoeffnen])'); if (b) b.click(); return; }
    if (e.target.dataset.feld === 'name') { e.preventDefault(); e.target.blur(); return; }
    if (e.target.tagName === 'INPUT' && e.target.enterKeyHint) { e.preventDefault(); const l = tippfelder(), n = l[l.indexOf(e.target) + 1]; if (e.target.enterKeyHint === 'next' && n) n.focus(); else e.target.blur(); }
  });
  // Tastatur: „Weiter“ springt ins nächste Feld derselben Karte, beim letzten schließt „Fertig“ die Tastatur
  function tippfelder() { return [...app.querySelectorAll('input:not([type]), input[type=text], input[type=number], input[type=email], input[type=tel], input[type=url]')].filter(x => !x.disabled && !x.readOnly && x.id !== 'suche' && x.id !== 'zsuche' && x.id !== 'pw' && x.id !== 'pw2'); }
  const feldgruppe = x => x.closest('.feldgruppe, section, form, dialog') || app;
  function tastatur() { const l = tippfelder(); l.forEach((x, i) => { const n = l[i + 1]; x.enterKeyHint = n && feldgruppe(n) === feldgruppe(x) ? 'next' : 'done'; }); }
  $('#sicherung').addEventListener('change', e => { const d = e.target.files[0]; e.target.value = ''; if (d) einlesen(d); });

  if (!daten.begruesst && !daten.name && !daten.zettel.length && !localStorage.getItem('sz.vorlage')) ansicht = { art: 'anleitung' }; // erster Start
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  // feste Größe: kein Zoomen mit zwei Fingern (Safari hält sich nicht immer an den viewport-Eintrag)
  for (const g of ['gesturestart', 'gesturechange']) document.addEventListener(g, e => e.preventDefault());
  document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  history.scrollRestoration = 'manual'; zeige(); try { offenMerken(); } catch (e) {}
  setTimeout(autoStrecken, 3000); addEventListener('online', () => autoStrecken());
  if (document.documentElement.classList.contains('start')) setTimeout(() => { $('#start').classList.add('da'); document.documentElement.classList.remove('start'); setTimeout(() => $('#start').remove(), 500); }, 620); // Startbild ausblenden, dabei baut sich die Seite auf
  if ('serviceWorker' in navigator) {
    const sw = navigator.serviceWorker; let erstinstallation = !sw.controller;
    sw.register('sw.js', { updateViaCache: 'none' }).then(r => { anmeldung = r; }).catch(() => {});
    sw.addEventListener('controllerchange', () => { if (erstinstallation) { erstinstallation = false; return; } updateDa = true; neuLaden(); });
    // Das iPhone holt die App oft nur aus dem Hintergrund zurück, ohne sie neu zu laden: dann selbst nachsehen
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (anmeldung) anmeldung.update().catch(() => {}); try { offenMerken(); } catch (e) {} autoStrecken(); neuLaden(); } });
  }
})();
