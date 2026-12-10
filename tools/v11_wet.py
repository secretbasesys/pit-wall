#!/usr/bin/env python3
"""Force a wet race and capture the rain / drying / safety-car scenes."""
import sys, os, json, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *

W = int(sys.argv[1]) if len(sys.argv) > 1 else 390
H = int(sys.argv[2]) if len(sys.argv) > 2 else 844
TAG = "%dx%d" % (W, H)
STAMP = time.strftime("%H%M%S")
errs = []

with sync_playwright() as p:
    b, pg = launch(p, W, H, 2 if W < 900 else 1)
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.on("console", lambda m: errs.append(m.text[:160]) if m.type == "error" else None)
    open_game(pg)
    pg.wait_for_timeout(500)
    # find a season whose tracks include a rainy race
    info = pg.evaluate("""()=>{
      for (let s=0;s<40;s++){
        newSeason({seed: 4242+s*37, chassis:'wedge', driver:'marco', season:1});
        const run=APP.run;
        for (let r=0;r<8;r++){
          const tr=trackById(run.tracks[r]);
          const wx=previewWeather(Object.assign({},run,{round:r}), tr, lapsFor(tr));
          if (wx.rainStart!=null && wx.rainStart>=1 && wx.rainStart<=3) return {s:s, round:r, track:tr.id, laps:lapsFor(tr), rainStart:wx.rainStart, rainEnd:wx.rainEnd, type:wx.type};
        }
      }
      return null;
    }""")
    print("rain race:", info)
    if not info:
        print("no rain race found"); b.close(); sys.exit(1)
    pg.evaluate("""(info)=>{
      newSeason({seed: 4242+info.s*37, chassis:'wedge', driver:'marco', season:1});
      APP.run.round = info.round; APP.setup=null; UI.screenSetup();
    }""", info)
    pg.wait_for_timeout(400)
    pg.screenshot(path=f"{ROOT}/shots/v11_{TAG}_{STAMP}_w0setup.png")
    pg.click("[data-act='race-start']")
    pg.wait_for_timeout(600)
    # advance to mid-rain
    pg.evaluate("""()=>{ const R=APP.race;
      let n=0; while(R.phase!=='done' && n<4000 && !(R.weather.raining && R.weather.wet>0.34)){ stepRace(R,0.05); n++; }
      return n; }""")
    pg.wait_for_timeout(700)
    st = pg.evaluate("()=>{const R=APP.race;return {wet:+R.weather.wet.toFixed(2), raining:R.weather.raining, lap:R.player.lap, comp:R.player.tyre.comp, dmg:Math.round(R.player.dmg)};}")
    print("during rain:", st)
    pg.screenshot(path=f"{ROOT}/shots/v11_{TAG}_{STAMP}_w1rain.png")
    # rip the rain away and let it dry a couple of laps
    pg.evaluate("""()=>{ const R=APP.race; R.weather.rainEnd = R.player.lap-1; let n=0;
      while(R.phase!=='done' && n<4000 && R.weather.wet>0.24){ stepRace(R,0.05); n++; } APP.speedMul=0.0001; return n; }""")
    pg.wait_for_timeout(700)
    st2 = pg.evaluate("()=>{const R=APP.race;return {wet:+R.weather.wet.toFixed(2), raining:R.weather.raining, lap:R.player.lap};}")
    print("drying:", st2)
    pg.screenshot(path=f"{ROOT}/shots/v11_{TAG}_{STAMP}_w2dry.png")
    # force a safety car and shoot the bunch
    pg.evaluate("""()=>{ const R=APP.race; deploySC(R,'test'); let n=0;
      while(R.phase!=='done' && n<300 && R.sc.timer>6){ stepRace(R,0.05); n++; } APP.speedMul=0.0001; return n; }""")
    pg.wait_for_timeout(700)
    st3 = pg.evaluate("()=>{const R=APP.race;const o=R.order.map(c=>c.pos+':'+Math.round((progOf(R,c))%R.T.len));return {sc:R.sc.active, order:o, flips:R.stats.flips};}")
    print("sc:", st3)
    pg.screenshot(path=f"{ROOT}/shots/v11_{TAG}_{STAMP}_w3sc.png")
    # run to the end for the result
    pg.evaluate("()=>{const R=APP.race;APP.speedMul=1;let n=0;while(R.phase!=='done'&&n<60000){stepRace(R,0.05);n++;}}")
    pg.wait_for_timeout(1400)
    pg.screenshot(path=f"{ROOT}/shots/v11_{TAG}_{STAMP}_w4result.png")
    print("errors:", json.dumps(errs, ensure_ascii=False)[:400])
    b.close()
