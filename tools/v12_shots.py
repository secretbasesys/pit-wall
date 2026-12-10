#!/usr/bin/env python3
"""screens for the v1.2 review: result hero / decomposition / contracts"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

RES = [(390, 844), (360, 640)]

def run(W, H):
    tag = "%dx%d" % (W, H)
    outs = []
    with sync_playwright() as p:
        b, pg = launch(p, W, H, 2)
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
        pg.on("console", lambda m: errs.append("con:" + m.text[:160]) if m.type == "error" else None)
        open_game(pg)
        pg.wait_for_timeout(300)
        pg.click("[data-act='new']"); pg.wait_for_timeout(250)
        pg.click("[data-act='season-go']"); pg.wait_for_timeout(400)
        pg.screenshot(path=f"{ROOT}/shots/v12_{tag}_setup.png")
        pg.click("[data-act='race-start']"); pg.wait_for_timeout(700)
        # run to the end with a bit of interaction
        pg.click("[data-act='speed'][data-val='4']")
        pg.wait_for_timeout(1600)
        pg.evaluate("""()=>{const R=APP.race;let n=0;APP.paused=true;while(R.phase!=='done'&&n<90000){stepRace(R,0.05);n++;}}""")
        pg.wait_for_timeout(900)
        pg.screenshot(path=f"{ROOT}/shots/v12_{tag}_result.png")
        info = pg.evaluate("""()=>{
          const q=(s)=>document.querySelector(s);
          const rows=[...document.querySelectorAll('.whyRow')].map(r=>r.innerText.replace(/\\n/g,' '));
          const hero=q('.resHero')?q('.resHero').innerText.replace(/\\n/g,'|'):'';
          const cut=q('.cutTop')?q('.cutTop').innerText.replace(/\\n/g,'|'):'';
          const empty=[...document.querySelectorAll('.whynote,.cutLine')].filter(e=>!e.textContent.trim()).length;
          const ov=document.documentElement.scrollWidth-window.innerWidth;
          return {hero, cut, rows, empty, ov, analysis: !!APP.pending.analysis,
                  gap: APP.pending.analysis?+APP.pending.analysis.gap.toFixed(2):null,
                  sum: APP.pending.analysis?+APP.pending.analysis.rows.reduce((a,b)=>a+b.v,0).toFixed(2):null,
                  stand: !!q('.standings'), ach: !!q('.achBanner')};
        }""")
        outs.append(info)
        pg.evaluate("document.querySelector('.scroller').scrollTop = 620"); pg.wait_for_timeout(250)
        pg.screenshot(path=f"{ROOT}/shots/v12_{tag}_result_scroll.png")
        pg.evaluate("const c=document.querySelector('.scroller');c.scrollTop=c.scrollHeight"); pg.wait_for_timeout(250)
        pg.screenshot(path=f"{ROOT}/shots/v12_{tag}_result_bottom.png")
        # click a part, then check the screen survives
        pg.evaluate("document.querySelector('.scroller').scrollTop = 0")
        pg.click("[data-act='part']"); pg.wait_for_timeout(300)
        pg.screenshot(path=f"{ROOT}/shots/v12_{tag}_picked.png")
        outs.append(pg.evaluate("()=>({still:!!document.querySelector('.resHero'), picked:!!document.querySelector('.partCard.picked')})"))
        pg.click("[data-act='next-race']"); pg.wait_for_timeout(400)
        pg.screenshot(path=f"{ROOT}/shots/v12_{tag}_setup2.png")
        outs.append({"errors": errs})
        b.close()
    print(tag, json.dumps(outs, ensure_ascii=False)[:1200])

import json
for W, H in RES:
    run(W, H)
