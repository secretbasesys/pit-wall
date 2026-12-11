/* ============ audio: small synth ============ */
'use strict';

const AUD = {
  ctx: null, master: null, muted: false, bgmTimer: null, step: 0, mood: null, nextT: 0,
  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.7;
    this.master.connect(this.ctx.destination);
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = 0.85;
    this.sfxBus.connect(this.master);
    this.bgmBus = this.ctx.createGain();
    this.bgmBus.gain.value = 0.34;
    this.bgmBus.connect(this.master);
  },
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); },
  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.7;
  },
  blip(freq, dur, type, vol, when, slideTo) {
    if (!this.ctx) return;
    const t = when || this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.sfxBus || this.master);
    o.start(t); o.stop(t + dur + 0.02);
  },
  noise(dur, vol, when, hp) {
    if (!this.ctx) return;
    const t = when || this.ctx.currentTime;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const g = this.ctx.createGain(); g.gain.value = vol || 0.2;
    const f = this.ctx.createBiquadFilter();
    f.type = hp ? 'highpass' : 'lowpass';
    f.frequency.value = hp || 1600;
    src.connect(f); f.connect(g); g.connect(this.sfxBus || this.master);
    src.start(t);
  },
  play(name) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    switch (name) {
      case 'tap': this.blip(520, 0.05, 'square', 0.10); break;
      case 'ok': this.blip(660, 0.07, 'square', 0.12); this.blip(990, 0.09, 'square', 0.10, t + 0.06); break;
      case 'back': this.blip(330, 0.07, 'square', 0.09); break;
      case 'count': this.blip(440, 0.12, 'square', 0.16); break;
      case 'go': this.blip(880, 0.30, 'square', 0.18, t, 660); this.noise(0.2, 0.12, t, 2200); break;
      case 'pass': this.blip(700, 0.08, 'triangle', 0.16, t, 1200); break;
      case 'lost': this.blip(500, 0.10, 'triangle', 0.13, t, 320); break;
      case 'crash': this.noise(0.32, 0.34, t, 300); this.blip(90, 0.22, 'sawtooth', 0.16); break;
      case 'pit': this.noise(0.18, 0.16, t, 900); this.blip(220, 0.18, 'square', 0.12, t + 0.05, 150); break;
      case 'radio': this.noise(0.10, 0.10, t, 2600); this.blip(1200, 0.05, 'square', 0.06); break;
      case 'win': [523, 659, 784, 1046].forEach((f, i) => this.blip(f, 0.20, 'square', 0.15, t + i * 0.11)); break;
      case 'lose': [392, 330, 262].forEach((f, i) => this.blip(f, 0.26, 'triangle', 0.14, t + i * 0.14)); break;
      case 'cash': this.blip(1046, 0.07, 'square', 0.12); this.blip(1318, 0.10, 'square', 0.10, t + 0.06); break;
      case 'boost': this.blip(180, 0.30, 'sawtooth', 0.15, t, 900); this.noise(0.32, 0.16, t, 900); this.blip(1320, 0.12, 'square', 0.07, t + 0.06); break;
      case 'combo': this.blip(880, 0.06, 'square', 0.13); this.blip(1174, 0.07, 'square', 0.12, t + 0.06); this.blip(1568, 0.10, 'square', 0.11, t + 0.12); break;
      case 'fast': [659, 880, 1174, 1568].forEach((f, i) => this.blip(f, 0.14, 'triangle', 0.12, t + i * 0.07)); break;
      case 'pitgreat': this.noise(0.10, 0.18, t, 1400); this.blip(880, 0.08, 'square', 0.13, t + 0.04); this.blip(1320, 0.12, 'square', 0.11, t + 0.10); break;
    }
  },
  /* tiny 8-step sequencer */
  bgm(mood) {
    if (!this.ctx || this.mood === mood) return;
    this.mood = mood;
    this.step = 0;
    this.nextT = this.ctx.currentTime + 0.05;
    if (this.bgmTimer) clearInterval(this.bgmTimer);
    const spb = mood === 'race' ? 0.145 : 0.20;
    this.bgmTimer = setInterval(() => this.sched(spb), 120);
  },
  stopBgm() { if (this.bgmTimer) clearInterval(this.bgmTimer); this.bgmTimer = null; this.mood = null; },
  sched(spb) {
    if (!this.ctx || this.muted) { this.nextT = this.ctx ? this.ctx.currentTime + spb * 4 : 0; return; }
    const t0 = Math.max(this.nextT, this.ctx.currentTime);
    const race = this.mood === 'race';
    const chords = race
      ? [[110, 165, 220], [98, 147, 196], [87, 131, 175], [98, 147, 196]]
      : [[131, 196, 262], [117, 175, 233], [98, 147, 196], [110, 165, 220]];
    const bar = Math.floor(this.step / 8) % 4;
    const s = this.step % 8;
    const ch = chords[bar];
    const t = t0 + this.step * spb;
    if (s === 0) {
      ch.forEach((f, i) => this.bgmNote(f, spb * 7.5, 'triangle', 0.05 - i * 0.008, t));
      this.bgmNote(ch[0] / 2, spb * 3.6, 'sine', 0.075, t);
    }
    if (s === 4) this.bgmNote(ch[0] / 2, spb * 3.2, 'sine', 0.06, t);
    if (s % 2 === 0) this.bgmHat(t, race ? 0.026 : 0.018);
    if (race && s === 6) this.bgmNote(ch[2] * 2, spb * 0.9, 'square', 0.022, t);
    this.step++;
    this.nextT = t + spb;
  },
  bgmNote(f, dur, type, vol, when) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(vol, when + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(g); g.connect(this.bgmBus);
    o.start(when); o.stop(when + dur + 0.05);
  },
  bgmHat(when, vol) {
    const len = Math.floor(this.ctx.sampleRate * 0.05);
    const b = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = b;
    const g = this.ctx.createGain(); g.gain.value = vol;
    const f = this.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 6500;
    src.connect(f); f.connect(g); g.connect(this.bgmBus);
    src.start(when);
  }
};
