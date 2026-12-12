import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *
JS = r"""
() => {
  const orig = condFor;
  const neutral = (seed, tr) => ({surf:30, wind:'calm', kph:0, wearMul:1, vmaxMul:1, muMul:1, fuelMul:1, draftAdd:0, spinMul:1});
  function run(n, fn, label) {
    condFor = fn;
    let dnf = 0, pos = [], dmg = [];
    for (let i = 0; i < n; i++) {
      newSeason({seed: 3300 + i * 29, chassis:'coupe', driver:'han', season:1});
      const r = APP.run; const t = trackById(r.tracks[r.round]);
      const st = {engine:'normal', tyre:'M', aero:'mid', fuel:'mid', pit:'one'};
      const R = startRace(st);
      let k = 0; while (R.phase !== 'done' && k < 60000) { stepRace(R, 0.05); k++; }
      if (R.result.dnf) dnf++;
      pos.push(R.result.pos); dmg.push(Math.round(R.result.dmg));
    }
    condFor = orig;
    return {label, n, dnf, avgPos: +(pos.reduce((a,b)=>a+b,0)/n).toFixed(2), avgDmg: +(dmg.reduce((a,b)=>a+b,0)/n).toFixed(1)};
  }
  const out = [];
  out.push(run(120, neutral, 'neutral'));
  out.push(run(120, (s,t) => Object.assign(neutral(s,t), {wind:'cross', spinMul:1.12}), 'cross only'));
  out.push(run(120, (s,t) => Object.assign(neutral(s,t), {wearMul:1.10}), 'hot only'));
  out.push(run(120, orig, 'live'));
  return out;
}
"""
with sync_playwright() as p:
    b, pg = launch(p, 360, 640, 1)
    errs=[]
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    open_game(pg)
    r = pg.evaluate(JS)
    print(json.dumps(r, ensure_ascii=False))
    print("errs", errs[:2])
    b.close()
