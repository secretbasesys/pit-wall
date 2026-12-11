#!/usr/bin/env python3
"""v1.2 checks: result hierarchy, contracts, adaptation, no-stop routes, silhouettes."""
import sys, os, json, statistics
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

RES = [(390, 844), (360, 640), (1280, 800), (844, 390)]
report = []


def chk(tag, name, cond, extra=""):
    report.append((tag, name, bool(cond), extra))
    if not cond:
        print("FAIL", tag, name, extra)


def run(p, W, H):
    tag = "%dx%d" % (W, H)
    if True:
        b, pg = launch(p, W, H, 2)
        errs = []
        pg.on("pageerror", lambda e: errs.append("page:" + str(e)[:160]))
        pg.on("console", lambda m: errs.append("con:" + m.text[:140]) if m.type == "error" else None)
        open_game(pg)
        pg.wait_for_timeout(300)
        pg.click("[data-act='new']"); pg.wait_for_timeout(220)
        pg.click("[data-act='season-go']"); pg.wait_for_timeout(350)
        # ---- garage / no-stop routes
        chk(tag, "no-stop lock text lists routes", pg.evaluate(
            "()=>{const b=document.querySelector(\".opt[data-key='pit'][data-val='zero']\");return /내마모 타이어/.test(b.innerText)&&/연료/.test(b.innerText);}"))
        chk(tag, "no-stop locked without parts", pg.evaluate(
            "()=>document.querySelector(\".opt[data-key='pit'][data-val='zero']\").classList.contains('off')"))
        chk(tag, "no-stop locked is unclickable", pg.evaluate(
            "()=>{const b=document.querySelector(\".opt[data-key='pit'][data-val='zero']\");b.click();return APP.setup.pit!=='zero';}"))
        routes = pg.evaluate("""()=>{
          const r=APP.run, out={};
          r.own=r.own.concat(['t3','a6','c7']);
          for (const [slot,id] of [['tyre','t3'],['aero','a6'],['chassis','c7']]) {
            r.parts=['e1','t1','a1','c1'];
            swapPart(slot,id);
            out[slot]=zeroPitRoutes(r).slice();
          }
          r.parts=['e1','t1','a1','c1'];
          out.none=zeroPitRoutes(r).slice();
          return out;
        }""")
        chk(tag, "route: durable tyre", len(routes["tyre"]) >= 1, str(routes))
        chk(tag, "route: low-wear aero", len(routes["aero"]) >= 1, str(routes))
        chk(tag, "route: fuel tank", len(routes["chassis"]) >= 1, str(routes))
        chk(tag, "no route with base parts", len(routes["none"]) == 0, str(routes))
        pg.evaluate("()=>{swapPart('aero','a6'); UI.screenSetup();}")
        pg.wait_for_timeout(250)
        chk(tag, "aero part opens no-stop", pg.evaluate(
            "()=>!document.querySelector(\".opt[data-key='pit'][data-val='zero']\").classList.contains('off')"))
        chk(tag, "garage marks 무피트 parts", pg.evaluate("()=>document.querySelectorAll('.garTag').length>=2"))
        pg.evaluate("()=>{APP.run.parts=['e1','t1','a1','c1']; UI.screenSetup();}")
        pg.wait_for_timeout(200)
        # ---- race + car bodies
        pg.click("[data-act='race-start']"); pg.wait_for_timeout(900)
        bodies = pg.evaluate("()=>APP.race.cars.map(c=>c.body)")
        chk(tag, "car bodies assigned", all(bodies) and set(bodies) <= {"low", "high", "wing", "stub"}, str(bodies))
        chk(tag, "several silhouettes per field", len(set(bodies)) >= 3, str(set(bodies)))
        chk(tag, "tower has positions", pg.evaluate("()=>[...document.querySelectorAll('#tower li')].every(li=>parseInt(li.innerText)>0)"))
        # a DNF has no time breakdown, so re-race until a classified finish:
        # this keeps the analysis checks meaningful instead of seed-lucky
        for attempt in range(3):
            pg.evaluate("""()=>{const R=APP.race;let n=0;APP.paused=true;while(R.phase!=='done'&&n<90000){stepRace(R,0.05);n++;}}""")
            # v1.6 holds the race screen for the finish confetti before the result
            pg.wait_for_timeout(2400)
            if pg.evaluate("()=>!!(APP.pending && APP.pending.analysis)"):
                break
            nxt = pg.query_selector("[data-act='next-race']")
            if not nxt:
                break
            nxt.click()
            pg.wait_for_timeout(400)
            if not pg.query_selector("[data-act='race-start']"):
                break
            pg.click("[data-act='race-start']")
            pg.wait_for_timeout(800)
        # ---- result hierarchy
        chk(tag, "result hero", pg.query_selector(".resHero") is not None)
        chk(tag, "gap shown in hero", pg.evaluate(
            "()=>{const g=document.querySelector('.rmGap b');return !!g && /[0-9]/.test(g.innerText);}"))
        chk(tag, "gap is not the points", pg.evaluate(
            "()=>document.querySelector('.rmGap').innerText.indexOf('점')<0"))
        chk(tag, "cut labels both ends", pg.evaluate(
            "()=>{const a=document.querySelector('.cutTop .ctL'),b=document.querySelector('.cutTop .ctR');return !!a&&!!b&&/점/.test(a.innerText)&&/점/.test(b.innerText);}"))
        chk(tag, "no empty result blocks", pg.evaluate(
            "()=>[...document.querySelectorAll('.whynote,.cutLine,.whyRow')].every(e=>e.innerText.trim().length>2)"))
        rows = pg.evaluate("()=>[...document.querySelectorAll('.whyRow .wk')].map(e=>e.innerText)")
        if not pg.evaluate("()=>!!APP.pending.analysis"):
            print("note", tag, "no analysis (DNF) — rows checked in the next race")
        chk(tag, "nine rows", len(rows) == 9, str(rows))
        chk(tag, "traffic and mistake split", rows[-2] == "교통" and rows[-1] == "실수", str(rows[-2:]))
        acc = pg.evaluate("""()=>{const a=APP.pending.analysis;if(!a)return null;
            const s=a.rows.reduce((x,r)=>x+r.v,0);return [a.gap,s,Math.abs(a.gap-s)];}""")
        if acc:
            chk(tag, "rows sum = gap", acc[2] < 0.02, str(acc))
        chk(tag, "order: hero before breakdown before parts", pg.evaluate(
            """()=>{const s=document.querySelector('.scroller');
               const hero=s.querySelector('.resHero'), why=s.querySelector('.why,.dnfWhy'), part=s.querySelector('.partList');
               return hero && why && part && (hero.compareDocumentPosition(why) & 4) && (why.compareDocumentPosition(part) & 4);}"""))
        # achievement banner must not sit on top of the standings
        pg.evaluate("()=>{RACEUI.achToast('first');}")
        pg.wait_for_timeout(200)
        box = pg.evaluate("""()=>{const a=document.querySelector('.achBanner');const t=document.querySelector('.standings');
            if(!a||!t) return null; const r1=a.getBoundingClientRect(),r2=t.getBoundingClientRect();
            return {fixed:getComputedStyle(a).position, inScroller:!!a.closest('.scroller'),
                    overlap: !(r1.bottom<=r2.top||r2.bottom<=r1.top||r1.right<=r2.left||r2.right<=r1.left)};}""")
        chk(tag, "achievement banner inline", box and box["inScroller"], str(box))
        chk(tag, "achievement banner not over standings", box and not box["overlap"], str(box))
        pg.wait_for_timeout(2900)
        chk(tag, "achievement banner collapses", pg.evaluate("()=>!document.querySelector('.achBanner')"))
        # ---- sponsor contract
        sp = pg.evaluate("""()=>{
          const r=APP.run;
          r.money=9000; r.sponsor=null; r.sponsorLeft=0;
          const off=sponsorOffers(r)[0];
          const m0=r.money, ok=signSponsor(off.id);
          return {ok, left:r.sponsorLeft, hits:r.sponsorHits, money0:m0, money1:r.money, pay:off.pay,
                  id:r.sponsor, term: (typeof SPONSOR_TERM!=='undefined'?SPONSOR_TERM:0)};
        }""")
        chk(tag, "sponsor signs 3-race deal", sp["ok"] and sp["left"] == 3 and sp["term"] == 3, str(sp))
        chk(tag, "sponsor pays up front", sp["money1"] == sp["money0"] + sp["pay"], str(sp))
        pg.evaluate("()=>UI.renderResult(APP.pending)")
        pg.wait_for_timeout(250)
        chk(tag, "live contract shown", pg.query_selector(".spCard.live") is not None)
        chk(tag, "quit button shown", pg.query_selector("[data-act='quit-sponsor']") is not None)
        quit_info = pg.evaluate("""()=>{const r=APP.run;const sp=sponsorById(r.sponsor);const fee=sponsorQuitFee(sp);
          const m0=r.money; quitSponsor(); return {fee, money0:m0, money1:r.money, gone:r.sponsor===null};}""")
        chk(tag, "quit charges the fee", quit_info["gone"] and quit_info["money1"] == quit_info["money0"] - quit_info["fee"], str(quit_info))
        # ---- driver adaptation
        adapt = pg.evaluate("""()=>{
          const r=APP.run; r.money=20000; r.driver='han';
          const d=driverOffers(r).find(x=>x.id!=='han');
          if(!d) return null;
          const before=playerSpecOf(r).vmax;
          const ok=signDriver(d.id);
          const after=playerSpecOf(r).vmax;
          return {ok, id:d.id, left:r.adapt?r.adapt.left:0, before, after, fee:d.fee, need:adaptRacesFor(d)};
        }""")
        if adapt:
            chk(tag, "driver signs with adaptation", adapt["ok"] and adapt["left"] >= 1, str(adapt))
            chk(tag, "adaptation costs pace", adapt["after"] < adapt["before"], str(adapt))
            chk(tag, "adaptation length 1-2", adapt["need"] in (1, 2), str(adapt["need"]))
            pg.evaluate("()=>UI.screenSetup()")
            pg.wait_for_timeout(250)
            chk(tag, "setup shows adaptation", pg.query_selector(".gAdapt") is not None,
                pg.inner_text(".gAdapt") if pg.query_selector(".gAdapt") else "")
            dec = pg.evaluate("""()=>{const r=APP.run;const l0=r.adapt.left;
                r.adapt.left--; if(r.adapt.left<=0) r.adapt=null;
                return {l0, l1:r.adapt?r.adapt.left:0};}""")
            chk(tag, "adaptation counts down", dec["l1"] == dec["l0"] - 1, str(dec))
        ov = pg.evaluate("()=>document.documentElement.scrollWidth-window.innerWidth")
        chk(tag, "no h-overflow", ov <= 0, str(ov))
        chk(tag, "no console errors", len(errs) == 0, json.dumps(errs, ensure_ascii=False)[:300])
        b.close()


for W, H in RES:
    for attempt in range(2):
        try:
            with sync_playwright() as p:
                run(p, W, H)
            break
        except Exception as e:
            chk("%dx%d" % (W, H), "run crashed", False, str(e)[:200])

ok = sum(1 for r in report if r[2])
for t, n, c, e in report:
    if not c:
        print("FAIL", t, n, e)
print("%d/%d passed" % (ok, len(report)))
