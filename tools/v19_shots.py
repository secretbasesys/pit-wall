#!/usr/bin/env python3
"""v1.9 representative screenshots: the day on the tarmac and the moments.

  v19_race_hot      hot, crosswind race on a big screen (wind arrows, strips)
  v19_race_hot_360  the same on a 360 phone
  v19_race_cold     a cold morning: pale tar, frost line, limp flags if calm
  v19_race_wet      a wet track: sheen down the racing line and standing water
  v19_race_nitro    the nitro burn with the wake chevrons
  v19_race_battle   the moment a fight is decided (BATTLE WON + wash)
  v19_gp_result     the grand prix card with the field's overtaker
"""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

OUT = ROOT + "/final"
os.makedirs(OUT, exist_ok=True)
errs = []

FIND = r"""
([want, wantRain]) => {
  /* the race seed is derived from the run, so walk seasons and rounds until
     the day the race will actually be run on is the one we want to show */
  for (let s = 0; s < 260; s++) {
    const seed = 3000 + s * 13;
    for (let round = 0; round < 8; round++) {
      newSeason({ seed: seed, chassis: 'coupe', driver: 'lia', season: 1 });
      const run = APP.run;
      run.round = round;
      const tr = trackById(run.tracks[round]);
      const race = (run.seed + round * 7919 + run.season * 131) >>> 0;
      const c = condFor(race, tr);
      const w = previewWeather(run, tr, lapsFor(tr));
      const rain = w.rainStart != null || (w.wetStart || 0) > 0.2;
      let ok = true;
      Object.keys(want).forEach(k => { if (c[k] !== want[k]) ok = false; });
      if (wantRain === true && !rain) ok = false;
      if (wantRain === false && rain) ok = false;
      if (ok) return { seed, round, cond: c, track: tr.id, laps: lapsFor(tr),
        rainStart: w.rainStart, wetStart: w.wetStart || 0 };
    }
  }
  return null;
}
"""


def start(pg, hit):
    pg.evaluate("(a)=>{newSeason({seed:a[0], chassis:'coupe', driver:'lia', season:1}); APP.run.round=a[1]; UI.screenSetup();}",
                [hit["seed"], hit["round"]])
    pg.wait_for_timeout(400)
    pg.click("[data-act='race-start']")
    pg.wait_for_timeout(1000)


def step(pg, n=600, hold=False):
    pg.evaluate("(a)=>{const R=APP.race;APP.freeze=true;let n=0;while(n<a[0]&&R.phase!=='done'){stepRace(R,0.05);n++;}}", [n])
    redraw(pg)


def redraw(pg):
    """draw the frozen frame now, so a screenshot can never catch the one before"""
    pg.evaluate("""()=>{const R=APP.race;const cv=document.getElementById('map');
      if(cv) drawRace(cv, R, performance.now()/1000, APP.dpr||1);
      const fc=document.getElementById('focusCv');
      if(fc) drawFocus(fc, R, APP.dpr||1);}""")
    pg.wait_for_timeout(120)


with sync_playwright() as p:
    # ---------------- desktop: a hot, windy day ----------------
    b, pg = launch(p, 1280, 800, 1)
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.on("console", lambda m: errs.append(m.text[:160]) if m.type == "error" else None)
    open_game(pg)
    hot = pg.evaluate(FIND, [{"surf": 44}, False])
    print("hot:", hot)
    start(pg, hot)
    step(pg, 900)
    pg.screenshot(path=f"{OUT}/v19_race_hot.png")
    print("  vis:", pg.evaluate("JSON.stringify(APP.race._vis)"))
    print("  hud:", pg.inner_text("#rWx"), "|", pg.inner_text("#rWx2"))
    b.close()

    # ---------------- portrait 390: the same day, on a phone ----------------
    b, pg = launch(p, 390, 844, 2)
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    open_game(pg)
    start(pg, hot)
    step(pg, 700)
    pg.screenshot(path=f"{OUT}/v19_race_hot_390.png")
    print("390 vis:", pg.evaluate("JSON.stringify(APP.race._vis)"))
    b.close()

    # ---------------- 360 phone: cold and calm ----------------
    b, pg = launch(p, 360, 640, 2)
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    open_game(pg)
    cold = pg.evaluate(FIND, [{"surf": 19, "wind": "calm"}, False])
    print("cold:", cold)
    start(pg, cold)
    step(pg, 700)
    pg.screenshot(path=f"{OUT}/v19_race_cold_360.png")
    ov = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    print("360 vis:", pg.evaluate("JSON.stringify(APP.race._vis)"), "| overflow", ov)
    b.close()

    # ---------------- wet: sheen and standing water ----------------
    b, pg = launch(p, 390, 844, 2)
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    open_game(pg)
    wet = pg.evaluate(FIND, [{}, True])
    print("wet:", wet)
    start(pg, wet)
    # run until the rain has actually arrived, then stop on it
    wetinfo = pg.evaluate(r"""() => {
      const R = APP.race; APP.freeze = true; let n = 0;
      while (R.phase !== 'done' && n < 9000 && R.weather.wet < 0.55) { stepRace(R, 0.05); n++; }
      return { wet: +R.weather.wet.toFixed(2), lap: R.player.lap + 1, t: +R.t.toFixed(1) };
    }""")
    print("  rain arrived:", wetinfo)
    redraw(pg)
    pg.screenshot(path=f"{OUT}/v19_race_wet.png")
    print("  wet vis:", pg.evaluate("JSON.stringify(APP.race._vis)"), "|", pg.inner_text("#rWx"))
    b.close()

    # ---------------- nitro and the moment a fight is decided ----------------
    b, pg = launch(p, 390, 844, 2)
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    open_game(pg)
    start(pg, hot)
    # drive until a counted fight has just ended
    info = pg.evaluate(r"""() => {
      const R = APP.race; APP.freeze = true;
      let n = 0, hit = null;
      while (R.phase !== 'done' && n < 60000) {
        stepRace(R, 0.05); n++;
        if ((R.battleN || 0) >= 1) { hit = R.battleLog[R.battleLog.length - 1]; break; }
      }
      return { hit, t: +R.t.toFixed(1), n };
    }""")
    print("battle:", info)
    # re-fire the same moment through the game's own function so the shot
    # catches the wash and the pop while they are still on screen
    pg.evaluate("""()=>{const R=APP.race;APP.freeze=true;
      const b=R.battleLog[R.battleLog.length-1];
      const o=R.cars.find(c=>c.name===b.name);
      /* the pop fades in over a third of a second of race clock, so let the
         frozen sim take those few steps, then fire the wash for the frame */
      R.pops.length=0; resultPop(R,b.win,o);
      for(let k=0;k<8;k++) stepRace(R,0.05);
      R.flash={t0:performance.now(), win:b.win};}""")
    redraw(pg)
    pg.screenshot(path=f"{OUT}/v19_race_battle.png")
    print("  flash:", pg.evaluate("JSON.stringify(APP.race.flash)"),
          "| pops:", pg.evaluate("JSON.stringify((APP.race.pops||[]).map(p=>p.text))"))
    # the nitro burn, held for the shot
    pg.evaluate("()=>{const R=APP.race;R.flash=null;R.pops=[];R.nitro=100;R.player.boostT=2.2;APP.freeze=true;}")
    redraw(pg)
    pg.screenshot(path=f"{OUT}/v19_race_nitro.png")
    pg.evaluate("()=>{const R=APP.race;let n=0;while(R.phase!=='done'&&n<60000){stepRace(R,0.05);n++;}}")
    pg.wait_for_timeout(2400)
    b.close()

    # ---------------- the grand prix card ----------------
    b, pg = launch(p, 390, 844, 2)
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    open_game(pg)
    pg.click("[data-act='gp']")
    pg.wait_for_timeout(400)
    pg.click("[data-act='gp-go']")
    pg.wait_for_timeout(1100)
    pg.evaluate("()=>{const R=APP.race;let n=0;while(R.phase!=='done'&&n<60000){stepRace(R,0.05);n++;}}")
    pg.wait_for_timeout(1300)
    pg.screenshot(path=f"{OUT}/v19_gp_result.png")
    print("gp king:", pg.inner_text(".gpKing") if pg.query_selector(".gpKing") else "MISSING",
          "| btl:", pg.inner_text(".gpBtl") if pg.query_selector(".gpBtl") else "MISSING")
    b.close()

print("errors:", errs[:5])
