#!/usr/bin/env python3
"""Compose the arcade-hub thumbnail (960x540) from the title art + a race frame."""
import sys, os, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw import *
from PIL import Image, ImageDraw

ts = int(time.time())
shot_dir = ROOT + "/shots"
race_png = shot_dir + f"/thumb_src_{ts}.png"
title_png = shot_dir + f"/thumb_title_{ts}.png"

with sync_playwright() as p:
    b, pg = launch(p, 390, 844, 3)
    open_game(pg); pg.wait_for_timeout(500)
    pg.screenshot(path=title_png)
    pg.click("[data-act='new']"); pg.wait_for_timeout(300)
    pg.click("[data-act='season-go']"); pg.wait_for_timeout(400)
    pg.click("[data-act='race-start']"); pg.wait_for_timeout(4500)
    # let it run a while at 2x for a busy frame
    pg.click("[data-act='speed'][data-val='2']")
    pg.wait_for_timeout(12000)
    pg.screenshot(path=race_png)
    b.close()

W, H = 960, 540
paper = (239, 230, 210)
ink = (27, 23, 18)
red = (207, 58, 43)
canvas = Image.new("RGB", (W, H), paper)
d = ImageDraw.Draw(canvas)

# left: title poster crop (keep the headline + car)
t = Image.open(title_png).convert("RGB")
tw = 350
th = int(t.height * tw / t.width)
t = t.resize((tw, th), Image.LANCZOS)
crop = t.crop((0, 0, tw, min(th, H)))
canvas.paste(crop, (0, 0))

# right: race frame
r = Image.open(race_png).convert("RGB")
rw = W - tw - 12
rh = int(r.height * rw / r.width)
r2 = r.resize((rw, rh), Image.LANCZOS)
crop2 = r2.crop((0, 40, rw, 40 + H))
canvas.paste(crop2, (tw + 12, 0))

# ink frame + red divider
d.rectangle([tw + 4, 0, tw + 11, H], fill=red)
d.rectangle([0, 0, W - 1, H - 1], outline=ink, width=5)

# kicker block
d.rectangle([18, H - 96, 330, H - 20], fill=(239, 230, 210), outline=ink, width=3)
d.rectangle([18, H - 96, 24, H - 20], fill=red)
from PIL import ImageFont
font_path = "/workspace/work/crash-ring/src/bhs.ttf"
try:
    f1 = ImageFont.truetype(font_path, 40)
    f2 = ImageFont.truetype(font_path, 17)
except Exception:
    f1 = f2 = ImageFont.load_default()
d.text((36, H - 92), "피트 월", font=f1, fill=ink)
d.text((36, H - 46), "PIT WALL · 관전형 레이싱 로그라이크", font=f2, fill=(70, 60, 46))

out = "/workspace/work/arcade-hub/thumbs/pit-wall.webp"
canvas.save(out, "WEBP", quality=86, method=6)
print("thumb", out, os.path.getsize(out) // 1024, "KB")
