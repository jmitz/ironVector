// Synthesized sound effects (no audio files needed).
const attenuate = (dist) => Math.min(1, Math.max(0.05, 1 - dist / 220));

export class Sfx {
  // Must be called from a user gesture (click, key, entering VR).
  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = (this.ctx = new Ctx());

    this.master = ctx.createGain();
    this.master.gain.value = 0.6;
    this.master.connect(ctx.destination);

    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    // Engine: two detuned saws through a lowpass.
    this.engFilter = ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engFilter.frequency.value = 180;
    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0;
    this.engFilter.connect(this.engGain).connect(this.master);
    this.engOsc = [36, 54.5].map((f) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.connect(this.engFilter);
      o.start();
      return o;
    });

    // Turret traverse motor whine.
    this.turretGain = ctx.createGain();
    this.turretGain.gain.value = 0;
    const tf = ctx.createBiquadFilter();
    tf.type = 'bandpass';
    tf.frequency.value = 900;
    tf.Q.value = 4;
    this.turretOsc = ctx.createOscillator();
    this.turretOsc.type = 'sawtooth';
    this.turretOsc.frequency.value = 180;
    this.turretOsc.connect(tf).connect(this.turretGain).connect(this.master);
    this.turretOsc.start();
  }

  setTurret(slew) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.turretGain.gain.setTargetAtTime(slew * 0.05, t, 0.05);
    this.turretOsc.frequency.setTargetAtTime(150 + slew * 90, t, 0.1);
  }

  setEngine(throttle) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engOsc[0].frequency.setTargetAtTime(36 + 40 * throttle, t, 0.15);
    this.engOsc[1].frequency.setTargetAtTime(54.5 + 60 * throttle, t, 0.15);
    this.engFilter.frequency.setTargetAtTime(180 + 600 * throttle, t, 0.15);
    this.engGain.gain.setTargetAtTime(0.05 + 0.12 * throttle, t, 0.2);
  }

  noise({ duration = 0.5, type = 'lowpass', freq = 1000, sweepTo, q = 0.7, volume = 0.5 }) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + duration);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + duration + 0.05);
  }

  tone({ type = 'sine', from = 100, to = 40, duration = 0.3, volume = 0.5 }) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + duration + 0.05);
  }

  fire() {
    this.noise({ duration: 0.45, freq: 1400, sweepTo: 200, volume: 0.9 });
    this.tone({ from: 110, to: 35, duration: 0.35, volume: 0.8 });
  }

  enemyFire(dist) {
    this.noise({ duration: 0.3, type: 'bandpass', freq: 900, volume: 0.6 * attenuate(dist) });
  }

  explosion(dist) {
    const v = attenuate(dist);
    this.noise({ duration: 1.6, freq: 800, sweepTo: 80, volume: v });
    this.tone({ from: 70, to: 25, duration: 0.9, volume: v });
  }

  impact(dist) {
    this.noise({ duration: 0.15, type: 'bandpass', freq: 1500, volume: 0.4 * attenuate(dist) });
  }

  hit() {
    this.noise({ duration: 0.4, type: 'highpass', freq: 800, volume: 0.7 });
    this.tone({ type: 'square', from: 140, to: 60, duration: 0.35, volume: 0.3 });
    this.tone({ type: 'triangle', from: 420, to: 380, duration: 0.6, volume: 0.25 });
  }

  clunk() {
    this.tone({ type: 'square', from: 180, to: 90, duration: 0.06, volume: 0.15 });
  }

  bump() {
    this.tone({ from: 80, to: 40, duration: 0.2, volume: 0.5 });
  }

  // Rising chime for an armor repair.
  repair() {
    if (!this.ctx) return;
    [330, 440, 660].forEach((f, i) => {
      setTimeout(() => this.tone({ type: 'triangle', from: f, to: f * 1.02, duration: 0.25, volume: 0.25 }), i * 110);
    });
  }

  dryFire() {
    this.tone({ type: 'square', from: 600, to: 500, duration: 0.05, volume: 0.08 });
  }
}
