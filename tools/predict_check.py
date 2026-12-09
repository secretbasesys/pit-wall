#!/usr/bin/env python3
"""Is the pre-race prediction meaningful? Compare predicted vs actual position."""
import sys, os, json, statistics
from collections import Counter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

JS = r"""
() => {
  const rows=[];
  for (let i=0;i<10;i++){
    newSeason({seed: 900+i*37, chassis:'coupe', driver:'emil', season:1});
    const run=APP.run;
    const track=trackById(run.tracks[0]);
    const setups=[
      {engine:'normal',tyre:'S',aero:'low',fuel:'mid',pit:'one'},
      {engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit:'one'},
      {engine:'normal',tyre:'H',aero:'high',fuel:'mid',pit:'one'},
      {engine:'save',tyre:'H',aero:'high',fuel:'full',pit:'zero'}
    ];
    for (const st of setups){
      const pred=predictedGrid(run,track,st).pos;
      const R=startRace(st); let n=0;
      while(R.phase!=='done'&&n<60000){stepRace(R,0.05);n++;}
      rows.push([track.id, pred, R.result.pos, R.result.dnf?1:0]);
    }
  }
  return rows;
}
"""

with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 1)
    pg.on("pageerror", lambda e: print("ERR", e))
    open_game(pg)
    rows = pg.evaluate(JS)
    b.close()

c = Counter((r[1], r[2]) for r in rows)
for (pr, ac), n in sorted(c.items()):
    print(f"  pred P{pr} -> act P{ac}  x{n}")
preds = [r[1] for r in rows]; acts = [r[2] for r in rows]
print("pred mean %.2f  act mean %.2f" % (statistics.mean(preds), statistics.mean(acts)))
mp, ma = statistics.mean(preds), statistics.mean(acts)
num = sum((a - mp) * (b2 - ma) for a, b2 in zip(preds, acts))
den = (sum((a - mp) ** 2 for a in preds) * sum((b2 - ma) ** 2 for b2 in acts)) ** 0.5
print("corr %.2f" % (num / den if den else 0))
bytrack = {}
for t, pr, ac, d in rows:
    bytrack.setdefault(t, []).append((pr, ac))
for t, v in bytrack.items():
    print(t, v)
