#!/usr/bin/env python3
"""player-only pace probe: what does each strategy cost on its own?
No rivals -> no traffic, no SC. Isolates tyres / fuel / pit loss."""
import sys, os, statistics
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

JS = r"""
() => {
  const out = [];
  const setups = [
    {tag:'1-M-mid',  st:{engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit:'one'}},
    {tag:'1-H-full', st:{engine:'normal',tyre:'H',aero:'mid',fuel:'full',pit:'one'}},
    {tag:'1-S-mid',  st:{engine:'normal',tyre:'S',aero:'mid',fuel:'mid',pit:'one'}},
    {tag:'2-S-mid',  st:{engine:'normal',tyre:'S',aero:'mid',fuel:'mid',pit:'two'}},
    {tag:'2-S-light',st:{engine:'save',tyre:'S',aero:'mid',fuel:'light',pit:'two'}},
    {tag:'0-M-save', st:{engine:'save',tyre:'M',aero:'mid',fuel:'light',pit:'zero'}}
  ];
  for (const tr of TRACKS) {
    const row = {track: tr.id, wear: tr.wear, len: tr.len, res: []};
    for (const cfg of setups) {
      newSeason({seed: 4242, chassis:'coupe', driver:'han', season:1});
      const run = APP.run;
      run.tracks[0] = tr.id;
      run.own = ['e1','t1','a1','c1','t3','a6','c7'];
      run.parts = ['e1','t3','a1','c1'];
      if (cfg.st.pit === 'zero' && !zeroPitAllowed(run)) { row.res.push({tag:cfg.tag,why:'locked'}); continue; }
      const R = startRace(Object.assign({}, cfg.st), {track: tr});
      // strip rivals: single-car race
      R.cars = R.cars.filter(c => c.isPlayer);
      R.order = [R.player];
      let n=0; while (R.phase!=='done' && n<120000) { stepRace(R,0.05); n++; }
      const laps = R.player.laps.map(l=>l.t);
      row.res.push({tag:cfg.tag, time: R.player.finished ? +R.player.finishTime.toFixed(2) : null,
        dnf: !!R.player.dnf, pit: R.player.pitCount,
        best: laps.length ? +Math.min(...laps).toFixed(2) : null,
        lap1: laps.length ? +laps[0].toFixed(2) : null,
        lastLap: laps.length ? +laps[laps.length-1].toFixed(2) : null,
        wear: +R.player.wear.toFixed(2), fuel: +R.player.fuel.toFixed(2),
        lapsN: laps.length});
    }
    out.push(row);
  }
  return out;
}
"""
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 1)
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    open_game(pg)
    pg.wait_for_timeout(300)
    rows = pg.evaluate(JS)
    b.close()
print("errors:", errs[:3])
tags = ["1-M-mid", "1-H-full", "1-S-mid", "2-S-mid", "2-S-light", "0-M-save"]
print("%-9s %5s | %s" % ("track", "wear", "  ".join("%-22s" % t for t in tags)))
for r in rows:
    d = {x["tag"]: x for x in r["res"]}
    base = d.get("1-M-mid", {}).get("time") or 0
    cells = []
    for t in tags:
        x = d.get(t)
        if not x or x.get("why") == "locked": cells.append("%-22s" % "잠김"); continue
        dt = (x["time"] - base) if (x["time"] and base) else 0
        cells.append("%-22s" % ("%6.1f (%+5.1f) p%d w%.2f" % (x["time"] or 0, dt, x["pit"], x["wear"])))
    print("%-9s %5.2f | %s" % (r["track"], r["wear"], "  ".join(cells)))
