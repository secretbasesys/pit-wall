#!/usr/bin/env python3
"""is the no-stop plan a real choice? run each track with 1-stop vs no-stop
using the parts that open it, and compare the finishing position."""
import sys, os, statistics
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

JS = r"""
() => {
  const out = [];
  const setups = [
    {tag:'1stop', st:{engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit:'one'}, own:['t1'], mount:['t1']},
    {tag:'1stop-save', st:{engine:'save',tyre:'M',aero:'mid',fuel:'mid',pit:'one'}, own:['t1'], mount:['t1']},
    {tag:'zero-tyre', st:{engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit:'zero'}, own:['t3'], mount:['t3']},
    {tag:'zero-aero', st:{engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit:'zero'}, own:['a6'], mount:['a6']},
    {tag:'zero-tank', st:{engine:'save',tyre:'M',aero:'mid',fuel:'full',pit:'zero'}, own:['c7'], mount:['c7']},
    {tag:'zero-tank-n', st:{engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit:'zero'}, own:['c7'], mount:['c7']},
    {tag:'2stop', st:{engine:'normal',tyre:'S',aero:'mid',fuel:'mid',pit:'two'}, own:['t1'], mount:['t1']}
  ];
  for (const tr of TRACKS) {
    const row = {track: tr.id, wear: tr.wear, len: tr.len, res: []};
    for (const cfg of setups) {
      newSeason({seed: 4242, chassis:'coupe', driver:'han', season:1});
      const run = APP.run;
      run.tracks[0] = tr.id;
      run.own = ['e1','t1','a1','c1'].concat(cfg.own);
      run.parts = ['e1'].concat(cfg.mount, ['a1','c1']);
      if (!zeroPitAllowed(run) && cfg.st.pit === 'zero') { row.res.push({tag:cfg.tag, pos:null, why:'locked'}); continue; }
      const R = startRace(Object.assign({}, cfg.st), {track: tr});
      let n=0; while (R.phase!=='done' && n<90000) { stepRace(R,0.05); n++; }
      row.res.push({tag:cfg.tag, pos:R.result.dnf?11:R.result.pos, dnf:!!R.result.dnf,
                    time: R.player.finished ? +R.player.finishTime.toFixed(1) : null,
                    pit: R.player.pitCount, wear:+R.player.wear.toFixed(2), dmg:Math.round(R.player.dmg),
                    fuel:+R.player.fuel.toFixed(2)});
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
print("%-9s %5s | %s" % ("track", "wear", "  ".join("%-10s" % t for t in ["1정지", "1정지-연비", "무피트-타이어", "무피트-에어로", "무피트-탱크", "무피트-탱크N", "2정지"])))
for r in rows:
    cells = []
    for x in r["res"]:
        if x.get("why") == "locked": cells.append("  잠김  "); continue
        cells.append("P%-2d%s %5.0f" % (x["pos"], "x" if x["dnf"] else " ", x["time"] or 0))
    print("%-9s %5.2f | %s" % (r["track"], r["wear"], "  ".join("%-10s" % c for c in cells)))
tot = {t: [] for t in ["1stop", "1stop-save", "zero-tyre", "zero-aero", "zero-tank", "zero-tank-n", "2stop"]}
for r in rows:
    for x in r["res"]:
        if x.get("pos") and not x.get("dnf"): tot[x["tag"]].append(x["pos"])
print("\nmean position:", {k: round(statistics.mean(v), 2) for k, v in tot.items() if v})
