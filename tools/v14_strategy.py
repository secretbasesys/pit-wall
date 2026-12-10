#!/usr/bin/env python3
"""v1.4: the three real packages head-to-head (soft+light+refuel two-stop etc.).

zero  = 하드 + 가득 + 연비 엔진, 피트 없음 (부품 3종으로 열린다)
one   = 미디엄 + 가득 + 표준, 1정지
two   = 소프트 + 가볍게 + 표준, 피트마다 연료 보급 (2정지)
"""
import sys, os, json, statistics
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

SEEDS = int(os.environ.get("SEEDS", "6"))
URL = os.environ.get("PWURL") or None

JS = r"""
(arg) => {
  const out = { races: [], tracks: {} };
  const plans = [
    { tag: 'zero', st: { engine: 'save', tyre: 'H', aero: 'mid', fuel: 'full', pit: 'zero' }, push: 1, parts: ['e1','t3','a1','c1'] },
    { tag: 'one',  st: { engine: 'normal', tyre: 'M', aero: 'mid', fuel: 'mid', pit: 'one' }, push: 2, parts: ['e1','t1','a1','c1'] },
    { tag: 'two',  st: { engine: 'normal', tyre: 'S', aero: 'mid', fuel: 'light', pit: 'two' }, push: 3, parts: ['e1','t1','a1','c1'] }
  ];
  for (const tr of TRACKS) {
    const trow = { track: tr.id, wear: tr.wear, len: tr.len, laps: lapsFor(tr), res: {} };
    for (const pl of plans) trow.res[pl.tag] = [];
    for (const sd of arg.seeds) {
      for (const pl of plans) {
        newSeason({ seed: 4242, chassis: 'coupe', driver: 'han', season: 1 });
        const run = APP.run;
        run.tracks[0] = tr.id;
        run.own = ['e1','t1','a1','c1','t3','t5','a3'];
        run.parts = pl.parts;
        const R = startRace(Object.assign({}, pl.st), { track: tr, seed: 1000 + sd * 131 });
        R.call.push = pl.push; R.call.save = 1;
        let n = 0, lean = 0;
        while (R.phase !== 'done' && n < 120000) {
          stepRace(R, 0.05); n++;
          if (R.player.lean) lean++;
          const p = R.player;
          if (R.sc.active && p.pitT <= 0 && !p.pitRequest && p.pitCount < (pl.st.pit === 'two' ? 2 : 1)
              && p.lap >= 1 && p.lap < R.laps - 2 && R.plan.done < R.plan.laps.length) {
            p.pitRequest = true; callPit();
          }
          if (p.pitT <= 0 && R.call.push > 0 && p.mode !== 'attack' && p.lap < R.laps - 1 && p.wear < 0.50) {
            const ah = findAhead(R, p, 22);
            if ((ah || p.lap >= Math.floor(R.laps * 0.75)) && !R.sc.active) callMode('attack');
          }
          if (p.pitT <= 0 && R.call.save > 0 && p.wear > 0.78 && p.mode !== 'save') callMode('save');
        }
        const res = R.result;
        trow.res[pl.tag].push({ seed: sd, pos: res.dnf ? 11 : res.pos, dnf: !!res.dnf,
          time: R.player.finished ? +R.player.finishTime.toFixed(2) : null,
          pit: R.player.pitCount, wear: +R.player.wear.toFixed(2), dmg: Math.round(R.player.dmg),
          sc: R.stats.sc > 0, rain: R.stats.rain, lean, fuelEnd: +R.player.fuel.toFixed(2) });
      }
    }
    out.tracks[tr.id] = trow;
  }
  for (const tr of Object.values(out.tracks)) for (const [tag, rows] of Object.entries(tr.res))
    for (const r of rows) out.races.push(Object.assign({ track: tr.track, plan: tag }, r));
  return out;
}
"""

with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 1)
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    open_game(pg, URL)
    pg.wait_for_timeout(200)
    data = pg.evaluate(JS, {"seeds": list(range(SEEDS))})
    b.close()
if errs:
    print("errors:", errs[:3])
tags = ["zero", "one", "two"]
print("%-9s %5s %3s | %s" % ("track", "wear", "laps", "  ".join("%-20s" % t for t in tags)))
for tid, t in data["tracks"].items():
    cells = []
    for tag in tags:
        rs = t["res"][tag]
        ps = [r["pos"] for r in rs]
        cells.append("%-20s" % ("P%.1f w%d d%d" % (statistics.mean(ps), ps.count(1), sum(1 for r in rs if r["dnf"]))))
    print("%-9s %5.2f %3d | %s" % (tid, t["wear"], t["laps"], "  ".join(cells)))
print()
for tag in tags:
    rs = [r for r in data["races"] if r["plan"] == tag]
    ps = [r["pos"] for r in rs]
    tm = [r["time"] for r in rs if r["time"]]
    print("%-5s mean %.2f  wins %2d/%d  podium %3.0f%%  dnf %d  lean %d  time %.0f" % (
        tag, statistics.mean(ps), ps.count(1), len(ps),
        100 * sum(1 for x in ps if x <= 3) / len(ps), sum(1 for r in rs if r["dnf"]),
        sum(1 for r in rs if r["lean"] > 0), statistics.mean(tm)))
# where did the two-stop win when it rained or the safety car came out?
print("\ntwo-stop races with rain/SC:")
for r in data["races"]:
    if r["plan"] == "two" and (r["rain"] or r["sc"]):
        print("  %-9s seed%-2d P%-2d %s%s" % (r["track"], r["seed"], r["pos"],
                                             "rain " if r["rain"] else "", "SC" if r["sc"] else ""))
