#!/usr/bin/env python3
"""quick look at v1.6: the car scale on the road and the new HUD row."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *
ROOT = '/workspace/work/pit-wall'

SETUP = r"""
() => {
  localStorage.clear(); loadMeta();
  newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1});
  APP.run.tracks[0] = 'bay';
  const R = startRace({engine:'normal', tyre:'S', aero:'mid', fuel:'mid', pit:'one'},
                      {track: trackById('bay'), seed: 3001});
  APP.screen = 'race'; UI.mountRace(R, {gp: false}); APP.freeze = true;
  const p = R.player, T = R.T;
  let n = 0;
  while (p.lap < 2 && n < 90000) { stepRace(R, 0.05); n++; }
  const free = R.cars.filter(c => !c.isPlayer && !c.dnf);
  const base = T.len * 0.10;
  [p, ...free.slice(0, 3)].forEach((c, i) => {
    c.lap = 2; c.s = base - i * 26; c.pitT = 0; c.pitRequest = false;
    c.lane = (i % 3 - 1) * 0.55; c.laneT = c.lane;
  });
  for (let k = 0; k < 4; k++) stepRace(R, 0.05);
  R.nitro = 72;
  RACEUI.sync(R);
  const cv = document.getElementById('map');
  const L = trackLayer(R.T, cv.clientWidth, cv.clientHeight, APP.dpr || 1);
  return {rw: +L.rw.toFixed(1), carW: +clamp(L.rw * 0.88, 10, 16).toFixed(1),
          zones: R.T.zones.length, mapW: cv.clientWidth, mapH: cv.clientHeight,
          nitro: R.nitro};
}
"""

with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 2)
    errs = []
    pg.on('pageerror', lambda e: errs.append('page:' + str(e)[:300]))
    pg.on('console', lambda m: errs.append('con:' + m.text[:200]) if m.type == 'error' else None)
    open_game(pg)
    pg.wait_for_timeout(300)
    print('setup', pg.evaluate(SETUP))
    pg.wait_for_timeout(500)
    pg.screenshot(path=ROOT + '/final/_probe_v16.png')
    print('errors', errs[:5])
    b.close()
