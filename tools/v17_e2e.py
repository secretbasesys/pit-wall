#!/usr/bin/env python3
"""v1.7 checks: the battle board (who am I fighting, 0.5 s either way), the
track drama that makes it readable (corner braking sparks, DRS tail tags, tyre
limit smoke), the weather turning into a decision (2-lap rain call, squall,
drying) and part synergies — six two-slot combinations with a real effect and a
fork in the garage. Also the season bonus row: fastest lap, combo, most
overtakes. Four sizes, 60fps, console 0, overflow 0, nine rows sum to the gap."""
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


SETUP_JS = r"""
() => {
  localStorage.clear(); loadMeta();
  newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1});
  APP.run.tracks[0] = 'bay';
  APP.setup = {engine:'normal', tyre:'M', aero:'mid', fuel:'mid', pit:'one'};
  UI.screenSetup();
  const base = playerSpecOf(APP.run);
  return {rows: document.querySelectorAll('.synRow').length,
          on: document.querySelectorAll('.synRow.on').length,
          syn: allSynergies().length,
          total: [...document.querySelectorAll('.synRow')].length,
          spec: {vmax:+base.vmax.toFixed(3), mu:+base.mu.toFixed(4), wear:+base.wearRate.toFixed(4),
                 soft: base.softGrip, wet: base.wetGrip, spin: base.spinMul, syn:(base.syn||[]).length}};
}
"""

MOUNT_JS = r"""
() => {
  APP.run.own = APP.run.own.concat(['t2','a6','t4','c3','e3','a2']);
  swapPart('tyre','t2'); swapPart('aero','a6');
  UI.screenSetup();
  const soft = playerSpecOf(APP.run);
  const softRows = [...document.querySelectorAll('.synRow.on b')].map(e => e.textContent);
  // the same tyre without the aero partner
  swapPart('aero','a1');
  const plain = playerSpecOf(APP.run);
  swapPart('aero','a6');
  // now the wet package: it needs the tyre slot, so soft must switch off
  swapPart('tyre','t4'); swapPart('chassis','c3');
  UI.screenSetup();
  const wet = playerSpecOf(APP.run);
  const wetRows = [...document.querySelectorAll('.synRow.on b')].map(e => e.textContent);
  return {softRows, wetRows, softOn: (soft.syn||[]).map(s=>s.id), plainOn: (plain.syn||[]).map(s=>s.id),
          wetOn: (wet.syn||[]).map(s=>s.id),
          softGrip: soft.softGrip, plainSoft: plain.softGrip,
          wetGrip: wet.wetGrip, wetSpin: wet.spinMul,
          softWear: soft.softWear, plainWear: plain.softWear,
          vmax: {soft:+soft.vmax.toFixed(3), wet:+wet.vmax.toFixed(3)},
          uiRows: document.querySelectorAll('.synRow.on').length};
}
"""

COMBAT_JS = r"""
() => {
  localStorage.clear(); loadMeta();
  newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1});
  APP.run.tracks[0] = 'bay';
  const R = startRace({engine:'normal', tyre:'M', aero:'mid', fuel:'mid', pit:'one'},
                      {track: trackById('bay'), seed: 3001});
  APP.screen='race'; UI.mountRace(R, {gp:false});
  let n=0; while (R.phase==='grid' && n<600) { stepRace(R,0.05); n++; }
  const p=R.player, T=R.T;
  p.lap=3; p.s=T.len*0.40; p.v=45; p.mode='normal'; p.modeT=0; p.wear=0.2;
  R.cars.forEach((c,i)=>{ if(c===p) return; c.lap=3; c.s=(p.s-200-i*70+T.len)%T.len;
    c.pitT=0; c.dnf=null; c.plan=[]; c.planDone=99; c.wear=0.2; });
  const o=R.cars.find(c=>!c.isPlayer);
  /* 9 m at 45 m/s = 0.2 s: a battle */
  o.s = p.s + 9; o.v = 45; o.lane = 0; p.lane = 0;
  for (let k=0;k<12;k++) stepRace(R,0.05);
  RACEUI.sync(R);
  const meLi=[...document.querySelectorAll('#tower li')].find(li=>li.classList.contains('me'));
  const oLi=[...document.querySelectorAll('#tower li')].find(li=>{
    const t=li.querySelector('.tn'); return t && t.textContent.indexOf(o.name)>=0; });
  const chip=document.getElementById('battleChip');
  const near={battle: R.battle ? {name:R.battle.car.name, gap:+R.battle.gapS.toFixed(2), ahead:R.battle.ahead} : null,
    meBtl: meLi ? meLi.classList.contains('btl') : false,
    oBtl: oLi ? oLi.classList.contains('btl') : false,
    badge: meLi ? (meLi.querySelector('.btlN') || {}).textContent : null,
    chip: chip.textContent, chipOn: chip.classList.contains('on'),
    battleMax: +(R.battleMax||0).toFixed(1), label: focusState(R).label};
  /* hysteresis: the man already in the fight stays a hair past 0.5 s */
  o.s = p.s + 25;
  R.battle = battleOf(R, o.id);
  const kept = {battle: !!R.battle, same: !!(R.battle && R.battle.car === o)};
  const fresh = battleOf(R);
  /* 34 m = 0.75 s: out of the battle window */
  o.s = p.s + 34;
  for (let k=0;k<2;k++) stepRace(R,0.05);
  RACEUI.sync(R);
  const meLi2=[...document.querySelectorAll('#tower li')].find(li=>li.classList.contains('me'));
  const far={battle: !!R.battle, meBtl: meLi2.classList.contains('btl'),
    chipOn: document.getElementById('battleChip').classList.contains('on')};
  /* braking sparks: a corner entry, and a straight */
  let bi=0, si=0;
  for (let i=0;i<T.n;i++) if (T.k[i]>0.02) { bi=i; break; }
  for (let i=0;i<T.n;i++) if (T.k[i]<0.002) { si=i; break; }
  p.s=bi*T.ds-30; p.v=30; p.brake=0.95; p.dnf=null; p.pitT=0;
  const cornerLvl=brakeSparkLevel(R,p);
  p.s=si*T.ds; p.v=40; p.brake=0.95;
  const straightLvl=brakeSparkLevel(R,p);
  p.s=bi*T.ds-30; p.v=0; p.brake=0.95;
  const stoppedLvl=brakeSparkLevel(R,p);
  /* the sparks really paint pixels */
  p.s=bi*T.ds-30; p.v=30; p.brake=0;
  const cv=document.getElementById('map'), g=cv.getContext('2d');
  const count=()=>{const d=g.getImageData(0,0,cv.width,cv.height).data;let m=0;
    for(let i=0;i<d.length;i+=4){const r=d[i],gg=d[i+1],bb=d[i+2];
      if(r>200&&gg>140&&gg<232&&bb<105)m++;}return m;};
  drawRace(cv,R,1.0,APP.dpr||1); const noSpark=count();
  p.brake=0.95; drawRace(cv,R,1.2,APP.dpr||1); const withSpark=count();
  /* DRS tail tag: tucked in behind a car, gold tag behind the tail */
  p.lap=o.lap; p.s=(o.s-8+T.len)%T.len; p.v=o.v; p.wear=0.2;
  for (let k=0;k<8;k++) stepRace(R,0.05);
  const draft = {on: !!p.draftOn, inZone: !!p.inZone};
  p.draftOn=false; drawRace(cv,R,1.0,APP.dpr||1); const noTag=count();
  p.draftOn=true; drawRace(cv,R,1.5,APP.dpr||1); const withTag=count();
  /* tyre limit smoke: a worn tyre smokes, a fresh one does not */
  R.parts.length=0; p.draftOn=false; p.wear=0.93; p.s=T.len*0.5; p.v=45;
  for (let k=0;k<40;k++) stepRace(R,0.05);
  const smokes=(R.parts||[]).filter(q=>q.kind==='tyresmoke').length;
  R.parts.length=0; p.wear=0.2;
  for (let k=0;k<40;k++) stepRace(R,0.05);
  const cold=(R.parts||[]).filter(q=>q.kind==='tyresmoke').length;
  return {near, far, kept, freshBattle: !!fresh, cornerLvl:+cornerLvl.toFixed(2), straightLvl:+straightLvl.toFixed(2),
    stoppedLvl:+stoppedLvl.toFixed(2), noSpark, withSpark, sparkGain:withSpark-noSpark,
    draft, noTag, withTag, tagGain:withTag-noTag, smokes, cold};
}
"""

WEATHER_JS = r"""
() => {
  function mk(weather) {
    localStorage.clear(); loadMeta();
    newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1});
    APP.run.tracks[0]='bay';
    const R = startRace({engine:'normal', tyre:'M', aero:'mid', fuel:'mid', pit:'one'},
      {track: trackById('bay'), seed: 4001, laps: 9, weather: weather});
    APP.screen='race'; UI.mountRace(R, {gp:false});
    let n=0; while (R.phase==='grid' && n<600) { stepRace(R,0.05); n++; }
    return R;
  }
  /* 1) two laps out: the call, the banner and the hint */
  const R = mk({type:'squall', rainStart:4, rainEnd:6, target:0.85, wetStart:0, squall:true});
  R.player.lap = 2; R.player.s = R.T.len * 0.1;
  for (let k=0;k<24;k++) stepRace(R,0.05);
  RACEUI.sync(R);
  const warn = {banner: R.banner ? R.banner.text : '', kind: R.banner ? R.banner.kind : '',
    radio: R.radio.some(r => /소나기|비/.test(r.text)),
    alert: R.weatherAlert ? R.weatherAlert.kind : null, warned: !!R.weather.warned,
    hint: (strategyHint(R) || {}).k, wxAlert: document.getElementById('rWx').classList.contains('alert')};
  /* 2) the squall itself floods the track faster than steady rain */
  const RT = mk({type:'squall', rainStart:3, rainEnd:6, target:0.85, wetStart:0, squall:true});
  const RN = mk({type:'shower', rainStart:3, rainEnd:6, target:0.85, wetStart:0});
  RT.player.lap = 4; RN.player.lap = 4;
  for (let k=0;k<40;k++) { stepRace(RT,0.05); stepRace(RN,0.05); }
  const squall = {rainNow: !!RT.weather.raining, wetT:+RT.weather.wet.toFixed(3), wetN:+RN.weather.wet.toFixed(3),
    banner: RT.banner ? RT.banner.text : '', squallRadio: RT.radio.some(r => /돌발|소나기/.test(r.text))};
  /* 3) drying: the slick gamble speaks, the banner says DRYING */
  const RD = mk({type:'shower', rainStart:0, rainEnd:2, target:0.7, wetStart:0.5});
  RD.player.lap = 2; RD.player.s = RD.T.len * 0.3; RD.weather.raining = false; RD.weather.stopped = true;
  RD.player.tyre.comp = 'I'; RD.weather.wet = 0.22;
  for (let k=0;k<30;k++) stepRace(RD,0.05);
  RACEUI.sync(RD);
  const dry = {banner: RD.banner ? RD.banner.text : '', kind: RD.banner ? RD.banner.kind : '',
    alert: RD.weatherAlert ? RD.weatherAlert.kind : null,
    hint: (strategyHint(RD) || {}).k, radio: RD.radio.some(r => /마르|슬릭/.test(r.text))};
  return {warn, squall, dry};
}
"""

BONUS_JS = r"""
() => {
  localStorage.clear(); loadMeta();
  newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1});
  const run = APP.run;
  run.tracks[0]='bay';
  run.own = run.own.concat(['t2','a6']);
  swapPart('tyre','t2'); swapPart('aero','a6');
  const R = startRace({engine:'normal', tyre:'S', aero:'mid', fuel:'mid', pit:'one'},
    {track: trackById('bay'), seed: 5001, laps: 3});
  APP.screen='race'; UI.mountRace(R, {gp:false});
  let n=0; while (R.phase==='grid' && n<600) { stepRace(R,0.05); n++; }
  const p=R.player, T=R.T;
  /* three passes on the spot, so the race has a most-overtakes man */
  const free = R.cars.filter(c => !c.isPlayer && !c.dnf);
  R.combo=0; R.comboT=-99;
  for (let i=0;i<3;i++) {
    const t = free[i];
    t.lap = p.lap; t.s = (p.s + 6 + T.len) % T.len; p.s = (t.s + 8) % T.len;
    p.passTarget = t.id; resolvePass(R, p);
    R.t += 2;
  }
  /* finish the race properly */
  let m=0; while (R.phase!=='done' && m<400000) { stepRace(R,0.05); m++; }
  const out = UI.pending;   /* finishRunRound already ran through RACEUI.finish? */
  return {passes: p.passes, phase: R.phase, results: R.result ? R.result.pos : null,
          passBonus: R.passBonus, passKing: R.passKing, bonusMoney: Math.round(R.bonusMoney||0),
          battleMax: +(R.battleMax||0).toFixed(1), syn: (p.spec.syn||[]).map(s=>s.name),
          laps: R.laps};
}
"""

RESULT_JS = r"""
() => {
  /* the result screen from a real finished round */
  const out = APP.pending;
  if (!out) return {ok:false};
  APP.screen='result';
  UI.renderResult(out);
  const rows = document.querySelectorAll('.whyRow').length;
  const txt = document.querySelector('#stage').innerText;
  return {ok:true, rows, bonus: out.bonus, passBonus: out.passBonus, passes: out.passes,
    hasPass: txt.indexOf('최다 추월') >= 0, hasSyn: txt.indexOf('시너지') >= 0,
    hasBattle: txt.indexOf('최장 접전') >= 0,
    sum: out.analysis ? +out.analysis.rows.reduce((s,r)=>s+r.v,0).toFixed(4) : null,
    gap: out.analysis ? +out.analysis.gap.toFixed(4) : null};
}
"""

CODEX_JS = r"""
() => {
  APP.run = APP.run || null;
  UI.codexTab = 'synergy';
  UI.screenCodex();
  const rows = [...document.querySelectorAll('.cxRow')];
  const tabs = document.querySelectorAll('.tab').length;
  const on = document.querySelectorAll('.cxRow.got').length;
  return {rows: rows.length, tabs, on, names: rows.slice(0,2).map(r=>r.innerText.split('\n')[0])};
}
"""

ANALYSIS_JS = r"""
() => {
  localStorage.clear(); loadMeta();
  newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1});
  APP.run.tracks[0]='bay';
  const R = startRace({engine:'normal', tyre:'M', aero:'mid', fuel:'mid', pit:'one'},
    {track: trackById('bay'), seed: 3001, weather:{type:'squall', rainStart:3, rainEnd:5, target:0.85, wetStart:0, squall:true}});
  APP.screen='race'; UI.mountRace(R, {gp:false});
  let n=0;
  while (!R.player.finished && !R.player.dnf && n<300000) { stepRace(R,0.05); n++; }
  const a = analyzeRace(R);
  if (!a) return {ok:false};
  const sum = a.rows.reduce((s,r)=>s+r.v,0);
  return {ok:true, rows:a.rows.length, diff:+Math.abs(sum-a.gap).toFixed(6),
          keys:a.rows.map(r=>r.k)};
}
"""


def run(p, W, H):
    tag = "%dx%d" % (W, H)
    b, pg = launch(p, W, H, 2)
    errs = []
    pg.on("pageerror", lambda e: errs.append("page:" + str(e)[:220]))
    pg.on("console", lambda m: errs.append("con:" + m.text[:160]) if m.type == "error" else None)
    open_game(pg)
    pg.wait_for_timeout(300)

    # a real finger path through the screens first
    pg.click("[data-act='new']"); pg.wait_for_timeout(200)
    pg.click("[data-act='season-go']"); pg.wait_for_timeout(300)
    chk(tag, "the setup screen opens from the title by tap",
        pg.evaluate("()=>!!document.querySelector('.poster') && !!document.querySelector('.synList')"))
    chk(tag, "six synergies are listed in the garage panel",
        pg.evaluate("()=>document.querySelectorAll('.synRow').length") == 6,
        str(pg.evaluate("()=>document.querySelectorAll('.synRow').length")))
    ovs = pg.evaluate("() => { const d=document.documentElement; return {sw:d.scrollWidth, iw:window.innerWidth}; }")
    chk(tag, "the garage panel does not push the page sideways", ovs["sw"] <= ovs["iw"] + 1, str(ovs))
    pg.click("[data-act='race-start']"); pg.wait_for_timeout(400)
    chk(tag, "the race starts from the setup button", pg.evaluate("()=>!!APP.race"))
    # real taps on the radio row: the new board must not break the calls
    pg.click("[data-act='call-push']"); pg.wait_for_timeout(160)
    chk(tag, "the push call works by tap", pg.evaluate("()=>APP.race.player.mode==='attack'"),
        str(pg.evaluate("()=>APP.race.player.mode")))
    pg.click("[data-act='call-pit']"); pg.wait_for_timeout(160)
    chk(tag, "the pit call works by tap", pg.evaluate("()=>!!APP.race.player.pitRequest"))
    pg.evaluate("()=>{const R=APP.race;let n=0;while(R.phase!=='done'&&n<200000){stepRace(R,0.05);n++;}}")
    pg.wait_for_timeout(2200)
    chk(tag, "the result screen arrives after the flag", pg.evaluate("()=>!!document.querySelector('.resHero')"))

    su = pg.evaluate(SETUP_JS)
    chk(tag, "a fresh car has no synergy", su["on"] == 0, str(su))
    chk(tag, "all six combinations are shown", su["rows"] == su["syn"] == 6, str(su))

    mo = pg.evaluate(MOUNT_JS)
    chk(tag, "soft tyre + low-wear aero turns 소프트 특화 on", "소프트 특화" in mo["softRows"], str(mo))
    chk(tag, "that combination is a real grip bonus", mo["softGrip"] > 0.03 and mo["plainSoft"] == 0, str(mo))
    chk(tag, "it softens soft-tyre wear", mo["softWear"] < 0 and mo["plainWear"] == 0, str(mo))
    chk(tag, "the wet package needs the tyre slot, so soft switches off",
        "웨트 마스터" in mo["wetRows"] and "소프트 특화" not in mo["wetRows"], str(mo["wetRows"]))
    chk(tag, "rain master + durable chassis is a real wet bonus",
        mo["wetGrip"] > 0.05 and mo["wetSpin"] < 1, str(mo))
    chk(tag, "the garage shows exactly one active synergy", mo["uiRows"] == 1, str(mo["uiRows"]))

    cb = pg.evaluate(COMBAT_JS)
    chk(tag, "a car 0.2 s away is a battle", cb["near"]["battle"] is not None and cb["near"]["battle"]["gap"] <= 0.5, str(cb["near"]))
    chk(tag, "the board highlights my row and his", cb["near"]["meBtl"] and cb["near"]["oBtl"], str(cb["near"]))
    chk(tag, "the battle badge shows the gap", cb["near"]["badge"] and float(cb["near"]["badge"]) <= 0.5, str(cb["near"]))
    chk(tag, "the battle chip names the rival", "⚔" in cb["near"]["chip"] and cb["near"]["battle"]["name"] in cb["near"]["chip"], str(cb["near"]))
    chk(tag, "the longest battle is measured", cb["near"]["battleMax"] >= 0, str(cb["near"]))
    chk(tag, "the focus strip reads BATTLE", cb["near"]["label"] == "BATTLE", str(cb["near"]["label"]))
    chk(tag, "0.75 s away is no longer a battle", cb["far"]["battle"] is False and cb["far"]["meBtl"] is False and cb["far"]["chipOn"] is False, str(cb["far"]))
    chk(tag, "the man already in the fight is kept past 0.5 s", cb["kept"]["battle"] and cb["kept"]["same"], str(cb["kept"]))
    chk(tag, "a fresh rival at 0.55 s is not a new battle", cb["freshBattle"] is False, str(cb["freshBattle"]))
    chk(tag, "braking into a corner sparks", cb["cornerLvl"] > 0.2, str(cb["cornerLvl"]))
    chk(tag, "braking on a straight does not", cb["straightLvl"] == 0, str(cb["straightLvl"]))
    chk(tag, "a stopped car does not spark", cb["stoppedLvl"] == 0, str(cb["stoppedLvl"]))
    chk(tag, "the sparks are painted on the map", cb["sparkGain"] > 10, str(cb["sparkGain"]))
    chk(tag, "a tucked-in car is drafting", cb["draft"]["on"], str(cb["draft"]))
    chk(tag, "the DRS tag is painted behind the car", cb["tagGain"] > 60, str(cb["tagGain"]))
    chk(tag, "a tyre at its limit smokes", cb["smokes"] > 0, str(cb["smokes"]))
    chk(tag, "a fresh tyre does not smoke", cb["cold"] == 0, str(cb["cold"]))

    wx = pg.evaluate(WEATHER_JS)
    w1 = wx["warn"]
    chk(tag, "the rain call is announced two laps out", w1["warned"] and "랩 뒤" in w1["banner"], str(w1))
    chk(tag, "the call is teal, on the weather band", w1["kind"] == "rain", str(w1))
    chk(tag, "the radio says the rain is coming", w1["radio"], str(w1))
    chk(tag, "the weather chip blinks", w1["wxAlert"], str(w1))
    chk(tag, "the pit wall offers the rain undercut", w1["hint"] == "rainsoon", str(w1["hint"]))
    sq = wx["squall"]
    chk(tag, "a squall floods the track faster than rain", sq["wetT"] > sq["wetN"] * 1.4, str(sq))
    chk(tag, "SQUALL is called on the banner", "SQUALL" in sq["banner"], str(sq))
    chk(tag, "the radio says it is a squall", sq["squallRadio"], str(sq))
    dr = wx["dry"]
    chk(tag, "drying is announced", "DRYING" in dr["banner"] and dr["kind"] == "dry", str(dr))
    chk(tag, "the slick gamble is offered", dr["hint"] == "drysoon", str(dr["hint"]))
    chk(tag, "the radio talks the track dry", dr["radio"], str(dr))

    an = pg.evaluate(ANALYSIS_JS)
    chk(tag, "nine gap rows still sum to the gap in the rain", an["ok"] and an["rows"] == 9 and an["diff"] < 0.001, str(an))

    bo = pg.evaluate(BONUS_JS)
    pg.wait_for_timeout(2400)
    chk(tag, "the race finished", bo["phase"] == "done", str(bo))
    chk(tag, "three passes are counted", bo["passes"] >= 3, str(bo))
    chk(tag, "the synergy runs in the race", "소프트 특화" in (bo["syn"] or []), str(bo["syn"]))
    re = pg.evaluate(RESULT_JS)
    chk(tag, "the result shows nine rows", re["ok"] and re["rows"] == 9, str(re))
    chk(tag, "many overtakes pays a bonus", (re["passBonus"] or 0) >= 300 and re["bonus"] >= 300, str(re))
    chk(tag, "the result names the overtaking bonus", re["hasPass"], str(re))
    chk(tag, "the result names the running synergy", re["hasSyn"], str(re))
    chk(tag, "the result reports the longest battle", re["hasBattle"], str(re))
    chk(tag, "the result rows sum to the gap", re["sum"] is not None and abs(re["sum"] - re["gap"]) < 0.01, str(re))

    cx = pg.evaluate(CODEX_JS)
    chk(tag, "the codex has five tabs", cx["tabs"] == 5, str(cx))
    chk(tag, "the codex lists all six synergies", cx["rows"] == 6, str(cx))
    chk(tag, "the codex marks the one in the car", cx["on"] >= 1, str(cx))

    # live frame rate, overflow and console
    pg.evaluate("""()=>{ localStorage.clear(); loadMeta();
      newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1});
      APP.run.tracks[0]='bay';
      const R = startRace({engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit:'one'},
        {track: trackById('bay'), seed: 3001});
      APP.screen='race'; UI.mountRace(R, {gp:false}); APP.freeze=false; }""")
    pg.wait_for_timeout(250)
    fps = pg.evaluate("""async () => { APP.paused=false; let n=0; const t0=performance.now();
      await new Promise(res=>{function f(){n++; if(performance.now()-t0<2500) requestAnimationFrame(f); else res();} requestAnimationFrame(f);});
      return n/((performance.now()-t0)/1000); }""")
    chk(tag, "60fps", fps >= 55, "fps=%.1f" % fps)
    ov = pg.evaluate("() => { const d=document.documentElement; return {sw:d.scrollWidth, iw:window.innerWidth}; }")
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
