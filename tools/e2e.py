#!/usr/bin/env python3
"""Real-input E2E across resolutions (v1.1)."""
import sys, os, json, time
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
    b, pg = launch(p, W, H, 2 if W < 900 else 1)
    errs = []
    pg.on("pageerror", lambda e: errs.append("page:" + str(e)[:160]))
    pg.on("console", lambda m: errs.append("con:" + m.text[:140]) if m.type == "error" else None)
    open_game(pg)
    pg.wait_for_timeout(400)
    chk(tag, "title", pg.query_selector(".tTitle") is not None)
    chk(tag, "gp entry", pg.query_selector("[data-act='gp']") is not None)
    pg.screenshot(path=f"{ROOT}/shots/e2e_{tag}_1title.png")
    pg.click("[data-act='new']"); pg.wait_for_timeout(350)
    pg.screenshot(path=f"{ROOT}/shots/e2e_{tag}_2season.png")
    pg.click("[data-act='season-go']"); pg.wait_for_timeout(450)
    # --- setup screen ---
    chk(tag, "setup poster", pg.query_selector(".poster") is not None)
    chk(tag, "race target shown", pg.query_selector(".goalBox .gBig") is not None,
        pg.inner_text(".goalBox .gBig")[:40] if pg.query_selector(".goalBox .gBig") else "")
    chk(tag, "weather strip", pg.query_selector(".wxStrip") is not None)
    # v1.8
    chk(tag, "condition strip", pg.query_selector(".condStrip") is not None,
        (pg.inner_text(".condStrip")[:60] if pg.query_selector(".condStrip") else ""))
    chk(tag, "condition says surface + wind",
        ("℃" in pg.inner_text(".condStrip")) and ("바람" in pg.inner_text(".condStrip")))
    # v2.0: the season rival is a name the season is measured against
    chk(tag, "season rival named on setup", pg.query_selector(".gRival") is not None,
        pg.inner_text(".gRival") if pg.query_selector(".gRival") else "")
    chk(tag, "rival is a rival, not me", pg.evaluate(
        """()=>{const r=seasonRival(APP.run); if(!r) return false;
          const me=driverById(APP.run.driver).name;
          const field=APP.run.rivals.map(x=>driverById(x.driver).name);
          return r.name!==me && field.includes(r.name);}"""))
    chk(tag, "synergy list nine", len(pg.query_selector_all(".synRow")) == 9,
        str(len(pg.query_selector_all(".synRow"))))
    chk(tag, "garage slots", len(pg.query_selector_all(".garRow")) == 4,
        str(len(pg.query_selector_all(".garRow"))))
    chk(tag, "pit lock rule", pg.query_selector("[data-key='pit'][data-val='zero']") is not None)
    pg.click(".opt[data-key='tyre'][data-val='H']"); pg.wait_for_timeout(200)
    chk(tag, "tyre H selected", pg.evaluate("APP.setup && APP.setup.tyre") == "H")
    pg.click(".opt[data-key='pit'][data-val='two']"); pg.wait_for_timeout(200)
    chk(tag, "pit two selected", pg.evaluate("APP.setup && APP.setup.pit") == "two")
    shot = f"{ROOT}/shots/e2e_{tag}_3setup.png"
    pg.screenshot(path=shot)
    # --- race ---
    pg.click("[data-act='race-start']"); pg.wait_for_timeout(900)
    chk(tag, "race mounted", pg.query_selector("#map") is not None)
    t0 = pg.evaluate("APP.race.t"); pg.wait_for_timeout(2200)
    t1 = pg.evaluate("APP.race.t")
    chk(tag, "race clock advances", t1 - t0 > 5, "dt=%.1f" % (t1 - t0))
    chk(tag, "cars moving", pg.evaluate("APP.race.player.v") > 5, "%.1f" % pg.evaluate("APP.race.player.v"))
    fps = pg.evaluate("""async () => { let n=0; const t0=performance.now();
      await new Promise(res=>{function f(){n++; if(performance.now()-t0<2000) requestAnimationFrame(f); else res();} requestAnimationFrame(f);});
      return n/((performance.now()-t0)/1000); }""")
    chk(tag, "fps>=55", fps >= 55, "%.1f" % fps)
    chk(tag, "tower full field", len(pg.query_selector_all("#tower li")) == 10,
        str(len(pg.query_selector_all("#tower li"))))
    chk(tag, "rival marked on the board", len(pg.query_selector_all(".tower li.rv")) == 1,
        str(len(pg.query_selector_all(".tower li.rv"))))
    chk(tag, "race runs with the setup rival", pg.evaluate(
        "()=>(seasonRival(APP.run)||{}).name === APP.race.rivalName"))
    # v1.8: the board uses the body sans for names, not the condensed display
    tf = pg.evaluate("()=>getComputedStyle(document.querySelector('.tower .tn')).fontFamily")
    chk(tag, "board name in body sans", ("Apple SD Gothic" in tf or "Noto Sans" in tf or "Malgun" in tf), tf)
    chk(tag, "race has conditions", pg.evaluate("!!(APP.race.cond && APP.race.cond.surf && APP.race.cond.wind)"))
    # v2.0: the wind lives in the map's outer margin only — never on the track
    vis = pg.evaluate("APP.race._vis || null")
    chk(tag, "map draws wind in the margin", bool(vis) and vis["windBands"] >= 1 and vis["windArrows"] >= 2,
        json.dumps(vis, ensure_ascii=False) if vis else "")
    chk(tag, "wind is outside the circuit", pg.evaluate(
        """()=>{const v=APP.race._vis; if(!v||!v.trackBox) return false;
          const b=v.trackBox, g=APP.race.T ? 6 : 6;
          return (v.windRects||[]).every(r=>r.x1<=b.x0-2||r.x0>=b.x1+2||r.y1<=b.y0-2||r.y0>=b.y1+2);}"""),
        json.dumps(vis, ensure_ascii=False) if vis else "")
    chk(tag, "wind clear of cars and badges", pg.evaluate(
        """()=>{const R=APP.race,v=R._vis,rs=(v&&v.windRects)||[];
          const inside=(x,y)=>rs.some(r=>x>=r.x0-2&&x<=r.x1+2&&y>=r.y0-2&&y<=r.y1+2);
          const cars=R.cars.filter(c=>!c.dnf&&c._X!=null&&inside(c._X,c._Y));
          const badges=(R._badgePts||[]).filter(q=>inside(q[0],q[1]));
          return cars.length===0&&badges.length===0;}""")),
    chk(tag, "neutral surface has a tone", bool(vis) and vis["warmAlpha"] >= 0.045,
        json.dumps(vis) if vis else "")
    chk(tag, "map paints boost strips", bool(vis) and vis["zones"] >= 1 and vis["flow"], json.dumps(vis))
    chk(tag, "map reads surface heat", bool(vis) and abs(vis["hot"] - max(0.0, min(1.0, (pg.evaluate("APP.race.cond.surf") - 32) / 14))) < 0.02,
        json.dumps(vis) if vis else "")
    chk(tag, "map draws wind", bool(vis) and vis["wind"] == pg.evaluate("APP.race.wind && APP.race.wind.kind"),
        json.dumps(vis, ensure_ascii=False) if vis else "")
    chk(tag, "wind vector matches the wind", pg.evaluate(
        """()=>{const R=APP.race,w=R.wind,c=R.cond;
          if(!c||c.wind==='calm') return !w || w.kph===0;
          return Math.abs(w.kph - c.kph)<1e-6 && (Math.abs(w.x)+Math.abs(w.y))>0.5;}"""))
    wxTxt = pg.inner_text("#rWx")
    chk(tag, "dry race chip shows heat", pg.evaluate("APP.race.weather.rainStart != null || document.getElementById('rWx').textContent.indexOf('℃') >= 0"), wxTxt)
    chk(tag, "wind in weather row", pg.evaluate("()=>{const t=document.getElementById('rWx2').textContent;return t.length>0;}"))
    # v2.0: a fight with the rival says so on the chip
    rvchip = pg.evaluate("""()=>{const R=APP.race;const o=R.cars.find(c=>c.name===R.rivalName);
      if(!o) return null; const bak=R.battle, bn=R.battleN;
      R.battle={car:o,gapS:0.21,m:12,ahead:true}; R.battleN=R.battleN||1; RACEUI.sync(R);
      const t=document.getElementById('battleChip');
      const out=[t.textContent, t.classList.contains('rival')];
      R.battle=bak; R.battleN=bn; RACEUI.sync(R); return out;}""")
    chk(tag, "rival battle chip says rival", bool(rvchip) and "라이벌" in rvchip[0] and rvchip[1], str(rvchip))
    chk(tag, "weather radar row", pg.query_selector(".wxRow") is not None)
    chk(tag, "damage bar", pg.query_selector("#nDmgBar") is not None)
    box = pg.evaluate("""()=>{const f=document.querySelector('.focus');const r=f.getBoundingClientRect();
      return [getComputedStyle(f).display !== 'none', r.height, r.bottom <= window.innerHeight + 1];}""")
    chk(tag, "focus strip visible", box[0] and box[1] > 20 and box[2], str(box))
    pg.click("[data-act='speed'][data-val='2']"); pg.wait_for_timeout(250)
    chk(tag, "speed 2x", pg.evaluate("APP.speedMul") == 2)
    pg.click("#rPause"); pg.wait_for_timeout(250)
    chk(tag, "paused", pg.evaluate("APP.paused") is True)
    chk(tag, "pause overlay", pg.evaluate("document.getElementById('pauseOv').classList.contains('on')"))
    pg.click(".poCard [data-act='pause']"); pg.wait_for_timeout(200)
    chk(tag, "resumed", pg.evaluate("APP.paused") is False)
    pg.click("[data-act='call-push']"); pg.wait_for_timeout(150)
    chk(tag, "push used", pg.evaluate("APP.race.call.push") == 2)  # a two-stop gets 3
    pg.click("[data-act='call-save']"); pg.wait_for_timeout(150)
    chk(tag, "save used", pg.evaluate("APP.race.call.save") == 1)
    pg.click("[data-act='call-pit']"); pg.wait_for_timeout(150)
    chk(tag, "pit requested", pg.evaluate("APP.race.player.pitRequest || APP.race.player.pitT>0 || APP.race.player.pitCount>0"))
    pg.wait_for_timeout(1200)
    pg.screenshot(path=f"{ROOT}/shots/e2e_{tag}_5race.png")
    ov = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    chk(tag, "no h-overflow race", ov <= 0, str(ov))
    # --- result ---
    pg.evaluate("""()=>{const R=APP.race;let n=0;APP.paused=true;while(R.phase!=='done'&&n<60000){stepRace(R,0.05);n++;}}""")
    # the flag waits for the confetti (1.7 s) before the result screen takes over
    pg.wait_for_timeout(2300)
    chk(tag, "result", pg.query_selector(".resHero") is not None)
    pg.screenshot(path=f"{ROOT}/shots/e2e_{tag}_6result.png")
    ov2 = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    chk(tag, "no h-overflow result", ov2 <= 0, str(ov2))
    fb = pg.evaluate("""()=>{const f=document.querySelector('.foot');const r=f.getBoundingClientRect();
      return [r.bottom <= window.innerHeight+1, Math.round(r.height)];}""")
    chk(tag, "foot inside viewport", fb[0], str(fb))
    dnf = pg.evaluate("APP.pending && APP.pending.dnf")
    if not dnf:
        rows = pg.evaluate("APP.pending.analysis ? APP.pending.analysis.rows.length : 0")
        chk(tag, "why rows", rows == 9, str(rows))
        acc = pg.evaluate("""()=>{const a=APP.pending.analysis;const s=a.rows.reduce((x,r)=>x+r.v,0);
          return [s, a.gap, Math.abs(s-a.gap)];}""")
        chk(tag, "rows sum == gap", acc[2] < 0.05, str(acc))
    # v1.8: the fight record and the field's overtaker
    bt = pg.evaluate("APP.pending.battles || null")
    chk(tag, "battle record counted", bool(bt) and bt["n"] == bt["w"] + bt["l"], str(bt))
    rm = pg.inner_text(".resHero .rmLine") if pg.query_selector(".resHero .rmLine") else ""
    chk(tag, "result says fights", "접전" in pg.inner_text(".resHero"), rm)
    chk(tag, "every counted fight lasted 4s+", pg.evaluate(
        """()=>{const L=(APP.race&&APP.race.battleLog)||[];
          return L.every(b=>b.dur>=4.0);}"""),
        str(pg.evaluate("(APP.race&&APP.race.battleLog||[]).length")))
    chk(tag, "fights were real (close or a place changed)", pg.evaluate(
        """()=>{const L=(APP.race&&APP.race.battleLog)||[];
          return L.every(b=>b.minGap<=0.30);}"""))
    chk(tag, "result names overtake king", pg.query_selector(".resHero .rmKing") is not None,
        pg.inner_text(".resHero .rmKing") if pg.query_selector(".resHero .rmKing") else pg.inner_text(".resHero")[:80])
    # v2.0: the rival's race and place are on the result too
    chk(tag, "result names the rival", pg.query_selector(".rmRival") is not None,
        pg.inner_text(".rmRival") if pg.query_selector(".rmRival") else "")
    chk(tag, "rival line matches the race", pg.evaluate(
        """()=>{const o=APP.pending; if(!o||!o.rivalLine) return false;
          const ro=o.res.order.find(x=>!x.isPlayer&&x.name===o.rivalLine.name);
          return !!ro && ro.pos===o.rivalLine.pos;}"""))
    chk(tag, "rival marked in the standings", len(pg.query_selector_all(".sRow2.rv")) == 1,
        str(len(pg.query_selector_all(".sRow2.rv"))))
    chk(tag, "sponsor offers", len(pg.query_selector_all("[data-act='sign-sponsor']")) + len(pg.query_selector_all(".spNow")) >= 1)
    ndr = len(pg.query_selector_all("[data-act='sign-driver']"))
    chk(tag, "driver market", ndr >= 1 or pg.evaluate("()=>driverOffers(APP.run).length===0"),
        "%d cards, %d eligible" % (ndr, pg.evaluate("()=>driverOffers(APP.run).length")))
    chk(tag, "part offers", len(pg.query_selector_all("[data-act='part']")) == 3,
        str(len(pg.query_selector_all("[data-act='part']"))))
    pg.click("[data-act='part']"); pg.wait_for_timeout(400)
    chk(tag, "part taken in place", pg.query_selector(".partCard.picked") is not None)
    chk(tag, "still on result", pg.query_selector(".resHero") is not None)
    pg.click("[data-act='next-race']"); pg.wait_for_timeout(450)
    chk(tag, "back to setup", pg.query_selector(".poster") is not None)
    # --- garage / codex ---
    pg.click("[data-act='title']"); pg.wait_for_timeout(300)
    pg.click("[data-act='garage']"); pg.wait_for_timeout(300)
    chk(tag, "garage", pg.query_selector(".unlockList") is not None)
    pg.click("[data-act='title']"); pg.wait_for_timeout(250)
    pg.click("[data-act='codex']"); pg.wait_for_timeout(300)
    chk(tag, "codex", pg.query_selector(".cxRow") is not None)
    pg.click(".tab[data-id='synergy']")
    pg.wait_for_timeout(200)
    chk(tag, "codex synergy nine", len(pg.query_selector_all(".cxRow")) == 9,
        str(len(pg.query_selector_all(".cxRow"))))
    pg.click("[data-act='title']"); pg.wait_for_timeout(250)
    # --- daily grand prix ---
    pg.click("[data-act='gp']"); pg.wait_for_timeout(350)
    chk(tag, "gp screen", pg.query_selector(".gpLocks") is not None)
    pg.screenshot(path=f"{ROOT}/shots/e2e_{tag}_7gp.png")
    pg.click("[data-act='gp-go']"); pg.wait_for_timeout(1200)
    chk(tag, "gp race", pg.evaluate("!!(APP.race && APP.race.gp)"))
    pg.evaluate("()=>{const R=APP.race;let n=0;while(R.phase!=='done'&&n<60000){stepRace(R,0.05);n++;}}")
    pg.wait_for_timeout(1200)
    chk(tag, "gp result", pg.query_selector(".gpBest") is not None)
    chk(tag, "gp best saved", pg.evaluate("Object.keys(APP.meta.gp||{}).length") >= 1)
    # v1.9: the grand prix card carries the fights and the field's overtaker
    chk(tag, "gp card says fights", pg.query_selector(".gpBtl") is not None,
        pg.inner_text(".gpBtl") if pg.query_selector(".gpBtl") else "")
    chk(tag, "gp card names the overtaker", pg.query_selector(".gpKing") is not None,
        pg.inner_text(".gpKing") if pg.query_selector(".gpKing") else "")
    chk(tag, "gp card matches the race", pg.evaluate(
        """()=>{const r=APP.gpResult; if(!r) return false;
          return r.battles && r.battles.n===r.battles.w+r.battles.l &&
                 (!r.overtakeKing || r.overtakeKing.n>0);}"""))
    pg.screenshot(path=f"{ROOT}/shots/e2e_{tag}_8gpresult.png")
    ov3 = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    chk(tag, "no h-overflow gp result", ov3 <= 0, str(ov3))
    chk(tag, "no console errors", len(errs) == 0, json.dumps(errs, ensure_ascii=False)[:300])
    b.close()

import argparse
ap = argparse.ArgumentParser()
ap.add_argument("--only", default="")
args, _ = ap.parse_known_args()
res = [r for r in RES if ("%dx%d" % r) == args.only] or RES
for W, H in res:
    for attempt in range(2):
        try:
            with sync_playwright() as p:
                run(p, W, H)
            break
        except Exception as e:
            chk("%dx%d" % (W, H), "run crashed", False, str(e)[:200])
            time.sleep(1.2)

ok = sum(1 for r in report if r[2])
for t, n, c, e in report:
    if not c:
        print("FAIL", t, n, e)
print("%d/%d passed" % (ok, len(report)))
