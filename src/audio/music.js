/**
 * Cheerful Chenda-style Kerala percussion loop using Web Audio API.
 * Starts on first user click, supports mute button and 'M' key.
 */
export class MusicManager {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.muted = false;
    this.started = false;
    this.timerId = null;
    this.step = 0;

    this.muteBtn = document.getElementById('muteBtn');
    if (this.muteBtn) {
      this.muteBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleMute();
      });
    }

    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyM') {
        this.toggleMute();
      }
    });

    const startOnFirstClick = () => {
      this.start();
      window.removeEventListener('pointerdown', startOnFirstClick);
    };
    window.addEventListener('pointerdown', startOnFirstClick);
  }

  start() {
    if (this.started) return;
    this.started = true;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.18;
    this.masterGain.connect(this.ctx.destination);

    // 140 BPM 16th-note Chenda-style groove
    const stepMs = (60 / 140 / 2) * 1000;
    this.timerId = setInterval(() => this._tick(), stepMs);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : 0.18,
        this.ctx.currentTime,
        0.02
      );
    }
    if (this.muteBtn) {
      this.muteBtn.textContent = this.muted ? '🔇' : '🔊';
    }
  }

  _tick() {
    if (!this.ctx || this.ctx.state === 'suspended') {
      this.ctx?.resume();
    }
    if (this.muted || !this.ctx) return;

    const now = this.ctx.currentTime;
    const s = this.step % 8;

    // Bassy left-hand Chenda "Dhum" on 0, 3, 4
    if (s === 0 || s === 3 || s === 4) {
      this._playDrum(now, 115, 55, 0.18, 0.6);
    }
    // Crisp right-hand Chenda "Tha" on 2, 5, 6, 7
    if (s === 2 || s === 5 || s === 6 || s === 7) {
      this._playDrum(now, 260, 140, 0.09, 0.35);
    }

    this.step++;
  }

  _playDrum(time, startFreq, endFreq, dur, amp) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(endFreq, time + dur);

    gain.gain.setValueAtTime(amp, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + dur);
  }

  playSfx(type) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (type === 'blaster') {
      this._playDrum(now, 480, 180, 0.09, 0.28);
    } else if (type === 'water') {
      this._playDrum(now, 680, 320, 0.07, 0.22);
    } else if (type === 'coconut') {
      this._playDrum(now, 190, 80, 0.15, 0.45);
    } else if (type === 'rocket') {
      this._playDrum(now, 320, 110, 0.22, 0.45);
    } else if (type === 'bot') {
      this._playDrum(now, 260, 120, 0.08, 0.14);
    } else if (type === 'grenade_throw') {
      this._playDrum(now, 350, 520, 0.1, 0.22);
    } else if (type === 'explosion') {
      this._playDrum(now, 140, 35, 0.35, 0.7);
    } else if (type === 'smoke') {
      this._playDrum(now, 420, 220, 0.25, 0.2);
    } else if (type === 'hit') {
      this._playDrum(now, 220, 90, 0.06, 0.25);
    } else if (type === 'ko') {
      this._playDrum(now, 440, 660, 0.16, 0.35);
    } else if (type === 'pickup') {
      this._playDrum(now, 520, 880, 0.12, 0.3);
    }
  }
}
