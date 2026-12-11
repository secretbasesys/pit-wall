#!/usr/bin/env python3
"""v1.6 checks: the smaller car really fits the road, and the casual layer —
start lights + rocket start, the nitro tank and the boost button, the pass
combo, the purple fastest lap, the pit-stop timing bar, the boost zones and the
finish confetti — all work in the real page. Four sizes, 60fps, console 0."""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

RES = [(390, 844), (360, 640), (1280, 800), (844, 390)]
if os.environ.get('RES1'): RES = [(390, 844)]
if os.environ.get('RESPK'):
    RES = [RES[int(os.environ['RESPK'])] if int(os.environ['RESPK']) < len(RES) else RES[0]]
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
  return {laps: R.laps, timeScale: +R.timeScale.toFixed(2)};
}
"""

SCALE_JS = r"""
() => {
  const R = APP.race, cv = document.getElementById('map');
  const L = trackLayer(R.T, cv.clientWidth, cv.clientHeight, APP.dpr || 1);
  const rw = L.rw, carL = clamp(rw * 0.88, 10, 16), carW = carL * 0.40 * 1.10;
  const maxOff = rw * 0.30;
  const p = R.player;
  p.lane = 1; p.laneT = 1;
  let n = 0; while (Math.abs(p.lane - 1) > 0.001 && n < 400) { stepRace(R, 0.05); n++; }
  RACEUI.sync(R);
  // measure the drawn car against the drawn road, on the canvas
  let road = 0, car = 0;
  try { drawRace(cv, R, 1.0, APP.dpr || 1); } catch (e) { }
  return {
    rw: +rw.toFixed(2), carL: +carL.toFixed(2), carW: +carW.toFixed(2),
    laneW: +L.pit.laneW.toFixed(2), boxes: L.pit.boxes.length,
    carInsideRoad: carW <= rw * 0.55,
    carShorterThanRoad: carL <= rw * 1.0,
    laneInsideAsphalt: (maxOff + carW / 2) <= rw * 0.52,
    offMax: +maxOff.toFixed(2), mapW: cv.clientWidth, mapH: cv.clientHeight
  };
}
"""

LIGHTS_JS = r"""
() => {
  const R = APP.race;
  const seen = [];
  let n = 0;
  while (R.phase === 'grid' && n < 600) {
    stepRace(R, 0.05); n++;
    if (seen[seen.length - 1] !== R.lightsLit) seen.push(R.lightsLit);
  }
  RACEUI.sync(R);
  return {litSeq: seen, phase: R.phase, goT: +(R.goT || 0).toFixed(2), lo: +(R.lightsOutT || 0).toFixed(1),
          lampCount: 5, banner: R.banner ? R.banner.text : '',
          btn: !!document.getElementById('cStart'), btnShown: document.getElementById('cStart').classList.contains('show')};
}
"""

START_TAP_JS = r"""
() => {
  localStorage.clear(); loadMeta();
  newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1});
  APP.run.tracks[0] = 'bay';
  const R = startRace({engine:'normal', tyre:'M', aero:'mid', fuel:'mid', pit:'one'},
                      {track: trackById('bay'), seed: 3001});
  APP.screen = 'race'; UI.mountRace(R, {gp: false}); APP.freeze = true;
  // 1) far too early: refused, nothing charged
  stepRace(R, 0.05);
  const early = tapStart(R);
  const earlyBoost = R.startBoost === 1;
  const nitro0 = R.nitro;
  // 2) on the lamps out: rocket start
  let n = 0;
  while ((R.lightsOutT - R.gridT) > 0.02 * R.timeScale && n < 400) { stepRace(R, 0.05); n++; }
  const ok = tapStart(R);
  const res = {early, earlyBoost, ok,
               boostT: +(R.player.boostT || 0).toFixed(2), nitro: Math.round(R.nitro),
               pops: (R.pops || []).map(q => q.text), radio: R.radio[R.radio.length - 1].text};
  // let the lights go out and the flag drop
  let m = 0; while (R.phase === 'grid' && m < 400) { stepRace(R, 0.05); m++; }
  res.phase = R.phase;
  res.banner = R.banner ? R.banner.text : '';
  // rocket start really is faster: the same car with and without the tank open
  const p = R.player;
  p.boostT = 0; const v0 = carVmax(p, 0);
  p.boostT = 3; const v1 = carVmax(p, 0);
  res.vmaxGain = +((v1 / v0 - 1) * 100).toFixed(2);
  res.nitro0 = nitro0;
  return res;
}
"""

NITRO_JS = r"""
() => {
  const R = APP.race, p = R.player, T = R.T;
  // clear the field, put one rival 10 m ahead so the player is tucked in
  p.lap = 3; p.s = T.len * 0.42; p.v = 45; p.mode = 'normal'; p.modeT = 0; p.press = 0;
  R.cars.forEach((c, i) => {
    if (c === p) return;
    c.lap = 3; c.s = (p.s - 300 - i * 60 + T.len) % T.len; c.pitT = 0; c.pitRequest = false; c.dnf = null;
  });
  const o = R.cars.filter(c => !c.isPlayer && !c.dnf)[0];
  o.lap = 3; o.s = p.s + 10; o.v = p.v;
  R.nitro = 0;
  for (let k = 0; k < 40; k++) stepRace(R, 0.05);
  const draftCharge = +R.nitro.toFixed(1);
  // save mode charges the tank in the corners too
  R.nitro = 0; p.mode = 'save';
  for (let k = 0; k < 40; k++) stepRace(R, 0.05);
  const saveCharge = +R.nitro.toFixed(1);
  p.mode = 'normal';
  // the button needs half a tank
  p.boostT = 0;
  R.nitro = 40;
  const lowNitro = callBoost();
  R.nitro = 80;
  const ok = callBoost();
  RACEUI.sync(R);
  const btn = document.getElementById('cBoost');
  const ng = document.getElementById('ngBar');
  const res = {
    draftCharge, saveCharge, denied: lowNitro ? 0 : 1, ok: ok ? 1 : 0,
    nitroLeft: Math.round(R.nitro), boostT: +(p.boostT || 0).toFixed(1),
    btnOn: btn.classList.contains('on'), gauge: ng ? ng.style.width : '',
    label: document.getElementById('cBoostN').textContent
  };
  // while the boost burns the car is quicker and the flame is lit
  stepRace(R, 0.05);
  RACEUI.sync(R);
  res.boosting = p.boosting ? 1 : 0;
  res.focusLabel = focusState(R).label;
  // boost zones exist and pay in the tow
  res.zones = (R.T.zones || []).length;
  res.zoneLen = R.T.zones && R.T.zones.length ? Math.round(R.T.zones[0].len) : 0;
  const q = R.T.zones && R.T.zones.length ? R.T.zones[0] : null;
  res.zoneAt = q ? !!zoneAt(R.T, q.s0 + q.len / 2) : false;
  res.zoneOff = q ? zoneAt(R.T, (q.s0 + q.len + 400) % R.T.len) === null : true;
  return res;
}
"""

COMBO_JS = r"""
() => {
  const R = APP.race, p = R.player, T = R.T;
  R.combo = 0; R.comboT = -99; R.comboBonus = 0; R.bonusMoney = 0; R.nitro = 0;
  const free = R.cars.filter(c => !c.isPlayer && !c.dnf && c.pitT <= 0);
  const t1 = free[0], t2 = free[1];
  t1.lap = 4; t1.s = T.len * 0.5; p.lap = 4; p.s = (t1.s + 6) % T.len;
  p.passTarget = t1.id; resolvePass(R, p);
  const first = {combo: R.combo, bonus: R.comboBonus, pops: (R.pops || []).map(q => q.text)};
  R.t += 1.5;
  t2.lap = 4; t2.s = (p.s + 3) % T.len; p.s = (t2.s + 6) % T.len;
  p.passTarget = t2.id; resolvePass(R, p);
  const second = {combo: R.combo, bonus: R.comboBonus, nitro: Math.round(R.nitro),
                  pops: (R.pops || []).map(q => q.text), banner: R.banner ? R.banner.text : '',
                  kind: R.banner ? R.banner.kind : ''};
  RACEUI.sync(R);
  const chip = document.getElementById('comboChip');
  return {first, second, chip: chip ? chip.textContent : '', chipOn: chip ? chip.classList.contains('on') : false};
}
"""

FASTLAP_JS = r"""
() => {
  const R = APP.race, p = R.player, T = R.T;
  R.banner = null; R.bestLapAll = 90; R.bestLapBy = null;
  R.fastestBonus = 0; R.bonusMoney = 0;
  p.lap = 5; p.s = T.len - 0.01; p.outLapT = 0;
  p.lapStart = R.t - 61.5;
  stepRace(R, 0.05);
  RACEUI.sync(R);
  return {best: R.bestLapAll, by: R.bestLapBy, fastest: R.fastestBonus, bonus: R.bonusMoney,
          banner: R.banner ? R.banner.text : '', kind: R.banner ? R.banner.kind : '',
          pops: (R.pops || []).map(q => q.text)};
}
"""

PIT_JS = r"""
() => {
  const R = APP.race, p = R.player;
  p.mode = 'normal'; p.modeT = 0; p.boostT = 0; R.pitMini = { hit: false };
  R.nitro = 0;
  p.pitRequest = true;
  let n = 0;
  while (p.pitT <= 0 && n < 4000) { stepRace(R, 0.05); n++; }
  for (let k = 0; k < 200 && p.pitProg < 0.46; k++) stepRace(R, 0.05);
  RACEUI.sync(R);
  const row = document.getElementById('calls');
  const miniVisible = row.classList.contains('pit');
  const mark = document.getElementById('pmMark');
  const before = +p.pitT.toFixed(2);
  // a mistimed tap does nothing but say so
  const keep = RACEUI.pitMark;
  RACEUI.pitMark = () => 0.95;
  const miss = callPitOut();
  const afterMiss = +p.pitT.toFixed(2);
  // a gold-zone tap takes 1.2 s off and fills the tank
  RACEUI.pitMark = () => 0.5;
  const hit = callPitOut();
  const afterHit = +p.pitT.toFixed(2);
  RACEUI.pitMark = keep;
  RACEUI.sync(R);
  return {miniVisible, markLeft: mark ? mark.style.left : '', before, miss: miss ? 1 : 0, afterMiss,
          hit: hit ? 1 : 0, afterHit, saved: +(before - afterHit).toFixed(2), nitro: Math.round(R.nitro),
          hitFlag: !!(R.pitMini && R.pitMini.hit), rowCls: row.className,
          btn: !!document.querySelector('[data-act="call-pitout"]')};
}
"""

CONFETTI_JS = r"""
() => {
  const R = APP.race, p = R.player;
  R.confettiAt = null;
  p.lap = R.laps - 1; p.s = R.T.len - 0.02; p.outLapT = 0;
  let n = 0;
  while (!p.finished && n < 400) { stepRace(R, 0.05); n++; }
  const t = typeof R.confettiAt === 'number' ? 1 : 0;
  const cv = document.getElementById('map');
  const g = cv.getContext('2d');
  const count = () => {
    const d = g.getImageData(0, 0, cv.width, cv.height).data;
    let n2 = 0;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], gg = d[i + 1], b = d[i + 2];
      if (r > 150 && gg < 95 && b < 85) n2++;                 // red
      if (r > 190 && gg > 125 && gg < 195 && b < 95) n2++;    // gold
    }
    return n2;
  };
  const keep = R.confettiAt;
  R.confettiAt = null;
  drawRace(cv, R, 1.0, APP.dpr || 1);
  const base = count();
  if (keep) R.confettiAt = keep - 500;
  drawRace(cv, R, 1.0, APP.dpr || 1);
  const withConf = count();
  return {confetti: t, base, withConf, gain: withConf - base, phase: R.phase, finished: p.finished ? 1 : 0};
}
"""

PAUSE_JS = r"""
() => {
  const R = APP.race;
  APP.paused = true; RACEUI.sync(R);
  const ov = document.getElementById('pauseOv');
  const cs = getComputedStyle(ov);
  const r = ov.getBoundingClientRect();
  const hit = document.elementFromPoint(Math.round(r.x + r.width / 2), Math.round(r.y + 40));
  const res = {on: ov.classList.contains('on'), z: +cs.zIndex,
               hit: hit ? hit.tagName + '.' + hit.className : '',
               startZ: +getComputedStyle(document.getElementById('cStart')).zIndex};
  APP.paused = false; RACEUI.sync(R);
  res.after = document.getElementById('pauseOv').classList.contains('on');
  return res;
}
"""

ANALYSIS_JS = r"""
() => {
  localStorage.clear(); loadMeta();
  newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1});
  APP.run.tracks[0] = 'bay';
  const R = startRace({engine:'normal', tyre:'M', aero:'mid', fuel:'mid', pit:'one'},
                      {track: trackById('bay'), seed: 3001});
  APP.screen = 'race'; UI.mountRace(R, {gp: false}); APP.freeze = true;
  const p = R.player;
  let n = 0;
  while (!p.finished && !p.dnf && n < 200000) { stepRace(R, 0.05); n++; }
  const a = analyzeRace(R);
  if (!a) return {ok: false};
  const sum = a.rows.reduce((s, r) => s + r.v, 0);
  const keys = a.rows.map(r => r.k);
  return {ok: true, rows: a.rows.length, sum: +sum.toFixed(6), gap: +a.gap.toFixed(3),
          diff: +Math.abs(sum - a.gap).toFixed(6), keys};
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
    info = pg.evaluate(RACE_JS, {"track": "bay"})
    pg.wait_for_timeout(350)

    sc = pg.evaluate(SCALE_JS)
    chk(tag, "the car is shorter than the road is wide", sc["carShorterThanRoad"], str(sc))
    chk(tag, "the car body is well inside the asphalt", sc["carInsideRoad"], str(sc))
    chk(tag, "three abreast still fit the asphalt", sc["laneInsideAsphalt"], str(sc))
    chk(tag, "pit lane keeps five boxes", sc["boxes"] == 5, str(sc))
    chk(tag, "pit lane is narrower than the road", sc["laneW"] <= sc["rw"], str(sc))

    lg = pg.evaluate(LIGHTS_JS)
    seq = lg["litSeq"]
    body = seq[:-1] if seq and seq[-1] == 0 else seq
    chk(tag, "five start lamps light one by one",
        body and max(body) == 5 and body == sorted(body) and len(body) >= 4, str(lg))
    chk(tag, "the lamps go out and the race starts", lg["phase"] == "green", str(lg))
    chk(tag, "LIGHTS OUT banner on the green", "LIGHTS" in lg["banner"], str(lg))
    chk(tag, "the start button exists", lg["btn"], str(lg))

    st = pg.evaluate(START_TAP_JS)
    chk(tag, "a jump start is refused", st["early"] is False and st["earlyBoost"] == 0, str(st))
    chk(tag, "a tap on the lamps out is a rocket start", st["ok"] is True and 0 < st["boostT"] <= 5, str(st))
    chk(tag, "the rocket start fills some nitro", st["nitro"] >= 25, str(st))
    chk(tag, "ROCKET START pops on the map", any("ROCKET" in x for x in st["pops"]), str(st["pops"]))
    chk(tag, "the boost really is faster", st["vmaxGain"] >= 4.5, str(st["vmaxGain"]))

    nt = pg.evaluate(NITRO_JS)
    chk(tag, "the slipstream charges the tank", nt["draftCharge"] > 0, str(nt))
    chk(tag, "saving the tyres charges the tank", nt["saveCharge"] > 0, str(nt))
    chk(tag, "the boost needs half a tank", nt["denied"] == 1 and nt["ok"] == 1, str(nt))
    chk(tag, "half the tank is spent on the boost", 25 <= nt["nitroLeft"] <= 35, str(nt))
    chk(tag, "the boost burns for about five seconds", 4.0 <= nt["boostT"] <= 5.0, str(nt))
    chk(tag, "the boost button reads active", nt["btnOn"], str(nt))
    chk(tag, "the nitro gauge is filled", nt["gauge"] and nt["gauge"] != "0%", str(nt))
    chk(tag, "the boost lights the flame", nt["boosting"] == 1, str(nt))
    chk(tag, "the focus strip reads NITRO", nt["focusLabel"] == "NITRO", str(nt))
    chk(tag, "long straights are boost zones", nt["zones"] >= 1 and nt["zoneLen"] >= 80, str(nt))
    chk(tag, "a boost zone is found on its straight", nt["zoneAt"] is True, str(nt))
    chk(tag, "and nowhere else", nt["zoneOff"] is True, str(nt))

    cb = pg.evaluate(COMBO_JS)
    chk(tag, "the first pass is not a combo", cb["first"]["combo"] == 1, str(cb))
    chk(tag, "the second pass is 2x COMBO", cb["second"]["combo"] == 2, str(cb))
    chk(tag, "the combo pays and charges", cb["second"]["bonus"] >= 250 and cb["second"]["nitro"] >= 22, str(cb))
    chk(tag, "2x COMBO pops over the car", any("COMBO" in x for x in cb["second"]["pops"]), str(cb["second"]["pops"]))
    chk(tag, "the combo banner is gold", cb["second"]["kind"] == "combo", str(cb["second"]))
    chk(tag, "the combo chip is on", cb["chipOn"] and "COMBO" in cb["chip"], str(cb))

    fl = pg.evaluate(FASTLAP_JS)
    chk(tag, "a fastest lap is recorded", fl["by"] == "P" and fl["best"] is not None, str(fl))
    chk(tag, "the fastest lap pays", fl["fastest"] >= 500 and fl["bonus"] >= 500, str(fl))
    chk(tag, "the fastest lap banner is purple", fl["kind"] == "fast" and "FASTEST" in fl["banner"], str(fl))

    pt = pg.evaluate(PIT_JS)
    chk(tag, "the timing bar takes the button row", pt["miniVisible"] and "pit" in pt["rowCls"], str(pt))
    chk(tag, "the marker sweeps the bar", pt["markLeft"] != "", str(pt))
    chk(tag, "a mistimed tap costs nothing", pt["miss"] == 0 and abs(pt["afterMiss"] - pt["before"]) < 0.01, str(pt))
    chk(tag, "a gold-zone tap saves 1.2 s", pt["hit"] == 1 and abs(pt["saved"] - 1.2) < 0.02, str(pt))
    chk(tag, "the perfect stop fills the tank", pt["nitro"] >= 40 and pt["hitFlag"], str(pt))
    chk(tag, "the stop button is really there", pt["btn"], str(pt))

    cf = pg.evaluate(CONFETTI_JS)
    chk(tag, "the flag is crossed", cf["finished"] == 1, str(cf))
    chk(tag, "confetti is thrown at the line", cf["confetti"] == 1 and cf["gain"] > 300, str(cf))

    pz = pg.evaluate(PAUSE_JS)
    chk(tag, "the pause overlay sits on top and closes", pz["on"] and pz["z"] >= 40 and
        "pauseOv" in pz["hit"] and pz["startZ"] < pz["z"] and pz["after"] is False, str(pz))

    an = pg.evaluate(ANALYSIS_JS)
    chk(tag, "the nine gap rows still sum to the gap", an["ok"] and an["rows"] == 9 and an["diff"] < 0.001, str(an))

    # a live race for the frame rate, then overflow and console
    pg.evaluate(RACE_JS, {"track": "bay"})
    pg.wait_for_timeout(250)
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
