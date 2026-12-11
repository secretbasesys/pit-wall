import sys
sys.path.insert(0, '/workspace/work/pit-wall/tools')
from pw import *
ROOT='/workspace/work/pit-wall'
JS = r"""
() => {
  localStorage.clear(); loadMeta();
  newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1});
  const R = startRace({engine:'normal', tyre:'S', aero:'mid', fuel:'mid', pit:'one'},
                      {track: trackById('bay'), seed: 3001});
  APP.screen = 'race'; UI.mountRace(R, {gp: false}); APP.freeze = true;
  const p = R.player, T = R.T;
  let n = 0; while (p.lap < 2 && n < 90000) { stepRace(R, 0.05); n++; }
  const free = R.cars.filter(c => !c.isPlayer && !c.dnf);
  const base = T.len * 0.52;
  const list = [p, ...free.slice(0,4)];
  const offs = [0, 15, 30, 62, 94], lanes = [0, 0.9, -0.9, 0.4, -0.4];
  list.forEach((c,i) => { c.lap = 2; c.s = base - offs[i]; c.pitT = 0; c.pitRequest = false;
    c.lane = lanes[i]; c.laneT = c.lane; c.v = 50; c.vPrev = 50; });
  for (let k = 0; k < 5; k++) stepRace(R, 0.05);
  R.banner = null; R.pops.length = 0;
  RACEUI.sync(R);
  return 1;
}
"""
with sync_playwright() as p:
    b, pg = launch(p, 780, 1688, 2)
    open_game(pg); pg.wait_for_timeout(300)
    pg.evaluate(JS); pg.wait_for_timeout(600)
    box = pg.evaluate("()=>{const r=document.getElementById('map').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};}")
    print(box)
    pg.screenshot(path=ROOT+'/final/_zoom_map.png', clip={'x':box['x'],'y':box['y'],'width':box['w'],'height':box['h']})
    b.close()
