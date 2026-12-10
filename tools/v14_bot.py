#!/usr/bin/env python3
"""v1.4 season bot: a competent pit-wall reader across many seasons.

Reports the numbers the v1.4 brief is judged on:
  - player retirement rate (target 5~6%)
  - season pass rate (target >= 70%)
  - fuel dry-outs / lean-mode races (should be 0 unintended)
  - finishing positions
"""
import sys, os, json, statistics
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

SEASONS = int(os.environ.get("SEASONS", "14"))

JS = r"""
(seasons) => {
  const out = { races: [], seasons: [], dry: 0, lean: 0, dnf: [] };
  function pickSetup(track, run) {
    const laps = lapsFor(track);
    const wx = previewWeather(run, track, laps);
    const st = { engine: 'normal', tyre: 'M', aero: 'mid', fuel: 'mid', pit: 'one' };
    if (track.wear >= 1.12) st.pit = 'two';
    if (track.overtake < 0.7) st.aero = 'high';
    else if (track.len > 3800 && track.wear < 1.0) st.aero = 'low';
    if (track.wear < 0.95 && track.len > 3600) st.tyre = 'S';
    if (wx.rainStart != null && wx.rainStart <= 2) st.tyre = 'I';
    return st;
  }
  function drive(R, stopCap) {
    const p = R.player;
    const left = R.laps - p.lap;
    const slick = TIRE[p.tyre.comp].slick;
    const wet = R.weather.wet;
    // weather: the one stop nobody can avoid
    if (p.pitT <= 0 && !p.pitRequest && p.lap < R.laps - 1 && p.pitCount < stopCap + 1) {
      if (slick && wet > 0.30) { p.pitRequest = true; callPit(); }
      else if (!slick && wet < 0.10) { p.pitRequest = true; callPit(); }
    }
    // a safety car is the cheap stop, and damage is worth repairing in it
    if (R.sc.active && p.pitT <= 0 && !p.pitRequest && p.pitCount < stopCap && p.lap >= 1 && p.lap < R.laps - 2
        && (R.plan.done < R.plan.laps.length || p.dmg >= 20)) {
      p.pitRequest = true; callPit();
    }
    // damage only becomes a stop of its own when it is about to end the race
    if (p.pitT <= 0 && !p.pitRequest && p.dmg >= 33 && p.lap < R.laps - 2 && p.pitCount < stopCap + 1) {
      p.pitRequest = true; callPit();
    }
    // tyres gone and a stop still on the card
    if (p.pitT <= 0 && !p.pitRequest && p.wear > 0.88 && p.lap < R.laps - 2 && p.pitCount < stopCap) {
      p.pitRequest = true; callPit();
    }
    if (p.pitT <= 0 && R.call.push > 0 && p.mode !== 'attack' && p.lap < R.laps - 1 && p.wear < 0.40 && !R.sc.active) {
      const ah = findAhead(R, p, 26);
      if (ah && ah.pitT <= 0) callMode('attack');
      else if (p.lap >= Math.floor(R.laps * 0.82)) callMode('attack');
    }
    if (p.pitT <= 0 && R.call.save > 0 && p.mode !== 'save' && (p.wear > 0.78 || fuelRangeLaps(R, p) < left + 0.6)) callMode('save');
  }
  for (let s = 0; s < seasons; s++) {
    APP.meta.trophies = 0;
    const chs = CHASSIS.filter(c => APP.meta.chassis[c.id]);
    const drs = DRIVERS.filter(d => APP.meta.drivers[d.id]);
    newSeason({ seed: 1234 + s * 77, chassis: chs[s % chs.length].id, driver: drs[s % drs.length].id, season: 1 });
    const run = APP.run;
    const season = { pts: 0, passed: true, races: 0 };
    for (let r = 0; r < 8; r++) {
      const track = trackById(run.tracks[run.round]);
      const st = pickSetup(track, run);
      const R = startRace(st);
      const cap = R.setup.pit === 'two' ? 2 : R.setup.pit === 'zero' ? 0 : 1;
      let n = 0, minFuel = R.player.fuel, leanLap = null;
      while (R.phase !== 'done' && n < 90000) {
        stepRace(R, 0.05); n++;
        if (n % 4 === 0) drive(R, cap);
        minFuel = Math.min(minFuel, R.player.fuel);
        if (R.player.lean && leanLap == null) leanLap = R.player.lap;
      }
      const res = R.result;
      if (!res) break;
      out.races.push({ s, track: track.id, pos: res.dnf ? 10 : res.pos, dnf: res.dnf ? res.dnf.reason : null,
        fuel0: +fuelLoadFor(R.setup).toFixed(2), minFuel: +minFuel.toFixed(3), leanLap,
        pits: R.player.pitCount, dmg: Math.round(R.player.dmg), setup: R.setup.pit,
        fix: R.setupFix ? R.setupFix.k : null, grid: R.gridPos });
      if (leanLap != null) out.lean++;
      if (minFuel <= 0.001) out.dry++;
      if (res.dnf) out.dnf.push({ track: track.id, reason: res.dnf.reason, dmg: Math.round(res.dmg || 0), lap: res.dnf.lap });
      finishRunRound(R);
      const offers = partOffers(mulberry32(9000 + s * 31 + r), run.round).filter(p => !(run.own || []).includes(p.id));
      const score = (p) => ((p.mod.power || 0) + (p.mod.aero || 0) * 1.2 + (p.mod.chassis || 0) * 0.4);
      if (offers.length && r < 7) applyPart(offers.slice().sort((a, b) => score(b) - score(a))[0]);
      const sp = sponsorOffers(run)[0];
      if (sp && !run.sponsor) signSponsor(sp.id);
      season.races++;
      if (isCutFailed()) { season.passed = false; break; }
    }
    season.pts = run.points;
    out.seasons.push(season);
  }
  return out;
}
"""

with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 1)
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    open_game(pg)
    pg.wait_for_timeout(300)
    data = pg.evaluate(JS, SEASONS)
    b.close()

if errs:
    print("errors:", errs[:3])
races = data["races"]
pos = [r["pos"] for r in races]
dnf = data["dnf"]
print("races %d | seasons pass %d/%d (%.0f%%) | player DNF %d (%.1f%%)" % (
    len(races), sum(1 for s in data["seasons"] if s["passed"]), len(data["seasons"]),
    100 * sum(1 for s in data["seasons"] if s["passed"]) / len(data["seasons"]),
    len(dnf), 100 * len(dnf) / max(1, len(races))))
print("dnf detail:", dnf)
print("avg pos %.2f | win %.0f%% | podium %.0f%% | dry-outs %d | lean races %d" % (
    statistics.mean(pos), 100 * pos.count(1) / len(pos), 100 * sum(1 for x in pos if x <= 3) / len(pos),
    data["dry"], data["lean"]))
hist = {}
for v in pos:
    hist[v] = hist.get(v, 0) + 1
print("pos hist:", dict(sorted(hist.items())))
print("by plan:", {k: sum(1 for r in races if r["setup"] == k) for k in ("zero", "one", "two")})
print("lean detail:", [r for r in races if r["leanLap"] is not None][:8])
print("season pts:", [s["pts"] for s in data["seasons"]])
