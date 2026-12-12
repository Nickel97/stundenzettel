/* Liest eine Lohnabrechnung (PDF, auch mit Passwort: AES-256, R5/R6) nur auf dem Gerät.
   Nichts davon wird gespeichert oder verschickt. Läuft im Browser und zum Testen in Node. */
(function (ziel) {
  const L = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return s; };
  const B = s => Uint8Array.from(s, c => c.charCodeAt(0));
  const plus = (...t) => { const r = new Uint8Array(t.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of t) { r.set(x, o); o += x.length; } return r; };
  const C = () => crypto.subtle, leerIV = () => new Uint8Array(16);
  // Werte: Zahl, {n:'Name'}, {s:'Bytes'}, {r:Nummer}, Array, {d:{...}}, {op:'Tj'}
  function leser(s, p = 0) {
    const weiss = /[\0\t\n\f\r ]/, ende = /[\0\t\n\f\r ()<>[\]{}\/%]/;
    const skip = () => { for (;;) { while (p < s.length && weiss.test(s[p])) p++; if (s[p] !== '%') return; while (p < s.length && s[p] !== '\n' && s[p] !== '\r') p++; } };
    function wert() {
      skip(); if (p >= s.length) return undefined; const c = s[p];
      if (c === '/') { let e = p + 1; while (e < s.length && !ende.test(s[e])) e++; const n = s.slice(p + 1, e).replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))); p = e; return { n }; }
      if (c === '(') {
        let t = '', tiefe = 1; p++;
        for (; p < s.length; p++) {
          let z = s[p];
          if (z === '\\') { z = s[++p]; const o = /^[0-7]{1,3}/.exec(s.substr(p, 3)); if (o) { t += String.fromCharCode(parseInt(o[0], 8) & 255); p += o[0].length - 1; } else if (z === '\r') { if (s[p + 1] === '\n') p++; } else if (z !== '\n') t += { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }[z] || z; continue; }
          if (z === '(') tiefe++; else if (z === ')' && !--tiefe) { p++; break; }
          t += z;
        }
        return { s: t };
      }
      if (s.startsWith('<<', p)) { p += 2; const d = {}; for (;;) { skip(); if (s.startsWith('>>', p)) { p += 2; break; } const k = wert(); if (!k || k.n === undefined) break; d[k.n] = wert(); } return { d }; }
      if (c === '<') { const e = s.indexOf('>', p), h = s.slice(p + 1, e).replace(/\s/g, ''); p = e + 1; let t = ''; for (let i = 0; i < h.length; i += 2) t += String.fromCharCode(parseInt(h.substr(i, 2).padEnd(2, '0'), 16)); return { s: t }; }
      if (c === '[') { p++; const a = []; for (;;) { skip(); if (p >= s.length || s[p] === ']') { p++; break; } a.push(wert()); } return a; }
      if (c === ']' || c === '>' || c === ')' || c === '{' || c === '}') { p++; return { op: c }; }
      const ref = /^(\d+)[\0\t\n\f\r ]+(\d+)[\0\t\n\f\r ]+R(?![A-Za-z])/.exec(s.substr(p, 40)); if (ref) { p += ref[0].length; return { r: +ref[1] }; }
      let e = p; while (e < s.length && !ende.test(s[e])) e++; if (e === p) e++; const w = s.slice(p, e); p = e;
      return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(w) ? +w : { op: w };
    }
    return { wert, pos: () => p, setze: n => { p = n; } };
  }
  async function hash2B(pw, salz, u) {
    let k = new Uint8Array(await C().digest('SHA-256', plus(pw, salz, u))), e = new Uint8Array([0]);
    for (let i = 0; i < 64 || e[e.length - 1] > i - 32; i++) {
      const teil = plus(pw, k, u), k1 = new Uint8Array(teil.length * 64); for (let j = 0; j < 64; j++) k1.set(teil, j * teil.length);
      const key = await C().importKey('raw', k.slice(0, 16), 'AES-CBC', false, ['encrypt']);
      e = new Uint8Array(await C().encrypt({ name: 'AES-CBC', iv: k.slice(16, 32) }, key, k1)).slice(0, k1.length); // ohne Füllblock
      k = new Uint8Array(await C().digest(['SHA-256', 'SHA-384', 'SHA-512'][e.slice(0, 16).reduce((x, y) => x + y, 0) % 3], e));
    }
    return k.slice(0, 32);
  }
  async function ohneFuellung(schluessel, daten) { // AES-256-CBC ohne Füllung, IV 0: passenden Füllblock anhängen
    const key = await C().importKey('raw', schluessel, 'AES-CBC', false, ['encrypt', 'decrypt']);
    const f = new Uint8Array(await C().encrypt({ name: 'AES-CBC', iv: daten.slice(-16) }, key, new Uint8Array(0)));
    return new Uint8Array(await C().decrypt({ name: 'AES-CBC', iv: leerIV() }, key, plus(daten, f)));
  }
  async function dateischluessel(d, passwort) {
    const b = k => B(d[k].s), gleich = (x, y) => x.every((v, i) => v === y[i]), pw = new TextEncoder().encode(passwort.normalize('NFKC')).slice(0, 127);
    if (d.V !== 5 || ![5, 6].includes(d.R)) throw new Error('verschluesselung');
    const h = async (salz, u) => d.R === 6 ? hash2B(pw, salz, u) : new Uint8Array(await C().digest('SHA-256', plus(pw, salz, u)));
    const U = b('U').slice(0, 48), O = b('O').slice(0, 48), nix = new Uint8Array(0);
    if (gleich(await h(U.slice(32, 40), nix), U)) return ohneFuellung(await h(U.slice(40, 48), nix), b('UE').slice(0, 32));
    if (gleich(await h(O.slice(32, 40), U), O)) return ohneFuellung(await h(O.slice(40, 48), U), b('OE').slice(0, 32));
    throw new Error('passwort');
  }
  async function entpacke(b) {
    const r = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate')).getReader(), teile = [];
    try { for (;;) { const { done, value } = await r.read(); if (done) break; teile.push(value); } } catch (e) { if (!teile.length) throw e; } // angehängte Bytes stören nicht
    return plus(...teile);
  }
  async function lesen(bytes, passwort = '') {
    const s = L(bytes), obj = new Map(); let enc = null, wurzel = null;
    for (const m of s.matchAll(/(?:^|[\r\n ])(\d+)[ ]+(\d+)[ ]+obj\b/g)) {
      const l = leser(s, m.index + m[0].length), v = l.wert(); let von = -1;
      const r = /^\s*stream(\r\n|\n|\r)/.exec(s.substr(l.pos(), 40)); if (r && v && v.d) von = l.pos() + r[0].length;
      obj.set(+m[1], { v, von });
    }
    const auf = v => v && v.r !== undefined ? (obj.get(v.r) || {}).v : v;
    for (const m of s.matchAll(/trailer/g)) { const t = leser(s, m.index + 7).wert(); if (t && t.d) { enc = t.d.Encrypt || enc; wurzel = t.d.Root || wurzel; } }
    for (const { v } of obj.values()) if (v && v.d && v.d.Type && v.d.Type.n === 'XRef') { enc = v.d.Encrypt || enc; wurzel = v.d.Root || wurzel; }
    const key = enc ? await C().importKey('raw', await dateischluessel(auf(enc).d, passwort), 'AES-CBC', false, ['decrypt']) : null;
    async function strom(v) {
      const o = v.r !== undefined ? obj.get(v.r) : null; if (!o || o.von < 0) return '';
      let n = auf(o.v.d.Length); if (typeof n !== 'number') n = s.indexOf('endstream', o.von) - o.von;
      let b = bytes.slice(o.von, o.von + n);
      if (key) b = new Uint8Array(await C().decrypt({ name: 'AES-CBC', iv: b.slice(0, 16) }, key, b.slice(16)));
      for (const f of [auf(o.v.d.Filter)].flat().filter(Boolean)) { if (f.n !== 'FlateDecode') return ''; b = await entpacke(b); }
      return L(b);
    }
    for (const [nr, o] of [...obj]) if (o.v && o.v.d && o.v.d.Type && o.v.d.Type.n === 'ObjStm') { // gepackte Objekte
      const t = await strom({ r: nr }), l = leser(t), n = auf(o.v.d.N), erst = auf(o.v.d.First), kopf = []; for (let i = 0; i < n; i++) kopf.push([l.wert(), l.wert()]);
      for (const [k, p] of kopf) if (!obj.has(k)) obj.set(k, { v: leser(t, erst + p).wert(), von: -1 });
    }
    const mal = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
    const u16 = t => { let r = ''; for (let i = 0; i + 1 < t.length; i += 2) r += String.fromCharCode(t.charCodeAt(i) * 256 + t.charCodeAt(i + 1)); return r; };
    const num = t => [...t].reduce((x, c) => x * 256 + c.charCodeAt(0), 0);
    async function schrift(ref) {
      const f = auf(ref).d, karte = new Map(), zwei = f.Subtype && f.Subtype.n === 'Type0';
      if (f.ToUnicode) {
        const l = leser(await strom(f.ToUnicode)); let st = [], v;
        while ((v = l.wert()) !== undefined) {
          if (v.op === undefined) { st.push(v); continue; }
          if (v.op === 'endbfchar') for (let i = 0; i + 1 < st.length; i += 2) karte.set(num(st[i].s), u16(st[i + 1].s));
          if (v.op === 'endbfrange') for (let i = 0; i + 2 < st.length; i += 3) { const a = num(st[i].s), b = num(st[i + 1].s), z = st[i + 2]; for (let c = a; c <= b && c - a < 65536; c++) karte.set(c, Array.isArray(z) ? u16(z[c - a].s) : (t => t.slice(0, -1) + String.fromCharCode(t.charCodeAt(t.length - 1) + c - a))(u16(z.s))); }
          st = [];
        }
      }
      const breite = new Map(); let dw = 0;
      if (zwei) {
        const k = auf(auf(f.DescendantFonts)[0]).d, w = auf(k.W) || []; dw = k.DW === undefined ? 1000 : auf(k.DW);
        for (let i = 0; i < w.length;) { if (Array.isArray(auf(w[i + 1]))) { auf(w[i + 1]).forEach((x, j) => breite.set(w[i] + j, x)); i += 2; } else { for (let c = w[i]; c <= w[i + 1]; c++) breite.set(c, w[i + 2]); i += 3; } }
      } else (auf(f.Widths) || []).forEach((x, i) => breite.set(auf(f.FirstChar) + i, x));
      return t => { let r = '', w = 0, n = 0; for (let i = 0; i < t.length; i += zwei ? 2 : 1) { const c = zwei ? t.charCodeAt(i) * 256 + t.charCodeAt(i + 1) : t.charCodeAt(i); r += karte.has(c) ? karte.get(c) : zwei ? '' : t[i]; w += breite.has(c) ? breite.get(c) : dw; n++; } return { r, w: w / 1000, n }; };
    }
    const seiten = [];
    (function baum(v) { const d = auf(v) && auf(v).d; if (!d) return; if (d.Kids) auf(d.Kids).forEach(baum); else seiten.push(d); })(auf(wurzel).d.Pages);
    const texte = [];
    async function lauf(inhalt, res, ctm, seite) {
      const l = leser(inhalt), R = auf(res) ? auf(res).d : {}, F = auf(R.Font) ? auf(R.Font).d : {}, X = auf(R.XObject) ? auf(R.XObject).d : {}, schriften = {};
      let st = [], v, stapel = [], tm = [1, 0, 0, 1, 0, 0], zm = tm, f = null, gr = 1, tc = 0, tw = 0, th = 1, tl = 0;
      const zeig = t => { if (!f) return; const x = f(t), m = mal(tm, ctm); if (x.r) texte.push({ seite, x: m[4], y: m[5], t: x.r, h: Math.abs(gr * m[3]) || Math.abs(gr * m[1]), b: (x.w * gr + x.n * tc) * th * Math.hypot(m[0], m[1]) }); tm = mal([1, 0, 0, 1, (x.w * gr + x.n * tc) * th, 0], tm); };
      const zeile = (x, y) => { zm = mal([1, 0, 0, 1, x, y], zm); tm = zm; };
      while ((v = l.wert()) !== undefined) {
        if (v.op === undefined) { st.push(v); continue; }
        const a = st; st = [];
        switch (v.op) {
          case 'q': stapel.push([ctm, f, gr, tc, tw, th, tl]); break;
          case 'Q': if (stapel.length) [ctm, f, gr, tc, tw, th, tl] = stapel.pop(); break;
          case 'cm': ctm = mal(a, ctm); break;
          case 'BT': tm = zm = [1, 0, 0, 1, 0, 0]; break;
          case 'Tf': { const k = a[0].n; if (!schriften[k] && F[k]) schriften[k] = await schrift(F[k]); f = schriften[k] || null; gr = a[1]; break; }
          case 'Tc': tc = a[0]; break; case 'Tw': tw = a[0]; break; case 'Tz': th = a[0] / 100; break; case 'TL': tl = a[0]; break;
          case 'Td': zeile(a[0], a[1]); break; case 'TD': tl = -a[1]; zeile(a[0], a[1]); break; case 'Tm': tm = zm = a; break; case 'T*': zeile(0, -tl); break;
          case 'Tj': zeig(a[0].s); break; case "'": zeile(0, -tl); zeig(a[0].s); break; case '"': zeile(0, -tl); zeig(a[2].s); break;
          case 'TJ': for (const t of a[0]) { if (typeof t === 'number') tm = mal([1, 0, 0, 1, -t / 1000 * gr * th, 0], tm); else if (t.s !== undefined) zeig(t.s); } break;
          case 'BI': { const e = inhalt.indexOf('EI', l.pos()); l.setze(e < 0 ? inhalt.length : e + 2); break; }
          case 'Do': { const x = X[a[0].n], d = auf(x) && auf(x).d; if (d && d.Subtype.n === 'Form') await lauf(await strom(x), d.Resources || res, mal(auf(d.Matrix) || [1, 0, 0, 1, 0, 0], ctm), seite); break; }
        }
      }
    }
    for (let i = 0; i < seiten.length; i++) { const d = seiten[i], c = auf(d.Contents); let t = ''; for (const x of Array.isArray(c) ? c : [d.Contents]) t += await strom(x) + '\n'; await lauf(t, d.Resources || (auf(d.Parent) && auf(d.Parent).d.Resources), [1, 0, 0, 1, 0, 0], i + 1); }
    // Stücke zu Zeilen und Feldern zusammenfassen
    texte.sort((a, b) => a.seite - b.seite || b.y - a.y || a.x - b.x);
    const zeilen = []; for (const t of texte) { const z = zeilen.find(z => z.seite === t.seite && Math.abs(z.y - t.y) < 2.5); if (z) z.s.push(t); else zeilen.push({ seite: t.seite, y: t.y, s: [t] }); }
    return zeilen.map(z => { z.s.sort((a, b) => a.x - b.x); const f = []; for (const t of z.s) { const l = f[f.length - 1], luft = l ? t.x - l.ende : 99; if (l && luft < t.h * .9) { l.t += (luft > t.h * .18 ? ' ' : '') + t.t; l.ende = t.x + t.b; } else f.push({ x: t.x, t: t.t, ende: t.x + t.b }); } return { seite: z.seite, y: z.y, f: f.map(x => ({ x: Math.round(x.x), t: x.t.trim() })).filter(x => x.t) }; }).filter(z => z.f.length);
  }
  /* ---------- Werte aus der Abrechnung (zvoove Payroll) ---------- */
  const geld = t => +t.replace(/\./g, '').replace(',', '.');
  function auswerten(zeilen) {
    const text = z => z.f.map(f => f.t).join(' ').replace(/\s+/g, ' ').trim(), alles = zeilen.map(text), seite = zeilen[0] ? zeilen[0].seite : 1;
    const zeit = alles.map(t => /(\d\d)\.(\d\d)\. ?- ?(\d\d)\.(\d\d)\.(\d{4})/.exec(t)).find(Boolean), kopf = alles.findIndex(t => /Lohnartbezeichnung/.test(t));
    if (!zeit || kopf < 0) throw new Error('unbekannt');
    const arten = [];
    for (const t of alles.slice(kopf + 1)) {
      if (/^ST\/SV|^Monatssummen/.test(t)) break;
      const m = /^(\d{2,4}) (.+?) ((?:-?[\d.]*\d,\d\d ){2,})((?:[A-Z] ){1,3})(.*)$/.exec(t + ' '); if (!m) continue;
      const z = m[3].trim().split(' ').map(geld), geldteil = (m[5].match(/-?[\d.]*\d,\d\d-?/g) || []).map(geld); if (!geldteil.length || z.length < 3) continue;
      const [stunden, satz, zu] = z.slice(-3), brutto = geldteil[geldteil.length - 1], preis = zu || satz;
      // Der gedruckte Satz ist gerundet, deshalb etwas Spielraum
      arten.push({ name: m[2].replace(/ \d+$/, ''), stunden, satz, preis, brutto, stimmt: !stunden || Math.abs(stunden * preis - brutto) <= Math.abs(stunden) * .005 + .011 });
    }
    const nr = zeilen.findIndex(z => z.f.length > 27 && z.f[0].t === '01' && z.f[1].t === '02'), tage = new Map();
    if (nr >= 0 && zeilen[nr + 1]) for (const w of zeilen[nr + 1].f) {
      const t = zeilen[nr].f.reduce((b, f) => Math.abs(f.x - w.x) < Math.abs(b.x - w.x) ? f : b); if (Math.abs(t.x - w.x) > 9) continue;
      tage.set(+t.t, /^[\d.]+(,\d+)?$/.test(w.t) ? geld(w.t) : w.t);
    }
    if (!tage.size) throw new Error('unbekannt');
    const summe = alles.findIndex(t => /^Ges\. Stunden Gleitzeit/.test(t)), s = summe < 0 ? [] : (alles[summe + 1].match(/-?[\d.]*\d,\d\d/g) || []).map(geld);
    const normal = arten.find(x => /normal|grundlohn/i.test(x.name)), zulage = normal ? arten.filter(x => x !== normal && /zulage/i.test(x.name) && x.stunden === normal.stunden) : [];
    const von = r => arten.find(x => r.test(x.name) && x.stunden), prozent = x => x && normal && normal.satz ? Math.round(x.brutto / (x.stunden * normal.satz) * 100) : null;
    const so = von(/sonntag/i), ft = von(/feiertag.*zuschl/i), na = von(/nacht/i);
    return { jahr: +zeit[5], monat: +zeit[4] - 1, arten, tage, stunden: s[0] !== undefined ? s[0] : normal ? normal.stunden : 0, konto: s[1],
      grundlohn: normal ? normal.satz : null, stundenlohn: normal ? Math.round((normal.satz + zulage.reduce((x, y) => x + y.preis, 0)) * 100) / 100 : null,
      // Kürzel wie „FE“ haben keine Stunden. Bezahlt sind solche Tage nur, wenn es dafür eine eigene Zeile gibt.
      freiBezahlt: arten.some(x => x.stunden && /urlaub|krank|fortz|feiertagslohn|ausfall|garantie/i.test(x.name)), so, ft, na, prozent: { so: prozent(so), ft: prozent(ft), na: prozent(na) } };
  }
  ziel.Abrechnung = { lesen: async (bytes, passwort) => auswerten(await lesen(bytes, passwort)) };
})(typeof window === 'undefined' ? globalThis : window);
