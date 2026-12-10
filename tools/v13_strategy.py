import sys, json, statistics
sys.path.insert(0, '/workspace/work/pit-wall/tools')
from pw import *

JS = r"""
() => {
  const out = { hints: {}, races: [], sc: null };
  // 1) how often each pit-wall call appears across a handful of real races
  for (let s = 0; s < 6; s++) {
    newSeason({seed: 500 + s * 97, chassis:'coupe', driver:'han', season:1});
    const run = APP.run;
    const R = startRace({engine:'normal', tyre:'M', aero:'mid', fuel:'mid', pit:'one'});
    let n = 0, seen = {}, scTimes = 0;
    while (R.phase !== 'done' && n < 120000) {
      stepRace(R, 0.05); n++;
      if (n % 20 === 0) {
        const h = strategyHint(R);
        if (h) { seen[h.k] = (seen[h.k] || 0) + 1; (out.hints[h.text] = out.hints[h.text] || 0); }
      }
      if (R.sc.active) scTimes++;
    }
    out.races.push({track: trackById(run.tracks[0]).id, sc: scTimes, kinds: Object.keys(seen)});
  }

  // 2) the safety-car stop price, measured: same car, same lap, pit under green
  //    vs pit under a safety car
  function pitLapCost(scActive) {
    newSeason({seed: 4242, chassis:'coupe', driver:'han', season:1});
    const run = APP.run; run.tracks[0] = 'bay';
    const R = startRace({engine:'normal', tyre:'M', aero:'mid', fuel:'mid', pit:'one'}, {track: trackById('bay'), seed: 1000});
    R.cars = R.cars.filter(c => c.isPlayer); R.order = [R.player];
    let n = 0;
    while (R.phase !== 'done' && R.player.lap < 3 && n < 120000) { stepRace(R, 0.05); n++; }
    if (scActive) deploySC(R, 'test');
    R.player.pitRequest = true;
    const t0 = R.player.lapStart;
    let m = 0;
    while (R.player.pitCount === 0 && m < 4000) { stepRace(R, 0.05); m++; }
    while (R.player.pitT > 0 && m < 6000) { stepRace(R, 0.05); m++; }
    const pitLap = R.t - t0;
    return +pitLap.toFixed(2);
  }
  const green = [], scv = [];
  for (let i = 0; i < 3; i++) { green.push(pitLapCost(false)); scv.push(pitLapCost(true)); }
  out.sc = {green, sc: scv};

  // 3) a two-stop with refuel keeps a light tank the whole race
  newSeason({seed: 4242, chassis:'coupe', driver:'han', season:1});
  const run2 = APP.run; run2.tracks[0] = 'bay';
  const R2 = startRace({engine:'normal', tyre:'S', aero:'mid', fuel:'light', pit:'two'}, {track: trackById('bay'), seed: 1000});
  let k = 0, fuelLog = [];
  while (R2.phase !== 'done' && k < 120000) {
    stepRace(R2, 0.05); k++;
    if (k % 40 === 0) fuelLog.push(+R2.player.fuel.toFixed(2));
  }
  out.refuel = {fuel: fuelLog.slice(0, 60), pits: R2.player.pitCount, load: R2.player.fuelMax};
  return out;
}
"""
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 1)
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    open_game(pg)
    d = pg.evaluate(JS)
    b.close()
print('errors', errs[:3])
print('races', json.dumps(d['races'], ensure_ascii=False))
print('hint kinds', json.dumps(d['hints'], ensure_ascii=False)[:600])
print('pit lap cost green', d['sc']['green'], 'sc', d['sc']['sc'])
print('refuel fuel trace', d['refuel']['fuel'][:40], 'pits', d['refuel']['pits'], 'load', d['refuel']['load'])
