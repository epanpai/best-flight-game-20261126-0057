// Synthesised sound: engine drone, wind rush, ring chime, crash thud and a
// landing fanfare. No audio files — everything is WebAudio oscillators.
// Audio starts only after a user gesture (the browser requires it).
export class AudioSys {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.windGain = null;
    this.windSrc = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineGain.connect(this.ctx.destination);
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineOsc2.frequency.value = 110;
    const osc2Gain = this.ctx.createGain();
    osc2Gain.gain.value = 0.35;
    this.engineOsc.connect(this.engineGain);
    this.engineOsc2.connect(osc2Gain);
    osc2Gain.connect(this.engineGain);
    this.engineOsc.start();
    this.engineOsc2.start();
    // Wind: looped filtered noise.
    const len = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.windSrc = this.ctx.createBufferSource();
    this.windSrc.buffer = buffer;
    this.windSrc.loop = true;
    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.6;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0;
    this.windSrc.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.ctx.destination);
    this.windSrc.start();
  }

  setEngine(throttle, speed, onGround) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const rpm = 42 + throttle * 68 + speed * 0.35;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(rpm * 2.02, t, 0.08);
    const level = onGround ? 0.02 + throttle * 0.05 : 0.03 + throttle * 0.075;
    this.engineGain.gain.setTargetAtTime(level, t, 0.1);
    this.windGain.gain.setTargetAtTime(Math.min(0.09, speed * 0.0011), t, 0.15);
  }

  duck() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(0, t, 0.05);
    this.windGain.gain.setTargetAtTime(0, t, 0.05);
  }

  blip(freq, dur, type, vol, when = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  chime() {
    this.blip(880, 0.35, 'sine', 0.16);
    this.blip(1318, 0.5, 'sine', 0.14, 0.08);
  }

  thud() {
    this.blip(70, 0.5, 'sine', 0.4);
    this.blip(45, 0.7, 'triangle', 0.3, 0.05);
  }

  fanfare() {
    [523, 659, 784, 1046].forEach((f, i) => this.blip(f, 0.5, 'triangle', 0.15, i * 0.12));
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) this.duck();
    return this.muted;
  }
}
