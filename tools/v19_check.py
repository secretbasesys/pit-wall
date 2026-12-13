#!/usr/bin/env python3
"""v1.9 checks: the wind on the map, the tightened fight rule, the GP card.

  * condFor → wind vector: deterministic, and the four winds really point
    four different ways anchored to the main straight;
  * battles: every counted fight is >= 4 s, got wheel to wheel, n = w + l,
    and a race no longer stacks up a dozen of them;
  * the map reports what it is drawing (flags, wind, hot/cold, wet, strips);
  * nine-row analysis still adds up to the gap.

run:  python3 tools/v19_check.py
"""
import sys, os, json, statistics
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

JS_LOGIC = r"""
() => {
  const out = { winds: {}, cond: [], races: [], errs: [] };
  /* --- the wind as a vector: one per kind, anchored to the start line --- */
  const T = buildTrack(TRACKS[0]);
  const mk = (wind, kph) => ({ surf: 30, wind, kph, wearMul: 1, vmaxMul: 1, muMul: 1,
    fuelMul: 1, draftAdd: 0, spinMul: 1 });
  ['calm', 'head', 'tail', 'cross'].forEach(k => {
    const w = windVecOf(mk(k, k === 'calm' ? 0 : 14), T);
    out.winds[k] = { x: +w.x.toFixed(3), y: +w.y.toFixed(3), kph: w.kph,
      ang: w.ang == null ? null : +w.ang.toFixed(3) };
  });
  /* head and tail are opposite, cross is square to the straight */
  const h = out.winds.head, t = out.winds.tail, c = out.winds.cross;
  const dot = (a, b) => a.x * b.x + a.y * b.y;
  if (Math.abs(dot(h, t) + 1) > 0.01) out.errs.push('head/tail not opposite ' + JSON.stringify(out.winds));
  if (Math.abs(dot(c, h)) > 0.01) out.errs.push('cross not square ' + JSON.stringify(out.winds));
  if (out.winds.calm.ang != null) out.errs.push('calm has an angle');

  /* deterministic, and every real race carries one */
  for (let i = 0; i < 30; i++) {
    const seed = 6100 + i * 43, tr = TRACKS[i % TRACKS.length];
    const a = condFor(seed, tr), b = condFor(seed, tr);
    if (a.wind !== b.wind || a.surf !== b.surf || a.kph !== b.kph) out.errs.push('cond not deterministic ' + seed);
    const w1 = windVecOf(a, buildTrack(tr)), w2 = windVecOf(b, buildTrack(tr));
    if (w1.x !== w2.x || w1.y !== w2.y) out.errs.push('wind not deterministic ' + seed);
    out.cond.push(a.wind);
  }

  /* --- the fight rule: 18 races, every counted fight has to be a real one --- */
  for (let i = 0; i < 18; i++) {
    newSeason({ seed: 9100 + i * 61, chassis: 'coupe', driver: 'han', season: 1 });
    const r2 = APP.run;
    const t2 = trackById(r2.tracks[r2.round]);
    const R = startRace({ engine: 'normal', tyre: 'M', aero: 'mid', fuel: 'mid', pit: 'one' });
    let n = 0;
    while (R.phase !== 'done' && n < 60000) { stepRace(R, 0.05); n++; }
    const bt = R.result.battles;
    if (bt.w + bt.l !== bt.n) out.errs.push('battle sum ' + JSON.stringify(bt));
    (R.battleLog || []).forEach(b => {
      if (b.dur < 4.0) out.errs.push('short fight counted ' + JSON.stringify(b));
    });
    out.races.push({ track: t2.id, pos: R.result.pos, dnf: !!R.result.dnf, battles: bt,
      log: (R.battleLog || []).map(b => b.name + ' ' + b.dur + 's ' + (b.win ? 'W' : 'L') + ' L' + b.lap),
      max: +(R.battleMax || 0).toFixed(1), passes: R.player.passes || 0,
      surf: R.cond.surf, wind: R.cond.wind, wvec: R.wind ? R.wind.kind : null });
  }
  /* --- the nine rows still add up --- */
  out.sumBad = 0;
  for (let i = 0; i < 12; i++) {
    newSeason({ seed: 4400 + i * 17, chassis: 'wedge', driver: 'lia', season: 1 });
    const R = startRace({ engine: 'fast', tyre: 'S', aero: 'low', fuel: 'light', pit: 'two' });
    let n = 0;
    while (R.phase !== 'done' && n < 60000) { stepRace(R, 0.05); n++; }
    const a = analyzeRace(R);
    if (!a) continue;
    const s = a.rows.reduce((x, r) => x + r.v, 0);
    if (Math.abs(s - a.gap) > 0.02) out.sumBad++;
  }
  return out;
}
"""

JS_MAP = r"""
() => {
  const R = APP.race;
  return { vis: R._vis || null, wind: R.wind ? { kind: R.wind.kind, kph: R.wind.kph } : null,
    cond: R.cond || null, zones: (R.T.zones || []).length };
}
"""

with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 2)
    errs = []
    pg.on("pageerror", lambda e: errs.append("page:" + str(e)[:200]))
    pg.on("console", lambda m: errs.append("con:" + m.text[:160]) if m.type == "error" else None)
    open_game(pg)
    res = pg.evaluate(JS_LOGIC)

    # a race on the map, so the draw path runs and reports what it painted
    pg.evaluate("()=>{newSeason({seed:2024, chassis:'coupe', driver:'han', season:1});UI.screenSetup();}")
    pg.wait_for_timeout(400)
    pg.click("[data-act='race-start']")
    pg.wait_for_timeout(1400)
    mp = pg.evaluate(JS_MAP)
    pg.screenshot(path=f"{ROOT}/shots/v19_probe_race.png")
    b.close()

print(json.dumps(res["winds"], ensure_ascii=False))
print("winds seen:", {k: res["cond"].count(k) for k in set(res["cond"])})
print("logic errors:", res["errs"][:6])
print("nine-row mismatch:", res["sumBad"], "/ 12")
rs = res["races"]
cnt = [r["battles"]["n"] for r in rs]
print("fights per race:", cnt)
print("  median %s · mean %.2f · max %s" % (statistics.median(cnt) if cnt else "-",
      statistics.mean(cnt) if cnt else 0, max(cnt) if cnt else 0))
print("w/l:", [(r["battles"]["w"], r["battles"]["l"]) for r in rs])
print("durations:", sorted({b.split()[1] for r in rs for b in r["log"]})[:12])
print("map:", json.dumps(mp, ensure_ascii=False))
print("console errors:", errs[:5])
