import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 3)
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    open_game(pg); pg.wait_for_timeout(300)
    pg.click("[data-act='new']"); pg.wait_for_timeout(200)
    pg.click("[data-act='season-go']"); pg.wait_for_timeout(250)
    pg.click("[data-act='race-start']"); pg.wait_for_timeout(1200)
    pg.click("[data-act='speed'][data-val='4']"); pg.wait_for_timeout(9000)
    pg.screenshot(path=ROOT + "/shots/v12_cars_map.png")
    pg.screenshot(path=ROOT + "/shots/v12_cars_map_zoom.png", clip={"x":0,"y":40,"width":390,"height":210})
    pg.screenshot(path=ROOT + "/shots/v12_cars_focus.png", clip={"x":0,"y":300,"width":390,"height":120})
    print("errs", errs[:2])
    b.close()
