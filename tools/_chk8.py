import sys
sys.path.insert(0, '/workspace/work/pit-wall/tools')
from pw import *
exec(open('/workspace/work/pit-wall/tools/v16_shots.py').read().split("with sync_playwright()")[0])
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 2)
    open_game(pg); pg.wait_for_timeout(300)
    pg.evaluate(BASE); pg.wait_for_timeout(300)
    pg.evaluate(SCALE); pg.wait_for_timeout(400)
    print('screen', pg.evaluate("()=>[APP.screen, APP.freeze, APP.paused, !!APP.rafId, document.querySelectorAll('.screen.race').length]"))
    pg.evaluate("() => { APP.race.banner = null; const cv = document.getElementById('map'); drawRace(cv, APP.race, performance.now()/1000, APP.dpr||1); }")
    pg.wait_for_timeout(300)
    pg.screenshot(path='/workspace/work/pit-wall/final/_manual.png')
    b.close()
