/* ============ canvas art ============ */
'use strict';

const ART = {
  imgs: {},                // key -> HTMLImageElement
  tint: {},                // key+color -> canvas
  paper: null,
  ready: false
};

function loadArt() {
  const src = window.PW_ASSETS || {};
  const keys = Object.keys(src);
  let left = keys.length;
  if (!left) { ART.ready = true; return; }
  keys.forEach(k => {
    const im = new Image();
    im.onload = im.onerror = () => { left--; if (left <= 0) ART.ready = true; };
    im.src = src[k];
    ART.imgs[k] = im;
  });
}

function tinted(key, color, wpx, hpx) {
  const im = ART.imgs[key];
  if (!im || !im.width) return null;
  const id = key + '|' + color + '|' + wpx;
  if (ART.tint[id]) return ART.tint[id];
  const c = document.createElement('canvas');
  c.width = wpx; c.height = hpx;
  const g = c.getContext('2d');
  const s = Math.min(wpx / im.width, hpx / im.height);
  const dw = im.width * s, dh = im.height * s;
  g.drawImage(im, (wpx - dw) / 2, (hpx - dh) / 2, dw, dh);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color;
  g.fillRect(0, 0, wpx, hpx);
  ART.tint[id] = c;
  return c;
}

/* paper sheet: grain + speckles, generated once */
function paperSheet(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(8, Math.round(w / 2)); c.height = Math.max(8, Math.round(h / 2));
  const g = c.getContext('2d');
  g.fillStyle = PAL.paper; g.fillRect(0, 0, c.width, c.height);
  // fibres
  const rnd = mulberry32(7771);
  g.globalAlpha = 0.06;
  for (let i = 0; i < 900; i++) {
    const x = rnd() * c.width, y = rnd() * c.height;
    g.fillStyle = rnd() < 0.5 ? '#8a7a5c' : '#fffdf4';
    g.fillRect(x, y, 1 + rnd() * 2, 1);
  }
  g.globalAlpha = 0.035;
  for (let i = 0; i < 60; i++) {
    g.fillStyle = '#7a6a4a';
    g.beginPath();
    g.ellipse(rnd() * c.width, rnd() * c.height, 6 + rnd() * 30, 2 + rnd() * 5, rnd() * 3.14, 0, 6.283);
    g.fill();
  }
  g.globalAlpha = 1;
  return c;
}

/* ---------- pit lane ----------
   a bypass drawn outside the start/finish straight: it peels off the racing
   line before the line, runs past a row of boxes and merges again after it.
   A car that stops is drawn on it (pitPose), so a pit stop is something you
   watch happen instead of a car that freezes on the road. */
const PIT_BOXES = 5;
const pitSmooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

function pitPose(pit, u) {
  const pts = pit.pts;
  const t = clamp(u, 0, 1) * (pts.length - 1);
  const i = Math.min(pts.length - 2, Math.max(0, Math.floor(t)));
  const f = t - i;
  const a = pts[i], b = pts[i + 1];
  let da = b.ang - a.ang;
  while (da > Math.PI) da -= Math.PI * 2;
  while (da < -Math.PI) da += Math.PI * 2;
  return { X: a.X + (b.X - a.X) * f, Y: a.Y + (b.Y - a.Y) * f, ang: a.ang + da * f,
    nx: a.nx + (b.nx - a.nx) * f, ny: a.ny + (b.ny - a.ny) * f };
}

/* the lane in canvas space for this size, plus its boxes and where the road
   meets it (u0 = the start line, u of each box).
   The lane follows the track but sits 2.3 road-widths off it; on a tight
   corner the offset is pulled in so the lane can never fold over itself. */
function pitGeom(T, p, rw) {  const spec = pitLaneSpec(T);
  const total = spec.total, entry = spec.entry, exit = spec.exit;
  const S = 64;
  const offW = (rw * 1.42) / p.sc;
  const cx = (T.minx + T.maxx) / 2, cy = (T.miny + T.maxy) / 2;
  const rampAt = (u) => pitSmooth(Math.min(1, u / 0.30, (1 - u) / 0.26));
  const offAt = (i) => Math.min(offW, 0.80 / Math.max(T.k[i], 1e-4));
  const sample = (u, sgn) => {
    const i = idxOf(T, -entry + total * u);
    const ramp = rampAt(u);
    const d = offAt(i) * ramp * sgn;
    return { i, ramp, d,
      wx: T.x[i] - T.hy[i] * d, wy: T.y[i] + T.hx[i] * d,
      nx: -T.hy[i] * sgn, ny: T.hx[i] * sgn };
  };
  const inWindow = (i) => {
    const s = (i * T.ds) % T.len;
    return s > T.len - entry * 0.99 || s < exit * 0.99;
  };
  /* which side leaves the most room: the pit lane must not cut across another
     part of the lap (city blocks, the mine's switchbacks) */
  let side = 1, bestScore = -1e9;
  for (const sgn of [1, -1]) {
    let clear = 1e9;
    for (let k = 6; k < S - 4; k += 2) {
      const q = sample(k / S, sgn);
      if (q.ramp <= 0.05) continue;
      for (let i = 0; i < T.n; i += 3) {
        if (inWindow(i)) continue;
        const dx = q.wx - T.x[i], dy = q.wy - T.y[i];
        const d = dx * dx + dy * dy;
        if (d < clear) clear = d;
      }
    }
    const mid = sample(0.5, sgn);
    const outward = Math.sign((mid.wx - cx) * mid.nx + (mid.wy - cy) * mid.ny) || 1;
    /* a lane on the inside of the loop stays inside the drawing and looks
       like a real pit lane; the other side is only used when the infield is
       blocked by another part of the lap */
    const inside = -outward;
    const score = Math.sqrt(Math.max(0, clear)) + (sgn === inside ? offW * 1.6 : 0);
    if (score > bestScore) { bestScore = score; side = sgn; }
  }
  const pts = [];
  for (let k = 0; k <= S; k++) {
    const u = k / S;
    const q = sample(u, side);
    pts.push({ X: p.px(q.wx), Y: p.py(q.wy), nx: q.nx, ny: q.ny, u, ramp: q.ramp });
  }
  /* a light smoothing pass so the lane arcs instead of tracing every kink */
  for (let pass = 0; pass < 2; pass++) {
    for (let k = 1; k < pts.length - 1; k++) {
      pts[k].X = (pts[k - 1].X + pts[k].X * 2 + pts[k + 1].X) / 4;
      pts[k].Y = (pts[k - 1].Y + pts[k].Y * 2 + pts[k + 1].Y) / 4;
    }
  }
  for (let k = 0; k <= S; k++) {
    const a = pts[Math.max(0, k - 1)], b = pts[Math.min(S, k + 1)];
    pts[k].ang = Math.atan2(b.Y - a.Y, b.X - a.X);
  }
  const u0 = entry / total;
  const boxes = [];
  for (let b = 0; b < PIT_BOXES; b++) {
    const u = Math.min(0.97, u0 + 0.10 + b * 0.105);
    const q = pitPose({ pts }, u);
    boxes.push({ u, X: q.X, Y: q.Y, ang: q.ang, nx: q.nx, ny: q.ny });
  }
  return { pts, boxes, u0, entry, exit, total, side, laneW: rw * 0.50 };
}

/* the envelope the map has to keep clear: the circuit plus its pit lane */
function mapEnvelope(T, p, pit, w, h) {
  let x0 = p.px(T.minx), x1 = p.px(T.maxx), y0 = p.py(T.miny), y1 = p.py(T.maxy);
  (pit.pts || []).forEach(q => {
    if (q.X < x0) x0 = q.X; if (q.X > x1) x1 = q.X;
    if (q.Y < y0) y0 = q.Y; if (q.Y > y1) y1 = q.Y;
  });
  return { x0: Math.max(0, x0), y0: Math.max(0, y0), x1: Math.min(w, x1), y1: Math.min(h, y1) };
}
/* the two largest free margins outside that envelope: where the wind lives */
function windBandsFor(env, w, h, gap) {
  const out = [];
  const add = (x0, y0, x1, y1) => {
    if (x1 - x0 < 8 || y1 - y0 < 8) return;
    out.push({ x0, y0, x1, y1 });
  };
  add(3, bannerBand(h) + 3, w - 3, env.y0 - gap);
  add(3, env.y1 + gap, w - 3, h - 3);
  add(3, 3, env.x0 - gap, h - 3);
  add(env.x1 + gap, 3, w - 3, h - 3);
  out.sort((a, b) => ((b.x1 - b.x0) * (b.y1 - b.y0)) - ((a.x1 - a.x0) * (a.y1 - a.y0)));
  /* a sliver of margin is not a wind lane: prefer bands at least 12 px thick,
     and fall back to the widest one when that is all the map can spare */
  const strong = out.filter(r => Math.min(r.x1 - r.x0, r.y1 - r.y0) >= 12);
  const pick = strong.length ? strong : out;
  pick.length = Math.min(2, pick.length);
  return pick;
}

/* static circuit layer (bg + road + kerbs + start line), cached per size */
const LAYER = {};
function trackLayer(T, w, h, dpr) {
  const key = T.def.id + '|' + w + '|' + h + '|' + dpr;
  if (LAYER[key]) return LAYER[key];
  const c = document.createElement('canvas');
  c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  /* the road is a little wider than it was, so the (now much smaller) cars
     have room to run three abreast and the circuit reads as a circuit */
  const rw0 = Math.max(10, Math.min(30, Math.min(w, h) * 0.064));
  const basePad = Math.max(13, Math.min(w, h) * 0.05) + rw0 * 0.62;
  /* build the pit lane first: if it would run off the canvas the track is
     drawn a little smaller until the whole lane and its boxes fit. v2.0 adds
     one more demand: leave a margin of at least 8 px outside the circuit
     and its pit lane, because the wind is drawn there and nowhere else.
     The step is small (4 px) so a packed map gives up as little scale as
     possible — one coarse step used to cost a quarter of the map. */
  const windGap0 = rw0 * 0.62 + 9;
  let pad = basePad;
  let p = makeProjector(T, w, h, pad);
  let pit = pitGeom(T, p, rw0);
  for (let k = 0; k < 24; k++) {
    const clipped = pit.pts.some(q => q.X < 2 || q.Y < 2 || q.X > w - 2 || q.Y > h - 2);
    const bands = windBandsFor(mapEnvelope(T, p, pit, w, h), w, h, windGap0);
    if (!clipped && bands.length) break;
    pad += clipped ? Math.max(5, rw0 * 0.55) : 4;
    p = makeProjector(T, w, h, pad);
    pit = pitGeom(T, p, rw0);
  }
  // paper
  if (!ART.paper) ART.paper = paperSheet(600, 600);
  g.fillStyle = PAL.paper; g.fillRect(0, 0, w, h);
  g.globalAlpha = 0.55;
  const pat = g.createPattern(ART.paper, 'repeat');
  g.fillStyle = pat; g.fillRect(0, 0, w, h);
  g.globalAlpha = 1;
  // background scene
  const bg = ART.imgs[T.def.bg];
  if (bg && bg.width) {
    const s = Math.max(w / bg.width, h / bg.height) * 1.06;
    const bw = bg.width * s, bh = bg.height * s;
    g.globalAlpha = 0.62;
    g.drawImage(bg, (w - bw) / 2, (h - bh) / 2, bw, bh);
    g.globalAlpha = 1;
    g.fillStyle = 'rgba(239,230,210,0.42)';
    g.fillRect(0, 0, w, h);
  }
  const rw = Math.max(10, Math.min(30, Math.min(w, h) * 0.064));
  /* the racing line as one path, reused every frame by the surface paint
     (heat, wet sheen) so the per-frame cost is a single stroke */
  const roadPath = new Path2D();
  for (let i = 0; i < T.n; i += 2) {
    const X = p.px(T.x[i]), Y = p.py(T.y[i]);
    if (i === 0) roadPath.moveTo(X, Y); else roadPath.lineTo(X, Y);
  }
  roadPath.closePath();
  // road: ink edge then paper surface
  const line = (lw, col) => {
    g.beginPath();
    for (let i = 0; i < T.n; i += 2) {
      const X = p.px(T.x[i]), Y = p.py(T.y[i]);
      if (i === 0) g.moveTo(X, Y); else g.lineTo(X, Y);
    }
    g.closePath();
    g.lineWidth = lw; g.strokeStyle = col; g.lineJoin = 'round'; g.lineCap = 'round';
    g.stroke();
  };
  line(rw + 4.5, PAL.ink);
  line(rw, '#f4ead2');
  // centre dashes
  g.save();
  g.beginPath();
  for (let i = 0; i < T.n; i += 2) {
    const X = p.px(T.x[i]), Y = p.py(T.y[i]);
    if (i === 0) g.moveTo(X, Y); else g.lineTo(X, Y);
  }
  g.closePath();
  g.lineWidth = 1.1; g.strokeStyle = 'rgba(27,23,18,0.22)'; g.setLineDash([3, 7]); g.stroke();
  g.setLineDash([]);
  g.restore();
  // kerbs on corners
  g.lineWidth = Math.max(1.6, rw * 0.22);
  for (let i = 0; i < T.n; i += 3) {
    if (T.k[i] < 0.009) continue;
    if ((i / 3 | 0) % 2) continue;
    const X = p.px(T.x[i]), Y = p.py(T.y[i]);
    const nx = -T.hy[i], ny = T.hx[i];
    g.strokeStyle = (i % 9 < 5) ? PAL.red2 : '#f4ead2';
    const d = rw / 2 * 0.94;
    g.beginPath();
    g.moveTo(X + nx * d, Y + ny * d); g.lineTo(X + nx * (d + rw * 0.24), Y + ny * (d + rw * 0.24));
    g.moveTo(X - nx * d, Y - ny * d); g.lineTo(X - nx * (d + rw * 0.24), Y - ny * (d + rw * 0.24));
    g.stroke();
  }
  /* ---- boost zones: neon strips painted down each long straight ----
     a pass on a straight is where the cheap thrill is, so the straight says
     so: a warm bed, two rails and a chevron lane that the frame loop keeps
     flowing (drawZoneFlow), so a boost zone reads as somewhere to be at speed */
  const zonePaints = [];
  if (T.zones && T.zones.length) {
    T.zones.forEach(q => {
      const path = new Path2D();
      const steps = clamp(Math.round(q.len * p.sc / 2.2), 2, 220);
      for (let k2 = 0; k2 <= steps; k2++) {
        const i = idxOf(T, q.s0 + q.len * k2 / steps);
        const X = p.px(T.x[i]), Y = p.py(T.y[i]);
        if (k2 === 0) path.moveTo(X, Y); else path.lineTo(X, Y);
      }
      zonePaints.push({ path, lenPx: Math.max(24, q.len * p.sc) });
      g.save();
      g.lineCap = 'butt';
      /* a soft glow under the strip, then the bed it sits on */
      g.strokeStyle = 'rgba(255,186,64,0.10)';
      g.lineWidth = rw * 0.92;
      g.stroke(path);
      g.strokeStyle = 'rgba(217,154,43,0.16)';
      g.lineWidth = rw * 0.56;
      g.stroke(path);
      /* two rails, so the strip has edges you can see from across the map */
      g.strokeStyle = 'rgba(255,196,86,0.55)';
      g.lineWidth = Math.max(1.5, rw * 0.13);
      g.setLineDash([7, 10]);
      g.stroke(path);
      g.setLineDash([]);
      g.strokeStyle = 'rgba(255,249,226,0.70)';
      g.lineWidth = Math.max(0.7, rw * 0.045);
      g.stroke(path);
      /* chevrons down the middle: which way the boost runs */
      const pxStep = Math.max(44, rw * 3.0);
      const stepM = pxStep / Math.max(0.0001, p.sc);
      for (let d = stepM * 0.5; d < q.len - stepM * 0.2; d += stepM) {
        const i = idxOf(T, (q.s0 + d) % T.len);
        const X = p.px(T.x[i]), Y = p.py(T.y[i]);
        const ang = Math.atan2(T.hy[i], T.hx[i]);
        const cwid = rw * 0.19, clen = rw * 0.22;
        g.save();
        g.translate(X, Y); g.rotate(ang);
        g.lineJoin = 'miter';
        g.lineCap = 'butt';
        g.strokeStyle = 'rgba(255,205,105,0.62)';
        g.lineWidth = Math.max(1.1, rw * 0.065);
        for (let k2 = 0; k2 < 2; k2++) {
          const ox = (k2 - 0.5) * clen * 1.35;
          g.beginPath();
          g.moveTo(ox - clen * 0.5, -cwid);
          g.lineTo(ox + clen * 0.55, 0);
          g.lineTo(ox - clen * 0.5, cwid);
          g.stroke();
        }
        g.restore();
      }
      g.restore();
    });
  }

  /* ---- v2.0: where the wind is drawn ------------------------------------
     v1.9 put a flag and an arrow on the outside of the road at intervals. On
     a side-wind day that arrow ran across the map next to the cars, and a
     10 px arrow beside a 14 px car reads as another car. The wind now lives
     only in the outer margin of the map — outside the circuit, its pit lane
     and every car badge — as translucent streaks, so it can never be
     mistaken for a car or a number. */
  let envX0 = p.px(T.minx), envX1 = p.px(T.maxx), envY0 = p.py(T.miny), envY1 = p.py(T.maxy);
  (pit.pts || []).forEach(q => {
    if (q.X < envX0) envX0 = q.X; if (q.X > envX1) envX1 = q.X;
    if (q.Y < envY0) envY0 = q.Y; if (q.Y > envY1) envY1 = q.Y;
  });
  envX0 = Math.max(0, envX0); envY0 = Math.max(0, envY0);
  envX1 = Math.min(w, envX1); envY1 = Math.min(h, envY1);
  /* clear of the road edge, the pit lane and a number badge on its stalk */
  const windGap = rw * 0.62 + 9;
  const trackBox = { x0: envX0, y0: envY0, x1: envX1, y1: envY1 };
  const windBands = windBandsFor(trackBox, w, h, windGap);
  /* standing water: pale patches that catch the light when the track is wet */
  const puddles = [];
  for (let k = 0; k < 7; k++) {
    const i = idxOf(T, T.len * (0.13 + k * 0.121));
    const nx = -T.hy[i], ny = T.hx[i];
    const off = ((k % 3) - 1) * rw * 0.22;
    puddles.push({
      X: p.px(T.x[i]) + nx * off, Y: p.py(T.y[i]) + ny * off,
      ang: Math.atan2(T.hy[i], T.hx[i]), rw,
      a: 0.55 + (k % 4) * 0.13, ph: k * 1.7
    });
  }

  /* ---- pit lane: pale bypass, wall on the track side, a row of boxes ---- */
  const lanePath = (lw, col, dash, shrink) => {
    g.beginPath();
    pit.pts.forEach((q, i) => {
      const X = q.X - q.nx * (shrink || 0), Y = q.Y - q.ny * (shrink || 0);
      if (i === 0) g.moveTo(X, Y); else g.lineTo(X, Y);
    });
    g.lineWidth = lw; g.strokeStyle = col; g.lineJoin = 'round'; g.lineCap = 'round';
    if (dash) g.setLineDash(dash);
    g.stroke();
    g.setLineDash([]);
  };
  // shadow under the lane, then the surface itself
  g.save(); g.globalAlpha = 0.22; lanePath(pit.laneW + 5, PAL.ink, null); g.restore();
  lanePath(pit.laneW + 3.4, PAL.ink, null);
  lanePath(pit.laneW, '#e7dbbb', null);
  g.save();
  g.globalAlpha = 0.34;
  lanePath(Math.max(0.8, pit.laneW * 0.18), PAL.cream, [4, 6], pit.laneW * 0.0);
  g.restore();
  // pit wall on the inside edge, gold posts along it
  g.beginPath();
  pit.pts.forEach((q, i) => {
    const d = pit.laneW / 2 + 1.6;
    const X = q.X - q.nx * d, Y = q.Y - q.ny * d;
    if (i === 0) g.moveTo(X, Y); else g.lineTo(X, Y);
  });
  g.lineWidth = Math.max(1.2, rw * 0.09); g.strokeStyle = PAL.ink; g.stroke();
  pit.pts.forEach((q, i) => {
    if (i % 6 !== 3 || q.ramp < 0.55) return;
    const d = pit.laneW / 2 + 1.6;
    g.fillStyle = PAL.gold;
    g.fillRect(q.X - q.nx * d - 1.4, q.Y - q.ny * d - 1.4, 2.8, 2.8);
  });
  // pit boxes: a painted bay and a team-coloured canopy on the outer side
  pit.boxes.forEach((b, i) => {
    const d = pit.laneW / 2;
    const ox = b.X + b.nx * d, oy = b.Y + b.ny * d;
    const wid = rw * 0.74, dep = rw * 0.44;
    const tx = Math.cos(b.ang), ty = Math.sin(b.ang);
    const ax = ox - tx * wid / 2, ay = oy - ty * wid / 2;
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(ax + tx * wid, ay + ty * wid);
    g.lineTo(ax + tx * wid + b.nx * dep, ay + ty * wid + b.ny * dep);
    g.lineTo(ax + b.nx * dep, ay + b.ny * dep);
    g.closePath();
    g.fillStyle = 'rgba(248,241,222,0.55)';
    g.fill();
    g.strokeStyle = 'rgba(27,23,18,0.5)'; g.lineWidth = 1; g.stroke();
    // canopy at the far end of the bay
    const stripe = Math.max(2, dep * 0.30);
    const sx = ax + b.nx * (dep - stripe), sy = ay + b.ny * (dep - stripe);
    g.beginPath();
    g.moveTo(sx, sy);
    g.lineTo(sx + tx * wid, sy + ty * wid);
    g.lineTo(sx + tx * wid + b.nx * stripe, sy + ty * wid + b.ny * stripe);
    g.lineTo(sx + b.nx * stripe, sy + b.ny * stripe);
    g.closePath();
    g.fillStyle = CAR_COLORS[i % CAR_COLORS.length];
    g.fill();
  });

  // start / finish: a two-deep chequer band with a gate post at each edge
  const X0 = p.px(T.x[0]), Y0 = p.py(T.y[0]);
  const ang = Math.atan2(T.hy[0], T.hx[0]);
  g.save();
  g.translate(X0, Y0); g.rotate(ang);
  const cells = 7, cw = rw / cells, rows2 = 2;
  g.fillStyle = 'rgba(27,23,18,0.22)';
  g.fillRect(-cw * rows2 + 2, -rw / 2 + 2, cw * rows2, rw);
  for (let a = 0; a < rows2; a++) for (let b = 0; b < cells; b++) {
    g.fillStyle = ((a + b) % 2) ? PAL.ink : '#f4ead2';
    g.fillRect(a * cw - cw * rows2, -rw / 2 + b * cw, cw, cw);
  }
  // gate posts just outside the road, gold caps
  const postW = Math.max(2.2, rw * 0.16), postL = Math.max(3, rw * 0.26);
  [1, -1].forEach(s2 => {
    const yy = s2 * (rw / 2 + postL / 2);
    g.fillStyle = PAL.ink;
    g.fillRect(-cw * rows2 - postW * 0.4, yy - postL / 2, postW, postL);
    g.fillStyle = PAL.gold;
    g.fillRect(-cw * rows2 - postW * 0.4, yy - postL / 2, postW, Math.max(1, postL * 0.3));
  });
  g.restore();
  LAYER[key] = { c, proj: p, rw, pit, roadPath, zonePaints, windBands, trackBox, puddles };
  return LAYER[key];
}

/* ---------- car silhouettes ----------
   four bodies, fixed per team for the season. At map scale the difference has
   to come from outlines: nose length, a rear wing or not, covered wheels. */
const BODY = {
  low: { nose: 0.30, tail: 0.60, wing: 0, cover: 0, front: 0.76, len: 1.00, noseY: 0.34 },
  high: { nose: 0.52, tail: 0.74, wing: 1, cover: 0, front: 0.66, len: 1.00, noseY: 0.62 },
  wing: { nose: 0.26, tail: 0.54, wing: 2, cover: 1, front: 0.90, len: 1.00, noseY: 0.30 },
  stub: { nose: 0.46, tail: 0.82, wing: 1, cover: 2, front: 0.60, len: 0.86, noseY: 0.54 }
};

function roundRectPath(g, x, y, w, h, r) {
  if (g.roundRect) { g.beginPath(); g.roundRect(x, y, w, h, r); return; }
  g.beginPath();
  g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
}

/* top-down car: x,y on the track, ang = heading, L length, W width (px).
   fx carries what the car is doing right now — brake lights, a push flame,
   an eco ring, its tyre compound — so the state is read off the car itself. */
function drawCarTop(g, x, y, ang, L, W, col, shape, isPlayer, halo, fx) {
  const s = BODY[shape] || BODY.low;
  const hl = L * (s.len || 1) / 2, hw = W / 2;
  const ink = halo ? 'rgba(248,241,222,0.85)' : '#1b1712';
  const fillCol = halo ? 'rgba(248,241,222,0.85)' : col;
  g.save();
  g.translate(x, y);
  g.rotate(ang);
  const f = fx || null;
  // wheels
  const wy = hw * 0.88, wx = hl * 0.56, ww = hl * 0.38, wh = hw * 0.44;
  g.fillStyle = ink;
  [[-wx, -wy], [wx, -wy], [-wx, wy], [wx, wy]].forEach(([px, py]) => {
    roundRectPath(g, px - ww / 2, py - wh / 2, ww, wh, Math.min(1.4, wh / 2));
    g.fill();
  });
  if (s.cover && !halo) {
    g.fillStyle = 'rgba(248,241,222,0.45)';
    [[-wx, -wy], [-wx, wy]].forEach(([px, py]) => {
      roundRectPath(g, px - ww / 2, py - wh / 2, ww, wh * 1.02, 1.2);
      g.fill();
    });
  }
  // push: two exhaust flames and speed lines trailing behind the tail
  // (nitro burns blue, the ordinary push burns orange)
  if (f && f.boost && !halo) {
    const fl = (f.t || 0);
    const flick = 0.72 + 0.28 * Math.sin(fl * 26 + (f.seed || 0));
    const nitro = !!f.nitro;
    const flen = Math.max(3.2, L * (nitro ? 0.66 : 0.46)) * flick;
    [-hw * 0.42, hw * 0.42].forEach((yy, k) => {
      const grd = g.createLinearGradient(-hl, yy, -hl - flen, yy);
      if (nitro) {
        grd.addColorStop(0, 'rgba(226,250,255,0.98)');
        grd.addColorStop(0.35, 'rgba(96,206,255,0.88)');
        grd.addColorStop(0.72, 'rgba(58,120,240,0.55)');
        grd.addColorStop(1, 'rgba(96,60,210,0)');
      } else {
        grd.addColorStop(0, 'rgba(255,214,110,0.95)');
        grd.addColorStop(0.45, 'rgba(230,140,40,0.75)');
        grd.addColorStop(1, 'rgba(207,58,43,0)');
      }
      g.fillStyle = grd;
      g.beginPath();
      g.moveTo(-hl * 0.96, yy - hw * 0.24);
      g.lineTo(-hl - flen, yy);
      g.lineTo(-hl * 0.96, yy + hw * 0.24);
      g.closePath(); g.fill();
    });
    g.strokeStyle = nitro ? 'rgba(190,240,255,0.72)' : 'rgba(255,236,190,0.55)';
    g.lineWidth = 0.9;
    for (let k = 0; k < 3; k++) {
      const yy = (k - 1) * hw * 0.55;
      const x0 = -hl - flen * (0.5 + k * 0.18);
      g.beginPath(); g.moveTo(x0, yy); g.lineTo(x0 - L * 0.32, yy); g.stroke();
    }
  }
  // body: long tapering nose (low) or a blunt wide nose (high)
  const noseW = hw * s.nose, tailW = hw * s.tail;
  g.beginPath();
  g.moveTo(hl, 0);
  g.quadraticCurveTo(hl * 0.84, -noseW, hl * 0.24, -hw * 0.84);
  g.lineTo(-hl * 0.56, -tailW);
  g.quadraticCurveTo(-hl, -tailW * 0.94, -hl, -tailW * 0.42);
  g.lineTo(-hl, tailW * 0.42);
  g.quadraticCurveTo(-hl, tailW * 0.94, -hl * 0.56, tailW);
  g.lineTo(hl * 0.24, hw * 0.84);
  g.quadraticCurveTo(hl * 0.84, noseW, hl, 0);
  g.closePath();
  g.fillStyle = fillCol; g.fill();
  g.lineWidth = Math.max(1.2, L * 0.062); g.strokeStyle = ink; g.stroke();
  if (s.front > 0.8) {              // front wing plank
    g.fillStyle = ink;
    g.fillRect(hl * 0.80, -hw * 0.94, Math.max(1.2, L * 0.06), hw * 1.88);
  }
  if (s.wing) {                     // rear wing: ducktail or full plank
    const tall = s.wing === 2;
    g.fillStyle = ink;
    g.fillRect(-hl * 0.96, -hw * (tall ? 1.02 : 0.88), Math.max(1.3, L * 0.08), hw * (tall ? 2.04 : 1.76));
    if (!halo) {
      g.fillStyle = col;
      g.fillRect(-hl * 0.96, -hw * (tall ? 1.04 : 0.90), Math.max(0.7, L * 0.028), hw * (tall ? 2.08 : 1.80));
    }
  }
  if (!halo) {                      // cockpit
    g.fillStyle = isPlayer ? 'rgba(248,241,222,0.95)' : 'rgba(248,241,222,0.8)';
    g.beginPath();
    g.ellipse(hl * 0.04, 0, Math.max(0.8, L * 0.11), Math.max(0.6, hw * 0.27), 0, 0, 6.283);
    g.fill();
  }
  // brake lights: two red bars on the tail while the car is slowing
  if (f && f.brake > 0.02 && !halo) {
    const a = clamp(f.brake, 0.2, 1);
    g.fillStyle = 'rgba(255,72,40,' + (0.30 * a) + ')';
    roundRectPath(g, -hl * 1.10, -hw * 0.80, Math.max(1.6, L * 0.16), hw * 1.60, 1);
    g.fill();
    g.fillStyle = 'rgba(255,232,196,' + (0.55 + 0.45 * a) + ')';
    [-hw * 0.5, hw * 0.5].forEach(yy => {
      roundRectPath(g, -hl * 1.02, yy - hw * 0.13, Math.max(1.2, L * 0.075), hw * 0.26, 0.6);
      g.fill();
    });
  }
  // tyre compound: a coloured band across the rear wing line
  if (f && f.comp && TIRE[f.comp] && !halo) {
    g.fillStyle = TIRE[f.comp].color;
    g.strokeStyle = 'rgba(27,23,18,0.8)'; g.lineWidth = 0.7;
    roundRectPath(g, -hl * 0.90, -hw * 0.62, Math.max(1.4, L * 0.07), hw * 1.24, 0.7);
    g.fill(); g.stroke();
  }
  g.restore();
  // eco ring sits outside the car frame
  if (f && f.eco && !halo) {
    g.save();
    g.translate(x, y);
    g.strokeStyle = 'rgba(86,160,190,' + (0.55 + 0.25 * Math.sin((f.t || 0) * 3)) + ')';
    g.lineWidth = 1.2;
    g.setLineDash([3, 2.4]);
    g.beginPath(); g.arc(0, 0, L * 0.72, 0, 6.283); g.stroke();
    g.restore();
  }
}

/* side profile for the focus strip (nose on the right); the strip is dark,
   so wheels and outline are drawn in paper cream */
function drawCarSide(g, x, y, w, h, col, shape) {
  const s = BODY[shape] || BODY.low;
  const paper = '#efe6d2';
  const by = y + h * 0.93;              // ground line
  const r = h * 0.25;                   // wheel radius
  const short = s.len < 0.95 ? 0.09 : 0;
  const x0 = x + w * short;
  const wc = [x0 + w * 0.20, x0 + w * (0.70 - short)];
  // wheels: cream tyre wall, ink hub
  wc.forEach(cx => {
    g.fillStyle = paper;
    g.beginPath(); g.arc(cx, by - r, r, 0, 6.283); g.fill();
    g.fillStyle = '#1b1712';
    g.beginPath(); g.arc(cx, by - r, r * 0.44, 0, 6.283); g.fill();
  });
  if (s.cover) {
    g.fillStyle = paper;
    wc.forEach(cx => { g.beginPath(); g.arc(cx, by - r, r * 0.98, Math.PI, 0); g.fill(); });
  }
  const noseTop = by - r * (1.15 + s.noseY * 1.30);
  g.beginPath();
  g.moveTo(x0 + w * 0.99, by - r * 0.86);
  g.lineTo(x0 + w * 0.95, noseTop);
  g.lineTo(x0 + w * 0.64, by - r * 1.80);
  g.quadraticCurveTo(x0 + w * 0.52, by - r * 2.60, x0 + w * 0.40, by - r * 2.55);
  g.quadraticCurveTo(x0 + w * 0.26, by - r * 2.40, x0 + w * 0.17, by - r * 1.70);
  g.lineTo(x0 + w * 0.03, by - r * 1.25);
  g.lineTo(x0 + w * 0.02, by - r * 0.78);
  g.lineTo(x0 + w * 0.99, by - r * 0.78);
  g.closePath();
  g.fillStyle = col; g.fill();
  g.lineWidth = 1.4; g.strokeStyle = paper; g.stroke();
  if (s.wing) {
    const wy2 = by - r * (s.wing === 2 ? 3.35 : 2.95);
    g.fillStyle = paper;
    g.fillRect(x0 + w * 0.02, wy2, w * (s.wing === 2 ? 0.30 : 0.24), Math.max(1.6, r * 0.30));
    g.fillRect(x0 + w * 0.05, wy2, Math.max(1.4, r * 0.16), r * 1.2);
  }
  if (s.front > 0.8) {
    g.fillStyle = paper;
    g.fillRect(x0 + w * 0.90, by - r * 0.95, w * 0.07, Math.max(1.4, r * 0.22));
  }
  g.fillStyle = 'rgba(27,23,18,0.75)';
  g.beginPath();
  g.ellipse(x0 + w * 0.44, by - r * 2.30, w * 0.065, r * 0.36, 0, 0, 6.283);
  g.fill();
}

/* main race drawing */
function fitCanvas(cv, dpr) {
  const w = Math.max(2, cv.clientWidth), h = Math.max(2, cv.clientHeight);
  const bw = Math.round(w * dpr), bh = Math.round(h * dpr);
  if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
  return { w, h };
}

/* a compact strip along the top of the map: LAP 4 / SAFETY CAR read clearly
   without a dark band sitting on top of the cars in the middle */
function bannerBand(h) { return clamp(h * 0.058, 17, 24); }
function drawBanner(g, R, w, h) {
  if (!R.banner) return;
  const now = (typeof performance !== 'undefined' ? performance.now() : 0);
  const a = 1 - (now - R.banner.t0) / R.banner.dur;
  if (a <= 0) { R.banner = null; return; }
  const hh = bannerBand(h);
  g.save();
  g.globalAlpha = Math.min(1, a * 1.7);
  g.fillStyle = R.banner.kind === 'fast' ? 'rgba(104,58,176,0.94)'
    : R.banner.kind === 'combo' ? 'rgba(168,120,20,0.94)'
      : R.banner.kind === 'rain' ? 'rgba(29,95,119,0.95)'
        : R.banner.kind === 'dry' ? 'rgba(178,121,26,0.95)'
          : 'rgba(27,23,18,0.84)';
  g.fillRect(0, 0, w, hh);
  g.fillStyle = R.banner.kind === 'fast' ? PAL.cream : PAL.gold;
  g.fillRect(0, hh - 2, w, 2);
  g.fillStyle = PAL.cream;
  g.font = '700 ' + Math.round(hh * 0.60) + 'px PWNum, Oswald, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(R.banner.text, w / 2, hh * 0.52);
  g.restore();
}

/* the slipstream: three pale lines running from the car in front to the nose
   of the car tucked in behind it */
function drawDraftLines(g, R, rw, tNow) {
  for (const c of R.cars) {
    if (c.dnf || c.finished || c.pitT > 0 || !c.draftOn) continue;
    const ahead = findAhead(R, c, 19);
    if (!ahead || ahead.dnf || ahead.pitT > 0) continue;
    if (c._X == null || ahead._X == null) continue;
    const gap = progOf(R, ahead) - progOf(R, c);
    if (gap <= 0 || gap > 19) continue;
    const ang = ahead._ang != null ? ahead._ang : 0;
    const tx = Math.cos(ang), ty = Math.sin(ang);
    const nx = -ty, ny = tx;
    const L = rw * 1.7;
    const x0 = ahead._X - tx * L * 0.55, y0 = ahead._Y - ty * L * 0.55;
    const x1 = c._X + tx * L * 0.48, y1 = c._Y + ty * L * 0.48;
    const a = 0.16 + 0.42 * (1 - gap / 19);
    g.save();
    g.strokeStyle = 'rgba(252,248,236,' + a.toFixed(3) + ')';
    g.lineWidth = 0.9;
    for (let k = -1; k <= 1; k++) {
      const ph = Math.sin(tNow * 9 + k * 2.2) * 2.0;
      g.beginPath();
      g.moveTo(x0 + nx * k * 4.2, y0 + ny * k * 4.2);
      g.quadraticCurveTo((x0 + x1) / 2 + nx * (k * 5 + ph), (y0 + y1) / 2 + ny * (k * 5 + ph),
        x1 + nx * k * 3.0, y1 + ny * k * 3.0);
      g.stroke();
    }
    g.restore();
  }
}

/* smoke, sparks and rubber laid down on the road; aged on the race clock so
   they behave the same at 1× and 4× */
function drawParts(g, R, p, rw) {
  const parts = R.parts;
  if (!parts || !parts.length) return;
  const T = R.T;
  for (let i = parts.length - 1; i >= 0; i--) {
    const q = parts[i];
    const age = R.t - q.t;
    if (age > q.life) { parts.splice(i, 1); continue; }
    const k = age / q.life;
    const idx = idxOf(T, q.s);
    const nx = -T.hy[idx], ny = T.hx[idx];
    const off = clamp((q.lane || 0) * rw * 0.44, -rw * 0.5, rw * 0.5) + (q.off || 0) * 0.7;
    const X = p.px(T.x[idx]) + nx * off;
    const Y = p.py(T.y[idx]) + ny * off;
    const ang = Math.atan2(T.hy[idx], T.hx[idx]);
    if (q.kind === 'skid') {
      g.save();
      g.globalAlpha = 0.30 * (1 - k) + 0.04;
      g.strokeStyle = PAL.ink;
      g.lineWidth = Math.max(0.9, rw * 0.07);
      g.translate(X, Y); g.rotate(ang);
      [-1, 1].forEach(s2 => {
        g.beginPath();
        g.moveTo(-rw * 0.26 - (q.seed % 5) * 0.4, s2 * rw * 0.10);
        g.lineTo(rw * 0.26, s2 * rw * 0.10);
        g.stroke();
      });
      g.restore();
    } else if (q.kind === 'smoke') {
      g.save();
      g.globalAlpha = 0.42 * (1 - k);
      g.fillStyle = '#d8d0bf';
      for (let s2 = 0; s2 < 3; s2++) {
        const r = (1.4 + k * 5.2) * (1 + s2 * 0.34) * (rw / 14);
        g.beginPath();
        g.arc(X + (s2 - 1) * r * 0.5 + Math.sin(q.seed + s2) * 2, Y + (s2 - 1) * r * 0.4 - k * 5, Math.max(0.8, r), 0, 6.283);
        g.fill();
      }
      g.restore();
    } else if (q.kind === 'tyresmoke') {
      /* the tyre is past its limit: low, grey puffs off the rear wheels */
      g.save();
      g.globalAlpha = 0.32 * (1 - k);
      g.fillStyle = '#c9c1af';
      for (let s2 = 0; s2 < 2; s2++) {
        const r = (0.9 + k * 3.8) * (1 + s2 * 0.5) * (rw / 15);
        g.beginPath();
        g.arc(X - rw * 0.1 + (s2 - 0.5) * r * 0.8 + Math.sin(q.seed + s2) * 1.6,
          Y + (s2 - 0.5) * r * 0.5 - k * 3.2, Math.max(0.7, r), 0, 6.283);
        g.fill();
      }
      g.restore();
    } else if (q.kind === 'spark') {
      g.save();
      g.globalAlpha = 0.9 * (1 - k);
      g.strokeStyle = '#f2a12b';
      g.lineWidth = 1.3;
      for (let s2 = 0; s2 < 5; s2++) {
        const a0 = (q.seed * 0.7 + s2 * 1.3);
        const d = 2 + k * 9;
        g.beginPath();
        g.moveTo(X + Math.cos(a0) * d * 0.4, Y + Math.sin(a0) * d * 0.4);
        g.lineTo(X + Math.cos(a0) * d, Y + Math.sin(a0) * d);
        g.stroke();
      }
      g.restore();
    }
  }
}

/* ---- v1.7: what the car is doing, drawn on the car ---- */

/* how hard this car is braking into a corner right now (0..1). It reads the
   curvature ahead of the car, so a car slowing on a straight does not spark. */
function brakeSparkLevel(R, c) {
  if (!c || c.dnf || c.finished || c.pitT > 0 || (c.ghostT || 0) > 0) return 0;
  const T = R.T, i = idxOf(T, c.s);
  const span = Math.max(1, Math.round(120 / T.ds));
  let k = 0;
  for (let d = 0; d <= span; d += 2) {
    const kk = T.k[(i + d) % T.n];
    if (kk > k) k = kk;
  }
  if (k < 0.007) return 0;
  const br = c.brake || 0;
  if (br < 0.30 || (c.v || 0) < 12) return 0;
  return clamp((br - 0.25) / 0.65, 0, 1) * clamp((c.v || 0) / 34, 0.35, 1);
}

/* corner-entry sparks: two long warm streaks off the front wheels and a glow
   under the nose. At map scale a car is five pixels wide, so a spray of tiny
   rays reads as a smudge; two thick streaks read as "braking" from across the
   screen, which is the whole point. */
function drawBrakeSparks(g, x, y, ang, L, lvl, tNow, seed) {
  if (lvl <= 0) return;
  const tx = Math.cos(ang), ty = Math.sin(ang), nx = -ty, ny = tx;
  const hw = L * 0.23;
  const flick = 0.75 + 0.25 * Math.sin(tNow * 26 + seed * 1.7);
  g.save();
  /* warm smear on the road under the nose */
  g.globalAlpha = 0.22 * lvl;
  g.fillStyle = '#ff9a3c';
  g.beginPath();
  g.ellipse(x + tx * L * 0.34, y + ty * L * 0.34, L * 0.46, L * 0.22, ang, 0, 6.283);
  g.fill();
  for (const s of [-1, 1]) {
    const wx = x + tx * (L * 0.22) - nx * s * hw;
    const wy = y + ty * (L * 0.22) - ny * s * hw;
    const len = L * (0.95 + 0.35 * flick) * (0.55 + lvl * 0.6);
    const ex = wx + tx * len - nx * s * len * 0.22;
    const ey = wy + ty * len - ny * s * len * 0.22;
    const grd = g.createLinearGradient(wx, wy, ex, ey);
    grd.addColorStop(0, 'rgba(255,250,222,0.98)');
    grd.addColorStop(0.45, 'rgba(250,170,52,' + (0.85 * flick).toFixed(2) + ')');
    grd.addColorStop(1, 'rgba(240,110,30,0)');
    g.globalAlpha = clamp(lvl, 0, 1);
    g.strokeStyle = grd;
    g.lineWidth = Math.max(1.4, L * 0.13);
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(wx, wy); g.lineTo(ex, ey); g.stroke();
    /* a hot head on the streak, so the wheel itself glows */
    g.fillStyle = '#fff6d2';
    g.globalAlpha = 0.9 * lvl;
    g.beginPath(); g.arc(wx, wy, Math.max(0.9, L * 0.09), 0, 6.283); g.fill();
  }
  g.restore();
}

/* DRS tag: while a car is tucked in, a gold tag hangs beside it with the speed
   it is gaining from the tow — 2.8% in clear air, 4.4% down a boost zone.
   It hangs on the opposite side of the road from the number badge, on a short
   leader line, because two cars in a 0.2 s fight are the same pixel on a track
   this size and a tag drawn behind the tail would sit on top of both. */
function drawTailTag(g, c, x, y, ang, L, tNow, inZone) {
  const nx = -Math.sin(ang), ny = Math.cos(ang);
  const side = (c.num % 2) ? -1 : 1;          // away from this car's number badge
  const dist = L * 1.05 + 7;
  const cx = x + nx * side * dist, cy = y + ny * side * dist - 3;
  const txt = 'DRS', sub = inZone ? '+4.4%' : '+2.8%';
  const fs = clamp(L * 0.40, 5, 6.6);
  g.save();
  g.font = '700 ' + fs.toFixed(1) + 'px PWNum, Oswald, sans-serif';
  const wTxt = g.measureText(txt).width + g.measureText(sub).width + 6;
  const hTxt = fs + 4.2;
  g.globalAlpha = 0.95;
  g.strokeStyle = 'rgba(217,154,43,0.75)';
  g.lineWidth = 0.7;
  g.beginPath(); g.moveTo(x, y); g.lineTo(cx, cy); g.stroke();
  g.fillStyle = c.isPlayer ? PAL.gold : 'rgba(217,154,43,0.92)';
  g.fillRect(cx - wTxt / 2, cy - hTxt / 2, wTxt, hTxt);
  g.strokeStyle = 'rgba(27,23,18,0.9)'; g.lineWidth = 0.7;
  g.strokeRect(cx - wTxt / 2, cy - hTxt / 2, wTxt, hTxt);
  g.fillStyle = PAL.ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(txt + ' ' + sub, cx, cy + 0.2);
  /* two chevrons running backwards in the tow */
  g.globalAlpha = 0.8;
  g.strokeStyle = 'rgba(217,154,43,0.7)';
  g.lineWidth = Math.max(0.8, L * 0.07);
  const tx = Math.cos(ang), ty = Math.sin(ang);
  for (let k = 0; k < 2; k++) {
    const ph = ((tNow * 2.2 + k * 0.5) % 1);
    const d0 = L * (0.7 + ph * 0.7);
    const ax = x - tx * d0, ay = y - ty * d0;
    g.beginPath();
    g.moveTo(ax - nx * 2.4, ay - ny * 2.4);
    g.lineTo(ax, ay);
    g.lineTo(ax + nx * 2.4, ay + ny * 2.4);
    g.stroke();
  }
  g.restore();
}

/* the battle: a gold thread between the player and the car he is fighting,
   with the gap in seconds, plus a pulsing ring on the player's car */
function drawBattleLink(g, R, rw, tNow, carW) {
  const B = R.battle;
  if (!B) return;
  const a = R.player, b = B.car;
  if (!a || a.dnf || b.dnf) return;
  /* ring on my car */
  if (a._X != null) {
    const pulse = 0.55 + 0.45 * Math.sin(tNow * 5.5);
    g.save();
    g.globalAlpha = 0.45 + 0.35 * pulse;
    g.strokeStyle = PAL.gold;
    g.lineWidth = 1.6;
    g.setLineDash([3, 2.5]);
    g.beginPath(); g.arc(a._X, a._Y, carW * (0.68 + 0.12 * pulse), 0, 6.283); g.stroke();
    g.restore();
  }
  if (a._X == null || b._X == null) return;
  const dx = b._X - a._X, dy = b._Y - a._Y;
  const d = Math.hypot(dx, dy);
  if (d < 12 || d > 90) return;
  g.save();
  g.strokeStyle = 'rgba(217,154,43,0.62)';
  g.lineWidth = 1;
  g.setLineDash([2, 3]);
  g.beginPath(); g.moveTo(a._X, a._Y); g.lineTo(b._X, b._Y); g.stroke();
  g.setLineDash([]);
  /* the number lives on the chip and the board; on a crowded bit of track a
     label between two cars just covers the cars */
  if (d > 30) {
    const mx = (a._X + b._X) / 2, my = (a._Y + b._Y) / 2 - 7;
    const txt = '⚔ ' + B.gapS.toFixed(2) + 's';
    g.font = '700 6.2px PWNum, Oswald, sans-serif';
    const tw = g.measureText(txt).width + 5;
    g.fillStyle = 'rgba(27,23,18,0.88)';
    g.fillRect(mx - tw / 2, my - 6, tw, 10);
    g.strokeStyle = PAL.gold; g.lineWidth = 0.7;
    g.strokeRect(mx - tw / 2, my - 6, tw, 10);
    g.fillStyle = PAL.gold; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(txt, mx, my - 0.6);
  }
  g.restore();
}

/* PASS! / 2x COMBO! / BOOST! rising over the point of the move */
function drawPops(g, R, p) {
  const pops = R.pops;
  if (!pops || !pops.length) return;
  for (let i = pops.length - 1; i >= 0; i--) {
    const q = pops[i];
    const age = R.t - q.t;
    if (age > q.life) { pops.splice(i, 1); continue; }
    const k = age / q.life;
    const idx = idxOf(R.T, q.s);
    const nx = -R.T.hy[idx], ny = R.T.hx[idx];
    const X0 = p.px(R.T.x[idx]) + nx * (q.off || 0) * 0.5;
    const Y = p.py(R.T.y[idx]) + ny * (q.off || 0) * 0.5 - 13 - (q.dy || 0) - k * 14;
    const big = !!q.big;
    const X = R._cvW ? clamp(X0, big ? 56 : 26, R._cvW - (big ? 56 : 26)) : X0;
    g.save();
    g.globalAlpha = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    /* v1.9: a won fight gets a ring under the words, so the moment has weight */
    if (q.ring) {
      g.save();
      g.globalAlpha = Math.max(0, 1 - k) * 0.75;
      g.strokeStyle = q.col || PAL.gold;
      g.lineWidth = big ? 2.2 : 1.6;
      g.beginPath();
      g.arc(X, Y + (big ? 6 : 4), (big ? 17 : 12) * (0.45 + k * 1.05), 0, 6.283);
      g.stroke();
      g.restore();
      g.globalAlpha = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
    }
    g.font = '700 ' + (big ? 13 : 10) + 'px PWNum, Oswald, sans-serif';
    g.lineWidth = big ? 3.4 : 3; g.strokeStyle = 'rgba(27,23,18,0.9)';
    g.strokeText(q.text, X, Y);
    g.fillStyle = q.col || PAL.gold;
    g.fillText(q.text, X, Y);
    if (q.sub) {
      g.font = '700 ' + (big ? 8 : 7.5) + 'px PWNum, Oswald, sans-serif';
      g.lineWidth = 2.4; g.strokeText(q.sub, X, Y + (big ? 11 : 10));
      g.fillStyle = PAL.cream; g.fillText(q.sub, X, Y + (big ? 11 : 10));
    }
    g.restore();
  }
}

/* ---- v1.9: the road says what the day is like --------------------------
   Surface heat, cold and water are read off the same numbers the physics
   uses (R.cond.surf, R.weather.wet), so the paint never promises something
   the tyres do not feel. Hot: warm tar and a shimmer riding it. Cold: a
   paler, blue-grey road with a frost line on its edge. Wet: a sheen down the
   racing line and standing water that catches the light. */
function drawSurface(g, R, L, w, h, tNow) {
  const surf = R.cond ? R.cond.surf : 30;
  const wet = R.weather.wet || 0;
  /* v2.0: the tone is continuous. v1.9 only tinted above 32℃ or below 26℃,
     so a 26~32℃ afternoon looked like no surface at all. Warm now starts at
     24℃ with a floor, and cold takes over only under 26℃, so every dry
     race has a readable tar temperature. */
  const warm = clamp((surf - 24) / 22, 0, 1);     // 24 → 46 ℃
  const hot = clamp((surf - 32) / 14, 0, 1);      // 32 → 46 ℃ (haze)
  const cold = clamp((26 - surf) / 8, 0, 1);      // 26 → 18 ℃
  const T = R.T;
  g.save();
  g.lineJoin = 'round'; g.lineCap = 'round';
  if (warm > 0.01) {
    g.strokeStyle = 'rgba(198,104,32,' + (0.045 + 0.115 * warm).toFixed(3) + ')';
    g.lineWidth = L.rw * 1.02;
    g.stroke(L.roadPath);
  }
  if (cold > 0.01) {
    g.strokeStyle = 'rgba(96,140,168,' + (0.05 + 0.13 * cold).toFixed(3) + ')';
    g.lineWidth = L.rw * 1.02;
    g.stroke(L.roadPath);
  }
  /* heat haze: thin warm bands riding the tar, out of phase, so the asphalt
     looks like it has been in the sun all afternoon */
  if (hot > 0.06 && wet < 0.18) {
    for (let k = 0; k < 3; k++) {
      const ph = tNow * (0.7 + k * 0.27) + k * 2.1;
      const amp = L.rw * (0.16 + k * 0.05);
      g.strokeStyle = 'rgba(255,216,146,' + (0.05 + 0.09 * hot).toFixed(3) + ')';
      g.lineWidth = Math.max(0.85, L.rw * (0.05 + k * 0.022));
      g.beginPath();
      for (let i = 0; i <= T.n; i += 6) {
        const j = i % T.n;
        const nx = -T.hy[j], ny = T.hx[j];
        const off = Math.sin(j * 0.035 + ph) * amp;
        const X = L.proj.px(T.x[j]) + nx * off, Y = L.proj.py(T.y[j]) + ny * off;
        if (i === 0) g.moveTo(X, Y); else g.lineTo(X, Y);
      }
      g.stroke();
    }
  }
  /* frost: a pale line along the outside edge of a cold track */
  if (cold > 0.40 && wet < 0.25) {
    g.strokeStyle = 'rgba(238,248,252,' + (0.10 + 0.16 * cold).toFixed(3) + ')';
    g.lineWidth = Math.max(1, L.rw * 0.09);
    g.setLineDash([9, 7]);
    g.stroke(L.roadPath);
    g.setLineDash([]);
  }
  /* wet: the tar goes dark, then a cool sheen and the sky caught on it */
  if (wet > 0.08) {
    const a = clamp((wet - 0.07) / 0.75, 0, 1);
    g.strokeStyle = 'rgba(44,64,76,' + (0.14 + 0.42 * a).toFixed(3) + ')';
    g.lineWidth = L.rw * 1.0;
    g.stroke(L.roadPath);
    g.strokeStyle = 'rgba(226,244,250,' + (0.08 + 0.24 * a).toFixed(3) + ')';
    g.lineWidth = L.rw * 0.68;
    g.stroke(L.roadPath);
    /* the sky caught on the tar: a narrow, brighter reflection down the middle */
    g.strokeStyle = 'rgba(244,252,255,' + (0.10 + 0.22 * a).toFixed(3) + ')';
    g.lineWidth = Math.max(1.2, L.rw * 0.16);
    g.stroke(L.roadPath);
    for (const q of L.puddles) {
      const pulse = 0.55 + 0.45 * Math.sin(tNow * 1.5 + q.ph);
      g.globalAlpha = clamp((0.16 + 0.30 * a) * pulse, 0, 0.55);
      g.fillStyle = 'rgba(240,252,255,1)';
      g.beginPath();
      g.ellipse(q.X, q.Y, L.rw * 0.30 * q.a, L.rw * 0.12 * q.a, q.ang, 0, 6.283);
      g.fill();
    }
    g.globalAlpha = 1;
  }
  g.restore();
}

/* the boost strips are alive: rails of light flow down them at the pace the
   car is going, and one bright dash sweeps the whole strip and loops, so a
   long straight tells you it is a place to be at speed */
function drawZoneFlow(g, R, L, tNow) {
  const zs = L.zonePaints;
  if (!zs || !zs.length) return;
  const v = clamp((R.player ? R.player.v : 0) / 70, 0, 1);
  g.save();
  g.lineCap = 'butt';
  for (const z of zs) {
    const flow = (tNow * (26 + 34 * v)) % 22;
    g.setLineDash([11, 11]);
    g.lineDashOffset = -flow;
    g.strokeStyle = 'rgba(255,199,86,0.60)';
    g.lineWidth = Math.max(1.5, L.rw * 0.15);
    g.stroke(z.path);
    g.strokeStyle = 'rgba(255,250,230,0.78)';
    g.lineWidth = Math.max(0.75, L.rw * 0.05);
    g.stroke(z.path);
    /* one bright band running the length of the strip */
    const sweep = z.lenPx * 1.12;
    g.setLineDash([Math.max(12, z.lenPx * 0.09), sweep]);
    g.lineDashOffset = -((tNow * z.lenPx * 0.20) % sweep);
    g.globalAlpha = 0.55;
    g.strokeStyle = '#fff6d6';
    g.lineWidth = Math.max(2, L.rw * 0.20);
    g.stroke(z.path);
    g.globalAlpha = 1;
  }
  g.setLineDash([]);
  g.restore();
}

/* ---- v2.0: the wind, drawn --------------------------------------------
   The air is shown only in the map's outer margins. Each band carries a row
   of translucent arrows with gusts chasing them, so the direction is read
   from the edge of the chart and never from anything standing on the track. */
function drawWindArrow(g, cx, cy, ax, ay, px, py, len, rgb, alpha, tNow, k) {
  const hw = len * 0.30;
  const x0 = cx - ax * len * 0.48, y0 = cy - ay * len * 0.48;
  const x1 = cx + ax * len * 0.52, y1 = cy + ay * len * 0.52;
  g.strokeStyle = 'rgba(' + rgb + ',' + (alpha * 0.60).toFixed(3) + ')';
  g.lineWidth = Math.max(1, len * 0.075);
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  g.strokeStyle = 'rgba(' + rgb + ',' + alpha.toFixed(3) + ')';
  g.lineWidth = Math.max(1, len * 0.105);
  g.beginPath();
  g.moveTo(x1 - ax * len * 0.34 + px * hw, y1 - ay * len * 0.34 + py * hw);
  g.lineTo(x1, y1);
  g.lineTo(x1 - ax * len * 0.34 - px * hw, y1 - ay * len * 0.34 - py * hw);
  g.stroke();
  for (let j = 0; j < 2; j++) {
    const ph = ((tNow * 0.35 + k * 0.29 + j * 0.5) % 1);
    const bx = x1 - ax * len * (0.84 - ph * 0.44);
    const by = y1 - ay * len * (0.84 - ph * 0.44);
    g.strokeStyle = 'rgba(' + rgb + ',' + (alpha * 0.40 * (1 - ph)).toFixed(3) + ')';
    g.lineWidth = Math.max(0.8, len * 0.07);
    g.beginPath();
    g.moveTo(bx - ax * len * 0.22 + px * hw * 0.7, by - ay * len * 0.22 + py * hw * 0.7);
    g.lineTo(bx, by);
    g.lineTo(bx - ax * len * 0.22 - px * hw * 0.7, by - ay * len * 0.22 - py * hw * 0.7);
    g.stroke();
  }
}

function drawWindTrack(g, R, L, w, h, tNow) {
  const W = R.wind;
  const moving = !!(W && W.kph > 0 && W.ang != null);
  const ax = moving ? W.x : 0, ay = moving ? W.y : 0;
  const px = moving ? -W.y : 0, py = moving ? W.x : 0;
  const rgb = !moving ? '109,95,75' : W.kind === 'head' ? '158,42,30' : W.kind === 'tail' ? '29,95,119' : '178,121,26';
  const strength = moving ? clamp(W.kph / 22, 0, 1) : 0;
  const bands = L.windBands || [];
  let arrows = 0;
  g.save();
  g.lineCap = 'round';
  for (const b of bands) {
    const bw = b.x1 - b.x0, bh = b.y1 - b.y0;
    const horiz = bw >= bh * 1.25;
    const along = horiz ? bw : bh;
    const n = clamp(Math.round(along / 88), 2, 6);
    /* v2.0: size the arrow to the band along the axis it actually points, so
       it uses the margin it has and never spills out of the clip */
    const ux = Math.abs(moving ? ax : 0.55), uy = Math.abs(moving ? ay : 0.35);
    const len = moving
      ? Math.max(6, Math.min(26, (bw * 0.86) / Math.max(0.32, ux), (bh * 0.86) / Math.max(0.32, uy)))
      : Math.max(6, Math.min(14, Math.min(bw, bh) * 0.45));
    g.save();
    g.beginPath(); g.rect(b.x0, b.y0, bw, bh); g.clip();
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      const cx = horiz ? b.x0 + bw * t : (b.x0 + b.x1) / 2;
      const cy = horiz ? (b.y0 + b.y1) / 2 : b.y0 + bh * t;
      if (moving) drawWindArrow(g, cx, cy, ax, ay, px, py, len, rgb, 0.32 + 0.16 * strength, tNow, k);
      else {
        /* calm: a few limp marks on the same edge, so "no wind" is something
           you can see and not only a number in the HUD */
        g.strokeStyle = 'rgba(' + rgb + ',0.24)';
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(cx - len * 0.30, cy);
        g.quadraticCurveTo(cx, cy + len * 0.42, cx + len * 0.16, cy + len * 0.30);
        g.stroke();
      }
      arrows++;
    }
    g.restore();
  }
  g.restore();
  R._windPaint = { moving, arrows, bands: bands.length, trackBox: L.trackBox || null };
}

/* a pass is felt: a double ring and a burst of spokes off the car, plus a
   cream smear behind it where it came from */
function drawPassBurst(g, X, Y, ang, carW, age) {
  const fade = clamp(1 - age, 0, 1);
  g.save();
  g.globalAlpha = fade * 0.85;
  g.strokeStyle = PAL.gold;
  g.lineWidth = 1.5;
  for (let k = 0; k < 12; k++) {
    const a2 = k * 0.5236 + age * 1.3;
    const r0 = carW * (0.66 + age * 1.15);
    const r1 = r0 + carW * (0.42 + 0.30 * ((k * 7) % 5) / 4);
    g.beginPath();
    g.moveTo(X + Math.cos(a2) * r0, Y + Math.sin(a2) * r0);
    g.lineTo(X + Math.cos(a2) * r1, Y + Math.sin(a2) * r1);
    g.stroke();
  }
  g.globalAlpha = fade * 0.42;
  g.strokeStyle = PAL.cream;
  g.lineWidth = Math.max(1.4, carW * 0.14);
  g.beginPath();
  g.moveTo(X - Math.cos(ang) * carW * 0.55, Y - Math.sin(ang) * carW * 0.55);
  g.lineTo(X - Math.cos(ang) * carW * (1.5 + age * 2.4), Y - Math.sin(ang) * carW * (1.5 + age * 2.4));
  g.stroke();
  g.restore();
}

/* the moment a fight was decided: a coloured wash from the edges and one
   band of light sweeping the map. No camera shake — the map stays readable;
   the hit is felt at the edges. */
function drawFlash(g, R, w, h) {
  if (!R.flash) return;
  const age = (nowMs() - R.flash.t0) / 620;
  if (age < 0 || age >= 1) { R.flash = null; return; }
  const win = !!R.flash.win;
  const c = win ? '217,154,43' : '207,58,43';
  if (!R._flashGrad || R._flashGrad.w !== w || R._flashGrad.h !== h) {
    const gr = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.26, w / 2, h / 2, Math.hypot(w, h) * 0.58);
    gr.addColorStop(0, 'rgba(' + c + ',0)');
    gr.addColorStop(1, 'rgba(' + c + ',1)');
    R._flashGrad = { w, h, win, g: gr };
  } else if (R._flashGrad.win !== win) {
    R._flashGrad = null;
    return drawFlash(g, R, w, h);
  }
  g.save();
  g.globalAlpha = (1 - age) * 0.40;
  g.fillStyle = R._flashGrad.g;
  g.fillRect(0, 0, w, h);
  const bx = -w * 0.35 + age * w * 2.1;
  g.globalAlpha = (1 - age) * 0.30;
  g.fillStyle = '#fff6d8';
  g.beginPath();
  g.moveTo(bx, 0);
  g.lineTo(bx + w * 0.14, 0);
  g.lineTo(bx + w * 0.14 - h * 0.32, h);
  g.lineTo(bx - h * 0.32, h);
  g.closePath();
  g.fill();
  g.restore();
}

function drawRace(cv, R, tNow, dpr) {
  const { w, h } = fitCanvas(cv, dpr);
  const g = cv.getContext('2d');
  const T = R.T;
  const L = trackLayer(T, w, h, dpr);
  const p = L.proj;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  g.drawImage(L.c, 0, 0, w, h);
  const rw = L.rw;
  R._cvW = w; R._cvH = h;
  /* ---- v1.9: the day on the tarmac, the boost strips, and the wind ---- */
  drawSurface(g, R, L, w, h, tNow);
  drawZoneFlow(g, R, L, tNow);
  drawWindTrack(g, R, L, w, h, tNow);
  /* read back by the tests: what the map is actually showing this frame */
  const wp = R._windPaint || {};
  R._vis = {
    windBands: (L.windBands || []).length,
    windRects: (L.windBands || []).map(b => ({ x0: +b.x0.toFixed(1), y0: +b.y0.toFixed(1), x1: +b.x1.toFixed(1), y1: +b.y1.toFixed(1) })),
    windArrows: wp.arrows || 0,
    windMoving: !!wp.moving,
    windOutside: !!(L.windBands || []).length && wp.bands === (L.windBands || []).length,
    trackBox: L.trackBox || null,
    wind: (R.wind && R.wind.kph > 0) ? R.wind.kind : 'calm',
    hot: +(clamp(((R.cond ? R.cond.surf : 30) - 32) / 14, 0, 1)).toFixed(2),
    warmAlpha: +(0.045 + 0.115 * clamp(((R.cond ? R.cond.surf : 30) - 24) / 22, 0, 1)).toFixed(3),
    cold: +(clamp((26 - (R.cond ? R.cond.surf : 30)) / 8, 0, 1)).toFixed(2),
    wet: +(R.weather.wet || 0).toFixed(2),
    zones: (L.zonePaints || []).length,
    flow: (L.zonePaints || []).length > 0
  };
  /* the car is now smaller than the road is wide: the track reads as a track
     and a pack runs down it instead of filling it up */
  const carW = clamp(rw * 0.88, 10, 16);
  /* a narrower body: two cars really do sit side by side on the asphalt, and
     the length-to-width ratio reads like a racer instead of a brick */
  const carHalf = carW * 0.25;

  // rain overlay
  if (R.weather.wet > 0.05) {
    g.save();
    g.globalAlpha = 0.10 + R.weather.wet * 0.16;
    g.fillStyle = '#1d5f77';
    g.fillRect(0, 0, w, h);
    g.restore();
    if (R.weather.wet > 0.15) {
      const rnd = mulberry32(31 + Math.floor(tNow * 3));
      g.strokeStyle = 'rgba(248,241,222,' + (0.30 + R.weather.wet * 0.35) + ')';
      g.lineWidth = 1;
      g.beginPath();
      for (let i = 0; i < 46; i++) {
        const x = rnd() * w, y = rnd() * h, l = 7 + rnd() * 12;
        g.moveTo(x, y); g.lineTo(x - l * 0.35, y + l);
      }
      g.stroke();
    }
  }

  // player trail
  const me = R.player;
  if (!me.dnf) {
    g.save();
    g.globalAlpha = 0.16;
    g.strokeStyle = PAL.red;
    g.lineWidth = Math.max(2, rw * 0.22);
    g.beginPath();
    for (let d = 0; d < 90; d += 6) {
      const s = (me.s - d + T.len) % T.len;
      const i = idxOf(T, s);
      const X = p.px(T.x[i]), Y = p.py(T.y[i]);
      if (d === 0) g.moveTo(X, Y); else g.lineTo(X, Y);
    }
    g.stroke();
    g.restore();
  }

  // banner first, as a compact strip along the top: the cars draw over it
  drawBanner(g, R, w, h);

  // cars behind first, player last
  const carFx = (c) => ({
    brake: c.brake || 0, boost: !!c.boosting, eco: !!c.ecoOn,
    comp: c.tyre ? c.tyre.comp : 'M', t: tNow, seed: c.num
  });
  const sorted = R.cars.slice().sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
  const badges = [];
  for (const c of sorted) {
    if (c.dnf) continue;
    const col = c.isPlayer ? PAL.red : c.col;
    const ch = carW * 0.40;
    /* a car being serviced is drawn on the pit lane, where it really is —
       rolling to its box, stopped in it, pulling out again */
    if (c.pitT > 0 && L.pit) {
      const q = pitPose(L.pit, c.pitU != null ? c.pitU : 0);
      const inBox = c.pitProg != null && c.pitProg > 0.30 && c.pitProg < 0.76;
      drawCarTop(g, q.X, q.Y, q.ang, carW * 0.86, carW * 0.42, col, c.body, c.isPlayer, false, carFx(c));
      c._X = q.X; c._Y = q.Y; c._ang = q.ang;
      g.save();
      const bw2 = Math.max(13, carW * 0.95);
      g.fillStyle = inBox ? PAL.gold : PAL.ink;
      g.fillRect(q.X - bw2 / 2, q.Y - carW * 0.62, bw2, 7);
      g.fillStyle = inBox ? PAL.ink : PAL.cream;
      g.font = '700 5.5px PWNum, Oswald, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(inBox ? 'PIT' : 'IN', q.X, q.Y - carW * 0.62 + 3.6);
      g.restore();
      continue;
    }
    const i = idxOf(T, c.s);
    const nx = -T.hy[i], ny = T.hx[i];
    /* draw-only jersey offset so cars in the same lane stay visually apart.
       lane + stagger stays inside 0.55 road-widths, so even three abreast
       through a corner sit on the asphalt */
    const stagger = ((c.num % 3) - 1) * rw * 0.055;
    const off = clamp(c.lane * rw * 0.26 + stagger, -rw * 0.30, rw * 0.30);
    const X = p.px(T.x[i]) + nx * off;
    const Y = p.py(T.y[i]) + ny * off;
    const ang = Math.atan2(T.hy[i], T.hx[i]);
    c._X = X; c._Y = Y; c._ang = ang; c._off = off;
    // shadow
    g.save();
    g.globalAlpha = 0.20; g.fillStyle = PAL.ink;
    g.beginPath(); g.ellipse(X + 0.8, Y + ch * 0.34, carW * 0.42, ch * 0.30, ang, 0, 6.283); g.fill();
    g.restore();
    // a thin cream rim only when there is traffic right there: at this size a
    // full halo turns a car into a white blob
    const near = R.cars.some(o => o !== c && !o.dnf && Math.abs(progOf(R, o) - progOf(R, c)) < 26);
    if (near) drawCarTop(g, X, Y, ang, carW * 1.07, ch * 1.16, col, c.body, c.isPlayer, true);
    drawCarTop(g, X, Y, ang, carW, ch * 1.10, col, c.body, c.isPlayer, false, carFx(c));
    /* ---- v1.7: braking sparks into the corner, and the DRS tag in the tow ---- */
    const spark = brakeSparkLevel(R, c);
    if (spark > 0) drawBrakeSparks(g, X, Y, ang, carW, spark, tNow, c.num);
    if (c.draftOn && c.v > 12 && c.isPlayer)
      drawTailTag(g, c, X, Y, ang, carW, tNow, !!c.inZone);
    const nearB = R.cars.some(o => o !== c && !o.dnf && Math.abs(progOf(R, o) - progOf(R, c)) < 30);
    if ((nearB && R.phase !== 'grid') || c.isPlayer) badges.push({ c, X, Y, carW, col, nx, ny, rw, near });    if (c.isPlayer) {
      g.save();
      g.strokeStyle = PAL.ink; g.lineWidth = 1.4;
      g.beginPath(); g.arc(X, Y, carW * 0.22, 0, 6.283); g.stroke();
      g.fillStyle = PAL.red; g.beginPath(); g.arc(X, Y, carW * 0.20, 0, 6.283); g.fill();
      g.fillStyle = PAL.cream;
      g.beginPath();
      g.moveTo(X + carW * 0.055, Y);
      g.lineTo(X - carW * 0.05, Y - carW * 0.055);
      g.lineTo(X - carW * 0.05, Y + carW * 0.055);
      g.closePath(); g.fill();
      g.restore();
      // chevron
      g.save();
      g.fillStyle = PAL.ink;
      g.beginPath();
      g.moveTo(X, Y - carW * 0.62);
      g.lineTo(X - carW * 0.16, Y - carW * 0.86);
      g.lineTo(X + carW * 0.16, Y - carW * 0.86);
      g.closePath(); g.fill();
      g.restore();
    }
  }
  // slipstream lines between a car and the one it is tucked in behind
  drawDraftLines(g, R, rw, tNow);
  /* the man the player is actually racing, threaded to his car */
  drawBattleLink(g, R, rw, tNow, carW);
  // car numbers — only where cars are fighting, laid out so they never cover each other
  const placed = [];
  badges.sort((a, b) => (b.c.isPlayer ? 1 : 0) - (a.c.isPlayer ? 1 : 0));
  for (const b of badges) {
    const txt = String(b.c.num);
    const side = (b.c.num % 2) ? 1 : -1;
    const d = b.rw * 0.62;
    let bx = b.X + b.nx * side * d;
    let by = b.Y + b.ny * side * d + (b.c.num % 3) * 2.5 - 3;
    bx = clamp(bx, 10, w - 10);
    by = clamp(by, 12, h - 6);
    if (placed.some(q => Math.abs(q[0] - bx) < 11 && Math.abs(q[1] - by) < 8)) continue;
    placed.push([bx, by]);
    const bw = txt.length > 1 ? 12 : 9;
    g.save();
    g.strokeStyle = 'rgba(27,23,18,0.45)'; g.lineWidth = 0.8;
    g.beginPath(); g.moveTo(b.X, b.Y); g.lineTo(bx, by); g.stroke();
    // compound dot beside the number, so the tyre is readable from the badge too
    const tc = TIRE[b.c.tyre.comp] ? TIRE[b.c.tyre.comp].color : PAL.gold;
    g.fillStyle = tc; g.strokeStyle = PAL.ink; g.lineWidth = 0.6;
    g.beginPath(); g.arc(bx - bw / 2 - 2.8, by - 1, 2.0, 0, 6.283); g.fill(); g.stroke();
    g.fillStyle = b.c.isPlayer ? PAL.red : PAL.cream;
    g.fillRect(bx - bw / 2, by - 5, bw, 8);
    g.strokeStyle = PAL.ink; g.lineWidth = 0.8;
    g.strokeRect(bx - bw / 2, by - 5, bw, 8);
    g.fillStyle = b.c.isPlayer ? PAL.cream : PAL.ink;
    g.font = '700 6px PWNum, Oswald, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.fillText(txt, bx, by + 1.4);
    g.restore();
  }
  /* v2.0: where the number badges ended up, so a test can prove the wind
     margin never runs under one */
  R._badgePts = placed.slice();
  // skid marks, smoke, sparks, and the pass pop-ups over the cars
  drawParts(g, R, p, rw);
  drawPops(g, R, p);
  /* nitro: pale streaks raking in from the edges while the boost burns, a
     trail of chevrons in the car's wake, and a cool wash at the rim */
  if (me.boostT > 0) {
    const bk = clamp(me.boostT / 2.2, 0, 1);
    const rnd0 = mulberry32(Math.floor(tNow * 22) + 7);
    g.save();
    g.globalAlpha = 0.16 + 0.40 * bk;
    g.strokeStyle = 'rgba(150,225,255,0.95)';
    g.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const a0 = rnd0() * 6.283;
      const rx = w * (0.34 + rnd0() * 0.30), ry = h * (0.30 + rnd0() * 0.30);
      const x0 = w / 2 + Math.cos(a0) * rx, y0 = h / 2 + Math.sin(a0) * ry;
      const len = 14 + rnd0() * 46;
      g.lineWidth = 1 + rnd0() * 1.7;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x0 + Math.cos(a0) * len, y0 + Math.sin(a0) * len * (ry / Math.max(1, rx)));
      g.stroke();
    }
    g.restore();
    /* v1.9: chevrons walking backwards through the wake */
    if (me._X != null) {
      const aN = me._ang || 0;
      const nxN = -Math.sin(aN), nyN = Math.cos(aN);
      g.save();
      g.strokeStyle = 'rgba(176,238,255,0.9)';
      g.lineCap = 'round';
      for (let k = 0; k < 3; k++) {
        const d0 = carW * (1.15 + k * 1.25) + ((tNow * 34 + k * 13) % 9);
        const cxN = me._X - Math.cos(aN) * d0, cyN = me._Y - Math.sin(aN) * d0;
        const tip = carW * 0.34;
        g.globalAlpha = 0.72 - k * 0.18;
        g.lineWidth = Math.max(1.2, carW * 0.09);
        g.beginPath();
        g.moveTo(cxN - nxN * carW * 0.30 - Math.cos(aN) * tip, cyN - nyN * carW * 0.30 - Math.sin(aN) * tip);
        g.lineTo(cxN, cyN);
        g.lineTo(cxN + nxN * carW * 0.30 - Math.cos(aN) * tip, cyN + nyN * carW * 0.30 - Math.sin(aN) * tip);
        g.stroke();
      }
      g.restore();
    }
    /* the rim cools down, so the speed reads at the edges of the eye too */
    if (!R._nitroVig || R._nitroVig.w !== w || R._nitroVig.h !== h) {
      const vg = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.30, w / 2, h / 2, Math.max(w, h) * 0.74);
      vg.addColorStop(0, 'rgba(110,210,255,0)');
      vg.addColorStop(1, 'rgba(86,176,255,1)');
      R._nitroVig = { w, h, g: vg };
    }
    g.save();
    g.globalAlpha = (0.08 + 0.16 * bk) * (0.7 + 0.3 * Math.sin(tNow * 9));
    g.fillStyle = R._nitroVig.g;
    g.fillRect(0, 0, w, h);
    g.restore();
  }

  // pass ring around my car
  const now = (typeof performance !== 'undefined' ? performance.now() : 0);
  if (R.highlight && !me.dnf) {
    const age = (now - (R.highlight.t0 || (R.highlight.t0 = now))) / 1400;
    if (age < 1) {
      const i = idxOf(T, me.s);
      const X = p.px(T.x[i]), Y = p.py(T.y[i]);
      g.save();
      g.globalAlpha = 1 - age;
      g.strokeStyle = PAL.gold; g.lineWidth = 2;
      g.beginPath(); g.arc(X, Y, carW * (0.5 + age * 1.6), 0, 6.283); g.stroke();
      g.fillStyle = PAL.ink;
      g.font = '700 13px PWNum, Oswald, sans-serif'; g.textAlign = 'center';
      g.fillText('P' + R.highlight.to, X, Y - carW * 0.75 - age * 12);
      g.restore();
      /* v1.9: the burst, so the move is felt and not only noted */
      if (R.highlight.type === 'pass') drawPassBurst(g, X, Y, me._ang || 0, carW, age);
    } else R.highlight = null;
  }
  if (R.phase === 'grid' || (R.goT != null && (R.t - R.goT) < 1.0)) {
    /* five F1 start lamps over the grid: they light one by one, then go out */
    const lit = R.phase === 'grid' ? (R.lightsLit || 0) : 0;
    const bw = Math.min(w * 0.46, 150), bh = clamp(h * 0.085, 18, 28);
    const bx = (w - bw) / 2, by = 4;
    g.save();
    g.globalAlpha = R.phase === 'grid' ? 1 : Math.max(0, 1 - (R.t - R.goT) / 1.0);
    g.fillStyle = 'rgba(27,23,18,0.90)';
    g.fillRect(bx, by, bw, bh);
    g.strokeStyle = PAL.ink; g.lineWidth = 2; g.strokeRect(bx, by, bw, bh);
    g.fillStyle = PAL.gold; g.fillRect(bx, by - 2.4, bw, 2.4);
    const n5 = 5, gap5 = bw / (n5 + 1), r5 = Math.min(gap5 * 0.42, bh * 0.33);
    for (let i = 0; i < n5; i++) {
      const cx = bx + gap5 * (i + 1), cy = by + bh / 2;
      g.beginPath(); g.arc(cx, cy, r5, 0, 6.283);
      g.fillStyle = i < lit ? '#ff3b28' : 'rgba(248,241,222,0.14)';
      if (i < lit) { g.shadowColor = '#ff5a3c'; g.shadowBlur = 10; }
      g.fill();
      g.shadowBlur = 0;
      g.strokeStyle = 'rgba(27,23,18,0.85)'; g.lineWidth = 1.1; g.stroke();
    }
    g.restore();
  }
  // sparks / events
  if (R.fx) {
    for (let i = R.fx.length - 1; i >= 0; i--) {
      const f = R.fx[i];
      const a = 1 - (tNow - f.t0) / f.life;
      if (a <= 0) { R.fx.splice(i, 1); continue; }
      g.save();
      g.globalAlpha = a;
      g.strokeStyle = f.col; g.lineWidth = 2;
      for (let k = 0; k < 6; k++) {
        const ang = f.a0 + k * 1.05;
        const d = (1 - a) * f.r;
        g.beginPath();
        g.moveTo(f.X + Math.cos(ang) * d * 0.5, f.Y + Math.sin(ang) * d * 0.5);
        g.lineTo(f.X + Math.cos(ang) * d, f.Y + Math.sin(ang) * d);
        g.stroke();
      }
      g.restore();
    }
  }
  /* finish flourish: confetti over the track and a few firework bursts */
  if (R.confettiAt) {
    const wnow = (typeof performance !== 'undefined' ? performance.now() : 0);
    const age = (wnow - R.confettiAt) / 1000;
    if (age >= 0 && age < 3.6) {
      const rndc = mulberry32(20261211);
      const cols = [PAL.red, PAL.gold, PAL.teal, PAL.cream, '#7a5cd0'];
      g.save();
      for (let i = 0; i < 96; i++) {
        const x0 = rndc() * w, sp = 70 + rndc() * 150, drift = (rndc() - 0.5) * 80;
        const ph = rndc() * 6.283;
        const x = x0 + drift * age + Math.sin(age * 3.1 + ph) * 9;
        const y = -14 + sp * age + 210 * age * age;
        if (y > h + 14 || x < -14 || x > w + 14) continue;
        g.save();
        g.translate(x, y); g.rotate(age * (2 + (i % 5)) + ph);
        g.globalAlpha = clamp(1.2 - age / 3.2, 0, 1);
        g.fillStyle = cols[i % cols.length];
        g.fillRect(-3, -5, 6, 10);
        g.restore();
      }
      for (let f = 0; f < 3; f++) {
        const k = (age - (0.25 + f * 0.42)) / 0.9;
        if (k < 0 || k > 1) continue;
        const fx2 = w * (0.22 + f * 0.28), fy2 = h * (0.28 + (f % 2) * 0.13);
        g.strokeStyle = cols[(f + 1) % cols.length];
        g.globalAlpha = 1 - k;
        g.lineWidth = 2;
        for (let s2 = 0; s2 < 12; s2++) {
          const a2 = s2 * 0.5236 + f;
          const d0 = (1 - k) * 8 + k * 30, d1 = d0 + 6 + 10 * (1 - k);
          g.beginPath();
          g.moveTo(fx2 + Math.cos(a2) * d0, fy2 + Math.sin(a2) * d0);
          g.lineTo(fx2 + Math.cos(a2) * d1, fy2 + Math.sin(a2) * d1);
          g.stroke();
        }
      }
      g.restore();
    }
  }
  /* v1.9: a fight that was just decided washes the map, once */
  drawFlash(g, R, w, h);
}

/* what the strip is showing right now — read by the draw code and by tests */
function focusState(R) {
  const me = R.player;
  const lead = me.pos === 1;
  const other = lead ? findBehind(R, me, 4000) : findAhead(R, me, 4000);
  const gapM = other ? Math.abs(progOf(R, other) - progOf(R, me)) : 0;
  const draft = !lead && gapM > 0 && gapM < 19 && (me.v || 0) > 15;
  return {
    me, other, lead, gapM, draft,
    gapS: gapM / Math.max(20, me.v || 40),
    battle: !!R.battle,
    label: me.boostT > 0 ? 'NITRO' : R.battle ? 'BATTLE' : draft ? 'SLIPSTREAM' : (me.mode === 'attack' ? 'PUSH' : me.mode === 'save' ? 'ECO' : '')
  };
}

/* focus strip: my car vs the car ahead, side view. The road moves under the
   cars at the speed the race clock says, the other car sits at its real
   distance, and the slipstream/push read as lines and flame between them. */
function drawFocus(cv, R, dpr) {
  const { w, h } = fitCanvas(cv, dpr);
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = PAL.ink; g.fillRect(0, 0, w, h);
  const st = focusState(R);
  const me = R.player;
  const v = me.v || 0;
  const baseY = h * 0.80;
  const carH = h * 0.48;
  const carW = carH * 2.1;
  const other = st.other;

  // ---- road surface: markers travel with the distance covered
  const roadTop = Math.max(4, baseY - carH * 0.74);
  g.fillStyle = '#26211a';
  g.fillRect(0, roadTop, w, h - roadTop);
  g.fillStyle = 'rgba(248,241,222,0.12)';
  g.fillRect(0, roadTop, w, 1);
  const gapPx = Math.max(18, w * 0.10);
  const shift = ((me.s || 0) * 6.4) % gapPx;
  g.strokeStyle = 'rgba(248,241,222,0.20)';
  g.lineWidth = Math.max(1.2, h * 0.022);
  for (let x = -shift; x < w + gapPx; x += gapPx) {
    g.beginPath(); g.moveTo(x, roadTop + 3); g.lineTo(x + gapPx * 0.36, roadTop + 3); g.stroke();
  }
  const shift2 = ((me.s || 0) * 9.5) % 24;
  g.strokeStyle = 'rgba(248,241,222,0.28)';
  g.lineWidth = 1;
  for (let x = -shift2; x < w + 24; x += 24) {
    g.beginPath(); g.moveTo(x, baseY + 2); g.lineTo(x + 11, baseY + 2); g.stroke();
  }
  // speed streaks: longer and brighter the faster the car is going
  const sp = clamp(v / 70, 0, 1.2);
  if (sp > 0.05) {
    g.strokeStyle = 'rgba(248,241,222,' + (0.08 + sp * 0.22).toFixed(3) + ')';
    g.lineWidth = 1;
    const rnd = mulberry32(Math.floor(R.t * 6) + 5);
    for (let i = 0; i < 12; i++) {
      const y = roadTop + 3 + rnd() * Math.max(2, baseY - roadTop - 5);
      const len = (10 + rnd() * 44) * (0.4 + sp);
      const x = rnd() * (w + 30) - 10;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - len, y); g.stroke();
    }
  }

  // ---- the other car at its real distance: 0 m on the gearbox, 120 m far away
  let otherX = null, otherSc = 1;
  if (other) {
    const t = clamp(st.gapM / 120, 0, 1);
    otherSc = 1 - 0.30 * t;
    otherX = Math.min(w * 0.50 + t * w * 0.38, w - 4 - carW * otherSc);
    g.save();
    g.globalAlpha = 0.94 - 0.42 * t;
    drawCarSide(g, otherX, baseY - carH * otherSc, carW * otherSc, carH * otherSc, other.col, other.body);
    g.restore();
  }
  // ---- my car
  const myX = w * 0.035;
  drawCarSide(g, myX, baseY - carH, carW, carH, PAL.red, me.body);
  // exhaust flame while pushing (blue when the nitro is lit)
  if (me.boosting || me.mode === 'attack') {
    g.save();
    const fy = baseY - carH * 0.20;
    const fl = (0.7 + 0.3 * Math.sin(R.t * 26)) * carH * (me.boostT > 0 ? 0.34 : 0.26);
    const grd = g.createLinearGradient(myX + carW * 0.03, 0, myX + carW * 0.03 - fl, 0);
    if (me.boostT > 0) {
      grd.addColorStop(0, 'rgba(226,250,255,0.98)');
      grd.addColorStop(0.45, 'rgba(96,206,255,0.82)');
      grd.addColorStop(1, 'rgba(96,60,210,0)');
    } else {
      grd.addColorStop(0, 'rgba(255,220,130,0.95)');
      grd.addColorStop(0.5, 'rgba(230,140,40,0.7)');
      grd.addColorStop(1, 'rgba(207,58,43,0)');
    }
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(myX + carW * 0.04, fy - carH * 0.10);
    g.lineTo(myX + carW * 0.03 - fl, fy);
    g.lineTo(myX + carW * 0.04, fy + carH * 0.10);
    g.closePath(); g.fill();
    g.restore();
  } else if (me.mode === 'save') {
    g.save();
    g.strokeStyle = 'rgba(86,160,190,0.75)';
    g.lineWidth = 1.2; g.setLineDash([3, 2.4]);
    g.beginPath(); g.arc(myX + carW * 0.5, baseY - carH * 0.40, carW * 0.56, 0, 6.283); g.stroke();
    g.restore();
  }
  // ---- slipstream lines and the label
  if (st.draft && otherX != null) {
    const yTop = baseY - carH * 0.20;
    const x1 = myX + carW * 0.99, x0 = otherX + 2;
    g.save();
    g.strokeStyle = 'rgba(252,248,236,0.55)';
    g.lineWidth = Math.max(1, h * 0.016);
    for (let k = 0; k < 3; k++) {
      const yy = yTop + k * (carH * 0.12);
      g.beginPath();
      g.moveTo(x0, yy);
      g.bezierCurveTo(x0 - (x0 - x1) * 0.33, yy - 2 + Math.sin(R.t * 7 + k) * 2,
        x1 + 12, yy + Math.sin(R.t * 7 + k + 1) * 1.5, x1, yy);
      g.stroke();
    }
    g.restore();
  }
  if (st.label) {
    g.save();
    g.fillStyle = st.label === 'BATTLE' ? PAL.red : st.label === 'SLIPSTREAM' ? PAL.gold : st.label === 'PUSH' ? '#ffb648' : st.label === 'NITRO' ? '#7ee2ff' : 'rgba(120,190,215,0.95)';
    g.font = '700 ' + Math.round(clamp(h * 0.135, 7, 10)) + 'px PWNum, Oswald, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    const cx = otherX != null ? (myX + carW * 1.0 + otherX) / 2 : w * 0.5;
    g.fillText(st.label, Math.max(40, Math.min(w - 40, cx)), baseY - carH * 0.86);
    g.restore();
  }

  // ---- labels: speed, who is where, and the gap in seconds and metres
  const fh = clamp(h * 0.15, 8, 10);
  g.save();
  g.font = '700 ' + fh + 'px PWNum, Oswald, sans-serif';
  g.fillStyle = PAL.gold; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.fillText(Math.round(v * 3.6) + ' KM/H', 5, fh + 1);
  g.fillStyle = 'rgba(248,241,222,0.62)'; g.textAlign = 'right';
  if (!other) g.fillText('P' + me.pos, w - 5, fh + 1);
  else {
    const nm = (other === st.other && !st.lead ? '앞차 ' : '뒤차 ') + other.name;
    g.fillText(nm + '  +' + st.gapS.toFixed(1) + 's · ' + st.gapM.toFixed(0) + 'm', w - 5, fh + 1);
  }
  if (me.pitT > 0) {
    g.fillStyle = PAL.gold; g.textAlign = 'center';
    g.fillText('PIT', w / 2, fh + 1);
  }
  g.restore();

  // ---- tyre chips and wear, both cars
  const barY = h - 6, barW = Math.min(w * 0.30, 120);
  const chip = (x, comp, wear, right) => {
    const t = TIRE[comp] || TIRE.M;
    g.fillStyle = t.color; g.strokeStyle = 'rgba(248,241,222,0.7)'; g.lineWidth = 0.8;
    const cw = clamp(h * 0.11, 6, 8);
    g.fillRect(x - (right ? cw : 0), barY - cw - 5, cw, cw); g.strokeRect(x - (right ? cw : 0), barY - cw - 5, cw, cw);
    g.font = '700 ' + Math.round(clamp(h * 0.11, 7, 9)) + 'px PWNum, Oswald, sans-serif';
    g.fillStyle = 'rgba(248,241,222,0.8)';
    g.textAlign = right ? 'right' : 'left';
    g.fillText(t.name + ' ' + Math.round(clamp(1 - wear, 0, 1) * 100) + '%', right ? x - cw - 3 : x + cw + 3, barY - 1);
    return cw;
  };
  const cw1 = chip(5, me.tyre.comp, me.wear, false);
  g.fillStyle = 'rgba(248,241,222,0.16)';
  g.fillRect(5 + cw1 + 46, barY - 4, barW - 46, 2.6);
  g.fillStyle = me.wear > 0.8 ? PAL.red : me.wear > 0.55 ? PAL.gold : PAL.cream;
  g.fillRect(5 + cw1 + 46, barY - 4, (barW - 46) * (1 - clamp(me.wear, 0, 1)), 2.6);
  if (other) {
    chip(w - 5, other.tyre.comp, other.wear, true);
  }
}


/* small circuit diagram for cards */
function drawMini(cv, T, col, bgCol) {
  const w = cv.width, h = cv.height;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, w, h);
  if (bgCol) { g.fillStyle = bgCol; g.fillRect(0, 0, w, h); }
  const p = makeProjector(T, w, h, Math.min(w, h) * 0.10);
  g.beginPath();
  for (let i = 0; i < T.n; i += 3) {
    const X = p.px(T.x[i]), Y = p.py(T.y[i]);
    if (i === 0) g.moveTo(X, Y); else g.lineTo(X, Y);
  }
  g.closePath();
  g.strokeStyle = col || PAL.ink;
  g.lineWidth = Math.max(2.4, Math.min(w, h) * 0.045);
  g.lineJoin = 'round';
  g.stroke();
  if (bgCol) {
    g.strokeStyle = bgCol; g.lineWidth *= 0.55; g.stroke();
  }
  g.fillStyle = PAL.red;
  g.beginPath(); g.arc(p.px(T.x[0]), p.py(T.y[0]), Math.max(2, Math.min(w, h) * 0.035), 0, 6.283); g.fill();
}

/* position graph for the result screen */
function drawPosGraph(cv, hist, laps, dpr) {
  const w = cv.clientWidth, h = cv.clientHeight;
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  g.fillStyle = 'rgba(27,23,18,0.06)'; g.fillRect(0, 0, w, h);
  if (!hist || hist.length < 2) {   // no laps to plot: say so instead of an empty box
    g.fillStyle = 'rgba(27,23,18,0.45)';
    g.font = '700 10px PWNum, Oswald, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('랩별 순위 없음 — 완주하지 못했습니다', w / 2, h / 2);
    return;
  }
  const padL = 16, padR = 6, padT = 8, padB = 12;
  const iw = w - padL - padR, ih = h - padT - padB;
  const yFor = (p) => padT + (p - 1) / 9 * ih;
  const xFor = (i) => padL + (laps <= 1 ? 0 : i / (laps - 1)) * iw;
  // grid lines
  g.strokeStyle = 'rgba(27,23,18,0.14)'; g.lineWidth = 0.8;
  for (let p = 1; p <= 10; p += 3) {
    g.beginPath(); g.moveTo(padL, yFor(p)); g.lineTo(w - padR, yFor(p)); g.stroke();
  }
  g.fillStyle = 'rgba(27,23,18,0.5)'; g.font = '700 8px Oswald,sans-serif'; g.textAlign = 'left';
  for (let p = 1; p <= 10; p += 3) g.fillText('P' + p, 2, yFor(p) + 3);
  // line
  g.strokeStyle = PAL.red; g.lineWidth = 2.4; g.lineJoin = 'round';
  g.beginPath();
  hist.forEach((p, i) => {
    const X = xFor(i), Y = yFor(clamp(p, 1, 10));
    if (i === 0) g.moveTo(X, Y); else g.lineTo(X, Y);
  });
  g.stroke();
  hist.forEach((p, i) => {
    g.fillStyle = PAL.paper; g.beginPath(); g.arc(xFor(i), yFor(clamp(p, 1, 10)), 2.6, 0, 6.283); g.fill();
    g.strokeStyle = PAL.ink; g.lineWidth = 1; g.stroke();
  });
}

/* lap-by-lap position graph that fills the space under the timing tower */
function drawLapGraph(cv, R, dpr) {
  const w = Math.max(2, cv.clientWidth), h = Math.max(2, cv.clientHeight);
  if (w < 40 || h < 24) return;
  const bw = Math.round(w * dpr), bh = Math.round(h * dpr);
  if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  g.fillStyle = 'rgba(27,23,18,0.05)'; g.fillRect(0, 0, w, h);
  const padL = 16, padR = 8, padT = 11, padB = 5;
  const iw = Math.max(10, w - padL - padR), ih = Math.max(8, h - padT - padB);
  const me = R.player;
  const hist = me.posHist.slice(0, R.laps);
  hist.push(me.pos);
  const n = Math.max(2, R.laps);
  const xFor = (i) => padL + (i / (n - 1)) * iw;
  const yFor = (p) => padT + ((clamp(p, 1, 10) - 1) / 9) * ih;
  g.fillStyle = 'rgba(29,95,119,0.10)'; g.fillRect(padL, padT - 2, iw, ih / 9 + 2);
  g.strokeStyle = 'rgba(27,23,18,0.16)'; g.lineWidth = 0.6;
  g.beginPath(); g.moveTo(padL, yFor(3)); g.lineTo(w - padR, yFor(3)); g.stroke();
  const ahead = findAhead(R, me, 6000);
  if (ahead && ahead.posHist.length) {
    g.strokeStyle = 'rgba(27,23,18,0.30)'; g.lineWidth = 1;
    g.beginPath();
    const ah = ahead.posHist.slice(0, R.laps).concat([ahead.pos]);
    ah.forEach((p, i) => { const X = xFor(i), Y = yFor(p); i ? g.lineTo(X, Y) : g.moveTo(X, Y); });
    g.stroke();
  }
  g.strokeStyle = PAL.red; g.lineWidth = 2; g.lineJoin = 'round';
  g.beginPath();
  hist.forEach((p, i) => { const X = xFor(i), Y = yFor(p); i ? g.lineTo(X, Y) : g.moveTo(X, Y); });
  g.stroke();
  hist.forEach((p, i) => {
    g.fillStyle = PAL.paper; g.beginPath(); g.arc(xFor(i), yFor(p), 2.1, 0, 6.283); g.fill();
    g.strokeStyle = PAL.ink; g.lineWidth = 0.8; g.stroke();
  });
  g.fillStyle = 'rgba(27,23,18,0.55)'; g.font = '700 7px PWNum, Oswald, sans-serif'; g.textAlign = 'left';
  g.fillText('P1', 1, padT + 3);
  g.fillText('P10', 1, padT + ih + 2);
  g.textAlign = 'right'; g.fillStyle = PAL.red2; g.font = '700 8px PWNum, Oswald, sans-serif';
  g.fillText('랩별 순위', w - padR, padT + 1);
}
