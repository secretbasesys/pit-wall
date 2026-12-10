import sys, time
sys.path.insert(0, '/workspace/work/pit-wall/tools')
from pw import *
ROOT='/workspace/work/pit-wall'
RACE = r"""
() => {
  localStorage.clear(); loadMeta();
  newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1}); APP.run.tracks[0]='mine';
  startRace({engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit:'one'}, {track:trackById('mine'), seed:3011, weather:{type:'clear'}});
  APP.screen='race'; AUD.bgm('race'); UI.mountRace(APP.race,{gp:false});
  const R=APP.race; let n=0;
  while(R.phase!=='done' && R.player.lap<4 && n<100000){ stepRace(R,0.05); n++; }
  const p=R.player; const o=findAhead(R,p,400);
  if(o){ o.wear=0.8; o.tyre.wear=0.8; o.plan=[p.lap+1]; o.planDone=0; }
  p.wear=0.42; p.tyre.wear=0.42;
  RACEUI.sync(R);
  const e=document.getElementById('hintChip');
  return {hint:e?e.textContent:'', pit:document.querySelector('#cPit i').textContent, paused:APP.paused};
}
"""
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 2)
    open_game(pg)
    pg.wait_for_timeout(300)
    print(pg.evaluate(RACE))
    pg.wait_for_timeout(200)
    name = '/workspace/work/pit-wall/final/v13_uc_%d.png' % int(time.time())
    pg.screenshot(path=name)
    print(name)
    b.close()
