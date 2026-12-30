/* Contribution values per calendar year for the net pay estimate. Data only, the calculation is in app.js (netto).
   Never change a finished year, otherwise old months change. For a new year, add a new block.

   Employee shares in %, monthly limits in €:
     kv, kvz        health insurance, average additional contribution (full rate, the employee pays half)
     pv, pvKinderlos, pvJeKind   care insurance, surcharge without children, discount per child from the 2nd to the 5th
     rv, alv        pension and unemployment insurance
     bbgKv, bbgPv, bbgRv   contribution ceilings: health, care, pension and unemployment
     mini, midi     mini-job limit, upper limit of the transition range (Übergangsbereich)
     kist           church tax in % of wage tax (NRW)
     lohnsteuer, lohnsteuerJahr   wage tax engine from lohnsteuer.js to use in this year, and the year of its rules
     vorlaeufig     text shown in the app while values are not final, empty once they are

   Sources for 2027 (as of 2026-12-29):
     kv         14.6 % / 2, § 241 SGB V
     kvz        2.9 %, announced by the Federal Ministry of Health on 2026-10-30
     pv, pvJeKind  3.6 % / 2 and discounts under § 55 (3) SGB XI, both unchanged
     pvKinderlos  0.9: Pflegeneuordnungsgesetz, Bundestag 2026-12-11, Bundesrat 2026-12-18 (BR-Drs. 727/26).
                NOT FINAL: no publication in the Federal Law Gazette found as of 2026-12-29. Without it, 0.6 applies.
     bbgPv      6375, same act, NOT FINAL. Without it, 6075 applies (§ 55 (2) SGB XI with § 2 (2) SVRechGrV 2027).
     bbgKv, bbgRv  Sozialversicherungsrechengrößen-Verordnung 2027 of 2026-12-18, BGBl. 2026 I Nr. 387
     rv         18.6 % / 2, RVBeitrSBek 2027 of 2026-12-08
     alv        2.6 % / 2, § 341 (2) SGB III
     mini       633, Federal Ministry of Labour (BMAS) press release of 2026-12-21, follows from the minimum wage of 14.60 €
     midi       2000, same press release
     lohnsteuer Federal Ministry of Finance letter of 2026-12-04 (IV C 5 - S 2361/00025/017/034): from January 2027
                continue with the 2026 program flow charts for now. NOT FINAL: once the 2027 charts are published,
                the deduction usually has to be corrected retroactively. */
(function (ziel) {
  'use strict';
  const VALUES = {
    2026: { jahr: 2026, kv: 7.3, kvz: 2.9, pv: 1.8, pvKinderlos: 0.6, pvJeKind: 0.25, rv: 9.3, alv: 1.3, bbgKv: 5812.5, bbgPv: 5812.5, bbgRv: 8450, mini: 603, midi: 2000, kist: 9, lohnsteuer: 'Lohnsteuer2026', lohnsteuerJahr: 2026, vorlaeufig: '' },
    2027: { jahr: 2027, kv: 7.3, kvz: 2.9, pv: 1.8, pvKinderlos: 0.9, pvJeKind: 0.25, rv: 9.3, alv: 1.3, bbgKv: 6375, bbgPv: 6375, bbgRv: 8850, mini: 633, midi: 2000, kist: 9, lohnsteuer: 'Lohnsteuer2026', lohnsteuerJahr: 2026,
      vorlaeufig: 'Die Lohnsteuer wird Anfang 2027 noch nach den Regeln von 2026 berechnet. Kommen die neuen Regeln, wird sie meist nachträglich korrigiert. Auch der höhere Pflegebeitrag ohne Kinder war Ende 2026 noch nicht amtlich verkündet.' }
  };
  const known = Object.keys(VALUES).map(Number).sort((a, b) => a - b);
  // Values of the year; if missing, the last known one before it, for earlier years the first. Callers compare „jahr“ to see whether it matches.
  const forYear = year => VALUES[known.filter(y => y <= year).pop() ?? known[0]];
  ziel.Beitragswerte = { forYear };
})(typeof window === 'undefined' ? globalThis : window);
