import sys, time
sys.path.insert(0, '/workspace/work/pit-wall/tools')
from pw import *
ROOT = '/workspace/work/pit-wall'
TAG = str(int(time.time()))

SETUP = r"""
() => {
  localStorage.clear(); loadMeta();
  newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1});
  APP.run.tracks[0] = 'mine';
  UI.screenSetup();
  UI.setOpt('pit','two');
  setTimeout(()=>{const s=document.querySelector('.scroller'); if(s) s.scrollTop=9999;}, 60);
  return true;
}
"""

RESULT = r"""
() => {
  newSeason({seed: 4242, chassis:'coupe', driver:'han', season:1});
  const run = APP.run; run.tracks[0] = 'bay';
  const R = startRace({engine:'normal',tyre:'M',aero:'mid',fuel:'mid',pit:'one'}, {track: trackById('bay'), seed: 1200, weather:{type:'clear'}});
  let n=0; while(R.phase!=='done' && n<120000){ stepRace(R,0.05); n++; }
  const out = finishRunRound(R);
  APP.race = R;
  UI.renderResult(out);
  const s=document.querySelector('.scroller'); if(s) s.scrollTop=0;
  return {pos: out.pos, rows: out.analysis ? out.analysis.rows.length : 0};
}
"""

END = r"""
() => {
  localStorage.removeItem('pitwall_meta_v1'); loadMeta();
  newSeason({seed: 777, chassis:'cigar', driver:'han', season:1});
  const run=APP.run; run.points=88; run.bestLap=61.24; run.trophies=74;
  run.history=TRACKS.slice(0,8).map((t,i)=>({track:t.id,pos:[1,2,3,2,1,4,2,3][i],pts:0,dnf:false,time:600,best:61.24+i}));
  UI.screenEnd(true);
  return (APP.meta.hall||[]).length;
}
"""

with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 2)
    open_game(pg)
    pg.wait_for_timeout(300)
    pg.evaluate(SETUP); pg.wait_for_timeout(500)
    pg.screenshot(path=ROOT + '/final/v13a_setup.png')
    print('setup ok')
    print(pg.evaluate(RESULT)); pg.wait_for_timeout(600)
    pg.screenshot(path=ROOT + '/final/v13a_result.png')
    print('end hall', pg.evaluate(END)); pg.wait_for_timeout(400)
    pg.screenshot(path=ROOT + '/final/v13a_end.png')
    pg.evaluate("()=>UI.screenHall()"); pg.wait_for_timeout(300)
    pg.screenshot(path=ROOT + '/final/v13a_hall.png')
    b.close()

# 360 title, to check the four-button row
with sync_playwright() as p:
    b, pg = launch(p, 360, 640, 2)
    open_game(pg)
    pg.wait_for_timeout(400)
    pg.evaluate("()=>{loadMeta(); APP.meta.seasons=2; APP.meta.trophies=512; UI.screenTitle();}")
    pg.wait_for_timeout(300)
    pg.screenshot(path=ROOT + '/final/v13a_title360.png')
    row = pg.evaluate("""()=>{const r=document.querySelector('.tRow'); const bs=[...r.children].map(b=>b.getBoundingClientRect());
        return {w:r.getBoundingClientRect().width, sum:bs.reduce((s,b)=>s+b.width,0), over: bs[bs.length-1].right - r.getBoundingClientRect().right};}""")
    print('title row 360', row)
    b.close()
print('tag', TAG)
