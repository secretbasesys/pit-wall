#!/usr/bin/env python3
"""pure pace: single car (no rivals), every track, 0/1/2-stop plan.
Same seed weather per track+seed, so the only difference is the plan."""
import sys, os, json, statistics
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

SEEDS = int(os.environ.get("SEEDS", "3"))
OVERRIDE = os.environ.get("OVERRIDE", "{}")

JS = r"""
(arg) => {
  const ov = arg.ov || {};
  if (ov.gripA != null || ov.gripP != null)
    window.gripWear = (w) => 1 - (ov.gripA != null ? ov.gripA : 0.30) * Math.pow(clamp(w,0,1.4), ov.gripP||1.5);
  if (ov.soft) { TIRE.S.dry = ov.soft[0]; TIRE.S.wear = ov.soft[1]; }
  if (ov.med) { TIRE.M.dry = ov.med[0]; TIRE.M.wear = ov.med[1]; }
  if (ov.hard) { TIRE.H.dry = ov.hard[0]; TIRE.H.wear = ov.hard[1]; }
  const cs0 = carSpec;
  window.carSpec = function(ch, parts, dr) {
    const s = cs0(ch, parts, dr);
    if (ov.wearMul != null) s.wearRate *= ov.wearMul;
    if (ov.pitDelta != null) s.pitTime = clamp(s.pitTime + ov.pitDelta, 8, 26);
    return s;
  };
  const plans = [
    {tag:'zero', st:{engine:'save', tyre:'H', aero:'mid', fuel:'full', pit:'zero'}},
    {tag:'one',  st:{engine:'normal', tyre:'M', aero:'mid', fuel:'mid', pit:'one'}},
    {tag:'two',  st:{engine:'normal', tyre:'S', aero:'mid', fuel:(arg.twoFuel||'light'), pit:'two'}}
  ];
  const out = [];
  for (const tr of TRACKS) {
    const row = {track: tr.id, wear: tr.wear, laps: lapsFor(tr), res: {}};
    for (const pl of plans) {
      const ts = [], ws = [];
      for (const sd of arg.seeds) {
        newSeason({seed: 4242, chassis:'coupe', driver:'han', season:1});
        const run = APP.run;
        run.tracks[0] = tr.id;
        run.own = ['e1','t1','a1','c1','t3'];
        run.parts = ['e1','t3','a1','c1'];
        const R = startRace(Object.assign({}, pl.st), {track: tr, seed: 1000 + sd*131});
        R.cars = R.cars.filter(c => c.isPlayer); R.order = [R.player];
        let n=0; while (R.phase!=='done' && n<120000) { stepRace(R,0.05); n++; }
        ts.push(R.player.finished ? R.player.finishTime : null);
        ws.push(+R.player.wear.toFixed(2));
      }
      const ok = ts.filter(x => x != null);
      const mean = a => a.reduce((x,y)=>x+y,0)/Math.max(1,a.length);
      row.res[pl.tag] = {time: ok.length ? +mean(ok).toFixed(1) : null,
                          wear: +mean(ws).toFixed(2), dnf: ts.length - ok.length};
    }
    out.push(row);
  }
  return out;
}
"""
import statistics as st
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 1)
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    open_game(pg)
    data = pg.evaluate(JS, {"ov": json.loads(OVERRIDE), "seeds": list(range(SEEDS)), "twoFuel": os.environ.get("TWOFUEL","light")})
    b.close()
print("errors:", errs[:3])
print("%-9s %5s %3s | %-16s %-16s %-16s | winner" % ("track", "wear", "laps", "zero", "one", "two"))
for r in data:
    best = min((r["res"][t]["time"] or 1e9, t) for t in ["zero","one","two"])[1]
    print("%-9s %5.2f %3d | %-16s %-16s %-16s | %s" % (
        r["track"], r["wear"], r["laps"],
        "%6.1f w%.2f" % (r["res"]["zero"]["time"] or 0, r["res"]["zero"]["wear"]),
        "%6.1f w%.2f" % (r["res"]["one"]["time"] or 0, r["res"]["one"]["wear"]),
        "%6.1f w%.2f" % (r["res"]["two"]["time"] or 0, r["res"]["two"]["wear"]), best))
