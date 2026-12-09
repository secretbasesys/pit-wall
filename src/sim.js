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

function carSpec(chassis, parts, driver) {
  let power = chassis.power, aero = chassis.aero, chas = chassis.chassis;
  let wearAdd = 0, pitAdd = 0, reliabMul = 1, wetAdd = 0;
  (parts || []).forEach(p => {
    const m = p.mod || {};
    power += m.power || 0; aero += m.aero || 0; chas += m.chassis || 0;
    wearAdd += m.wear || 0; pitAdd += m.pit || 0;
    if (m.reliab) reliabMul *= (1 - m.reliab);
    if (p.id === 't4') wetAdd = 0.08;
  });
  const dr = driver;
  const vmax = 62 + power * 0.20 + (dr.pace - 60) * 0.05;
  const mu = 1.14 + aero * 0.0052 + (dr.pace - 60) * 0.0006;
  const wearRate = 0.155 * (1 + (60 - chas) * 0.005) * (1 - (dr.smooth - 60) * 0.0035) + wearAdd * 0.10;
  const pitTime = clamp(17 + pitAdd, 11, 24);
  const dnf = clamp((0.055 - (chas - 50) * 0.0009) * reliabMul - (dr.id === 'park' ? 0.012 : 0), 0.006, 0.10);
  return {
    power, aero, chas, vmax, mu, wearRate, pitTime, dnf,
    wet: dr.wet / 100 + wetAdd, brave: dr.brave / 100, cons: dr.cons / 100, smooth: dr.smooth / 100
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
      laps: [], lastLapT: 0, lapStart: 0, prevPos: 0, prog: 0, slot: 0
    }, o));
  }

  // player
  const pEntry = cfg.playerEntry;
  push({
    id: 'P', isPlayer: true, name: pEntry.driver.name, team: pEntry.teamName,
    img: pEntry.driver.img, carImg: pEntry.chassis.img, spec: playerSpec,
    tyre: { comp: cfg.setup.tyre, wear: 0 }, fuel: cfg.fuelLoad
  });

  // rivals
  cfg.rivals.forEach((r, i) => {
    const sp = carSpec(r.chassis, [], r.driver);
    // rival tuning
    sp.vmax += r.bonus * 0.30;
    sp.mu += r.bonus * 0.006;
    push({
      id: 'R' + i, isPlayer: false, name: r.driver.name, team: r.team.name,
      img: r.driver.img, carImg: r.chassis.img, spec: sp,
      tyre: { comp: r.startTyre, wear: 0 }, fuel: 1.0,
      rivalIdx: i
    });
  });

  // starting grid: player starts from a drawn slot
  const order = cars.slice();
  shuffle(order, rng);
  order.forEach((c, i) => { c.slot = i; c.s = -i * 20; c.prog = c.s; });
  // fuel weight baseline
  cars.forEach(c => { c.fuelMax = c.isPlayer ? cfg.fuelMax : 1; });

  const state = {
    T, laps, cars, rng, t: 0, simT: 0, timeScale: cfg.timeScale,
    phase: 'grid', phaseT: 0, player: cars[0],
    weather: { wet: cfg.wetStart || 0, type: cfg.weather.type, rainLap: cfg.weather.rainLap, target: cfg.weather.target, raining: false },
    sc: { active: false, laps: 0, timer: 0 }, radio: [], events: [], order: cars.slice(),
    plan: cfg.plan || { laps: [], done: 0 },
    call: { push: 2, save: 2 }, pitLost: { P: 0 }, started: false,
    officeDone: false, overtakes: 0, contact: 0, maxPos: 0, minPos: 99,
    round: cfg.round, finishOrder: [], highlight: null, lastLapAnnounced: 0
  };
  cars.forEach(c => { c.prevProg = c.prog; c.posHist = []; });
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
  return state;
}

function shuffle(a, rng) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
}

function carMu(c, wet) {
  const g = tireGrip(c.tyre.comp, wet) * gripWear(c.wear) * (1 - c.dmg / 520);
  return c.spec.mu * g * (c.tyre.comp === 'I' || c.tyre.comp === 'W' ? 1 : 1);
}
function carVmax(c, idx) {
  const fuelFrac = c.fuelMax > 0 ? clamp(c.fuel / c.fuelMax, 0, 1.2) : 0;
  let v = c.spec.vmax * (1 - 0.014 * fuelFrac) * (1 - c.dmg / 700);
  if (c.mode === 'attack') v *= 1.016;
  if (c.mode === 'save') v *= 0.982;
  if (c.fuel <= 0) v *= 0.72;
  return v;
}

function stepRace(R, dt) {
  if (R.phase === 'done') return;
  const T = R.T;
  R.t += dt;
  if (R.phase === 'grid') {
    R.gridT = (R.gridT || 0) + dt;
    const shown = 3 - R.gridT / Math.max(1, R.timeScale);
    const c = Math.max(0, Math.ceil(shown));
    if (c > 0 && c !== R.lastCount) { R.lastCount = c; AUD.play('count'); }
    if (R.gridT >= 3 * R.timeScale) {
      R.phase = 'green'; R.started = true;
      R.radio.push({ lap: 0, text: RADIO.green[0] });
      R.banner = { text: 'GO', t0: (typeof performance !== 'undefined' ? performance.now() : 0), dur: 900 };
      AUD.play('go');
    }
    return;
  }

  // weather
  const W = R.weather;
  if (W.rainLap != null && !W.raining && R.player.lap >= W.rainLap) {
    W.raining = true;
    R.radio.push({ lap: R.player.lap + 1, text: R.rng() < 0.5 ? RADIO.rain[0] : RADIO.rain[1] });
    R.events.push({ t: R.t, type: 'rain' });
  }
  if (W.raining) W.wet = Math.min(W.target, W.wet + dt * 0.010);
  else if (W.type === 'cloud') W.wet = Math.max(W.wet, 0.12);

  // safety car
  if (R.sc.active) {
    R.sc.timer -= dt;
    if (R.sc.timer <= 0) { R.sc.active = false; R.radio.push({ lap: R.player.lap + 1, text: '세이프티카 인. 다시 달립니다.' }); }
  }

  // per car physics
  for (const c of R.cars) {
    if (c.dnf || c.finished) continue;
    if (c.pitT > 0) {
      c.pitT -= dt;
      c.v = 0;
      if (c.pitT <= 0) {
        c.tyre.comp = c.nextComp || c.tyre.comp;
        c.tyre.wear = 0; c.wear = 0;
        c.s += 30; // pit exit
      }
      continue;
    }
    const mu = carMu(c, W.wet) * (T.def.corner || 1);
    let vmax = carVmax(c, 0);
    if (R.sc.active) vmax = Math.min(vmax, 42);
    if (c.modeT > 0) { c.modeT -= dt; if (c.modeT <= 0) c.mode = 'normal'; }

    // drafting
    const ahead = findAhead(R, c, 45);
    if (ahead && !ahead.dnf) vmax *= 1.028;

    // lookahead braking
    const look = 150;
    const s0 = c.s;
    let vt = vmax;
    const baseIdx = idxOf(T, s0);
    for (let d = 0; d <= look; d += 10) {
      const i2 = (baseIdx + Math.round(d / T.ds)) % T.n;
      const lim = Math.min(vmax, Math.sqrt(mu) * T.vbase[i2]);
      const allow = Math.sqrt(lim * lim + 2 * GEO.BRAKE * d);
      if (allow < vt) vt = allow;
    }
    // traffic cap
    if (ahead && !ahead.dnf && ahead.pitT <= 0) {
      const gap = progOf(R, ahead) - progOf(R, c);
      if (gap > -2 && gap < 16 && !(c.passT > 0 && c.passTarget === ahead.id)) {
        vt = Math.min(vt, ahead.v + 1.2);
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

    const prevS = c.s;
    c.s += c.v * dt;
    c.prog += c.v * dt;

    // wear + fuel
    const lapFrac = (c.v * dt) / T.len;
    c.wear += lapFrac * c.spec.wearRate * T.def.wear * TIRE[c.tyre.comp].wear *
      (c.mode === 'attack' ? 1.45 : c.mode === 'save' ? 0.68 : 1) * (1 + W.wet * 0.15);
    c.tyre.wear = c.wear;
    if (!c.isPlayer) c.fuel -= lapFrac * (1 / Math.max(3, R.laps)) * 1.02;
    else c.fuel -= lapFrac * (1 / Math.max(3, R.laps)) * (c.mode === 'attack' ? 1.16 : c.mode === 'save' ? 0.9 : 1);

    // lap crossing
    if (c.s >= T.len) {
      c.s -= T.len;
      c.lap++;
      const lapT = R.t - c.lapStart;
      c.lapStart = R.t;
      c.laps.push({ t: lapT, wear: c.wear, comp: c.tyre.comp, wet: W.wet, mode: c.mode, dmg: c.dmg, fuel: c.fuel, lap: c.lap, v: c.v });
      c.posHist.push(c.pos || 1);
      // planned pit stop
      if (c.isPlayer) {
        if (R.plan.done < R.plan.laps.length && c.lap === R.plan.laps[R.plan.done]) {
          c.pitRequest = true; R.plan.done++;
        }
      } else if (c.plan && c.planDone < c.plan.length && c.lap === c.plan[c.planDone]) {
        c.pitRequest = true; c.planDone++;
      }
      if (c.isPlayer && c.lap === R.laps - 1 && R.lastLapAnnounced < 1) {
        R.lastLapAnnounced = 1; R.radio.push({ lap: c.lap + 1, text: RADIO.last[0] });
      }
      if (c.isPlayer && c.wear > 0.72 && c.wear < 0.78 && c.pitCount < 2) {
        R.radio.push({ lap: c.lap + 1, text: RADIO.tyre[0] });
      }
      if (c.isPlayer && c.fuel <= 0.02 && c.fuel > -0.1) R.radio.push({ lap: c.lap + 1, text: RADIO.fuel[0] });
      // reliability
      if (R.rng() < c.spec.dnf * 0.062) {
        c.dnf = { lap: c.lap, reason: '기계' };
        if (c.isPlayer) R.radio.push({ lap: c.lap, text: RADIO.fail[0] });
        else {
          R.events.push({ t: R.t, type: 'dnf', car: c.name });
          if (!R.sc.active && R.rng() < 0.65) deploySC(R, 'dnf');
        }
        continue;
      }
      if (c.lap >= R.laps) {
        c.finished = true;
        c.finishTime = R.t;
        R.finishOrder.push(c);
        if (c.isPlayer) { R.phase = 'playerDone'; R.phaseT = 0; }
      }
    }

    // pit entry at line
    if (c.pitRequest) {
      c.pitRequest = false;
      c.pitCount++;
      c.pitT = c.spec.pitTime * (R.sc.active ? 0.55 : 1);
      c.nextComp = chooseNextTyre(R, c);
      R.events.push({ t: R.t, type: 'pit', car: c.name });
      if (c.isPlayer) {
        R.pitLost.P += c.pitT;
        R.radio.push({ lap: c.lap + 1, text: RADIO.pit[0] });
        AUD.play('pit');
      }
    }
  }

  // contact
  for (let i = 0; i < R.cars.length; i++) {
    const a = R.cars[i];
    if (a.dnf || a.finished || a.pitT > 0) continue;
    for (let j = i + 1; j < R.cars.length; j++) {
      const b = R.cars[j];
      if (b.dnf || b.finished || b.pitT > 0) continue;
      const gap = Math.abs(progOf(R, a) - progOf(R, b));
      if (gap < 4.2 && Math.abs(a.lane - b.lane) < 0.35 && Math.abs(a.v - b.v) > 3.5) {
        const risky = (0.5 + a.spec.brave * 0.5) * (0.5 + b.spec.brave * 0.5);
        if (R.rng() < 0.10 * risky) {
          const dmg = 6 + R.rng() * 16;
          a.dmg += dmg; b.dmg += dmg * 0.6;
          a.v *= 0.86; b.v *= 0.9;
          a.laneT = a.lane > 0 ? 1.6 : -1.6;
          R.contact++;
          if (a.isPlayer || b.isPlayer) R.radio.push({ lap: R.player.lap + 1, text: RADIO.contact[0] });
          R.events.push({ t: R.t, type: 'contact' });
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

  // player finish / dnf -> brief outro
  if (R.phase === 'playerDone') {
    R.phaseT += dt;
    if (R.phaseT > 1.2) R.phase = 'done';
  }
  if (R.player.dnf) { R.phase = 'done'; }
  if (R.phase === 'done' && !R.officeDone) { R.officeDone = true; finishRace(R); }
}

function chooseNextTyre(R, c) {
  const wet = R.weather.wet;
  if (wet > 0.55) return 'W';
  if (wet > 0.25) return 'I';
  if (c.isPlayer) {
    const cur = c.tyre.comp;
    return cur === 'S' ? 'M' : cur === 'M' ? 'S' : 'M';
  }
  return c.planComp || 'M';
}

function progOf(R, c) { return c.lap * R.T.len + c.s; }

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
  return clamp(0.30 + d, 0, 1.9) * R.T.def.overtake * (0.5 + c.spec.brave * 0.9) * (ahead.dnf ? 6 : 1);
}

function resolvePass(R, c) {
  const tgt = R.cars.find(o => o.id === c.passTarget);
  c.passTarget = null;
  c.laneT = 0;
  if (!tgt) return;
  if (progOf(R, c) > progOf(R, tgt)) {
    c.press = 0;
    if (c.isPlayer) {
      R.overtakes++;
      const p = posOf(R, c);
      R.radio.push({ lap: c.lap + 1, text: fmt(RADIO.overtake[Math.floor(R.rng() * 3)], { p, n: tgt.name }) });
      R.highlight = { t: R.t, type: 'pass', other: tgt.name, to: p };
    } else if (tgt.isPlayer) {
      const p = posOf(R, tgt);
      R.radio.push({ lap: tgt.lap + 1, text: fmt(RADIO.passed[0], { p, n: c.name }) });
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
  R.sc.active = true; R.sc.timer = 14 + R.rng() * 8;
  R.radio.push({ lap: R.player.lap + 1, text: RADIO.sc[0] });
  R.events.push({ t: R.t, type: 'sc' });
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
    if (c.pos && c.pos !== i + 1) c.prevPos = c.pos;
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
  const finishing = R.order.filter(c => c.finished).length;
  R.result = {
    pos: p.pos, dnf: p.dnf, time: p.finished ? p.finishTime : null,
    order: R.order.map(c => ({
      id: c.id, name: c.name, team: c.team, pos: c.pos, dnf: !!c.dnf,
      time: c.finished ? c.finishTime : null, pits: c.pitCount, img: c.img,
      comp: c.tyre.comp, laps: c.laps.length, isPlayer: c.isPlayer
    })),
    overtakes: R.overtakes, laps: R.laps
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
