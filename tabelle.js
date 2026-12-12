/* Schreibt eine einfache Excel-Datei (.xlsx) ohne fremde Bibliotheken.
   Zellen: Text, Zahl (2 Nachkommastellen) oder { kopf }, { tag: ms }, { uhr: Minuten }, { ganz: Zahl }, { fett: Text }, { summe: 'SUM(H2:H9)', wert }. */
(function (ziel) {
  'use strict';
  const utf8 = t => new TextEncoder().encode(t);
  const esc = t => String(t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '').replace(/[&<>"]/g, z => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[z]));
  const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = b => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  // ZIP ohne Komprimierung
  function zip(dateien) {
    const teile = [], verzeichnis = []; let ort = 0;
    for (const [name, inhalt] of dateien) {
      const n = utf8(name), b = utf8(inhalt), g = new DataView(new ArrayBuffer(26)), ende = new DataView(new ArrayBuffer(14));
      g.setUint16(0, 20, true); g.setUint16(8, 0x5a21, true); // Datum immer 01.01.2025
      g.setUint32(10, crc(b), true); g.setUint32(14, b.length, true); g.setUint32(18, b.length, true); g.setUint16(22, n.length, true);
      ende.setUint32(10, ort, true);
      teile.push(new Uint8Array([80, 75, 3, 4]), new Uint8Array(g.buffer), n, b);
      verzeichnis.push(new Uint8Array([80, 75, 1, 2, 20, 0]), new Uint8Array(g.buffer), new Uint8Array(ende.buffer), n);
      ort += 30 + n.length + b.length;
    }
    const groesse = verzeichnis.reduce((s, x) => s + x.length, 0), schluss = new DataView(new ArrayBuffer(22));
    schluss.setUint32(0, 0x06054b50, true); schluss.setUint16(8, dateien.length, true); schluss.setUint16(10, dateien.length, true);
    schluss.setUint32(12, groesse, true); schluss.setUint32(16, ort, true);
    const raus = new Uint8Array(ort + groesse + 22);
    let p = 0; for (const x of [...teile, ...verzeichnis, new Uint8Array(schluss.buffer)]) { raus.set(x, p); p += x.length; }
    return raus;
  }
  // blaetter: [{ name, breiten: [Zeichen je Spalte], zeilen: [[Zelle, …]] }]; die erste Zeile bleibt beim Scrollen stehen
  function erzeuge(blaetter) {
    const texte = new Map(), KOPF = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org/', HAUPT = `xmlns="${NS}spreadsheetml/2006/main"`;
    let anzahl = 0;
    const text = (ref, t, stil) => { anzahl++; if (!texte.has(t)) texte.set(t, texte.size); return `<c r="${ref}" s="${stil}" t="s"><v>${texte.get(t)}</v></c>`; };
    const wert = (ref, w, stil, formel = '') => `<c r="${ref}" s="${stil}">${formel}<v>${w}</v></c>`;
    function zelle(z, ref) {
      if (z === '' || z === null || z === undefined) return '';
      if (typeof z === 'string') return text(ref, z, 0);
      if (typeof z === 'number') return wert(ref, z, 4);
      if (z.kopf !== undefined) return text(ref, z.kopf, 1);
      if (z.fett !== undefined) return text(ref, z.fett, 6);
      if (z.tag !== undefined) return wert(ref, z.tag / 864e5 + 25569, 2);
      if (z.uhr !== undefined) return wert(ref, (z.uhr % 1440) / 1440, 3);
      if (z.ganz !== undefined) return wert(ref, z.ganz, 0);
      return wert(ref, z.wert, 5, `<f>${esc(z.summe)}</f>`);
    }
    const seiten = blaetter.map(b => `${KOPF}<worksheet ${HAUPT}><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
      + `<cols>${b.breiten.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
      + `<sheetData>${b.zeilen.map((z, r) => `<row r="${r + 1}">${z.map((c, i) => zelle(c, String.fromCharCode(65 + i) + (r + 1))).join('')}</row>`).join('')}</sheetData>`
      + '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>');
    const TYP = 'application/vnd.openxmlformats-officedocument.spreadsheetml.', REL = NS + 'officeDocument/2006/relationships';
    const stile = [[0, 0, 0], [0, 1, 2], [164, 0, 0], [165, 0, 0], [2, 0, 0], [2, 1, 0], [0, 1, 0]]; // Zahlenformat, Schrift, Füllung
    return zip([
      ['[Content_Types].xml', `${KOPF}<Types xmlns="${NS}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYP}sheet.main+xml"/>${seiten.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${TYP}worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="${TYP}styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="${TYP}sharedStrings+xml"/></Types>`],
      ['_rels/.rels', `${KOPF}<Relationships xmlns="${NS}package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `${KOPF}<workbook ${HAUPT} xmlns:r="${REL}"><sheets>${blaetter.map((b, i) => `<sheet name="${esc(b.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `${KOPF}<Relationships xmlns="${NS}package/2006/relationships">${seiten.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${seiten.length + 1}" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId${seiten.length + 2}" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`],
      ...seiten.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, s]),
      ['xl/styles.xml', `${KOPF}<styleSheet ${HAUPT}><numFmts count="2"><numFmt numFmtId="164" formatCode="dd\\.mm\\.yyyy"/><numFmt numFmtId="165" formatCode="hh:mm"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE0F0F6"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${stile.length}">${stile.map(([n, f, g]) => `<xf numFmtId="${n}" fontId="${f}" fillId="${g}" borderId="0" xfId="0"${n ? ' applyNumberFormat="1"' : ''}${f ? ' applyFont="1"' : ''}${g ? ' applyFill="1"' : ''}/>`).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Standard" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
      ['xl/sharedStrings.xml', `${KOPF}<sst ${HAUPT} count="${anzahl}" uniqueCount="${texte.size}">${[...texte.keys()].map(t => `<si><t xml:space="preserve">${esc(t)}</t></si>`).join('')}</sst>`]
    ]);
  }
  ziel.Tabelle = { erzeuge };
})(typeof window === 'undefined' ? globalThis : window);
