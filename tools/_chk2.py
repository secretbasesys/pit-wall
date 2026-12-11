import sys
sys.path.insert(0, '/workspace/work/pit-wall/tools')
from pw import *
exec(open('/workspace/work/pit-wall/tools/v16_shots.py').read().split("with sync_playwright()")[0])
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 2)
    open_game(pg); pg.wait_for_timeout(300)
    pg.evaluate(BASE); pg.wait_for_timeout(300)
    pg.evaluate(SCALE); pg.wait_for_timeout(500)
    print(pg.evaluate("""() => {
      const out = [];
      document.querySelectorAll('#stage *').forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.width > 100 && r.height > 6 && r.height < 40 && r.y < 120) out.push([el.className, el.tagName, Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height), (el.textContent||'').slice(0,30)]);
      });
      return out;
    }"""))
    pg.screenshot(path='/workspace/work/pit-wall/final/_hdr.png', clip={'x':0,'y':0,'width':780,'height':180})
    b.close()
