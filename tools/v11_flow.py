#!/usr/bin/env python3
"""Walk the v1.1 screens with real input, capture unique shots, report console errors."""
import sys, os, json, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

W = int(sys.argv[1]) if len(sys.argv) > 1 else 390
H = int(sys.argv[2]) if len(sys.argv) > 2 else 844
TAG = "%dx%d" % (W, H)
STAMP = time.strftime("%H%M%S")
SHOTS = ROOT + "/shots"
os.makedirs(SHOTS, exist_ok=True)
errs = []

def shot(pg, name):
    p = f"{SHOTS}/v11_{TAG}_{STAMP}_{name}.png"
    pg.screenshot(path=p)
    print("shot", p)

with sync_playwright() as p:
    b, pg = launch(p, W, H, 2 if W < 900 else 1)
    pg.on("pageerror", lambda e: errs.append("page:" + str(e)[:200]))
    pg.on("console", lambda m: errs.append("con:" + m.text[:180]) if m.type == "error" else None)
    open_game(pg)
    pg.wait_for_timeout(600)
    shot(pg, "1title")
    # --- daily grand prix ---
    pg.click("[data-act='gp']"); pg.wait_for_timeout(400)
    shot(pg, "2gp")
    print("gp mods:", pg.evaluate("APP.gp && APP.gp.mods.map(m=>m.id)"))
    pg.click("[data-act='gp-go']"); pg.wait_for_timeout(3500)
    shot(pg, "3gprace")
    pg.evaluate("()=>{const R=APP.race;APP.paused=true;let n=0;while(R.phase!=='done'&&n<60000){stepRace(R,0.05);n++;}}")
    pg.wait_for_timeout(1300)
    shot(pg, "4gpresult")
    print("gp result:", pg.evaluate("APP.gpResult && {pos:APP.gpResult.pos,time:APP.gpResult.time}"))
    pg.click("[data-act='title']"); pg.wait_for_timeout(400)
    # --- season ---
    pg.click("[data-act='new']"); pg.wait_for_timeout(350)
    pg.click("[data-act='season-go']"); pg.wait_for_timeout(450)
    shot(pg, "5setup")
    print("setup target:", pg.evaluate("(()=>{const t=targetFor(APP.run);return [t.need,t.minPos,APP.run.money];})()"))
    # garage swap attempt
    pg.click("[data-act='mount']") if pg.query_selector("[data-act='mount']") else None
    pg.wait_for_timeout(250)
    pg.click("[data-act='race-start']"); pg.wait_for_timeout(3000)
    shot(pg, "6race")
    # weather state + tower completeness
    st = pg.evaluate("""()=>{const R=APP.race;const tw=document.getElementById('tower');
      return {rows:tw.children.length, towerH:tw.getBoundingClientRect().height, scroll:tw.scrollHeight,
              wet:+R.weather.wet.toFixed(2), rainStart:R.weather.rainStart, rainEnd:R.weather.rainEnd,
              lap:R.player.lap, radius:document.getElementById('rbCells').children.length};}""")
    print("race state:", st)
    pg.evaluate("()=>{const R=APP.race;APP.paused=true;let n=0;while(R.phase!=='done'&&n<60000){stepRace(R,0.05);n++;}}")
    pg.wait_for_timeout(1400)
    shot(pg, "7result")
    print("result:", pg.evaluate("(()=>{const o=APP.pending;return o&&{pos:o.pos,pts:o.pts,dnf:o.dnf,rows:o.analysis?o.analysis.rows.length:0,cut:o.cutNote};})()"))
    ov = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    print("h-overflow:", ov, "| errors:", json.dumps(errs, ensure_ascii=False)[:600])
    b.close()
