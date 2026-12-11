import sys
sys.path.insert(0, '/workspace/work/pit-wall/tools')
from pw import *
ROOT='/workspace/work/pit-wall'
with sync_playwright() as p:
    b, pg = launch(p, 780, 1688, 3)
    open_game(pg); pg.wait_for_timeout(300)
    pg.evaluate(open('/workspace/work/pit-wall/tools/_zoomjs.js').read())
    pg.wait_for_timeout(600)
    box = pg.evaluate("()=>{const r=document.getElementById('map').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};}")
    # crop the pack region: right-middle area
    pg.screenshot(path=ROOT+'/final/_zoom_pack.png',
                  clip={'x':box['x']+box['w']*0.52,'y':box['y']+box['h']*0.30,'width':box['w']*0.46,'height':box['h']*0.34})
    b.close()
