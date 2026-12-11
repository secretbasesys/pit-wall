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
      const el = document.elementFromPoint(300, 27);
      const maps = [...document.querySelectorAll('#map')].map(c => {
        const r = c.getBoundingClientRect();
        return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height), c.width, c.height];
      });
      return {at: el && el.tagName + '.' + el.className, maps, n: document.querySelectorAll('canvas').length,
              all: [...document.querySelectorAll('canvas')].map(c => { const r = c.getBoundingClientRect(); return [c.id, Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; })};
    }"""))
    b.close()
