#!/usr/bin/env python3
"""Fast E2E: full season loop by stepping the sim headlessly via JS."""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

W = int(os.environ.get("W", 390)); H = int(os.environ.get("H", 844))
report = []
def chk(name, cond, extra=""):
    report.append((name, bool(cond), extra))

with sync_playwright() as p:
    b, pg = launch(p, W, H, 2)
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.on("console", lambda m: errs.append("console:" + m.text[:160]) if m.type == "error" else None)
    open_game(pg)
    pg.wait_for_timeout(500)
    chk("title mounted", pg.query_selector(".tTitle") is not None)
    pg.click("[data-act='new']"); pg.wait_for_timeout(300)
    chk("season screen", pg.query_selector(".chCard") is not None)
    pg.click("[data-act='season-go']"); pg.wait_for_timeout(400)
    chk("setup screen", pg.query_selector(".poster") is not None)
    # predicted position text
    pred = pg.inner_text(".predict")
    chk("predict shown", "예상" in pred, pred[:60])
    pg.click("[data-act='race-start']"); pg.wait_for_timeout(900)
    chk("race screen", pg.query_selector("#map") is not None)
    # fast forward race
    res = pg.evaluate("""(()=>{
      const R=APP.race; let n=0;
      APP.paused=true;
      while(R.phase!=='done' && n<40000){ stepRace(R,0.05); n++; }
      return {steps:n, phase:R.phase, pos:R.player.pos, laps:R.player.lap, dnf:!!R.player.dnf,
              time:R.player.finished?R.player.finishTime:null, ladder:R.order.map(c=>c.pos+':'+c.name).join('|'),
              radio:R.radio.length};
    })()""")
    chk("race finished", res["phase"] == "done", json.dumps(res, ensure_ascii=False)[:200])
    pg.wait_for_timeout(900)
    chk("result screen", pg.query_selector(".resHero") is not None, str(res["pos"]))
    pg.screenshot(path=f"{ROOT}/shots/{W}x{H}_5result.png")
    why = pg.inner_text(".why") if pg.query_selector(".why") else ""
    chk("why rows", why.count("초") >= 5, why.replace("\n", " ")[:120])
    # pick first part
    pg.click("[data-act='part']"); pg.wait_for_timeout(500)
    chk("next setup after part", pg.query_selector(".poster") is not None)
    # run remaining rounds quickly
    seqs = []
    for i in range(1, 8):
        pg.click("[data-act='race-start']"); pg.wait_for_timeout(700)
        r2 = pg.evaluate("""(()=>{const R=APP.race;let n=0;APP.paused=true;
          while(R.phase!=='done'&&n<40000){stepRace(R,0.05);n++;}
          return {pos:R.player.pos,pts:APP.run.points,round:APP.run.round,dnf:!!R.player.dnf};})()""")
        pg.wait_for_timeout(500)
        seqs.append(r2)
        if not pg.query_selector("[data-act='part']") and not pg.query_selector("[data-act='next-race']"):
            break
        if pg.query_selector("[data-act='part']"):
            pg.click("[data-act='part']"); pg.wait_for_timeout(400)
        if pg.query_selector("[data-act='next-race']"):
            pg.click("[data-act='next-race']"); pg.wait_for_timeout(400)
        # season end?
        if pg.query_selector(".endTitle"):
            break
    end = pg.query_selector(".endTitle")
    chk("season end reached", end is not None, pg.inner_text(".endTitle") if end else "none")
    if end:
        pg.screenshot(path=f"{ROOT}/shots/{W}x{H}_6end.png")
    chk("no js errors", len(errs) == 0, json.dumps(errs, ensure_ascii=False)[:300])
    out = {"res": res, "seq": seqs, "end": pg.inner_text(".endPos") if end else None}
    print(json.dumps(out, ensure_ascii=False)[:1200])
    print()
    ok = sum(1 for r in report if r[1])
    for n, c, e in report:
        print(("PASS " if c else "FAIL ") + n + ("  " + e if e and not c else ""))
    print(f"{ok}/{len(report)}")
    b.close()
