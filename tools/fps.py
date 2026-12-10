import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *
for (W,H,dsf) in [(390,844,2),(360,640,2),(1280,800,1),(844,390,2)]:
    with sync_playwright() as p:
        b, pg = launch(p, W, H, dsf)
        open_game(pg); pg.wait_for_timeout(400)
        pg.click("[data-act='new']"); pg.wait_for_timeout(250)
        pg.click("[data-act='season-go']"); pg.wait_for_timeout(300)
        pg.click("[data-act='race-start']"); pg.wait_for_timeout(2500)
        fps = pg.evaluate("""async () => { let n=0; const t0=performance.now();
          await new Promise(res=>{function f(){n++; if(performance.now()-t0<3000) requestAnimationFrame(f); else res();} requestAnimationFrame(f);});
          return n/((performance.now()-t0)/1000); }""")
        print("%dx%d fps %.1f" % (W,H,fps))
        b.close()
