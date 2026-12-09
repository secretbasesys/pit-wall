#!/usr/bin/env python3
"""Why is the pre-race prediction pessimistic? Dump par vs actual per car."""
import sys, os, json, statistics
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

JS = r"""
() => {
  newSeason({seed: 1234, chassis:'coupe', driver:'emil', season:1});
  const run=APP.run;
  const track=trackById(run.tracks[0]);
  const st={engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit:'one'};
  const pred=predictedGrid(run,track,st);
  const R=startRace(st); let n=0;
  while(R.phase!=='done'&&n<60000){stepRace(R,0.05);n++;}
  const T=R.T, corner=T.def.corner||1;
  const rows=R.cars.map(c=>({
    n:c.name, P:c.pos, isP:!!c.isPlayer,
    par:+lapTime(T,c.spec.vmax,c.spec.mu*corner).toFixed(2),
    vmax:+c.spec.vmax.toFixed(1), mu:+c.spec.mu.toFixed(3),
    mean:+(c.laps.reduce((a,b)=>a+b.t,0)/Math.max(1,c.laps.length)).toFixed(2),
    tyre:c.laps.map(l=>l.comp).join(''),
    wear:+(c.wear).toFixed(2), pits:c.pitCount, fin:c.finished, plan:c.plan, pd:c.planDone, ret:c.dnf?1:0
  }));
  return {pred:pred.pos, field:rows, track:track.id, laps:R.laps};
}
"""

with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 1)
    pg.on("pageerror", lambda e: print("ERR", e))
    open_game(pg)
    d = pg.evaluate(JS)
    b.close()
print("track", d["track"], "laps", d["laps"], "pred P", d["pred"])
print("%-14s %-3s %-7s %-6s %-5s %-6s %-6s %s" % ("name", "pos", "par", "vmax", "mu", "mean", "wear", "tyres"))
for r in d["field"]:
    print("%-14s P%-2d %-6s %-5s %-6s %-6s plan=%s pd=%s pit=%s ret=%s %s" % (r["n"], r["P"], r["par"], r["vmax"], r["mean"], r["wear"], r["plan"], r["pd"], r["pits"], r["ret"], r["tyre"]))
