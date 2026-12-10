import sys
sys.path.insert(0, '/workspace/work/pit-wall/tools')
from pw import *
ROOT = '/workspace/work/pit-wall'

SETUP_WARN = r"""
() => {
  localStorage.clear(); loadMeta();
  newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1});
  APP.run.tracks[0] = 'mine';
  UI.screenSetup();
  UI.setOpt('pit','one');
  UI.setOpt('fuel','light');
  const s = document.querySelector('.scroller');
  const p = document.querySelector('.predict');
  if (p) p.scrollIntoView({block:'center'});
  return {warn: document.querySelector('.fuelWarn') ? document.querySelector('.fuelWarn').innerText : null,
          fuel: document.querySelector('.pFuel') ? document.querySelector('.pFuel').innerText : null};
}
"""

RACE = r"""
() => {
  newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1});
  APP.run.tracks[0] = 'mine';
  const R = startRace({engine:'normal',tyre:'S',aero:'mid',fuel:'light',pit:'two'}, {track: trackById('mine'), seed: 3001});
  APP.screen = 'race'; APP.paused = false;
  UI.mountRace(R, { gp: false });
  let n = 0;
  while (R.phase !== 'done' && R.player.lap < 5 && n < 90000) { stepRace(R, 0.05); n++; }
  RACEUI.sync(R);
  const f = document.getElementById('nFuel');
  return {fuel: f ? f.innerText : null, plan: document.getElementById('nPlan').innerText,
          lean: !!R.player.lean, laps: R.laps};
}
"""

LEAN = r"""
() => {
  newSeason({seed: 9090, chassis:'coupe', driver:'han', season:1});
  APP.run.tracks[0] = 'lake';
  const R = startRace({engine:'normal',tyre:'S',aero:'mid',fuel:'mid',pit:'one'}, {track: trackById('lake'), seed: 1000});
  APP.screen = 'race'; APP.paused = false;
  UI.mountRace(R, { gp: false });
  let n = 0;
  while (R.phase !== 'done' && R.player.lap < 5 && n < 90000) { stepRace(R, 0.05); n++; }
  for (let k = 0; k < 40 && R.player.pitT > 0; k++) stepRace(R, 0.05);
  R.player.fuel = 0.12;
  for (let k = 0; k < 30; k++) stepRace(R, 0.05);
  RACEUI.sync(R);
  const f = document.getElementById('nFuel');
  return {fuel: f ? f.innerText : null, lean: !!R.player.lean, living: R.player.fuel.toFixed(2),
          radio: R.radio.length ? R.radio[R.radio.length-1].text : null};
}
"""

with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 2)
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    open_game(pg)
    pg.wait_for_timeout(300)
    print('setup', pg.evaluate(SETUP_WARN))
    pg.wait_for_timeout(400)
    pg.screenshot(path=ROOT + '/final/v14_setup_fuel.png')
    print('race', pg.evaluate(RACE))
    pg.wait_for_timeout(500)
    pg.screenshot(path=ROOT + '/final/v14_race.png')
    print('lean', pg.evaluate(LEAN))
    pg.wait_for_timeout(500)
    pg.screenshot(path=ROOT + '/final/v14_race_lean.png')
    print('errors', errs[:3])
    b.close()
