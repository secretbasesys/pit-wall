/* ============ race simulation ============ */
'use strict';

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : 0);

function gripWear(w) {
  return 1 - 0.30 * Math.pow(clamp(w, 0, 1.4), 1.5);
}
function tireGrip(comp, wet) {
  const t = TIRE[comp];
  if (wet < 0.5) {
    const a = wet / 0.5;
    return t.dry * (1 - a) + t.damp * a;
  }
  const a = (wet - 0.5) / 0.5;
  return t.damp * (1 - a) + t.wet * a;
}
/* full grip factor of a compound on a surface, driver wet skill included.
   wet tyres overheat when the track dries, slicks lose more than the linear
   interpolation when it is properly wet. */
function gripOf(comp, wet, wetSkill) {
  const t = TIRE[comp];
  let g = tireGrip(comp, wet);
  if (!t.slick && wet < 0.16) g *= 1 - 0.13 * (0.16 - wet) / 0.16;
  if (t.slick && wet > 0.5) g *= 1 - 0.07 * (wet - 0.5) / 0.5;
  if (wet > 0.12) g *= 0.97 + 0.06 * clamp(((wetSkill || 0.6) - 0.5) / 0.45, 0, 1);
  return g;
}
function wearOf(comp, wet) {
  const t = TIRE[comp];
  let w = t.wear;
  if (!t.slick && wet < 0.16) w *= 1 + 1.5 * (0.16 - wet) / 0.16;
  if (t.slick && wet > 0.32) w *= 1 + 0.55 * (wet - 0.32) / 0.68;
  return w;
}
/* wet state expected n laps from now — used by the radar and the forecast */
function forecastWet(W, fromLap, lapT, n) {
  let wet = W.wet || 0, raining = !!W.raining, out = [];
  const step = lapT;
  for (let i = 1; i <= n; i++) {
    const lap = fromLap + i;
    if (!raining && W.rainStart != null && W.rainEnd != null && lap >= W.rainStart && lap < W.rainEnd) raining = true;
    if (raining) {
      wet += (W.target - wet) * Math.min(1, step / (lapT * 0.85));
      if (W.rainEnd != null && lap >= W.rainEnd) raining = false;
    } else {
      wet = Math.max(0, wet - wet * Math.min(1, step / (lapT * 1.15)));
    }
    out.push({ lap, wet, raining });
  }
  return out;
}

function carSpec(chassis, parts, driver) {
  let power = chassis.power, aero = chassis.aero, chas = chassis.chassis;
  let wearAdd = 0, pitAdd = 0, reliabMul = 1, wetAdd = 0, fuelAdd = 0;
  (parts || []).forEach(p => {
    const m = p.mod || {};
    power += m.power || 0; aero += m.aero || 0; chas += m.chassis || 0;
    wearAdd += m.wear || 0; pitAdd += m.pit || 0; fuelAdd += m.fuel || 0;
    if (m.reliab) reliabMul *= (1 - m.reliab);
    if (p.id === 't4') wetAdd = 0.08;
  });
  const dr = driver;
  /* ---- v1.7: mounted parts can pay a synergy on top of their own numbers ---- */
  const syn = synergyEffects(parts);
  const vmax = (62 + power * 0.20 + (dr.pace - 60) * 0.05) * syn.vmaxMul;
  const mu = (1.14 + aero * 0.0052 + (dr.pace - 60) * 0.0006) * syn.muMul;
  const wearRate = (0.217 * (1 + (60 - chas) * 0.005) * (1 - (dr.smooth - 60) * 0.0035) + wearAdd * 0.10) * syn.wearMul;
  const pitTime = clamp(13.0 + pitAdd + syn.pitAdd, 9, 22);
  const dnf = clamp(((0.055 - (chas - 50) * 0.0009) * reliabMul - (dr.id === 'park' ? 0.012 : 0)) * syn.dnfMul, 0.004, 0.10);
  /* who this driver is, in one word: it decides how the AI car behaves on
     track (a dive, a wet-track push, nursing a set of tyres, holding a line) */
  const style = dr.brave >= 78 ? 'attack' : dr.wet >= 82 ? 'rain' : dr.smooth >= 82 ? 'tyre' : dr.cons >= 78 ? 'steady' : 'normal';
  return {
    power, aero, chas, vmax, mu, wearRate, pitTime, dnf, fuelMod: fuelAdd + syn.fuelAdd, style,
    wet: dr.wet / 100 + wetAdd, brave: dr.brave / 100, cons: dr.cons / 100, smooth: dr.smooth / 100,
    /* synergy effects the race reads, and the list the screens show */
    softGrip: syn.softGrip, softWear: syn.softWear, wetGrip: syn.wetGrip,
    spinMul: syn.spinMul, dmgMul: syn.dmgMul,
    syn: syn.list.map(s => ({ id: s.id, name: s.name, desc: s.desc, need: s.need }))
  };
}

/* ---------- race ---------- */
function createRace(cfg) {
  const T = buildTrack(cfg.track);
  const rng = mulberry32(cfg.seed);
  const laps = cfg.laps;
  const cars = [];
  const playerSpec = cfg.playerSpec;

  function push(o) {
    cars.push(Object.assign({
      s: 0, lap: 0, v: 0, pos: 0, lane: 0, laneT: 0,
      tyre: { comp: 'M', wear: 0 }, wear: 0, fuel: 1, dmg: 0,
      mode: 'normal', modeT: 0, pitCount: 0, pitT: 0, pitRequest: false,
      press: 0, passT: 0, passTarget: null, dnf: null, finished: false, finishTime: 0,
      laps: [], lastLapT: 0, lapStart: 0, prevPos: 0, prog: 0, slot: 0,
      repairs: 0, warn: 0, spinT: 0, mistT: 0,
      brake: 0, draftOn: false, boosting: false, ecoOn: false, vPrev: 0,
      intent: 'normal', posD: 0, posDT: -999,
      boostT: 0, inZone: false, passes: 0, smokeT: 0,
      pitU: 0, pitProg: 0, pitBoxU: 0.80, pitDur: 0, stuck: 0,
      acc: { traf: 0, sc: 0, draft: 0, mist: 0, pit: 0, ideal: 0 }
    }, o));
  }

  // player
  const pEntry = cfg.playerEntry;
  push({
    id: 'P', isPlayer: true, name: pEntry.driver.name, team: pEntry.teamName, num: 1,
    img: pEntry.driver.img, carImg: pEntry.chassis.img, body: pEntry.chassis.body || 'low',
    spec: playerSpec, col: PAL.red,
    tyre: { comp: cfg.setup.tyre, wear: 0 }, fuel: cfg.fuelLoad
  });

  // rivals
  cfg.rivals.forEach((r, i) => {
    const sp = carSpec(r.chassis, [], r.driver);
    // rival tuning
    sp.vmax += r.bonus * 0.30;
    sp.mu += r.bonus * 0.006;
    push({
      id: 'R' + i, isPlayer: false, name: r.driver.name, team: r.team.name, num: 2 + i,
      img: r.driver.img, carImg: r.chassis.img, body: r.body || 'low',
      spec: sp, col: CAR_COLORS[i % CAR_COLORS.length],
      tyre: { comp: r.startTyre, wear: 0 }, fuel: 1.02,
      rivalIdx: i
    });
  });

  // starting grid: player starts from a drawn slot
  const order = cars.slice();
  shuffle(order, rng);
  /* a staggered grid: alternate sides of the road, so the start line reads as
     a grid of cars rather than one pile. They converge on the green. */
  order.forEach((c, i) => {
    c.slot = i; c.s = -i * 20; c.prog = c.s; c.startOff = i * 20;
    c.lane = (i % 2) ? 1 : -1; c.laneT = c.lane;
  });
  // fuel weight baseline
  cars.forEach(c => { c.fuelMax = c.isPlayer ? cfg.fuelMax : 1; });

  const wx = cfg.weather || { type: 'clear' };
  const state = {
    T, laps, cars, rng, t: 0, simT: 0, timeScale: cfg.timeScale,
    phase: 'grid', phaseT: 0, player: cars[0],
    weather: {
      wet: cfg.wetStart || 0, type: wx.type || 'clear', target: wx.target || 0,
      rainStart: wx.rainStart != null ? wx.rainStart : null,
      rainEnd: wx.rainEnd != null ? wx.rainEnd : null,
      /* a squall: the burst arrives with one lap of warning and floods the track */
      squall: !!wx.squall,
      raining: false, stopped: false, drySaid: 0, warned: 0, dryWarned: 0
    },
    sc: { active: false, laps: 0, timer: 0 }, radio: [], events: [], order: cars.slice(),
    plan: cfg.plan || { laps: [], done: 0 },
    call: { push: cfg.callPush != null ? cfg.callPush : 2, save: cfg.callSave != null ? cfg.callSave : 2 }, pitLost: { P: 0 }, started: false,
    officeDone: false, overtakes: 0, contact: 0, maxPos: 0, minPos: 99, refuel: !!cfg.refuel,
    round: cfg.round, finishOrder: [], highlight: null, lastLapAnnounced: 0,
    parts: [], pops: [], aiLog: [], playerPit: { lap: null }, lastAiCall: -99,
    /* v1.7: who the player is fighting right now, and how long it has lasted */
    battle: null, battleT: 0, battleMax: 0, weatherAlert: null,
    /* v1.8: every fight that ended, and whether the player won it */
    battleN: 0, battleW: 0, battleL: 0, battleLog: [], duel: null,
    /* v1.9: the moment a fight was decided, felt on the map */
    flash: null,
    /* v2.0: the season rival — one name on the timing board that means more
       than a position. cosmetic only: it never touches pace or risk. */
    rivalName: cfg.rivalName || null, rivalPasses: 0, rivalLost: 0,
    /* v1.8: the day's surface heat and wind */
    cond: cfg.cond || (typeof condFor === 'function' ? condFor(cfg.seed, cfg.track) : null),
    /* v1.9: the same wind, as a vector on the map, so the flags and streaks
       down the roadside point where the air really goes */
    wind: null,
    /* v1.6 casual layer: a nitro tank the player fills by driving well, the
       combo counter, the fastest-lap purse, and the start lights */
    nitro: 0, combo: 0, comboT: -99, comboBonus: 0, fastestBonus: 0, bonusMoney: 0,
    bestLapAll: null, bestLapBy: null, lightsLit: 0, startPress: null, startBoost: 0,
    pitMini: { hit: false }, confettiAt: null,
    stats: { sc: 0, contact: 0, spins: 0, mistakes: 0, rain: 0, rivalDnf: 0, playerDnf: 0, scPits: 0, flips: 0 },
    lapPar: cfg.lapPar || 40
  };
  state.wind = windVecOf(state.cond, T);
  /* the day's conditions hit every car the same way, so the race is fair and
     the analysis still compares like with like */
  if (state.cond) {
    const cd = state.cond;
    cars.forEach(c => {
      c.spec.vmax *= cd.vmaxMul;
      c.spec.mu *= cd.muMul || 1;
      c.spec.wearRate *= cd.wearMul;
      c.spec.fuelMod = (c.spec.fuelMod || 0) + (cd.fuelMul - 1);
      c.spec.spinMul = (c.spec.spinMul || 1) * (cd.spinMul || 1);
    });
  }
  cars.forEach(c => { c.prevProg = c.prog; c.posHist = []; c.dmgHist = []; });
  // rival pit plans (shared with the pre-race prediction)
  cars.forEach((c, i) => {
    if (c.isPlayer) return;
    const source = cfg.rivals[c.rivalIdx] || {};
    const plan = source.plan || { plan: [Math.round(cfg.laps * 0.5)], comp: 'M' };
    c.plan = plan.plan;
    c.planDone = 0;
    c.planComp = plan.comp;
    c.tyre.comp = plan.comp;
    c.tyre.wear = 0; c.wear = 0;
  });
  updateOrder(state);
  return state;
}

function shuffle(a, rng) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
}

/* ---- v1.9: the day's wind, as a vector on the map ----------------------
   The physics applies one wind to the whole field; the drawing shows it as
   flags and streaks down the roadside. A circuit has one wind, so it is
   anchored to the main straight (the start line's heading): a tail wind blows
   the way the race is run, a head wind blows against it, a cross wind across
   it. The air moves in `x,y`; the flags stream that way. */
function windVecOf(cond, T) {
  const out = { x: 0, y: 0, kph: 0, ang: null, kind: cond ? cond.wind : 'calm' };
  if (!cond || !T || !cond.wind || cond.wind === 'calm' || !(cond.kph > 0)) return out;
  const hx = T.hx[0], hy = T.hy[0];
  if (cond.wind === 'tail') { out.x = hx; out.y = hy; }
  else if (cond.wind === 'head') { out.x = -hx; out.y = -hy; }
  else { out.x = -hy; out.y = hx; }
  out.kph = cond.kph;
  out.ang = Math.atan2(out.y, out.x);
  return out;
}

function carMu(c, wet) {
  let g = gripOf(c.tyre.comp, wet, c.spec.wet) * gripWear(c.wear) * (1 - c.dmg / 520);
  /* the synergy fitted on this car, not a global bonus */
  if (c.spec.softGrip && c.tyre.comp === 'S') g *= 1 + c.spec.softGrip;
  if (c.spec.wetGrip && wet > 0.10) g *= 1 + c.spec.wetGrip * Math.min(1, wet / 0.6);
  return c.spec.mu * g;
}
/* the weight penalty is measured against a full race load, not against the
   car's own tank, so a light load really is a lighter car — and a two-stop
   car that refuels at each stop runs light for the whole race */
const FUEL_K = 0.060;
/* one whole race at a normal engine drinks FUEL_RACE: the setup screen, the
   race HUD range and the lean-mode trigger all read this one number, so what
   they promise is what the tank actually does */
const FUEL_RACE = 0.95;
/* when the fuel left cannot reach the flag the pit wall leans the engine out
   instead of letting the car stop on track: it finishes, but slower */
const LEAN_BURN = 0.68;
const LEAN_VMAX = 0.976;
function modeFuel(mode) { return mode === 'attack' ? 1.16 : mode === 'save' ? 0.90 : 1; }
function fuelPerLap(R, c, planned) {
  const mode = planned ? 1 : modeFuel(c.mode || 'normal');
  return FUEL_RACE / Math.max(3, R.laps) * (R.fuelMul || 1) * (1 + (c.spec.fuelMod || 0)) * mode;
}
/* laps of racing left in the tank, measured at a normal pace: pushing burns the
   reserve down, and when the reserve can no longer see the flag the pit wall
   leans the engine out (lean mode is a little slower but always finishes) */
function fuelRangeLaps(R, c) {
  return c.fuel / Math.max(0.0001, fuelPerLap(R, c, true) * (c.lean ? LEAN_BURN : 1));
}
/* under a safety car the whole field crawls, so a stop costs less than half of
   what it costs at racing speed — the classic cheap-stop window */
const SC_PIT_MUL = 0.45;
/* seconds of fuel going back in at a sprint stop */
const REFUEL_TIME = 0.5;
function carVmax(c, idx) {
  let v = c.spec.vmax * (1 - FUEL_K * clamp(c.fuel, 0, 1.30)) * (1 - c.dmg / 700);
  if (c.mode === 'attack') v *= 1.016;
  if (c.mode === 'save') v *= 0.982;
  /* an AI car that has decided to attack really is quicker — and pays for it
     in tyres (see the wear line in stepRace) */
  if (c.aiPush) v *= 1.009;
  if (c.aiSave) v *= 0.986;
  /* nitro burn: the loud, free-feeling few seconds the boost button buys */
  if (c.boostT > 0) v *= 1.058;
  if (c.lean) v *= LEAN_VMAX;
  if (c.fuel <= 0) v *= 0.72;
  return v;
}

/* ---------- what an AI car is doing, and why ----------
   every rival carries one visible intention at a time: it attacks when it is
   stuck behind somebody, holds the racing line when it is defending a place,
   nurses a worn set, or dives in for an undercut. The intention is not just a
   label: it changes top speed, tyre wear and how hard the car behind can pass. */
function updateIntent(R, c, dt) {
  if (c.dnf || c.finished) { c.intent = 'out'; return; }
  if (c.pitT > 0) { c.intent = 'pit'; c.aiPush = 0; c.aiSave = 0; c.aiDefend = 0; return; }
  c.lapsToPit = c.plan && c.planDone < c.plan.length ? Math.max(0, c.plan[c.planDone] - c.lap) : 99;
  if (c.isPlayer) {
    c.intent = c.mode === 'attack' ? 'push' : c.mode === 'save' ? 'save' : c.draftOn ? 'draft' : 'normal';
    c.aiPush = 0; c.aiSave = 0; c.aiDefend = 0;
    return;
  }
  const ahead = findAhead(R, c, 30);
  const behind = findBehind(R, c, 16);
  const gapA = ahead ? progOf(R, ahead) - progOf(R, c) : 999;
  const gapB = behind ? progOf(R, c) - progOf(R, behind) : 999;
  let it = 'normal';
  if (R.sc.active) it = 'sc';
  else if (behind && gapB < 13 && c.pos <= 4) it = 'defend';
  else if (c.spec.style === 'attack' && gapA < 16) it = 'push';
  else if (R.weather.wet > 0.28 && c.spec.style === 'rain' && gapA < 32) it = 'push';
  else if (c.spec.style === 'tyre' && c.wear > 0.62 && c.lapsToPit > 2) it = 'save';
  else if (gapA < 19 && c.v > 20) it = 'draft';
  c.intent = it;
  c.aiPush = it === 'push' ? 1 : 0;
  c.aiSave = it === 'save' ? 1 : 0;
  c.aiDefend = it === 'defend' ? 1 : 0;
  /* holding a line is not the same as sitting in the middle of the road:
     a defender keeps its lane, so the pack does not pile into one strip */
  if (it === 'defend' && Math.abs(c.lane) > 0.55) c.laneT = Math.sign(c.lane) * 0.55;
  /* how long it has been bottled up behind the car in front — the undercut
     trigger reads this */
  if (gapA < 20 && c.v > 25 && c.press > 0.25) c.stuck = (c.stuck || 0) + dt;
  else c.stuck = Math.max(0, (c.stuck || 0) - dt * 2);
}

/* a rival's call is logged always; it reaches the radio only when it is close
   to mattering for the player (and never twice within eight seconds) */
function aiCall(R, type, c) {
  if (!R.aiLog) R.aiLog = [];
  R.aiLog.push({ type, name: c.name, lap: c.lap, pos: c.pos, t: R.t });
  if (R.aiLog.length > 60) R.aiLog.shift();
  const near = type === 'cover' || Math.abs((c.pos || 9) - (R.player.pos || 1)) <= 3;
  if (!near) return;
  if (R.t - (R.lastAiCall || -99) < 8) return;
  R.lastAiCall = R.t;
  const tpl = type === 'undercut' ? RADIO.aiUnder[0] : type === 'cover' ? RADIO.aiCover[0] : RADIO.aiSc[0];
  R.radio.push({ lap: R.player.lap + 1, text: fmt(tpl, { n: c.name }) });
  AUD.play('radio');
}

/* smoke, sparks and rubber: aged on the race clock, no randomness (so a race
   replays the same way) */
function fxAdd(R, kind, c, n) {
  if (!R.parts) R.parts = [];
  for (let k = 0; k < n; k++) {
    R.parts.push({
      kind, s: c.s - (kind === 'skid' ? k * 1.2 : 0), lane: c.lane || 0,
      off: (((c.num * 7 + k * 13) % 9) - 4) * 1.6,
      t: R.t, life: kind === 'skid' ? 26 : kind === 'smoke' ? 3.0 : kind === 'tyresmoke' ? 1.9 : 0.8,
      seed: (c.num * 11 + k * 17) % 97
    });
  }
  while (R.parts.length > 170) R.parts.shift();
}

/* PASS! over the point of the move */
function passPop(R, c, gain) {
  if (!R.pops) R.pops = [];
  R.pops.push({
    s: c.s, off: (c.lane || 0) * 18, text: 'PASS!',
    sub: gain > 0 ? '▲' + gain : '', t: R.t, life: 2.6,
    col: c.isPlayer ? PAL.gold : PAL.cream
  });
  while (R.pops.length > 8) R.pops.shift();
}

/* the fastest a car may go right here once braking for the next 150 m is
   taken into account — the single place the race and the analysis share */
function targetSpeed(T, s0, mu, vmax) {
  let vt = vmax;
  const baseIdx = idxOf(T, s0);
  for (let d = 0; d <= 150; d += 10) {
    const i2 = (baseIdx + Math.round(d / T.ds)) % T.n;
    const lim = Math.min(vmax, Math.sqrt(mu) * T.vbase[i2]);
    const allow = Math.sqrt(lim * lim + 2 * GEO.BRAKE * d);
    if (allow < vt) vt = allow;
  }
  return vt;
}

function stepRace(R, dt) {
  if (R.phase === 'done') return;
  const T = R.T;
  R.t += dt;
  if (R.phase === 'grid') {
    /* five F1 start lamps light one at a time over 1.5 s, then go out. The
       player may tap [스타트!] for a rocket launch: the sim records the moment
       of the tap and judges it when the lamps go out. */
    R.gridT = (R.gridT || 0) + dt;
    const ts = Math.max(1, R.timeScale || 1);
    const LO = 1.8 * ts;                      // lights out, in sim seconds
    R.lightsOutT = LO;
    const lit = Math.min(5, Math.floor(R.gridT / (0.30 * ts)));
    if (lit > (R.lightsLit || 0)) { R.lightsLit = lit; AUD.play('count'); }
    if (R.gridT >= LO) {
      R.phase = 'green'; R.started = true;
      R.lightsLit = 0;
      R.goT = R.t;
      R.cars.forEach(c => { c.laneT = 0; });
      R.radio.push({ lap: 0, text: RADIO.green[0] });
      if (R.setupFix) R.radio.push({ lap: 1, text: R.setupFix.why });
      R.banner = { text: 'LIGHTS OUT', t0: (typeof performance !== 'undefined' ? performance.now() : 0), dur: 1000 };
      AUD.play('go');
      /* judge the start a tap asked for: a tap on the lamps-out moment is a
         rocket start, a tap far too early is a jump start and gets nothing */
      if (R.startPress != null && !R.startBoost) {
        const d = LO - R.startPress;           // > 0 means tapped early
        if (d <= 0.45 * ts && d >= -0.40 * ts) applyStartBoost(R);
      }
    }
    return;
  }

  // ---------- weather: rain arrives, then the track dries in stages ----------
  const W = R.weather;
  const lapT = Math.max(14, R.lapPar || 40);
  const plap = R.player.lap;
  /* ---- v1.7 weather drama: the radar call, then the burst, then the drying ----
     the audience is told before it happens, so the next stop reads as a decision */
  const untilRain = (W.rainStart != null && !W.raining && !W.stopped) ? W.rainStart - plap : null;
  if (untilRain != null && untilRain > 0 && untilRain <= 2 && !W.warned) {
    W.warned = 1;
    R.radio.push({ lap: plap + 1, text: fmt(RADIO.rainSoon[0], { n: untilRain }) });
    R.banner = { text: '비 ' + untilRain + '랩 뒤', t0: nowMs(), dur: 1700, kind: 'rain' };
    R.weatherAlert = { kind: 'rain', lap: plap, n: untilRain, t: R.t };
    R.stats.wxDrama = (R.stats.wxDrama || 0) + 1;
    AUD.play('radio');
  }
  if (W.rainStart != null && !W.raining && !W.stopped && plap >= W.rainStart) {
    W.raining = true;
    R.stats.rain = 1;
    R.radio.push({ lap: plap + 1, text: R.rng() < 0.5 ? RADIO.rainNow[0] : RADIO.rainNow[1] });
    R.banner = { text: W.squall ? 'SQUALL!' : 'RAIN', t0: nowMs(), dur: 1600, kind: 'rain' };
    R.events.push({ t: R.t, type: 'rain' });
  }
  if (W.raining) {
    /* a squall floods the track in half a lap; steady rain takes a lap and a half */
    const ramp = W.squall ? 0.42 : 0.85;
    W.wet = Math.min(W.target, W.wet + (W.target - W.wet) * Math.min(1, dt / (lapT * ramp)));
    if (W.squall && !W.squallSaid) {
      W.squallSaid = 1;
      R.radio.push({ lap: plap + 1, text: RADIO.squall[0] });
      R.events.push({ t: R.t, type: 'squall' });
      AUD.play('radio');
    }
    if (W.rainEnd != null && plap >= W.rainEnd) {
      W.raining = false; W.stopped = true;
      R.radio.push({ lap: plap + 1, text: RADIO.dry[0] });
      R.events.push({ t: R.t, type: 'drying' });
    }
  } else if (W.wet > 0.002) {
    W.wet = Math.max(0, W.wet - W.wet * Math.min(1, dt / (lapT * 1.15)));
    /* the other half of the drama: the track is coming back to the slicks */
    if (W.wet < 0.24 && !W.dryWarned && R.t > 2 && W.stopped) {
      W.dryWarned = 1;
      R.radio.push({ lap: plap + 1, text: RADIO.dryingSoon[0] });
      R.banner = { text: 'DRYING', t0: nowMs(), dur: 1500, kind: 'dry' };
      R.weatherAlert = { kind: 'dry', lap: plap, t: R.t };
      R.stats.wxDrama = (R.stats.wxDrama || 0) + 1;
      AUD.play('radio');
    }
    if (W.wet < 0.09 && !W.drySaid) {
      W.drySaid = 1;
      R.radio.push({ lap: plap + 1, text: RADIO.dryDone[0] });
    }
  }

  // safety car
  if (R.sc.active) {
    R.sc.timer -= dt;
    if (R.sc.timer <= 0) {
      R.sc.active = false;
      if (R.sc.order) {
        const after = R.order.map(c => c.id);
        let swaps = 0;
        for (let i = 0; i < R.sc.order.length; i++) for (let j = i + 1; j < R.sc.order.length; j++) {
          if (after.indexOf(R.sc.order[i]) > after.indexOf(R.sc.order[j])) swaps++;
        }
        R.stats.flips += swaps;
      }
      R.radio.push({ lap: R.player.lap + 1, text: RADIO.scIn[0] });
      R.events.push({ t: R.t, type: 'scin' });
      R.banner = { text: 'GREEN', t0: (typeof performance !== 'undefined' ? performance.now() : 0), dur: 900 };
    }
  }

  // per car physics
  for (const c of R.cars) {
    if (c.dnf || c.finished) continue;
    if (c.pitT > 0) {
      c.pitT -= dt;
      c.pitAcc = (c.pitAcc || 0) + dt;
      c.v = 0;
      c.brake = 0.85; c.boosting = false; c.ecoOn = false; c.draftOn = false;
      c.intent = 'pit';
      const frac = c.pitDur ? clamp(1 - c.pitT / c.pitDur, 0, 1) : 1;
      c.pitProg = frac;
      /* drive to the box, sit in it, pull out: the pit lane is where the car
         is drawn, so the stop is a thing you watch rather than a freeze */
      const boxU = c.pitBoxU || 0.82, u0 = c.pitU0 || 0.78;
      const ease = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 2);
      c.pitU = frac < 0.28 ? u0 + (boxU - u0) * ease(frac / 0.28)
        : frac < 0.76 ? boxU
          : boxU + (1 - boxU) * ease((frac - 0.76) / 0.24);
      if (c.pitT <= 0) {
        c.tyre.comp = c.nextComp || c.tyre.comp;
        c.tyre.wear = 0; c.wear = 0;
        if (c.isPlayer && R.refuel) { c.fuel = c.fuelMax; c.lean = false; if (R.radio) R.radio.push({ lap: c.lap + 1, text: RADIO.refuel[0] }); }
        if (c.dmg > 0) { c.dmg = Math.max(0, c.dmg - DMG.repair); c.repairs++; }
        c.s += (c.pitExitM || 26); // pit exit: rejoins down the lane, not on the pitch box
        c.recovPit = 3.0; c.ghostT = 2.6; c.outLapT = 2;
        c.pitU = 1; c.pitProg = 0;
        if (c.isPlayer) R.radio.push({ lap: c.lap + 1, text: c.repairs ? RADIO.repair[0] : RADIO.pit[1] });
      }
      continue;
    }
    updateIntent(R, c, dt);
    c.boosting = !R.sc.active && c.v >= 0 && ((c.isPlayer && (c.mode === 'attack' || c.boostT > 0)) || (!c.isPlayer && c.aiPush));
    c.ecoOn = c.mode === 'save' || (!c.isPlayer && c.aiSave);
    const mu = carMu(c, W.wet) * (T.def.corner || 1);
    const vmaxBase = carVmax(c, 0);
    if (c.modeT > 0) { c.modeT -= dt; if (c.modeT <= 0) c.mode = 'normal'; }
    if (c.boostT > 0) { c.boostT -= dt; if (c.boostT < 0) c.boostT = 0; }

    // drafting
    const ahead = findAhead(R, c, 45);
    const drafting = !!(ahead && !ahead.dnf);
    /* the slipstream only paints between cars that are really tucked in —
       18 m, the distance the draft is worth something at */
    c.draftOn = !!(drafting && ahead && !ahead.dnf && ahead.pitT <= 0 && c.v > 12 && !R.sc.active &&
      (progOf(R, ahead) - progOf(R, c)) < 19);
    /* a boost zone down the straight is worth a little more in the tow */
    c.inZone = !!zoneAt(T, c.s);
    const dft = 1.028 + ((R.cond && R.cond.draftAdd) || 0);
    const vmaxDraft = drafting ? vmaxBase * (c.inZone ? dft + 0.016 : dft) : vmaxBase;
    /* ---- the nitro tank: slipstream, lifting for the corners, and the
       boost zone itself pour charge back in (F1 Clash's power unit bar,
       made loud) ---- */
    if (c.isPlayer) {
      let gain = 0;
      if (c.draftOn) gain += 4.4;
      if (c.mode === 'save' && !R.sc.active) gain += 2.6;
      if (c.inZone && c.v > 30) gain += 1.4;
      if (gain > 0) R.nitro = Math.min(100, (R.nitro || 0) + gain * dt);
    }

    // safety car: the leader crawls, the rest close up until they are on its gearbox
    let vmaxC = vmaxDraft;
    if (R.sc.active) {
      const gapA = ahead ? progOf(R, ahead) - progOf(R, c) : 999;
      let cap = 24;
      if (gapA > 14) cap = 45;
      else if (gapA < 7) cap = 22;
      vmaxC = Math.min(vmaxDraft, cap);
    }

    // lookahead braking, then the traffic cap — each cap is measured so the
    // result screen can name what took the time
    const s0 = c.s;
    const vtFree = targetSpeed(T, s0, mu, vmaxBase);
    const vtDraft = drafting ? targetSpeed(T, s0, mu, vmaxDraft) : vtFree;
    const vtSc = vmaxC !== vmaxDraft ? targetSpeed(T, s0, mu, vmaxC) : vtDraft;
    let vt = vtSc;
    // traffic cap
    let trafficCap = false;
    if (ahead && !ahead.dnf && ahead.pitT <= 0) {
      const gap = progOf(R, ahead) - progOf(R, c);
      if (gap > -2 && gap < 16 && !(c.passT > 0 && c.passTarget === ahead.id)) {
        /* fresh rubber can sit closer through the corner: without this a car
           that has just stopped simply queues up again behind the worn car */
        const freshAhead = clamp(ahead.wear - c.wear - 0.15, 0, 0.4);
        const cap = ahead.v + 1.2 + freshAhead * 2.2;
        if (cap < vt) { vt = cap; trafficCap = true; }
        if (!R.sc.active) c.press += dt * pressRate(R, c, ahead);
      }
    }
    if (c.passT > 0) {
      c.passT -= dt;
      vt *= 1.012;
      if (c.passT <= 0) resolvePass(R, c);
    }
    if (c.v < vt) c.v = Math.min(vt, c.v + GEO.ACCEL * dt * (c.mode === 'attack' ? 1.06 : 1));
    else c.v = Math.max(vt, c.v - GEO.BRAKE * dt);
    /* brake lights come on whenever the car is actually slowing down */
    const dvNow = c.v - (c.vPrev || c.v);
    c.brake = dvNow < -0.25 ? clamp(-dvNow * 0.95, 0.18, 1) : Math.max(0, (c.brake || 0) - dt * 2.6);
    c.vPrev = c.v;

    const prevS = c.s;
    c.s += c.v * dt;
    c.prog += c.v * dt;

    /* ---- ledger: where the un-modelled time goes ----
       three shadow copies of this car run the same speed profile with no
       traffic (free), with the slipstream (draft) and with the safety car
       (sc); the difference between them is what each one really cost */
    if (!c.acc) c.acc = { traf: 0, sc: 0, draft: 0, mist: 0, pit: 0, ideal: 0 };
    {
      const A = GEO.ACCEL * dt * (c.mode === 'attack' ? 1.06 : 1);
      const adv = (v0, target) => v0 < target ? Math.min(target, v0 + A) : Math.max(target, v0 - GEO.BRAKE * dt);
      c.vShF = adv(c.vShF || 0, vtFree);
      c.vShD = adv(c.vShD || 0, vtDraft);
      c.vShS = adv(c.vShS || 0, vtSc);
      const ds = c.v * dt;
      const T1 = (v) => ds / Math.max(1, v);
      c.acc.ideal = (c.acc.ideal || 0) + T1(c.vShF);
      c.acc.draft += T1(c.vShD) - T1(c.vShF);
      c.acc.sc += T1(c.vShS) - T1(c.vShD);
      const lost = T1(c.v) - T1(c.vShS);
      if (c.spinT > 0 || c.mistT > 0) c.acc.mist += lost;
      else if (c.recovPit > 0) { c.acc.pit += lost; c.recovPit -= dt; }
      else c.acc.traf += lost;
    }

    // wear + fuel
    const lapFrac = (c.v * dt) / T.len;
    c.wear += lapFrac * c.spec.wearRate * T.def.wear * wearOf(c.tyre.comp, W.wet) *
      (c.mode === 'attack' ? 1.45 : c.mode === 'save' ? 0.68 : 1) * (1 + W.wet * 0.15) *
      (c.aiPush ? 1.12 : c.aiSave ? 0.78 : 1) *
      (c.tyre.comp === 'S' ? (1 + (c.spec.softWear || 0)) : 1);
    c.tyre.wear = c.wear;
    /* ---- the tyre is past its limit: it smokes, and you can see it from the
       pit wall before the lap time tells you ---- */
    if (c.wear > 0.74 && c.v > 14 && !R.sc.active) {
      c.smokeT = (c.smokeT || 0) + dt;
      if (c.smokeT > (c.wear > 0.90 ? 0.24 : 0.44)) {
        c.smokeT = 0;
        if ((R.parts || []).length < 150) fxAdd(R, 'tyresmoke', c, 1);
      }
    }
    /* lean out before the tank is empty: the pit wall reads the range the same
       way the HUD does, so a light load never dies silently on track */
    const lapsToGo = (R.laps - c.lap) - clamp(c.s / R.T.len, 0, 1);
    /* a plan that puts fuel back in only has to reach the next box, not the
       flag: counting the whole race here made every sprint stint lean out */
    let horizon = lapsToGo;
    if (c.isPlayer && R.refuel && R.plan && R.plan.done < R.plan.laps.length) {
      const toStop = R.plan.laps[R.plan.done] - c.lap - clamp(c.s / R.T.len, 0, 1);
      horizon = Math.min(horizon, Math.max(0.1, toStop) + 0.2);
    }
    /* a stop is booked or being served: the tank is about to be filled, so
       the next horizon is the stop itself, not the one after it */
    if (!c.lean && !c.pitRequest && c.pitT <= 0 && horizon > 0 && fuelRangeLaps(R, c) < horizon + 0.25) {
      c.lean = true;
      if (c.isPlayer) {
        R.stats.lean = (R.stats.lean || 0) + 1;
        R.radio.push({ lap: c.lap + 1, text: RADIO.lean[0] });
      }
    }
    const burn = (1 + (c.spec.fuelMod || 0)) * (c.lean ? LEAN_BURN : 1);
    c.fuel = Math.max(0, c.fuel - lapFrac * (FUEL_RACE / Math.max(3, R.laps)) * (R.fuelMul || 1) * modeFuel(c.mode) * burn);

    // wet-track mistakes: slicks + pushing = spin (visible, survivable, damages the car)
    const slick = TIRE[c.tyre.comp].slick;
    if (!R.sc.active && c.spinT <= 0 && W.wet > 0.28 && slick) {
      const risk = 0.0032 * (W.wet - 0.28) / 0.72 * (c.mode === 'attack' ? 1.8 : c.mode === 'save' ? 0.5 : 1)
        * (0.6 + c.spec.brave * 0.8) * (1.25 - c.spec.cons * 0.5) * (c.spec.spinMul || 1);
      if (R.rng() < risk * dt) {
        c.spinT = 2.2; c.mistT = 3.0;
        c.v *= 0.35;
        c.dmg += 4 + R.rng() * 7; c.spd=(c.spd||0)+11;
        c.laneT = R.rng() < 0.5 ? -1 : 1;
        R.stats.spins++;
        R.events.push({ t: R.t, type: 'spin', car: c.name });
        fxAdd(R, 'skid', c, 2); fxAdd(R, 'smoke', c, 3);
        if (c.isPlayer) {
          R.radio.push({ lap: c.lap + 1, text: RADIO.spin[0] });
          AUD.play('crash');
        }
      }
    }
    if (c.spinT > 0) c.spinT -= dt;
    if (c.mistT > 0) c.mistT -= dt;
    /* rubber and smoke keep coming off the tyre while the car is out of shape */
    if (c.spinT > 0 || c.mistT > 0) {
      c.skidT = (c.skidT || 0) + dt;
      if (c.skidT > 0.14) { c.skidT = 0; fxAdd(R, 'skid', c, 1); if (c.mistT > 0) fxAdd(R, 'smoke', c, 1); }
    }

    // driver mistakes: worn tyres, pushing, slicks on a damp surface, and
    // pressure from the car right behind (choking)
    if (!R.sc.active && c.spinT <= 0 && c.lap > 0) {
      const worn = c.wear > 0.58;
      const push = c.mode === 'attack' || c.press > 0.9;
      const damp = W.wet > 0.2 && slick;
      const carBehind = findBehind(R, c, 11);
      let choke = 0;
      if (carBehind) {
        const close = 1 - clamp((progOf(R, c) - progOf(R, carBehind)) / 11, 0, 1);
        choke = close * (0.45 + (1 - c.spec.cons) * 0.9) * (c.lap >= R.laps - 2 ? 1.25 : 1);
      }
      if (worn || push || damp || choke > 0.6) {
        let risk = 0;
        if (worn) risk += (c.wear - 0.58) * 0.0105;
        if (push) risk += 0.0011;
        if (damp) risk += 0.0012;
        if (choke > 0.6) risk += 0.0007 * choke;
        risk *= (1.25 - c.spec.cons * 0.55) * (c.spec.spinMul || 1);
        if (R.rng() < risk * dt) {
          const chokeHit = choke > 0.6 && !worn && !damp;
          c.spinT = chokeHit ? 1.15 : 1.6; c.mistT = chokeHit ? 1.8 : 2.6;
          c.v *= chokeHit ? 0.68 : 0.55;
          const dd = chokeHit ? R.rng() * 2 : 4 + R.rng() * 8; c.dmg += dd; c.mkd=(c.mkd||0)+dd;
          R.stats.mistakes = (R.stats.mistakes || 0) + 1;
          R.events.push({ t: R.t, type: 'mistake', car: c.name });
          fxAdd(R, 'skid', c, 1); if (!chokeHit) fxAdd(R, 'smoke', c, 2);
          if (c.isPlayer) {
            R.radio.push({ lap: c.lap + 1, text: choke > 0.4 ? RADIO.choke[0] : RADIO.spin[1] });
            AUD.play('crash');
          }
          if (chokeHit) R.stats.chokes = (R.stats.chokes || 0) + 1;
        }
      }
    }

    // lap crossing
    if (c.s >= T.len) {
      c.s -= T.len;
      c.lap++;
      if (c.outLapT > 0) c.outLapT--;
      const lapT2 = R.t - c.lapStart;
      c.lapStart = R.t;
      /* the fastest lap of the race is purple and pays: the one number every
         casual racer chases */
      if (c.lap >= 2 && !(c.outLapT > 0) && lapT2 > 5) {
        if (R.bestLapAll == null || lapT2 < R.bestLapAll - 1e-6) {
          R.bestLapAll = lapT2;
          R.bestLapBy = c.id;
          if (c.isPlayer) {
            R.fastestBonus = (R.fastestBonus || 0) + 500;
            R.bonusMoney = (R.bonusMoney || 0) + 500;
            R.banner = { text: 'FASTEST LAP ' + fmtLap(lapT2), t0: (typeof performance !== 'undefined' ? performance.now() : 0), dur: 1900, kind: 'fast' };
            R.pops.push({ s: c.s, off: 0, text: 'FASTEST LAP', sub: '+₩500', t: R.t, life: 3.0, col: '#c9a2ff', big: true, dy: 16 });
            R.radio.push({ lap: c.lap + 1, text: '패스티스트 랩! ' + fmtLap(lapT2) + ' — 보너스 500.' });
            AUD.play('fast');
          }
        }
      }
      const acc = c.acc || { traf: 0, sc: 0, draft: 0, mist: 0, pit: 0 };
      const st0 = c.lapState || { wear: 0, dmg: 0, fuel: c.fuelMax || 1, comp: c.tyre.comp };
      c.laps.push({ t: lapT2, wear: c.wear, comp: c.tyre.comp, wet: W.wet, mode: c.mode, dmg: c.dmg, fuel: c.fuel, lap: c.lap, v: c.v, pit: c.pitAcc || 0,
        wear0: st0.wear, dmg0: st0.dmg, fuel0: st0.fuel, comp0: st0.comp, pre: c.lap === 1 ? (c.startOff || 0) : 0,
        traf: acc.traf || 0, sc: acc.sc || 0, draft: acc.draft || 0, mist: acc.mist || 0, pitx: acc.pit || 0, ideal: acc.ideal || 0 });
      c.lapState = { wear: c.wear, dmg: c.dmg, fuel: c.fuel, comp: c.tyre.comp };
      c.pitAcc = 0;
      c.acc = { traf: 0, sc: 0, draft: 0, mist: 0, pit: 0, ideal: 0 };
      c.posHist.push(c.pos || 1);
      c.dmgHist.push(c.dmg);
      // planned pit stop
      if (c.isPlayer) {
        if (R.plan.done < R.plan.laps.length && c.lap === R.plan.laps[R.plan.done]) {
          c.pitRequest = true; R.plan.done++;
        }
      } else if (c.plan && c.planDone < c.plan.length) {
        const due = c.plan[c.planDone] - c.lap;
        /* rivals react to the weather on their own */
        if (weatherWantsPit(R, c) && R.rng() < 0.42 + c.spec.cons * 0.4) {
          c.pitRequest = true; c.weatherPit = true; c.planDone++;
        }
        /* a tyre whisperer stretches the stop by one lap when the rubber is
           still there — that is the one-stop hold made real */
        if (!c.pitRequest && due === 1 && c.spec.style === 'tyre' && c.wear < 0.62 &&
          c.lap < R.laps - 3 && !c.holdDone) {
          c.plan[c.planDone] += 1; c.holdDone = 1;
        }
        /* undercut: bottled up behind a car for a while, so stop early */
        if (!c.pitRequest && due >= 1 && due <= 2 && c.stuck > 20 && c.wear > 0.34 &&
          c.lap >= 2 && c.lap < R.laps - 3 && R.weather.wet < 0.25 && !c.underCut) {
          c.pitRequest = true; c.planDone++; c.underCut = 1;
          aiCall(R, 'undercut', c);
        /* counter the player's undercut on the very next lap */
        } else if (!c.pitRequest && R.playerPit.lap != null && c.lap === R.playerPit.lap + 1 &&
          due >= 1 && due <= 3 && Math.abs(c.pos - R.player.pos) <= 2 && c.lap < R.laps - 2) {
          c.pitRequest = true; c.planDone++; c.counter = 1;
          aiCall(R, 'cover', c);
        /* safety car: the cheap stop, so the field piles in */
        } else if (!c.pitRequest && R.sc.active && c.pitCount < 2 && c.wear > 0.30 &&
          c.lap < R.laps - 3 && R.rng() < 0.55) {
          c.pitRequest = true; c.planDone++; c.scPit = 1;
          aiCall(R, 'scpit', c);
        /* or simply the lap this car planned all along */
        } else if (!c.pitRequest && due <= 0 && !weatherWantsPit(R, c)) {
          c.pitRequest = true; c.planDone++;
        }
      }
      /* no stop left on the plan but the tyres are gone: come in anyway
         rather than crawling to the flag on canvas */
      if (!c.isPlayer && !c.pitRequest && c.planDone >= (c.plan ? c.plan.length : 0) &&
        c.wear > 0.78 && c.lap < R.laps - 3 && c.pitCount < 3) {
        c.pitRequest = true; c.planDone = c.plan ? c.plan.length : 0; c.emergency = 1;
      }
      if (c.isPlayer && c.lap === R.laps - 1 && R.lastLapAnnounced < 1) {
        R.lastLapAnnounced = 1; R.radio.push({ lap: c.lap + 1, text: RADIO.last[0] });
      }
      if (c.isPlayer && c.wear > 0.72 && c.wear < 0.78 && c.pitCount < 2) {
        R.radio.push({ lap: c.lap + 1, text: RADIO.tyre[0] });
      }
      if (c.isPlayer && c.fuel <= 0.02 && c.fuel > -0.1) R.radio.push({ lap: c.lap + 1, text: RADIO.fuel[0] });
      if (c.isPlayer && c.dmg >= DMG.warn && c.warn === 0) {
        c.warn = 1; R.radio.push({ lap: c.lap + 1, text: RADIO.dmgWarn[0] });
      }
      if (c.isPlayer && c.dmg >= DMG.danger && c.warn === 1) {
        c.warn = 2; R.radio.push({ lap: c.lap + 1, text: RADIO.dmgDanger[0] });
      }
      if (c.isPlayer && c.dmg < DMG.warn) c.warn = 0;

      // reliability + accumulated damage
      let failed = false;
      if (R.rng() < c.spec.dnf * 0.057) failed = true;
      if (!failed && c.dmg > DMG.dnfFrom) {
        const p = clamp((c.dmg - DMG.dnfFrom) / 44, 0, 0.55) * 0.215;
        if (R.rng() < p) failed = true;
      }
      if (failed) {
        c.dnf = { lap: c.lap, reason: c.dmg > DMG.dnfFrom ? '손상' : '기계' };
        if (c.isPlayer) { R.radio.push({ lap: c.lap, text: RADIO.fail[0] }); R.stats.playerDnf = 1; }
        else {
          R.stats.rivalDnf++;
          R.events.push({ t: R.t, type: 'dnf', car: c.name });
          if (!R.sc.active && R.rng() < 0.62) deploySC(R, 'dnf');
        }
        continue;
      }
      if (c.lap >= R.laps) {
        c.finished = true;
        c.finishTime = R.t;
        R.finishOrder.push(c);
        if (c.isPlayer) {
          R.phase = 'playerDone'; R.phaseT = 0;
          /* the flag: confetti over the track once the line is crossed */
          if (!c.dnf) R.confettiAt = (typeof performance !== 'undefined' ? performance.now() : 0);
        }
      }
    }

    // pit entry at line
    if (c.pitRequest) {
      c.pitRequest = false;
      c.pitCount++;
      const repair = c.dmg > 15 ? DMG.repairTime : 0;
      /* putting fuel in is not free: the sprint plan pays a little for it */
      const fuelTime = (c.isPlayer && R.refuel) ? REFUEL_TIME : 0;
      /* driving the lane costs time too: the merge point moves with the lane,
         so the seconds it takes to cover it go back on the stop */
      const laneSpec = pitLaneSpec(T);
      R.laneComp = Math.max(0, laneSpec.exit - 26) / 44;
      /* the lane drive is part of the stop, so the safety car shortens it too */
      c.pitT = (c.spec.pitTime + R.laneComp) * (R.sc.active ? SC_PIT_MUL : 1) + repair + fuelTime;
      c.nextComp = chooseNextTyre(R, c);
      /* the stop is served on the pit lane: roll in, sit in this car's box,
         pull out. The time lost is still exactly pitT. */
      c.pitDur = c.pitT; c.pitProg = 0;
      /* the lane and the boxes are laid out from the same track spec the
         drawing uses, so a car rolls to a real box and leaves at the merge */
      const lane = pitLaneSpec(T);
      c.pitU0 = 1 - lane.exit / lane.total;
      c.pitExitM = lane.exit;
      c.pitU = c.pitU0;
      c.pitBoxU = Math.min(0.985, c.pitU0 + 0.045 + (c.num % 5) * 0.036);
      c.stuck = 0;
      R.events.push({ t: R.t, type: 'pit', car: c.name });
      if (R.sc.active) R.stats.scPits++;
      if (c.isPlayer) {
        R.pitLost.P += c.pitT;
        R.playerPit = { lap: c.lap, t: R.t };
        R.pitMini = { hit: false, t0: R.t };
        R.radio.push({ lap: c.lap + 1, text: RADIO.pit[0] });
        AUD.play('pit');
      }
    }
  }

  // contact (a car just out of the pit box is blended back in, not rear-ended)
  for (let i = 0; i < R.cars.length; i++) {
    const a = R.cars[i];
    if (a.ghostT > 0) a.ghostT -= dt;
    if (a.dnf || a.finished || a.pitT > 0 || a.ghostT > 0) continue;
    for (let j = i + 1; j < R.cars.length; j++) {
      const b = R.cars[j];
      if (b.dnf || b.finished || b.pitT > 0 || b.ghostT > 0) continue;
      const gap = Math.abs(progOf(R, a) - progOf(R, b));
      if (gap < 4.6 && Math.abs(a.lane - b.lane) < 0.5 && Math.abs(a.v - b.v) > 3.5) {
        const risky = (0.5 + a.spec.brave * 0.5) * (0.5 + b.spec.brave * 0.5);
        if (R.rng() < 0.115 * risky) {
          const dmg = 5 + R.rng() * 13;
          const da = dmg * (a.spec.dmgMul || 1), db = dmg * 0.6 * (b.spec.dmgMul || 1);
          a.dmg += da; b.dmg += db;
          a.dev = (a.dev || 0) + da; b.dev = (b.dev || 0) + db; a.devN = (a.devN || 0) + 1; b.devN = (b.devN || 0) + 1;
          a.v *= 0.86; b.v *= 0.9;
          a.laneT = a.lane > 0 ? 1.6 : -1.6;
          R.contact++; R.stats.contact++;
          fxAdd(R, 'spark', a, 3); fxAdd(R, 'smoke', a, 1);
          if (a.isPlayer || b.isPlayer) { R.radio.push({ lap: R.player.lap + 1, text: RADIO.contact[0] }); AUD.play('crash'); }
          R.events.push({ t: R.t, type: 'contact' });
          if (!R.sc.active && (a.dmg > DMG.terminal || b.dmg > DMG.terminal) && R.rng() < 0.26) deploySC(R, 'crash');
        }
      }
    }
  }

  // lane easing
  for (const c of R.cars) {
    if (Math.abs(c.lane - c.laneT) > 0.01) c.lane += (c.laneT - c.lane) * Math.min(1, dt * 3);
    else c.lane = c.laneT;
  }

  updateOrder(R);

  /* ---- v1.7: who is the player really fighting? a battle is a car within
     half a second either way, and the board says so before you work it out ----
     v1.8: when the fight ends, the pit wall records who won it ---- */
  const prevB = R.battle ? R.battle.car : null;
  const wasB = prevB && prevB.id;
  R.battle = battleOf(R, wasB || null);
  trackDuel(R, dt);
  if (R.battle) {
    R.battleT = (R.battleT || 0) + dt;
    if (R.battleT > (R.battleMax || 0)) R.battleMax = R.battleT;
    if (wasB !== R.battle.car.id && R.t - (R.lastBattleRadio || -99) > 9 && R.player.lap > 0) {
      R.lastBattleRadio = R.t;
      R.radio.push({ lap: R.player.lap + 1, text: fmt(RADIO.battle[0], { n: josa(R.battle.car.name, '과', '와') }) });
    }
  } else R.battleT = 0;

  // player finish / dnf -> brief outro
  if (R.phase === 'playerDone') {
    R.phaseT += dt;
    if (R.phaseT > 1.2) R.phase = 'done';
  }
  if (R.player.dnf) { R.phase = 'done'; }
  if (R.phase === 'done' && !R.officeDone) { R.officeDone = true; finishRace(R); }
}

/* does this car want a different compound right now? */
function weatherWantsPit(R, c) {
  const wet = R.weather.wet;
  const t = TIRE[c.tyre.comp];
  if (t.slick && wet > 0.34 && c.lap < R.laps - 1) return true;
  if (!t.slick && wet < 0.11 && c.lap < R.laps - 1) return true;
  return false;
}

function chooseNextTyre(R, c) {
  const wet = R.weather.wet;
  if (wet > 0.55) return 'W';
  if (wet > 0.22) return 'I';
  if (c.isPlayer) {
    /* the two-stop plan is a sprint plan: fresh softs every stint */
    if (R.setup && R.setup.pit === 'two') return 'S';
    /* otherwise the crew fits the softest compound that will last to the
       next stop (or the flag) — no more arriving on a tyre that is gone */
    const next = R.plan && R.plan.done < R.plan.laps.length ? R.plan.laps[R.plan.done] : R.laps;
    const rem = Math.max(1, next - c.lap);
    for (const comp of ['S', 'M', 'H']) {
      const endWear = c.spec.wearRate * (R.T.def.wear || 1) * TIRE[comp].wear * rem;
      if (endWear <= 0.85) return comp;
    }
    return 'H';
  }
  return c.planComp || 'M';
}

function progOf(R, c) { return c.lap * R.T.len + c.s; }

/* the nearest car within BATTLE_GAP seconds of the player, either side.
   Nothing to do with the gap to the leader: it is the man you are actually
   racing, and it is what the timing board highlights. */
/* a little hysteresis on the car already in the fight: the gap jitters by a
   few hundredths every frame, and a chip that blinks on and off at 0.50 s is
   worse than no chip at all */
function battleOf(R, keepId) {
  const p = R.player;
  if (!p || p.dnf || p.finished || p.pitT > 0) return null;
  const pp = progOf(R, p);
  let best = null;
  for (const o of R.cars) {
    if (o === p || o.dnf || o.finished || o.pitT > 0 || (o.ghostT || 0) > 0) continue;
    const d = Math.abs(progOf(R, o) - pp);
    const g = d / Math.max(20, Math.max(p.v || 0, o.v || 0));
    const limit = (keepId && o.id === keepId) ? BATTLE_GAP * 1.12 : BATTLE_GAP;
    if (g <= limit && (!best || g < best.gapS)) {
      best = { car: o, gapS: g, m: d, ahead: progOf(R, o) > pp };
    }
  }
  return best;
}
/* a fight just ended: did the player come out of it ahead?
   Only a real fight counts. v1.9 raised the bar, because a long pack on a long
   track used to stack up sixteen "battles" in one race: the fight has to last
   DUEL_MIN seconds against the car one place away, get within DUEL_TOUCH of
   him at least once (wheel to wheel, not just a distant chase), and a place
   has to come of it — a stalk that never got alongside for the place is not a
   result either way. Leaving the track for the box is not a defeat either: you
   stopped, you did not lose the place on merit, so that one is not counted. */
const DUEL_MIN = 4.0;
const DUEL_CLOSE = 0.30;   // within this gap you are really alongside
const DUEL_CLOSE_T = 2.0;  // …and a fight has to be there for two seconds
const DUEL_GRACE = 1.2;
/* the same man again inside this many seconds is the same fight picked back up */
const DUEL_FOLD = 20;
function trackDuel(R, dt) {
  const p = R.player;
  if (!p || p.dnf || p.finished) { R.duel = null; return; }
  /* keep the fight with the same man while he stays one place away and within
     reach: a third car squeezing between them, not a wobble in the gap, is
     what ends it */
  if (R.duel) {
    const o = R.duel.car, d = R.duel;
    const near = !o.dnf && o.pitT <= 0 && Math.abs((o.pos || 0) - (p.pos || 0)) === 1 &&
      Math.abs(progOf(R, o) - progOf(R, p)) / Math.max(20, Math.max(p.v || 0, o.v || 0)) <= BATTLE_GAP * 1.15;
    if (near) {
      d.dur += dt; d.gapT = 0;
      const gapS = Math.abs(progOf(R, o) - progOf(R, p)) / Math.max(20, Math.max(p.v || 0, o.v || 0));
      if (d.minGap == null || gapS < d.minGap) d.minGap = gapS;
      if (gapS <= DUEL_CLOSE) d.closeT = (d.closeT || 0) + dt;
      const aheadNow = (p.pos || 9) < (o.pos || 9);
      if (aheadNow !== d.ahead) { d.flips = (d.flips || 0) + 1; d.lastFlip = aheadNow ? 1 : -1; d.ahead = aheadNow; }
      return;
    }
    d.gapT = (d.gapT || 0) + dt;
    if (d.gapT > DUEL_GRACE) { closeDuel(R, d); R.duel = null; }
    return;
  }
  const b = R.battle;
  /* the launch and the first lap spreading out are not fights yet */
  if (b && (p.lap || 0) >= 1 && b.gapS <= BATTLE_GAP * 0.84 &&
    Math.abs((b.car.pos || 0) - (p.pos || 0)) === 1) {
    const ahead0 = (p.pos || 9) < (b.car.pos || 9);
    R.duel = { car: b.car, startPos: p.pos, dur: 0, gapT: 0,
      minGap: b.gapS, closeT: 0, ahead: ahead0, ahead0: ahead0, flips: 0, lastFlip: 0 };
  }
}
function closeDuel(R, duel) {
  const p = R.player, other = duel.car;
  if (!other || p.dnf || p.finished || p.pitT > 0) return;
  if ((duel.dur || 0) < DUEL_MIN) return;
  /* v1.9: a real place fight was really alongside for a couple of seconds */
  if ((duel.closeT || 0) < DUEL_CLOSE_T) return;
  let win;
  if (other.dnf || other.pitT > 0) win = true;          // he blinked first
  else {
    const endAhead = (p.pos || 99) < (other.pos || 99);
    if (endAhead !== duel.ahead0) win = endAhead;        // a place changed hands
    else if (duel.flips) win = duel.lastFlip > 0;        // scrapped, and he had the last word
    else if (duel.ahead0 && duel.minGap <= 0.20) win = true;  // a real defence, nose to tail
    else win = null;                                     // traffic, not a fight
  }
  /* no place came of it: not a loss on the pit wall, and not counted */
  if (win == null) return;
  if (!R.battleLog) R.battleLog = [];
  /* the same man, seconds after the last exchange: that is one fight picked
     back up, not a new one — fold it so the count means something */
  const last = R.battleLog[R.battleLog.length - 1];
  if (last && last.name === other.name && R.t - last.t < DUEL_FOLD) {
    const wasWin = last.win;
    last.dur = +(last.dur + duel.dur).toFixed(1);
    last.win = win; last.lap = p.lap + 1; last.t = R.t;
    if (wasWin !== win) {
      if (wasWin) { R.battleW = Math.max(0, (R.battleW || 1) - 1); R.battleL = (R.battleL || 0) + 1; }
      else { R.battleL = Math.max(0, (R.battleL || 1) - 1); R.battleW = (R.battleW || 0) + 1; }
    }
    resultPop(R, win, other);
    return;
  }
  R.battleN = (R.battleN || 0) + 1;
  if (win) R.battleW = (R.battleW || 0) + 1; else R.battleL = (R.battleL || 0) + 1;
  R.battleLog.push({ name: other.name, win, dur: +duel.dur.toFixed(1), lap: p.lap + 1, t: R.t,
    flips: duel.flips || 0, minGap: +(duel.minGap || 0).toFixed(2) });
  if (R.battleLog.length > 40) R.battleLog.shift();
  resultPop(R, win, other);
}
function resultPop(R, win, other) {
  const p = R.player;
  /* v2.0: a fight with the season rival is called by name */
  const rival = !!R.rivalName && other.name === R.rivalName;
  R.pops.push({
    s: p.s, off: (p.lane || 0) * 18,
    text: rival ? (win ? 'RIVAL BEATEN' : 'RIVAL LOST') : (win ? 'BATTLE WON' : 'BATTLE LOST'),
    sub: other.name, t: R.t, life: 2.6, col: win ? PAL.gold : PAL.red, dy: 22,
    big: !!win, ring: true
  });
  while (R.pops.length > 8) R.pops.shift();
  /* v1.9: the moment lands — a short coloured wash over the map and a few
     sparks off the car, so a won fight is felt and not only read */
  R.flash = { t0: nowMs(), win: !!win };
  fxAdd(R, 'spark', p, 2);
  if (R.t - (R.lastBattleRadio || -99) > 7) {
    R.lastBattleRadio = R.t;
    R.radio.push({ lap: p.lap + 1, text: fmt(win ? RADIO.battleWin[0] : RADIO.battleLost[0], { n: josa(other.name, '을', '를') }) });
  }
}

function findBehind(R, c, maxGap) {
  let best = null, bg = 1e9;
  const cp = progOf(R, c);
  for (const o of R.cars) {
    if (o === c || o.dnf || o.pitT > 0) continue;
    const g = cp - progOf(R, o);
    if (g > -2 && g < maxGap && g < bg) { bg = g; best = o; }
  }
  return best;
}

function findAhead(R, c, maxGap) {
  let best = null, bg = 1e9;
  const cp = progOf(R, c);
  for (const o of R.cars) {
    if (o === c || o.dnf) continue;
    const g = progOf(R, o) - cp;
    if (g > -3 && g < maxGap && g < bg) { bg = g; best = o; }
  }
  return best;
}

function pressRate(R, c, ahead) {
  const cp = c.spec.vmax * 0.62 + Math.sqrt(c.spec.mu) * 26;
  const ap = ahead.spec.vmax * 0.62 + Math.sqrt(ahead.spec.mu) * 26;
  const d = (cp / ap - 1) * 9;
  /* fresh rubber is worth more than grip alone on a narrow track: the car
     that just stopped attacks the worn car in front (this is what makes a
     two-stop a strategy and not just a tax) */
  const fresh = clamp(ahead.wear - c.wear, 0, 0.50);
  const outLap = (c.outLapT || 0) > 0 ? 0.16 : 0;
  /* the dive artist leans on the car in front for real, and the rain master
     does it on a wet track; a defender in front makes the move harder */
  const style = c.spec.style === 'attack' ? 0.18 : (c.spec.style === 'rain' && R.weather.wet > 0.28) ? 0.18 : 0;
  return clamp(0.30 + d + fresh * 1.25 + outLap + style, 0, 2.1) * R.T.def.overtake * (0.5 + c.spec.brave * 0.9) * (ahead.dnf ? 6 : 1) * (ahead.aiDefend ? 0.86 : 1);
}

function resolvePass(R, c) {
  const tgt = R.cars.find(o => o.id === c.passTarget);
  c.passTarget = null;
  c.laneT = 0;
  if (!tgt) return;
  const gain = Math.max(1, (c.pos || 1) - (tgt.pos || 1));
  if (progOf(R, c) > progOf(R, tgt)) {
    c.press = 0;
    c.passes = (c.passes || 0) + 1;
    passPop(R, c, gain);
    if (c.isPlayer) {
      R.overtakes++;
      const p = posOf(R, c);
      /* v2.0: taking the season rival's place is its own sentence */
      const rival = !!R.rivalName && tgt.name === R.rivalName;
      if (rival) {
        R.rivalPasses = (R.rivalPasses || 0) + 1;
        R.pops.push({
          s: c.s, off: (c.lane || 0) * 18, text: 'RIVAL PASSED', sub: tgt.name,
          t: R.t, life: 2.6, col: PAL.gold2, dy: 26, big: true, ring: true
        });
        R.flash = { t0: nowMs(), win: true, rival: true };
      }
      R.highlight = { t: R.t, type: 'pass', other: tgt.name, to: p, rival };
      if (R.sc.active || (R.sc.justEnded || 0) > 0) R.stats.flips++;
      /* ---- consecutive passes: 2x COMBO!, 3x STREAK! — charge and cash ---- */
      if (R.t - (R.comboT == null ? -99 : R.comboT) < 16) R.combo = Math.min(9, (R.combo || 1) + 1);
      else R.combo = 1;
      R.comboT = R.t;
      if (R.combo >= 2) {
        const bonus = 250 * (R.combo - 1);
        R.nitro = Math.min(100, (R.nitro || 0) + 22);
        R.comboBonus = (R.comboBonus || 0) + bonus;
        R.bonusMoney = (R.bonusMoney || 0) + bonus;
        R.pops.push({
          s: c.s, off: (c.lane || 0) * 18, text: R.combo >= 3 ? R.combo + 'x STREAK!' : R.combo + 'x COMBO!',
          sub: '+₩' + bonus.toLocaleString('ko-KR') + ' · +22%', t: R.t, life: 2.9, col: '#f2d15a', big: true, dy: 17
        });
        const fastOn = R.banner && R.banner.kind === 'fast' &&
          (typeof performance !== 'undefined') && performance.now() - (R.banner.t0 || 0) < 900;
        if (!fastOn) {
          R.banner = {
            text: R.combo >= 3 ? R.combo + 'x STREAK!' : R.combo + 'x COMBO!',
            t0: (typeof performance !== 'undefined' ? performance.now() : 0), dur: 1200, kind: 'combo'
          };
        }
        /* a long combo says its piece first, then the rival gets the last
           word — the pit wall should end on the man who matters */
        R.radio.push({ lap: c.lap + 1, text: R.combo >= 3 ? R.combo + '연속 추월! 니트로가 차오릅니다.' : '연속 추월 — 콤보 보너스 ' + bonus + '.' });
        AUD.play('combo');
      }
      /* one roll for the line, taken whether or not the rival is the subject:
         the radio text is cosmetic, and the race's random stream must not
         change just because the pit wall says a different sentence */
      const ovLine = RADIO.overtake[Math.floor(R.rng() * 3)];
      R.radio.push({ lap: c.lap + 1, text: fmt(rival ? RADIO.rivalPass[0] : ovLine,
        { p, n: josa(tgt.name, '을', '를') }) });
    } else if (tgt.isPlayer) {
      const p = posOf(R, tgt);
      const rival = !!R.rivalName && c.name === R.rivalName;
      if (rival) {
        R.rivalLost = (R.rivalLost || 0) + 1;
        R.pops.push({
          s: tgt.s, off: (tgt.lane || 0) * 18, text: 'RIVAL LOST', sub: c.name,
          t: R.t, life: 2.4, col: PAL.red2, dy: 24, big: true, ring: true
        });
      }
      R.radio.push({ lap: tgt.lap + 1, text: fmt(rival ? RADIO.rivalPassed[0] : RADIO.passed[0], { p, n: c.name }) });
    }
  } else {
    c.press = -0.5;
  }
}

function fmt(s, o) { return s.replace(/\{(\w+)\}/g, (m, k) => o[k] != null ? o[k] : m); }

function startPass(R, c, ahead) {
  c.passT = 1.3 + R.rng() * 1.1;
  c.passTarget = ahead.id;
  c.laneT = R.rng() < 0.5 ? -1 : 1;
  c.press = 0;
}

function deploySC(R, why) {
  if (R.sc.active) return;
  R.sc.active = true; R.sc.timer = 18 + R.rng() * 9;
  R.sc.order = R.order.map(c => c.id);
  R.stats.sc++;
  R.radio.push({ lap: R.player.lap + 1, text: RADIO.sc[0] });
  R.events.push({ t: R.t, type: 'sc' });
  R.banner = { text: 'SAFETY CAR', t0: (typeof performance !== 'undefined' ? performance.now() : 0), dur: 1500 };
  AUD.play('radio');
}

function updateOrder(R) {
  const ord = R.cars.slice().sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    if (a.dnf && !b.dnf) return 1;
    if (b.dnf && !a.dnf) return -1;
    return progOf(R, b) - progOf(R, a);
  });
  ord.forEach((c, i) => {
    if (c.pos && c.pos !== i + 1) {
      c.prevPos = c.pos;
      c.posD = c.pos - (i + 1);      // positive = places gained
      c.posDT = R.t;
    }
    c.pos = i + 1;
  });
  R.order = ord;
  const p = R.player;
  if (!p.dnf) { R.maxPos = Math.max(R.maxPos, p.pos); R.minPos = Math.min(R.minPos, p.pos); }
  // pass attempts
  for (const c of R.cars) {
    if (c.dnf || c.finished || c.pitT > 0) continue;
    if (c.press > 1 && !R.sc.active && c.passT <= 0) {
      const ah = findAhead(R, c, 18);
      if (ah) startPass(R, c, ah);
    }
  }
}

function posOf(R, c) { return c.pos; }

function finishRace(R) {
  // ensure the field gets classified
  updateOrder(R);
  const p = R.player;
  R.result = {
    pos: p.pos, dnf: p.dnf, time: p.finished ? p.finishTime : null,
    dmg: Math.round(p.dmg), pits: p.pitCount, comp: p.tyre.comp,
    weather: { type: R.weather.type, wet: R.weather.wet, rain: R.stats.rain },
    stats: R.stats,
    rival: R.rivalName || null,
    rivalPasses: R.rivalPasses || 0, rivalLost: R.rivalLost || 0,
    order: R.order.map(c => ({
      id: c.id, name: c.name, team: c.team, pos: c.pos, dnf: !!c.dnf,
      time: c.finished ? c.finishTime : null, pits: c.pitCount, img: c.img,
      comp: c.tyre.comp, laps: c.laps.length, isPlayer: c.isPlayer, dmg: Math.round(c.dmg)
    })),
    overtakes: R.overtakes, laps: R.laps,
    passes: p.passes || 0, battleMax: R.battleMax || 0,
    battles: { n: R.battleN || 0, w: R.battleW || 0, l: R.battleL || 0 }
  };
}

/* time formatting: race-clock seconds -> m:ss.sss */
function fmtTime(t) {
  if (t == null) return '—';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2);
}
function fmtLap(t) {
  if (t == null) return '—';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
}
function fmtGap(t) {
  if (t == null) return '—';
  if (t <= 0) return '—';
  return '+' + t.toFixed(2);
}
