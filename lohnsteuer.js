/* Lohnsteuer 2026: automatisch übersetzt aus dem amtlichen Programmablaufplan des Bundesfinanzministeriums (XML-Pseudocode, bmf-steuerrechner.de). Nicht von Hand ändern. */
(function (ziel) {
  'use strict';
  // Dezimalzahl wie Javas BigDecimal (u: ganze Zahl ohne Komma, s: Stellen nach dem Komma)
  const P = n => 10n ** BigInt(n);
  function teile(a, b, art) { // a / b als ganze Zahl, gerundet
    const q = a / b, r = a % b; if (r === 0n) return q;
    const neg = (a < 0n) !== (b < 0n);
    if (art === 'UP') return q + (neg ? -1n : 1n);
    if (art === 'HALF_UP') { const r2 = (r < 0n ? -r : r) * 2n, bb = b < 0n ? -b : b; return r2 >= bb ? q + (neg ? -1n : 1n) : q; }
    return q;
  }
  class D {
    constructor(u, s) { this.u = u; this.s = s; }
    static v(x) {
      if (x instanceof D) return x;
      let t = typeof x === 'number' ? (Number.isInteger(x) ? String(x) : x.toFixed(12).replace(/0+$/, '')) : String(x);
      const neg = t.startsWith('-'); if (neg) t = t.slice(1);
      const [g, k = ''] = t.split('.'); const u = BigInt(g + k || '0');
      return new D(neg ? -u : u, k.length);
    }
    auf(s) { return this.u * P(s - this.s); }
    add(o) { const s = Math.max(this.s, o.s); return new D(this.auf(s) + o.auf(s), s); }
    subtract(o) { const s = Math.max(this.s, o.s); return new D(this.auf(s) - o.auf(s), s); }
    multiply(o) { return new D(this.u * o.u, this.s + o.s); }
    divide(o, sc, art) {
      if (o.u === 0n) throw new Error('Division durch 0');
      if (sc === undefined) { // genau, wie Java: bevorzugt this.s - o.s Stellen, sonst so viele wie nötig
        for (let s = Math.max(0, this.s - o.s); s < this.s + 60; s++) { const z = this.u * P(s - this.s + o.s); if (z % o.u === 0n) return new D(z / o.u, s); }
        throw new Error('nicht abbrechende Division');
      }
      const e = sc - this.s + o.s;
      return new D(e >= 0 ? teile(this.u * P(e), o.u, art) : teile(this.u, o.u * P(-e), art), sc);
    }
    setScale(sc, art) { return sc >= this.s ? new D(this.auf(sc), sc) : new D(teile(this.u, P(this.s - sc), art), sc); }
    compareTo(o) { const s = Math.max(this.s, o.s), a = this.auf(s), b = o.auf(s); return a < b ? -1 : a > b ? 1 : 0; }
    longValue() { return Number(this.u / P(this.s)); }
    num() { return Number(this.u) / Number(P(this.s)); }
  }
  D.ZERO = new D(0n, 0); D.ONE = new D(1n, 0);
  const vars = [{"art":"INPUT","name":"af","typ":"int"},{"art":"INPUT","name":"AJAHR","typ":"int"},{"art":"INPUT","name":"ALTER1","typ":"int"},{"art":"INPUT","name":"ALV","typ":"int"},{"art":"INPUT","name":"f","typ":"double"},{"art":"INPUT","name":"JFREIB","typ":"BigDecimal"},{"art":"INPUT","name":"JHINZU","typ":"BigDecimal"},{"art":"INPUT","name":"JRE4","typ":"BigDecimal"},{"art":"INPUT","name":"JRE4ENT","typ":"BigDecimal"},{"art":"INPUT","name":"JVBEZ","typ":"BigDecimal"},{"art":"INPUT","name":"KRV","typ":"int"},{"art":"INPUT","name":"KVZ","typ":"BigDecimal"},{"art":"INPUT","name":"LZZ","typ":"int"},{"art":"INPUT","name":"LZZFREIB","typ":"BigDecimal"},{"art":"INPUT","name":"LZZHINZU","typ":"BigDecimal"},{"art":"INPUT","name":"MBV","typ":"BigDecimal"},{"art":"INPUT","name":"PKPV","typ":"BigDecimal"},{"art":"INPUT","name":"PKPVAGZ","typ":"BigDecimal"},{"art":"INPUT","name":"PKV","typ":"int"},{"art":"INPUT","name":"PVA","typ":"BigDecimal"},{"art":"INPUT","name":"PVS","typ":"int"},{"art":"INPUT","name":"PVZ","typ":"int"},{"art":"INPUT","name":"R","typ":"int"},{"art":"INPUT","name":"RE4","typ":"BigDecimal"},{"art":"INPUT","name":"SONSTB","typ":"BigDecimal"},{"art":"INPUT","name":"SONSTENT","typ":"BigDecimal"},{"art":"INPUT","name":"STERBE","typ":"BigDecimal"},{"art":"INPUT","name":"STKL","typ":"int"},{"art":"INPUT","name":"VBEZ","typ":"BigDecimal"},{"art":"INPUT","name":"VBEZM","typ":"BigDecimal"},{"art":"INPUT","name":"VBEZS","typ":"BigDecimal"},{"art":"INPUT","name":"VBS","typ":"BigDecimal"},{"art":"INPUT","name":"VJAHR","typ":"int"},{"art":"INPUT","name":"ZKF","typ":"BigDecimal"},{"art":"INPUT","name":"ZMVB","typ":"int"},{"art":"OUTPUT","name":"BK","typ":"BigDecimal"},{"art":"OUTPUT","name":"BKS","typ":"BigDecimal"},{"art":"OUTPUT","name":"LSTLZZ","typ":"BigDecimal"},{"art":"OUTPUT","name":"SOLZLZZ","typ":"BigDecimal"},{"art":"OUTPUT","name":"SOLZS","typ":"BigDecimal"},{"art":"OUTPUT","name":"STS","typ":"BigDecimal"},{"art":"OUTPUT","name":"VFRB","typ":"BigDecimal"},{"art":"OUTPUT","name":"VFRBS1","typ":"BigDecimal"},{"art":"OUTPUT","name":"VFRBS2","typ":"BigDecimal"},{"art":"OUTPUT","name":"WVFRB","typ":"BigDecimal"},{"art":"OUTPUT","name":"WVFRBO","typ":"BigDecimal"},{"art":"OUTPUT","name":"WVFRBM","typ":"BigDecimal"},{"art":"INTERNAL","name":"ALTE","typ":"BigDecimal"},{"art":"INTERNAL","name":"ANP","typ":"BigDecimal"},{"art":"INTERNAL","name":"ANTEIL1","typ":"BigDecimal"},{"art":"INTERNAL","name":"AVSATZAN","typ":"BigDecimal"},{"art":"INTERNAL","name":"BBGKVPV","typ":"BigDecimal"},{"art":"INTERNAL","name":"BBGRVALV","typ":"BigDecimal"},{"art":"INTERNAL","name":"BMG","typ":"BigDecimal"},{"art":"INTERNAL","name":"DIFF","typ":"BigDecimal"},{"art":"INTERNAL","name":"EFA","typ":"BigDecimal"},{"art":"INTERNAL","name":"FVB","typ":"BigDecimal"},{"art":"INTERNAL","name":"FVBSO","typ":"BigDecimal"},{"art":"INTERNAL","name":"FVBZ","typ":"BigDecimal"},{"art":"INTERNAL","name":"FVBZSO","typ":"BigDecimal"},{"art":"INTERNAL","name":"GFB","typ":"BigDecimal"},{"art":"INTERNAL","name":"HBALTE","typ":"BigDecimal"},{"art":"INTERNAL","name":"HFVB","typ":"BigDecimal"},{"art":"INTERNAL","name":"HFVBZ","typ":"BigDecimal"},{"art":"INTERNAL","name":"HFVBZSO","typ":"BigDecimal"},{"art":"INTERNAL","name":"HOCH","typ":"BigDecimal"},{"art":"INTERNAL","name":"J","typ":"int"},{"art":"INTERNAL","name":"JBMG","typ":"BigDecimal"},{"art":"INTERNAL","name":"JLFREIB","typ":"BigDecimal"},{"art":"INTERNAL","name":"JLHINZU","typ":"BigDecimal"},{"art":"INTERNAL","name":"JW","typ":"BigDecimal"},{"art":"INTERNAL","name":"K","typ":"int"},{"art":"INTERNAL","name":"KFB","typ":"BigDecimal"},{"art":"INTERNAL","name":"KVSATZAN","typ":"BigDecimal"},{"art":"INTERNAL","name":"KZTAB","typ":"int"},{"art":"INTERNAL","name":"LSTJAHR","typ":"BigDecimal"},{"art":"INTERNAL","name":"LSTOSO","typ":"BigDecimal"},{"art":"INTERNAL","name":"LSTSO","typ":"BigDecimal"},{"art":"INTERNAL","name":"MIST","typ":"BigDecimal"},{"art":"INTERNAL","name":"PKPVAGZJ","typ":"BigDecimal"},{"art":"INTERNAL","name":"PVSATZAN","typ":"BigDecimal"},{"art":"INTERNAL","name":"RVSATZAN","typ":"BigDecimal"},{"art":"INTERNAL","name":"RW","typ":"BigDecimal"},{"art":"INTERNAL","name":"SAP","typ":"BigDecimal"},{"art":"INTERNAL","name":"SOLZFREI","typ":"BigDecimal"},{"art":"INTERNAL","name":"SOLZJ","typ":"BigDecimal"},{"art":"INTERNAL","name":"SOLZMIN","typ":"BigDecimal"},{"art":"INTERNAL","name":"SOLZSBMG","typ":"BigDecimal"},{"art":"INTERNAL","name":"SOLZSZVE","typ":"BigDecimal"},{"art":"INTERNAL","name":"ST","typ":"BigDecimal"},{"art":"INTERNAL","name":"ST1","typ":"BigDecimal"},{"art":"INTERNAL","name":"ST2","typ":"BigDecimal"},{"art":"INTERNAL","name":"VBEZB","typ":"BigDecimal"},{"art":"INTERNAL","name":"VBEZBSO","typ":"BigDecimal"},{"art":"INTERNAL","name":"VERGL","typ":"BigDecimal"},{"art":"INTERNAL","name":"VSPHB","typ":"BigDecimal"},{"art":"INTERNAL","name":"VSP","typ":"BigDecimal"},{"art":"INTERNAL","name":"VSPN","typ":"BigDecimal"},{"art":"INTERNAL","name":"VSPALV","typ":"BigDecimal"},{"art":"INTERNAL","name":"VSPKVPV","typ":"BigDecimal"},{"art":"INTERNAL","name":"VSPR","typ":"BigDecimal"},{"art":"INTERNAL","name":"W1STKL5","typ":"BigDecimal"},{"art":"INTERNAL","name":"W2STKL5","typ":"BigDecimal"},{"art":"INTERNAL","name":"W3STKL5","typ":"BigDecimal"},{"art":"INTERNAL","name":"X","typ":"BigDecimal"},{"art":"INTERNAL","name":"Y","typ":"BigDecimal"},{"art":"INTERNAL","name":"ZRE4","typ":"BigDecimal"},{"art":"INTERNAL","name":"ZRE4J","typ":"BigDecimal"},{"art":"INTERNAL","name":"ZRE4VP","typ":"BigDecimal"},{"art":"INTERNAL","name":"ZRE4VPR","typ":"BigDecimal"},{"art":"INTERNAL","name":"ZTABFB","typ":"BigDecimal"},{"art":"INTERNAL","name":"ZVBEZ","typ":"BigDecimal"},{"art":"INTERNAL","name":"ZVBEZJ","typ":"BigDecimal"},{"art":"INTERNAL","name":"ZVE","typ":"BigDecimal"},{"art":"INTERNAL","name":"ZX","typ":"BigDecimal"},{"art":"INTERNAL","name":"ZZX","typ":"BigDecimal"}];
  const TAB1 = [D.ZERO, D.v( 0.4), D.v( 0.384), D.v( 0.368), D.v( 0.352), D.v( 0.336), D.v( 0.32), D.v( 0.304), D.v( 0.288), D.v( 0.272), D.v( 0.256), D.v( 0.24), D.v( 0.224), D.v( 0.208), D.v( 0.192), D.v( 0.176), D.v( 0.16), D.v( 0.152), D.v( 0.144), D.v( 0.14), D.v( 0.136), D.v( 0.132), D.v( 0.128), D.v( 0.124), D.v( 0.12), D.v( 0.116), D.v( 0.112), D.v( 0.108), D.v( 0.104), D.v( 0.1), D.v( 0.096), D.v( 0.092), D.v( 0.088), D.v( 0.084), D.v( 0.08), D.v( 0.076), D.v( 0.072), D.v( 0.068), D.v( 0.064), D.v( 0.06), D.v( 0.056), D.v( 0.052), D.v( 0.048), D.v( 0.044), D.v( 0.04), D.v( 0.036), D.v( 0.032), D.v( 0.028), D.v( 0.024), D.v( 0.02), D.v( 0.016), D.v( 0.012), D.v( 0.008), D.v( 0.004), D.v( 0)],
    TAB2 = [D.ZERO, D.v( 3000), D.v( 2880), D.v( 2760), D.v( 2640), D.v( 2520), D.v( 2400), D.v( 2280), D.v( 2160), D.v( 2040), D.v( 1920), D.v( 1800), D.v( 1680), D.v( 1560), D.v( 1440), D.v( 1320), D.v( 1200), D.v( 1140), D.v( 1080), D.v( 1050), D.v( 1020), D.v( 990), D.v( 960), D.v( 930), D.v( 900), D.v( 870), D.v( 840), D.v( 810), D.v( 780), D.v( 750), D.v( 720), D.v( 690), D.v( 660), D.v( 630), D.v( 600), D.v( 570), D.v( 540), D.v( 510), D.v( 480), D.v( 450), D.v( 420), D.v( 390), D.v( 360), D.v( 330), D.v( 300), D.v( 270), D.v( 240), D.v( 210), D.v( 180), D.v( 150), D.v( 120), D.v( 90), D.v( 60), D.v( 30), D.v( 0) ],
    TAB3 = [D.ZERO, D.v( 900), D.v( 864), D.v( 828), D.v( 792), D.v( 756), D.v( 720), D.v( 684), D.v( 648), D.v( 612), D.v( 576), D.v( 540), D.v( 504), D.v( 468), D.v( 432), D.v( 396), D.v( 360), D.v( 342), D.v( 324), D.v( 315), D.v( 306), D.v( 297), D.v( 288), D.v( 279), D.v( 270), D.v( 261), D.v( 252), D.v( 243), D.v( 234), D.v( 225), D.v( 216), D.v( 207), D.v( 198), D.v( 189), D.v( 180), D.v( 171), D.v( 162), D.v( 153), D.v( 144), D.v( 135), D.v( 126), D.v( 117), D.v( 108), D.v( 99), D.v( 90), D.v( 81), D.v( 72), D.v( 63), D.v( 54), D.v( 45), D.v( 36), D.v( 27), D.v( 18), D.v( 9), D.v( 0)],
    TAB4 = [D.ZERO, D.v( 0.4), D.v( 0.384), D.v( 0.368), D.v( 0.352), D.v( 0.336), D.v( 0.32), D.v( 0.304), D.v( 0.288), D.v( 0.272), D.v( 0.256), D.v( 0.24), D.v( 0.224), D.v( 0.208), D.v( 0.192), D.v( 0.176), D.v( 0.16), D.v( 0.152), D.v( 0.144), D.v( 0.14), D.v( 0.136), D.v( 0.132), D.v( 0.128), D.v( 0.124), D.v( 0.12), D.v( 0.116), D.v( 0.112), D.v( 0.108), D.v( 0.104), D.v( 0.1), D.v( 0.096), D.v( 0.092), D.v( 0.088), D.v( 0.084), D.v( 0.08), D.v( 0.076), D.v( 0.072), D.v( 0.068), D.v( 0.064), D.v( 0.06), D.v( 0.056), D.v( 0.052), D.v( 0.048), D.v( 0.044), D.v( 0.04), D.v( 0.036), D.v( 0.032), D.v( 0.028), D.v( 0.024), D.v( 0.02), D.v( 0.016), D.v( 0.012), D.v( 0.008), D.v( 0.004), D.v( 0)],
    TAB5 = [D.ZERO, D.v( 1900), D.v( 1824), D.v( 1748), D.v( 1672), D.v( 1596), D.v( 1520), D.v( 1444), D.v( 1368), D.v( 1292), D.v( 1216), D.v( 1140), D.v( 1064), D.v( 988), D.v( 912), D.v( 836), D.v( 760), D.v( 722), D.v( 684), D.v( 665), D.v( 646), D.v( 627), D.v( 608), D.v( 589), D.v( 570), D.v( 551), D.v( 532), D.v( 513), D.v( 494), D.v( 475), D.v( 456), D.v( 437), D.v( 418), D.v( 399), D.v( 380), D.v( 361), D.v( 342), D.v( 323), D.v( 304), D.v( 285), D.v( 266), D.v( 247), D.v( 228), D.v( 209), D.v( 190), D.v( 171), D.v( 152), D.v( 133), D.v( 114), D.v( 95), D.v( 76), D.v( 57), D.v( 38), D.v( 19), D.v( 0)],
    ZAHL1 = D.ONE,
    ZAHL2 = D.v(2),
    ZAHL5 = D.v(5),
    ZAHL7 = D.v(7),
    ZAHL12 = D.v(12),
    ZAHL100 = D.v(100),
    ZAHL360 = D.v(360),
    ZAHL500 = D.v(500),
    ZAHL700 = D.v(700),
    ZAHL1000 = D.v(1000),
    ZAHL10000 = D.v(10000);
  function berechne(e) {
    let af = 1, AJAHR = 0, ALTER1 = 0, ALV = 0, f = 1.0, JFREIB = D.ZERO, JHINZU = D.ZERO, JRE4 = D.ZERO, JRE4ENT = D.ZERO, JVBEZ = D.ZERO, KRV = 0, KVZ = D.ZERO, LZZ = 1, LZZFREIB = D.ZERO, LZZHINZU = D.ZERO, MBV = D.ZERO, PKPV = D.ZERO, PKPVAGZ = D.ZERO, PKV = 0, PVA = D.ZERO, PVS = 0, PVZ = 0, R = 0, RE4 = D.ZERO, SONSTB = D.ZERO, SONSTENT = D.ZERO, STERBE = D.ZERO, STKL = 1, VBEZ = D.ZERO, VBEZM = D.ZERO, VBEZS = D.ZERO, VBS = D.ZERO, VJAHR = 0, ZKF = D.ZERO, ZMVB = 0, BK = D.ZERO, BKS = D.ZERO, LSTLZZ = D.ZERO, SOLZLZZ = D.ZERO, SOLZS = D.ZERO, STS = D.ZERO, VFRB = D.ZERO, VFRBS1 = D.ZERO, VFRBS2 = D.ZERO, WVFRB = D.ZERO, WVFRBO = D.ZERO, WVFRBM = D.ZERO, ALTE = D.ZERO, ANP = D.ZERO, ANTEIL1 = D.ZERO, AVSATZAN = D.ZERO, BBGKVPV = D.ZERO, BBGRVALV = D.ZERO, BMG = D.ZERO, DIFF = D.ZERO, EFA = D.ZERO, FVB = D.ZERO, FVBSO = D.ZERO, FVBZ = D.ZERO, FVBZSO = D.ZERO, GFB = D.ZERO, HBALTE = D.ZERO, HFVB = D.ZERO, HFVBZ = D.ZERO, HFVBZSO = D.ZERO, HOCH = D.ZERO, J = 0, JBMG = D.ZERO, JLFREIB = D.ZERO, JLHINZU = D.ZERO, JW = D.ZERO, K = 0, KFB = D.ZERO, KVSATZAN = D.ZERO, KZTAB = 0, LSTJAHR = D.ZERO, LSTOSO = D.ZERO, LSTSO = D.ZERO, MIST = D.ZERO, PKPVAGZJ = D.ZERO, PVSATZAN = D.ZERO, RVSATZAN = D.ZERO, RW = D.ZERO, SAP = D.ZERO, SOLZFREI = D.ZERO, SOLZJ = D.ZERO, SOLZMIN = D.ZERO, SOLZSBMG = D.ZERO, SOLZSZVE = D.ZERO, ST = D.ZERO, ST1 = D.ZERO, ST2 = D.ZERO, VBEZB = D.ZERO, VBEZBSO = D.ZERO, VERGL = D.ZERO, VSPHB = D.ZERO, VSP = D.ZERO, VSPN = D.ZERO, VSPALV = D.ZERO, VSPKVPV = D.ZERO, VSPR = D.ZERO, W1STKL5 = D.ZERO, W2STKL5 = D.ZERO, W3STKL5 = D.ZERO, X = D.ZERO, Y = D.ZERO, ZRE4 = D.ZERO, ZRE4J = D.ZERO, ZRE4VP = D.ZERO, ZRE4VPR = D.ZERO, ZTABFB = D.ZERO, ZVBEZ = D.ZERO, ZVBEZJ = D.ZERO, ZVE = D.ZERO, ZX = D.ZERO, ZZX = D.ZERO;
    for (const k in e) { const t = (vars.find(v => v.name === k && v.art === 'INPUT') || {}).typ; if (!t) throw new Error('unbekannte Eingabe ' + k); eval_(k, t === 'BigDecimal' ? D.v(e[k]) : e[k]); }
    function eval_(k, w) { switch (k) { case 'af': af = w; break; case 'AJAHR': AJAHR = w; break; case 'ALTER1': ALTER1 = w; break; case 'ALV': ALV = w; break; case 'f': f = w; break; case 'JFREIB': JFREIB = w; break; case 'JHINZU': JHINZU = w; break; case 'JRE4': JRE4 = w; break; case 'JRE4ENT': JRE4ENT = w; break; case 'JVBEZ': JVBEZ = w; break; case 'KRV': KRV = w; break; case 'KVZ': KVZ = w; break; case 'LZZ': LZZ = w; break; case 'LZZFREIB': LZZFREIB = w; break; case 'LZZHINZU': LZZHINZU = w; break; case 'MBV': MBV = w; break; case 'PKPV': PKPV = w; break; case 'PKPVAGZ': PKPVAGZ = w; break; case 'PKV': PKV = w; break; case 'PVA': PVA = w; break; case 'PVS': PVS = w; break; case 'PVZ': PVZ = w; break; case 'R': R = w; break; case 'RE4': RE4 = w; break; case 'SONSTB': SONSTB = w; break; case 'SONSTENT': SONSTENT = w; break; case 'STERBE': STERBE = w; break; case 'STKL': STKL = w; break; case 'VBEZ': VBEZ = w; break; case 'VBEZM': VBEZM = w; break; case 'VBEZS': VBEZS = w; break; case 'VBS': VBS = w; break; case 'VJAHR': VJAHR = w; break; case 'ZKF': ZKF = w; break; case 'ZMVB': ZMVB = w; break; } }
    function MPARA() {
BBGRVALV = D.v(101400);
AVSATZAN = D.v(0.013);
RVSATZAN = D.v(0.093);
BBGKVPV = D.v(69750);
KVSATZAN = (KVZ.divide(ZAHL2).divide(ZAHL100)).add(D.v(0.07));
if (PVS == 1) {
PVSATZAN = D.v(0.023);
} else {
PVSATZAN =  D.v(0.018);
}
if (PVZ == 1) {
PVSATZAN = PVSATZAN.add(D.v(0.006));
} else {
PVSATZAN = PVSATZAN.subtract(PVA.multiply(D.v(0.0025)));
}
W1STKL5 = D.v(14071);
W2STKL5 = D.v(34939);
W3STKL5 = D.v(222260);
GFB = D.v(12348);
SOLZFREI = D.v(20350);
    }
    function MRE4JL() {
if (LZZ == 1) {
ZRE4J= RE4.divide (ZAHL100, 2, 'DOWN');
ZVBEZJ= VBEZ.divide (ZAHL100, 2, 'DOWN');
JLFREIB= LZZFREIB.divide (ZAHL100, 2, 'DOWN');
JLHINZU= LZZHINZU.divide (ZAHL100, 2, 'DOWN');
} else {
if (LZZ == 2) {
ZRE4J= (RE4.multiply (ZAHL12)).divide (ZAHL100, 2, 'DOWN');
ZVBEZJ= (VBEZ.multiply (ZAHL12)).divide (ZAHL100, 2, 'DOWN');
JLFREIB= (LZZFREIB.multiply (ZAHL12)).divide (ZAHL100, 2, 'DOWN');
JLHINZU= (LZZHINZU.multiply (ZAHL12)).divide (ZAHL100, 2, 'DOWN');
} else {
if (LZZ == 3) {
ZRE4J= (RE4.multiply (ZAHL360)).divide (ZAHL700, 2, 'DOWN');
ZVBEZJ= (VBEZ.multiply (ZAHL360)).divide (ZAHL700, 2, 'DOWN');
JLFREIB= (LZZFREIB.multiply (ZAHL360)).divide (ZAHL700, 2, 'DOWN');
JLHINZU= (LZZHINZU.multiply (ZAHL360)).divide (ZAHL700, 2, 'DOWN');
} else {
ZRE4J= (RE4.multiply (ZAHL360)).divide (ZAHL100, 2, 'DOWN');
ZVBEZJ= (VBEZ.multiply (ZAHL360)).divide (ZAHL100, 2, 'DOWN');
JLFREIB= (LZZFREIB.multiply (ZAHL360)).divide (ZAHL100, 2, 'DOWN');
JLHINZU= (LZZHINZU.multiply (ZAHL360)).divide (ZAHL100, 2, 'DOWN');
}
}
}
if (af == 0) {
f= 1;
}     }
    function MRE4() {
if (ZVBEZJ.compareTo (D.ZERO) == 0) {
FVBZ= D.ZERO;
FVB= D.ZERO;
FVBZSO= D.ZERO;
FVBSO= D.ZERO;
} else {
if (VJAHR < 2006) {
J= 1;
} else {
if (VJAHR < 2058) {
J= VJAHR - 2004;
} else {
J= 54;
}
}
if (LZZ == 1) {
VBEZB= (VBEZM.multiply (D.v(ZMVB))).add (VBEZS);
HFVB= TAB2[J].divide (ZAHL12).multiply (D.v(ZMVB)).setScale (0, 'UP');
FVBZ= TAB3[J].divide (ZAHL12).multiply (D.v(ZMVB)).setScale (0, 'UP');
} else {
VBEZB= ((VBEZM.multiply (ZAHL12)).add (VBEZS)).setScale (2, 'DOWN');
HFVB= TAB2[J];
FVBZ= TAB3[J];
}
FVB= ((VBEZB.multiply (TAB1[J]))).divide (ZAHL100).setScale (2, 'UP');
if (FVB.compareTo (HFVB) == 1) {
FVB = HFVB;
} if (FVB.compareTo (ZVBEZJ) == 1) {
FVB = ZVBEZJ;
} FVBSO= (FVB.add((VBEZBSO.multiply (TAB1[J])).divide (ZAHL100))).setScale (2, 'UP');
if (FVBSO.compareTo (TAB2[J]) == 1) {
FVBSO = TAB2[J];
} HFVBZSO= (((VBEZB.add(VBEZBSO)).divide (ZAHL100)).subtract (FVBSO)).setScale (2, 'DOWN');
FVBZSO= (FVBZ.add((VBEZBSO).divide (ZAHL100))).setScale (0, 'UP');
if (FVBZSO.compareTo (HFVBZSO) == 1) {
FVBZSO = HFVBZSO.setScale(0, 'UP');
} if (FVBZSO.compareTo (TAB3[J]) == 1) {
FVBZSO = TAB3[J];
} HFVBZ= ((VBEZB.divide (ZAHL100)).subtract (FVB)).setScale (2, 'DOWN');
if (FVBZ.compareTo (HFVBZ) == 1) {
FVBZ = HFVBZ.setScale (0, 'UP');
} }
MRE4ALTE();
    }
    function MRE4ALTE() {
if (ALTER1 == 0) {
ALTE= D.ZERO;
} else {
if (AJAHR < 2006) {
K= 1;
} else {
if (AJAHR < 2058) {
K= AJAHR - 2004;
} else {
K= 54;
}
}
BMG= ZRE4J.subtract (ZVBEZJ);
ALTE = (BMG.multiply(TAB4[K])).setScale(0, 'UP');
HBALTE= TAB5[K];
if (ALTE.compareTo (HBALTE) == 1) {
ALTE= HBALTE;
} }
    }
    function MRE4ABZ() {
ZRE4= (ZRE4J.subtract (FVB).subtract   (ALTE).subtract (JLFREIB).add (JLHINZU)).setScale (2, 'DOWN');
if (ZRE4.compareTo (D.ZERO) == -1) {
ZRE4= D.ZERO;
} ZRE4VP= ZRE4J;
ZVBEZ = ZVBEZJ.subtract(FVB).setScale(2, 'DOWN');
if (ZVBEZ.compareTo(D.ZERO) == -1) {
ZVBEZ = D.ZERO;
}     }
    function MBERECH() {
MZTABFB();
VFRB = ((ANP.add(FVB.add(FVBZ))).multiply(ZAHL100)).setScale(0, 'DOWN');
MLSTJAHR();
WVFRB = ((ZVE.subtract(GFB)).multiply(ZAHL100)).setScale(0, 'DOWN');
if (WVFRB.compareTo(D.ZERO) == -1) {
WVFRB = D.ZERO;
} LSTJAHR = (ST.multiply(D.v(f))).setScale(0,'DOWN');
UPLSTLZZ();
if (ZKF.compareTo(D.ZERO) == 1) {
ZTABFB = ZTABFB.add(KFB);
MRE4ABZ();
MLSTJAHR();
JBMG = (ST.multiply(D.v(f))).setScale(0,'DOWN');
} else {
JBMG = LSTJAHR;
}
MSOLZ();
    }
    function MZTABFB() {
ANP= D.ZERO;
if (ZVBEZ.compareTo (D.ZERO) >= 0 && ZVBEZ.compareTo(FVBZ) == -1) {
FVBZ = D.v(ZVBEZ.longValue());
} if (STKL < 6) {
if (ZVBEZ.compareTo (D.ZERO) == 1) {
if ((ZVBEZ.subtract (FVBZ)).compareTo (D.v(102)) == -1) {
ANP= (ZVBEZ.subtract (FVBZ)).setScale (0, 'UP');
} else {
ANP= D.v(102);
}
} } else {
FVBZ= D.ZERO;
FVBZSO= D.ZERO;
}
if (STKL < 6) {
if (ZRE4.compareTo(ZVBEZ) == 1) {
if (ZRE4.subtract(ZVBEZ).compareTo(D.v(1230)) == -1) {
ANP = ANP.add(ZRE4).subtract(ZVBEZ).setScale(0,'UP');
} else {
ANP = ANP.add(D.v(1230));
}
} } KZTAB= 1;
if (STKL == 1) {
SAP= D.v(36);
KFB= (ZKF.multiply (D.v(9756))).setScale (0, 'DOWN');
} else {
if (STKL == 2) {
EFA= D.v(4260);
SAP= D.v(36);
KFB= (ZKF.multiply (D.v(9756))).setScale (0, 'DOWN');
} else {
if (STKL == 3) {
KZTAB= 2;
SAP= D.v(36);
KFB= (ZKF.multiply (D.v(9756))).setScale (0, 'DOWN');
} else {
if (STKL == 4) {
SAP= D.v(36);
KFB= (ZKF.multiply (D.v(4878))).setScale (0, 'DOWN');
} else {
if (STKL == 5) {
SAP= D.v(36);
KFB= D.ZERO;
} else {
KFB= D.ZERO;
}
}
}
}
}
ZTABFB= (EFA.add (ANP).add (SAP).add (FVBZ)).setScale (2, 'DOWN');
    }
    function MLSTJAHR() {
UPEVP();
ZVE= ZRE4.subtract (ZTABFB).subtract(VSP);
UPMLST();
    }
    function UPLSTLZZ() {
JW = LSTJAHR.multiply(ZAHL100);
UPANTEIL();
LSTLZZ = ANTEIL1;
    }
    function UPMLST() {
if (ZVE.compareTo (ZAHL1) == -1) {
ZVE= D.ZERO;
X= D.ZERO;
} else {
X= (ZVE.divide (D.v(KZTAB))).setScale (0, 'DOWN');
}
if (STKL < 5) {
UPTAB26();
} else {
MST5_6();
}
    }
    function UPEVP() {
if (KRV == 1) {
VSPR = D.ZERO;
} else {
if (ZRE4VP.compareTo(BBGRVALV) == 1) {
ZRE4VPR = BBGRVALV;
} else {
ZRE4VPR = ZRE4VP;
}
VSPR = (ZRE4VPR.multiply(RVSATZAN)).setScale(2,'DOWN');
}
MVSPKVPV();
if (ALV == 1) {
} else {
if (STKL == 6) {
} else {
MVSPHB();
}
}
    }
    function MVSPKVPV() {
if (ZRE4VP.compareTo(BBGKVPV) == 1) {
ZRE4VPR = BBGKVPV;
} else {
ZRE4VPR = ZRE4VP;
}
if (PKV > 0) {
if (STKL == 6) {
VSPKVPV = D.ZERO;
} else {
PKPVAGZJ = PKPVAGZ.multiply(ZAHL12).divide(ZAHL100).setScale(2,'DOWN');
VSPKVPV = PKPV.multiply(ZAHL12).divide(ZAHL100).setScale(2, 'DOWN');
VSPKVPV = VSPKVPV.subtract(PKPVAGZJ);
if (VSPKVPV.compareTo(D.ZERO) == -1) {
VSPKVPV = D.ZERO;
} }
} else {
VSPKVPV = ZRE4VPR.multiply(KVSATZAN.add(PVSATZAN)).setScale(2, 'DOWN');
}
VSP = VSPKVPV.add(VSPR).setScale(0, 'UP');
    }
    function MVSPHB() {
if (ZRE4VP.compareTo(BBGRVALV) == 1) {
ZRE4VPR = BBGRVALV;
} else {
ZRE4VPR = ZRE4VP;
}
VSPALV = AVSATZAN.multiply(ZRE4VPR).setScale(2, 'DOWN');
VSPHB = VSPALV.add(VSPKVPV).setScale(2, 'DOWN');
if (VSPHB.compareTo(D.v(1900)) == 1) {
VSPHB = D.v(1900);
} VSPN = VSPR.add(VSPHB).setScale(0, 'UP');
if (VSPN.compareTo(VSP) == 1) {
VSP = VSPN;
}     }
    function MST5_6() {
ZZX= X;
if (ZZX.compareTo(W2STKL5) == 1) {
ZX= W2STKL5;
UP5_6();
if (ZZX.compareTo (W3STKL5) == 1) {
ST= (ST.add ((W3STKL5.subtract (W2STKL5)).multiply (D.v(0.42)))).setScale (0, 'DOWN');
ST= (ST.add ((ZZX.subtract (W3STKL5)).multiply (D.v(0.45)))).setScale (0, 'DOWN');
} else {
ST= (ST.add ((ZZX.subtract (W2STKL5)).multiply (D.v(0.42)))).setScale (0, 'DOWN');
}
} else {
ZX= ZZX;
UP5_6();
if (ZZX.compareTo (W1STKL5) == 1) {
VERGL= ST;
ZX= W1STKL5;
UP5_6();
HOCH= (ST.add ((ZZX.subtract (W1STKL5)).multiply (D.v(0.42)))).setScale (0, 'DOWN');
if (HOCH.compareTo (VERGL) == -1) {
ST= HOCH;
} else {
ST= VERGL;
}
} }
    }
    function UP5_6() {
X= (ZX.multiply (D.v(1.25))).setScale (0, 'DOWN');
UPTAB26();
ST1= ST;
X= (ZX.multiply (D.v(0.75))).setScale (0, 'DOWN');
UPTAB26();
ST2= ST;
DIFF= (ST1.subtract (ST2)).multiply (ZAHL2);
MIST= (ZX.multiply (D.v(0.14))).setScale (0, 'DOWN');
if (MIST.compareTo (DIFF) == 1) {
ST= MIST;
} else {
ST= DIFF;
}
    }
    function MSOLZ() {
SOLZFREI = (SOLZFREI.multiply(D.v(KZTAB)));
if (JBMG.compareTo (SOLZFREI) == 1) {
SOLZJ= (JBMG.multiply (D.v(5.5))).divide(ZAHL100).setScale(2, 'DOWN');
SOLZMIN= (JBMG.subtract (SOLZFREI)).multiply (D.v(11.9)).divide (ZAHL100).setScale (2, 'DOWN');
if (SOLZMIN.compareTo (SOLZJ) == -1) {
SOLZJ= SOLZMIN;
} JW= SOLZJ.multiply (ZAHL100).setScale (0, 'DOWN');
UPANTEIL();
SOLZLZZ= ANTEIL1;
} else {
SOLZLZZ= D.ZERO;
}
if (R > 0) {
JW= JBMG.multiply (ZAHL100);
UPANTEIL();
BK= ANTEIL1;
} else {
BK= D.ZERO;
}
    }
    function UPANTEIL() {
if (LZZ == 1) {
ANTEIL1= JW;
} else {
if (LZZ == 2) {
ANTEIL1= JW.divide (ZAHL12, 0, 'DOWN');
} else {
if (LZZ == 3) {
ANTEIL1= (JW.multiply (ZAHL7)).divide (ZAHL360, 0, 'DOWN');
} else {
ANTEIL1= JW.divide (ZAHL360, 0, 'DOWN');
}
}
}
    }
    function MSONST() {
LZZ = 1;
if (ZMVB == 0) {
ZMVB = 12;
} if (SONSTB.compareTo (D.ZERO) == 0 && MBV.compareTo (D.ZERO) == 0) {
LSTSO= D.ZERO;
STS= D.ZERO;
SOLZS= D.ZERO;
BKS= D.ZERO;
} else {
MOSONST();
ZRE4J= ((JRE4.add (SONSTB)).divide (ZAHL100)).setScale (2, 'DOWN');
ZVBEZJ= ((JVBEZ.add (VBS)).divide (ZAHL100)).setScale (2, 'DOWN');
VBEZBSO= STERBE;
MRE4SONST();
MLSTJAHR();
WVFRBM = (ZVE.subtract(GFB)).multiply(ZAHL100).setScale(2,'DOWN');
if (WVFRBM.compareTo(D.ZERO) == -1) {
WVFRBM = D.ZERO;
} LSTSO= ST.multiply (ZAHL100);
STS = LSTSO.subtract(LSTOSO).multiply(D.v(f)).divide(ZAHL100, 0, 'DOWN').multiply(ZAHL100);
STSMIN();
}
    }
    function STSMIN() {
if (STS.compareTo(D.ZERO) == -1) {
if (MBV.compareTo(D.ZERO) == 0) {
} else {
LSTLZZ = LSTLZZ.add(STS);
if (LSTLZZ.compareTo(D.ZERO) == -1) {
LSTLZZ = D.ZERO;
} SOLZLZZ = SOLZLZZ.add(STS.multiply(D.v(5.5).divide(ZAHL100))).setScale(0, 'DOWN');
if (SOLZLZZ.compareTo(D.ZERO) == -1) {
SOLZLZZ = D.ZERO;
} BK = BK.add(STS);
if (BK.compareTo(D.ZERO) == -1) {
BK = D.ZERO;
} }
STS = D.ZERO;
SOLZS = D.ZERO;
} else {
MSOLZSTS();
}
if (R > 0) {
BKS = STS;
} else {
BKS = D.ZERO;
}
    }
    function MSOLZSTS() {
if (ZKF.compareTo(D.ZERO) == 1) {
SOLZSZVE= ZVE.subtract(KFB);
} else {
SOLZSZVE= ZVE;
}
if (SOLZSZVE.compareTo(D.ONE) == -1) {
SOLZSZVE= D.ZERO;
X= D.ZERO;
} else {
X= SOLZSZVE.divide(D.v(KZTAB), 0, 'DOWN');
}
if (STKL < 5) {
UPTAB26();
} else {
MST5_6();
}
SOLZSBMG= ST.multiply(D.v(f)).setScale(0,'DOWN');
if (SOLZSBMG.compareTo(SOLZFREI) == 1) {
SOLZS= STS.multiply(D.v(5.5)).divide(ZAHL100, 0, 'DOWN');
} else {
SOLZS= D.ZERO;
}
    }
    function MOSONST() {
ZRE4J= (JRE4.divide (ZAHL100)).setScale (2, 'DOWN');
ZVBEZJ= (JVBEZ.divide (ZAHL100)).setScale (2, 'DOWN');
JLFREIB= JFREIB.divide (ZAHL100, 2, 'DOWN');
JLHINZU= JHINZU.divide (ZAHL100, 2, 'DOWN');
MRE4();
MRE4ABZ();
ZRE4VP = ZRE4VP.subtract(JRE4ENT.divide(ZAHL100));
MZTABFB();
VFRBS1 = ((ANP.add(FVB.add(FVBZ))).multiply(ZAHL100)).setScale(2,'DOWN');
MLSTJAHR();
WVFRBO = ((ZVE.subtract(GFB)).multiply(ZAHL100)).setScale(2, 'DOWN');
if (WVFRBO.compareTo(D.ZERO) == -1 ) {
WVFRBO = D.ZERO;
} LSTOSO= ST.multiply (ZAHL100);
    }
    function MRE4SONST() {
MRE4();
FVB= FVBSO;
MRE4ABZ();
ZRE4VP = ZRE4VP.add(MBV.divide(ZAHL100)).subtract(JRE4ENT.divide(ZAHL100)).subtract(SONSTENT.divide(ZAHL100));
FVBZ= FVBZSO;
MZTABFB();
VFRBS2 = ((((ANP.add(FVB).add(FVBZ))).multiply(ZAHL100))).subtract(VFRBS1);
    }
    function UPTAB26() {
if (X.compareTo(GFB.add(ZAHL1)) == -1) {
ST= D.ZERO;
} else {
if (X.compareTo (D.v(17800)) == -1) {
Y = (X.subtract(GFB)).divide(ZAHL10000, 6,'DOWN');
RW= Y.multiply (D.v(914.51));
RW= RW.add (D.v(1400));
ST= (RW.multiply (Y)).setScale (0, 'DOWN');
} else {
if (X.compareTo (D.v(69879)) == -1) {
Y= (X.subtract (D.v(17799))).divide (ZAHL10000, 6, 'DOWN');
RW= Y.multiply (D.v(173.1));
RW= RW.add (D.v(2397));
RW= RW.multiply (Y);
ST= (RW.add (D.v(1034.87))).setScale (0, 'DOWN');
} else {
if (X.compareTo (D.v(277826)) == -1) {
ST= ((X.multiply (D.v(0.42))).subtract (D.v(11135.63))).setScale (0, 'DOWN');
} else {
ST= ((X.multiply (D.v(0.45))).subtract (D.v(19470.38))).setScale (0, 'DOWN');
}
}
}
}
ST= ST.multiply (D.v(KZTAB));
    }
MPARA();
MRE4JL();
VBEZBSO= D.ZERO;
MRE4();
MRE4ABZ();
MBERECH();
MSONST();
    return { BK: BK.num(), BKS: BKS.num(), LSTLZZ: LSTLZZ.num(), SOLZLZZ: SOLZLZZ.num(), SOLZS: SOLZS.num(), STS: STS.num(), VFRB: VFRB.num(), VFRBS1: VFRBS1.num(), VFRBS2: VFRBS2.num(), WVFRB: WVFRB.num(), WVFRBO: WVFRBO.num(), WVFRBM: WVFRBM.num() };
  }
  ziel.Lohnsteuer2026 = { berechne };
})(typeof window === 'undefined' ? globalThis : window);
