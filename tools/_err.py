import sys
sys.path.insert(0, '/workspace/work/pit-wall/tools')
from pw import *
with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 2)
    errs = []
    pg.on('pageerror', lambda e: errs.append('page:' + str(e)[:400]))
    pg.on('console', lambda m: errs.append('con:' + m.text[:300]) if m.type == 'error' else None)
    try:
        pg.goto(URL, wait_until='commit', timeout=15000)
    except Exception as e:
        pass
    pg.wait_for_timeout(2500)
    print(errs)
    b.close()
