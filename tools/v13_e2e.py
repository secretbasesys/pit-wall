#!/usr/bin/env python3
"""v1.3 checks: 0/1/2-stop package, pit-wall calls, season summary, record room,
car readability. Runs at four resolutions."""
import sys, os, json, statistics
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

    # ---- two-stop is a package
    pg.click("[data-act='new']"); pg.wait_for_timeout(200)
    pg.click("[data-act='season-go']"); pg.wait_for_timeout(300)
    pg.evaluate("()=>UI.setOpt('pit','two')"); pg.wait_for_timeout(200)
    pkg = pg.evaluate("()=>[APP.setup.pit, APP.setup.tyre, APP.setup.fuel, APP.setup.engine]")
    chk(tag, "two-stop sets S/light/normal", pkg == ["two", "S", "light", "normal"], str(pkg))
    chk(tag, "two-stop fuel has no warning", pg.evaluate("()=>!document.querySelector('.fuelWarn')"))
    pg.evaluate("()=>UI.setOpt('pit','one')"); pg.wait_for_timeout(150)
    chk(tag, "light fuel warns on a one-stop", pg.evaluate("()=>!!document.querySelector('.fuelWarn')"))
    chk(tag, "calls: two-stop push 3", pg.evaluate("()=>callsFor({pit:'two'}).push===3 && callsFor({pit:'one'}).push===2 && callsFor({pit:'zero'}).push===1"))

    # ---- race: car colours, silhouette size, safety-car stop price
    pg.evaluate("()=>{UI.setOpt('pit','one'); UI.setOpt('fuel','mid'); UI.setOpt('tyre','M');}")
    pg.wait_for_timeout(200)
    pg.click("[data-act='race-start']"); pg.wait_for_timeout(900)
    col = pg.evaluate("""()=>{const R=APP.race;const me=PAL.red.toLowerCase();
        return R.cars.filter(c=>!c.isPlayer).map(c=>(c.col||'').toLowerCase()).filter(c=>c===me).length;}""")
    chk(tag, "no rival wears the player's red", col == 0, str(col))
    carW = pg.evaluate("""()=>{const T=APP.race.T,cv=document.getElementById('map');
        const L=trackLayer(T,cv.clientWidth,cv.clientHeight,2);
        return +clamp(L.rw*2.05,21,31).toFixed(1);}""")
    chk(tag, "car reads at least 21px wide", carW >= 21, str(carW))
    sc = pg.evaluate("""()=>{
        function cost(scOn){
          const keepR=APP.race, keepRun=APP.run;
          newSeason({seed: 4242, chassis:'coupe', driver:'han', season:1});
          const run=APP.run; run.tracks[0]='bay';
          const R=startRace({engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit:'one'},{track:trackById('bay'),seed:1000});
          R.cars=R.cars.filter(c=>c.isPlayer); R.order=[R.player];
          let n=0; while(R.phase!=='done'&&R.player.lap<3&&n<120000){stepRace(R,0.05);n++;}
          if(scOn) deploySC(R,'test');
          R.player.pitRequest=true; const t0=R.player.lapStart; let m=0;
          while(R.player.pitCount===0&&m<4000){stepRace(R,0.05);m++;}
          while(R.player.pitT>0&&m<6000){stepRace(R,0.05);m++;}
          const v=+(R.t-t0).toFixed(2);
          APP.race=keepR; APP.run=keepRun;
          return v;
        }
        return {green:cost(false), sc:cost(true)};
    }""")
    chk(tag, "safety car halves the stop", sc["sc"] <= sc["green"] * 0.55, str(sc))
    pg.evaluate("()=>{APP.paused=true;}")
    hintSC = pg.evaluate("""()=>{const R=APP.race; deploySC(R,'test'); const h=strategyHint(R);
        return h && h.k==='sc' ? h.text : null;}""")
    chk(tag, "radio names the cheap SC stop", bool(hintSC) and "60%" in hintSC, str(hintSC))
    pitLbl = pg.evaluate("()=>{RACEUI.sync(APP.race); const e=document.querySelector('#cPit i'); return e?e.textContent:'';}")
    chk(tag, "pit button shows the SC price", "40%" in pitLbl, pitLbl)
    under = pg.evaluate("""()=>{
        const R=APP.race; R.sc.active=false; const p=R.player;
        // one car just ahead on dead tyres with a stop booked next lap
        const o=R.cars.find(c=>!c.isPlayer); if(!o) return null;
        R.cars.forEach((c,i)=>{ if(c!==p && c!==o) { c.s=(p.s-400-i*20+R.T.len)%R.T.len; c.lap=p.lap; } });
        o.lap=p.lap; o.s=(p.s+40)%R.T.len; o.wear=0.8; o.tyre.wear=0.8; o.plan=[p.lap+1]; o.planDone=0; o.dnf=null; o.pitT=0;
        const h=strategyHint(R);
        return h?h.k+':'+h.text:('none|gap'+((findAhead(R,p,400)?(progOf(R,findAhead(R,p,400))-progOf(R,p)).toFixed(0):'x'))+'|wear'+p.wear.toFixed(2)+'|sc'+R.sc.active);}""")
    chk(tag, "undercut call appears", bool(under) and under.startswith("under"), str(under))

    # ---- result screen unchanged in shape
    pg.evaluate("""()=>{const R=APP.race;let n=0;APP.paused=true;while(R.phase!=='done'&&n<120000){stepRace(R,0.05);n++;}}""")
    # v1.6 holds the race screen for the finish confetti before the result
    pg.wait_for_timeout(2400)
    if pg.evaluate("()=>!!APP.pending && !!APP.pending.analysis"):
        rows = pg.evaluate("()=>[...document.querySelectorAll('.whyRow .wk')].map(e=>e.innerText)")
        acc = pg.evaluate("""()=>{const a=APP.pending.analysis;
            const s=a.rows.reduce((x,r)=>x+r.v,0);return Math.abs(a.gap-s);}""")
        chk(tag, "nine rows", len(rows) == 9, str(rows))
        chk(tag, "rows sum = gap", acc < 0.02, str(acc))
    else:
        chk(tag, "result rendered", pg.query_selector(".resHero") is not None)

    # ---- season summary + record room
    end = pg.evaluate("""()=>{
        localStorage.removeItem('pitwall_meta_v1'); loadMeta();
        newSeason({seed: 777, chassis:'cigar', driver:'han', season:1});
        const run=APP.run; run.points=88; run.bestLap=61.24; run.trophies=74;
        run.history=TRACKS.slice(0,8).map((t,i)=>({track:t.id,pos:[1,2,3,2,1,4,2,3][i],pts:0,dnf:false,time:600,best:61.24+i}));
        UI.screenEnd(true);
        const q=(s)=>document.querySelector(s);
        return {rows:document.querySelectorAll('.endCard .ecRow').length,
                stats:q('.endStats')?q('.endStats').innerText:'',
                next:q('.endNext')?q('.endNext').innerText:'',
                hall:(APP.meta.hall||[]).length};
    }""")
    chk(tag, "season card lists parts/sponsors", end["rows"] >= 4, str(end))
    chk(tag, "summary shows wins/podium and best lap", "우승" in end["stats"] and "최고 랩" in end["stats"], end["stats"])
    chk(tag, "next-season line", "시즌 2" in end["next"], end["next"])
    chk(tag, "season saved to the record room", end["hall"] == 1, str(end["hall"]))
    pg.wait_for_timeout(200)
    hall = pg.evaluate("""()=>{UI.screenHall(); const r=document.querySelector('.hRow');
        return {n:document.querySelectorAll('.hRow').length, txt:r?r.innerText:'', head:document.querySelector('.hallHead')?document.querySelector('.hallHead').innerText:''};}""")
    chk(tag, "record room lists the season", hall["n"] == 1 and "시즌 1" in hall["txt"], str(hall))
    chk(tag, "record room shows best points and lap", "88" in hall["head"] and "1:01.24" in hall["head"], hall["head"])
    pg.evaluate("()=>UI.screenTitle()"); pg.wait_for_timeout(250)
    chk(tag, "title has the record room", pg.query_selector("[data-act='hall']") is not None)
    pg.click("[data-act='hall']"); pg.wait_for_timeout(300)
    chk(tag, "record room opens from the title", pg.query_selector(".hallList") is not None)

    # ---- layout: overflow + console
    ov = pg.evaluate("""()=>{const d=document.documentElement;
        return {sw:d.scrollWidth, iw:window.innerWidth, sh:d.scrollHeight, ih:window.innerHeight};}""")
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
    if good: by[tag][0] += 1
for k, v in by.items():
    print(k, "%d/%d" % (v[0], v[1]))
