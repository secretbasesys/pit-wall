#!/usr/bin/env python3
"""v2.0 live check: the deployed page carries the rival and the wind margin."""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 2)
    errs=[]
    pg.on("pageerror", lambda e: errs.append("page:"+str(e)[:200]))
    pg.on("console", lambda m: errs.append("con:"+m.text[:150]) if m.type=="error" else None)
    open_game(pg, "https://secretbasesys.github.io/pit-wall/")
    pg.wait_for_timeout(500)
    print("title:", pg.query_selector(".tTitle") is not None)
    pg.click("[data-act='new']"); pg.wait_for_timeout(300)
    pg.click("[data-act='season-go']"); pg.wait_for_timeout(400)
    print("rival:", pg.inner_text(".gRival"))
    pg.click("[data-act='race-start']"); pg.wait_for_timeout(1600)
    print("vis:", pg.evaluate("JSON.stringify(APP.race._vis)"))
    print("rvrow:", len(pg.query_selector_all(".tower li.rv")))
    fps = pg.evaluate("""async()=>{let n=0;const t0=performance.now();
      await new Promise(r=>{function f(){n++;if(performance.now()-t0<2000)requestAnimationFrame(f);else r();}requestAnimationFrame(f);});
      return n/((performance.now()-t0)/1000);}""")
    print("fps:", round(fps,1), "errors:", errs[:3])
    b.close()
