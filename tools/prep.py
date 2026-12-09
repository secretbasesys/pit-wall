#!/usr/bin/env python3
"""Chroma-key magenta -> transparent, crop, resize, save webp for pit-wall."""
import os
from PIL import Image

ROOT = "/workspace/work/pit-wall"
RAW = os.path.join(ROOT, "assets_raw")
OUT = os.path.join(ROOT, "assets")
os.makedirs(OUT, exist_ok=True)

CAR_NAMES = ["car_cigar", "car_wedge", "car_sedan", "car_coupe", "car_junior", "car_stock"]
PORTRAITS = ["dr_veteran", "dr_prodigy", "dr_rainmaster", "dr_smooth", "dr_aggressive",
             "dr_aristocrat", "dr_mechanic", "dr_champion", "dr_woman", "dr_bigsmile",
             "dr_nervous", "dr_scar"]
ICONS = ["ic_engine", "ic_tyre", "ic_wing", "ic_chassis", "ic_fuel", "ic_wrench",
         "ic_radio", "ic_trophy", "ic_sponsor", "ic_flag", "ic_helmet", "ic_stopwatch"]
BGS = ["title", "bg_bay", "bg_canyon", "bg_city", "bg_dunes", "bg_harbor",
       "bg_snow", "bg_lake", "bg_mine", "bg_airstrip", "bg_ridge"]


def is_bg(r, g, b):
    return r > 135 and b > 135 and g < 125 and (r - g) > 65 and (b - g) > 65


def chroma(im, despill=True):
    im = im.convert("RGBA")
    px = im.load()
    w, h = im.size
    seen = bytearray(w * h)
    stack = []
    for x in range(w):
        stack.append((x, 0)); stack.append((x, h - 1))
    for y in range(h):
        stack.append((0, y)); stack.append((w - 1, y))
    while stack:
        x, y = stack.pop()
        if x < 0 or y < 0 or x >= w or y >= h:
            continue
        i = y * w + x
        if seen[i]:
            continue
        r, g, b, a = px[x, y]
        if not is_bg(r, g, b):
            continue
        seen[i] = 1
        px[x, y] = (r, g, b, 0)
        stack.append((x + 1, y)); stack.append((x - 1, y))
        stack.append((x, y + 1)); stack.append((x, y - 1))
    if despill:
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                if a and is_bg(r, g, b):
                    px[x, y] = (255, 255, 255, 0)
    return im


def content_box(im, thresh=8):
    a = im.split()[-1]
    bb = a.point(lambda v: 255 if v > thresh else 0).getbbox()
    return bb


def prep_alpha(name, max_w, max_h, q=88):
    im = chroma(Image.open(os.path.join(RAW, name + ".png")))
    bb = content_box(im)
    if bb:
        im = im.crop(bb)
    im.thumbnail((max_w, max_h), Image.LANCZOS)
    out = os.path.join(OUT, name + ".webp")
    im.save(out, "WEBP", quality=q, method=6)
    return out, im.size


def prep_bg(name, w=760, q=72):
    if name == "title":
        w = 900
    im = Image.open(os.path.join(RAW, name + ".png")).convert("RGB")
    h = round(im.size[1] * w / im.size[0])
    im = im.resize((w, h), Image.LANCZOS)
    out = os.path.join(OUT, name + ".webp")
    im.save(out, "WEBP", quality=q, method=6)
    return out, im.size


total = 0
for n in CAR_NAMES:
    p, s = prep_alpha(n, 260, 120, 90)
    total += os.path.getsize(p)
    print("car", n, s, os.path.getsize(p) // 1024, "KB")
for n in PORTRAITS:
    im = Image.open(os.path.join(RAW, n + ".png"))
    # dr_aggressive has a car in the lower-left corner: crop to the head area first
    if n == "dr_aggressive":
        w, h = im.size
        im = im.crop((int(w * 0.20), 0, w, int(h * 0.80)))
        im.save(os.path.join(RAW, "_tmp.png"))
        im2 = Image.open(os.path.join(RAW, "_tmp.png"))
        im2.save(os.path.join(RAW, n + "_c.png"))
        os.replace(os.path.join(RAW, n + "_c.png"), os.path.join(RAW, n + ".png"))
    p, s = prep_alpha(n, 300, 300, 86)
    total += os.path.getsize(p)
    print("port", n, s, os.path.getsize(p) // 1024, "KB")
for n in ICONS:
    p, s = prep_alpha(n, 128, 128, 88)
    total += os.path.getsize(p)
    print("icon", n, s, os.path.getsize(p) // 1024, "KB")
for n in BGS:
    p, s = prep_bg(n)
    total += os.path.getsize(p)
    print("bg", n, s, os.path.getsize(p) // 1024, "KB")
print("TOTAL", round(total / 1024 / 1024, 2), "MB")
