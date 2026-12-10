#!/usr/bin/env python3
"""compare the analytic chain with the simulation's own free-air integral"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

JS = r"""
() => {
  const out = [];
  for (let i=0;i<8;i++){
    newSeason({seed: 8000+i*37, chassis:'coupe', driver:'han', season:1});
    const run = APP.run;
    const track = trackById(run.tracks[run.round]);
    const R = startRace({engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit:'one'});
    let k=0; while(R.phase!=='done'&&k<90000){stepRace(R,0.05);k++;}
    const a = analyzeRace(R);
    if(!a) continue;
    const refC = R.order.find(c=>c.name===a.ref);
    const T = R.T, corner = T.def.corner||1;
    const rows = [];
    for (let l=0; l<Math.min(R.player.laps.length, refC.laps.length); l++){
      const me = R.player.laps[l], op = refC.laps[l];
      const ch = (c,L)=>{
        const wear = ((L.wear0!=null?L.wear0:L.wear)+L.wear)/2;
        const dmg = ((L.dmg0!=null?L.dmg0:L.dmg)+L.dmg)/2;
        const fuelV = ((L.fuel0!=null?L.fuel0:L.fuel)+L.fuel)/2;
        const base = lapTime(T, c.spec.vmax*(1-0.014), c.spec.mu*corner);
        const tyre = lapTime(T, c.spec.vmax*(1-0.014), c.spec.mu*corner*gripWear(wear)*gripOf(L.comp,L.wet,c.spec.wet));
        const dmgT = lapTime(T, c.spec.vmax*(1-0.014)*(1-dmg/700), c.spec.mu*corner*gripWear(wear)*gripOf(L.comp,L.wet,c.spec.wet)*(1-dmg/520));
        const modeMul = L.mode==='attack'?1.016:L.mode==='save'?0.982:1;
        const fuel = lapTime(T, c.spec.vmax*(1-0.014*fuelV/ (c.fuelMax||1))*modeMul*(1-dmg/700), c.spec.mu*corner*gripWear(wear)*gripOf(L.comp,L.wet,c.spec.wet)*(1-dmg/520));
        return {base, tyre, dmgT, fuel};
      };
      const cm = ch(R.player, me), co = ch(refC, op);
      rows.push({lap:l+1, meT:+me.t.toFixed(2), opT:+op.t.toFixed(2),
        meIdeal:+(me.ideal||0).toFixed(2), opIdeal:+(op.ideal||0).toFixed(2),
        meModel:+cm.fuel.toFixed(2), opModel:+co.fuel.toFixed(2),
        meBase:+cm.base.toFixed(2), opBase:+co.base.toFixed(2),
        meWear:+(me.wear0!=null?(me.wear0+me.wear)/2:me.wear).toFixed(2), opWear:+(op.wear0!=null?(op.wear0+op.wear)/2:op.wear).toFixed(2),
        meComp:me.comp, opComp:op.comp, mePit:+(me.pit||0).toFixed(1), opPit:+(op.pit||0).toFixed(1),
        meTraf:+(me.traf||0).toFixed(2), opTraf:+(op.traf||0).toFixed(2)});
    }
    out.push({track: track.id, ref: a.ref, gap:a.gap, rows});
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
    print("== %s ref %s gap %.2f" % (r["track"], r["ref"], r["gap"]))
    for l in r["rows"]:
        print("  L%d t %6.2f/%6.2f  ideal %6.2f/%6.2f  model %6.2f/%6.2f  base %6.2f/%6.2f wear %4.2f/%4.2f %s/%s pit %4.1f/%4.1f traf %5.2f/%5.2f" % (
            l["lap"], l["meT"], l["opT"], l["meIdeal"], l["opIdeal"], l["meModel"], l["opModel"],
            l["meBase"], l["opBase"], l["meWear"], l["opWear"], l["meComp"], l["opComp"],
            l["mePit"], l["opPit"], l["meTraf"], l["opTraf"]))
