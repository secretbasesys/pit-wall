import sys, time
sys.path.insert(0, '/workspace/work/pit-wall/tools')
from pw import *
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 2)
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    open_game(pg); pg.wait_for_timeout(400)
    # real play: new season -> setup -> race start, no freeze
    pg.evaluate("""() => { localStorage.clear(); loadMeta();
       newSeason({seed: 5501, chassis:'cigar', driver:'han', season:1});
       APP.run.tracks[0]='bay'; UI.screenSetup(); }""")
    pg.wait_for_timeout(400)
    pg.click('[data-act="race-start"]')
    pg.wait_for_timeout(4200)
    n = '/workspace/work/pit-wall/final/_live_%d.png' % int(time.time())
    pg.screenshot(path=n); print(n, errs[:3])
    pg.wait_for_timeout(3000)
    n2 = '/workspace/work/pit-wall/final/_live2_%d.png' % int(time.time())
    pg.screenshot(path=n2); print(n2)
    b.close()
