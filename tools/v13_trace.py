#!/usr/bin/env python3
"""one race, lap by lap: where a two-stop really loses its track position"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *
JS = r"""
() => {
  const out = {};
  for (const tag of ['one','two']) {
    const st = tag==='one' ? {engine:'normal',tyre:'M',aero:'mid',fuel:'full',pit:'one'}
                           : {engine:'normal',tyre:'S',aero:'mid',fuel:'light',pit:'two'};
    newSeason({seed: 4242, chassis:'coupe', driver:'han', season:1});
    const run = APP.run; run.tracks[0]='bay';
    run.own = ['e1','t1','a1','c1','t3']; run.parts = ['e1','t3','a1','c1'];
    const R = startRace(Object.assign({}, st), {track: trackById('bay'), seed: 1000});
    R.call.push = tag==='one'?2:3; R.call.save = tag==='one'?2:2;
    let n=0;
    while (R.phase!=='done' && n<120000) {
      stepRace(R,0.05); n++;
      const p=R.player;
      if (p.pitT<=0 && R.call.push>0 && p.mode!=='attack' && p.lap<R.laps-1 && p.wear<0.5) {
        const ah=findAhead(R,p,22); if (ah && !R.sc.active) callMode('attack');
      }
    }
    out[tag] = {pos:R.result.pos, time:+R.player.finishTime.toFixed(1), pit:R.player.pitCount,
      grid:R.gridPos, sc:R.stats.sc, dmg:Math.round(R.player.dmg), overtakes:R.overtakes,
      laps:R.player.laps.map(l=>({lap:l.lap, t:+l.t.toFixed(2), wear:+l.wear.toFixed(2),
        comp:l.comp, pit:+(l.pit||0).toFixed(1), traf:+(l.traf||0).toFixed(1)}))};
  }
  return out;
}
"""
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 1)
    open_game(pg)
    d = pg.evaluate(JS)
    b.close()
for tag, r in d.items():
    print(tag, {k: v for k, v in r.items() if k != 'laps'})
    for l in r['laps']:
        print("   L%d %6.2f %s wear%.2f pit%4.1f traf%5.1f" % (l['lap'], l['t'], l['comp'], l['wear'], l['pit'], l['traf']))
