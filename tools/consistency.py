#!/usr/bin/env python3
"""Result screen numbers must match the simulation (rows sum == gap)."""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

JS = r"""
() => {
  const out=[];
  for (let i=0;i<24;i++){
    newSeason({seed: 5000+i*13, chassis:'coupe', driver:'han', season:1});
    const run=APP.run;
    const track=trackById(run.tracks[run.round]);
    const R=startRace({engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit:'one'});
    let n=0; while(R.phase!=='done'&&n<60000){stepRace(R,0.05);n++;}
    const a=analyzeRace(R);
    if(!a) continue;
    const sum=a.rows.reduce((s,r)=>s+r.v,0);
    out.push({track:track.id, gap:+a.gap.toFixed(3), sum:+sum.toFixed(3),
              diff:+(sum-a.gap).toFixed(3), pos:R.result.pos,
              laps:a.nLap, res:+(a.rows[a.rows.length-1].v).toFixed(2)});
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
bad = [r for r in rows if abs(r["diff"]) > 0.02]
print("races:", len(rows), "| rows-sum mismatch:", len(bad))
for r in rows[:8]:
    print(f"  {r['track']:8s} pos {r['pos']:2d} gap {r['gap']:7.2f} sum {r['sum']:7.2f} residual {r['res']:6.2f}")
import statistics
print("residual share (mean abs): %.2f" % statistics.mean([abs(r["res"]) / max(1, abs(r["gap"])) for r in rows]))
