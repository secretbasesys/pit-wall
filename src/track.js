/* ============ track geometry + lap physics ============ */
'use strict';

const GEO = { G: 9.81, ACCEL: 10.5, BRAKE: 25.0 };

function fillet(pts, radii) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    const R = radii[i];
    const v1x = p[0] - a[0], v1y = p[1] - a[1], v2x = b[0] - p[0], v2y = b[1] - p[1];
    const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
    const u1x = v1x / l1, u1y = v1y / l1, u2x = v2x / l2, u2y = v2y / l2;
    let dot = Math.max(-1, Math.min(1, u1x * u2x + u1y * u2y));
    const turn = Math.acos(dot);
    if (turn < 1e-4) { out.push(p); continue; }
    let t = R * Math.tan(turn / 2);
    t = Math.min(t, l1 * 0.48, l2 * 0.48);
    const Rr = t / Math.tan(turn / 2);
    const c1x = p[0] - u1x * t, c1y = p[1] - u1y * t;
    const c2x = p[0] + u2x * t, c2y = p[1] + u2y * t;
    const cross = u1x * u2y - u1y * u2x;
    const sgn = cross > 0 ? 1 : -1;
    const nx = -u1y * sgn, ny = u1x * sgn;
    const cx = c1x + nx * Rr, cy = c1y + ny * Rr;
    let a0 = Math.atan2(c1y - cy, c1x - cx);
    let a1 = Math.atan2(c2y - cy, c2x - cx);
    let da = a1 - a0;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    const seg = Math.abs(da) * Rr;
    const m = Math.max(2, Math.round(seg / 1.5));
    for (let k = 0; k <= m; k++) {
      const ang = a0 + da * k / m;
      out.push([cx + Math.cos(ang) * Rr, cy + Math.sin(ang) * Rr]);
    }
  }
  return out;
}

function resample(poly, step) {
  const m = poly.length, segs = [];
  let total = 0;
  for (let i = 0; i < m; i++) {
    const a = poly[i], b = poly[(i + 1) % m];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    segs.push([a, b, d, total]); total += d;
  }
  const n = Math.max(64, Math.round(total / step));
  const out = []; let j = 0;
  for (let i = 0; i < n; i++) {
    const target = total * i / n;
    while (j < segs.length - 1 && segs[j][3] + segs[j][2] < target) j++;
    const [a, b, d, s0] = segs[j];
    const t = d > 1e-9 ? (target - s0) / d : 0;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return { pts: out, total };
}

const TCACHE = {};

/* how long the pit lane is, and so where a car rejoins after a stop. The
   sim and the drawing read the same numbers, so the car never jumps between
   the lane and the road. */
function pitLaneSpec(T) {
  /* a short lead-in before the line and a proper exit run after it, so the
     lane always sits along the main straight rather than looping a corner */
  const entry = Math.min(28, Math.max(12, T.len * 0.006));
  const exit = Math.min(250, Math.max(150, T.len * 0.055));
  return { entry, exit, total: entry + exit };
}

function buildTrack(def) {
  if (TCACHE[def.id]) return TCACHE[def.id];
  const poly = fillet(def.pts, def.rad);
  const { pts, total } = resample(poly, 1.2);
  const scale = def.len / total;
  const n = pts.length;
  const x = new Float32Array(n), y = new Float32Array(n);
  let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
  for (let i = 0; i < n; i++) {
    x[i] = pts[i][0] * scale; y[i] = pts[i][1] * scale;
    if (x[i] < minx) minx = x[i]; if (x[i] > maxx) maxx = x[i];
    if (y[i] < miny) miny = y[i]; if (y[i] > maxy) maxy = y[i];
  }
  const ds = def.len / n;
  // curvature (1/m) from circumscribed circle, smoothed
  const kraw = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = (i - 3 + n) % n, b = i, c = (i + 3) % n;
    const ax = x[a], ay = y[a], bx = x[b], by = y[b], cx = x[c], cy = y[c];
    const area = Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / 2;
    const la = Math.hypot(bx - ax, by - ay), lb = Math.hypot(cx - bx, cy - by), lc = Math.hypot(cx - ax, cy - ay);
    const den = la * lb * lc;
    kraw[i] = den > 1e-9 ? (4 * area / den) : 0;
  }
  const k = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = -3; j <= 3; j++) s += kraw[(i + j + n) % n];
    k[i] = Math.max(0, s / 7);
  }
  // corner speed basis: v = sqrt(mu * G / k)  ->  store sqrt(G/k)
  const vbase = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const kk = Math.max(k[i], 1e-4);
    vbase[i] = Math.min(95, Math.sqrt(GEO.G / kk));
  }
  const hx = new Float32Array(n), hy = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = (i - 2 + n) % n, b = (i + 2) % n;
    const dx = x[b] - x[a], dy = y[b] - y[a], l = Math.hypot(dx, dy) || 1;
    hx[i] = dx / l; hy[i] = dy / l;
  }
  // how much of the lap is full throttle — drives the setup screen's
  // straight/corner read-out and the aero choice
  const ft = new Float32Array(n);
  for (let i = 0; i < n; i++) ft[i] = Math.min(vbase[i], 62);
  for (let pass = 0; pass < 2; pass++) for (let i = n - 1; i >= 0; i--) {
    const nx = ft[(i + 1) % n];
    const allow = Math.sqrt(nx * nx + 2 * GEO.BRAKE * ds);
    if (allow < ft[i]) ft[i] = allow;
  }
  let straightLen = 0;
  for (let i = 0; i < n; i++) if (ft[i] > 0.9 * 62) straightLen += ds;
  /* ---- boost zones: the long full-throttle stretches ----
     painted as glow chevrons and worth a little extra in the slipstream, so a
     straight is somewhere a pass really can happen instead of a long wait */
  const isOn = new Uint8Array(n);
  for (let i = 0; i < n; i++) isOn[i] = ft[i] > 0.962 * 62 ? 1 : 0;
  let base = 0;
  while (base < n && isOn[base]) base++;
  const zones = [];
  let zs = -1;
  for (let k2 = 0; k2 <= n; k2++) {
    const on = k2 < n ? isOn[(base + k2) % n] : 0;
    if (on && zs < 0) zs = k2;
    else if (!on && zs >= 0) {
      const lenM = (k2 - zs) * ds;
      if (lenM >= 80) {
        const a = (base + zs) % n, b = (base + k2) % n;
        zones.push({ s0: a * ds, s1: b * ds, len: lenM });
      }
      zs = -1;
    }
  }
  /* only the longest few straights earn chevrons, so the paint stays a
     highlight instead of a hazard stripe */
  zones.sort((a2, b2) => b2.len - a2.len);
  const topZones = zones.slice(0, 3);
  const T = {
    def, n, ds, x, y, k, vbase, hx, hy, len: def.len,
    minx, maxx, miny, maxy,
    bboxW: maxx - minx, bboxH: maxy - miny,
    straightFrac: straightLen / Math.max(1, n * ds),
    zones: topZones
  };
  TCACHE[def.id] = T;
  return T;
}

/* is this distance inside a boost zone? (zones may wrap the start line) */
function zoneAt(T, s) {
  const z = T.zones;
  if (!z || !z.length) return null;
  s = ((s % T.len) + T.len) % T.len;
  for (let i = 0; i < z.length; i++) {
    const q = z[i];
    if (q.s1 > q.s0) { if (s >= q.s0 && s <= q.s1) return q; }
    else if (s >= q.s0 || s <= q.s1) return q;
  }
  return null;
}

function idxOf(T, s) {
  let i = Math.floor((s % T.len) / T.ds);
  if (i < 0) i += T.n;
  if (i >= T.n) i -= T.n;
  return i;
}

/* speed limit at distance s for a given grip coefficient */
function limitAt(T, s, mu, vmax) {
  const v = Math.sqrt(mu) * T.vbase[idxOf(T, s)];
  return v < vmax ? v : vmax;
}

/* full-lap speed profile integrator (used for par laps and previews) */
function lapTime(T, vmax, mu) {
  const n = T.n, ds = T.ds;
  const v = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const lim = Math.sqrt(mu) * T.vbase[i];
    v[i] = lim < vmax ? lim : vmax;
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let i = n - 1; i >= 0; i--) {
      const nx = v[(i + 1) % n];
      const allowed = Math.sqrt(nx * nx + 2 * GEO.BRAKE * ds);
      if (allowed < v[i]) v[i] = allowed;
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      const pv = v[(i - 1 + n) % n];
      const allowed = Math.sqrt(pv * pv + 2 * GEO.ACCEL * ds);
      if (allowed < v[i]) v[i] = allowed;
    }
  }
  let t = 0;
  for (let i = 0; i < n; i++) t += ds / Math.max(4, v[i]);
  return t;
}

/* canvas mapping helper */
function makeProjector(T, w, h, pad) {
  const sx = (w - pad * 2) / Math.max(1, T.bboxW);
  const sy = (h - pad * 2) / Math.max(1, T.bboxH);
  const sc = Math.min(sx, sy);
  const ox = (w - T.bboxW * sc) / 2 - T.minx * sc;
  const oy = (h - T.bboxH * sc) / 2 - T.miny * sc;
  return {
    sc, ox, oy,
    px: (wx) => wx * sc + ox,
    py: (wy) => wy * sc + oy
  };
}
