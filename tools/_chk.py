import sys
sys.path.insert(0, '/workspace/work/pit-wall/tools')
from pw import *
exec(open('/workspace/work/pit-wall/tools/v16_shots.py').read().split("with sync_playwright()")[0])
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 2)
    open_game(pg); pg.wait_for_timeout(300)
    pg.evaluate(BASE); pg.wait_for_timeout(300)
    print(pg.evaluate(SCALE))
    pg.wait_for_timeout(100)
    print(pg.evaluate("()=>({banner: APP.race.banner, pops: APP.race.pops.length, phase: APP.race.phase, playerS: Math.round(APP.race.player.s)})"))
    b.close()
