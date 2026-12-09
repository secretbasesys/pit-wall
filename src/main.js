/* ============ app state, season, race loop ============ */
'use strict';

const APP = {
  meta: null, run: null, race: null, screen: 'title',
  speedMul: 1, paused: false, acc: 0, lastT: 0, rafId: 0,
  pending: null, day: null
};

const META_KEY = 'pitwall_meta_v1';
const RUN_KEY = 'pitwall_run_v1';

function defaultMeta() {
  const ch = {}, dr = {}, tr = {};
  CHASSIS.forEach(c => ch[c.id] = c.unlock === 0);
  DRIVERS.forEach(d => dr[d.id] = d.unlock === 0);
  TRACKS.forEach(t => tr[t.id] = t.unlock === 0);
  return { v: 1, trophies: 0, chassis: ch, drivers: dr, tracks: tr, achs: {},
    seasons: 0, wins: 0, races: 0, pods: 0, bestTrack: {}, partSeen: {} };
}
function loadMeta() {
  try {
    const s = JSON.parse(localStorage.getItem(META_KEY) || 'null');
    if (s && s.v === 1) { APP.meta = Object.assign(defaultMeta(), s); return; }
  } catch (e) { }
  APP.meta = defaultMeta();
}
function saveMeta() { try { localStorage.setItem(META_KEY, JSON.stringify(APP.meta)); } catch (e) { } }
function saveRun() { try { localStorage.setItem(RUN_KEY, APP.run ? JSON.stringify(APP.run) : ''); } catch (e) { } }
function loadRun() {
  try {
    const s = JSON.parse(localStorage.getItem(RUN_KEY) || 'null');
    if (s && s.v === 1 && s.round < SEASON_RACES) return s;
  } catch (e) { }
  return null;
}

function rndPick(arr, rng) { return arr[Math.floor(rng() * arr.length)]; }

function chassisById(id) { return CHASSIS.find(c => c.id === id); }
function driverById(id) { return DRIVERS.find(d => d.id === id); }
function trackById(id) { return TRACKS.find(t => t.id === id); }
function partById(id) { return PARTS.find(p => p.id === id); }

/* ---------- season ---------- */
function newSeason(opts) {
  const rng = mulberry32(opts.seed);
  const kinds = opts.chassis;
  const ch = chassisById(kinds);
  const dr = driverById(opts.driver);
  const unlockedTracks = TRACKS.filter(t => APP.meta.tracks[t.id]);
  const pool = unlockedTracks.slice();
  const list = [];
  for (let i = 0; i < SEASON_RACES; i++) {
    if (!pool.length) pool.push(...unlockedTracks);
    const k = Math.floor(rng() * pool.length);
    list.push(pool.splice(k, 1)[0].id);
  }
  // guarantee a spread: no more than 2 of the same
  const run = {
    v: 1, seed: opts.seed, season: opts.season || 1, round: 0, points: 0, money: 0,
    chassis: ch.id, driver: dr.id, parts: ['e1', 't1', 'a1', 'c1'],
    rivals: makeRivals(rng, opts.season || 1, dr.id),
    standings: {}, history: [], tracks: list, trophies: 0,
    setupMem: null, done: false
  };
  makeRivalsStandings(run);
  APP.run = run;
  saveRun();
  return run;
}

function makeRivals(rng, season, playerDriver) {
  const pool = DRIVERS.filter(d => d.id !== playerDriver);
  const shuffled = pool.slice();
  for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = shuffled[i]; shuffled[i] = shuffled[j]; shuffled[j] = t; }
  const teams = TEAMS.slice();
  for (let i = teams.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = teams[i]; teams[i] = teams[j]; teams[j] = t; }
  return teams.map((t, i) => ({
    teamId: t.id, team: t.name, carId: TEAMS.find(x => x.id === t.id).car,
    driver: shuffled[i % shuffled.length].id,
    bonus: (season - 1) * 4 + rng() * 6,
    startTyre: rng() < 0.45 ? 'S' : rng() < 0.8 ? 'M' : 'H'
  }));
}
function makeRivalsStandings(run) {
  run.standings = {};
  run.rivals.forEach(r => run.standings[r.driver] = 0);
  run.standings[runPlayerDriver(run)] = 0;
  run.standings.__player = 0;
}
function runPlayerDriver(run) { return run.driver || 'han'; }

function teamChassis(carName) {
  return CHASSIS.find(c => c.name === carName) || CHASSIS[0];
}

function rivalPlans(run, track, laps) {
  const rng = mulberry32((run.seed + run.round * 7919 + 17) >>> 0);
  return run.rivals.map(r => {
    const stress = track.wear * (0.85 + rng() * 0.3);
    const stops = stress > 1.05 && rng() < 0.55 ? 2 : 1;
    const stint = Math.max(2, Math.round(laps / (stops + 1)));
    const comp = stint <= 3 ? 'S' : stint <= 5 ? 'M' : 'H';
    const plan = stops === 2
      ? [Math.round(laps * 0.33), Math.round(laps * 0.67)]
      : [Math.round(laps * (0.46 + rng() * 0.14))];
    return { stops, comp, plan };
  });
}

function rivalEntries(run, round) {
  const base = 0.4 + round * 0.95 + (run.season - 1) * 2.2;
  return run.rivals.map((r, i) => {
    const ch = teamChassis(r.carId);
    const dr = driverById(r.driver);
    return {
      team: { name: r.team }, driver: dr,
      chassis: ch,
      bonus: base + r.bonus + (i % 3) * 0.6,
      startTyre: r.startTyre
    };
  });
}

function playerSpecOf(run) {
  const ch = chassisById(run.chassis);
  const dr = driverById(run.driver);
  const parts = run.parts.map(partById).filter(Boolean);
  return carSpec(ch, parts, dr);
}

/* setups */
function setupMods(setup, track) {
  const m = { vmax: 1, mu: 1, wear: 1, fuel: 1, label: {} };
  if (setup.engine === 'attack') { m.vmax *= 1.012; m.fuel *= 1.14; m.wear *= 1.35; }
  if (setup.engine === 'save') { m.vmax *= 0.99; m.fuel *= 0.9; m.wear *= 0.8; }
  if (setup.aero === 'low') { m.vmax *= 1.022; m.mu *= 0.955; }
  if (setup.aero === 'high') { m.vmax *= 0.982; m.mu *= 1.055; }
  return m;
}
function setupVmax(spec, setup) {
  const m = setupMods(setup);
  return spec.vmax * m.vmax;
}
function setupMu(spec, setup, track) {
  const m = setupMods(setup);
  return spec.mu * ((track.def ? track.def.corner : track.corner) || 1) * m.mu;
}

function predictedGrid(run, track, setup) {
  const T = buildTrack(track);
  const me = playerSpecOf(run);
  const v = setupVmax(me, setup), mu = setupMu(me, setup, track) * tireGrip(setup.tyre, 0);
  const myLap = lapTime(T, v, mu);
  const laps = lapsFor(track);
  const plans = rivalPlans(run, track, laps);
  const rivals = rivalEntries(run, run.round).map((r, i) => {
    const sp = carSpec(r.chassis, [], r.driver);
    sp.vmax += r.bonus * 0.30; sp.mu += r.bonus * 0.006;
    return { name: r.driver.name, lap: lapTime(T, sp.vmax, sp.mu * (T.def.corner || 1) * tireGrip(plans[i].comp, 0)) };
  });
  const all = rivals.concat([{ name: '나', lap: myLap, me: true }]);
  all.sort((a, b) => a.lap - b.lap);
  const pos = all.findIndex(x => x.me) + 1;
  return { pos, lap: myLap, best: rivals.length ? Math.min.apply(null, rivals.map(r => r.lap)) : myLap, field: all };
}

function fuelLoadFor(setup) { return setup.fuel === 'light' ? 0.93 : setup.fuel === 'full' ? 1.13 : 1.0; }
function lapsFor(track) { return clamp(Math.round(27500 / track.len), 6, 12); }

/* ---------- race start ---------- */
function startRace(setup) {
  const run = APP.run;
  const track = trackById(run.tracks[run.round]);
  const T = buildTrack(track);
  const laps = lapsFor(track);
  const seed = (run.seed + run.round * 7919 + run.season * 131) >>> 0;
  const rng = mulberry32(seed);
  const rainRoll = rng();
  const weather = { type: 'clear', rainLap: null, target: 0 };
  if (rainRoll * 100 < track.rain) {
    weather.type = rng() < 0.35 ? 'storm' : 'shower';
    weather.rainLap = 2 + Math.floor(rng() * Math.max(1, laps - 4));
    weather.target = weather.type === 'storm' ? 1.0 : 0.6;
  } else if (rainRoll * 100 < track.rain + 28) weather.type = 'cloud';
  const spec = Object.assign({}, playerSpecOf(run));
  const sm0 = setupMods(setup);
  spec.wearRate = spec.wearRate * sm0.wear;
  const parLap = lapTime(T, spec.vmax, spec.mu * (T.def.corner || 1));
  const totalSim = parLap * laps + 40;
  const timeScale = clamp(totalSim / 72, 3, 14);
  const planLaps = setup.pit === 'one' ? [Math.round(laps * 0.52)]
    : setup.pit === 'two' ? [Math.round(laps * 0.32), Math.round(laps * 0.66)] : [];
  const cfg = {
    seed, track, laps, timeScale, round: run.round, plan: { laps: planLaps, done: 0 },
    setup: setup, fuelLoad: fuelLoadFor(setup), fuelMax: fuelLoadFor(setup),
    weather, wetStart: 0,
    playerSpec: Object.assign({}, spec, { vmax: spec.vmax * sm0.vmax, mu: spec.mu * sm0.mu }),
    playerEntry: { driver: driverById(run.driver), chassis: chassisById(run.chassis), teamName: '내 팀' },
    rivals: rivalEntries(run, run.round).map((r, i) => Object.assign({}, r, { plan: rivalPlans(run, track, laps)[i] }))
  };
  const R = createRace(cfg);
  R.fuelMul = sm0.fuel;
  R.seed = seed; R.laps = laps; R.trackId = track.id; R.def = track;
  R.setup = setup; R.timeScale = timeScale;
  R.fx = [];
  R.lapPar = parLap;
  R.previewPos = predictedGrid(run, track, setup).pos;
  R.player.fuel = cfg.fuelLoad;
  R.player.fuelMax = cfg.fuelMax;
  R.gridPos = R.player.pos;
  APP.race = R;
  APP.speedMul = 1; APP.paused = false; APP.acc = 0;
  return R;
}

/* ---------- race control calls ---------- */
function callPit() {
  const R = APP.race; if (!R || R.phase === 'done') return false;
  const p = R.player;
  if (p.pitRequest || p.pitCount >= 3) return false;
  p.pitRequest = true;
  if (R.plan && R.plan.laps.length > R.plan.done) R.plan.done++;
  addRadio(R, '박스 박스 — 이번 랩에 들어갑니다.');
  AUD.play('radio');
  return true;
}
function callMode(mode) {
  const R = APP.race; if (!R || R.phase === 'done') return false;
  const key = mode === 'attack' ? 'push' : 'save';
  if (R.call[key] <= 0) return false;
  R.call[key]--;
  const p = R.player;
  p.mode = mode;
  p.modeT = 26; // sim seconds ~ 2 laps
  addRadio(R, mode === 'attack' ? '푸시! 전부 짜냅니다.' : '타이어를 아끼겠습니다.');
  AUD.play('radio');
  return true;
}
function addRadio(R, text) {
  const last = R.radio[R.radio.length - 1];
  if (last && last.text === text) return;
  R.radio.push({ lap: (R.player.lap || 0) + 1, text });
}

/* ---------- analysis ---------- */
function analyzeRace(R) {
  const T = R.T, me = R.player;
  const ref = R.order.find(c => c !== me && !c.dnf && c.laps.length > 0) || null;
  const rows = [];
  if (!ref) return null;
  const corner = T.def.corner || 1;
  const nLap = Math.min(me.laps.length, ref.laps.length);
  let car = 0, tyre = 0, setupR = 0, weather = 0, dmg = 0;
  const lapInfo = [];
  for (let i = 0; i < nLap; i++) {
    const a = me.laps[i], b = ref.laps[i];
    const parM = lapTime(T, me.spec.vmax, me.spec.mu * corner);
    const parR = lapTime(T, ref.spec.vmax, ref.spec.mu * corner);
    const wM = lapTime(T, me.spec.vmax, me.spec.mu * corner * gripWear(a.wear));
    const wR = lapTime(T, ref.spec.vmax, ref.spec.mu * corner * gripWear(b.wear));
    const tM = lapTime(T, me.spec.vmax, Math.max(0.25, me.spec.mu * corner * tireGrip(a.comp, a.wet)));
    const tR = lapTime(T, ref.spec.vmax, Math.max(0.25, ref.spec.mu * corner * tireGrip(b.comp, b.wet)));
    const dM = lapTime(T, me.spec.vmax * (1 - a.dmg / 700), me.spec.mu * corner);
    const dR = lapTime(T, ref.spec.vmax * (1 - b.dmg / 700), ref.spec.mu * corner);
    car += parM - parR;
    tyre += (wM - parM) - (wR - parR);
    weather += (tM - parM) - (tR - parR);
    dmg += (dM - parM) - (dR - parR);
    lapInfo.push({ lap: i + 1, mine: a.t, ref: b.t });
  }
  // setup effect: engine mode + aero mode chosen (only for player)
  const sm = setupMods(R.setup);
  const parM = lapTime(T, me.spec.vmax, me.spec.mu * corner);
  const withSetup = lapTime(T, me.spec.vmax * sm.vmax, me.spec.mu * corner * sm.mu);
  setupR = (withSetup - parM) * nLap;
  const pitDelta = (me.pitCount - ref.pitCount) * me.spec.pitTime;
  let gap;
  if (me.finished && ref.finished) gap = me.finishTime - ref.finishTime;
  else {
    const d = (me.lap * T.len + me.s) - (ref.lap * T.len + ref.s);
    gap = -d / 55;
  }
  const sum = car + tyre + setupR + weather + dmg + pitDelta;
  const rest = gap - sum;
  rows.push({ k: '차량·드라이버', v: car, hint: '차와 드라이버의 기본 속도 차' });
  rows.push({ k: '세팅', v: setupR, hint: '엔진·에어로 선택의 효과' });
  rows.push({ k: '타이어 마모', v: tyre, hint: '타이어가 닳은 만큼 잃은 시간' });
  rows.push({ k: '타이어 선택', v: weather, hint: '고른 컴파운드와 노면의 궁합' });
  rows.push({ k: '피트', v: pitDelta, hint: '피트 횟수와 정비 시간' });
  rows.push({ k: '손상', v: dmg, hint: '접촉으로 상한 차' });
  rows.push({ k: '교통·실수', v: rest, hint: '막힘, 미스, 그 밖의 것' });
  return { rows, gap, ref: ref.name, refPos: ref.pos, mePos: me.pos, laps: lapInfo, nLap };
}

/* ---------- result & rewards ---------- */
function finishRunRound(R) {
  const run = APP.run;
  const res = R.result;
  if (!res) return null;
  const track = trackById(run.tracks[run.round]);
  const pos = res.dnf ? 10 : res.pos;
  const pts = res.dnf ? 0 : (POINTS[pos - 1] || 0);
  const prize = res.dnf ? 0 : (PRIZE[pos - 1] || 0);
  run.points += pts;
  run.money += prize;
  run.history.push({ track: track.id, pos, pts, dnf: res.dnf, time: res.time });
  // standings
  res.order.forEach(o => {
    if (o.isPlayer) run.standings.__player = (run.standings.__player || 0) + (o.dnf ? 0 : (POINTS[o.pos - 1] || 0));
    else {
      const key = o.name;
      run.standings[key] = (run.standings[key] || 0) + (o.dnf ? 0 : (POINTS[o.pos - 1] || 0));
    }
  });
  // trophies
  let tw = 6 + Math.max(0, 9 - pos) * 2;
  if (pos === 1) tw += 14;
  if (res.dnf) tw = 3;
  run.trophies += tw;
  APP.meta.trophies += tw;
  APP.meta.races++;
  if (pos === 1) APP.meta.wins++;
  if (pos <= 3) APP.meta.pods++;
  APP.meta.bestTrack[track.id] = Math.min(APP.meta.bestTrack[track.id] || 99, pos);
  checkAchievements(R, res, pos);
  const analysis = analyzeRace(R);
  const out = { pos, pts, prize, trophies: tw, dnf: res.dnf, track, analysis, res };
  run.round++;
  run.lastResult = out;
  saveMeta(); saveRun();
  return out;
}

function checkAchievements(R, res, pos) {
  const M = APP.meta, run = APP.run;
  const give = (id) => { if (!M.achs[id]) { M.achs[id] = 1; APP.newAch = id; } };
  give('first');
  if (pos === 1) give('win');
  if (M.pods >= 3) give('podium3');
  if (pos === 1 && R.weather.wet > 0.3) give('rainwin');
  if (pos === 1 && R.player.pitCount === 0) give('drywin');
  if (pos === 1 && R.gridPos > 5) give('comeback');
  if (R.overtakes >= 20) give('overtake20');
  const seen = new Set(run.history.map(h => h.track));
  if (seen.size >= 6) give('tracks6');
  if (Object.keys(M.bestTrack).length >= 10) give('alltrack');
  if (M.trophies >= 500) give('troph500');
}

function seasonSummary() {
  const run = APP.run;
  const order = Object.entries(run.standings).map(([k, v]) => ({ name: k === '__player' ? driverById(run.driver).name : k, pts: v, me: k === '__player' }));
  order.sort((a, b) => b.pts - a.pts);
  const meIdx = order.findIndex(o => o.me) + 1;
  const passed = run.points >= CUT[SEASON_RACES - 1];
  return { order, pos: meIdx, passed };
}

/* ---------- garage / unlocks ---------- */
const UNLOCKS = [
  ...CHASSIS.filter(c => c.unlock > 0).map(c => ({ kind: 'chassis', id: c.id, name: c.name + ' 차체', cost: c.unlock, desc: c.trait })),
  ...DRIVERS.filter(d => d.unlock > 0).map(d => ({ kind: 'driver', id: d.id, name: d.name, cost: d.unlock, desc: d.trait })),
  ...TRACKS.filter(t => t.unlock > 0).map(t => ({ kind: 'track', id: t.id, name: t.name, cost: t.unlock, desc: t.blurb }))
];
function hasUnlock(u) {
  const M = APP.meta;
  if (u.kind === 'chassis') return !!M.chassis[u.id];
  if (u.kind === 'driver') return !!M.drivers[u.id];
  return !!M.tracks[u.id];
}
function buyUnlock(u) {
  if (hasUnlock(u) || APP.meta.trophies < u.cost) return false;
  APP.meta.trophies -= u.cost;
  if (u.kind === 'chassis') APP.meta.chassis[u.id] = true;
  if (u.kind === 'driver') APP.meta.drivers[u.id] = true;
  if (u.kind === 'track') APP.meta.tracks[u.id] = true;
  saveMeta(); AUD.play('cash');
  return true;
}

/* ---------- part offers ---------- */
function partOffers(rng, round) {
  const run = APP.run;
  const owned = new Set(run ? run.parts : []);
  const maxRar = round < 3 ? 2 : 3;
  let pool = PARTS.filter(p => p.rar > 0 && p.rar <= maxRar && !owned.has(p.id));
  if (pool.length < 3) pool = PARTS.filter(p => p.rar > 0 && !owned.has(p.id));
  const out = [];
  const used = new Set();
  let guard = 0;
  while (out.length < 3 && guard++ < 200) {
    const p = pool[Math.floor(rng() * pool.length)];
    if (!p || used.has(p.id)) continue;
    used.add(p.id); out.push(p);
  }
  while (out.length < 3) out.push(PARTS[out.length + 1]);
  return out;
}

function applyPart(part) {
  const run = APP.run;
  const idx = run.parts.findIndex(id => partById(id).slot === part.slot);
  if (idx >= 0) run.parts[idx] = part.id; else run.parts.push(part.id);
  APP.meta.partSeen[part.id] = 1;
  if (Object.keys(APP.meta.partSeen).length >= 10) { if (!APP.meta.achs.part10) APP.meta.achs.part10 = 1; }
  saveRun(); saveMeta();
}

/* ---------- movement between rounds ---------- */
function nextRound() {
  const run = APP.run;
  if (!run) return 'title';
  if (run.points < CUT[Math.min(run.round, SEASON_RACES) - 1] && run.round <= SEASON_RACES) {
    // cut applies after each race (except the first)
  }
  if (run.round >= SEASON_RACES) return 'end';
  saveRun();
  return 'setup';
}

function isCutFailed() {
  const run = APP.run;
  if (!run) return false;
  const idx = Math.min(run.round, SEASON_RACES) - 1;
  if (idx < 0) return false;
  return run.points < CUT[idx];
}

/* ---------- race loop ---------- */
function loop(ts) {
  APP.rafId = requestAnimationFrame(loop);
  if (!APP.lastT) APP.lastT = ts;
  let dt = (ts - APP.lastT) / 1000;
  APP.lastT = ts;
  if (dt > 0.1) dt = 0.1;
  const R = APP.race;
  if (!R) return;
  if (APP.screen === 'race' && !APP.paused && R.phase !== 'done') {
    const STEP = 0.05;
    APP.acc += dt * R.timeScale * APP.speedMul;
    let guard = 0;
    while (APP.acc >= STEP && R.phase !== 'done' && guard++ < 80) {
      stepRace(R, STEP);
      APP.acc -= STEP;
    }
    if (APP.acc > 4) rampantReset(R);
  }
  if (APP.screen === 'race') {
    const cv = document.getElementById('map');
    if (cv) drawRace(cv, R, ts / 1000, APP.dpr || 1);
    const fc = document.getElementById('focusCv');
    if (fc) drawFocus(fc, R, APP.dpr || 1);
    RACEUI.sync(R);
    if (R.phase === 'done' && !R.resultShown) { R.resultShown = true; RACEUI.finish(R); }
  }
}
function rampantReset(R) { APP.acc = 0; }
