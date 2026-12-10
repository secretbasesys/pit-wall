#!/usr/bin/env python3
"""v1.4 A/B season bot (URL chosen by PWURL).
v1.1 diagnostics: cut curve, weather, damage, safety car, decomposition."""
import sys, os, json, statistics
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *
URL = os.environ.get("PWURL") or None

SEASONS = int(os.environ.get("SEASONS", 10))

JS = r"""
(seasons) => {
  const out = { races: [], seasons: [], dnf: [], sc: [], weather: [], dmg: [], resid: [], flips: [], rest: [], gap: [], spon: 0 };
  function pickSetup(track, run) {
    const tgt = targetFor(run);
    const wearNeed = track.wear > 1.15 ? 'two' : 'one';
    const st = { engine: 'normal', tyre: track.wear > 1.15 ? 'M' : 'M', aero: 'mid', fuel: 'mid', pit: wearNeed };
    if (track.overtake < 0.7) st.aero = 'high';
    if (track.wear < 0.9 && track.len > 3800) st.tyre = 'S';
    // a competent human reads the weather
    const wx = previewWeather(run, track, lapsFor(track));
    if (wx.rainStart != null && wx.rainStart <= 2) { st.tyre = 'I'; st.pit = 'one'; }
    else if (wx.rainStart != null) { st.tyre = 'M'; st.pit = 'one'; }
    return st;
  }
  for (let s = 0; s < seasons; s++) {
    APP.meta.trophies = 0;
    const chs = CHASSIS.filter(c => APP.meta.chassis[c.id]);
    const drs = DRIVERS.filter(d => APP.meta.drivers[d.id]);
    const pickC = chs[s % chs.length], pickD = drs[s % drs.length];
    newSeason({ seed: 1234 + s * 77, chassis: pickC.id, driver: pickD.id, season: 1 });
    const run = APP.run;
    let season = { pos: [], pts: 0, passed: true, round: 0, money: 0, sponsor: 0 };
    for (let r = 0; r < 8; r++) {
      const track = trackById(run.tracks[run.round]);
      const st = pickSetup(track, run);
      const R = startRace(st);
      let n = 0;
      while (R.phase !== 'done' && n < 60000) { stepRace(R, 0.05); n++; }
      const res = R.result;
      if (!res) break;
      const pos = res.dnf ? 10 : res.pos;
      const an = analyzeRace(R);
      if (an) {
        const sum = an.rows.reduce((a, b) => a + b.v, 0);
        out.resid.push(Math.abs(sum - an.gap));
        out.rest.push(Math.abs(an.rows[an.rows.length - 1].v) / Math.max(1, Math.abs(an.gap)));
        out.gap.push(Math.abs(an.gap));
      }
      const outR = finishRunRound(R);
      if (outR && outR.sponsorOut) out.spon += outR.sponsorOut.ok ? 1 : 0;
      out.races.push({ s: s, track: track.id, pos, dnf: !!res.dnf, grid: R.gridPos, pts: run.points,
                       sc: R.stats.sc, flips: R.stats.flips, spins: R.stats.spins, contacts: R.stats.contact,
                       rivalDnf: R.stats.rivalDnf, dmg: Math.round(R.player.dmg), scPits: R.stats.scPits,
                       rain: R.stats.rain, wet: +R.weather.wet.toFixed(2), wetLaps: R.player.laps.filter(l=>l.wet>0.15).length,
                       wetPit: R.player.laps.length, laps: R.laps, pit: R.player.pitCount,
                       cut: outR.cutNote ? (outR.cutNote.early ? 1 : 2) : 0, money: run.money });
      if (res.dnf) out.dnf.push({ track: track.id, reason: res.dnf.reason, dmg: Math.round(res.dmg || 0), grid: R.gridPos });
      if (R.stats.sc) out.sc.push({ sc: R.stats.sc, flips: R.stats.flips, scPits: R.stats.scPits });
      if (R.stats.rain) out.weather.push({ track: track.id, wet: +R.weather.wet.toFixed(2), type: R.weather.type,
        start: R.weather.rainStart, end: R.weather.rainEnd, wetLaps: R.player.laps.filter(l => l.wet > 0.15).length,
        comp: R.player.tyre.comp, pit: R.player.pitCount, wetPits: R.stats.wetPits });
      // rewards
      const offers = partOffers(mulberry32(9000 + s * 31 + r), run.round).filter(p => !(run.own||[]).includes(p.id));
      // a competent manager picks the part that makes the car quicker
      const score = (p) => ((p.mod.power||0) + (p.mod.aero||0) * 1.2 + (p.mod.chassis||0) * 0.4);
      if (offers.length && r < 7) applyPart(offers.slice().sort((a,b)=>score(b)-score(a))[0]);
      // sponsor behaviour: always take the first offer (bot)
      const sp = sponsorOffers(run)[0];
      if (sp && !run.sponsor) signSponsor(sp.id);
      if (isCutFailed()) { season.passed = false; break; }
      season.round = run.round;
      season.money = run.money;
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
    open_game(pg, URL)
    pg.wait_for_timeout(400)
    data = pg.evaluate(JS, SEASONS)
    b.close()

print("errors:", errs[:3])
races = data["races"]
pos = [r["pos"] for r in races]
print("races:", len(races), "| player DNF:", len(data["dnf"]), data["dnf"][:6])
hist = {}
for v in pos: hist[v] = hist.get(v, 0) + 1
print("position hist:", dict(sorted(hist.items())))
print("avg pos %.2f | win %.1f%% | podium %.1f%%" % (statistics.mean(pos), 100*pos.count(1)/len(pos), 100*sum(1 for x in pos if x <= 3)/len(pos)))
seasons = data["seasons"]
print("season pass: %d/%d" % (sum(1 for s in seasons if s["passed"]), len(seasons)), [s["pts"] for s in seasons])
print("cut penalties:", sum(1 for r in races if r["cut"] == 1), "| cut kills:", sum(1 for r in races if r["cut"] == 2))
print("SC races: %d/%d | SC events %d | SC pits %d | flips %d" % (
    len(data["sc"]), len(races), sum(x["sc"] for x in data["sc"]), sum(x["scPits"] for x in data["sc"]), sum(x["flips"] for x in data["sc"])))
print("rain races:", len(data["weather"]), "| sample:", data["weather"][:4])
print("tracks:", sorted(set(r["track"] for r in races)))
print("spins/race %.2f | contacts/race %.2f | rival DNF/race %.2f | dmg avg %.1f max %d" % (
    statistics.mean([r["spins"] for r in races]), statistics.mean([r["contacts"] for r in races]),
    statistics.mean([r["rivalDnf"] for r in races]), statistics.mean([r["dmg"] for r in races]), max(r["dmg"] for r in races)))
print("decomposition residual: median %.3f max %.3f" % (statistics.median(data["resid"]), max(data["resid"])))
print("rest row share of gap: median %.2f p90 %.2f | gaps median %.1f" % (
    statistics.median(data["rest"]), sorted(data["rest"])[int(len(data["rest"])*0.9)], statistics.median(data["gap"])))
print("sponsor goals met:", data["spon"], "/", len(races))
print("season money:", [s["money"] for s in seasons])
# per-season race sequence
for i, s in enumerate(seasons):
    seq = ["%s:P%d%s%s" % (r["track"][:4], r["pos"], "x" if r["dnf"] else "", "!" if r["cut"] else "") for r in races if r["s"] == i]
    print(" s%d %s pts=%d passed=%s money=%d" % (i, " ".join(seq), s["pts"], s["passed"], s["money"]))
print("rest-row share of gap:")

