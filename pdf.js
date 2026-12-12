/* Füllt die LeViva-Vorlage aus, ohne sie zu verändern:
   Die Original-Bytes bleiben unangetastet, alles Neue wird hinten angehängt
   (in PDF heißt das „inkrementelle Aktualisierung“). */
(function (wurzel) {
  'use strict';

  // Positionen in der Vorlage, gemessen in deren eigenem Raster (816 × 1056, Ursprung oben links).
  const FELD = {
    mitarbeiter: { x: 125, y: 188, b: 208 },
    kunde: { x: 391, y: 188, b: 208 },
    spalten: [[224, 322], [324, 422], [424, 521], [523.5, 621], [623.5, 721]],
    zeilen: [282.3, 303.2, 325.5, 347.4, 369.3, 390.4, 412.4, 433.4],
    sigMitarbeiter: { x: 123.4, y: 476, b: 178 },
    sigKunde: { x: 433.9, y: 476, b: 178 }
  };

  // Zeichen, die in der PDF-Standardschrift nicht an ihrer Unicode-Stelle liegen
  const WIN = { '€': 128, '‚': 130, '„': 132, '…': 133, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, 'Š': 138, 'š': 154, 'Ž': 142, 'ž': 158, 'Œ': 140, 'œ': 156, 'Ÿ': 159 };

  function pdfText(t) {
    let aus = '';
    for (const z of String(t).normalize('NFC')) {
      let c = WIN[z] || z.codePointAt(0);
      if (!WIN[z] && (c > 255 || (c > 126 && c < 160))) {
        // z. B. „ł“ oder „ğ“: ohne Häkchen schreiben, sonst Fragezeichen
        const ohne = z.normalize('NFD').charCodeAt(0);
        c = { 'ł': 108, 'Ł': 76, 'ı': 105, 'đ': 100, 'Đ': 68 }[z] || (ohne < 127 ? ohne : 63);
      }
      if (c < 32) c = 32;
      aus += (c > 126 || c === 40 || c === 41 || c === 92)
        ? '\\' + c.toString(8).padStart(3, '0') : String.fromCharCode(c);
    }
    return '(' + aus + ')';
  }

  const n = v => (Math.round(v * 100) / 100).toString();

  let stift;
  function breite(text, groesse) {
    if (typeof document === 'undefined') return String(text).length * groesse * 0.56;
    stift = stift || document.createElement('canvas').getContext('2d');
    stift.font = '100px Helvetica, Arial, sans-serif';
    return stift.measureText(String(text)).width * groesse / 100;
  }

  function passend(text, max, gross, klein) {
    let g = gross;
    while (g > klein && breite(text, g) > max) g -= 0.25;
    while (breite(text, g) > max && text.length > 1) text = text.replace(/…$/, '').slice(0, -1) + '…';
    return { text, g };
  }

  function schreibe(text, x, y, max, gross, klein, mitte) {
    text = String(text || '').trim();
    if (!text) return '';
    const p = passend(text, max, gross, klein);
    if (mitte) x += (max - breite(p.text, p.g)) / 2;
    return `BT /SzF ${n(p.g)} Tf 1 0 0 -1 ${n(x)} ${n(y)} Tm ${pdfText(p.text)} Tj ET\n`;
  }

  // Ein oder zwei Zeilen, mittig in einer Tabellenzelle
  function zelle(zeilen, spalte, reihe) {
    zeilen = zeilen.filter(Boolean);
    if (!zeilen.length) return '';
    const [x0, x1] = FELD.spalten[spalte];
    const y0 = FELD.zeilen[reihe], h = FELD.zeilen[reihe + 1] - y0;
    if (zeilen.length === 1) return schreibe(zeilen[0], x0 + 3, y0 + h / 2 + 4, x1 - x0 - 6, 11.5, 6, true);
    return schreibe(zeilen[0], x0 + 3, y0 + h / 2 - 1.2, x1 - x0 - 6, 9, 6, true)
      + schreibe(zeilen[1], x0 + 3, y0 + h / 2 + 8, x1 - x0 - 6, 9, 6, true);
  }

  function unterschrift(sig, feld) {
    if (!sig || !sig.s || !sig.s.length) return '';
    let aus = '0 0 0 rg\n' + schreibe(sig.datum, feld.x + 1, feld.y - 2, 56, 10.5, 8);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const strich of sig.s) for (const [x, y] of strich) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const platzB = feld.b - 62, platzH = 38;
    const f = Math.min(platzB / Math.max(x1 - x0, 1), platzH / Math.max(y1 - y0, 1), 0.6);
    const ax = feld.x + 60 + (platzB - (x1 - x0) * f) / 2, ay = feld.y + 1 - (y1 - y0) * f;
    aus += '0.05 0.13 0.42 RG 1.3 w 1 J 1 j\n';
    for (const strich of sig.s) {
      const p = strich.map(([x, y]) => [ax + (x - x0) * f, ay + (y - y0) * f]);
      if (p.length === 1) p.push([p[0][0] + 0.1, p[0][1]]);
      aus += `${n(p[0][0])} ${n(p[0][1])} m\n`;
      for (let i = 1; i < p.length; i++) aus += `${n(p[i][0])} ${n(p[i][1])} l\n`;
      aus += 'S\n';
    }
    return aus;
  }

  /* z = { mitarbeiter, kunde, ort, tage:[7 × null | {datum, zeit, pausen:[], sonst, stunden}],
           sigMitarbeiter, sigKunde }  – Unterschrift: { datum, s:[[[x,y],…],…] } */
  function inhalt(z) {
    let c = '0 0 0 rg\n';
    c += schreibe(z.mitarbeiter, FELD.mitarbeiter.x, FELD.mitarbeiter.y, FELD.mitarbeiter.b, 13, 8);
    const eine = [z.kunde, z.ort].filter(Boolean).join(', ');
    const k = FELD.kunde;
    if (!z.ort || breite(eine, 10.5) <= k.b) c += schreibe(eine, k.x, k.y, k.b, 13, 8);
    else c += schreibe(z.kunde, k.x, k.y - 11, k.b, 10.5, 7) + schreibe(z.ort, k.x, k.y, k.b, 10.5, 7);
    z.tage.forEach((t, i) => {
      if (!t) return;
      c += zelle([t.datum], 0, i) + zelle([t.zeit], 1, i) + zelle(t.pausen || [], 2, i);
      let s = String(t.sonst || '').trim();
      let teile = [s];
      if (breite(s, 8) > 91 && s.includes(' ')) {
        // lange Bemerkung möglichst gleichmäßig auf zwei Zeilen verteilen
        const w = s.split(/\s+/); let best = 1, diff = Infinity;
        for (let j = 1; j < w.length; j++) {
          const d = Math.abs(breite(w.slice(0, j).join(' '), 8) - breite(w.slice(j).join(' '), 8));
          if (d < diff) { diff = d; best = j; }
        }
        teile = [w.slice(0, best).join(' '), w.slice(best).join(' ')];
      }
      c += zelle(teile, 3, i) + zelle([t.stunden], 4, i);
    });
    c += unterschrift(z.sigMitarbeiter, FELD.sigMitarbeiter);
    c += unterschrift(z.sigKunde, FELD.sigKunde);
    return c;
  }

  const alsText = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return s; };
  const alsBytes = s => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; };

  // Zuschnitt: oberer Zettel bis OBEN, Bestätigungstext von/bis/um wie viel nach oben, neue Seitenhöhe (wie A5 quer)
  const OBEN = 508, TEXT = [918, 962, 406], HOEHE = 577;

  const SEITE = '/Contents [ 22 0 R ]', SCHRIFT = '/F1 11 0 R';

  // Passt die Datei zu den oben ausgemessenen Feldern?
  function vorlagePasst(bytes) {
    const s = alsText(bytes);
    return s.startsWith('%PDF-') && s.includes(SEITE) && s.includes(SCHRIFT)
      && s.includes('/Title (Microsoft Word - Zeitnachweise)') && /startxref\s+156390\s+%%EOF\s*$/.test(s);
  }

  function erzeuge(vorlage, zettel) {
    if (!vorlagePasst(vorlage)) throw new Error('Die Vorlage passt nicht zu dieser App.');
    // Nur die obere Hälfte zeigen: Die Vorlage wird zweimal durch ein „Fenster“ gezeichnet,
    // einmal der obere Zettel und einmal der Bestätigungstext vom Seitenende, nach oben gerückt.
    const oben = `q\n0 ${n(792 - OBEN * 0.75)} 612 ${n(OBEN * 0.75)} re W n\n`;
    const [t0, t1, hoch] = TEXT;
    const unten = `Q\nq\n1 0 0 1 0 ${n(hoch * 0.75)} cm\n0 ${n(792 - t1 * 0.75)} 612 ${n((t1 - t0) * 0.75)} re W n\n`;
    const seite = `[0 ${n(792 - HOEHE * 0.75)} 612 792]`;
    const strom = 'Q\nq\n0.75 0 0 -0.75 0 792 cm\n' + inhalt(zettel) + 'Q\n';
    const objekte = [
      [3, '<< /Type /Page /Parent 2 0 R /MediaBox ' + seite + ' /CropBox ' + seite + ' /Rotate 0 /Resources 23 0 R /Contents [25 0 R 22 0 R 28 0 R 22 0 R 26 0 R] >>'],
      [23, '<< /Font << /F1 11 0 R /F2 19 0 R /SzF 27 0 R >> /XObject << /Image1 20 0 R /Image2 21 0 R >> >>'],
      [25, `<< /Length ${oben.length} >>\nstream\n${oben}\nendstream`],
      [26, `<< /Length ${strom.length} >>\nstream\n${strom}\nendstream`],
      [27, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'],
      [28, `<< /Length ${unten.length} >>\nstream\n${unten}\nendstream`]
    ];
    let neu = '\n';
    const ort = {};
    for (const [nr, text] of objekte) {
      ort[nr] = vorlage.length + neu.length;
      neu += `${nr} 0 obj\n${text}\nendobj\n`;
    }
    const start = vorlage.length + neu.length;
    const eintrag = nr => String(ort[nr]).padStart(10, '0') + ' 00000 n\r\n';
    neu += 'xref\n3 1\n' + eintrag(3) + '23 1\n' + eintrag(23) + '25 4\n' + eintrag(25) + eintrag(26) + eintrag(27) + eintrag(28)
      + `trailer\n<< /Size 29 /Root 1 0 R /Prev 156390 >>\nstartxref\n${start}\n%%EOF\n`;
    const hinten = alsBytes(neu), fertig = new Uint8Array(vorlage.length + hinten.length);
    fertig.set(vorlage); fertig.set(hinten, vorlage.length);
    return fertig;
  }

  wurzel.StundenzettelPDF = { erzeuge, vorlagePasst };
  if (typeof module !== 'undefined') module.exports = wurzel.StundenzettelPDF;
})(typeof window !== 'undefined' ? window : globalThis);
