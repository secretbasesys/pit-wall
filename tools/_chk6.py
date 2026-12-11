import sys, time
sys.path.insert(0, '/workspace/work/pit-wall/tools')
from pw import *
exec(open('/workspace/work/pit-wall/tools/v16_shots.py').read().split("with sync_playwright()")[0])
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 2)
    open_game(pg); pg.wait_for_timeout(300)
    pg.evaluate(BASE); pg.wait_for_timeout(300)
    pg.evaluate(SCALE)
    pg.set_viewport_size({'width': 391, 'height': 844})
    pg.wait_for_timeout(250)
    pg.set_viewport_size({'width': 390, 'height': 844})
    pg.wait_for_timeout(400)
    n = '/workspace/work/pit-wall/final/_rs_%d.png' % int(time.time())
    pg.screenshot(path=n); print(n)
    b.close()
