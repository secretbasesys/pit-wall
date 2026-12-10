#!/usr/bin/env python3
"""v1.4 checks: the light-fuel trap is gone (warning, one-tap fix, auto-align at
the start, laps-read fuel gauge, lean-out as a last resort), and the season
summary / record room show the real ten-car table. Four resolutions."""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

RES = [(390, 844), (360, 640), (1280, 800), (844, 390)]
report = []


def chk(tag, name, cond, extra=""):
    report.append((tag, name, bool(cond)))
    if not cond:
        print("FAIL", tag, name, extra)


def run(p, W, H):
    tag = "%dx%d" % (W, H)
    b, pg = launch(p, W, H, 2)
    errs = []
    pg.on("pageerror", lambda e: errs.append("page:" + str(e)[:200]))
    pg.on("console", lambda m: errs.append("con:" + m.text[:160]) if m.type == "error" else None)
    open_game(pg)
    pg.wait_for_timeout(300)
    pg.click("[data-act='new']"); pg.wait_for_timeout(200)
    pg.click("[data-act='season-go']"); pg.wait_for_timeout(300)

    # ---- the light load: warn, explain, one-tap fix
    pg.evaluate("()=>UI.setOpt('pit','one')"); pg.wait_for_timeout(150)
    pg.evaluate("()=>UI.setOpt('fuel','light')"); pg.wait_for_timeout(150)
    chk(tag, "light on a one-stop warns", pg.evaluate("()=>!!document.querySelector('.fuelWarn')"))
    warn = pg.evaluate("()=>document.querySelector('.fuelWarn').innerText")
    chk(tag, "warning names the two-stop fix", "2정지" in warn, warn)
    chk(tag, "warning says it will be corrected", "출발" in warn, warn)
    fuelLine = pg.evaluate("()=>{const e=document.querySelector('.pFuel');return e?e.innerText:'';}")
    chk(tag, "pace box states the fuel range", "연료" in fuelLine and ("주행" in fuelLine or "부족" in fuelLine), fuelLine)
    chk(tag, "pace box marks an impossible tank", pg.evaluate("()=>document.querySelector('.pFuel').classList.contains('bad')"), fuelLine)
    pg.click("[data-act='fix-fuel']"); pg.wait_for_timeout(250)
    chk(tag, "fix button sets the two-stop package",
        pg.evaluate("()=>APP.setup.pit==='two'&&APP.setup.fuel==='light'&&APP.setup.tyre==='S'"), str(pg.evaluate("()=>[APP.setup.pit,APP.setup.fuel,APP.setup.tyre]")))
    chk(tag, "no warning after the fix", pg.evaluate("()=>!document.querySelector('.fuelWarn')"))
    chk(tag, "pace box says it finishes", "주행" in pg.evaluate("()=>document.querySelector('.pFuel').innerText"))

    # ---- starting an impossible tank corrects it instead of losing the race
    pg.evaluate("()=>{APP.setup.pit='one'; APP.setup.fuel='light'; APP.setup.tyre='M'; UI.screenSetup();}")
    pg.wait_for_timeout(200)
    pg.click("[data-act='race-start']"); pg.wait_for_timeout(900)
    fix = pg.evaluate("()=>APP.race.setupFix")
    plan = pg.evaluate("()=>[APP.race.setup.pit, APP.race.setup.fuel, APP.race.refuel]")
    chk(tag, "start corrects a light one-stop", plan == ["two", "light", True], str(plan))
    chk(tag, "radio explains the correction", pg.evaluate("()=>APP.race.radio.some(r=>r.text.indexOf('2정지')>=0)"), str(pg.evaluate("()=>APP.race.radio.slice(-3)")))
    chk(tag, "fuel gauge reads in laps", pg.evaluate("()=>{const e=document.getElementById('nFuel');return !!e && /랩분/.test(e.innerText);}"),
        pg.evaluate("()=>{const e=document.getElementById('nFuel');return e?e.innerText:'';}"))

    # ---- a full race never runs the tank dry
    run1 = pg.evaluate("""()=>{const R=APP.race;let n=0,minF=9,lean=0;
        APP.paused=true;
        while(R.phase!=='done'&&n<90000){stepRace(R,0.05);n++; minF=Math.min(minF,R.player.fuel); if(R.player.lean) lean++;}
        return {minF:+minF.toFixed(3), lean, dnf:!!R.player.dnf, fuel0:R.player.fuelMax, laps:R.laps, pits:R.player.pitCount, pos:R.result?R.result.pos:null};}""")
    chk(tag, "tank never empties", run1["minF"] > 0.02, str(run1))
    chk(tag, "two-stop refuels", run1["pits"] >= 1, str(run1))

    # ---- lean mode is the safety net: a tank that cannot reach the flag
    lean = pg.evaluate("""()=>{
        const keepR=APP.race, keepRun=APP.run;
        newSeason({seed: 9090, chassis:'coupe', driver:'han', season:1});
        const run=APP.run; run.tracks[0]='lake';
        const R=startRace({engine:'normal',tyre:'S',aero:'mid',fuel:'mid',pit:'one'},{track:trackById('lake'),seed:1000});
        R.cars=R.cars.filter(c=>c.isPlayer); R.order=[R.player];
        let n=0;
        while(R.phase!=='done'&&R.player.lap<2&&n<90000){stepRace(R,0.05);n++;}
        R.player.fuel=0.45;   // the tank is emptied into the last laps
        const before=R.player.lean;
        let minF=9, firstLean=null;
        while(R.phase!=='done'&&n<90000){stepRace(R,0.05);n++;
          minF=Math.min(minF,R.player.fuel);
          if(R.player.lean&&firstLean===null) firstLean=R.player.lap;}
        const out={before:!!before, minF:+minF.toFixed(3), firstLean, dnf:!!R.player.dnf,
                   finished:!!R.player.finished, radio:R.radio.some(x=>x.text.indexOf('연비')>=0),
                   lap:R.laps};
        APP.race=keepR; APP.run=keepRun;
        return out;}""")
    chk(tag, "lean-out kicks in before the tank is empty", lean["firstLean"] is not None, str(lean))
    chk(tag, "lean-out keeps fuel in the tank", lean["minF"] > 0.01, str(lean))
    chk(tag, "lean-out still finishes", lean["finished"] and not lean["dnf"], str(lean))
    chk(tag, "radio explains the lean", lean["radio"], str(lean))
    # a hopeless tank does not end the race either: the car limps home
    empty = pg.evaluate("""()=>{
        const keepR=APP.race, keepRun=APP.run;
        newSeason({seed: 9091, chassis:'coupe', driver:'han', season:1});
        APP.run.tracks[0]='lake';
        const R=startRace({engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit:'one'},{track:trackById('lake'),seed:1000});
        R.cars=R.cars.filter(c=>c.isPlayer); R.order=[R.player];
        let n=0; while(R.phase!=='done'&&R.player.lap<2&&n<90000){stepRace(R,0.05);n++;}
        R.player.fuel=0.03;
        while(R.phase!=='done'&&n<90000){stepRace(R,0.05);n++;}
        const out={dnf:!!R.player.dnf, finished:!!R.player.finished, fuel:+R.player.fuel.toFixed(3)};
        APP.race=keepR; APP.run=keepRun; return out;}""")
    chk(tag, "an empty tank limps home, never a fuel DNF", empty["finished"] and not empty["dnf"] and empty["fuel"] >= 0, str(empty))

    # ---- season summary: ten real rows, position consistent with the table
    end = pg.evaluate("""()=>{
        localStorage.removeItem('pitwall_meta_v1'); loadMeta();
        newSeason({seed: 777, chassis:'cigar', driver:'han', season:3});
        const run=APP.run;
        run.standings={'__player':88,'강태오':91,'리아 페레스':77,'박세운':66,'한도윤':0,'산드로':40};
        run.history=[{track:'bay',pos:1,pts:25,dnf:false,time:600,best:61.2},
                     {track:'snow',pos:3,pts:15,dnf:false,time:610,best:62.0},
                     {track:'mine',pos:2,pts:18,dnf:false,time:620,best:63.1},
                     {track:'lake',pos:5,pts:10,dnf:false,time:630,best:61.9},
                     {track:'city',pos:1,pts:25,dnf:false,time:640,best:64.0},
                     {track:'dunes',pos:4,pts:12,dnf:false,time:650,best:62.2},
                     {track:'harbor',pos:2,pts:18,dnf:false,time:660,best:61.5},
                     {track:'ridge',pos:3,pts:15,dnf:false,time:670,best:62.8}];
        run.points=138; run.bestLap=61.2;
        UI.screenEnd(true);
        const rows=[...document.querySelectorAll('.endStand .sRow2')].map(r=>r.innerText.replace(/\\n/g,' '));
        return {rows, pos:document.querySelector('.endPos').innerText.replace(/\\n/g,' '),
                n:Object.keys(run.standings).length, sum:seasonSummary().pos,
                rec:seasonRecord(run,true)};}""")
    chk(tag, "dirty table is rebuilt to ten", end["n"] == 10, str(end["n"]))
    chk(tag, "summary lists ten rows", len(end["rows"]) == 10, str(len(end["rows"])))
    chk(tag, "old duplicate name merged into the player", end["sum"] == 2, "pos=%s" % end["sum"])
    chk(tag, "end headline matches", ("%d위 / 10" % end["sum"]) in end["pos"], end["pos"])
    chk(tag, "wins counted from history", end["rec"]["wins"] == 2, str(end["rec"]["wins"]))
    chk(tag, "podiums counted from history", end["rec"]["pods"] == 6, str(end["rec"]["pods"]))
    pg.wait_for_timeout(200)
    hall = pg.evaluate("""()=>{UI.screenHall();
        const r=document.querySelector('.hRow');
        return {n:document.querySelectorAll('.hRow').length, txt:r?r.innerText.replace(/\\n/g,' '):''};}""")
    chk(tag, "record room records the season", hall["n"] >= 1 and "시즌 3" in hall["txt"], str(hall))
    chk(tag, "record room shows the season's rank", "2위" in hall["txt"], hall["txt"])

    ov = pg.evaluate("""()=>{const d=document.documentElement;return {sw:d.scrollWidth, iw:window.innerWidth};}""")
    chk(tag, "no horizontal overflow", ov["sw"] <= ov["iw"] + 1, str(ov))
    chk(tag, "console clean", len(errs) == 0, str(errs[:2]))
    b.close()


with sync_playwright() as p:
    for (W, H) in RES:
        run(p, W, H)

ok = sum(1 for r in report if r[2])
print("%d/%d passed" % (ok, len(report)))
by = {}
for tag, name, good in report:
    by.setdefault(tag, [0, 0])
    by[tag][1] += 1
    if good:
        by[tag][0] += 1
for k, v in by.items():
    print(k, "%d/%d" % (v[0], v[1]))
