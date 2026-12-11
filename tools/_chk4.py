import sys
sys.path.insert(0, '/workspace/work/pit-wall/tools')
from pw import *
exec(open('/workspace/work/pit-wall/tools/v16_shots.py').read().split("with sync_playwright()")[0])
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 2)
    open_game(pg); pg.wait_for_timeout(300)
    pg.evaluate(BASE); pg.wait_for_timeout(300)
    pg.evaluate(SCALE); pg.wait_for_timeout(400)
    print(pg.evaluate("""() => {
      const out = [];
      document.querySelectorAll('#stage *').forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.x < 390 && r.x + r.width > 195 && r.y < 32 && r.y + r.height > 22) {
          const cs = getComputedStyle(el);
          out.push([el.tagName, el.className, Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height), cs.backgroundColor, (el.textContent||'').slice(0,28)]);
        }
      });
      return out;
    }"""))
    b.close()
