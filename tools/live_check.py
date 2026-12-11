#!/usr/bin/env python3
"""Verify the deployed page end-to-end over HTTP."""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

URL = "https://secretbasesys.github.io/pit-wall/"
rep = []
def chk(n, c, e=""):
    rep.append((n, bool(c), e))

with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 2)
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.on("console", lambda m: errs.append("con:" + m.text[:140]) if m.type == "error" else None)
    pg.goto(URL, wait_until="commit", timeout=60000)
    pg.wait_for_function("typeof APP !== 'undefined'", timeout=30000)
    pg.wait_for_timeout(900)
    chk("title", pg.query_selector(".tTitle") is not None)
    chk("assets inlined", pg.evaluate("Object.keys(window.PW_ASSETS||{}).length") >= 40,
        str(pg.evaluate("Object.keys(window.PW_ASSETS||{}).length")))
    pg.click("[data-act='new']"); pg.wait_for_timeout(400)
    pg.click("[data-act='season-go']"); pg.wait_for_timeout(500)
    chk("setup", pg.query_selector(".poster") is not None)
    pg.click("[data-act='race-start']"); pg.wait_for_timeout(4000)
    chk("race running", pg.evaluate("APP.race.t") > 8, "t=%.1f" % pg.evaluate("APP.race.t"))
    chk("cars moving", pg.evaluate("APP.race.player.v") > 10)
    # ---- v1.6: the casual layer is really in the deployed build
    chk("nitro tank live", pg.evaluate("typeof APP.race.nitro === 'number'") is True)
    chk("boost button in the call row", pg.query_selector("#cBoost") is not None)
    chk("start lamps ran", pg.evaluate("typeof APP.race.lightsOutT === 'number'" ) is True)
    chk("boost zones on the straights",
        pg.evaluate("(APP.race.T.zones||[]).length") >= 1,
        str(pg.evaluate("(APP.race.T.zones||[]).length")))
    sc = pg.evaluate("""() => { const R = APP.race, cv = document.getElementById('map');
        const L = trackLayer(R.T, cv.clientWidth, cv.clientHeight, APP.dpr || 1);
        return {rw: L.rw, carW: clamp(L.rw * 0.88, 10, 16)}; }""")
    chk("car fits the road", sc["carW"] <= sc["rw"], str(sc))
    pg.screenshot(path=ROOT + "/shots/live_race.png")
    pg.evaluate("()=>{const R=APP.race;let n=0;APP.paused=true;while(R.phase!=='done'&&n<60000){stepRace(R,0.05);n++;}}")
    pg.wait_for_timeout(2800)
    chk("result", pg.query_selector(".resHero") is not None)
    pg.screenshot(path=ROOT + "/shots/live_result.png")
    chk("no console errors", len(errs) == 0, json.dumps(errs, ensure_ascii=False)[:300])
    b.close()

ok = sum(1 for r in rep if r[1])
for n, c, e in rep:
    print(("PASS " if c else "FAIL ") + n + ("" if c else "  " + e))
print("%d/%d live" % (ok, len(rep)))
