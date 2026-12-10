#!/usr/bin/env python3
"""v1.1 economy / garage / GP / cut logic, headless."""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

JS = r"""
() => {
  const out = [];
  const t = (name, cond, detail) => out.push([name, !!cond, detail == null ? '' : String(detail)]);
  APP.meta.trophies = 0;
  newSeason({ seed: 20261210, chassis: 'coupe', driver: 'han', season: 1 });
  const run = APP.run;
  // --- garage ceiling ---
  t('zero pit locked at start', zeroPitAllowed(run) === false);
  run.own.push('t3');
  swapPart('tyre', 't3');
  t('zero pit unlocks with durable tyre', zeroPitAllowed(run) === true);
  t('mounted tyre is t3', run.parts.map(partById).find(p => p.slot === 'tyre').id === 't3');
  swapPart('tyre', 't1');
  t('remount locks zero pit again', zeroPitAllowed(run) === false);
  // --- driver market ---
  const money0 = run.money;
  const offers = driverOffers(run);
  t('driver offers <= 2', offers.length <= 2, offers.length);
  const target = offers.find(d => d.fee <= run.money);
  if (target) {
    const fee = target.fee;
    const ok = signDriver(target.id);
    t('sign driver ok', ok);
    t('driver changed', run.driver === target.id);
    t('fee deducted', run.money === money0 - fee, run.money + ' vs ' + (money0 - fee));
    t('spec follows driver', driverById(run.driver).id === target.id);
  }
  const poor = driverById('raoul');
  run.money = 0;
  t('cannot sign without money', signDriver('raoul') === false);
  run.money = 5000;
  // --- sponsors ---
  const so = sponsorOffers(run);
  t('sponsor offers <= 2', so.length <= 2, so.length);
  const sp = so[0];
  const m0 = run.money;
  t('sign sponsor', signSponsor(sp.id) === true);
  t('upfront paid', run.money === m0 + sp.pay, run.money + ' vs ' + (m0 + sp.pay));
  t('only one sponsor', signSponsor(so[1] ? so[1].id : sp.id) === false);
  // goal evaluation
  t('podium goal met on P2', sponsorMet(sponsorById('penzan'), 2, 6, false, 0) === true);
  t('podium goal missed on P5', sponsorMet(sponsorById('penzan'), 5, 6, false, 0) === false);
  t('finish goal met on P9', sponsorMet(sponsorById('ferro'), 9, 9, false, 40) === true);
  t('finish goal missed on DNF', sponsorMet(sponsorById('ferro'), 10, 9, true, 10) === false);
  t('gain3 met from P8 to P5', sponsorMet(sponsorById('gulf'), 5, 8, false, 0) === true);
  t('clean missed with damage', sponsorMet(sponsorById('nova'), 3, 3, false, 40) === false);
  // --- cut curve ---
  run.points = 0; run.round = 0; run.strikes = 0;
  t('target at R1 needs points', targetFor(run).need === CUT[1], JSON.stringify(targetFor(run)));
  run.points = 40; run.round = 3;
  t('met target -> no need', targetFor(run).met === true);
  run.points = 10; run.round = 3; run.strikes = 0;
  t('grace does not end contract', isCutFailed() === false);
  run.strikes = 1;
  t('one strike survives', isCutFailed() === false);
  run.strikes = 2;
  t('two strikes end contract', isCutFailed() === true);
  // --- daily gp ---
  const a = gpToday(new Date(2026, 11, 10));
  const b = gpToday(new Date(2026, 11, 10));
  const c = gpToday(new Date(2026, 11, 11));
  t('gp stable in a day', a.track.id === b.track.id && a.seed === b.seed && a.weather.rainStart === b.weather.rainStart);
  t('gp differs across days', a.track.id !== c.track.id || a.seed !== c.seed);
  let conflict = 0;
  for (let d = 1; d <= 60; d++) {
    const g = gpToday(new Date(2026, 0, d));
    const keys = {};
    g.mods.forEach(m => Object.keys(m.set).forEach(k => { if (keys[k]) conflict++; keys[k] = 1; }));
  }
  t('gp constraints never clash (60 days)', conflict === 0, conflict);
  t('gp weather matches track rain chance', a.weather.rain === 0 || a.weather.rainStart != null);
  // --- weather forecast consistency ---
  const wx = { wet: 0, type: 'shower', target: 0.6, rainStart: 3, rainEnd: 5, raining: false, stopped: false };
  const fc = forecastWet(wx, 1, 40, 5);
  t('forecast dries after the rain stops', fc[4].wet < fc[2].wet && fc[2].wet > 0.2, JSON.stringify(fc.map(f => +(f.wet || 0).toFixed(2))));
  t('forecast reaches dry', fc[4].wet < 0.25, +(fc[4].wet).toFixed(2));
  return out;
}
"""

with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 1)
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    open_game(pg)
    pg.wait_for_timeout(400)
    rows = pg.evaluate(JS)
    b.close()

ok = sum(1 for r in rows if r[1])
for name, c, d in rows:
    if not c:
        print("FAIL", name, d)
print("%d/%d logic checks passed" % (ok, len(rows)))
print("errors:", errs[:3])
