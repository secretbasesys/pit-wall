#!/usr/bin/env python3
"""v1.8 checks: fight record, overtake king, conditions, synergies, board type."""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

JS_LOGIC = r"""
() => {
  const out = {syn: [], cond: [], races: [], errs: []};
  /* --- synergies: nine, and each new package really fires --- */
  const P = id => partById(id);
  const mount = ids => ids.map(P);
  out.synTotal = allSynergies().length;
  const want = [
    ['powergrip', ['e3','t5','a1','c1']],
    ['pitace',   ['e1','t2','a1','c4']],
    ['cruise',   ['e5','t1','a6','c1']]
  ];
  want.forEach(([id, ids]) => {
    const got = activeSynergies(mount(ids)).map(s => s.id);
    out.syn.push({id, on: got.includes(id), got});
  });
  /* they are reachable and pay somewhere the sim reads */
  out.powergripEff = synergyEffects(mount(['e3','t5','a1','c1']));
  out.pitaceSpec = (() => { const s = carSpec(chassisById('coupe'), mount(['e1','t2','a1','c4']), driverById('han')); return s.pitTime; })();
  out.cruiseSpec = (() => { const s = carSpec(chassisById('coupe'), mount(['e5','t1','a6','c1']), driverById('han')); return s.fuelMod; })();

  /* --- conditions: deterministic, same in preview and race, all four winds --- */
  const seen = {};
  for (let i = 0; i < 40; i++) {
    const seed = 7000 + i * 37;
    const tr = TRACKS[i % TRACKS.length];
    const a = condFor(seed, tr), b = condFor(seed, tr);
    if (a.surf !== b.surf || a.wind !== b.wind || a.kph !== b.kph) out.errs.push('cond not deterministic ' + seed);
    seen[a.wind] = (seen[a.wind] || 0) + 1;
  }
  out.winds = seen;

  /* preview == race for a real round */
  newSeason({seed: 4242, chassis: 'coupe', driver: 'han', season: 1});
  const run = APP.run;
  const tr = trackById(run.tracks[run.round]);
  const pv = previewWeather(run, tr, lapsFor(tr));
  const R0 = startRace({engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit:'one'});
  out.previewMatch = !!(pv.cond && R0.cond && pv.cond.surf === R0.cond.surf && pv.cond.wind === R0.cond.wind);
  out.condUI = {surf: R0.cond.surf, wind: R0.cond.wind, wearMul: +R0.cond.wearMul.toFixed(3)};

  /* --- run 18 races: fight record adds up and the king exists --- */
  for (let i = 0; i < 18; i++) {
    newSeason({seed: 9100 + i * 61, chassis: 'coupe', driver: 'han', season: 1});
    const r2 = APP.run;
    const t2 = trackById(r2.tracks[r2.round]);
    const R = startRace({engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit:'one'});
    let n = 0;
    while (R.phase !== 'done' && n < 60000) { stepRace(R, 0.05); n++; }
    const bt = R.result.battles;
    const sum = bt.n === 0 || bt.w === undefined ? bt.n : bt.w + bt.l;
    if (bt.w + bt.l !== bt.n) out.errs.push('battle sum ' + JSON.stringify(bt));
    const king = R.cars.map(c => ({name: c.name, n: c.passes || 0, me: !!c.isPlayer}))
      .sort((x, y) => y.n - x.n)[0];
    out.races.push({track: t2.id, pos: R.result.pos, dnf: !!R.result.dnf,
      battles: bt, max: +(R.battleMax || 0).toFixed(1),
      passes: R.player.passes || 0, king: king ? king.name : null, kingN: king ? king.n : 0,
      lamp: R.cond.surf, wind: R.cond.wind});
  }
  return out;
}
"""

JS_DOM = r"""
() => {
  const out = {};
  const strip = document.querySelector('.condStrip');
  out.strip = !!strip;
  out.stripText = strip ? strip.innerText.replace(/\s+/g, ' ').trim().slice(0, 160) : '';
  out.synRows = document.querySelectorAll('.synRow').length;
  out.synHead = (document.querySelector('.synHead') || {}).innerText || '';
  return out;
}
"""

with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 2)
    errs = []
    pg.on("pageerror", lambda e: errs.append("page:" + str(e)[:200]))
    pg.on("console", lambda m: errs.append("con:" + m.text[:160]) if m.type == "error" else None)
    open_game(pg)
    res = pg.evaluate(JS_LOGIC)
    # setup screen (new season -> setup)
    pg.click("[data-act='new']"); pg.wait_for_timeout(300)
    pg.click("[data-act='season-go']"); pg.wait_for_timeout(500)
    dom = pg.evaluate(JS_DOM)
    fn = pg.evaluate("()=>getComputedStyle(document.querySelector('.tower .tn')||document.body).fontFamily")
    pg.screenshot(path=f"{ROOT}/shots/v18_setup_cond.png", full_page=False)
    b.close()

print(json.dumps({k:v for k,v in res.items() if k!="races"}, ensure_ascii=False, indent=1))
print("DOM", json.dumps(dom, ensure_ascii=False))
print("tower font:", fn)
print("console errors:", errs)
rs = res["races"]
print("battles per race:", [r["battles"]["n"] for r in rs])
print("wins/losses:", [(r["battles"]["w"], r["battles"]["l"]) for r in rs])
print("kings:", [(r["king"], r["kingN"], r["passes"]) for r in rs])
print("conditions:", [(r["lamp"], r["wind"]) for r in rs])
