#!/usr/bin/env python3
"""Verify the deployed v1.7 page over HTTP: the battle board, the garage
synergies and the five codex tabs are really in the shipped build."""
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
    chk("six synergies in the build", pg.evaluate("()=>allSynergies().length") == 6,
        str(pg.evaluate("()=>allSynergies().length")))
    chk("battle finder in the build", pg.evaluate("()=>typeof battleOf === 'function'") is True)
    pg.click("[data-act='new']"); pg.wait_for_timeout(400)
    pg.click("[data-act='season-go']"); pg.wait_for_timeout(500)
    chk("setup", pg.query_selector(".poster") is not None)
    chk("garage synergy panel", pg.evaluate("()=>document.querySelectorAll('.synRow').length") == 6)
    pg.evaluate("""()=>{ APP.run.own = APP.run.own.concat(['t2','a6']);
        swapPart('tyre','t2'); swapPart('aero','a6'); UI.screenSetup(); }""")
    pg.wait_for_timeout(250)
    chk("a synergy really switches on", pg.evaluate("()=>document.querySelectorAll('.synRow.on').length") == 1,
        str(pg.evaluate("()=>document.querySelectorAll('.synRow.on').length"))) 
    chk("soft synergy reaches the car",
        pg.evaluate("()=>playerSpecOf(APP.run).softGrip > 0.03") is True,
        str(pg.evaluate("()=>playerSpecOf(APP.run).softGrip")))
    pg.click("[data-act='race-start']"); pg.wait_for_timeout(6000)
    chk("race running", pg.evaluate("APP.race.t") > 8, "t=%.1f" % pg.evaluate("APP.race.t"))
    chk("battle chip in the row", pg.query_selector("#battleChip") is not None)
    bt = pg.evaluate("""()=>{ const R=APP.race, p=R.player;
        const o=R.cars.find(c=>c!==p && !c.dnf);
        p.lap=o.lap=3; o.s=p.s+7; o.v=p.v=45;
        R.battle=battleOf(R); RACEUI.sync(R);
        const chip=document.getElementById('battleChip');
        return {on:chip.classList.contains('on'), text:chip.textContent,
                btl:document.querySelectorAll('#tower li.btl').length}; }""")
    chk("battle chip names the rival", bt["on"] and "초" in bt["text"], str(bt))
    chk("the board highlights two cars", bt["btl"] == 2, str(bt))
    chk("synergy announced at the start",
        pg.evaluate("()=>APP.race.radio.some(r=>r.text.indexOf('시너지')>=0)") is True)
    pg.screenshot(path=ROOT + "/shots/live_v17_race.png")
    an = pg.evaluate("""()=>{ const R=APP.race; APP.paused=true; let n=0;
        while(R.phase!=='done'&&n<300000){stepRace(R,0.05);n++;}
        const a=analyzeRace(R); if(!a) return {ok:false};
        const sum=a.rows.reduce((s,r)=>s+r.v,0);
        return {ok:true, rows:a.rows.length, diff:+Math.abs(sum-a.gap).toFixed(6)}; }""")
    chk("nine rows sum to the gap", an["ok"] and an["rows"] == 9 and an["diff"] < 0.001, str(an))
    pg.wait_for_timeout(2500)
    chk("result", pg.query_selector(".resHero") is not None)
    chk("result shows the overtake line",
        pg.evaluate("()=>document.querySelector('#stage').innerText.indexOf('추월')>=0") is True)
    pg.evaluate("()=>{APP.screen='title'; UI.screenCodex(); UI.codexTab='synergy'; UI.screenCodex();}")
    pg.wait_for_timeout(300)
    chk("codex has five tabs", pg.evaluate("()=>document.querySelectorAll('.tab').length") == 5,
        str(pg.evaluate("()=>document.querySelectorAll('.tab').length")))
    chk("codex lists six synergies", pg.evaluate("()=>document.querySelectorAll('.cxRow').length") == 6,
        str(pg.evaluate("()=>document.querySelectorAll('.cxRow').length")))
    pg.screenshot(path=ROOT + "/shots/live_v17_codex.png")
    chk("no console errors", len(errs) == 0, json.dumps(errs, ensure_ascii=False)[:300])
    b.close()

ok = sum(1 for r in rep if r[1])
for n, c, e in rep:
    print(("PASS " if c else "FAIL ") + n + ("" if c else "  " + e))
print("%d/%d live" % (ok, len(rep)))
