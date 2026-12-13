#!/usr/bin/env python3
"""v2.0 checks: the season rival, the wind kept off the track, the neutral
surface tone, and the grand prix retirement line.

  * every circuit, at every real map size, leaves a wind margin of at least
    8 px outside the track and its pit lane — and no band holds a road point,
    a pit-lane point, a car or a number badge;
  * the season rival is the man directly above the player (or the chaser once
    he leads), never the player, always in the field, and it changes nothing
    about the race result;
  * 26~32℃ now has a readable tarmac tone, compared pixel by pixel against a
    cold and a hot day;
  * the nine-row gap still adds up on 21 races;
  * a grand prix DNF says why the car stopped instead of showing only losses.

run:  python3 tools/v20_check.py
"""
import sys, os, json, statistics
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

JS_GEOM = r"""
([w, h]) => {
  const res = { tracks: 0, bands: 0, minBand: 99, errs: [] };
  TRACKS.forEach(tr => {
    const T = buildTrack(tr);
    const L = trackLayer(T, w, h, 1);
    const b = L.trackBox, gap = L.rw * 0.62 + 9;
    res.tracks++;
    res.bands += (L.windBands || []).length;
    if (!L.windBands || !L.windBands.length) res.errs.push(tr.id + ': no wind margin');
    (L.windBands || []).forEach(r => {
      const thickness = Math.min(r.x1 - r.x0, r.y1 - r.y0);
      res.minBand = Math.min(res.minBand, thickness);
      if (thickness < 8) res.errs.push(tr.id + ': thin band ' + thickness.toFixed(1));
      if (r.x0 < 2 || r.y0 < 2 || r.x1 > w - 2 || r.y1 > h - 2) res.errs.push(tr.id + ': band off canvas');
      const clears = r.x1 <= b.x0 - (gap - 0.6) || r.x0 >= b.x1 + (gap - 0.6) ||
                     r.y1 <= b.y0 - (gap - 0.6) || r.y0 >= b.y1 + (gap - 0.6);
      if (!clears) res.errs.push(tr.id + ': band inside the circuit envelope');
      for (let i = 0; i < T.n; i += 7) {
        const X = L.proj.px(T.x[i]), Y = L.proj.py(T.y[i]);
        if (X > r.x0 - 1 && X < r.x1 + 1 && Y > r.y0 - 1 && Y < r.y1 + 1) {
          res.errs.push(tr.id + ': road point inside a wind band'); break;
        }
      }
      for (let i = 0; i < (L.pit.pts || []).length; i += 5) {
        const q = L.pit.pts[i];
        if (q.X > r.x0 - 1 && q.X < r.x1 + 1 && q.Y > r.y0 - 1 && q.Y < r.y1 + 1) {
          res.errs.push(tr.id + ': pit lane inside a wind band'); break;
        }
      }
      const wide = (r.x1 - r.x0) > (r.y1 - r.y0) * 1.4;
      if (wide && r.y0 < 40 && r.y0 < bannerBand(h) + 2) res.errs.push(tr.id + ': top band under the banner');
    });
  });
  return res;
}
"""

JS_LIVE = r"""
() => {
  const R = APP.race, v = R._vis || {}, rs = v.windRects || [];
  const inside = (x, y) => rs.some(r => x >= r.x0 - 2 && x <= r.x1 + 2 && y >= r.y0 - 2 && y <= r.y1 + 2);
  const cars = R.cars.filter(c => !c.dnf && c._X != null && inside(c._X, c._Y)).map(c => c.name);
  const badges = (R._badgePts || []).filter(q => inside(q[0], q[1]));
  return { vis: v, cars, badges };
}
"""

JS_TONE = r"""
() => {
  const cv = document.getElementById('map');
  const R = APP.race;
  const dpr = APP.dpr || 1;
  const L = trackLayer(R.T, cv.clientWidth, cv.clientHeight, 1);
  const T = R.T;
  /* pick a dry stretch away from every car and outside the boost strips */
  let best = null;
  for (let k = 0; k < 40; k++) {
    const i = Math.floor(T.n * (0.40 + k * 0.014));
    const s = i * T.ds;
    if (zoneAt(T, s)) continue;
    const X = L.proj.px(T.x[i]), Y = L.proj.py(T.y[i]);
    let far = 1e9;
    R.cars.forEach(c => { if (c._X != null) far = Math.min(far, Math.hypot(c._X - X, c._Y - Y)); });
    if (far < 60) continue;
    best = { i, X, Y, far }; break;
  }
  if (!best) return { err: 'no sampling point' };
  const i = best.i;
  const X = L.proj.px(T.x[i]) - T.hy[i] * L.rw * 0.24;
  const Y = L.proj.py(T.y[i]) + T.hx[i] * L.rw * 0.24;
  const wet0 = R.weather.wet;
  R.weather.wet = 0;
  const sample = (surf) => {
    R.cond.surf = surf;
    drawRace(cv, R, performance.now() / 1000, dpr);
    const d = cv.getContext('2d').getImageData(Math.round(X * dpr), Math.round(Y * dpr), 1, 1).data;
    return [d[0], d[1], d[2]];
  };
  const out = { cold: sample(19), neutral: sample(29), neutral2: sample(31), hot: sample(44), warmAlpha: (APP.race._vis || {}).warmAlpha };
  R.weather.wet = wet0;
  return out;
}
"""

JS_RIVAL = r"""
() => {
  const out = { races: [], errs: [], radios: 0, passes: 0 };
  const meName = (run) => (driverById(run.driver) || {}).name;
  for (let s = 0; s < 2; s++) {
    APP.meta.trophies = 0;
    newSeason({ seed: 2000 + s * 97, chassis: 'coupe', driver: 'han', season: 1 });
    const run = APP.run;
    for (let r = 0; r < 8; r++) {
      const pre = seasonRival(run);
      const R = startRace({ engine: 'normal', tyre: 'M', aero: 'mid', fuel: 'mid', pit: 'one' });
      if ((pre && pre.name) !== R.rivalName) out.errs.push('race rival != setup rival ' + JSON.stringify(pre) + ' / ' + R.rivalName);
      let n = 0;
      while (R.phase !== 'done' && n < 90000) { stepRace(R, 0.05); n++; }
      const res = R.result;
      const rv = R.rivalName;
      if (!rv || rv === meName(run)) out.errs.push('bad race rival ' + rv);
      if (!run.rivals.some(x => (driverById(x.driver) || {}).name === rv)) out.errs.push('race rival not in field ' + rv);
      finishRunRound(R);
      const myPts = run.standings.__player || 0;
      const others = run.rivals.map(x => ({ n: (driverById(x.driver) || {}).name, pts: run.standings[(driverById(x.driver) || {}).name] || 0 }));
      const lead = others.every(o => o.pts < myPts);
      let want = null;
      if (lead) {
        const mx = Math.max.apply(null, others.map(o => o.pts));
        want = mx;
      } else {
        const above = others.filter(o => o.pts >= myPts);
        want = Math.min.apply(null, above.map(o => o.pts));
      }
      const got = run.standings[run.rival];
      if (got !== want) out.errs.push('rival not nearest: ' + run.rival + ' ' + got + ' vs ' + want + ' (me ' + myPts + ')');
      if (run.rival === meName(run)) out.errs.push('rival is me after race');
      const line = rivalRaceLine(R, { rival: rv, res: res, pos: res.dnf ? 10 : res.pos, dnf: res.dnf });
      if (!line) out.errs.push('no rival race line');
      else {
        const ro = res.order.find(o => !o.isPlayer && o.name === line.name);
        if (!ro || ro.pos !== line.pos) out.errs.push('rival line pos wrong');
      }
      out.races.push({ rival: rv, passes: R.rivalPasses || 0, lost: R.rivalLost || 0, next: run.rival });
      out.passes += (R.rivalPasses || 0) + (R.rivalLost || 0);
      if ((R.radio || []).some(x => String(x.text).indexOf('라이벌') >= 0)) out.radios++;
      if ((R.rivalPasses || 0) > 0 && !(R.radio || []).some(x => String(x.text).indexOf('라이벌') >= 0))
        out.errs.push('rival pass without a rival radio line');
    }
  }
  return out;
}
"""

JS_AB = r"""
() => {
  const setup = { engine: 'normal', tyre: 'M', aero: 'mid', fuel: 'mid', pit: 'one' };
  const drive = (R) => { let n = 0; while (R.phase !== 'done' && n < 90000) { stepRace(R, 0.05); n++; } return R.result; };
  newSeason({ seed: 5150, chassis: 'coupe', driver: 'han', season: 1 });
  const A = startRace(setup); const a = drive(A);
  newSeason({ seed: 5150, chassis: 'coupe', driver: 'han', season: 1 });
  const B = startRace(setup); B.rivalName = null; const b = drive(B);
  return { posA: a.pos, posB: b.pos, tA: a.time, tB: b.time,
    bA: a.battles, bB: b.battles, pA: a.passes, pB: b.passes };
}
"""

JS_SUM = r"""
() => {
  let bad = 0, n = 0;
  for (let i = 0; i < 21; i++) {
    newSeason({ seed: 4400 + i * 17, chassis: 'wedge', driver: 'lia', season: 1 });
    const R = startRace({ engine: 'normal', tyre: i % 3 === 0 ? 'H' : i % 3 === 1 ? 'S' : 'M', aero: i % 2 ? 'low' : 'high', fuel: i % 2 ? 'light' : 'mid', pit: i % 2 ? 'two' : 'one' });
    let k = 0;
    while (R.phase !== 'done' && k < 90000) { stepRace(R, 0.05); k++; }
    const a = analyzeRace(R);
    if (!a) continue;
    n++;
    const s = a.rows.reduce((x, r) => x + r.v, 0);
    if (Math.abs(s - a.gap) > 0.02) bad++;
  }
  return { bad, n };
}
"""

RAIN_PICK = r"""
() => {
  for (let s = 0; s < 400; s++) {
    const seed = 3000 + s * 13;
    for (let round = 0; round < 8; round++) {
      newSeason({ seed: seed, chassis: 'coupe', driver: 'lia', season: 1 });
      const run = APP.run; run.round = round;
      const tr = trackById(run.tracks[round]);
      const c = condFor((run.seed + round * 7919 + run.season * 131) >>> 0, tr);
      if (c.wind !== 'calm') return { seed, round, wind: c.wind, track: tr.id };
    }
  }
  return null;
}
"""

errs = []
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 2)
    pg.on("pageerror", lambda e: errs.append("page:" + str(e)[:220]))
    pg.on("console", lambda m: errs.append("con:" + m.text[:180]) if m.type == "error" else None)
    open_game(pg)

    # ---- the season rival, at logic level ----
    riv = pg.evaluate(JS_RIVAL)
    print("rival races:", len(riv["races"]), "| rival passes:", riv["passes"],
          "| races with a rival radio line:", riv["radios"])
    print("rival errors:", riv["errs"][:8])
    print("final rivals:", [r["rival"] for r in riv["races"]][-8:])

    # ---- cosmetic only: same seed, with and without a rival ----
    ab = pg.evaluate(JS_AB)
    same = (ab["posA"] == ab["posB"] and (ab["tA"] or 0) == (ab["tB"] or 0)
            and ab["bA"]["n"] == ab["bB"]["n"] and ab["pA"] == ab["pB"])
    print("A/B rival cosmetic:", same, json.dumps(ab, ensure_ascii=False))

    # ---- nine rows ----
    sm = pg.evaluate(JS_SUM)
    print("nine-row mismatch:", sm["bad"], "/", sm["n"])

    # ---- the map: margins at every real size ----
    sizes = []
    for W, H in [(390, 844), (360, 640), (1280, 800), (844, 390)]:
        bb, pp = launch(p, W, H, 2 if W < 900 else 1)
        pp.on("pageerror", lambda e: errs.append("page:%dx%d:%s" % (W, H, str(e)[:180])))
        open_game(pp)
        hit = pp.evaluate(RAIN_PICK)
        pp.evaluate("(a)=>{newSeason({seed:a[0], chassis:'coupe', driver:'lia', season:1}); APP.run.round=a[1]; UI.screenSetup();}",
                    [hit["seed"], hit["round"]])
        pp.wait_for_timeout(350)
        pp.click("[data-act='race-start']")
        pp.wait_for_timeout(900)
        rect = pp.evaluate("()=>{const r=document.getElementById('map').getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)];}")
        geom = pp.evaluate(JS_GEOM, rect)
        live = pp.evaluate(JS_LIVE)
        tone = pp.evaluate(JS_TONE)
        sizes.append((W, H, rect, geom, live, tone))
        print("%dx%d map %s -> bands %d, min %.1f, road/pit in band: %s | arrows %s cars %s badges %s | tone %s" % (
            W, H, rect, geom["bands"], geom["minBand"],
            "none" if not geom["errs"] else len(geom["errs"]),
            (live["vis"] or {}).get("windArrows"), live["cars"], len(live["badges"]), tone))
        if geom["errs"]:
            print("   geom errs:", geom["errs"][:6])
        bb.close()

    # ---- the grand prix card says why the car retired ----
    bb, pp = launch(p, 390, 844, 2)
    pp.on("pageerror", lambda e: errs.append("gp:" + str(e)[:200]))
    open_game(pp)
    pp.click("[data-act='gp']"); pp.wait_for_timeout(400)
    pp.click("[data-act='gp-go']"); pp.wait_for_timeout(1000)
    pp.evaluate("()=>{const R=APP.race; R.player.spec.dnf=100; R.player.dmg=99; let n=0; while(R.phase!=='done'&&n<90000){stepRace(R,0.05);n++;}}")
    pp.wait_for_timeout(1500)
    gp = pp.evaluate("()=>{const e=document.querySelector('.gpBtl');return e?{text:e.innerText,dnf:e.classList.contains('dnf')}:null;}")
    print("gp dnf line:", json.dumps(gp, ensure_ascii=False))
    print("gp dnf ok:", bool(gp) and gp["dnf"] and ("패" not in gp["text"]) and (("손상" in gp["text"]) or ("기계" in gp["text"])))
    pp.screenshot(path=f"{ROOT}/shots/v20_probe_gpdnf.png")
    bb.close()

print("console errors:", errs[:6])
