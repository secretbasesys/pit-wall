#!/usr/bin/env python3
"""tyre curve probe: lap time vs wear for each compound, on each track,
for the base coupe/han car. Shows how much a fresh tyre is really worth."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

JS = r"""
() => {
  const out = [];
  for (const tr of TRACKS) {
    const T = buildTrack(tr);
    newSeason({seed: 4242, chassis:'coupe', driver:'han', season:1});
    const spec = playerSpecOf(APP.run);
    const corner = T.def.corner || 1;
    const row = {track: tr.id, wear: tr.wear, laps: lapsFor(tr), comp: {}};
    for (const comp of ['S','M','H']) {
      const wr = spec.wearRate * tr.wear * TIRE[comp].wear;
      const laps = [];
      let wear = 0;
      for (let i=1;i<=12;i++){
        wear += wr;
        const t = lapTime(T, spec.vmax, spec.mu*corner*gripOf(comp,0,spec.wet)*gripWear(wear));
        laps.push({i, wear:+wear.toFixed(2), t:+t.toFixed(2)});
      }
      row.comp[comp] = {perLap:+wr.toFixed(3), laps};
    }
    out.push(row);
  }
  return out;
}
"""
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 1)
    open_game(pg)
    rows = pg.evaluate(JS)
    b.close()
for r in rows:
    print("== %s wear%.2f laps%d" % (r["track"], r["wear"], r["laps"]), {c: r["comp"][c]["perLap"] for c in r["comp"]})
    for c in ['S','M','H']:
        print("  %s" % c, " ".join("w%.2f:%5.2f" % (x["wear"], x["t"]) for x in r["comp"][c]["laps"][:10]))
