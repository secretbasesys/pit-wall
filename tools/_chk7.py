import sys
sys.path.insert(0, '/workspace/work/pit-wall/tools')
from pw import *
exec(open('/workspace/work/pit-wall/tools/v16_shots.py').read().split("with sync_playwright()")[0])
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 2)
    open_game(pg); pg.wait_for_timeout(300)
    pg.evaluate(BASE); pg.wait_for_timeout(300)
    pg.evaluate(SCALE); pg.wait_for_timeout(400)
    pg.evaluate("document.getElementById('map').style.display='none'")
    pg.wait_for_timeout(400)
    pg.screenshot(path='/workspace/work/pit-wall/final/_nomap.png')
    print(pg.evaluate("()=>{const c=document.getElementById('map'); const cs=getComputedStyle(c); return [cs.position, cs.zIndex, cs.opacity];}"))
    b.close()
