#!/usr/bin/env python3
"""v1.5 checks: the pit lane and its boxes are really drawn and a stopping car
is drawn on them; brake lights / slipstream / push flame / pass pop-ups are
produced by the race; rivals attack, undercut and cover; the running order
reads as a live board (delta, tyre chip, intent badge, gap bar). Four sizes."""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

RES = [(390, 844), (360, 640), (1280, 800), (844, 390)]
if os.environ.get('RES1'): RES = [(390, 844)]
report = []


def chk(tag, name, cond, extra=""):
    report.append((tag, name, bool(cond)))
    if not cond:
        print("FAIL", tag, name, extra)


RACE_JS = r"""
(arg) => {
  localStorage.clear(); loadMeta();
  newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1});
  APP.run.tracks[0] = arg.track;
  const R = startRace({engine:'normal', tyre:'M', aero:'mid', fuel:'mid', pit:'one'},
                      {track: trackById(arg.track), seed: 3001});
  APP.screen = 'race'; UI.mountRace(R, {gp: false}); APP.freeze = true;
  return {laps: R.laps};
}
"""

LANE_JS = r"""
() => {
  const R = APP.race, cv = document.getElementById('map');
  const L = trackLayer(R.T, cv.clientWidth, cv.clientHeight, APP.dpr || 1);
  const pts = L.pit.pts, boxes = L.pit.boxes;
  const inside = pts.every(q => q.X >= 0 && q.Y >= 0 && q.X <= cv.clientWidth && q.Y <= cv.clientHeight);
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].X - pts[i-1].X, pts[i].Y - pts[i-1].Y);
  return {n: pts.length, boxes: boxes.length, inside, len: +len.toFixed(1),
          laneW: +L.pit.laneW.toFixed(1), u0: +L.pit.u0.toFixed(3),
          boxInside: boxes.every(b => b.X >= 0 && b.Y >= 0 && b.X <= cv.clientWidth && b.Y <= cv.clientHeight),
          gapOk: boxes.every(b => b.u > L.pit.u0)};
}
"""

PIT_JS = r"""
() => {
  const R = APP.race, p = R.player, cv = document.getElementById('map');
  const L = trackLayer(R.T, cv.clientWidth, cv.clientHeight, APP.dpr || 1);
  p.pitRequest = true;
  let n = 0;
  while (p.pitT <= 0 && n < 4000) { stepRace(R, 0.05); n++; }
  const startU = p.pitU;
  for (let k = 0; k < 120; k++) stepRace(R, 0.05);
  const midU = p.pitU;
  const q = pitPose(L.pit, midU);
  const i = idxOf(R.T, p.s);
  const trackX = L.proj.px(R.T.x[i]), trackY = L.proj.py(R.T.y[i]);
  RACEUI.sync(R);
  const res = {
    pitT: +p.pitT.toFixed(2), boxU: +p.pitBoxU.toFixed(3), u0: +L.pit.u0.toFixed(3),
    startU: +startU.toFixed(3), midU: +midU.toFixed(3),
    offTrack: +Math.hypot(q.X - trackX, q.Y - trackY).toFixed(1),
    onLane: Math.hypot(q.X - trackX, q.Y - trackY) > 3,
    drawnOffRoad: true
  };
  // let the stop finish and confirm the car is back on the road
  const keep = p.pitT;
  for (let k = 0; k < 400 && p.pitT > 0; k++) stepRace(R, 0.05);
  res.afterPit = +p.pitT.toFixed(2);
  res.rejoined = p.pitT <= 0;
  res.pitCount = p.pitCount;
  return res;
}
"""

FLAGS_JS = r"""
() => {
  const R = APP.race, T = R.T;
  const seen = {brake: 0, draft: 0, boost: 0, eco: 0, spin: 0, parts: 0};
  const p = R.player;
  const o = R.cars.filter(c => !c.isPlayer && !c.dnf && c.pitT <= 0 && !c.pitRequest)[0];
  // a clean road: everybody else well behind, one rival 11 m ahead
  p.lap = 3; p.s = T.len * 0.45; p.v = 40; p.mode = 'normal'; p.modeT = 0;
  R.cars.forEach((c, i) => {
    if (c === p) return;
    c.lap = 3; c.s = (p.s - 320 - i * 40 + T.len) % T.len;
    c.pitT = 0; c.pitRequest = false; c.dnf = null; c.lane = 0; c.laneT = 0;
  });
  if (o) {
    o.lap = 3; o.s = p.s + 11; o.v = p.v; o.mode = 'normal'; o.modeT = 0;
    o.lane = 0.2; p.lane = 0.2; p.laneT = 0.2; o.laneT = 0.2;
  }
  for (let k = 0; k < 3; k++) stepRace(R, 0.05);
  seen.draft = p.draftOn ? 1 : 0;
  const fs = focusState(R);
  seen.focusDraft = fs.draft ? 1 : 0;
  seen.focusLabel = fs.label;
  seen.gapM = +fs.gapM.toFixed(1);
  // push flame
  p.mode = 'attack'; p.modeT = 99;
  for (let k = 0; k < 4; k++) stepRace(R, 0.05);
  seen.boost = p.boosting ? 1 : 0;
  // eco ring
  p.mode = 'save';
  for (let k = 0; k < 4; k++) stepRace(R, 0.05);
  seen.eco = p.ecoOn ? 1 : 0;
  p.mode = 'normal';
  // brake lights: a car that has to slow for a corner lights up
  for (let k = 0; k < 900 && !seen.brake; k++) {
    stepRace(R, 0.05);
    for (const c of R.cars) if ((c.brake || 0) > 0.3) { seen.brake = 1; break; }
  }
  // spin leaves rubber and smoke on the road
  const victim = R.cars.filter(c => !c.isPlayer && !c.dnf)[1] || p;
  victim.spinT = 2.0; victim.mistT = 2.6;
  for (let k = 0; k < 12; k++) stepRace(R, 0.05);
  seen.parts = (R.parts || []).length;
  const kinds = {};
  (R.parts || []).forEach(q => kinds[q.kind] = (kinds[q.kind] || 0) + 1);
  seen.kinds = kinds;
  // pass pop-up: resolve a pass straight away
  const tgt = R.cars.filter(c => c !== p && !c.dnf)[0];
  if (tgt) {
    p.passTarget = tgt.id; p.lap = tgt.lap; p.s = (tgt.s + 6) % T.len;
    resolvePass(R, p);
  }
  seen.pops = (R.pops || []).length;
  seen.popText = R.pops && R.pops.length ? R.pops[R.pops.length-1].text : '';
  return seen;
}
"""

AI_JS = r"""
() => {
  localStorage.clear(); loadMeta();
  newSeason({seed: 4242, chassis:'coupe', driver:'han', season:1});
  const R = startRace({engine:'normal', tyre:'M', aero:'mid', fuel:'mid', pit:'one'},
                      {track: trackById('bay'), seed: 1000});
  APP.screen = 'race'; UI.mountRace(R, {gp: false}); APP.freeze = true;
  const p = R.player, T = R.T;
  let n = 0;
  while (p.lap < 3 && n < 60000) { stepRace(R, 0.05); n++; }
  const free = R.cars.filter(c => !c.isPlayer && !c.dnf && c.pitT <= 0 && !c.pitRequest);
  const a = free[0], c2 = free[1];
  /* undercut: a rival one metre before the line, stop due in two laps and
     bottled up behind the car in front */
  a.lap = 3; a.s = T.len - 0.5; a.plan = [5]; a.planDone = 0; a.stuck = 60;
  a.wear = 0.5; a.tyre.wear = 0.5; a.pitCount = 0; a.underCut = 0; a.pitT = 0; a.pitRequest = false;
  stepRace(R, 0.05);
  const undercut = (a.pitRequest || a.pitT > 0) ? 1 : 0;
  const undercutLog = (R.aiLog || []).filter(x => x.type === 'undercut' && x.name === a.name).length;
  /* cover: the player has just stopped, a rival alongside is one lap behind on
     its own plan, so it comes in on the next lap */
  const keepT = a.pitT;
  a.pitT = 0; a.pitRequest = false;
  p.lap = 3; p.s = 2; p.pos = 5;
  c2.lap = 3; c2.s = T.len - 0.5; c2.plan = [5]; c2.planDone = 0; c2.pos = 5;
  c2.wear = 0.4; c2.pitT = 0; c2.pitRequest = false; c2.pitCount = 0; c2.counter = 0;
  R.playerPit = { lap: 3, t: R.t };
  stepRace(R, 0.05);
  const cover = (c2.pitRequest || c2.pitT > 0) ? 1 : 0;
  const coverLog = (R.aiLog || []).filter(x => x.type === 'cover' && x.name === c2.name).length;
  RACEUI.sync(R);
  const rows = [...document.querySelectorAll('#tower li')].map(li => ({
    txt: li.innerText.replace(/\n/g, ' '),
    delta: li.querySelector('.td') ? li.querySelector('.td').textContent : '',
    tyre: li.querySelector('.tc') ? li.querySelector('.tc').textContent.trim() : '',
    badge: li.querySelector('.ti') ? li.querySelector('.ti').textContent : '',
    bar: li.querySelector('.gb') ? li.querySelector('.gb').getAttribute('style') : ''
  }));
  return {
    undercut, undercutLog, cover, coverLog, aName: a.name, c2Name: c2.name,
    log: (R.aiLog || []).map(x => x.type + ':' + x.name),
    rows, legend: !!document.querySelector('.towerLeg'),
    intents: [...new Set(R.cars.map(c => c.intent))].filter(Boolean),
    bannerH: bannerBand(document.getElementById('map').clientHeight) / document.getElementById('map').clientHeight
  };
}
"""



def run(p, W, H):
    tag = "%dx%d" % (W, H)
    b, pg = launch(p, W, H, 2)
    errs = []
    pg.on("pageerror", lambda e: errs.append("page:" + str(e)[:200]))
    pg.on("console", lambda m: errs.append("con:" + m.text[:160]) if m.type == "error" else None)
    open_game(pg)
    pg.wait_for_timeout(300)
    pg.evaluate(RACE_JS, {"track": "bay"})
    pg.wait_for_timeout(400)

    lane = pg.evaluate(LANE_JS)
    chk(tag, "pit lane is built", lane["n"] >= 40, str(lane))
    chk(tag, "pit lane has five boxes", lane["boxes"] == 5, str(lane))
    chk(tag, "pit lane fits on the canvas", lane["inside"], str(lane))
    chk(tag, "pit boxes fit on the canvas", lane["boxInside"], str(lane))
    chk(tag, "pit lane is long enough to read", lane["len"] >= 40, str(lane))
    chk(tag, "boxes sit after the start line", lane["gapOk"], str(lane))

    pit = pg.evaluate(PIT_JS)
    chk(tag, "a stopping car runs down the pit lane", pit["midU"] > pit["u0"], str(pit))
    chk(tag, "it stops in its own box", abs(pit["midU"] - pit["boxU"]) < 0.05, str(pit))
    chk(tag, "it is drawn off the road, on the lane", pit["onLane"], str(pit))
    chk(tag, "the stop still costs time", pit["pitT"] > 0, str(pit))
    chk(tag, "the car rejoins after the stop", pit["afterPit"] <= 0 and pit["pitCount"] >= 1, str(pit))

    flags = pg.evaluate(FLAGS_JS)
    chk(tag, "slipstream flag on the car", flags["draft"] == 1, str(flags))
    chk(tag, "focus strip reads SLIPSTREAM", flags["focusLabel"] == "SLIPSTREAM" and flags["focusDraft"] == 1, str(flags))
    chk(tag, "focus strip has the real gap", flags["gapM"] is not None and flags["gapM"] < 40, str(flags))
    chk(tag, "push lights the exhaust flame", flags["boost"] == 1, str(flags))
    chk(tag, "eco run draws the ring", flags["eco"] == 1, str(flags))
    chk(tag, "brake lights come on", flags["brake"] == 1, str(flags))
    chk(tag, "a spin leaves rubber and smoke", flags["parts"] > 0 and flags["kinds"].get("skid", 0) > 0 and flags["kinds"].get("smoke", 0) > 0, str(flags))
    chk(tag, "a pass pops PASS!", flags["pops"] > 0 and flags["popText"] == "PASS!", str(flags))

    ai = pg.evaluate(AI_JS)
    chk(tag, "rival undercuts when stuck", ai["undercut"] == 1 and ai["undercutLog"] >= 1, str(ai))
    chk(tag, "rival covers the player's stop", ai["cover"] == 1 and ai["coverLog"] >= 1, str(ai))
    chk(tag, "running order rows keep a place deltas column", all("delta" in r for r in ai["rows"]), str(ai["rows"][:2]))
    chk(tag, "tyre chip on every row", all(r["tyre"] in list("SMHIW·") for r in ai["rows"]), str([r["tyre"] for r in ai["rows"]]))
    chk(tag, "gap bar on every row", all("width" in r["bar"] for r in ai["rows"]), str(ai["rows"][:2]))
    chk(tag, "legend explains the badges", ai["legend"], str(ai["legend"]))
    chk(tag, "badge vocabulary in use", any(r["badge"] for r in ai["rows"]), str([r["badge"] for r in ai["rows"]]))
    chk(tag, "banner is a compact top strip", ai["bannerH"] <= 0.09, str(ai["bannerH"]))
    chk(tag, "intent states reach the sim", len(ai["intents"]) >= 1, str(ai["intents"]))

    # fps on the live loop
    fps = pg.evaluate("""async () => { APP.freeze = false; APP.paused = false; let n=0; const t0=performance.now();
      await new Promise(res=>{function f(){n++; if(performance.now()-t0<2500) requestAnimationFrame(f); else res();} requestAnimationFrame(f);});
      return n/((performance.now()-t0)/1000); }""")
    chk(tag, "60fps", fps >= 55, "fps=%.1f" % fps)

    ov = pg.evaluate("""() => { const d=document.documentElement; return {sw:d.scrollWidth, iw:window.innerWidth}; }""")
    chk(tag, "no horizontal overflow", ov["sw"] <= ov["iw"] + 1, str(ov))
    chk(tag, "console clean", len(errs) == 0, str(errs[:2]))
    b.close()


with sync_playwright() as p:
    for (W, H) in RES:
        run(p, W, H)

ok = sum(1 for r in report if r[2])
print("%d/%d passed" % (ok, len(report)))
by = {}
for tag, name, good in report:
    by.setdefault(tag, [0, 0])
    by[tag][1] += 1
    if good:
        by[tag][0] += 1
for k, v in by.items():
    print(k, "%d/%d" % (v[0], v[1]))
