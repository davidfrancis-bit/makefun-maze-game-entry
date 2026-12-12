// Synthesized sound for The Cartographer's Descent: no audio files,
// just WebAudio oscillators shaped into footsteps, chimes and alarms.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.stepFlip = false;
  }

  /** Browsers only allow audio after a gesture; call from input handlers. */
  wake() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  tone(freq, dur, { type = 'sine', gain = 0.2, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(env).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise(dur, { gain = 0.15, delay = 0, low = 400 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = low;
    const env = this.ctx.createGain();
    env.gain.value = gain;
    src.connect(filter).connect(env).connect(this.master);
    src.start(t0);
  }

  step(sprinting) {
    this.stepFlip = !this.stepFlip;
    this.noise(0.07, { gain: sprinting ? 0.1 : 0.055, low: this.stepFlip ? 520 : 430 });
  }

  bump() { this.tone(90, 0.09, { type: 'triangle', gain: 0.12, slideTo: 60 }); }

  gem() {
    this.tone(1318, 0.16, { gain: 0.14 });
    this.tone(1975, 0.22, { gain: 0.1, delay: 0.05 });
  }

  key() {
    this.tone(880, 0.14, { type: 'triangle', gain: 0.18 });
    this.tone(1174, 0.2, { type: 'triangle', gain: 0.16, delay: 0.09 });
    this.tone(1568, 0.3, { type: 'triangle', gain: 0.14, delay: 0.18 });
  }

  unlock() {
    this.noise(0.25, { gain: 0.12, low: 900 });
    this.tone(392, 0.35, { type: 'triangle', gain: 0.16, delay: 0.05 });
    this.tone(587, 0.45, { type: 'triangle', gain: 0.16, delay: 0.16 });
  }

  snare() {
    this.noise(0.18, { gain: 0.2, low: 1600 });
    this.tone(220, 0.3, { type: 'sawtooth', gain: 0.07, slideTo: 110 });
  }

  caught() {
    this.tone(660, 0.4, { type: 'sawtooth', gain: 0.1, slideTo: 165 });
    this.noise(0.35, { gain: 0.14, low: 700 });
  }

  fanfare() {
    const notes = [523, 659, 784, 1046, 784, 1046];
    notes.forEach((f, i) => this.tone(f, 0.34, { type: 'triangle', gain: 0.17, delay: i * 0.13 }));
  }

  click() { this.tone(740, 0.06, { type: 'triangle', gain: 0.08 }); }
}
