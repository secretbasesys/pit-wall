#!/usr/bin/env python3
"""v1.8 representative screenshots: conditions, the board type, fight record."""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

OUT = ROOT + "/final"
os.makedirs(OUT, exist_ok=True)
errs = []


def shot(pg, name):
    p = f"{OUT}/{name}.png"
    pg.screenshot(path=p)
    print("shot", p)


def setup_to_race(pg, W, H, seed=2024, setup=None, step_to_battle=False):
    pg.evaluate("(s)=>newSeason({seed:s, chassis:'coupe', driver:'han', season:1})", seed)
    pg.evaluate("()=>UI.screenSetup()")
    pg.wait_for_timeout(350)
    if setup:
        pg.evaluate("(st)=>{APP.setup=Object.assign(APP.setup,st);UI.screenSetup();}", setup)
        pg.wait_for_timeout(300)
    pg.click("[data-act='race-start']")
    pg.wait_for_timeout(900)
    if step_to_battle:
        return pg.evaluate("""()=>{
          const R=APP.race; APP.paused=false; APP.freeze=true; let n=0;
          while(R.phase!=='done' && n<60000){ stepRace(R,0.05); n++;
            if(R.battle && R.battle.gapS<0.45 && R.player.lap>=1 && R.player.pos>1 && R.duel && R.duel.dur>4) break; }
          return {lap:R.player.lap, pos:R.player.pos, battle:R.battle?R.battle.car.name:null,
                  gap:R.battle?+R.battle.gapS.toFixed(2):null, n};
        }""")


with sync_playwright() as p:
    # ---------------- portrait 390 ----------------
    b, pg = launch(p, 390, 844, 2)
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.on("console", lambda m: errs.append(m.text[:160]) if m.type == "error" else None)
    open_game(pg)

    # a hot, headwind dry race: the condition strip is the point of the shot
    hot = None
    for seed in range(3000, 3400):
        c = pg.evaluate("(s)=>condFor(s, TRACKS[0])", seed)
        if c["surf"] >= 38 and c["wind"] in ("head", "tail"):
            hot = (seed, c)
            break
    seed, cond = hot
    pg.evaluate("(s)=>newSeason({seed:s, chassis:'wedge', driver:'lia', season:1})", seed)
    pg.evaluate("()=>UI.screenSetup()")
    pg.wait_for_timeout(400)
    pg.evaluate("()=>{const s=document.querySelector('.condStrip'); if(s) s.scrollIntoView({block:'center'});}")
    pg.wait_for_timeout(300)
    shot(pg, "v18_setup_cond")
    # the nine packages
    pg.evaluate("()=>{const s=document.querySelector('.synList'); if(s) s.scrollIntoView({block:'center'});}")
    pg.wait_for_timeout(250)
    shot(pg, "v18_setup_syn9")

    # a race held in a real fight
    info = setup_to_race(pg, 390, 844, seed=seed, step_to_battle=True)
    print("battle moment", info)
    pg.wait_for_timeout(500)
    shot(pg, "v18_race_board")
    pg.evaluate("()=>{const t=document.querySelector('#tower'); if(t) t.scrollIntoView({block:'center'});}")
    pg.wait_for_timeout(200)
    shot(pg, "v18_race_tower")
    # the battle chip + condition chips up top
    chi = pg.inner_text("#battleChip")
    wxT = pg.inner_text("#rWx") + " / " + pg.inner_text("#rWx2")
    print("battleChip:", chi, "| weather:", wxT)

    # finish it and read the result
    pg.evaluate("""()=>{const R=APP.race;let n=0;while(R.phase!=='done'&&n<60000){stepRace(R,0.05);n++;}}""")
    pg.wait_for_timeout(2300)
    pg.evaluate("()=>{const h=document.querySelector('.resHero'); if(h) h.scrollIntoView({block:'start'});}")
    pg.wait_for_timeout(250)
    shot(pg, "v18_result")
    print("result line:", pg.inner_text(".resHero"))
    b.close()

    # ---------------- 360 narrow ----------------
    b, pg = launch(p, 360, 640, 2)
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    open_game(pg)
    pg.evaluate("(s)=>newSeason({seed:s, chassis:'coupe', driver:'han', season:1})", seed)
    pg.evaluate("()=>UI.screenSetup()")
    pg.wait_for_timeout(400)
    pg.evaluate("()=>{const s=document.querySelector('.condStrip'); if(s) s.scrollIntoView({block:'center'});}")
    pg.wait_for_timeout(300)
    shot(pg, "v18_setup_cond_360")
    ov = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    print("360 h-overflow setup:", ov)
    pg.evaluate("""()=>{const R=startRace(APP.setup);APP.screen='race';UI.mountRace(R,{gp:false});}""")
    pg.wait_for_timeout(600)
    info = pg.evaluate("""()=>{const R=APP.race; APP.paused=false; APP.freeze=true; let n=0;
      while(R.phase!=='done' && n<60000){ stepRace(R,0.05); n++;
        if(R.battle && R.player.lap>=2 && R.duel && R.duel.dur>4) break; }
      return {battle:R.battle?R.battle.car.name:null};}""")
    pg.wait_for_timeout(400)
    shot(pg, "v18_race_board_360")
    print("360 battle:", info, "| overflow:", pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth"))
    b.close()

print("errors:", errs[:5])
