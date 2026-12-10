#!/usr/bin/env python3
"""v1.4 A/B: same head-to-head, with the built file chosen by PWURL.
0 / 1 / 2-stop head-to-head: every track, several seeds, same car.
Each plan keeps its own plan (no reactionary stops); the bot only uses the
radio calls (push when stuck behind someone on healthy tyres, save when worn)."""
import sys, os, json, statistics
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

SEEDS = int(os.environ.get("SEEDS", "4"))
URL = os.environ.get("PWURL", "")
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
  const out = { races: [], tracks: {} };
  const plans = [
    {tag:'zero', st:{engine:'save', tyre:'H', aero:'mid', fuel:'full', pit:'zero'}, push:1, parts:['e1','t3','a1','c1']},
    {tag:'one',  st:{engine:'normal', tyre:(arg.oneTyre||'M'), aero:'mid', fuel:(arg.oneFuel||'full'), pit:'one'}, push:2, parts:['e1','t1','a1','c1']},
    {tag:'two',  st:{engine:'normal', tyre:'S', aero:'mid', fuel:'full', pit:'two'}, push:3, parts:['e1','t1','a1','c1']}
  ];
  for (const tr of TRACKS) {
    const trow = { track: tr.id, wear: tr.wear, len: tr.len, laps: lapsFor(tr), res: {} };
    for (const pl of plans) trow.res[pl.tag] = [];
    for (const sd of arg.seeds) {
      for (const pl of plans) {
        newSeason({seed: 4242, chassis:'coupe', driver:'han', season:1});
        const run = APP.run;
        run.tracks[0] = tr.id;
        run.own = ['e1','t1','a1','c1','t3','t5','a3'];
        run.parts = ['e1','t3','a1','c1'];
        const R = startRace(Object.assign({}, pl.st), {track: tr, seed: 1000 + sd*131});
        R.call.push = pl.push; R.call.save = 1;
        if (pl.tag === 'two' && arg.twoPlan) R.plan.laps = [Math.round(R.laps*arg.twoPlan[0]), Math.round(R.laps*arg.twoPlan[1])];
        let n=0;
        while (R.phase !== 'done' && n < 120000) {
          stepRace(R, 0.05); n++;
          const p = R.player;
          // a safety car is the cheap stop: take it if a stop is coming anyway
          if (R.sc.active && p.pitT <= 0 && !p.pitRequest && p.pitCount < (pl.st.pit === 'two' ? 2 : 1)
              && p.lap >= 1 && p.lap < R.laps - 2) {
            p.pitRequest = true; callPit();
          }
          if (p.pitT <= 0 && R.call.push > 0 && p.mode !== 'attack' && p.lap < R.laps - 1 && p.wear < 0.50) {
            const ah = findAhead(R, p, 22);
            if ((ah || p.lap >= Math.floor(R.laps * 0.75)) && !R.sc.active) callMode('attack');
          }
          if (p.pitT <= 0 && R.call.save > 0 && p.wear > 0.78 && p.mode !== 'save') callMode('save');
        }
        const res = R.result;
        const row = {seed: sd, pos: res.dnf ? 11 : res.pos, dnf: !!res.dnf,
          time: R.player.finished ? +R.player.finishTime.toFixed(2) : null,
          pit: R.player.pitCount, wear: +R.player.wear.toFixed(2), dmg: Math.round(R.player.dmg),
          sc: R.stats.sc > 0, overtakes: R.overtakes, grid: R.gridPos, reps: R.player.repairs, dmgEnd: Math.round(R.player.dmg)};
        trow.res[pl.tag].push(row);
        out.races.push({track: tr.id, plan: pl.tag, ...row});
      }
    }
    out.tracks[tr.id] = trow;
  }
  return out;
}
"""
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 1)
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    open_game(pg, URL or None)
    pg.wait_for_timeout(200)
    data = pg.evaluate(JS, {"ov": json.loads(OVERRIDE), "seeds": list(range(SEEDS)), "twoPlan": json.loads(os.environ.get("TWOPLAN","null")), "oneTyre": os.environ.get("ONETYRE","M"), "oneFuel": os.environ.get("ONEFUEL","full")})
    b.close()
print("errors:", errs[:3])
tags = ["zero", "one", "two"]
print("%-9s %5s %3s | %s" % ("track", "wear", "laps", "  ".join("%-18s" % t for t in tags)))
for tid, t in data["tracks"].items():
    cells = []
    for tag in tags:
        rs = t["res"][tag]
        ps = [r["pos"] for r in rs]
        dn = sum(1 for r in rs if r["dnf"])
        cells.append("%-18s" % ("P%.1f w%d d%d rp%.1f" % (statistics.mean(ps), ps.count(1), dn,
                                                           statistics.mean([r["reps"] for r in rs]))))
    print("%-9s %5.2f %3d | %s" % (tid, t["wear"], t["laps"], "  ".join(cells)))
print()
for tag in tags:
    ps = [r["pos"] for r in data["races"] if r["plan"] == tag]
    dnf = sum(1 for r in data["races"] if r["plan"] == tag and r["dnf"])
    tm = [r["time"] for r in data["races"] if r["plan"] == tag and r["time"]]
    print("%-5s mean %.2f  wins %2d/%d  dnf %d  podium %.0f%%  time %.0f" % (
        tag, statistics.mean(ps), ps.count(1), len(ps), dnf,
        100 * sum(1 for x in ps if x <= 3) / len(ps), statistics.mean(tm)))
