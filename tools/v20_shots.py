#!/usr/bin/env python3
"""v2.0 representative screenshots.

  v20_setup_rival     the setup screen names the season rival
  v20_wind_390        a side wind: arrows only in the map's outer margin
  v20_wind_desk       the same on a big screen
  v20_surface_neutral 29℃ — the neutral tarmac tone v1.9 did not draw
  v20_surface_cold    19℃ — the cold tone, for comparison
  v20_race_rival      the rival on the board and in the battle chip
  v20_rival_pass      the moment the rival is passed (RIVAL PASSED + radio)
  v20_result_rival    the result names the rival and marks the table
  v20_gp_dnf          a grand prix retirement with its cause on the card
"""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

OUT = ROOT + "/final"
os.makedirs(OUT, exist_ok=True)
errs = []

FIND = r"""
([want, wantRain]) => {
  for (let s = 0; s < 420; s++) {
    const seed = 3000 + s * 13;
    for (let round = 0; round < 8; round++) {
      newSeason({ seed: seed, chassis: 'coupe', driver: 'lia', season: 1 });
      const run = APP.run; run.round = round;
      const tr = trackById(run.tracks[round]);
      const race = (run.seed + round * 7919 + run.season * 131) >>> 0;
      const c = condFor(race, tr);
      const w = previewWeather(run, tr, lapsFor(tr));
      const rain = w.rainStart != null || (w.wetStart || 0) > 0.2;
      let ok = true;
      Object.keys(want).forEach(k => { if (c[k] !== want[k]) ok = false; });
      if (wantRain === true && !rain) ok = false;
      if (wantRain === false && rain) ok = false;
      if (ok) return { seed, round, cond: c, track: tr.id, laps: lapsFor(tr) };
    }
  }
  return null;
}
"""


def start(pg, hit, click=True):
    pg.evaluate("(a)=>{newSeason({seed:a[0], chassis:'coupe', driver:'lia', season:1}); APP.run.round=a[1]; UI.screenSetup();}",
                [hit["seed"], hit["round"]])
    pg.wait_for_timeout(380)
    if click:
        pg.click("[data-act='race-start']")
        pg.wait_for_timeout(950)


def play_to(pg, hit):
    """run the rounds before the one we want to photograph, so the season
    table and the contract line are real numbers"""
    pg.evaluate("(a)=>{newSeason({seed:a[0], chassis:'coupe', driver:'lia', season:1});}", [hit["seed"]])
    pg.evaluate("""(rounds)=>{
      const setup={engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit:'one'};
      for(let r=0;r<rounds;r++){
        const R=startRace(setup);
        let n=0; while(R.phase!=='done'&&n<90000){stepRace(R,0.05);n++;}
        finishRunRound(R);
      }
    }""", hit["round"])
    pg.evaluate("()=>{UI.screenSetup();}")
    pg.wait_for_timeout(380)


def dnf_player(pg):
    pg.evaluate("""()=>{const R=APP.race; R.player.spec.dnf=100; R.player.dmg=99;
      let n=0; while(R.phase!=='done'&&n<90000){stepRace(R,0.05);n++;}}""")
    pg.wait_for_timeout(1400)


def step(pg, n=900):
    pg.evaluate("(a)=>{const R=APP.race;const cv=document.getElementById('map');APP.freeze=true;let n=0;while(n<a[0]&&R.phase!=='done'){stepRace(R,0.05);n++;}\n      if(cv) drawRace(cv, R, performance.now()/1000, APP.dpr||1);}", [n])
    pg.wait_for_timeout(140)


def redraw(pg):
    pg.evaluate("""()=>{const R=APP.race;const cv=document.getElementById('map');
      if(cv) drawRace(cv, R, performance.now()/1000, APP.dpr||1);
      const fc=document.getElementById('focusCv'); if(fc) drawFocus(fc, R, APP.dpr||1);}""")
    pg.wait_for_timeout(120)


with sync_playwright() as p:
    # ---------------- setup: the rival line ----------------
    b, pg = launch(p, 390, 844, 2)
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    open_game(pg)
    hot = pg.evaluate(FIND, [{"surf": 44, "wind": "cross"}, False])
    print("hot/cross:", hot)
    play_to(pg, hot)
    pg.screenshot(path=f"{OUT}/v20_setup_rival.png")
    print("  setup rival:", pg.inner_text(".gRival"))
    pg.click("[data-act='race-start']"); pg.wait_for_timeout(950)

    # ---------------- wind in the margin, portrait ----------------
    step(pg, 900)
    pg.screenshot(path=f"{OUT}/v20_wind_390.png")
    print("  390 vis:", pg.evaluate("JSON.stringify(APP.race._vis)"))

    # ---------------- the rival on the board, and in a battle ----------------
    pg.evaluate("""()=>{const R=APP.race;const o=R.cars.find(c=>c.name===R.rivalName);
      if(o){ R.battle={car:o,gapS:0.21,m:14,ahead:true}; }
      RACEUI.sync(R);}""")
    redraw(pg)
    pg.screenshot(path=f"{OUT}/v20_race_rival.png")
    print("  rival row:", pg.inner_text(".tower li.rv") if pg.query_selector(".tower li.rv") else "MISSING")
    print("  chip:", pg.inner_text("#battleChip"))
    # the pass itself: the game's own pop and radio, held for the frame
    pg.evaluate("""()=>{const R=APP.race;const o=R.cars.find(c=>c.name===R.rivalName);
      if(!o) return;
      /* run the game's own pass resolution: the pop, the radio and the flash
         are the ones the race really makes, not a mock-up */
      R.pops.length=0; R.combo=1; R.comboT=-99;
      R.player.s=o.s+40; R.player.lap=o.lap;
      R.player.passTarget=o.id; R.player.passT=0; R.player.press=0;
      resolvePass(R,R.player);
      RACEUI.sync(R);
      for(let k=0;k<8;k++) stepRace(R,0.05);
      RACEUI.sync(R);}""")
    redraw(pg)
    pg.screenshot(path=f"{OUT}/v20_rival_pass.png")
    b.close()

    # ---------------- desktop: the same wind on a big map ----------------
    b, pg = launch(p, 1280, 800, 1)
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    open_game(pg)
    start(pg, hot)
    step(pg, 900)
    pg.screenshot(path=f"{OUT}/v20_wind_desk.png")
    print("  desk vis:", pg.evaluate("JSON.stringify(APP.race._vis)"))
    b.close()

    # ---------------- the neutral and the cold tarmac ----------------
    for surf, name in [(29, "neutral"), (19, "cold")]:
        b, pg = launch(p, 390, 844, 2)
        pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
        open_game(pg)
        hit = pg.evaluate(FIND, [{"surf": surf}, False])
        if not hit:
            print("no", name, "day found")
            b.close()
            continue
        start(pg, hit)
        pg.evaluate("()=>{APP.race.weather.wet=0;}")
        step(pg, 800)
        pg.screenshot(path=f"{OUT}/v20_surface_{name}.png")
        print(" ", name, hit["cond"], pg.evaluate("JSON.stringify(APP.race._vis)"))
        b.close()

    # ---------------- the season result with the rival ----------------
    b, pg = launch(p, 390, 844, 2)
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    open_game(pg)
    start(pg, hot)
    pg.evaluate("()=>{const R=APP.race;APP.freeze=true;let n=0;while(R.phase!=='done'&&n<60000){stepRace(R,0.05);n++;}}")
    pg.wait_for_timeout(2400)
    pg.screenshot(path=f"{OUT}/v20_result_rival.png")
    print("  result rival:", pg.inner_text(".rmRival") if pg.query_selector(".rmRival") else "MISSING",
          "| rv rows:", len(pg.query_selector_all(".sRow2.rv")))
    b.close()

    # ---------------- a grand prix retirement ----------------
    b, pg = launch(p, 390, 844, 2)
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    open_game(pg)
    pg.click("[data-act='gp']"); pg.wait_for_timeout(400)
    pg.click("[data-act='gp-go']"); pg.wait_for_timeout(1000)
    dnf_player(pg)
    pg.screenshot(path=f"{OUT}/v20_gp_dnf.png")
    print("  gp dnf:", pg.inner_text(".gpBtl") if pg.query_selector(".gpBtl") else "MISSING")
    b.close()

print("errors:", errs[:5])
