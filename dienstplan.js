/* Liest Dienste aus einer kopierten Nachricht (WhatsApp, SMS, E-Mail). Rechnet nur hier auf dem Gerät, schickt nichts weg.
   lies(text, { heute, firmen: [{ name, orte: [] }] }) -> { l: [{ t, von, bis, p, pause, firma, ort, neu, art, hinweise, roh }], rest: [Zeilen ohne Ergebnis] } */
const Dienstplan = (() => {
  const TAG = 864e5, MON = ['jan', 'feb', 'mär', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dez'], WTAG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
  const WD = '(?:Montags?|Dienstags?|Mittwochs?|Donnerstags?|Freitags?|Samstags?|Sonnabends?|Sonntags?|montags?|dienstags?|mittwochs?|donnerstags?|freitags?|samstags?|sonnabends?|sonntags?|M[oO]|D[iI]|M[iI]|D[oO]|F[rR]|S[aA]|S[oO])(?![A-Za-zÄÖÜäöüß])';
  const wt = s => ['mo', 'di', 'mi', 'do', 'fr', 'sa', 'so'].indexOf((/^sonnabend/i.test(s) ? 'sa' : s.slice(0, 2)).toLowerCase());
  const montag = t => t - ((new Date(t).getUTCDay() + 6) % 7) * TAG, zwei = n => String(n).padStart(2, '0');
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, ' ').trim();
  const uhr = (h, m) => { h = +h; m = +(m || 0); return h > 24 || m > 59 || (h === 24 && m) ? null : zwei(h % 24) + ':' + zwei(m); };
  const ALLGEMEIN = /^(haus|pflege|pflegeheim|klinik|klinikum|krankenhaus|zentrum|gmbh|altenheim|seniorenheim|seniorenzentrum|senioren|wohnheim|wohnen|stift|caritas|diakonie|sankt|awo|drk|station|dienst)$/;
  const GRUSS = /^(hallo|hi|hey|guten|moin|servus|liebe|lieber|sehr geehrte|danke|vielen dank|bitte|ok|okay|super|passt|alles klar|gern|frohe|schöne|schönen|anbei|hier)(?![a-zäöüß])/i;
  const ENDE = /^(viele|liebe|beste|freundliche|schöne|mit freundlichen|mit besten|herzliche)?\s*(grüße|gruß|grüßen|gruss|grüsse)(?![a-zäöüß])|^(lg|mfg|vg|bg)(?![a-zäöüß])/i;
  const WEG = /(^|[^A-Za-zÄÖÜäöüß])(am|den|der|die|das|dem|von|bis|uhr|um|ab|im|bei|beim|dienste?|dienstplan|einsatz|einsätze|schicht|schichten|jeweils|je|und|mit|ohne|pause|minuten|min|std|stunden|bitte|für|dich|du|hast|hier|neue|neuer|neuen|plan|ort|kunde|einrichtung|unternehmen|firma|wieder|dann|noch|auch|täglich|geplant|kw|woche|vom|zum|zur|h|datum|tag|zeit|zeiten|uhrzeit|arbeitszeit|beginn|ende)(?![A-Za-zÄÖÜäöüß])/gi;
  const ABSAGE = /fällt aus|fallen aus|faellt aus|entfällt|entfallen|storniert|abgesagt|gestrichen|kein dienst|keinen dienst|nicht mehr|statt/i;
  const SCHICHT = [['frueh', /(^|[^A-Za-zÄÖÜäöüß])(früh(?:dienste?|schicht)?|frueh(?:dienst|schicht)?|FD)(?![A-Za-zÄÖÜäöüß])/i], ['spaet', /(^|[^A-Za-zÄÖÜäöüß])(spät(?:dienste?|schicht)?|spaet(?:dienst|schicht)?|SD)(?![A-Za-zÄÖÜäöüß])/i], ['nacht', /(^|[^A-Za-zÄÖÜäöüß])(nacht(?:dienste?|schicht)?|ND)(?![A-Za-zÄÖÜäöüß])/i]];

  function firmenfinder(firmen) {
    const alle = firmen.map(f => ({ f, n: norm(f.name), w: norm(f.name).split(' ').filter(x => x.length > 3 && !ALLGEMEIN.test(x)) })).filter(x => x.n), zahl = new Map();
    for (const x of alle) for (const w of new Set(x.w)) zahl.set(w, (zahl.get(w) || 0) + 1);
    const orte = new Set(firmen.flatMap(f => f.orte || []).map(norm).flatMap(o => o.split(' ')));
    return text => {
      const n = ' ' + norm(text) + ' ';
      const ganz = alle.filter(x => n.includes(' ' + x.n + ' ')).sort((a, b) => b.n.length - a.n.length)[0]; if (ganz) return { f: ganz.f, ganz: true };
      const teil = alle.filter(x => x.w.some(w => zahl.get(w) === 1 && !orte.has(w) && n.includes(' ' + w + ' '))); return teil.length === 1 ? { f: teil[0].f, ganz: false } : null;
    };
  }

  function lies(text, { heute, firmen = [] }) {
    const finde = firmenfinder(firmen), l = [], rest = [], jetzt = new Date(heute);
    const tagAus = (d, m, j) => {
      d = +d; m = +m; if (m < 1 || m > 12 || d < 1 || d > 31) return null;
      const bau = y => { const t = Date.UTC(y, m - 1, d), x = new Date(t); return x.getUTCDate() === d && x.getUTCMonth() === m - 1 ? t : null; };
      if (j) return bau(+j < 100 ? 2000 + +j : +j);
      const y = jetzt.getUTCFullYear(), t = bau(y); if (t !== null && t < heute - 60 * TAG) return bau(y + 1); if (t !== null && t > heute + 300 * TAG) return bau(y - 1); return t;
    };
    let basis = null; // Montag der genannten Kalenderwoche
    const naechster = w => basis !== null ? basis + w * TAG : heute + ((w - (new Date(heute).getUTCDay() + 6) % 7 + 7) % 7) * TAG;
    let tage = [], firma = null, danach = false, offen = [], halt = false, alsort = null, wartet = '';
    const flush = () => { if (wartet) rest.push(wartet); wartet = ''; }; // Zeile mit Datum, zu der nie eine Uhrzeit kam
    text = String(text || '').slice(0, 20000).replace(/\r\n?/g, '\n').replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').replace(/[\u00a0\u202f]/g, ' ').replace(/[\ue000-\uf8ff*_~]/g, ' ').replace(/[‐‑‒–—−]/g, '-').normalize('NFC')
      .replace(/beginn:?\s*(\d{1,2}(?:[:.]\d{2})?)\s*(?:uhr)?[\s,;|/]*(?:dienst)?ende:?\s*(\d{1,2}(?:[:.]\d{2})?)\s*(?:uhr)?/gi, '$1-$2 Uhr ');

    for (const original of text.split(/\n|;/)) {
      let s = original.replace(/^\s*\[\d{1,2}\.\d{1,2}\.\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?\]\s*[^:]{1,60}:\s*/, '').replace(/^\s*\d{1,2}\.\d{1,2}\.\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?\s*-\s*[^\d\s:][^:]{0,60}:\s*/, '');
      if (s !== original) { flush(); halt = false; tage = []; firma = null; offen = []; danach = false; alsort = null; } s = s.trim(); if (!s || halt) continue;
      if (ENDE.test(s)) { halt = true; continue; }
      const teile = [], setze = x => { teile.push(x); return String.fromCharCode(0xe000 + teile.length - 1); }, da = () => [...s].filter(c => c >= '\ue000' && c <= '\uf8ff').map(c => teile[c.charCodeAt(0) - 0xe000]);
      let pausen = [], pause = 0;
      // Pausen zuerst, damit sie nicht als Dienst gelten
      const Z = '(\\d{1,2})(?:[:.](\\d{2}))?\\s*(?:uhr)?\\s*(?:-|bis)\\s*(\\d{1,2})(?:[:.](\\d{2}))?\\s*(?:uhr)?', nimmPause = (g, a, b, c, d) => { const v = uhr(a, b), e = uhr(c, d); if (!v || !e) return g; pausen.push([v, e]); return ' '; };
      s = s.replace(new RegExp('\\(?\\s*pausen?:?\\s*(?:von)?\\s*' + Z + '(?![\\d.:]|\\s*min)\\s*\\)?', 'gi'), nimmPause);
      s = s.replace(/(\d{1,3})\s*(?:min(?:uten|\.)?|')\s*(?:pause)|pause:?\s*(?:von)?\s*(\d{1,3})\s*(?:min(?:uten|\.)?|')/gi, (g, a, b) => { pause = +(a || b); return ' '; });
      s = s.replace(/(^|[^A-Za-z])KW\s*(\d{1,2})(?!\d)/gi, (g, v, n) => { const j = new Date(heute).getUTCFullYear(), m = y => montag(Date.UTC(y, 0, 4)) + (n - 1) * 7 * TAG; if (+n < 1 || +n > 53) return g; basis = m(j) < heute - 60 * TAG ? m(j + 1) : m(j); return v + ' '; });
      // Uhrzeiten, die sicher welche sind (Doppelpunkt oder „Uhr“)
      const zeiten = sicher => { s = s.replace(/(^|[^\d.:])(\d{1,2})(?:([:.])(\d{2}))?(\s*uhr)?\s*(?:-|bis)\s*(?:um\s*)?(\d{1,2})(?:([:.])(\d{2}))?(\s*(?:uhr|h)(?![a-zäöü]))?(?![\d:]|\.\d|\.\s*-)/gi, (g, v, a, p1, b, u1, c, p2, d, u2) => {
        if (sicher && p1 !== ':' && p2 !== ':' && !u1 && !u2) return g; const x = uhr(a, b), y = uhr(c, d); return x && y && x !== y ? v + setze({ zeit: [x, y] }) : g; }); };
      zeiten(true);
      s = s.replace(/(^|[^\d.:])([01]\d|2[0-4])(00|15|30|45)\s*-\s*([01]\d|2[0-4])(00|15|30|45)(?!\d)/g, (g, v, a, b, c, d) => v + setze({ zeit: [uhr(a, b), uhr(c, d)] }));
      s = s.replace(/(^|[^A-Za-zÄÖÜäöüß])(?:ab|um|beginn:?)\s*(\d{1,2})(?:([:.])(\d{2}))?(\s*uhr)?(?![\d.])/gi, (g, v, a, p, b, u) => { const x = uhr(a, b); return x && (u || p === ':') ? v + setze({ zeit: [x, ''] }) : g; });
      // Tage: von-bis, Aufzählung, einzeln, Monatsname, Wochentag
      const VOR = `(?:(${WD})[.,:]?\\s*(?:de[nrm]\\s*)?)?`, reihe = (a, b) => { const r = []; if (a !== null && b !== null && b >= a && b - a <= 31 * TAG) for (let t = a; t <= b; t += TAG) r.push(t); return r; };
      s = s.replace(/(^|\D)(20\d{2})-(\d{2})-(\d{2})(?!\d)/g, (g, v, j, m, d) => { const t = tagAus(d, m, j); return t === null ? g : v + setze({ tage: [t] }); });
      s = s.replace(new RegExp(`(^|[^\\d.A-Za-z])(?:${WD}[.,]?\\s*)?(\\d{1,2})\\.(?:(\\d{1,2})\\.?(\\d{4}|\\d{2})?)?\\s*(?:-|bis)\\s*(?:zum\\s*)?(?:${WD}[.,]?\\s*(?:den\\s*)?)?(\\d{1,2})\\.(\\d{1,2})(?:\\.(\\d{4}|\\d{2})?)?(?!\\d)`, 'g'), (g, v, d1, m1, j1, d2, m2, j2) => { const b = tagAus(d2, m2, j2), a = tagAus(d1, m1 || m2, j1 || (b !== null && !m1 ? new Date(b).getUTCFullYear() : '')), r = reihe(a, b); return r.length ? v + setze({ tage: r }) : g; });
      s = s.replace(/(^|[^\d.])((?:\d{1,2}\.\s*(?:,|und|&|\/|\+)\s*)+)(\d{1,2})\.(\d{1,2})(?:\.(\d{4}|\d{2})?)?(?!\d)/g, (g, v, vorn, d, m, j) => { const r = [...vorn.match(/\d{1,2}/g), d].map(x => tagAus(x, m, j)); return r.includes(null) ? g : v + setze({ tage: r }); });
      const einzel = (g, v, w, t, w2) => t === null ? g : v + setze({ tage: [t], soll: w || w2 ? wt(w || w2) : null });
      s = s.replace(new RegExp(`(^|[^\\d.A-Za-zÄÖÜäöüß])${VOR}(\\d{1,2})\\.(\\d{1,2})(?:\\.(\\d{4}|\\d{2})?)?(?!\\d)(?:\\s*\\((${WD})\\.?\\))?`, 'g'), (g, v, w, d, m, j, w2) => einzel(g, v, w, tagAus(d, m, j), w2));
      s = s.replace(new RegExp(`(^|[^\\d.A-Za-zÄÖÜäöüß])${VOR}(\\d{1,2})\\.?\\s*(jan|feb|mär|maer|apr|mai|jun|jul|aug|sep|okt|nov|dez)[a-zäöü]*\\.?(?:\\s*(20\\d{2}))?`, 'gi'), (g, v, w, d, m, j) => einzel(g, v, w && new RegExp('^' + WD).test(w) ? w : '', tagAus(d, MON.indexOf(m.toLowerCase().replace('ae', 'ä')) + 1, j)));
      s = s.replace(new RegExp(`(^|[^A-Za-zÄÖÜäöüß])(${WD})\\.?\\s*(?:-|bis)\\s*(${WD})\\.?`, 'g'), (g, v, a, b) => { const x = naechster(wt(a)), y = x + ((wt(b) - wt(a) + 7) % 7) * TAG; return v + setze({ tage: reihe(x, y) }); });
      s = s.replace(new RegExp(`(^|[^A-Za-zÄÖÜäöüß])(${WD})\\.?`, 'g'), (g, v, a) => v + setze({ tage: [naechster(wt(a))], ohneDatum: true }));
      s = s.replace(/(^|[^A-Za-zÄÖÜäöüß])(heute|morgen|übermorgen)(?![A-Za-zÄÖÜäöüß])/g, (g, v, w) => v + setze({ tage: [heute + ['heute', 'morgen', 'übermorgen'].indexOf(w) * TAG], ohneDatum: true, rel: true }));
      zeiten(false);
      if (!da().some(x => x.zeit)) s = s.replace(/(^|[^\d.:])(\d{1,2})(?:(:)(\d{2})(?:\s*uhr)?|(?:\.(\d{2}))?\s*uhr)(?![\d.:a-zäöü])/i, (g, v, a, p, b, c) => { const x = uhr(a, b || c); return x ? v + setze({ zeit: [x, ''] }) : g; }); // nur eine Uhrzeit: gilt als Beginn
      let art = ''; for (const [k, r] of SCHICHT) if (r.test(s)) { art = art || k; s = s.replace(r, '$1 '); }
      let folge = da(); const hatZeit = folge.some(x => x.zeit), hatTag = folge.some(x => x.tage);
      const kahl = s.replace(/[\ue000-\uf8ff]/g, ' ').trim();
      if (ABSAGE.test(kahl)) { rest.push(original.trim()); if (hatTag) { flush(); tage = []; } continue; }

      // Unternehmen und Ort
      let f = null; const plz = /(?:^|\D)\d{5}\s+([A-ZÄÖÜ][A-Za-zÄÖÜäöüß-]+(?:[ -][A-ZÄÖÜ][A-Za-zÄÖÜäöüß-]+)?)/.exec(kahl), label = /^(?:einsatzort|ort|adresse|anschrift)\s*:?\s+(.+)$/i.exec(kahl), k = finde(kahl);
      if (k) f = { firma: k.f.name, ort: (k.f.orte || [])[0] || '', neu: false, unsicher: !k.ganz };
      else if (plz || label) alsort = plz ? plz[1] : label[1].split(',')[0].trim();
      else if (!GRUSS.test(kahl) && !/[?!]/.test(kahl)) {
        const roh = kahl.replace(/\([^)]*\)/g, ' ').replace(/[:|]/g, ' , ').replace(/(^|\s)(?:straße|str\.)\s*\d+/gi, ' '), inOrt = /^(.*\S)\s+in\s+([A-ZÄÖÜ][^,]*)$/.exec(roh.trim());
        const st = (inOrt ? inOrt[1] + ',' + inOrt[2] : roh).split(/,|\s[-/]\s/).map(x => { let y = x, z; do { z = y; y = y.replace(WEG, '$1 '); } while (y !== z); return y.replace(/^[\s.\-/+&]+|[\s.\-/+&]+$/g, '').replace(/\s+/g, ' '); }).filter(x => (x.match(/[A-Za-zÄÖÜäöüß]/g) || []).length > 2);
        const worte = st.length ? st[0].split(' ').length : 0;
        if (st.length && worte <= (folge.length || art ? 6 : 4) && /^[A-ZÄÖÜ0-9]/.test(st[0]) && kahl.split(/\s+/).length <= 14) f = { firma: st[0].slice(0, 80), ort: (st[1] || '').slice(0, 60), neu: true, unsicher: false };
      }
      if (f) {
        const leer = offen.filter(e => !e.firma);
        if (!folge.some(x => x.zeit) && !art && leer.length) { danach = true; for (const e of leer) Object.assign(e, f); offen = []; firma = null; }
        else if (!danach) firma = f;
      } else if (alsort !== null) { const z = l.filter(e => e.neu && !e.ort); if (z.length) { z[z.length - 1].ort = alsort; } else if (firma && firma.neu && !firma.ort) firma.ort = alsort; alsort = null; }

      // Tage und Zeiten der Reihe nach verbinden; steht die Zeit vor dem Tag, wird umgedreht
      if (hatZeit && hatTag && folge[0].zeit) folge = [...folge.filter(x => x.tage), ...folge.filter(x => x.zeit)];
      const neu = [], lege = (z, tl) => { for (const x of tl) { const e = { t: x.t, von: z[0], bis: z[1], p: pausen.map(p => [...p]), pause, art, firma: '', ort: '', neu: false, unsicher: false, hinweise: [], roh: original.trim() }; if (x.soll !== null && x.soll !== undefined && x.soll !== (new Date(x.t).getUTCDay() + 6) % 7) e.hinweise.push(`In der Nachricht steht ${WTAG[x.soll]}, der ${zwei(new Date(x.t).getUTCDate())}.${zwei(new Date(x.t).getUTCMonth() + 1)}. ist aber ein ${WTAG[(new Date(x.t).getUTCDay() + 6) % 7]}.`); if (x.ohneDatum) e.hinweise.push('In der Nachricht steht kein Datum. Stimmt der Tag?'); const w = f || firma; if (w) Object.assign(e, w); neu.push(e); } };
      let vorher = '';
      if (hatTag) { flush(); if (folge.some(x => x.tage && !x.rel)) wartet = original.trim(); }
      for (const x of folge) {
        if (x.tage) { const g = x.tage.map(t => ({ t, soll: x.soll, ohneDatum: x.ohneDatum })); tage = vorher === 'tag' ? [...tage, ...g] : g; vorher = 'tag'; }
        else { lege(x.zeit, tage); if (tage.length) wartet = ''; vorher = 'zeit'; }
      }
      if (!hatZeit && art && tage.length) { lege(['', ''], tage); wartet = ''; }
      if (neu.length) { l.push(...neu); offen.push(...neu.filter(e => !e.firma)); }
      else if (hatZeit) rest.push(original.trim());
      else if ((pausen.length || pause) && l.length) { const letzte = l[l.length - 1]; for (const e of l) if (e.roh === letzte.roh && !e.p.length && !e.pause) { e.p = pausen.map(p => [...p]); e.pause = pause; } }
    }
    flush();
    const schon = new Set(), einmal = l.filter(e => { const k = [e.t, e.von, e.bis, norm(e.firma)].join('|'); return schon.has(k) ? false : schon.add(k); });
    return { l: einmal.sort((a, b) => a.t - b.t || a.von.localeCompare(b.von)).slice(0, 60), rest: [...new Set(rest)].slice(0, 20) };
  }
  return { lies };
})();
if (typeof module !== 'undefined') module.exports = Dienstplan;
