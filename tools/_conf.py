import sys
sys.path.insert(0, '/workspace/work/pit-wall/tools')
from pw import *
JS = r"""
() => {
  localStorage.clear(); loadMeta();
  newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1});
  APP.run.tracks[0] = 'bay';
  const R = startRace({engine:'normal', tyre:'M', aero:'mid', fuel:'mid', pit:'one'},
                      {track: trackById('bay'), seed: 3001});
  APP.screen = 'race'; UI.mountRace(R, {gp: false}); APP.freeze = true;
  const p = R.player;
  p.lap = R.laps - 1; p.s = R.T.len - 0.02; p.outLapT = 0;
  let n = 0; while (!p.finished && n < 200) { stepRace(R, 0.05); n++; }
  const cv = document.getElementById('map');
  const out = {};
  for (const age of [0, 300, 600, 900, 1400]) {
    R.confettiAt = performance.now() - age;
    drawRace(cv, R, 1.0, APP.dpr || 1);
    const g = cv.getContext('2d');
    const d = g.getImageData(0, 0, cv.width, cv.height).data;
    let red = 0, gold = 0;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], gg = d[i+1], b = d[i+2];
      if (r > 150 && gg < 90 && b < 80) red++;
      if (r > 190 && gg > 130 && gg < 190 && b < 90) gold++;
    }
    out[age] = [red, gold];
  }
  out.size = [cv.width, cv.height, cv.clientWidth, cv.clientHeight];
  out.conf = R.confettiAt;
  return out;
}
"""
with sync_playwright() as p:
    b, pg = launch(p, 1280, 800, 1)
    open_game(pg); pg.wait_for_timeout(300)
    print(pg.evaluate(JS))
    b.close()
