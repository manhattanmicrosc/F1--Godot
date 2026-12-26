/**
 * Procedural Web Audio API F1 V6 Turbo-Hybrid Sound Engine
 * Zero external MP3/OGG files — ultra low size, instant boot, dynamic pitch & load.
 */
export class F1AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engOsc1: OscillatorNode | null = null;
  private engOsc2: OscillatorNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private engGain: GainNode | null = null;
  private turboGain: GainNode | null = null;
  private engFilter: BiquadFilterNode | null = null;
  private noiseGain: GainNode | null = null;
  private noiseFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private initialized = false;
  private volume = 0.55;
  private muted = false;

  unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : this.volume;
      master.connect(ctx.destination);
      this.masterGain = master;

      const engFilter = ctx.createBiquadFilter();
      engFilter.type = 'bandpass';
      engFilter.frequency.value = 420;
      engFilter.Q.value = 1.6;
      const engGain = ctx.createGain();
      engGain.gain.value = 0.0;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 95;
      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 190;

      osc1.connect(engFilter);
      osc2.connect(engFilter);
      engFilter.connect(engGain);
      engGain.connect(master);

      const turboOsc = ctx.createOscillator();
      turboOsc.type = 'sine';
      turboOsc.frequency.value = 900;
      const turboGain = ctx.createGain();
      turboGain.gain.value = 0;
      turboOsc.connect(turboGain);
      turboGain.connect(master);

      const bufferSize = ctx.sampleRate * 2;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      const windSource = ctx.createBufferSource();
      windSource.buffer = noiseBuffer;
      windSource.loop = true;
      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'highpass';
      noiseFilter.frequency.value = 950;
      const noiseGain = ctx.createGain();
      noiseGain.gain.value = 0;
      windSource.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(master);

      const tireSource = ctx.createBufferSource();
      tireSource.buffer = noiseBuffer;
      tireSource.loop = true;
      const tireFilter = ctx.createBiquadFilter();
      tireFilter.type = 'bandpass';
      tireFilter.frequency.value = 1200;
      tireFilter.Q.value = 4.2;
      const tireGain = ctx.createGain();
      tireGain.gain.value = 0;
      tireSource.connect(tireFilter);
      tireFilter.connect(tireGain);
      tireGain.connect(master);

      osc1.start();
      osc2.start();
      turboOsc.start();
      windSource.start();
      tireSource.start();

      this.engOsc1 = osc1;
      this.engOsc2 = osc2;
      this.turboOsc = turboOsc;
      this.engGain = engGain;
      this.turboGain = turboGain;
      this.engFilter = engFilter;
      this.noiseGain = noiseGain;
      this.noiseFilter = noiseFilter;
      this.tireGain = tireGain;
      this.tireFilter = tireFilter;
      this.initialized = true;
    } catch {
      // AudioContext blocked or unsupported
    }
  }

  setVolume(vol: number, muted: boolean): void {
    this.volume = Math.max(0, Math.min(1, vol));
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
  }

  update(
    active: boolean,
    rpm: number,
    maxRpm: number,
    throttle: number,
    speedKmh: number,
    slipMag: number,
    onKerb: boolean,
    turbulent: boolean,
    pitLimiter: boolean
  ): void {
    if (!this.initialized || !this.ctx || !this.engOsc1 || !this.engOsc2 || !this.engGain || !this.engFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!active) {
      this.engGain.gain.setTargetAtTime(0, now, 0.1);
      this.turboGain?.gain.setTargetAtTime(0, now, 0.1);
      this.noiseGain?.gain.setTargetAtTime(0, now, 0.1);
      this.tireGain?.gain.setTargetAtTime(0, now, 0.1);
      return;
    }

    const rpmNorm = Math.max(0.18, Math.min(1.06, rpm / maxRpm));
    const stutter = pitLimiter && speedKmh > 74 ? (Math.sin(now * 62) > 0 ? 0.8 : 1.0) : 1.0;

    const fBase = 78 + rpmNorm * 420 * stutter;
    this.engOsc1.frequency.setTargetAtTime(fBase, now, 0.025);
    this.engOsc2.frequency.setTargetAtTime(fBase * 1.98, now, 0.025);
    this.engFilter.frequency.setTargetAtTime(280 + rpmNorm * 1450 + throttle * 450, now, 0.03);

    const engVol = (0.09 + throttle * 0.16 + rpmNorm * 0.06) * stutter;
    this.engGain.gain.setTargetAtTime(engVol, now, 0.03);

    if (this.turboOsc && this.turboGain) {
      this.turboOsc.frequency.setTargetAtTime(620 + rpmNorm * 2100, now, 0.04);
      this.turboGain.gain.setTargetAtTime(0.012 + throttle * rpmNorm * 0.032, now, 0.05);
    }

    if (this.noiseGain && this.noiseFilter) {
      const speedNorm = Math.min(1, speedKmh / 335);
      const turbBoost = turbulent ? 0.065 : 0;
      this.noiseFilter.frequency.setTargetAtTime(turbulent ? 420 : 950 + speedNorm * 650, now, 0.05);
      this.noiseGain.gain.setTargetAtTime(speedNorm * 0.075 + turbBoost, now, 0.06);
    }

    if (this.tireGain && this.tireFilter) {
      if (onKerb && speedKmh > 30) {
        this.tireFilter.frequency.setTargetAtTime(110 + (speedKmh / 300) * 60, now, 0.02);
        this.tireFilter.Q.setTargetAtTime(2.0, now, 0.02);
        this.tireGain.gain.setTargetAtTime(0.16, now, 0.02);
      } else if (slipMag > 0.25 && speedKmh > 40) {
        const sVol = Math.min(0.12, (slipMag - 0.25) * 0.16);
        this.tireFilter.frequency.setTargetAtTime(1380 + slipMag * 300, now, 0.03);
        this.tireFilter.Q.setTargetAtTime(5.2, now, 0.03);
        this.tireGain.gain.setTargetAtTime(sVol, now, 0.03);
      } else {
        this.tireGain.gain.setTargetAtTime(0, now, 0.05);
      }
    }
  }

  playShiftPop(): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.065);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  playLightBeep(go = false): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(go ? 1046 : 523, now);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (go ? 0.42 : 0.16));
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + (go ? 0.45 : 0.18));
  }

  playCollision(intensity: number): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.14);
    g.gain.setValueAtTime(Math.min(0.28, 0.06 + intensity * 0.2), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }
}
