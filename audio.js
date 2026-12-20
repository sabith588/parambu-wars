// Parambu Wars sound: every sound and the music is synthesised with the Web Audio API,
// so there are no audio files to download and no copyright worries.

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicRunning = false;
    try { this.muted = localStorage.getItem('pw_muted') === '1'; } catch (e) { /* ignore */ }
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.9; this.master.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.gain.value = 0.75; this.sfx.connect(this.master);
    // small outdoor reverb so shots and booms have a tail
    const rl = Math.floor(c.sampleRate * 1.3), ir = c.createBuffer(2, rl, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < rl; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / rl, 3.2); }
    const cv = c.createConvolver(); cv.buffer = ir; const rg = c.createGain(); rg.gain.value = 0.22;
    this.sfx.connect(rg); rg.connect(cv); cv.connect(this.master);
    this.music = c.createGain(); this.music.gain.value = 0.2; this.music.connect(this.master);
    const len = c.sampleRate * 1.5, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    // jetpack loop
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 520; f.Q.value = 0.7;
    this.jetGain = c.createGain(); this.jetGain.gain.value = 0;
    src.connect(f); f.connect(this.jetGain); this.jetGain.connect(this.sfx); src.start();
  }

  setMuted(m) {
    this.muted = m;
    try { localStorage.setItem('pw_muted', m ? '1' : '0'); } catch (e) { /* ignore */ }
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.02);
  }

  _t(freq, type, dur, vol, to, delay = 0, dest) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || this.sfx); o.start(t); o.stop(t + dur + 0.03);
  }

  _n(dur, vol, f0, f1, type = 'lowpass', delay = 0, q = 1, dest) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = type; f.frequency.setValueAtTime(f0, t); f.Q.value = q;
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest || this.sfx); s.start(t, Math.random() * 0.4); s.stop(t + dur + 0.03);
  }

  play(name, v = 1) {
    if (!this.ctx || this.muted || v < 0.03) return;
    switch (name) {
      case 'blaster': this._n(0.05, 0.55 * v, 5000, 1500, 'highpass'); this._n(0.12, 0.45 * v, 2400, 500, 'bandpass', 0, 1.5); this._t(900, 'sawtooth', 0.09, 0.22 * v, 140); this._t(140, 'sine', 0.12, 0.5 * v, 50); break;
      case 'launch': this._t(190, 'sine', 0.28, 0.6 * v, 55); this._n(0.18, 0.3 * v, 800, 200); break;
      case 'rocket': this._n(0.55, 0.45 * v, 2400, 300, 'bandpass'); this._t(320, 'sawtooth', 0.45, 0.18 * v, 90); break;
      case 'explode': this._n(1.4, 1.1 * v, 1400, 60); this._t(80, 'sine', 0.9, 1.0 * v, 24); this._n(0.3, 0.7 * v, 4000, 600, 'highpass'); this._n(0.6, 0.5 * v, 300, 40, 'lowpass', 0.05); [0.25, 0.45, 0.7].forEach(d => this._n(0.08, 0.25 * v, 2500, 800, 'bandpass', d)); break;
      case 'smoke': this._n(0.5, 0.45 * v, 1500, 300, 'bandpass'); break;
      case 'reload': this._n(0.04, 0.4 * v, 3500, 3500, 'highpass'); this._n(0.05, 0.4 * v, 2600, 2600, 'highpass', 0.14); this._t(180, 'square', 0.05, 0.12 * v, 120, 0.3); break;
      case 'empty': this._n(0.03, 0.3 * v, 3000, 3000, 'highpass'); break;
      case 'pickup': [660, 880, 1320].forEach((f, i) => this._t(f, 'triangle', 0.09, 0.3 * v, 0, i * 0.07)); break;
      case 'hit': this._t(1700, 'sine', 0.05, 0.3 * v, 1000); break;
      case 'hurt': this._t(240, 'sawtooth', 0.2, 0.3 * v, 90); this._n(0.1, 0.2 * v, 900, 400); break;
      case 'jump': this._t(300, 'sine', 0.13, 0.2 * v, 620); break;
      case 'land': this._n(0.08, 0.25 * v, 400, 120); break;
      case 'throw': this._n(0.18, 0.25 * v, 600, 1800, 'bandpass'); break;
      case 'tick': this._t(1400, 'square', 0.03, 0.12 * v); break;
      case 'ko': [523, 659, 784, 1047].forEach((f, i) => this._t(f, 'square', 0.1, 0.2 * v, 0, i * 0.07)); break;
      case 'die': this._t(330, 'sawtooth', 0.5, 0.3 * v, 60); break;
      case 'win': [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this._t(f, 'triangle', 0.16, 0.3 * v, 0, i * 0.12)); break;
      case 'step': this._n(0.05, 0.18 * v, 700 + Math.random() * 300, 200); break;
      case 'ricochet': this._t(2800, 'sine', 0.18, 0.18 * v, 900); this._n(0.05, 0.2 * v, 4000, 4000, 'highpass'); break;
      case 'select': this._t(900, 'triangle', 0.06, 0.2 * v, 1200); break;
    }
  }

  // ---- voices: formant-synthesised human sounds ("Ayyo!", ouch, cheer, scream)
  _voice(syl, dur, p0, p1, vol, delay = 0, breath = 0.15) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain(), vib = c.createOscillator(), vg = c.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(p0, t); o.frequency.linearRampToValueAtTime(p1, t + dur);
    vib.frequency.value = 5.5; vg.gain.value = p0 * 0.02; vib.connect(vg); vg.connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.04); g.gain.setValueAtTime(vol, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const mix = c.createGain(); mix.gain.value = 1; o.connect(mix);
    const fil = [0, 1, 2].map(i => { const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = [6, 9, 12][i]; const fg = c.createGain(); fg.gain.value = [1, 0.7, 0.35][i]; mix.connect(f); f.connect(fg); fg.connect(g); return f; });
    syl.forEach((fm, k) => { const at = t + dur * (k / syl.length) * 0.9; fil.forEach((f, i) => { if (k === 0) f.frequency.setValueAtTime(fm[i], t); else f.frequency.linearRampToValueAtTime(fm[i], at + 0.05); }); });
    g.connect(this.sfx); o.start(t); vib.start(t); o.stop(t + dur + 0.05); vib.stop(t + dur + 0.05);
    if (breath) this._n(dur * 0.9, breath * vol, 1800, 1200, 'bandpass', delay, 1.2);
  }
  voice(kind, v = 1, female = false) {
    if (!this.ctx || this.muted || v < 0.04) return;
    const k = female ? 1.7 : 1, A = [800, 1250, 2600], I = [310, 2250, 3000], O = [480, 850, 2500], U = [330, 800, 2300], E = [520, 1900, 2600];
    const j = 1 + (Math.random() - 0.5) * 0.12;
    switch (kind) {
      case 'ayyo': this._voice([A, A, I, O, O], 0.8, 190 * k * j, 105 * k, 0.55 * v); break;        // അയ്യോ
      case 'ouch': this._voice([A, E], 0.22, 210 * k * j, 150 * k, 0.5 * v); break;
      case 'scream': this._voice([A, O, A], 1.1, 330 * k * j, 520 * k, 0.5 * v, 0, 0.3); break;
      case 'cheer': this._voice([U, O], 0.55, 170 * k * j, 290 * k, 0.5 * v); this._voice([A, I], 0.4, 200 * k, 260 * k, 0.4 * v, 0.5); break; // hoy!
      case 'adipoli': this._voice([A, U], 0.17, 175 * k * j, 190 * k, 0.5 * v); this._voice([I, O], 0.16, 190 * k, 175 * k, 0.5 * v, 0.2); this._voice([A, I], 0.14, 190 * k, 170 * k, 0.5 * v, 0.38); this._voice([O, I], 0.3, 200 * k, 150 * k, 0.5 * v, 0.55); break;
    }
  }
  // optional: speak Malayalam text with the system voice when one exists
  say(text) {
    try {
      if (this.muted || !window.speechSynthesis) return false;
      const vs = speechSynthesis.getVoices().filter(x => /^ml/i.test(x.lang)); if (!vs.length) return false;
      const u = new SpeechSynthesisUtterance(text); u.voice = vs[0]; u.lang = vs[0].lang; u.rate = 1.1; speechSynthesis.cancel(); speechSynthesis.speak(u); return true;
    } catch (e) { return false; }
  }

  jet(level) {
    if (!this.ctx) return;
    this.jetGain.gain.setTargetAtTime(this.muted ? 0 : level * 0.35, this.ctx.currentTime, 0.05);
  }

  // ---- music: an original chenda-style loop (drums + Mohanam-scale pluck melody)
  startMusic() {
    if (!this.ctx || this.musicRunning) return;
    this.musicRunning = true;
    this.step = 0;
    this.nextT = this.ctx.currentTime + 0.1;
    this.timer = setInterval(() => this._schedule(), 30);
  }
  stopMusic() { this.musicRunning = false; clearInterval(this.timer); }

  _schedule() {
    const c = this.ctx, stepDur = 60 / 126 / 4;
    while (this.nextT < c.currentTime + 0.15) { this._step(this.step, this.nextT - c.currentTime); this.step++; this.nextT += stepDur; }
  }

  _step(n, delay) {
    const s = n % 16, bar = Math.floor(n / 16) % 4, m = this.music;
    const A = [3, 0, 2, 2, 0, 2, 3, 0, 2, 0, 2, 3, 0, 2, 0, 2], Bp = [3, 0, 2, 2, 0, 2, 3, 0, 2, 2, 3, 3, 2, 3, 2, 3];
    const pat = (bar % 2 === 1 ? Bp : A)[s];
    if (pat) {
      this._n(0.05, 0.22 * (pat === 3 ? 1.3 : 0.8), 2600, 1500, 'bandpass', delay, 2, m);
      this._t(pat === 3 ? 340 : 260, 'sine', 0.09, 0.3, 140, delay, m);
    }
    if (s === 0 || s === 10) { this._t(120, 'sine', 0.3, 0.7, 48, delay, m); }
    if (s === 6 || s === 14) { this._t(100, 'sine', 0.2, 0.35, 50, delay, m); }
    if (s % 2 === 0) this._n(0.03, 0.06, 7000, 7000, 'highpass', delay, 1, m);
    const roots = [130.8, 130.8, 98, 110];
    if (s === 0 || s === 6 || s === 8 || s === 14) this._t(roots[bar], 'triangle', 0.22, 0.4, 0, delay, m);
    const mel = {
      0: [4, 2], 2: [7, 2], 4: [9, 3], 8: [12, 2], 10: [9, 2], 12: [7, 4], 16: [4, 2], 18: [7, 2], 20: [4, 2], 22: [2, 2], 24: [0, 6],
      32: [7, 2], 34: [9, 2], 36: [12, 3], 40: [14, 2], 42: [12, 2], 44: [9, 4], 48: [7, 2], 50: [4, 2], 52: [2, 2], 54: [4, 2], 56: [0, 8],
    };
    const e = mel[n % 64];
    if (e) this._t(523.25 * Math.pow(2, e[0] / 12), 'triangle', 0.09 * e[1] + 0.12, 0.22, 0, delay, m);
  }
}
