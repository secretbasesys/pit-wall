#!/usr/bin/env python3
"""v1.7 representative screenshots: the battle board and the track drama, the
rain call, the garage synergies, and the result bonus row.

The race is built and driven *before* the race screen is mounted, so the map is
laid out once and the capture has no stale canvas layer (see v16_shots.py)."""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *
from pw import CHROME

OUT = ROOT + "/final/"

FLAGS = ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--mute-audio", "--single-process",
         "--disable-accelerated-2d-canvas", "--run-all-compositor-stages-before-draw", "--disable-checker-imaging"]


def launch_sw(p, width, height, dsf):
    b = p.chromium.launch(executable_path=CHROME, args=FLAGS)
    ctx = b.new_context(viewport={'width': width, 'height': height}, device_scale_factor=dsf,
                        has_touch=True, is_mobile=True)
    return b, ctx.new_page()


SETUP = r"""
() => {
  localStorage.clear(); loadMeta();
  newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1});
  APP.run.tracks[0] = 'bay';
  APP.run.own = APP.run.own.concat(['t2','a6','t4','c3','e3','a2','c5','a3']);
  swapPart('tyre','t2'); swapPart('aero','a6');
  APP.setup = {engine:'normal', tyre:'S', aero:'mid', fuel:'mid', pit:'one'};
  UI.screenSetup();
  return !!document.querySelector('.synList');
}
"""

RACE = r"""
() => {
  localStorage.clear(); loadMeta();
  newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1});
  APP.run.tracks[0]='bay';
  const R = startRace({engine:'normal', tyre:'S', aero:'mid', fuel:'mid', pit:'one'},
    {track: trackById('bay'), seed: 3001});
  const p=R.player, T=R.T;
  let n=0; while (R.phase==='grid' && n<600) { stepRace(R,0.05); n++; }
  R.goT = -99;
  const cands=[]; for (let i=Math.round(T.n*0.30);i<T.n*0.92;i++) if (T.k[i]>0.012) cands.push(i);
  const bi = cands[Math.floor(cands.length*0.55)];
  p.lap=3; p.s=bi*T.ds-26; p.v=32; p.mode='normal'; p.modeT=0; p.wear=0.42;
  R.cars.forEach((c,i)=>{ if(c===p) return; c.lap=3; c.s=(p.s + 500 + i*160) % T.len;
    c.pitT=0; c.dnf=null; c.plan=[]; c.planDone=99; c.wear=0.42; c.lane=(i%2)?1:-1; });
  const o=R.cars.find(c=>!c.isPlayer);
  o.s = p.s + 8; o.v = 32; o.wear = 0.88; o.lane = 0; p.lane = 0;
  const o2 = R.cars.filter(c=>!c.isPlayer)[1];
  o2.s = (p.s - 9 + T.len) % T.len; o2.v = 30; o2.wear = 0.95; o2.lane = -1; o2.lap = p.lap;
  for (let k=0;k<16;k++) stepRace(R,0.05);
  p.brake = 0.9;
  R.banner = {text: 'STICK WITH HIM', t0: performance.now(), dur: 60000};
  APP.race = R; APP.screen='race';
  UI.mountRace(R, {gp:false});
  APP.freeze = true;
  RACEUI.sync(R);
  drawRace(document.getElementById('map'), R, 1.4, APP.dpr||1);
  return {battle: R.battle ? R.battle.car.name : null, gap: R.battle ? +R.battle.gapS.toFixed(2) : null,
          draft: !!p.draftOn, s:+p.s.toFixed(0)};
}
"""

WEATHER = r"""
() => {
  localStorage.clear(); loadMeta();
  newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1});
  APP.run.tracks[0]='bay';
  const R = startRace({engine:'normal', tyre:'M', aero:'mid', fuel:'mid', pit:'one'},
    {track: trackById('bay'), seed: 4100, laps: 9,
     weather: {type:'squall', rainStart:4, rainEnd:7, target:0.85, wetStart:0, squall:true}});
  const p=R.player, T=R.T;
  let n=0; while (R.phase==='grid' && n<600) { stepRace(R,0.05); n++; }
  R.goT=-99;
  p.lap = 2; p.s = T.len * 0.25;
  R.cars.forEach((c,i)=>{ if(c===p) return; c.lap=2; c.s=(p.s + 120 + i*90) % T.len; c.pitT=0; c.dnf=null; });
  for (let k=0;k<26;k++) stepRace(R,0.05);
  R.banner = {text: '비 2랩 뒤', t0: performance.now(), dur: 80000, kind: 'rain'};
  APP.race = R; APP.screen='race';
  UI.mountRace(R, {gp:false});
  APP.freeze = true;
  RACEUI.sync(R);
  drawRace(document.getElementById('map'), R, 1.4, APP.dpr||1);
  return {alert: R.weatherAlert ? R.weatherAlert.kind : null, banner: R.banner.text};
}
"""

RESULT = r"""
() => {
  localStorage.clear(); loadMeta();
  newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1});
  const run = APP.run;
  run.tracks[0]='bay';
  run.own = run.own.concat(['t2','a6']);
  swapPart('tyre','t2'); swapPart('aero','a6');
  const R = startRace({engine:'normal', tyre:'S', aero:'mid', fuel:'mid', pit:'one'},
    {track: trackById('bay'), seed: 5001, laps: 4});
  APP.screen='race'; UI.mountRace(R, {gp:false});
  let n=0; while (R.phase==='grid' && n<600) { stepRace(R,0.05); n++; }
  const p=R.player, T=R.T;
  const free = R.cars.filter(c => !c.isPlayer && !c.dnf);
  R.combo=0; R.comboT=-99;
  for (let i=0;i<5;i++) {
    const t = free[i];
    t.lap = p.lap; t.s = (p.s + 6 + T.len) % T.len; p.s = (t.s + 8) % T.len;
    p.passTarget = t.id; resolvePass(R, p);
    R.t += 2;
  }
  let m=0; while (R.phase!=='done' && m<400000) { stepRace(R,0.05); m++; }
  return {passes: p.passes};
}
"""


with sync_playwright() as p:
    b, pg = launch_sw(p, 390, 844, 2)
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    open_game(pg)
    pg.wait_for_timeout(300)
    print("setup", pg.evaluate(SETUP))
    pg.wait_for_timeout(350)
    pg.evaluate("()=>{const s=document.querySelector('.scroller'); const el=document.querySelector('.synList'); s.scrollTop = el.offsetTop - 250;}")
    pg.wait_for_timeout(250)
    pg.screenshot(path=OUT + "v17_setup_synergy.png")

    print("race", pg.evaluate(RACE))
    pg.wait_for_timeout(500)
    pg.screenshot(path=OUT + "v17_race_battle.png")
    pg.screenshot(path=OUT + "v17_map_battle.png", clip=pg.evaluate(
        "()=>{const e=document.getElementById('map');const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};}"))
    pg.screenshot(path=OUT + "v17_tower_zoom.png", clip=pg.evaluate(
        "()=>{const e=document.getElementById('tower');const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:Math.min(150,r.height)};}"))

    print("weather", pg.evaluate(WEATHER))
    pg.wait_for_timeout(500)
    pg.screenshot(path=OUT + "v17_race_rain_call.png")

    print("result", pg.evaluate(RESULT))
    pg.wait_for_timeout(2600)
    pg.evaluate("()=>{const s=document.querySelector('.scroller'); s.scrollTop = 0;}")
    pg.wait_for_timeout(200)
    pg.screenshot(path=OUT + "v17_result_bonus.png")
    pg.evaluate("()=>{const s=document.querySelector('.scroller'); const w=document.querySelector('.why'); if(w) s.scrollTop = w.offsetTop - 210;}")
    pg.wait_for_timeout(200)
    pg.screenshot(path=OUT + "v17_result_why.png")
    print("errs", errs[:3])
    b.close()

    b, pg = launch_sw(p, 1280, 800, 1)
    errs2 = []
    pg.on("pageerror", lambda e: errs2.append(str(e)[:200]))
    open_game(pg)
    pg.wait_for_timeout(300)
    print("desktop race", pg.evaluate(RACE))
    pg.wait_for_timeout(500)
    pg.screenshot(path=OUT + "v17_desktop_battle.png")
    print("errs2", errs2[:3])
    b.close()

    b, pg = launch_sw(p, 360, 640, 2)
    open_game(pg)
    pg.wait_for_timeout(300)
    pg.evaluate(SETUP)
    pg.wait_for_timeout(300)
    pg.evaluate("()=>{const s=document.querySelector('.scroller'); const el=document.querySelector('.synList'); s.scrollTop = el.offsetTop - 200;}")
    pg.wait_for_timeout(200)
    pg.screenshot(path=OUT + "v17_setup_synergy_360.png")
    b.close()
