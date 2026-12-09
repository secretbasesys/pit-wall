#!/usr/bin/env python3
"""Circuits from a corner polygon + per-corner fillet radii. Exact, closes by construction."""
import math, json
from PIL import Image, ImageDraw

def fillet(pts, radii, step=2.0):
    """Closed polygon -> rounded polyline with per-vertex radius."""
    n = len(pts)
    out = []
    for i in range(n):
        p = pts[i]; a = pts[(i-1) % n]; b = pts[(i+1) % n]
        R = radii[i]
        v1 = (p[0]-a[0], p[1]-a[1]); v2 = (b[0]-p[0], b[1]-p[1])
        l1 = math.hypot(*v1); l2 = math.hypot(*v2)
        u1 = (v1[0]/l1, v1[1]/l1); u2 = (v2[0]/l2, v2[1]/l2)
        dot = max(-1, min(1, u1[0]*u2[0] + u1[1]*u2[1]))
        turn = math.acos(dot)          # interior turn angle 0..pi
        if turn < 1e-4:
            out.append(p); continue
        t = R * math.tan(turn/2)
        t = min(t, l1*0.48, l2*0.48)
        Rr = t / math.tan(turn/2)
        c1 = (p[0]-u1[0]*t, p[1]-u1[1]*t)
        c2 = (p[0]+u2[0]*t, p[1]+u2[1]*t)
        # arc centre
        cross = u1[0]*u2[1]-u1[1]*u2[0]
        sgn = 1 if cross > 0 else -1
        nrm = (-u1[1]*sgn, u1[0]*sgn)
        cx = c1[0]+nrm[0]*Rr; cy = c1[1]+nrm[1]*Rr
        a0 = math.atan2(c1[1]-cy, c1[0]-cx)
        a1 = math.atan2(c2[1]-cy, c2[0]-cx)
        da = a1-a0
        while da > math.pi: da -= 2*math.pi
        while da < -math.pi: da += 2*math.pi
        seg = abs(da)*Rr
        m = max(2, int(seg/step))
        for k in range(m+1):
            ang = a0+da*k/m
            out.append((cx+math.cos(ang)*Rr, cy+math.sin(ang)*Rr))
    return out

def resample_closed(poly, step=2.0):
    m = len(poly); segs = []; total = 0.0
    for i in range(m):
        a = poly[i]; b = poly[(i+1) % m]
        d = math.hypot(b[0]-a[0], b[1]-a[1]); segs.append((a, b, d, total)); total += d
    out = []; n = max(32, int(total/step)); j = 0
    for i in range(n):
        target = total*i/n
        while j < len(segs)-1 and segs[j][3]+segs[j][2] < target: j += 1
        a, b, d, s0 = segs[j]; t = (target-s0)/d if d > 1e-9 else 0
        out.append((a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t))
    return out, total

def curvature(poly, scale):
    n = len(poly); ks = []
    for i in range(n):
        a = poly[(i-3) % n]; b = poly[i]; c = poly[(i+3) % n]
        area = abs((b[0]-a[0])*(c[1]-a[1]) - (c[0]-a[0])*(b[1]-a[1]))/2
        la = math.hypot(b[0]-a[0], b[1]-a[1]); lb = math.hypot(c[0]-b[0], c[1]-b[1]); lc = math.hypot(c[0]-a[0], c[1]-a[1])
        den = la*lb*lc
        ks.append((4*area/den)/scale if den > 1e-9 else 0)
    return ks

def selfint(poly, stride=2):
    n = len(poly)
    def cr(o, p, q): return (p[0]-o[0])*(q[1]-o[1]) - (p[1]-o[1])*(q[0]-o[0])
    def seg(a, b, c, d):
        d1, d2, d3, d4 = cr(c, d, a), cr(c, d, b), cr(a, b, c), cr(a, b, d)
        return ((d1 > 0) != (d2 > 0)) and ((d3 > 0) != (d4 > 0))
    for i in range(0, n, stride):
        for j in range(i+stride*2, n, stride):
            if i == 0 and j >= n-stride*2: continue
            if seg(poly[i], poly[(i+stride) % n], poly[j], poly[(j+stride) % n]): return (i, j)
    return None

SPEC = {
 "bay": dict(name="코발트 베이", pts=[(80,600),(700,600),(850,570),(910,480),(880,390),(760,350),(600,330),(470,270),(380,180),(240,170),(120,250),(80,400)],
             rad=[55,50,170,60,50,220,260,70,45,55,60,70]),
 "canyon": dict(name="붉은 협곡", pts=[(90,600),(660,620),(730,560),(730,450),(580,440),(540,300),(590,190),(520,110),(400,140),(390,300),(310,380),(170,350),(95,440),(85,530)],
             rad=[40,50,40,40,35,50,60,60,60,45,60,70,80,60]),
 "city": dict(name="성벽의 도시", pts=[(120,620),(420,620),(420,430),(300,430),(300,300),(470,300),(470,470),(620,470),(620,270),(760,270),(760,470),(880,470),(880,600),(700,640),(300,640)],
             rad=[26,26,26,26,26,26,26,26,26,26,26,26,26,26,26]),
 "dunes": dict(name="모래 언덕", pts=[(500,105),(597,247),(785,281),(657,403),(676,566),(500,500),(324,566),(343,403),(215,281),(403,247)],
             rad=[80,34,90,34,90,34,90,34,90,34]),
 "harbor": dict(name="야간 항구", pts=[(80,600),(560,600),(560,470),(700,470),(700,600),(900,600),(900,300),(80,300)],
             rad=[45,35,35,35,35,45,50,50]),
 "snow": dict(name="설원 고개", pts=[(120,520),(300,620),(600,610),(800,480),(890,330),(820,205),(620,170),(400,205),(230,300),(130,400)],
             rad=[220,240,260,240,220,260,240,260,240,220]),
 "lake": dict(name="호수의 고리", pts=[(120,610),(880,600),(815,300),(500,150),(180,215)],
             rad=[70,110,130,150,120]),
 "mine": dict(name="폐광 트랙", pts=[(120,560),(360,560),(360,420),(470,420),(470,300),(340,300),(340,180),(600,180),(600,300),(700,300),(700,180),(860,180),(880,320),(860,460),(740,520),(560,470),(400,540),(240,600)],
             rad=[26,24,24,24,24,24,26,26,26,24,26,26,60,50,26,30,40,40]),
 "airstrip": dict(name="활주로", pts=[(90,600),(830,600),(900,540),(830,470),(770,530),(700,470),(180,470),(110,400),(180,330),(760,330),(830,270),(890,210),(160,200),(90,270)],
             rad=[30,40,40,40,40,40,40,40,40,40,40,40,40,40]),
 "ridge": dict(name="끝없는 능선", pts=[(80,600),(280,560),(380,620),(500,540),(620,620),(760,540),(900,600),(960,470),(880,370),(720,420),(600,320),(480,400),(360,300),(220,380),(100,420)],
             rad=[60,50,50,45,50,50,60,90,60,50,50,50,50,60,70]),
}

W, H = 380, 270
sheet = Image.new("RGB", (W*5, H*2), (239, 230, 210))
dr = ImageDraw.Draw(sheet)
report = {}
for idx, (k, t) in enumerate(SPEC.items()):
    pl = fillet(t["pts"], t["rad"])
    rs, total = resample_closed(pl, 2.0)
    scale = 3300.0/total
    ks = curvature(rs, scale)
    straight = sum(1 for x in ks if x < 0.0022)/len(ks)
    tight = sum(1 for x in ks if x > 0.014)/len(ks)
    si = selfint(rs)
    report[k] = dict(name=t["name"], len_m=3300, straights=round(straight, 3), tight=round(tight, 3),
                     selfint=si, minR=round(1/max(ks), 1), avgR=round(1/(sum(ks)/len(ks)), 1))
    ox, oy = (idx % 5)*W, (idx//5)*H
    xs = [p[0] for p in rs]; ys = [p[1] for p in rs]
    minx, maxx, miny, maxy = min(xs), max(xs), min(ys), max(ys)
    sc = min((W-32)/(maxx-minx), (H-44)/(maxy-miny))
    tf = lambda p: (ox+16+(p[0]-minx)*sc, oy+30+(p[1]-miny)*sc)
    pts = [tf(p) for p in rs]
    dr.line(pts+[pts[0]], fill=(27, 23, 18), width=8, joint="curve")
    dr.line(pts+[pts[0]], fill=(239, 230, 210), width=3, joint="curve")
    dr.ellipse([pts[0][0]-5, pts[0][1]-5, pts[0][0]+5, pts[0][1]+5], fill=(207, 58, 43))
    dr.text((ox+8, oy+6), t["name"], fill=(27, 23, 18))
    dr.text((ox+8, oy+H-16), f"str {straight*100:.0f}% tight {tight*100:.0f}% R{1/max(ks):.0f}", fill=(60, 90, 100))
sheet.save("/workspace/work/pit-wall/tools/_tracks.png")
print(json.dumps(report, ensure_ascii=False))
