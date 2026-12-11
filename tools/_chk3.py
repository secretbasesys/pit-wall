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
      const hits = [];
      document.querySelectorAll('*').forEach(el => {
        if (el.children.length === 0 && (el.textContent||'').includes('FASTEST')) {
          const r = el.getBoundingClientRect();
          hits.push([el.tagName, el.className, Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]);
        }
      });
      const cv = document.getElementById('map').getBoundingClientRect();
      return {hits, map:[cv.x,cv.y,cv.width,cv.height], banner: APP.race.banner, chip: document.getElementById('hintChip').textContent};
    }"""))
    b.close()
