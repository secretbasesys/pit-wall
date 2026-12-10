import sys
sys.path.insert(0, '/workspace/work/pit-wall/tools')
from pw import *
JS = r"""
() => {
  newSeason({seed: 4242, chassis:'coupe', driver:'han', season:1});
  const run = APP.run; run.tracks[0]='bay';
  const R = startRace({engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit:'one'}, {track: trackById('bay'), seed: 1200, weather:{type:'clear'}});
  let n=0; while(R.phase!=='done' && n<120000){ stepRace(R,0.05); n++; }
  const out = finishRunRound(R);
  const st = Object.entries(run.standings).map(([k,v])=>[k,v]);
  return {keys: st, sum: seasonSummary()};
}
"""
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 1)
    open_game(pg)
    r = pg.evaluate(JS)
    b.close()
print(r)
