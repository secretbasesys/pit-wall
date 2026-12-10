#!/usr/bin/env python3
"""v1.4: retirement rate over many independent races (not season chains, where
one bad seed colours a whole block). Same 240 races for any build via PWURL."""
import sys, os, json, statistics
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

N = int(os.environ.get("N", "240"))
URL = os.environ.get("PWURL") or None

JS = r"""
(n) => {
  const out = { races: [] };
  function pick(track) {
    const st = { engine: 'normal', tyre: 'M', aero: track.overtake < 0.7 ? 'high' : 'mid', fuel: 'mid', pit: track.wear >= 1.12 ? 'two' : 'one' };
    if (track.wear < 0.9 && track.len > 3800) st.tyre = 'S';
    return st;
  }
  for (let i = 0; i < n; i++) {
    APP.meta.trophies = 0;
    newSeason({ seed: 6000 + i * 13, chassis: ['coupe', 'cigar', 'junior'][i % 3], driver: 'han', season: 1 });
    const run = APP.run;
    const track = TRACKS[i % TRACKS.length];
    run.tracks[0] = track.id;
    const R = startRace(pick(track), { track: track, seed: 5000 + i * 37 });
    let k = 0;
    while (R.phase !== 'done' && k < 90000) { stepRace(R, 0.05); k++; }
    const res = R.result;
    out.races.push({ track: track.id, pos: res.dnf ? 11 : res.pos, dnf: res.dnf ? res.dnf.reason : null,
      dmg: Math.round(res.dmg || 0), lap: res.dnf ? res.dnf.lap : null, setup: R.setup.pit });
  }
  return out;
}
"""

with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 1)
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    open_game(pg, URL)
    pg.wait_for_timeout(200)
    data = pg.evaluate(JS, N)
    b.close()
if errs:
    print("errors:", errs[:2])
races = data["races"]
dnf = [r for r in races if r["dnf"]]
pos = [r["pos"] for r in races]
by = {}
for r in dnf:
    by[r["dnf"]] = by.get(r["dnf"], 0) + 1
print("races %d | DNF %d (%.1f%%) | %s" % (len(races), len(dnf), 100 * len(dnf) / len(races), by))
print("avg pos %.2f | podium %.0f%% | by plan %s" % (
    statistics.mean(pos), 100 * sum(1 for x in pos if x <= 3) / len(pos),
    {k: sum(1 for r in races if r["setup"] == k) for k in ("zero", "one", "two")}))
print("dnf by track:", {t: sum(1 for r in dnf if r["track"] == t) for t in sorted(set(r["track"] for r in dnf))})
