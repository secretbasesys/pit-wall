/* ============ app state, season, race loop ============ */
'use strict';

const APP = {
  meta: null, run: null, race: null, screen: 'title',
  speedMul: 1, paused: false, acc: 0, lastT: 0, rafId: 0,
  pending: null, day: null, gpMode: false, gp: null, gpResult: null
};

const META_KEY = 'pitwall_meta_v1';
const RUN_KEY = 'pitwall_run_v1';
const GP_KEY = 'pitwall_gp_v1';

function defaultMeta() {
  const ch = {}, dr = {}, tr = {};
  CHASSIS.forEach(c => ch[c.id] = c.unlock === 0);
  DRIVERS.forEach(d => dr[d.id] = d.unlock === 0);
  TRACKS.forEach(t => tr[t.id] = t.unlock === 0);
  return { v: 1, trophies: 0, chassis: ch, drivers: dr, tracks: tr, achs: {},
    seasons: 0, wins: 0, races: 0, pods: 0, bestTrack: {}, partSeen: {}, gp: {}, hall: [] };
}
function loadMeta() {
  try {
    const s = JSON.parse(localStorage.getItem(META_KEY) || 'null');
    if (s && s.v === 1) { APP.meta = Object.assign(defaultMeta(), s); if (!APP.meta.gp) APP.meta.gp = {}; if (!Array.isArray(APP.meta.hall)) APP.meta.hall = []; return; }
  } catch (e) { }
  APP.meta = defaultMeta();
  if (!APP.meta.gp) APP.meta.gp = {};
}
function saveMeta() { try { localStorage.setItem(META_KEY, JSON.stringify(APP.meta)); } catch (e) { } }
function saveRun() { try { localStorage.setItem(RUN_KEY, APP.run ? JSON.stringify(APP.run) : ''); } catch (e) { } }
function loadRun() {
  try {
    const s = JSON.parse(localStorage.getItem(RUN_KEY) || 'null');
    if (s && s.v === 1 && s.round < SEASON_RACES && !s.gp) {
      /* v1.1 saves: a sponsor signed for one race only */
      if (s.sponsor && s.sponsorLeft == null) { s.sponsorLeft = 1; s.sponsorHits = 0; }
      if (s.adapt === undefined) s.adapt = null;
      sanitizeStandings(s);
      return s;
    }
  } catch (e) { }
  return null;
}

function rndPick(arr, rng) { return arr[Math.floor(rng() * arr.length)]; }

function chassisById(id) { return CHASSIS.find(c => c.id === id); }
function driverById(id) { return DRIVERS.find(d => d.id === id); }
function trackById(id) { return TRACKS.find(t => t.id === id); }
function partById(id) { return PARTS.find(p => p.id === id); }
function sponsorById(id) { return SPONSORS.find(s => s.id === id); }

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
    v: 1, seed: opts.seed, season: opts.season || 1, round: 0, points: 0, money: 4000,
    chassis: ch.id, driver: dr.id, parts: ['e1', 't1', 'a1', 'c1'],
    own: ['e1', 't1', 'a1', 'c1'],
    rivals: makeRivals(rng, opts.season || 1, dr.id),
    standings: {}, history: [], tracks: list, trophies: 0,
    setupMem: null, done: false, sponsor: null, sponsorLeft: 0, sponsorHits: 0, sponsorDone: [],
    adapt: null, missed: 0, strikes: 0, gp: false
  };
  makeRivalsStandings(run);
  APP.run = run;
  APP.gpMode = false;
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
    bonus: (season - 1) * 0.8 + rng() * 6,
    startTyre: rng() < 0.45 ? 'S' : rng() < 0.8 ? 'M' : 'H'
  }));
}
function makeRivalsStandings(run) {
  run.standings = {};
  run.rivals.forEach(r => { const d = driverById(r.driver); run.standings[d ? d.name : r.driver] = 0; });
  run.standings.__player = 0;
  run.rival = (seasonRival(run) || {}).name || null;
}
/* older saves keyed the table by driver id as well as by name, which listed
   everybody twice and pushed the player's season position down. rebuild it
   from the field instead: exactly nine rivals and the player, nothing else */
function sanitizeStandings(run) {
  if (!run || !run.standings || !run.rivals) return;
  const names = new Set(run.rivals.map(r => {
    const d = driverById(r.driver);
    return d ? d.name : r.driver;
  }));
  const myDriver = driverById(run.driver);
  const myName = myDriver ? myDriver.name : null;
  const next = { __player: run.standings.__player || 0 };
  names.forEach(n => { next[n] = 0; });
  Object.keys(run.standings).forEach(k => {
    const v = run.standings[k] || 0;
    if (k === '__player') return;
    if (names.has(k)) { next[k] += v; return; }
    if (myName && k === myName) { next.__player += v; return; }
    const d = driverById(k);
    if (d && d.name === myName) { next.__player += v; return; }
    if (d && names.has(d.name)) { next[d.name] += v; return; }
    /* a name that is no longer on the grid is dropped, not ranked */
  });
  run.standings = next;
}
function runPlayerDriver(run) { return run.driver || 'han'; }

/* ---------- v2.0: the season rival ----------
   One name on the board that is not just another car. The rival is the man
   directly above the player in the season table — the one he has to catch —
   and, once he leads, the man directly below him, because a leader is chased.
   It is worked out from the standing alone, so the setup screen, the race,
   the result and the final table all agree; it only ever adds colour, never
   pace, so the field stays fair. */
function rivalStrength(run, name) {
  if (!run || !run.rivals) return -1;
  const r = run.rivals.find(x => {
    const d = driverById(x.driver);
    return d ? d.name === name : x.driver === name;
  });
  return r ? (r.bonus || 0) : -1;
}
function seasonRival(run) {
  if (!run || run.gp) return null;
  sanitizeStandings(run);
  const drv = driverById(run.driver);
  const myName = drv ? drv.name : '나';
  const rows = Object.keys(run.standings || {}).map(k => ({
    name: k === '__player' ? myName : k, pts: run.standings[k] || 0, me: k === '__player'
  }));
  if (rows.length < 2) return null;
  /* before a wheel has turned every name is on nil: the rival is then the
     strongest car in the field, the favourite the season is measured against */
  if (rows.every(r => r.pts === 0)) {
    const pool = rows.filter(r => !r.me).sort((a, b) => rivalStrength(run, b.name) - rivalStrength(run, a.name));
    const pick = pool[0];
    if (!pick) return null;
    return { name: pick.name, pts: 0, pos: 0, mePos: rows.length, myPts: 0, gap: 0,
      chasing: false, lead: false, preseason: true };
  }
  rows.sort((a, b) => (b.pts - a.pts)
    || (a.me === b.me ? (rivalStrength(run, b.name) - rivalStrength(run, a.name)) : (a.me ? 1 : -1)));
  const i = rows.findIndex(o => o.me);
  if (i < 0) return null;
  const above = i > 0 ? rows[i - 1] : null;
  const below = i + 1 < rows.length ? rows[i + 1] : null;
  const pick = above || below;
  if (!pick) return null;
  const gap = Math.abs(pick.pts - rows[i].pts);
  return {
    name: pick.name, pts: pick.pts, pos: rows.indexOf(pick) + 1, mePos: i + 1,
    myPts: rows[i].pts, gap, chasing: !above, lead: !above
  };
}
/* the rival's place in one race's classification, for the result screen */
function rivalRaceLine(R, out) {
  const name = out && out.rival ? out.rival : null;
  if (!name || !out || !out.res || !out.res.order) return null;
  const ro = out.res.order.find(o => !o.isPlayer && o.name === name);
  if (!ro) return null;
  const ahead = out.dnf ? false : (ro.dnf ? true : out.pos < ro.pos);
  return { name, pos: ro.pos, dnf: !!ro.dnf, mePos: out.pos, ahead };
}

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
  const base = 0.4 + round * 0.64 + (run.season - 1) * 0.5;
  return run.rivals.map((r, i) => {
    const ch = teamChassis(r.carId);
    const dr = driverById(r.driver);
    return {
      team: { name: r.team }, driver: dr,
      chassis: ch,
      body: (TEAMS.find(t => t.id === r.teamId) || {}).body || 'low',
      bonus: base + r.bonus + (i % 3) * 0.6,
      startTyre: r.startTyre
    };
  });
}

function playerSpecOf(run) {
  const ch = chassisById(run.chassis);
  const dr = driverById(run.driver);
  const parts = run.parts.map(partById).filter(Boolean);
  const spec = carSpec(ch, parts, dr);
  /* a driver who has just joined is still learning the car */
  const ad = run.adapt;
  if (ad && ad.left > 0 && ad.id === run.driver) {
    spec.vmax *= 0.972; spec.mu *= 0.988; spec.cons *= 0.9;
    spec.adapt = ad.left;
  }
  return spec;
}
function adaptRacesFor(d) { return (d.age >= 36 || d.cons >= 78) ? 1 : 2; }

/* setups */
function setupMods(setup, track) {
  const m = { vmax: 1, mu: 1, wear: 1, fuel: 1, label: {} };
  if (setup.engine === 'attack') { m.vmax *= 1.012; m.fuel *= 1.14; m.wear *= 1.35; }
  if (setup.engine === 'save') { m.vmax *= 0.985; m.fuel *= 0.9; m.wear *= 0.88; }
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

function fuelLoadFor(setup) { return setup.fuel === 'light' ? 0.62 : setup.fuel === 'full' ? 1.20 : 1.05; }
/* the tank in laps of racing. Light is a sprint load: it covers part of a race,
   so it only finishes behind a plan that puts fuel back in (2정지). Everything
   here — the setup screen line, the warning and the start of the race — reads
   this one function, so the promise on the screen is what the tank does. */
function fuelPlan(setup, laps) {
  const load = fuelLoadFor(setup);
  const perRace = FUEL_RACE * setupMods(setup).fuel;
  const frac = load / Math.max(0.05, perRace);
  const stints = setup.pit === 'two' ? 3 : 1;
  const need = setup.pit === 'two' ? 0.36 : 1;
  return { load, perRace, frac, lapsRange: frac * laps, stints, need, ok: frac >= need };
}
/* a light tank only finishes behind the sprint plan; a no-stop or one-stop
   car with a tank that cannot reach the flag is switched to a load that can,
   so nobody loses a race to a tank they did not understand */
function safeSetup(setup) {
  const s = Object.assign({}, setup);
  s.fix = null;
  if (s.fuel === 'light' && s.pit === 'one') {
    s.pit = 'two';
    s.fix = { k: 'pit', to: 'two', why: '가벼운 연료에 맞춰 피트마다 보급하는 2정지로 출발합니다' };
  }
  if (s.pit !== 'two') {
    const perRace = FUEL_RACE * setupMods(s).fuel;
    if (fuelLoadFor(s) < perRace - 0.001) {
      let to = perRace <= 1.10 ? 'mid' : 'full';
      if (to === s.fuel) to = 'full';       // mid can still be short on a push engine
      s.fix = { k: 'fuel', to, why: `보급이 없는 계획이라 연료를 ${to === 'mid' ? '표준' : '가득'}으로 채워 출발합니다` };
      s.fuel = to;
    }
  }
  return s;
}
/* how many radio calls each plan gets: a two-stop car has fresh tyres to
   spend on pushing, a no-stop car has to nurse one set all race */
function callsFor(setup) {
  if (setup.pit === 'two') return { push: 3, save: 2 };
  if (setup.pit === 'zero') return { push: 1, save: 3 };
  return { push: 2, save: 2 };
}
function lapsFor(track) { return clamp(Math.round(27500 / track.len), 6, 12); }

/* ---------- contract line / per-race target ---------- */
function cutNeed(run, racesDone) {
  const idx = Math.min(racesDone, SEASON_RACES - 1);
  return CUT[Math.max(0, Math.min(7, racesDone))];
}
function targetFor(run) {
  const need = CUT[Math.min(run.round + 1, 7)] - run.points;
  if (need <= 0) return { need: 0, minPos: 0, met: true, impossible: false };
  let minPos = 0;
  for (let p = 1; p <= 10; p++) if ((POINTS[p - 1] || 0) >= need) minPos = p;
  return { need, minPos, met: false, impossible: need > (POINTS[0] || 0) };
}
function cutGraceLeft(run) { return Math.max(0, CUT_GRACE - run.round); }

/* ---------- wait: is the contract already gone? ---------- */
function isCutFailed() {
  const run = APP.run;
  if (!run) return false;
  if (run.round < CUT_GRACE) return false;      // first three races: prize penalty only
  return (run.strikes || 0) >= 2;               // two misses: the contract ends
}

/* ---------- garage ---------- */
function ownedParts(run) { return (run.own || run.parts).map(partById).filter(Boolean); }
function mountedPart(run, slot) { return run.parts.map(partById).find(p => p && p.slot === slot) || null; }
function swapPart(slot, id) {
  const run = APP.run;
  if (!run || !(run.own || []).includes(id)) return false;
  const p = partById(id);
  if (!p || p.slot !== slot) return false;
  const idx = run.parts.findIndex(pid => (partById(pid) || {}).slot === slot);
  if (idx >= 0) run.parts[idx] = id; else run.parts.push(id);
  APP.meta.partSeen[id] = 1;
  saveRun(); saveMeta();
  return true;
}
/* which mounted parts open the no-stop plan? three routes, so the garage
   choice really forks: a durable compound, a low-drag aero package, or a big
   tank that lets the car run lean the whole way */
function zeroPitRoutes(run) {
  return guarded(run, () => {
    const t = mountedPart(run, 'tyre'), a = mountedPart(run, 'aero'), c = mountedPart(run, 'chassis');
    const out = [];
    if (t && (t.mod.wear || 0) <= -0.1) out.push('내마모 타이어');
    if (a && (a.mod.wear || 0) <= -0.1) out.push('저마모 에어로');
    if (c && (c.mod.fuel || 0) <= -0.08) out.push('연료 탱크 확장');
    if (!out.length) {
      const sum = [t, a, c].reduce((s2, p) => s2 + ((p && p.mod.wear) || 0), 0);
      if (sum <= -0.12) out.push('마모 부품 조합');
    }
    return out;
  }) || [];
}
function zeroPitAllowed(run) { return zeroPitRoutes(run).length > 0; }
function guarded(run, fn) { try { return fn(); } catch (e) { return false; } }

/* ---------- driver market / sponsors ---------- */
function driverOffers(run) {
  const rng = mulberry32((run.seed + run.round * 104729 + 11) >>> 0);
  const taken = new Set(run.rivals.map(r => r.driver));
  const pool = DRIVERS.filter(d => APP.meta.drivers[d.id] && d.id !== run.driver && !taken.has(d.id))
    .filter(d => d.fee <= run.money + 6000);
  const out = [];
  while (out.length < 2 && pool.length) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  return out;
}
function signDriver(id) {
  const run = APP.run;
  const d = driverById(id);
  if (!d || !APP.meta.drivers[id] || run.driver === id) return false;
  if (run.money < d.fee) return false;
  if (run.rivals.some(r => r.driver === id)) return false;
  run.money -= d.fee;
  run.driver = id;
  run.adapt = { id: id, left: adaptRacesFor(d) };
  saveRun(); AUD.play('cash');
  return true;
}
function sponsorOffers(run) {
  const rng = mulberry32((run.seed + run.round * 7919 + 3) >>> 0);
  const done = run.sponsorDone || [];
  const pool = SPONSORS.filter(s => !done.includes(s.id));
  const out = [];
  while (out.length < 2 && pool.length) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  return out;
}
/* the live sponsor contract: { sp, left, hits } */
function sponsorState(run) {
  if (!run || !run.sponsor) return null;
  const sp = sponsorById(run.sponsor);
  if (!sp) return null;
  return { sp, left: run.sponsorLeft != null ? run.sponsorLeft : 1, hits: run.sponsorHits || 0, term: SPONSOR_TERM };
}
function sponsorQuitFee(sp) { return sp ? Math.round(sp.pay * 0.6) : 0; }
function signSponsor(id) {
  const run = APP.run;
  const sp = sponsorById(id);
  if (!sp) return false;
  const cur = sponsorState(run);
  if (cur) {
    const fee = sponsorQuitFee(cur.sp);
    if (run.money + sp.pay < fee) return false;
    run.money -= fee;
  }
  run.sponsor = id;
  run.sponsorLeft = SPONSOR_TERM;
  run.sponsorHits = 0;
  run.money += sp.pay;
  run.sponsorDone = (run.sponsorDone || []).concat(sp.id);
  saveRun(); AUD.play('cash');
  return true;
}
function quitSponsor() {
  const run = APP.run;
  const cur = sponsorState(run);
  if (!cur) return false;
  const fee = sponsorQuitFee(cur.sp);
  if (run.money < fee) return false;
  run.money -= fee;
  run.sponsor = null; run.sponsorLeft = 0; run.sponsorHits = 0;
  saveRun(); AUD.play('cash');
  return true;
}

/* ---------- weather rolling ---------- */
function rollWeather(rng, track, laps) {
  const roll = rng();
  const w = { type: 'clear', rainStart: null, rainEnd: null, target: 0, wetStart: 0, rain: 0 };
  const chance = track.rain;
  if (roll * 100 < chance) {
    w.rain = 1;
    if (rng() < 0.28) {
      w.type = rng() < 0.4 ? 'storm' : 'shower';
      w.rainStart = 0;
      w.target = w.type === 'storm' ? 0.95 : 0.6;
      w.wetStart = 0.30 + rng() * 0.15;
      w.rainEnd = 1 + Math.floor(rng() * 2);
    } else {
      w.type = rng() < 0.35 ? 'storm' : 'shower';
      w.rainStart = 2 + Math.floor(rng() * Math.max(1, laps - 5));
      w.rainEnd = Math.min(laps - 1, w.rainStart + 1 + Math.floor(rng() * 2.4));
      w.target = w.type === 'storm' ? 0.95 : 0.62;
      /* ---- v1.7: every so often the rain is a squall — it arrives with one
         lap of warning and floods the track before a banker stop can cover it ---- */
      if (rng() < (w.type === 'storm' ? 0.55 : 0.34)) {
        w.squall = true;
        w.type = 'squall';
        w.target = 0.88;
        w.rainEnd = Math.min(laps - 1, w.rainStart + 1 + Math.floor(rng() * 1.6));
      }
    }
  } else if (roll * 100 < chance + 28) w.type = 'cloud';
  return w;
}

/* ---------- race start ---------- */
function startRace(setup, opts) {
  opts = opts || {};
  const run = APP.run;
  const track = opts.track || trackById(run.tracks[run.round]);
  const T = buildTrack(track);
  const laps = opts.laps || lapsFor(track);
  setup = safeSetup(setup);
  const seed = opts.seed != null ? (opts.seed >>> 0) : ((run.seed + run.round * 7919 + run.season * 131) >>> 0);
  const rng = mulberry32(seed);
  const weather = opts.weather || rollWeather(rng, track, laps);
  const spec = Object.assign({}, playerSpecOf(run));
  const sm0 = setupMods(setup);
  // a no-stop plan means nursing the tyres all race long
  spec.wearRate = spec.wearRate * sm0.wear * (setup.pit === 'zero' ? 0.97 : 1);
  const parLap = lapTime(T, spec.vmax * sm0.vmax, spec.mu * (T.def.corner || 1) * sm0.mu);
  const totalSim = parLap * laps + 40;
  const timeScale = clamp(totalSim / 72, 3, 14);
  const planLaps = setup.pit === 'one' ? [Math.round(laps * 0.52)]
    : setup.pit === 'two' ? [Math.round(laps * 0.32), Math.round(laps * 0.66)] : [];
  const cfg = {
    seed, track, laps, timeScale, round: run.round, plan: { laps: planLaps, done: 0 },
    setup: setup, fuelLoad: fuelLoadFor(setup), fuelMax: fuelLoadFor(setup),
    refuel: setup.pit === 'two',
    weather, wetStart: weather.wetStart || 0, lapPar: parLap,
    playerSpec: Object.assign({}, spec, { vmax: spec.vmax * sm0.vmax, mu: spec.mu * sm0.mu }),
    playerEntry: { driver: driverById(run.driver), chassis: chassisById(run.chassis), teamName: '내 팀' },
    callPush: callsFor(setup).push, callSave: callsFor(setup).save,
    rivals: rivalEntries(run, opts.round != null ? opts.round : run.round).map((r, i) =>
      Object.assign({}, r, { plan: rivalPlans(run, track, laps)[i] })),
    /* v1.8: the surface heat and the wind are part of the race, from the seed */
    cond: condFor(seed, track),
    /* v2.0: the season rival runs in this race, by name only */
    rivalName: (seasonRival(run) || {}).name || null
  };
  const R = createRace(cfg);
  R.fuelMul = sm0.fuel;
  R.seed = seed; R.laps = laps; R.trackId = track.id; R.def = track;
  R.setup = setup; R.timeScale = timeScale;
  R.fx = [];
  R.lapPar = parLap;
  R.weatherPlan = weather;
  R.gp = !!APP.gpMode;
  R.setupFix = setup.fix || null;
  if (R.setupFix) R.radio.push({ lap: 1, text: R.setupFix.why });
  /* the garage work from last race announces itself once, at the start */
  if (R.player.spec.syn && R.player.spec.syn.length) {
    R.radio.push({ lap: 1, text: '시너지 ' + R.player.spec.syn.length + '종 작동 — ' + R.player.spec.syn.map(s => s.name).join(' · ') });
  }
  R.previewPos = predictedGrid(run, track, setup).pos;
  R.player.fuel = cfg.fuelLoad;
  R.player.fuelMax = cfg.fuelMax;
  R.gridPos = R.player.pos;
  APP.race = R;
  APP.speedMul = 1; APP.paused = false; APP.acc = 0;
  return R;
}

/* ---------- race control calls ---------- */
/* what the pit wall is telling you right now: a cheap safety-car stop, an
   undercut on the car ahead, or a pit window that has just opened */
function strategyHint(R) {
  const p = R.player;
  if (!p || p.dnf || p.finished || p.pitT > 0) return null;
  const lapsLeft = R.laps - p.lap;
  if (R.sc.active && p.lap < R.laps - 1) {
    const base = p.spec.pitTime + (R.laneComp || 0);
    return { k: 'sc', tag: 'SC 피트', text: `세이프티카 — 피트 손실 60% (${Math.round(base)}초→${Math.round(base * SC_PIT_MUL)}초). 지금 들어가면 대열 뒤에서 재출발` };
  }
  /* ---- v1.7: the weather call is the biggest fork on the pit wall, so it
     speaks before the undercut does ---- */
  const W = R.weather;
  const slick = TIRE[p.tyre.comp].slick;
  const toRain = (W.rainStart != null && !W.raining && !W.stopped) ? W.rainStart - p.lap : null;
  if (toRain != null && toRain >= 1 && toRain <= 2 && slick && p.lap < R.laps - 1)
    return { k: 'rainsoon', tag: '비 ' + toRain + '랩', text: `${toRain}랩 뒤 ${W.squall ? '돌발 소나기' : '소나기'} — 지금 피트하면 인터로 언더컷` };
  if (!W.raining && W.wet > 0.30 && slick && p.lap < R.laps - 1)
    return { k: 'rainnow', tag: '젖은 트랙', text: '슬릭으로 젖은 노면 — 피트 인으로 인터를 끼우세요' };
  if (!W.raining && W.wet > 0.16 && !slick && p.lap < R.laps - 1)
    return { k: 'drysoon', tag: '슬릭 도박', text: `노면 ${Math.round(W.wet * 100)}% 마름 — 지금 슬릭으로 나가면 2랩 이득` };
  const ahead = findAhead(R, p, 400);
  if (ahead && !ahead.dnf && ahead.pitT <= 0) {
    const gapS = (progOf(R, ahead) - progOf(R, p)) / Math.max(20, p.v || 40);
    const theirPit = (!ahead.isPlayer && ahead.plan && ahead.planDone < ahead.plan.length)
      ? ahead.plan[ahead.planDone] - ahead.lap : 99;
    if (gapS < 9 && ahead.wear > p.wear + 0.10 && theirPit >= 1 && theirPit <= 2 && lapsLeft > 2)
      return { k: 'under', tag: '언더컷', text: `앞차 ${ahead.name} 피트 예상 — 지금 들어가면 언더컷` };
    if (gapS < 4 && ahead.wear > 0.62 && p.wear < ahead.wear - 0.08 && lapsLeft > 2)
      return { k: 'under2', tag: '언더컷', text: `앞차 ${ahead.name} 타이어가 끝났습니다 — 지금 피트로 언더컷` };
  }
  if (p.wear > 0.58 && lapsLeft >= 3 && p.pitCount === 0)
    return { k: 'win', tag: '피트 윈도우', text: `피트 윈도우 열림 — 타이어 ${Math.round((1 - p.wear) * 100)}% · ${lapsLeft}랩 남음` };
  if (R.plan && R.plan.done < R.plan.laps.length && R.plan.laps[R.plan.done] - p.lap === 1)
    return { k: 'next', tag: '다음 랩', text: '다음 랩 피트 — 크루 준비' };
  return null;
}

function callPit() {
  const R = APP.race; if (!R || R.phase === 'done') return false;
  const p = R.player;
  if (p.pitRequest || p.pitCount >= 3) return false;
  p.pitRequest = true;
  if (R.plan && R.plan.laps.length > R.plan.done) R.plan.done++;
  addRadio(R, p.dmg > 15 ? '박스 박스 — 타이어 교체하고 차도 정비합니다.' : '박스 박스 — 이번 랩에 들어갑니다.');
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
  addRadio(R, mode === 'attack' ? '푸시! 전부 짜냅니다.' : (R.weather.wet > 0.25 ? '타이어를 아끼고 미끄러짐을 줄입니다.' : '타이어를 아끼겠습니다.'));
  AUD.play('radio');
  return true;
}
/* ---------- the casual layer: start tap, nitro, pit timing ---------- */
/* the rocket start, applied the moment the tap is judged good */
function applyStartBoost(R) {
  R.startBoost = 1;
  const p = R.player;
  p.boostT = Math.max(p.boostT || 0, 4.5);
  p.press += 0.9;
  R.nitro = Math.min(100, (R.nitro || 0) + 25);
  R.pops.push({ s: p.s, off: 0, text: 'ROCKET START!', sub: '니트로 +25%', t: R.t, life: 2.6, col: '#7ee2ff', big: true, dy: 30 });
  R.radio.push({ lap: 1, text: '완벽한 스타트! 첫 코너까지 밀어붙입니다.' });
  AUD.play('boost');
  return true;
}
/* a tap on [⚡ 스타트!]: too early is a jump start, on the lamps out is the
   rocket. Judged the instant it is tapped, so the player knows at once. */
function tapStart(R) {
  if (!R || R.player.dnf) return false;
  const ts = Math.max(1, R.timeScale || 1);
  const LO = R.lightsOutT != null ? R.lightsOutT : 1.8 * ts;
  const d = LO - (R.gridT || 0);
  if (R.phase === 'grid' && d > 0.45 * ts) {
    R.radio.push({ lap: 1, text: '아직입니다 — 소등에 맞춰 탭!' });
    AUD.play('back');
    return false;
  }
  if (R.startBoost) return false;
  R.startPress = R.gridT || 0;
  if (d >= -0.40 * ts) return applyStartBoost(R);
  return false;
}

/* [🔥 부스트]: spend half the tank on five seconds of loud, free speed */
function callBoost() {
  const R = APP.race; if (!R || R.phase === 'done') return false;
  const p = R.player;
  if (p.dnf || p.finished) return false;
  if ((R.nitro || 0) < 50 || p.boostT > 0) return false;
  R.nitro -= 50;
  p.boostT = 5.0;
  if (p.mode === 'save') { p.mode = 'normal'; p.modeT = 0; }
  p.press += 0.55;
  addRadio(R, '니트로! 지금 밀어붙입니다.');
  AUD.play('boost');
  return true;
}

/* [🔧 지금 출고!]: the pit-stop timing bar — gold zone inside 1.2 s off */
function callPitOut() {
  const R = APP.race; if (!R || R.phase === 'done') return false;
  const p = R.player;
  if (!(p.pitT > 0) || (p.pitProg || 0) < 0.18 || (p.pitProg || 0) > 0.84) return false;
  if (R.pitMini && R.pitMini.hit) return false;
  const mark = (typeof RACEUI !== 'undefined' && RACEUI.pitMark) ? RACEUI.pitMark() : 0.5;
  if (Math.abs(mark - 0.5) <= 0.115) {
    p.pitT = Math.max(0.16, p.pitT - 1.2);
    p.pitDur = Math.max(0.16, (p.pitDur || p.pitT) - 1.2);
    R.nitro = Math.min(100, (R.nitro || 0) + 40);
    if (R.pitMini) R.pitMini.hit = true;
    R.pitGreatAt = (typeof performance !== 'undefined' ? performance.now() : 0);
    R.pops.push({ s: p.s, off: 0, text: 'ROCKET PIT!', sub: '-1.2초', t: R.t, life: 2.6, col: '#8fe6ff', big: true, dy: 30 });
    addRadio(R, '-1.2초 로켓 피트! 니트로 충전 완료.');
    AUD.play('pitgreat');
    return true;
  }
  addRadio(R, '피트 타이밍이 아쉽습니다 — 골드 존에 맞춰야 합니다.');
  AUD.play('back');
  return false;
}

function addRadio(R, text) {
  const last = R.radio[R.radio.length - 1];
  if (last && last.text === text) return;
  R.radio.push({ lap: (R.player.lap || 0) + 1, text });
}

/* ---------- analysis ---------- */
function analyzeRace(R) {
  const T = R.T, me = R.player;
  if (me.dnf) return null;
  const ref = R.order.find(c => c !== me && !c.dnf && c.finished) || R.order.find(c => c !== me && !c.dnf && c.laps.length > 0);
  if (!ref) return null;
  const corner = T.def.corner || 1;
  const nLap = Math.min(me.laps.length, ref.laps.length);
  if (!nLap) return null;
  /* chain decomposition: each factor is switched on one at a time.
     the lap is modelled with the mean of its start and end state, so a stop
     in the middle of the lap is not read as fresh tyres for the whole lap */
  function chain(c, L) {
    const dry = 'M';
    const wear = ((L.wear0 != null ? L.wear0 : L.wear) + L.wear) / 2;
    const dmg = ((L.dmg0 != null ? L.dmg0 : L.dmg) + L.dmg) / 2;
    const fuelV = ((L.fuel0 != null ? L.fuel0 : L.fuel) + L.fuel) / 2;
    const base = lapTime(T, c.spec.vmax * (1 - FUEL_K), c.spec.mu * corner);
    const t1 = base; // fresh tyre reference
    const wearT = lapTime(T, c.spec.vmax * (1 - FUEL_K), c.spec.mu * corner * gripWear(wear));
    const tyre = lapTime(T, c.spec.vmax * (1 - FUEL_K), c.spec.mu * corner * gripWear(wear) * gripOf(L.comp, L.wet, c.spec.wet));
    const dmgT = lapTime(T, c.spec.vmax * (1 - FUEL_K) * (1 - dmg / 700), c.spec.mu * corner * gripWear(wear) * gripOf(L.comp, L.wet, c.spec.wet) * (1 - dmg / 520));
    const modeMul = L.mode === 'attack' ? 1.016 : L.mode === 'save' ? 0.982 : 1;
    const mode = lapTime(T, c.spec.vmax * (1 - FUEL_K) * modeMul * (1 - dmg / 700), c.spec.mu * corner * gripWear(wear) * gripOf(L.comp, L.wet, c.spec.wet) * (1 - dmg / 520));
    const fuelF = clamp(fuelV, 0, 1.30);
    const fuel = lapTime(T, c.spec.vmax * (1 - FUEL_K * fuelF) * modeMul * (1 - dmg / 700), c.spec.mu * corner * gripWear(wear) * gripOf(L.comp, L.wet, c.spec.wet) * (1 - dmg / 520));
    return { base, wear: wearT, tyre, dmg: dmgT, mode, fuel, dry };
  }
  let carBase = 0, dWear = 0, dTyre = 0, dDmg = 0, dMode = 0, dFuel = 0, dPit = 0, dPitx = 0, dRest = 0;
  /* measured on track while it happened: the free-air time the car's own
     shadow spent, time stuck behind another car, held up by the safety car,
     gained in a slipstream, lost in a mistake */
  let dFree = 0, mTraf = 0, mVar = 0, mMist = 0;
  const lapInfo = [];
  for (let i = 0; i < nLap; i++) {
    const a = me.laps[i], b = ref.laps[i];
    // par (fresh, dry, no damage, normal, full fuel) difference
    carBase += lapTime(T, me.spec.vmax * (1 - FUEL_K), me.spec.mu * corner) - lapTime(T, ref.spec.vmax * (1 - FUEL_K), ref.spec.mu * corner);
    const ca = chain(me, a), cb = chain(ref, b);
    dWear += (ca.wear - ca.base) - (cb.wear - cb.base);
    dTyre += (ca.tyre - ca.wear) - (cb.tyre - cb.wear);
    dDmg += (ca.dmg - ca.tyre) - (cb.dmg - cb.tyre);
    dMode += (ca.mode - ca.dmg) - (cb.mode - cb.dmg);
    dFuel += (ca.fuel - ca.mode) - (cb.fuel - cb.mode);
    const pa = a.pit || 0, pb = b.pit || 0;
    dPit += pa - pb;
    dPitx += (a.pitx || 0) - (b.pitx || 0);
    dFree += (a.ideal || 0) - (b.ideal || 0);
    mTraf += (a.traf || 0) - (b.traf || 0);
    mVar += ((a.sc || 0) + (a.draft || 0)) - ((b.sc || 0) + (b.draft || 0));
    mMist += (a.mist || 0) - (b.mist || 0);
    dRest += (a.t - pa) - (b.t - pb);
    lapInfo.push({ lap: i + 1, mine: a.t, ref: b.t });
  }
  /* the six pace factors split the measured free-air difference: the model is
     only trusted for the division, the measured shadow sets the total */
  const pace = [carBase, dWear, dTyre, dDmg, dMode, dFuel];
  const paceSum = pace.reduce((s2, v) => s2 + v, 0);
  let k = 1;
  if (Math.abs(paceSum) > 0.08) k = dFree / paceSum;
  else { pace[0] += dFree - paceSum; k = 1; }
  const paceRows = pace.map(v => v * k);
  const trafficV = mTraf + mVar;
  const mistakeV = mMist;
  /* whatever the measured ledgers still miss */
  const residMeasured = dRest - dFree - trafficV - mistakeV - dPitx;
  let gap;
  if (me.finished && ref.finished) gap = me.finishTime - ref.finishTime;
  else {
    const d = (me.lap * T.len + me.s) - (ref.lap * T.len + ref.s);
    gap = -d / 55;
  }
  /* every second of the leftover is handed to one of the two named rows, in
     proportion to what was actually measured — the rows always sum to gap */
  const mag = Math.abs(trafficV) + Math.abs(mistakeV);
  let trafficRow = trafficV, mistakeRow = mistakeV;
  if (mag < 0.05) trafficRow += residMeasured;
  else {
    const w = Math.abs(trafficV) / mag;
    trafficRow += residMeasured * w;
    mistakeRow += residMeasured * (1 - w);
  }
  const rows = [];
  rows.push({ k: '차량·세팅', v: paceRows[0], hint: '차와 세팅의 기본 속도 차' });
  rows.push({ k: '타이어 마모', v: paceRows[1], hint: '타이어가 닳은 만큼 잃은 시간' });
  rows.push({ k: '타이어·노면', v: paceRows[2], hint: '고른 컴파운드와 젖은 정도의 궁합' });
  rows.push({ k: '손상', v: paceRows[3], hint: '접촉으로 상한 차' });
  rows.push({ k: '작전', v: paceRows[4], hint: '푸시·아껴라 사용' });
  rows.push({ k: '연료', v: paceRows[5], hint: '연료 무게·고갈' });
  rows.push({ k: '피트', v: dPit + dPitx, hint: '피트 횟수·정비·재출발' });
  rows.push({ k: '교통', v: trafficRow, hint: '막힘·드래프트·세이프티카' });
  rows.push({ k: '실수', v: mistakeRow, hint: '압박·스핀·미스' });
  const sum = rows.reduce((s, r) => s + r.v, 0);
  rows[rows.length - 1].v += gap - sum;
  const residShare = Math.abs(gap) > 0.05 ? Math.abs(residMeasured) / Math.abs(gap) : 0;
  return { rows, gap, ref: ref.name, refPos: ref.pos, mePos: me.pos, laps: lapInfo, nLap,
    resid: residMeasured, residShare, measured: { traf: mTraf, sc: mVar, mist: mMist } };
}

/* ---------- result & rewards ---------- */
function finishRunRound(R) {
  const run = APP.run;
  const res = R.result;
  if (!res) return null;
  const track = trackById(run.tracks[run.round]);
  const pos = res.dnf ? 10 : res.pos;
  let pts = res.dnf ? 0 : (POINTS[pos - 1] || 0);
  let prize = res.dnf ? 0 : (PRIZE[pos - 1] || 0);
  run.points += pts;
  // contract line: early misses cost prize money, later ones end the season
  const need = CUT[Math.min(run.round + 1, 7)];
  const metCut = run.points >= need;
  let cutNote = null;
  if (!metCut) {
    run.missed++;
    if (run.round < CUT_GRACE) {
      const lost = Math.round(prize * 0.4);
      prize -= lost;
      cutNote = { early: true, lost, need, strikes: run.strikes || 0 };
    } else {
      run.strikes = (run.strikes || 0) + 1;
      cutNote = { early: false, need, strikes: run.strikes };
    }
  } else {
    run.strikes = 0;
  }
  // sponsor payout for the contract signed before this race
  let sponsorOut = null;
  const cur = sponsorState(run);
  if (cur) {
    const sp = cur.sp;
    const ok = sponsorMet(sp, pos, R.gridPos || pos, res.dnf, res.dmg || 0);
    const money = ok ? sp.bonus : -sp.pen;
    run.money += money;
    if (ok) run.sponsorHits = (run.sponsorHits || 0) + 1;
    run.sponsorLeft = Math.max(0, cur.left - 1);
    let final = 0, done = false;
    if (run.sponsorLeft === 0) {
      done = true;
      if ((run.sponsorHits || 0) >= 2) { final = sp.final || Math.round(sp.bonus * 1.5); run.money += final; }
    }
    sponsorOut = { sp, ok, money, final, done, left: run.sponsorLeft, hits: run.sponsorHits || 0, term: SPONSOR_TERM };
    if (done) { run.sponsor = null; run.sponsorLeft = 0; run.sponsorHits = 0; }
  }
  if (run.adapt && run.adapt.left > 0) {
    run.adapt.left--;
    if (run.adapt.left <= 0) run.adapt = null;
  }
  /* the casual layer pays out here: combo, fastest lap, and overtaking */
  const myPasses = R.player.passes || 0;
  const otherMax = R.cars.filter(c => !c.isPlayer).reduce((m, c) => Math.max(m, c.passes || 0), 0);
  /* 4 passes is a good race, 8 is a pass master: the tier is the reward, and
     leading the whole field is called out on top of it */
  const passBonus = res.dnf || myPasses < 4 ? 0 : myPasses >= 8 ? 700 : 300;
  const passKing = !res.dnf && myPasses >= 4 && myPasses >= otherMax;
  /* v1.8: the field's top overtaker, player included — the rival you have to
     answer next race. a tie goes to the player. */
  const passTable = R.cars.map(c => ({ name: c.name, n: c.passes || 0, isPlayer: !!c.isPlayer }))
    .sort((x, y) => (y.n - x.n) || (x.isPlayer === y.isPlayer ? 0 : x.isPlayer ? -1 : 1));
  const overtakeKing = passTable.length && passTable[0].n > 0 ? passTable[0] : null;
  if (passBonus) R.bonusMoney = (R.bonusMoney || 0) + passBonus;
  R.passBonus = passBonus; R.passKing = passKing;
  const bonus = Math.round(R.bonusMoney || 0);
  if (bonus) prize += bonus;
  run.money += prize;
  const bestLap = R.player.laps.length ? Math.min.apply(null, R.player.laps.map(l => l.t)) : null;
  if (bestLap && (!run.bestLap || bestLap < run.bestLap)) run.bestLap = bestLap;
  run.history.push({ track: track.id, pos, pts, dnf: res.dnf, time: res.time, best: bestLap });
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
  /* the rival you race next time is the man next to you in the new table */
  run.rival = (seasonRival(run) || {}).name || null;
  APP.meta.trophies += tw;
  APP.meta.races++;
  if (pos === 1) APP.meta.wins++;
  if (pos <= 3) APP.meta.pods++;
  APP.meta.bestTrack[track.id] = Math.min(APP.meta.bestTrack[track.id] || 99, pos);
  checkAchievements(R, res, pos);
  const analysis = analyzeRace(R);
  run.round++;
  const out = { pos, pts, prize, trophies: tw, dnf: res.dnf, track, analysis, res, cutNote, sponsorOut, money: run.money, bonus, comboBonus: Math.round(R.comboBonus || 0), fastestBonus: Math.round(R.fastestBonus || 0),
    passBonus, passKing, passes: myPasses, battleMax: Math.round((R.battleMax || 0) * 10) / 10,
    battles: { n: R.battleN || 0, w: R.battleW || 0, l: R.battleL || 0 },
    overtakeKing, cond: R.cond || null, rival: R.rivalName || null,
    rivalNext: run.rival || null,
    rivalPasses: R.rivalPasses || 0, rivalLost: R.rivalLost || 0,
    syn: (R.player.spec.syn || []).map(s => s.name) };
  out.rivalLine = rivalRaceLine(R, out);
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
  sanitizeStandings(run);
  const order = Object.entries(run.standings).map(([k, v]) => ({ name: k === '__player' ? driverById(run.driver).name : k, pts: v, me: k === '__player' }));
  order.sort((a, b) => b.pts - a.pts);
  const meIdx = Math.min(order.findIndex(o => o.me) + 1, order.length);
  const passed = run.points >= CUT[SEASON_RACES - 1];
  return { order, pos: meIdx, passed };
}

/* the season as it goes into the record room */
function seasonRecord(run, passed) {
  const sum = seasonSummary();
  const wins = run.history.filter(h => !h.dnf && h.pos === 1).length;
  const pods = run.history.filter(h => !h.dnf && h.pos <= 3).length;
  const best = run.bestLap || run.history.reduce((m, h) => h.best ? Math.min(m, h.best) : m, 99);
  return {
    season: run.season, driver: run.driver, chassis: run.chassis,
    pts: run.points, pos: sum.pos, wins, pods, bestLap: best < 99 ? best : null,
    trophies: run.trophies || 0, passed: !!passed,
    parts: (run.own || run.parts || []).length, sponsors: (run.sponsorDone || []).length,
    races: run.history.length, at: Date.now()
  };
}
function pushHall(rec) {
  const M = APP.meta;
  if (!Array.isArray(M.hall)) M.hall = [];
  M.hall.push(rec);
  if (M.hall.length > 24) M.hall = M.hall.slice(-24);
  saveMeta();
}
/* what the next season asks of you */
function nextSeasonLine(run) {
  const next = (run.season || 1) + 1;
  /* the field grows a little each season: (0.8 + 0.5) of rival bonus is about
     0.4 m/s of top speed, so say that instead of an invented number */
  return `시즌 ${next} — 상대 페이스 +0.5%, 계약선 ${CUT[SEASON_RACES - 1]}점. 남은 트로피 ★${APP.meta.trophies}로 차체·드라이버를 열 수 있습니다.`;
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
  const owned = new Set(run ? (run.own || run.parts) : []);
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
  run.own = run.own || run.parts.slice();
  if (!run.own.includes(part.id)) run.own.push(part.id);
  const idx = run.parts.findIndex(id => (partById(id) || {}).slot === part.slot);
  if (idx >= 0) run.parts[idx] = part.id; else run.parts.push(part.id);
  APP.meta.partSeen[part.id] = 1;
  if (Object.keys(APP.meta.partSeen).length >= 10) { if (!APP.meta.achs.part10) APP.meta.achs.part10 = 1; }
  saveRun(); saveMeta();
}

/* ---------- movement between rounds ---------- */
function nextRound() {
  const run = APP.run;
  if (!run) return 'title';
  if (run.round >= SEASON_RACES) return 'end';
  saveRun();
  return 'setup';
}

/* ---------- today's grand prix ---------- */
function gpKey(d) {
  const dt = d || new Date();
  const p = (n) => (n < 10 ? '0' : '') + n;
  return dt.getFullYear() + '-' + p(dt.getMonth() + 1) + '-' + p(dt.getDate());
}
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function gpToday(d) {
  const key = gpKey(d);
  const seed = hashStr(key);
  const rng = mulberry32(seed);
  const track = TRACKS[Math.floor(rng() * TRACKS.length)];
  const laps = lapsFor(track);
  const weather = rollWeather(rng, track, laps);
  const mods = [];
  const used = {};
  for (let i = 0; i < 2; i++) {
    if (i === 1 && rng() > 0.5) break;
    for (let t = 0; t < 12; t++) {
      const m = GP_MODS[Math.floor(rng() * GP_MODS.length)];
      const keys = Object.keys(m.set);
      if (keys.some(k => used[k]) || mods.some(x => x.id === m.id)) continue;
      /* a sprint load needs a stop that refuels: never pair it with no-stop */
      if ((m.id === 'lightFuel' && mods.some(x => x.id === 'zeroPit')) ||
        (m.id === 'zeroPit' && mods.some(x => x.id === 'lightFuel'))) continue;
      keys.forEach(k => used[k] = 1);
      mods.push(m);
      break;
    }
  }
  const rivals = makeRivals(mulberry32(seed + 77), 1, 'han');
  return { key, seed, track, laps, weather, mods, rivals, chassis: 'coupe', driver: 'han',
    cond: condFor(seed, track) };
}
function gpBest(key) {
  return (APP.meta.gp && APP.meta.gp[key]) || null;
}
function gpStart(setup) {
  const gp = APP.gp;
  if (!gp) return null;
  const run = {
    v: 1, seed: gp.seed, season: 1, round: 0, points: 0, money: 0,
    chassis: gp.chassis, driver: gp.driver,
    parts: ['e1', 't1', 'a1', 'c1'], own: ['e1', 't1', 'a1', 'c1'],
    rivals: gp.rivals, standings: {}, history: [], tracks: [gp.track.id],
    sponsor: null, sponsorDone: [], missed: 0, strikes: 0, gp: true
  };
  APP.run = run;
  APP.gpMode = true;
  const R = startRace(setup, { track: gp.track, laps: gp.laps, seed: gp.seed, weather: gp.weather, round: 0 });
  return R;
}
function finishGP(R) {
  const gp = APP.gp, res = R.result;
  if (!gp || !res) return null;
  const time = res.dnf ? null : res.time;
  const key = gp.key;
  const prev = APP.meta.gp[key] || { best: null, runs: 0, bestPos: 99 };
  const rec = { best: prev.best, runs: (prev.runs || 0) + 1, bestPos: prev.bestPos || 99 };
  let record = false;
  if (time != null && (rec.best == null || time < rec.best)) { rec.best = time; record = true; }
  if (res.pos < (rec.bestPos || 99)) rec.bestPos = res.pos;
  rec.date = key;
  APP.meta.gp[key] = rec;
  APP.meta.races++;
  if (res.pos === 1) APP.meta.wins++;
  if (res.pos <= 3) APP.meta.pods++;
  let tw = 4 + Math.max(0, 9 - res.pos) + Math.min(6, Math.round((R.bonusMoney || 0) / 500));
  APP.meta.trophies += tw;
  saveMeta();
  /* v1.9: the field's top overtaker and the fights of the day belong on the
     grand prix card too, not only on the season result */
  const passTable = R.cars.map(c => ({ name: c.name, n: c.passes || 0, isPlayer: !!c.isPlayer }))
    .sort((x, y) => (y.n - x.n) || (x.isPlayer === y.isPlayer ? 0 : x.isPlayer ? -1 : 1));
  const overtakeKing = passTable.length && passTable[0].n > 0 ? passTable[0] : null;
  const battles = { n: R.battleN || 0, w: R.battleW || 0, l: R.battleL || 0 };
  const longest = R.battleLog && R.battleLog.length ? Math.max.apply(null, R.battleLog.map(b => b.dur || 0)) : 0;
  const out = { pos: res.pos, dnf: res.dnf, time, record, best: rec.best, runs: rec.runs, track: gp.track, res, trophies: tw, bestPos: rec.bestPos,
    overtakeKing, battles, battleMax: Math.round(longest * 10) / 10, passes: R.player.passes || 0,
    cond: gp.cond || R.cond || null };
  APP.gpResult = out;
  return out;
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
  if (APP.screen === 'race' && !APP.paused && !APP.freeze && R.phase !== 'done') {
    const STEP = 0.05;
    /* the start lights run on the race clock whatever the speed setting, so
       the lights-out tap is a skill on 1× and on 4× alike */
    const mul = R.phase === 'grid' ? 1 : APP.speedMul;
    APP.acc += dt * R.timeScale * mul;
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

/* ---------- analysis helper for the UI ---------- */
function weatherLabel(w) {
  if (w.wet >= 0.52) return '폭우';
  if (w.wet >= 0.24) return '젖음';
  if (w.wet >= 0.09) return '습함';
  if (w.wet >= 0.02) return '마름';
  return '건조';
}
