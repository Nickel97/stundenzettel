/* Liest den Text aus dem Foto eines Dienstplans. Alles läuft auf dem Gerät: Das Bild wird nicht verschickt und nicht gespeichert.
   Planfoto.lies(datei) -> { text, unsicher: [schlecht lesbare Zeilen] }
   Leseprogramm: Tesseract (leser-7*.js, deu.traineddata.gz, Lizenz in leser-Lizenz.txt), wird erst beim ersten Foto geladen. */
const Planfoto = (() => {
  const ort = () => new URL('./', location.href).href.replace(/\/$/, '');
  let werk = null;
  const hole = () => werk = werk || new Promise((gut, schlecht) => {
    const s = document.createElement('script'); s.src = 'leser-7.js'; s.onload = gut; s.onerror = () => { s.remove(); schlecht(new Error('Leseprogramm fehlt')); }; document.head.append(s);
  }).catch(e => { werk = null; throw e; });
  const leinwand = (b, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(b)); c.height = Math.max(1, Math.round(h)); return c; };

  async function lade(datei) {
    const url = URL.createObjectURL(datei);
    try { const i = new Image(); i.src = url; await i.decode(); return i; } finally { setTimeout(() => URL.revokeObjectURL(url), 0); }
  }
  // Grau, Licht ausgeglichen, rote Unterstreichungen und helle Farbflächen weg
  function grau(c) {
    const W = c.width, H = c.height, a = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data, g = new Uint8ClampedArray(W * H); let summe = 0;
    for (let k = 0, i = 0; k < g.length; k++, i += 4) { const r = a[i], n = a[i + 1], b = a[i + 2]; const rot = r - n > 25 && r > n * 1.35 && r > b * 1.35; g[k] = rot ? Math.min(255, r * 1.12) : r * .6 + n * .4; summe += rot ? r : g[k]; }
    if (summe / g.length < 105) for (let k = 0; k < g.length; k++) g[k] = 255 - g[k]; // heller Text auf Dunkel
    const F = Math.max(16, Math.round(W / 40)), nx = Math.ceil(W / F), ny = Math.ceil(H / F), papier = new Float32Array(nx * ny);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const h = new Uint32Array(256); let n = 0; for (let j = y * F; j < Math.min(H, (y + 1) * F); j += 2) for (let i = x * F; i < Math.min(W, (x + 1) * F); i += 2) { h[g[j * W + i]]++; n++; } let s = 0, v = 255; while (v > 0 && (s += h[v]) < n * .15) v--; papier[y * nx + x] = Math.max(40, v); }
    for (let y = 0; y < H; y++) { const fy = Math.min(ny - 1, Math.max(0, (y + .5) / F - .5)), y0 = fy | 0, y1 = Math.min(ny - 1, y0 + 1), dy = fy - y0;
      for (let x = 0; x < W; x++) { const fx = Math.min(nx - 1, Math.max(0, (x + .5) / F - .5)), x0 = fx | 0, x1 = Math.min(nx - 1, x0 + 1), dx = fx - x0, p = (papier[y0 * nx + x0] * (1 - dx) + papier[y0 * nx + x1] * dx) * (1 - dy) + (papier[y1 * nx + x0] * (1 - dx) + papier[y1 * nx + x1] * dx) * dy; g[y * W + x] = Math.min(255, g[y * W + x] / p * 262); } }
    return { g, W, H };
  }
  // Schräg fotografiert? Der Winkel, bei dem die Zeilen am deutlichsten getrennt sind
  function winkel({ g, W, H }) {
    const s = Math.max(1, Math.round(W / 700)), p = []; for (let y = 0; y < H; y += s) for (let x = 0; x < W; x += s) if (g[y * W + x] < 140) p.push(x / s, y / s);
    const h = Math.ceil(H / s), breit = Math.ceil(W / s), wert = grad => { const t = Math.tan(grad * Math.PI / 180), z = new Float32Array(h + breit); for (let i = 0; i < p.length; i += 2) z[Math.max(0, Math.round(p[i + 1] - p[i] * t + breit / 2))]++; let v = 0; for (let i = 1; i < z.length; i++) v += (z[i] - z[i - 1]) ** 2; return v; };
    let best = 0, w = wert(0) * 1.02; for (const schritt of [1, .2]) { const um = best; for (let k = schritt === 1 ? -8 : -5; k <= (schritt === 1 ? 8 : 5); k++) { const n = um + k * schritt, v = wert(n); if (v > w) { w = v; best = n; } } }
    return best;
  }
  // Tabellenlinien löschen, sonst hält das Leseprogramm sie für Buchstaben
  function ohneLinien({ g, W, H }) {
    const weg = new Uint8Array(W * H), dunkel = 170, wm = W * .045, hm = Math.max(H * .02, W * .03);
    for (let y = 0; y < H; y++) for (let x = 0, n = 0; x <= W; x++) if (x < W && g[y * W + x] < dunkel) n++; else { if (n > wm) weg.fill(1, y * W + x - n, y * W + x); n = 0; }
    for (let x = 0; x < W; x++) for (let y = 0, n = 0; y <= H; y++) if (y < H && g[y * W + x] < dunkel) n++; else { if (n > hm) for (let j = y - n; j < y; j++) weg[j * W + x] = 1; n = 0; }
    const c = leinwand(W, H), x2 = c.getContext('2d'), d = x2.createImageData(W, H), a = d.data;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = y * W + x; let w = 0; for (let j = Math.max(0, y - 2); j <= Math.min(H - 1, y + 2) && !w; j++) for (let i = Math.max(0, x - 2); i <= Math.min(W - 1, x + 2); i++) if (weg[j * W + i]) { w = 1; break; } a[k * 4] = a[k * 4 + 1] = a[k * 4 + 2] = w ? 255 : g[k]; a[k * 4 + 3] = 255; }
    x2.putImageData(d, 0, 0); return c;
  }
  function vorbereiten(bild) {
    const b = bild.naturalWidth || bild.width, h = bild.naturalHeight || bild.height, f = Math.min(4, Math.max(1600 / b, 1), Math.sqrt(6.5e6 / (b * h))) , c = leinwand(b * f, h * f), x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(bild, 0, 0, c.width, c.height);
    let g = grau(c); const w = winkel(g);
    if (Math.abs(w) > .15) { const d = leinwand(c.width, c.height), y = d.getContext('2d', { willReadFrequently: true }); y.fillStyle = '#fff'; y.fillRect(0, 0, d.width, d.height); y.translate(d.width / 2, d.height / 2); y.rotate(-w * Math.PI / 180); y.drawImage(c, -c.width / 2, -c.height / 2); g = grau(d); }
    return ohneLinien(g);
  }
  async function lies(datei) {
    const c = vorbereiten(await lade(datei)); await hole();
    const w = await Tesseract.createWorker('deu', 1, { workerPath: ort() + '/leser-7-worker.js', corePath: ort() + '/leser-7-kern.js', langPath: ort(), workerBlobURL: false, cacheMethod: 'none' });
    try {
      await w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
      const { data } = await w.recognize(c, {}, { text: true, blocks: true }), zeilen = (data.blocks || []).flatMap(b => b.paragraphs).flatMap(p => p.lines);
      // Krümel vom Rand und von Schatten weglassen
      const rein = z => { const w = z.words.filter(x => /[0-9A-Za-zÄÖÜäöüß]/.test(x.text) && !(x.confidence < 55 && x.text.replace(/[^0-9A-Za-zÄÖÜäöüß]/g, '').length < 3)); return w.map(x => x.text).join(' ').trim(); };
      // Unsicher: Datum oder Uhrzeit, bei denen das Leseprogramm selbst zweifelt
      return { text: zeilen.map(rein).filter(Boolean).join('\n'), unsicher: zeilen.filter(z => z.words.some(x => /\d/.test(x.text) && x.confidence < 60)).map(rein) };
    } finally { w.terminate(); c.width = c.height = 1; }
  }
  return { lies, vorbereiten };
})();
