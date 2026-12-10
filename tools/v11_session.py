import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 2)
    errs = []
    pg.on("pageerror", lambda e: errs.append("page:" + str(e)[:200]))
    pg.on("console", lambda m: errs.append("con:" + m.text[:160]) if m.type == "error" else None)
    open_game(pg)
    pg.wait_for_timeout(300)
    # --- 1) v1.0 save compatibility ---
    old = {
        "v": 1, "seed": 991, "season": 1, "round": 3, "points": 19, "money": 12000,
        "chassis": "coupe", "driver": "lia", "parts": ["e1", "t2", "a1", "c1"],
        "rivals": [{"teamId": "rosso", "team": "로쏘 코르사", "carId": "시가", "driver": "han",
                    "bonus": 2.5, "startTyre": "S"}],
        "standings": {"han": 12, "lia": 19, "__player": 19},
        "history": [{"track": "bay", "pos": 4, "pts": 12, "dnf": False, "time": 400}],
        "tracks": ["bay", "city", "snow", "lake", "mine", "dunes", "canyon", "harbor"],
        "trophies": 40, "setupMem": None, "done": False
    }
    pg.evaluate("(o)=>localStorage.setItem('pitwall_run_v1', JSON.stringify(o))", old)
    pg.evaluate("()=>{ localStorage.setItem('pitwall_meta_v1', JSON.stringify({v:1,trophies:100,chassis:{coupe:true},drivers:{lia:true,han:true},tracks:{bay:true,city:true,snow:true,lake:true,mine:true,dunes:true,canyon:true,harbor:true},achs:{},seasons:0,wins:0,races:0,pods:0,bestTrack:{},partSeen:{}})); }")
    pg.reload()
    pg.wait_for_function("typeof APP!=='undefined'", timeout=15000)
    pg.wait_for_timeout(600)
    has_cont = pg.query_selector("[data-act='cont']") is not None
    print("old save: continue button", has_cont)
    pg.click("[data-act='cont']"); pg.wait_for_timeout(500)
    print("old save setup ok:", pg.query_selector(".poster") is not None,
          "| money:", pg.evaluate("APP.run.money"), "| target:", pg.evaluate("JSON.stringify(targetFor(APP.run))"))
    pg.click("[data-act='race-start']"); pg.wait_for_timeout(700)
    print("old save race ok:", pg.evaluate("APP.race.phase"))
    # --- 2) play the season out by clicking ---
    pg.evaluate("()=>{APP.run.round=0;APP.run.points=0;APP.run.strikes=0;}")
    pg.evaluate("()=>{const R=APP.race;let n=0;while(R.phase!=='done'&&n<60000){stepRace(R,0.05);n++;}}")
    pg.wait_for_timeout(1200)
    for i in range(9):
        if pg.query_selector(".resHero"):
            if pg.query_selector("[data-act='part']"):
                pg.click("[data-act='part']"); pg.wait_for_timeout(250)
            if pg.query_selector("[data-act='sign-sponsor']"):
                pg.click("[data-act='sign-sponsor']"); pg.wait_for_timeout(250)
            if pg.query_selector("[data-act='next-race']"):
                pg.click("[data-act='next-race']"); pg.wait_for_timeout(350)
        if pg.query_selector(".endTitle"):
            break
        if pg.query_selector(".poster"):
            pg.click("[data-act='race-start']"); pg.wait_for_timeout(600)
            pg.evaluate("()=>{const R=APP.race;let n=0;while(R.phase!=='done'&&n<60000){stepRace(R,0.05);n++;}}")
            pg.wait_for_timeout(1100)
    print("end screen:", pg.query_selector(".endTitle").text_content() if pg.query_selector(".endTitle") else None)
    print("end stats:", pg.inner_text(".endStats").replace("\n", " ") if pg.query_selector(".endStats") else None)
    pg.screenshot(path=ROOT + "/shots/v11_session_end.png")
    print("errors:", json.dumps(errs, ensure_ascii=False)[:400])
    b.close()
