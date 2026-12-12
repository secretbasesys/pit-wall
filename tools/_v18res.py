import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 2)
    errs=[]
    pg.on("pageerror", lambda e: errs.append("page:"+str(e)[:400]))
    pg.on("console", lambda m: errs.append("con:"+m.text[:300]) if m.type=="error" else None)
    open_game(pg)
    pg.click("[data-act='new']"); pg.wait_for_timeout(300)
    pg.click("[data-act='season-go']"); pg.wait_for_timeout(400)
    pg.click("[data-act='race-start']"); pg.wait_for_timeout(800)
    pg.evaluate("""()=>{const R=APP.race;let n=0;APP.paused=true;while(R.phase!=='done'&&n<60000){stepRace(R,0.05);n++;}}""")
    pg.wait_for_timeout(1200)
    print("errs:", json.dumps(errs, ensure_ascii=False)[:1200])
    print("resHero:", pg.query_selector(".resHero") is not None)
    print("screen:", pg.evaluate("APP.screen"), "pending:", pg.evaluate("APP.pending && {pos:APP.pending.pos, b:APP.pending.battles, k:APP.pending.overtakeKing}"))
    print("hero html:", (pg.inner_html(".resHero")[:600] if pg.query_selector(".resHero") else None))
    b.close()
