#!/usr/bin/env python3
"""Author + validate the 10 circuits. Renders a contact sheet for eyeballing."""
import math, json
from PIL import Image, ImageDraw

# control points in a 0..1000 x 0..700 box, closed loop, clockwise
SPEC = {
 "bay": dict(name="코발트 베이", pts=[
    (90,470),(95,300),(150,180),(300,110),(500,100),(700,130),(860,220),(915,360),
    (855,480),(700,545),(540,548),(400,500),(330,420),(250,380),(190,430)]),
 "canyon": dict(name="붉은 협곡", pts=[
    (120,420),(150,250),(300,160),(520,140),(720,180),(870,300),(890,450),
    (800,560),(600,600),(420,590),(300,540),(250,470)]),
 "city": dict(name="성벽의 도시", pts=[
    (140,520),(140,360),(230,300),(230,200),(380,180),(380,300),(500,300),
    (500,170),(660,170),(660,320),(790,320),(790,480),(640,520),(480,510),(320,540)]),
 "dunes": dict(name="모래 언덕", pts=[
    (110,480),(130,320),(230,210),(400,150),(560,190),(650,120),(800,150),
    (890,280),(850,420),(720,470),(640,540),(480,580),(320,560),(200,560)]),
 "harbor": dict(name="야간 항구", pts=[
    (90,400),(120,250),(280,180),(460,190),(560,260),(690,200),(850,210),(900,340),
    (840,450),(700,470),(640,390),(520,400),(470,500),(330,540),(180,500)]),
 "snow": dict(name="설원 고개", pts=[
    (120,500),(110,300),(210,170),(400,120),(600,140),(780,200),(880,320),(860,470),
    (740,560),(560,580),(380,560),(240,580)]),
 "lake": dict(name="호수의 고리", pts=[
    (80,380),(100,220),(260,130),(480,110),(700,120),(880,190),(930,340),(880,480),
    (720,560),(500,600),(300,590),(160,520)]),
 "mine": dict(name="폐광 트랙", pts=[
    (130,430),(140,280),(280,200),(280,110),(430,120),(430,230),(560,230),(560,120),
    (720,140),(760,280),(870,300),(870,460),(720,520),(560,500),(430,540),(280,520)]),
 "airstrip": dict(name="활주로", pts=[
    (100,520),(100,180),(250,160),(250,520),(480,540),(700,520),(700,160),(850,150),
    (850,540),(650,600),(400,600),(220,600)]),
 "ridge": dict(name="끝없는 능선", pts=[
    (90,420),(110,260),(240,170),(240,90),(400,110),(420,220),(560,190),(620,90),
    (790,130),(820,260),(930,330),(900,480),(760,540),(640,470),(500,540),(350,570),(190,540)]),
}

def catmull(pts, n=24):
    """closed Catmull-Rom sampling"""
    P = pts
    m = len(P)
    out = []
    for i in range(m):
        p0 = P[(i - 1) % m]; p1 = P[i]; p2 = P[(i + 1) % m]; p3 = P[(i + 2) % m]
        for k in range(n):
            t = k / n
            t2 = t * t; t3 = t2 * t
            x = 0.5 * ((2*p1[0]) + (-p0[0]+p2[0])*t + (2*p0[0]-5*p1[0]+4*p2[0]-p3[0])*t2 + (-p0[0]+3*p1[0]-3*p2[0]+p3[0])*t3)
            y = 0.5 * ((2*p1[1]) + (-p0[1]+p2[1])*t + (2*p0[1]-5*p1[1]+4*p2[1]-p3[1])*t2 + (-p0[1]+3*p1[1]-3*p2[1]+p3[1])*t3)
            out.append((x, y))
    return out

def resample(poly, step):
    """uniform arc-length resample of a closed polyline"""
    m = len(poly)
    segs = []
    total = 0.0
    for i in range(m):
        a = poly[i]; b = poly[(i + 1) % m]
        d = math.hypot(b[0]-a[0], b[1]-a[1])
        segs.append((a, b, d, total))
        total += d
    out = []
    n = max(24, int(total / step))
    j = 0
    for i in range(n):
        target = total * i / n
        while j < len(segs) - 1 and segs[j][3] + segs[j][2] < target:
            j += 1
        a, b, d, s0 = segs[j]
        t = (target - s0) / d if d > 1e-9 else 0
        out.append((a[0] + (b[0]-a[0])*t, a[1] + (b[1]-a[1])*t))
    return out, total

def curvature(poly, scale):
    """per-point curvature in 1/m using circumscribed circle of neighbours"""
    n = len(poly)
    ks = []
    for i in range(n):
        a = poly[(i - 2) % n]; b = poly[i]; c = poly[(i + 2) % n]
        ax, ay = a; bx, by = b; cx, cy = c
        area = abs((bx-ax)*(cy-ay) - (cx-ax)*(by-ay)) / 2
        la = math.hypot(bx-ax, by-ay); lb = math.hypot(cx-bx, cy-by); lc = math.hypot(cx-ax, cy-ay)
        den = la*lb*lc
        k = (4*area/den) if den > 1e-9 else 0
        ks.append(k / scale)   # scale = metres per coordinate unit
    return ks

def self_intersects(poly):
    n = len(poly)
    def seg(a, b, c, d):
        def cr(o, p, q):
            return (p[0]-o[0])*(q[1]-o[1]) - (p[1]-o[1])*(q[0]-o[0])
        d1 = cr(c, d, a); d2 = cr(c, d, b); d3 = cr(a, b, c); d4 = cr(a, b, d)
        return ((d1 > 0) != (d2 > 0)) and ((d3 > 0) != (d4 > 0))
    for i in range(0, n, 2):
        for j in range(i + 4, n, 2):
            if i == 0 and j >= n - 2:
                continue
            if seg(poly[i], poly[(i+1) % n], poly[j], poly[(j+1) % n]):
                return (i, j)
    return None

W, H = 340, 250
sheet = Image.new("RGB", (W*5, H*2), (239, 230, 210))
dr = ImageDraw.Draw(sheet)
report = {}
for idx, (k, t) in enumerate(SPEC.items()):
    poly = catmull(t["pts"], 20)
    rs, total = resample(poly, 2.0)
    scale = 3200.0 / total          # metres per unit
    ks = curvature(rs, scale)
    straight = sum(1 for x in ks if x < 0.0025) / len(ks)
    tight = sum(1 for x in ks if x > 0.012) / len(ks)
    si = self_intersects(rs)
    report[k] = dict(name=t["name"], perim_units=round(total, 1), straights=round(straight, 3),
                     tight=round(tight, 3), selfint=si, minR=round(1/max(ks), 1))
    ox, oy = (idx % 5) * W, (idx // 5) * H
    # fit into cell
    xs = [p[0] for p in rs]; ys = [p[1] for p in rs]
    minx, maxx, miny, maxy = min(xs), max(xs), min(ys), max(ys)
    sc = min((W-30)/(maxx-minx), (H-40)/(maxy-miny))
    def tf(p):
        return (ox + 15 + (p[0]-minx)*sc, oy + 28 + (p[1]-miny)*sc)
    pts = [tf(p) for p in rs]
    dr.line(pts + [pts[0]], fill=(27, 23, 18), width=7, joint="curve")
    dr.line(pts + [pts[0]], fill=(239, 230, 210), width=3, joint="curve")
    # start line
    dr.ellipse([pts[0][0]-4, pts[0][1]-4, pts[0][0]+4, pts[0][1]+4], fill=(207, 58, 43))
    dr.text((ox + 8, oy + 6), t["name"], fill=(27, 23, 18))
    dr.text((ox + 8, oy + H - 16), f"str {straight*100:.0f}% tight {tight*100:.0f}% R{1/max(ks):.0f}", fill=(60, 90, 100))
sheet.save("/workspace/work/pit-wall/tools/_tracks.png")
print(json.dumps(report, ensure_ascii=False, indent=1))
