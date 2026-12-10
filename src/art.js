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

/* static circuit layer (bg + road + kerbs + start line), cached per size */
const LAYER = {};
function trackLayer(T, w, h, dpr) {
  const key = T.def.id + '|' + w + '|' + h + '|' + dpr;
  if (LAYER[key]) return LAYER[key];
  const c = document.createElement('canvas');
  c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  const rw0 = Math.max(9, Math.min(26, Math.min(w, h) * 0.055));
  const p = makeProjector(T, w, h, Math.max(13, Math.min(w, h) * 0.05) + rw0 * 0.62);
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
  const rw = Math.max(9, Math.min(26, Math.min(w, h) * 0.055));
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
  // start / finish
  const X0 = p.px(T.x[0]), Y0 = p.py(T.y[0]);
  const ang = Math.atan2(T.hy[0], T.hx[0]);
  g.save();
  g.translate(X0, Y0); g.rotate(ang);
  const cells = 6, cw = rw / cells;
  for (let a = 0; a < cells; a++) for (let b = 0; b < 2; b++) {
    g.fillStyle = ((a + b) % 2) ? PAL.ink : '#f4ead2';
    g.fillRect(b * cw - cw, -rw / 2 + a * cw, cw, cw);
  }
  g.restore();
  LAYER[key] = { c, proj: p, rw };
  return LAYER[key];
}

/* main race drawing */
function fitCanvas(cv, dpr) {
  const w = Math.max(2, cv.clientWidth), h = Math.max(2, cv.clientHeight);
  const bw = Math.round(w * dpr), bh = Math.round(h * dpr);
  if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
  return { w, h };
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
  const carW = clamp(rw * 1.95, 18, 30);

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

  // cars behind first, player last
  const sorted = R.cars.slice().sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
  const badges = [];
  for (const c of sorted) {
    if (c.dnf) continue;
    const i = idxOf(T, c.s);
    const dir = T.hx[i] >= 0 ? 1 : -1;
    const nx = -T.hy[i], ny = T.hx[i];
    // draw-only jersey offset so cars in the same lane stay visually apart
    const stagger = ((c.num % 3) - 1) * rw * 0.20;
    const off = c.lane * rw * 0.78 + stagger;
    const X = p.px(T.x[i]) + nx * off;
    const Y = p.py(T.y[i]) + ny * off;
    const col = c.isPlayer ? PAL.red : c.col;
    const sprite = tinted(c.carImg, col, 120, 60);
    const ch = carW * 0.5;
    // shadow
    g.save();
    g.globalAlpha = 0.22; g.fillStyle = PAL.ink;
    g.beginPath(); g.ellipse(X, Y + ch * 0.52, carW * 0.42, ch * 0.20, 0, 0, 6.283); g.fill();
    g.restore();
    if (sprite) {
      g.save();
      g.translate(X, Y);
      g.scale(dir, 1);
      // every car gets a cream halo: in a pack the silhouettes still separate
      const halo = tinted(c.carImg, 'rgba(248,241,222,0.92)', 120, 60);
      if (halo) {
        const o = c.isPlayer ? 1.5 : 1.25;
        g.drawImage(halo, -carW / 2 - o, -ch * 0.62 - o, carW + o * 2, ch * 1.24 + o * 2);
      }
      g.drawImage(sprite, -carW / 2, -ch * 0.62, carW, ch * 1.24);
      g.restore();
    }
    // team colour fin so a bunch is a set of colours, not a black mass
    g.save();
    g.fillStyle = col;
    g.fillRect(X - 1.2, Y + ch * 0.30, 2.4, carW * 0.16);
    g.restore();
    const near = R.cars.some(o => o !== c && !o.dnf && Math.abs(progOf(R, o) - progOf(R, c)) < 30);
    if (near || c.isPlayer) badges.push({ c, X, Y, carW, col, nx, ny, rw, near });
    if (c.isPlayer) {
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
    } else if (c.pitT > 0) {
      g.save(); g.globalAlpha = 0.9; g.fillStyle = PAL.gold;
      g.fillRect(X - 2, Y - carW * 0.75, 4, 4); g.restore();
    }
  }
  // car numbers — only where cars are fighting, laid out so they never cover each other
  const placed = [];
  badges.sort((a, b) => (b.c.isPlayer ? 1 : 0) - (a.c.isPlayer ? 1 : 0));
  for (const b of badges) {
    const txt = String(b.c.num);
    const side = (b.c.num % 2) ? 1 : -1;
    const d = b.rw * 0.85;
    let bx = b.X + b.nx * side * d;
    let by = b.Y + b.ny * side * d + (b.c.num % 3) * 2.5 - 3;
    bx = clamp(bx, 10, w - 10);
    by = clamp(by, 12, h - 6);
    if (placed.some(q => Math.abs(q[0] - bx) < 12 && Math.abs(q[1] - by) < 9)) continue;
    placed.push([bx, by]);
    const bw = txt.length > 1 ? 14 : 10;
    g.save();
    g.strokeStyle = 'rgba(27,23,18,0.45)'; g.lineWidth = 0.8;
    g.beginPath(); g.moveTo(b.X, b.Y); g.lineTo(bx, by); g.stroke();
    g.fillStyle = b.c.isPlayer ? PAL.red : PAL.cream;
    g.fillRect(bx - bw / 2, by - 6, bw, 10);
    g.strokeStyle = PAL.ink; g.lineWidth = 0.9;
    g.strokeRect(bx - bw / 2, by - 6, bw, 10);
    g.fillStyle = b.c.isPlayer ? PAL.cream : PAL.ink;
    g.font = '700 7px PWNum, Oswald, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.fillText(txt, bx, by + 2);
    g.restore();
  }

  // lap banner / pass popup
  const now = (typeof performance !== 'undefined' ? performance.now() : 0);
  if (R.banner) {
    const a = 1 - (now - R.banner.t0) / R.banner.dur;
    if (a > 0) {
      g.save();
      g.globalAlpha = Math.min(1, a * 1.6);
      g.fillStyle = 'rgba(27,23,18,0.82)';
      g.fillRect(0, h * 0.36, w, Math.max(34, h * 0.14));
      g.fillStyle = PAL.cream;
      g.font = '700 ' + Math.round(Math.min(w, h) * 0.11) + 'px PWNum, Oswald, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(R.banner.text, w / 2, h * 0.36 + Math.max(34, h * 0.14) / 2);
      g.restore();
    } else R.banner = null;
  }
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
    } else R.highlight = null;
  }
  if (R.phase === 'grid') {
    const n = Math.max(1, Math.ceil(3 - (R.gridT || 0) / Math.max(1, R.timeScale)));
    g.save();
    g.fillStyle = 'rgba(27,23,18,0.55)'; g.fillRect(0, 0, w, h);
    g.fillStyle = PAL.cream;
    g.font = '700 ' + Math.round(Math.min(w, h) * 0.30) + 'px PWNum, Oswald, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(n), w / 2, h / 2);
    g.font = '700 10px PWNum, Oswald, sans-serif';
    g.fillStyle = PAL.gold;
    g.fillText('GET READY', w / 2, h / 2 + Math.min(w, h) * 0.22);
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
}

/* focus strip: my car vs the car ahead, side view */
function drawFocus(cv, R, dpr) {
  const { w, h } = fitCanvas(cv, dpr);
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = PAL.ink; g.fillRect(0, 0, w, h);
  const me = R.player;
  const ahead = findAhead(R, me, 6000);
  const aheadGap = ahead ? progOf(R, ahead) - progOf(R, me) : 0;
  const nearAhead = ahead && aheadGap < 420 ? ahead : null;
  // speed streaks
  g.save();
  g.strokeStyle = 'rgba(248,241,222,0.13)'; g.lineWidth = 1;
  const rnd = mulberry32(Math.floor(Date.now() / 90) + 7);
  for (let i = 0; i < 16; i++) {
    const y = rnd() * h, x = rnd() * w, l = 12 + rnd() * 40;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x - l, y); g.stroke();
  }
  g.restore();
  const carH = h * 0.52;
  const carW = carH * 2.1;
  const baseY = h * 0.60;
  // rival ahead (behind, smaller, faded)
  if (nearAhead) {
    const s2 = tinted(nearAhead.carImg, 'rgba(248,241,222,0.38)', 120, 60);
    if (s2) g.drawImage(s2, w * 0.56, baseY - carH * 0.72, carW * 0.78, carH * 0.78 * 0.62);
  }
  const s1 = tinted(me.carImg, PAL.red, 120, 60);
  if (s1) g.drawImage(s1, w * 0.06, baseY - carH, carW, carH);
  // ground
  g.fillStyle = 'rgba(248,241,222,0.45)';
  g.fillRect(0, baseY + 1, w, 1);
  // labels
  g.font = '700 10px PWNum, Oswald, sans-serif';
  g.fillStyle = PAL.gold; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.fillText(Math.round(me.v * 3.6) + ' KM/H', 5, 11);
  g.font = '700 9px PWNum, Oswald, sans-serif';
  g.fillStyle = 'rgba(248,241,222,0.55)'; g.textAlign = 'right';
  if (me.pos === 1) g.fillText('선두', w - 5, 11);
  else if (ahead) g.fillText((aheadGap > 0 ? '+' + (aheadGap / Math.max(22, me.v)).toFixed(1) + 's ' : '') + ahead.name, w - 5, 11);
  else g.fillText('P' + me.pos, w - 5, 11);
  // tyre bars
  const bw = w * 0.34, by = h - 7;
  g.fillStyle = 'rgba(248,241,222,0.16)'; g.fillRect(5, by, bw, 4);
  g.fillStyle = me.wear > 0.8 ? PAL.red : me.wear > 0.55 ? PAL.gold : PAL.cream;
  g.fillRect(5, by, bw * (1 - clamp(me.wear, 0, 1)), 4);
  if (nearAhead) {
    const ax = w - 5 - bw;
    g.fillStyle = 'rgba(248,241,222,0.16)'; g.fillRect(ax, by, bw, 4);
    g.fillStyle = 'rgba(248,241,222,0.55)';
    g.fillRect(ax, by, bw * (1 - clamp(nearAhead.wear, 0, 1)), 4);
  }
  g.font = '700 8px PWNum, Oswald, sans-serif';
  g.fillStyle = 'rgba(248,241,222,0.65)'; g.textAlign = 'left';
  g.fillText(TIRE[me.tyre.comp].name + ' ' + Math.round(clamp(1 - me.wear, 0, 1) * 100) + '%', 5, by - 4);
  g.textAlign = 'right';
  if (nearAhead) g.fillText(TIRE[nearAhead.tyre.comp].name + ' ' + Math.round(clamp(1 - nearAhead.wear, 0, 1) * 100) + '%', w - 5, by - 4);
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
