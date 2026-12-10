import sys
sys.path.insert(0, '/workspace/work/pit-wall/tools')
from pw import *
ROOT = '/workspace/work/pit-wall'

SETUP = r"""
() => {
  localStorage.clear(); loadMeta();
  newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1});
  APP.run.tracks[0] = 'mine';
  UI.screenSetup();
  UI.setOpt('pit','two');
  setTimeout(()=>{const s=document.querySelector('.scroller'); if(s) s.scrollTop=9999;}, 60);
  return true;
}
"""

RACE = r"""
() => {
  const R = APP.race;
  let n=0; while(R.phase!=='done' && R.player.lap<4 && n<100000){ stepRace(R,0.05); n++; }
  const p = R.player;
  // set up an undercut situation: a car just ahead on dead tyres, stop booked
  const o = findAhead(R, p, 400);
  if (o) { o.wear = 0.8; o.tyre.wear = 0.8; o.plan = [p.lap+1]; o.planDone = 0; }
  p.wear = 0.42; p.tyre.wear = 0.42;
  RACEUI.sync(R); RACEUI.lastStrat = null; RACEUI.sync(R);
  return strategyHint(R);
}
"""

SC = r"""
() => {
  const R = APP.race;
  deploySC(R, 'test');
  RACEUI.lastStrat = null; RACEUI.sync(R);
  return strategyHint(R);
}
"""

with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 2)
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    open_game(pg)
    pg.wait_for_timeout(300)
    pg.evaluate(SETUP)
    pg.wait_for_timeout(500)
    pg.screenshot(path=ROOT + '/final/v13_setup_2stop.png')
    pg.evaluate("()=>{startRace({engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit:'one'}, {track:trackById('mine'), seed:3001, weather:{type:'clear'}}); APP.screen='race'; AUD.bgm('race'); UI.mountRace(APP.race,{gp:false});}")
    pg.wait_for_timeout(1200)
    print('hint', pg.evaluate(RACE))
    pg.wait_for_timeout(300)
    pg.screenshot(path=ROOT + '/final/v13_race_undercut.png')
    print('sc', pg.evaluate(SC))
    pg.wait_for_timeout(300)
    pg.screenshot(path=ROOT + '/final/v13_race_sc.png')
    print('errors', errs[:3])
    b.close()
