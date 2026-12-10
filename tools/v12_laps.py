#!/usr/bin/env python3
"""one race, lap by lap: where does the leftover come from?"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

JS = r"""
() => {
  const out = [];
  for (let i=0;i<10;i++){
    newSeason({seed: 8000+i*37, chassis:'coupe', driver:'han', season:1});
    const run = APP.run;
    const track = trackById(run.tracks[run.round]);
    R0 = startRace({engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit:'one'});
    let k=0; while(R0.phase!=='done'&&k<90000){stepRace(R0,0.05);k++;}
    const a = analyzeRace(R0);
    if (!a) continue;
    out.push({track: track.id, gap: a.gap, resid: a.resid, share: a.residShare,
      ref: a.ref, pos: R0.player.pos,
      laps: a.laps.map((L,i)=>{
        const me = R0.player.laps[i], op = R0.order.find(c=>c.name===a.ref).laps[i];
        return {lap:L.lap, mine:+L.mine.toFixed(2), ref:+op.t.toFixed(2),
          rest:+L.rest.toFixed(2), meTraf:+(me.traf||0).toFixed(2), opTraf:+(op.traf||0).toFixed(2),
          meMist:+(me.mist||0).toFixed(2), opMist:+(op.mist||0).toFixed(2),
          meSc:+(me.sc||0).toFixed(2), opSc:+(op.sc||0).toFixed(2),
          meDraft:+(me.draft||0).toFixed(2), opDraft:+(op.draft||0).toFixed(2),
          meWear:+me.wear.toFixed(2), opWear:+op.wear.toFixed(2), meComp:me.comp, opComp:op.comp,
          meWet:+me.wet.toFixed(2), opWet:+op.wet.toFixed(2), mePit:+me.pit.toFixed(1), opPit:+op.pit.toFixed(1)};
      })
    });
  }
  return out;
}
"""
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 1)
    pg.on("pageerror", lambda e: print("ERR", e))
    open_game(pg)
    rows = pg.evaluate(JS)
    b.close()
for r in rows:
    print("== %s pos %s gap %.2f resid %+.2f share %.2f ref %s" % (r["track"], r["pos"], r["gap"], r["resid"], r["share"], r["ref"]))
    for l in r["laps"]:
        print("  L%d me %6.2f ref %6.2f rest %+6.2f | traf %5.2f/%5.2f mist %5.2f/%5.2f sc %5.2f/%5.2f draft %5.2f/%5.2f wear %4.2f/%4.2f %s/%s pit %4.1f/%4.1f" % (
            l["lap"], l["mine"], l["ref"], l["rest"], l["meTraf"], l["opTraf"], l["meMist"], l["opMist"],
            l["meSc"], l["opSc"], l["meDraft"], l["opDraft"], l["meWear"], l["opWear"], l["meComp"], l["opComp"], l["mePit"], l["opPit"]))
