#!/usr/bin/env python3
"""v1.5 representative screenshots: race action (slipstream, push flame, pass
pop-up), the focus strip in a slipstream, and a car stopped in its pit box."""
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
  while (p.lap < 3 && n < 90000) { stepRace(R, 0.05); n++; }
  // a clean straight fight: the player tucked 9 m behind one rival, another
  // attacking from 15 m back, everyone else strung out behind
  const free = R.cars.filter(c => !c.isPlayer && !c.dnf);
  const lead = free[0], chaser = free[1];
  const base = T.len * 0.10;
  p.lap = 3; p.s = base; p.lane = 0.15; p.laneT = 0.15; p.v = 46;
  lead.lap = 3; lead.s = base + 9; lead.lane = -0.1; lead.laneT = -0.1; lead.v = 46;
  lead.pitT = 0; lead.pitRequest = false;
  chaser.lap = 3; chaser.s = base - 16; chaser.lane = 0.1; chaser.laneT = 0.1;
  free.slice(2).forEach((c, i) => { c.lap = 3; c.s = (base - 120 - i * 90 + T.len) % T.len; c.pitT = 0; c.pitRequest = false; });
  p.mode = 'attack'; p.modeT = 400;
  for (let k = 0; k < 4; k++) stepRace(R, 0.05);
  RACEUI.sync(R);
  return {draft: !!p.draftOn, boost: !!p.boosting, gap: +(progOf(R, lead) - progOf(R, p)).toFixed(1)};
}
"""

PIT = r"""
() => {
  const R = APP.race, p = R.player;
  p.mode = 'normal'; p.modeT = 0;
  p.pitRequest = true;
  let n = 0;
  while (p.pitT <= 0 && n < 3000) { stepRace(R, 0.05); n++; }
  for (let k = 0; k < 110; k++) stepRace(R, 0.05);
  // a rival alongside on the track, so the lane and the road read together
  const o = R.cars.filter(c => !c.isPlayer && !c.dnf && c.pitT <= 0)[0];
  if (o) { o.lap = p.lap; o.s = (p.s + 60) % R.T.len; o.v = 40; }
  RACEUI.sync(R);
  return {u: +p.pitU.toFixed(2), box: +p.pitBoxU.toFixed(2), prog: +p.pitProg.toFixed(2)};
}
"""

with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 2)
    errs = []
    pg.on('pageerror', lambda e: errs.append('page:' + str(e)[:300]))
    pg.on('console', lambda m: errs.append('con:' + m.text[:200]) if m.type == 'error' else None)
    open_game(pg)
    pg.wait_for_timeout(300)
    print('race', pg.evaluate(SETUP))
    pg.wait_for_timeout(500)
    pg.screenshot(path=ROOT + '/final/v15_race_action.png')
    # the focus strip on its own
    box = pg.evaluate("()=>{const r=document.querySelector('.focus').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};}")
    pg.screenshot(path=ROOT + '/final/v15_focus_draft.png',
                  clip={'x': box['x'], 'y': box['y'], 'width': box['w'], 'height': box['h']})
    print('pit', pg.evaluate(PIT))
    pg.wait_for_timeout(400)
    pg.screenshot(path=ROOT + '/final/v15_pit_battle.png')
    # desktop: the whole board
    b2, pg2 = launch(p, 1280, 800, 1)
    open_game(pg2)
    pg2.wait_for_timeout(300)
    pg2.evaluate(SETUP)
    pg2.wait_for_timeout(400)
    pg2.screenshot(path=ROOT + '/final/v15_desktop.png')
    print('errors', errs[:4])
    b.close(); b2.close()
