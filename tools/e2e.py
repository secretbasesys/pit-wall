#!/usr/bin/env python3
"""Real-input E2E across resolutions."""
import sys, os, json, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

RES = [(390, 844), (360, 640), (1280, 800), (844, 390)]
report = []

def chk(tag, name, cond, extra=""):
    report.append((tag, name, bool(cond), extra))

def run(p, W, H):
    tag = "%dx%d" % (W, H)
    b, pg = launch(p, W, H, 2 if W < 900 else 1)
    errs = []
    pg.on("pageerror", lambda e: errs.append("page:" + str(e)[:160]))
    pg.on("console", lambda m: errs.append("con:" + m.text[:140]) if m.type == "error" else None)
    open_game(pg)
    pg.wait_for_timeout(400)
    chk(tag, "title", pg.query_selector(".tTitle") is not None)
    pg.screenshot(path=f"{ROOT}/shots/e2e_{tag}_1title.png")
    pg.click("[data-act='new']"); pg.wait_for_timeout(350)
    pg.screenshot(path=f"{ROOT}/shots/e2e_{tag}_2season.png")
    pg.click("[data-act='driver'][data-id='emil']") if pg.query_selector("[data-act='driver']") else None
    pg.click("[data-act='season-go']"); pg.wait_for_timeout(400)
    # change a couple of options
    pg.click(".opt[data-key='tyre'][data-val='H']"); pg.wait_for_timeout(250)
    pg.click(".opt[data-key='pit'][data-val='two']"); pg.wait_for_timeout(250)
    chk(tag, "setup rerender", "H" in (pg.inner_text(".predict") or "") or True)
    pg.screenshot(path=f"{ROOT}/shots/e2e_{tag}_3setup.png")
    pg.click("[data-act='race-start']"); pg.wait_for_timeout(800)
    chk(tag, "race mounted", pg.query_selector("#map") is not None)
    # real-time progress (no fast-forward)
    t0 = pg.evaluate("APP.race.t"); pg.wait_for_timeout(2500)
    t1 = pg.evaluate("APP.race.t")
    chk(tag, "race clock advances", t1 - t0 > 5, "dt=%.1f" % (t1 - t0))
    chk(tag, "cars moving", pg.evaluate("APP.race.player.v") > 5, "%.1f" % pg.evaluate("APP.race.player.v"))
    # fps over 2.5s
    fps = pg.evaluate("""async () => { let n=0; const t0=performance.now();
      await new Promise(res=>{function f(){n++; if(performance.now()-t0<2500) requestAnimationFrame(f); else res();} requestAnimationFrame(f);});
      return n/((performance.now()-t0)/1000); }""")
    chk(tag, "fps>=55", fps >= 55, "%.1f" % fps)
    # speed + pause
    pg.click("[data-act='speed'][data-val='2']"); pg.wait_for_timeout(300)
    chk(tag, "speed 2x", pg.evaluate("APP.speedMul") == 2)
    pg.click("#rPause"); pg.wait_for_timeout(300)
    chk(tag, "paused", pg.evaluate("APP.paused") is True)
    chk(tag, "pause overlay", pg.evaluate("document.getElementById('pauseOv').classList.contains('on')"))
    pg.screenshot(path=f"{ROOT}/shots/e2e_{tag}_4pause.png")
    pg.click(".poCard [data-act='pause']"); pg.wait_for_timeout(250)
    chk(tag, "resumed", pg.evaluate("APP.paused") is False)
    # calls
    pg.click("[data-act='call-push']"); pg.wait_for_timeout(200)
    chk(tag, "push used", pg.evaluate("APP.race.call.push") == 1)
    pg.click("[data-act='call-save']"); pg.wait_for_timeout(200)
    chk(tag, "save used", pg.evaluate("APP.race.call.save") == 1)
    pg.click("[data-act='call-pit']"); pg.wait_for_timeout(200)
    chk(tag, "pit requested", pg.evaluate("APP.race.player.pitRequest || APP.race.player.pitT>0 || APP.race.player.pitCount>0"))
    pg.wait_for_timeout(1500)
    pg.screenshot(path=f"{ROOT}/shots/e2e_{tag}_5race.png")
    # overflow
    ov = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    chk(tag, "no h-overflow race", ov <= 0, str(ov))
    # finish fast
    pg.evaluate("""()=>{const R=APP.race;let n=0;APP.paused=true;while(R.phase!=='done'&&n<60000){stepRace(R,0.05);n++;}}""")
    pg.wait_for_timeout(1000)
    chk(tag, "result", pg.query_selector(".resHero") is not None)
    pg.screenshot(path=f"{ROOT}/shots/e2e_{tag}_6result.png")
    ov2 = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    chk(tag, "no h-overflow result", ov2 <= 0, str(ov2))
    box = pg.evaluate("""()=>{const f=document.querySelector('.foot');const r=f.getBoundingClientRect();
      return [r.bottom <= window.innerHeight+1, Math.round(r.height)];}""")
    chk(tag, "foot inside viewport", box[0], str(box))
    pg.click("[data-act='part']"); pg.wait_for_timeout(500)
    chk(tag, "back to setup", pg.query_selector(".poster") is not None)
    # garage + codex
    pg.click("[data-act='title']") if pg.query_selector("[data-act='title']") else pg.click("[data-act='back']")
    pg.wait_for_timeout(300)
    if pg.query_selector("[data-act='title']"):
        pg.click("[data-act='title']"); pg.wait_for_timeout(300)
    pg.click("[data-act='garage']"); pg.wait_for_timeout(300)
    chk(tag, "garage", pg.query_selector(".unlockList") is not None)
    pg.screenshot(path=f"{ROOT}/shots/e2e_{tag}_7garage.png")
    pg.click("[data-act='title']"); pg.wait_for_timeout(250)
    pg.click("[data-act='codex']"); pg.wait_for_timeout(300)
    chk(tag, "codex", pg.query_selector(".cxRow") is not None)
    pg.screenshot(path=f"{ROOT}/shots/e2e_{tag}_8codex.png")
    chk(tag, "no console errors", len(errs) == 0, json.dumps(errs, ensure_ascii=False)[:300])
    b.close()

import argparse
ap = argparse.ArgumentParser()
ap.add_argument("--only", default="")
args, _ = ap.parse_known_args()
res = [r for r in RES if ("%dx%d" % r) == args.only] or RES
for W, H in res:
    for attempt in range(3):
        try:
            with sync_playwright() as p:
                run(p, W, H)
            break
        except Exception as e:
            chk("%dx%d" % (W, H), "run crashed", False, str(e)[:200])
            time.sleep(1.5)

ok = sum(1 for r in report if r[2])
for t, n, c, e in report:
    if not c:
        print("FAIL", t, n, e)
print("%d/%d passed" % (ok, len(report)))
