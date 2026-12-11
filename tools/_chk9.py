import sys
sys.path.insert(0, '/workspace/work/pit-wall/tools')
from pw import *
exec(open('/workspace/work/pit-wall/tools/v16_shots.py').read().split("with sync_playwright()")[0])
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 2)
    open_game(pg); pg.wait_for_timeout(300)
    pg.evaluate(BASE); pg.wait_for_timeout(300)
    pg.evaluate(SCALE); pg.wait_for_timeout(3000)
    # count frames actually drawn
    print(pg.evaluate("""() => { return new Promise(res => { let n = 0; const t0 = performance.now();
      const orig = window.drawRace; let hits = 0;
      window.drawRace = function(){ hits++; return orig.apply(null, arguments); };
      const f = () => { n++; if (performance.now() - t0 < 800) requestAnimationFrame(f); else res({raf: n, draws: hits}); };
      requestAnimationFrame(f); }); }"""))
    pg.screenshot(path='/workspace/work/pit-wall/final/_long.png')
    b.close()
