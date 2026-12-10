#!/usr/bin/env python3
"""Balance bot: run many seasons headlessly and report distributions."""
import sys, os, json, statistics
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

SEASONS = int(os.environ.get("SEASONS", 12))

JS = r"""
(seasons) => {
  const out = { races: [], seasons: [], gaps: [], residual: [], dnf: 0 };
  function pickSetup(track, run) {
    // what a player learns after a few races: softs when the tyres last,
    // two stops when the track eats them, a light tank to save a stop
    const st = { engine: 'normal', tyre: 'M', aero: 'mid', fuel: 'mid', pit: 'one' };
    if (track.wear >= 1.05) { st.pit = 'two'; st.tyre = 'S'; st.fuel = 'light'; }
    else if (track.wear < 0.95 && zeroPitAllowed(run)) { st.pit = 'zero'; st.tyre = 'H'; st.fuel = 'mid'; }
    else { st.pit = 'one'; st.tyre = 'M'; st.fuel = 'mid'; }
    if (track.overtake < 0.7) st.aero = 'high';
    return st;
  }
  for (let s = 0; s < seasons; s++) {
    APP.meta.trophies = 0;
    const chs = CHASSIS.filter(c => APP.meta.chassis[c.id]);
    const drs = DRIVERS.filter(d => APP.meta.drivers[d.id]);
    const pickC = chs[s % chs.length], pickD = drs[s % drs.length];
    newSeason({ seed: 1234 + s * 77, chassis: pickC.id, driver: pickD.id, season: 1 });
    const run = APP.run;
    let season = { pos: [], pts: 0, passed: true, round: 0 };
    for (let r = 0; r < 8; r++) {
      const track = trackById(run.tracks[run.round]);
      const st = pickSetup(track, run);
      const R = startRace(st);
      let n = 0;
      const lim = st.pit === 'two' ? 3 : 2;
      R.call.push = lim; R.call.save = 2;
      while (R.phase !== 'done' && n < 90000) {
        stepRace(R, 0.05); n++;
        const p = R.player;
        if (p.pitT <= 0 && R.call.push > 0 && p.mode !== 'attack' && p.lap < R.laps - 1 && p.wear < 0.5) {
          const ah = findAhead(R, p, 22);
          if ((ah || p.lap >= Math.floor(R.laps * 0.75)) && !R.sc.active) callMode('attack');
        }
        if (p.pitT <= 0 && R.call.save > 0 && p.wear > 0.75 && p.mode !== 'save') callMode('save');
      }
      const res = R.result;
      const pos = res.dnf ? 10 : res.pos;
      const out2 = finishRunRound(R);
      if (res.dnf) out.dnf++;
      season.pos.push(pos);
      season.pts = run.points;
      if (run.round >= 8) break;
      const an = analyzeRace(R);
      if (an) {
        const sum = an.rows.reduce((a, b) => a + Math.abs(b.v), 0);
        out.gaps.push(Math.abs(an.gap));
        out.residual.push(Math.abs(an.rows[an.rows.length - 1].v) / Math.max(1, Math.abs(an.gap)));
      }
      out.races.push({ track: track.id, pos, pts: run.points, time: R.player.finished ? Math.round(R.player.finishTime) : null,
                       laps: R.laps, pit: R.player.pitCount, grid: R.gridPos, overtakes: R.overtakes });
      // rewards
      const ro = R.rng;
      const offers = partOffers(ro, run.round + 1).filter(p => !run.parts.includes(p.id) && p.rar > 0)
        .sort((a, b) => b.rar - a.rar);
      if (offers.length) applyPart(offers[0]);
      if (isCutFailed()) { season.passed = false; break; }
      season.round = run.round;
    }
    out.seasons.push(season);
  }
  return out;
}
"""

with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 1)
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    open_game(pg, os.environ.get("URL"))
    pg.wait_for_timeout(400)
    data = pg.evaluate(JS, SEASONS)
    print("errors:", errs[:3])
    b.close()

races = data["races"]
pos = [r["pos"] for r in races]
print("races:", len(races), "DNF:", data["dnf"])
hist = {}
for v in pos:
    hist[v] = hist.get(v, 0) + 1
print("position hist:", dict(sorted(hist.items())))
print("avg pos: %.2f  win%%: %.1f  podium%%: %.1f  points%%: %.1f" % (
    statistics.mean(pos), 100 * pos.count(1) / len(pos),
    100 * sum(1 for x in pos if x <= 3) / len(pos),
    100 * sum(1 for x in pos if x <= 10) / len(pos)))
print("gaps: median %.2fs  p90 %.2fs" % (statistics.median(data["gaps"]), sorted(data["gaps"])[int(len(data["gaps"]) * 0.9)]))
print("residual share: median %.2f  p90 %.2f" % (statistics.median(data["residual"]), sorted(data["residual"])[int(len(data["residual"]) * 0.9)]))
seasons = data["seasons"]
print("season pass: %d/%d" % (sum(1 for s in seasons if s["passed"]), len(seasons)))
print("season final pts:", [s["pts"] for s in seasons])
print("finish lengths (sim s):", statistics.mean([r["time"] for r in races if r["time"]]))
print("laps:", sorted(set((r["laps"]) for r in races)))
print("overtakes/race:", statistics.mean([r["overtakes"] for r in races]))
print("pit/race:", statistics.mean([r["pit"] for r in races]))
