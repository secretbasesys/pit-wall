#!/usr/bin/env python3
"""v1.6 representative screenshots: the new car/track scale in a pack, the
nitro boost with a combo, the pit-stop timing bar, the start lights, and the
desktop board.

The race is built and driven *before* the race screen is mounted, so the map is
laid out once and there is no stale canvas layer in the capture.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *
from pw import CHROME, URL
ROOT = '/workspace/work/pit-wall'

# headless chrome keeps a stale GPU canvas texture over the header when the
# race layout resizes; software canvases are composited with the page and are
# what the screen really shows
FLAGS = ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--mute-audio", "--single-process",
         "--disable-accelerated-2d-canvas", "--run-all-compositor-stages-before-draw", "--disable-checker-imaging"]


def launch_sw(p, width, height, dsf):
    b = p.chromium.launch(executable_path=CHROME, args=FLAGS)
    ctx = b.new_context(viewport={'width': width, 'height': height}, device_scale_factor=dsf,
                        has_touch=True, is_mobile=True)
    return b, ctx.new_page()

BUILD = """
() => {
  localStorage.clear(); loadMeta();
  newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1});
  APP.run.tracks[0] = 'bay';
  const R = startRace({engine:'normal', tyre:'S', aero:'mid', fuel:'mid', pit:'one'},
                      {track: trackById('bay'), seed: 3001});
  const p = R.player, T = R.T;
  let n = 0;
  while (p.lap < 2 && n < 90000) { stepRace(R, 0.05); n++; }
  window.R = R;
  window.__pack = (base) => {
    const free = R.cars.filter(c => !c.isPlayer && !c.dnf);
    const list = [p, ...free.slice(0, 4)];
    const offs = [0, 15, 30, 62, 94];
    const lanes = [0, 0.9, -0.9, 0.4, -0.4];
    list.forEach((c, i) => {
      c.lap = 2; c.s = base - offs[i]; c.pitT = 0; c.pitRequest = false;
      c.lane = lanes[i]; c.laneT = c.lane; c.v = 50; c.vPrev = 50;
    });
    free.slice(4).forEach((c, i) => { c.lap = 2; c.s = (base - 260 - i * 90 + T.len) % T.len; });
  };
  window.__mount = () => {
    APP.race = R;
    APP.screen = 'race';
    UI.mountRace(R, {gp: false});
    APP.freeze = true;
    RACEUI.sync(R);
  };
  return {laps: R.laps};
}
"""

SCALE = """
() => {
  const R = window.R, T = R.T, p = R.player;
  window.__pack(T.len * 0.145);
  for (let k = 0; k < 6; k++) stepRace(R, 0.05);
  R.banner = null; R.pops.length = 0;
  window.__mount();
  const cv = document.getElementById('map');
  const L = trackLayer(R.T, cv.clientWidth, cv.clientHeight, APP.dpr || 1);
  return {rw: +L.rw.toFixed(1), carW: +clamp(L.rw * 0.88, 10, 16).toFixed(1)};
}
"""

NITRO = """
() => {
  const R = window.R, T = R.T, p = R.player;
  window.__pack(T.len * 0.30);
  p.mode = 'normal'; p.modeT = 0;
  for (let k = 0; k < 6; k++) stepRace(R, 0.05);
  const tg = R.cars.filter(c => !c.isPlayer && !c.dnf).slice(0, 2);
  tg.forEach((t) => {
    p.passTarget = t.id; p.lap = t.lap; p.s = (t.s + 5) % T.len;
    resolvePass(R, p);
    R.comboT = R.t; R.t += 2;
  });
  R.nitro = 100;
  APP.race = R;
  const ok = callBoost();
  for (let k = 0; k < 3; k++) stepRace(R, 0.05);
  window.__mount();
  return {boost: !!p.boostT, nitro: Math.round(R.nitro), combo: R.combo, bonus: R.comboBonus, called: ok};
}
"""

PIT = """
() => {
  const R = window.R, p = R.player;
  p.mode = 'normal'; p.modeT = 0; p.boostT = 0;
  p.pitRequest = true;
  let n = 0;
  while (p.pitT <= 0 && n < 4000) { stepRace(R, 0.05); n++; }
  for (let k = 0; k < 200 && p.pitProg < 0.46; k++) stepRace(R, 0.05);
  R.banner = null;
  window.__mount();
  RACEUI.sync(R);
  return {pitT: +p.pitT.toFixed(1), prog: +p.pitProg.toFixed(2), inBox: p.pitProg > 0.28 && p.pitProg < 0.76,
          pitRow: document.getElementById('calls').className};
}
"""

START = """
(window) => {
  localStorage.clear(); loadMeta();
  newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1});
  APP.run.tracks[0] = 'bay';
  const R = startRace({engine:'normal', tyre:'M', aero:'mid', fuel:'mid', pit:'one'},
                      {track: trackById('bay'), seed: 3001});
  while ((R.lightsLit || 0) < 3) stepRace(R, 0.05);
  APP.screen = 'race';
  UI.mountRace(R, {gp: false});
  APP.freeze = true;
  RACEUI.sync(R);
  return {lit: R.lightsLit, phase: R.phase};
}
"""


def shot(pg, path):
    pg.wait_for_timeout(700)
    pg.screenshot(path=path)


with sync_playwright() as p:
    errs = []
    b, pg = launch_sw(p, 390, 844, 2)
    pg.on('pageerror', lambda e: errs.append('page:' + str(e)[:300]))
    pg.on('console', lambda m: errs.append('con:' + m.text[:200]) if m.type == 'error' else None)
    open_game(pg)
    pg.wait_for_timeout(300)
    print('build', pg.evaluate(BUILD))
    print('start', pg.evaluate(START))
    shot(pg, ROOT + '/final/v16_start_lights.png')
    print('scale', pg.evaluate(SCALE))
    shot(pg, ROOT + '/final/v16_scale_race.png')
    print('nitro', pg.evaluate(NITRO))
    shot(pg, ROOT + '/final/v16_nitro_combo.png')
    print('pit', pg.evaluate(PIT))
    shot(pg, ROOT + '/final/v16_pit_timing.png')

    b2, pg2 = launch_sw(p, 1280, 800, 1)
    open_game(pg2)
    pg2.wait_for_timeout(300)
    print('desk', pg2.evaluate(BUILD))
    print('desk-scale', pg2.evaluate(SCALE))
    shot(pg2, ROOT + '/final/v16_desktop.png')
    print('errors', errs[:5])
    b.close(); b2.close()
