// Himmel nach Uhrzeit: mischt die Farben oben in der App langsam, nach Sonnenauf- und -untergang der Jahreszeit.
// Lädt vor der Seite, damit schon das Startbild stimmt. Kein Standort, kein Internet: gerechnet wird fest für die Mitte von NRW.
const Himmel = (() => {
  'use strict';
  const W = document.documentElement, BREIT = 51.4, LANG = 7.3;
  //            Kopf       Mitte      unten      Kacheln      Spuren: früh, Tag, Abend, Nacht, heute                                       Sonne und Schein                Licht von oben rechts
  const NAMEN = ['--feld', '--h-mitte', '--h-unten', '--glas', '--frueh', '--tag', '--abend', '--nacht', '--tag-heute', '--h-ball', '--h-schein', '--h-l1', '--h-l2'];
  const w = a => [255, 255, 255, a], f = (s, a = 1) => [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16), a];
  const FARBEN = [{
    morgen: [f('FFD6CF'), f('FFE0C4'), f('FFF0C9'), w(.62), w(.5), w(.74), [150, 120, 190, .26], [110, 95, 170, .4], w(1), [255, 196, 92, .95], [255, 214, 130, .6], [255, 252, 240, 0], [255, 250, 235, 0]],
    tag: [f('AFCBF8'), f('C6DBFD'), f('E6EFFF'), w(.56), w(.48), w(.72), [95, 130, 200, .3], [75, 105, 180, .42], w(1), [255, 226, 150, 0], [255, 240, 200, 0], [255, 252, 240, .95], [255, 250, 235, .45]],
    abend: [f('CFC0F8'), f('F6C3DA'), f('FFD2A6'), w(.52), w(.46), w(.7), [130, 85, 180, .28], [95, 65, 160, .42], w(1), [255, 140, 96, .95], [255, 178, 130, .6], [255, 252, 240, 0], [255, 250, 235, 0]],
    nacht: [f('111C48'), f('1E2A63'), f('3A3478'), [150, 170, 255, .2], [160, 180, 255, .2], [170, 190, 255, .28], [5, 10, 40, .34], [5, 10, 40, .58], [200, 212, 255, .42], [255, 140, 96, 0], [255, 178, 130, 0], [255, 252, 240, 0], [255, 250, 235, 0]]
  }, {
    morgen: [f('3B2445'), f('5A3148'), f('74473F'), [190, 205, 255, .17], [190, 205, 255, .16], [190, 205, 255, .24], [5, 10, 35, .3], [5, 10, 35, .5], [200, 212, 255, .36], [255, 190, 110, .75], [255, 170, 100, .28], [150, 195, 255, 0], [150, 195, 255, 0]],
    tag: [f('14305F'), f('1C4079'), f('2C5690'), [190, 205, 255, .17], [190, 205, 255, .16], [190, 205, 255, .24], [5, 10, 35, .3], [5, 10, 35, .5], [200, 212, 255, .36], [255, 200, 130, 0], [255, 190, 120, 0], [150, 195, 255, .42], [150, 195, 255, .16]],
    abend: [f('2A1F5C'), f('562A62'), f('7C3F4E'), [190, 205, 255, .17], [190, 205, 255, .16], [190, 205, 255, .24], [5, 10, 35, .3], [5, 10, 35, .5], [200, 212, 255, .36], [255, 150, 100, .8], [255, 140, 100, .28], [150, 195, 255, 0], [150, 195, 255, 0]],
    nacht: [f('080E26'), f('10183F'), f('231F52'), [150, 170, 255, .2], [160, 180, 255, .2], [170, 190, 255, .28], [5, 10, 40, .34], [5, 10, 40, .58], [200, 212, 255, .42], [255, 150, 100, 0], [255, 140, 100, 0], [150, 195, 255, 0], [150, 195, 255, 0]]
  }];
  // Nachts im hellen Modus: Seite etwas dunkler, Karten bleiben hell. Zahl: Anteil Dunkelblau, negativ: Anteil Weiß
  const RUHE = { '--blatt': .11, '--weich': -.3, '--mulde': .05, '--leiste': .025, '--bogen': .08, '--bogen-weich': -.3, '--bogen-mulde': .05, '--platte': .05 };
  const misch = (a, b, t) => { const al = a[3] + (b[3] - a[3]) * t; return al ? [0, 1, 2].map(i => (a[i] * a[3] * (1 - t) + b[i] * b[3] * t) / al).concat(al) : [...b.slice(0, 3), 0]; };
  const text = c => `rgba(${c.slice(0, 3).map(Math.round).join(',')},${+c[3].toFixed(3)})`, hex = c => '#' + c.slice(0, 3).map(x => Math.round(x).toString(16).padStart(2, '0')).join('').toUpperCase();
  // Sonnenauf- und -untergang in Minuten seit Mitternacht (Ortszeit), auf wenige Minuten genau
  function sonne(d) {
    const r = Math.PI / 180, n = Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 864e5), b = 2 * Math.PI * (n - 81) / 364;
    const dek = -23.44 * r * Math.cos(2 * Math.PI * (n + 10) / 365), zeit = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
    const h = Math.acos((Math.sin(-.833 * r) - Math.sin(BREIT * r) * Math.sin(dek)) / (Math.cos(BREIT * r) * Math.cos(dek))) / r * 4, mittag = 720 - 4 * LANG - zeit - d.getTimezoneOffset();
    return [mittag - h, mittag + h];
  }
  // Welche zwei Himmel gerade gemischt werden und wie weit: [von, nach, 0 bis 1]
  function stand(d) {
    const [auf, unter] = sonne(d), m = d.getHours() * 60 + d.getMinutes(), s = [[auf - 65, 'nacht'], [auf - 5, 'morgen'], [auf + 45, 'morgen'], [auf + 110, 'tag'], [unter - 110, 'tag'], [unter - 40, 'abend'], [unter + 10, 'abend'], [unter + 70, 'nacht']];
    if (m <= s[0][0] || m >= s[7][0]) return ['nacht', 'nacht', 0];
    const i = s.findIndex(x => x[0] > m); return [s[i - 1][1], s[i][1], (m - s[i - 1][0]) / (s[i][0] - s[i - 1][0])];
  }
  const dunkel = matchMedia('(prefers-color-scheme: dark)'), an = () => { try { return localStorage.getItem('sz.himmel') !== 'aus'; } catch (e) { return true; } };
  function setze() {
    for (const n of [...NAMEN, ...Object.keys(RUHE), '--h-n', '--h-y']) W.style.removeProperty(n);
    if (!an()) { delete W.dataset.himmel; return; }
    const [a, b, t] = stand(new Date()), F = FARBEN[+dunkel.matches], n = (a === 'nacht' ? 1 - t : 0) + (b === 'nacht' ? t : 0);
    // Helle Schrift braucht dunklen Grund und umgekehrt. Dazwischen wäre sie schlecht lesbar, deshalb geht es dort einen Schritt schneller
    let k = t; if (a !== b && n > 0 && n < 1 && !dunkel.matches) { const x = n < .5 ? n * .2 : 1 - (1 - n) * .2; k = b === 'nacht' ? x : 1 - x; }
    const c = NAMEN.map((_, i) => misch(F[a][i], F[b][i], k)); for (const i of [9, 10]) if (n) c[i][3] = F[a === 'nacht' ? b : a][i][3] * Math.max(0, 1 - 2 * n);
    W.dataset.himmel = n >= .5 ? 'nacht' : t < .5 ? a : b;
    if (!dunkel.matches && n > 0) { const st = getComputedStyle(W), l = Object.entries(RUHE).map(([p, q]) => { const v = st.getPropertyValue(p).trim(); return /^#[0-9a-f]{6}$/i.test(v) ? [p, text(misch(f(v.slice(1)), q < 0 ? w(1) : [34, 60, 130, 1], Math.abs(q) * n))] : null; }); for (const x of l) if (x) W.style.setProperty(...x); }
    NAMEN.forEach((p, i) => W.style.setProperty(p, i ? text(c[i]) : hex(c[i])));
    W.style.setProperty('--h-n', Math.max(0, n * 2 - 1).toFixed(3)); W.style.setProperty('--h-y', (a === 'morgen' && b === 'tag' ? 172 - 44 * t : a === 'tag' && b === 'abend' ? 128 + 44 * t : 172 + 40 * Math.min(.5, n)).toFixed(0) + 'px');
    document.querySelectorAll('meta[name=theme-color]').forEach(x => { x.content = hex(c[0]); });
  }
  setze();
  return { setze, an, stand, sonne };
})();
