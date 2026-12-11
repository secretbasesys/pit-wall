import sys, os
sys.path.insert(0, '/workspace/work/pit-wall/tools')
import pw as PW
from pw import sync_playwright, CHROME, URL, open_game
exec(open('/workspace/work/pit-wall/tools/v16_shots.py').read().split("def shot(")[0].split("from pw import *")[1])
FLAGS = ["--no-sandbox","--disable-gpu","--disable-dev-shm-usage","--mute-audio","--single-process",
         "--disable-accelerated-2d-canvas","--run-all-compositor-stages-before-draw","--disable-checker-imaging"]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=FLAGS)
    ctx = b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, has_touch=True, is_mobile=True)
    pg = ctx.new_page()
    open_game(pg); pg.wait_for_timeout(300)
    print(pg.evaluate(START))
    pg.wait_for_timeout(700)
    pg.screenshot(path='/workspace/work/pit-wall/final/_flag_start.png')
    b.close()
