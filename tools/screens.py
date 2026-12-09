#!/usr/bin/env python3
"""Walk the screens and capture shots."""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

SHOTS = ROOT + "/shots"
os.makedirs(SHOTS, exist_ok=True)
W = int(sys.argv[1]) if len(sys.argv) > 1 else 390
H = int(sys.argv[2]) if len(sys.argv) > 2 else 844
TAG = "%dx%d" % (W, H)

with sync_playwright() as p:
    b, pg = launch(p, W, H, 2)
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.on("console", lambda m: errs.append("console:" + m.text[:160]) if m.type == "error" else None)
    open_game(pg)
    pg.wait_for_timeout(700)
    pg.screenshot(path=f"{SHOTS}/{TAG}_1title.png")
    pg.click("[data-act='new']"); pg.wait_for_timeout(500)
    pg.screenshot(path=f"{SHOTS}/{TAG}_2season.png")
    pg.click("[data-act='season-go']"); pg.wait_for_timeout(600)
    pg.screenshot(path=f"{SHOTS}/{TAG}_3setup.png")
    pg.click("[data-act='race-start']"); pg.wait_for_timeout(1500)
    pg.screenshot(path=f"{SHOTS}/{TAG}_4race.png")
    print("race phase:", pg.evaluate("APP.race.phase"), "t:", round(pg.evaluate("APP.race.t"), 1))
    print("errors:", json.dumps(errs, ensure_ascii=False))
    b.close()
