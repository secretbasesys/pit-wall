#!/usr/bin/env python3
"""v1.2 decomposition: rows must sum to the gap and the unnamed leftover must shrink.

Reports the residual share (|unexplained| / |gap|) after the traffic, safety-car,
draft and mistake ledgers are taken out.
"""
import sys, os, statistics
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

N = int(os.environ.get("N", 40))

JS = r"""
(n) => {
  const out = [];
  const setups = [
    {engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit:'one'},
    {engine:'attack',tyre:'S',aero:'low',fuel:'light',pit:'two'},
    {engine:'save',tyre:'H',aero:'high',fuel:'full',pit:'one'},
    {engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit:'zero'}
  ];
  for (let i=0;i<n;i++){
    const chs = CHASSIS.filter(c=>APP.meta.chassis[c.id]);
    const drs = DRIVERS.filter(d=>APP.meta.drivers[d.id]);
    newSeason({seed: 8000+i*37, chassis: chs[i%chs.length].id, driver: drs[(i*3)%drs.length].id, season:1+(i%3)});
    const run = APP.run;
    const track = trackById(run.tracks[run.round]);
    let st = Object.assign({}, setups[i % setups.length]);
    if (st.pit === 'zero' && !zeroPitAllowed(run)) st.pit = 'one';
    const R = startRace(st);
    let k=0; while(R.phase!=='done'&&k<90000){stepRace(R,0.05);k++;}
    const a = analyzeRace(R);
    if(!a) continue;
    const sum = a.rows.reduce((s,r)=>s+r.v,0);
    out.push({track:track.id, pos:R.result.pos, gap:+a.gap.toFixed(3), sum:+sum.toFixed(3),
      diff:+(sum-a.gap).toFixed(4), resid:a.resid, share:a.residShare,
      rows:a.rows.map(r=>+r.v.toFixed(2)), lanes:a.measured,
      sc:R.stats.sc, sp:R.stats.spins, mk:R.stats.mistakes||0, ch:R.stats.chokes||0});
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
    rows = pg.evaluate(JS, N)
    b.close()

print("errors:", errs[:3])
bad = [r for r in rows if abs(r["diff"]) > 0.02]
print("races:", len(rows), "| rows-sum mismatch:", len(bad))
shares = [r["share"] for r in rows]
absres = [abs(r["resid"]) for r in rows]
print("residual share: median %.3f  p90 %.3f  mean %.3f" % (
    statistics.median(shares), sorted(shares)[min(len(shares)-1, int(len(shares)*0.9))], statistics.mean(shares)))
print("residual abs:   median %.2fs  max %.2fs" % (statistics.median(absres), max(absres)))
names = ["차량", "마모", "노면", "손상", "작전", "연료", "피트", "교통", "실수"]
for i, nm in enumerate(names):
    print("  %-4s mean %+6.2fs  |mean| %5.2fs" % (nm, statistics.mean([r["rows"][i] for r in rows]),
                                                   statistics.mean([abs(r["rows"][i]) for r in rows])))
close = [r for r in rows if abs(r["gap"]) < 3]
if close:
    print("close races (%d): |교통| %.2f |실수| %.2f |max row| %.2f" % (
        len(close), statistics.mean([abs(r["rows"][7]) for r in close]),
        statistics.mean([abs(r["rows"][8]) for r in close]),
        statistics.mean([max(abs(x) for x in r["rows"]) for r in close])))
print("gaps: median %.2f p90 %.2f" % (statistics.median([abs(r["gap"]) for r in rows]),
                                      sorted(abs(r["gap"]) for r in rows)[int(len(rows)*0.9)]))
print("SC races %d/%d | spins %.2f/race | mistakes %.2f | chokes %.2f" % (
    sum(1 for r in rows if r["sc"]), len(rows),
    statistics.mean([r["sp"] for r in rows]), statistics.mean([r["mk"] for r in rows]),
    statistics.mean([r["ch"] for r in rows])))
worst = sorted(rows, key=lambda r: -abs(r["resid"]))[:5]
for r in worst:
    print("  worst %-8s gap %7.2f resid %+6.2f share %.2f lanes %s" % (
        r["track"], r["gap"], r["resid"], r["share"], r["lanes"]))
