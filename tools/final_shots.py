#!/usr/bin/env python3
"""Final v1.1.0 screenshot set for the report."""
import sys, os, json, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

OUT = ROOT + "/final"
os.makedirs(OUT, exist_ok=True)
errs = []

def shot(pg, name):
    p = f"{OUT}/{name}.png"
    pg.screenshot(path=p)
    print("shot", p)

with sync_playwright() as p:
    # ---------- portrait ----------
    b, pg = launch(p, 390, 844, 2)
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.on("console", lambda m: errs.append(m.text[:160]) if m.type == "error" else None)
    open_game(pg)
    pg.wait_for_timeout(700)
    shot(pg, "1_title")
    # a rainy race
    info = pg.evaluate("""()=>{
      for (let s=0;s<40;s++){
        newSeason({seed: 8123+s*41, chassis:'wedge', driver:'marco', season:1});
        const run=APP.run;
        for (let r=0;r<8;r++){
          const tr=trackById(run.tracks[r]);
          const wx=previewWeather(Object.assign({},run,{round:r}), tr, lapsFor(tr));
          if (wx.rainStart!=null && wx.rainStart>=1 && wx.rainStart<=3) return {s:s, round:r, track:tr.id};
        }
      }
      return null;
    }""")
    print("rain race:", info)
    pg.evaluate("""(info)=>{
      newSeason({seed: 8123+info.s*41, chassis:'wedge', driver:'marco', season:1});
      APP.run.round = info.round; APP.setup=null; UI.screenSetup();
    }""", info)
    pg.wait_for_timeout(400)
    shot(pg, "2_setup")
    pg.evaluate("()=>{document.querySelector('.scroller').scrollTop = 520;}")
    pg.wait_for_timeout(300)
    shot(pg, "3_garage")
    pg.evaluate("()=>{document.querySelector('.scroller').scrollTop = 0;}")
    pg.click("[data-act='race-start']"); pg.wait_for_timeout(900)
    pg.evaluate("""()=>{ const R=APP.race; let n=0;
      while(R.phase!=='done' && n<4000 && !(R.weather.raining && R.weather.wet>0.36)){ stepRace(R,0.05); n++; }
      APP.speedMul=0.0001; return n; }""")
    pg.wait_for_timeout(800)
    shot(pg, "4_race_wet")
    pg.evaluate("""()=>{ const R=APP.race; R.weather.rainEnd = R.player.lap-1; let n=0;
      while(R.phase!=='done' && n<4000 && R.weather.wet>0.18){ stepRace(R,0.05); n++; } return n; }""")
    pg.wait_for_timeout(700)
    shot(pg, "5_race_drying")
    pg.evaluate("""()=>{ const R=APP.race; R.player.dmg = 40; deploySC(R,'shot'); let n=0;
      while(R.phase!=='done' && n<400 && R.sc.timer>5){ stepRace(R,0.05); n++; } return n; }""")
    pg.wait_for_timeout(800)
    shot(pg, "6_race_safetycar")
    pg.evaluate("()=>{const R=APP.race;APP.speedMul=1;let n=0;while(R.phase!=='done'&&n<60000){stepRace(R,0.05);n++;}}")
    pg.wait_for_timeout(1400)
    shot(pg, "7_result")
    pg.evaluate("()=>{document.querySelector('.scroller').scrollTop = 1500;}")
    pg.wait_for_timeout(300)
    shot(pg, "8_result_choices")
    # a retirement: no time breakdown, the DNF panel instead
    pg.click("[data-act='next-race']"); pg.wait_for_timeout(450)
    pg.click("[data-act='race-start']"); pg.wait_for_timeout(700)
    pg.evaluate("""()=>{const R=APP.race;let n=0;while(n<900&&!R.player.dnf){stepRace(R,0.05);n++;}
      R.player.dnf={lap:R.player.lap||3,reason:'손상'};R.player.dmg=41;stepRace(R,0.05);}""")
    pg.wait_for_timeout(1400)
    shot(pg, "13_result_dnf")
    pg.evaluate("()=>{document.querySelector('.scroller').scrollTop = 260;}")
    pg.wait_for_timeout(300)
    shot(pg, "14_result_dnf_scroll")
    pg.evaluate("()=>{APP.run=null;UI.screenTitle();}"); pg.wait_for_timeout(500)
    pg.click("[data-act='gp']"); pg.wait_for_timeout(400)
    shot(pg, "9_daily_gp")
    errs1 = list(errs)
    b.close()

    # ---------- desktop ----------
    b, pg = launch(p, 1280, 800, 1)
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.on("console", lambda m: errs.append(m.text[:160]) if m.type == "error" else None)
    open_game(pg)
    pg.wait_for_timeout(600)
    pg.click("[data-act='new']"); pg.wait_for_timeout(300)
    pg.click("[data-act='season-go']"); pg.wait_for_timeout(400)
    pg.click("[data-act='race-start']"); pg.wait_for_timeout(3000)
    shot(pg, "10_desktop_race")
    pg.evaluate("()=>{const R=APP.race;let n=0;while(R.phase!=='done'&&n<60000){stepRace(R,0.05);n++;}}")
    pg.wait_for_timeout(1300)
    shot(pg, "11_desktop_result")
    b.close()

    # ---------- landscape ----------
    b, pg = launch(p, 844, 390, 2)
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    open_game(pg)
    pg.wait_for_timeout(500)
    pg.click("[data-act='new']"); pg.wait_for_timeout(300)
    pg.click("[data-act='season-go']"); pg.wait_for_timeout(350)
    pg.click("[data-act='race-start']"); pg.wait_for_timeout(2600)
    shot(pg, "12_landscape_race")
    b.close()

print("errors:", json.dumps(errs, ensure_ascii=False)[:500])
