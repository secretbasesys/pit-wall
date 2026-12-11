import sys
sys.path.insert(0, '/workspace/work/pit-wall/tools')
from pw import *
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 2)
    pg.goto(URL, wait_until='commit', timeout=15000)
    pg.wait_for_timeout(1500)
    print(pg.evaluate("() => ({nearB: document.documentElement.innerHTML.includes('nearB'), badge8: document.documentElement.innerHTML.includes('by - 5, bw, 8')})"))
    b.close()
