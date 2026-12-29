/**
 * Procedural Web Audio API F1 V6 Turbo-Hybrid Sound Engine
 * Zero external MP3/OGG files — includes V6 harmonics, turbo whistle,
 * metallic wall-scrape FX, wet-track water splash/spray, lockup screech, and boost-pad chime.
 */
export class F1AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engOsc1: OscillatorNode | null = null;
  private engOsc2: OscillatorNode | null = null;
  private engOsc3: OscillatorNode | null = null;
  private engSubGain: GainNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private engGain: GainNode | null = null;
  private turboGain: GainNode | null = null;
  private engFilter: BiquadFilterNode | null = null;
  private noiseGain: GainNode | null = null;
  private noiseFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private scrapeGain: GainNode | null = null;
  private scrapeFilter: BiquadFilterNode | null = null;
  private scrapeOsc: OscillatorNode | null = null;
  private scrapeOscGain: GainNode | null = null;
  private splashGain: GainNode | null = null;
  private splashFilter: BiquadFilterNode | null = null;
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
      engFilter.frequency.value = 460;
      engFilter.Q.value = 1.45;
      const engGain = ctx.createGain();
      engGain.gain.value = 0.0;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 95;
      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 190;
      const osc3 = ctx.createOscillator();
      osc3.type = 'sawtooth';
      osc3.frequency.value = 285;
      const engSubGain = ctx.createGain();
      engSubGain.gain.value = 0.28;

      osc1.connect(engFilter);
      osc2.connect(engFilter);
      osc3.connect(engSubGain);
      engSubGain.connect(engFilter);
      engFilter.connect(engGain);
      engGain.connect(master);

      const turboOsc = ctx.createOscillator();
      turboOsc.type = 'sine';
      turboOsc.frequency.value = 960;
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

      // Continuous metallic wall-scraping layer (gritty filtered noise + resonant buzz)
      const scrapeSource = ctx.createBufferSource();
      scrapeSource.buffer = noiseBuffer;
      scrapeSource.loop = true;
      const scrapeFilter = ctx.createBiquadFilter();
      scrapeFilter.type = 'bandpass';
      scrapeFilter.frequency.value = 2100;
      scrapeFilter.Q.value = 3.1;
      const scrapeGain = ctx.createGain();
      scrapeGain.gain.value = 0;
      scrapeSource.connect(scrapeFilter);
      scrapeFilter.connect(scrapeGain);
      scrapeGain.connect(master);

      const scrapeOsc = ctx.createOscillator();
      scrapeOsc.type = 'sawtooth';
      scrapeOsc.frequency.value = 148;
      const scrapeOscGain = ctx.createGain();
      scrapeOscGain.gain.value = 0;
      scrapeOsc.connect(scrapeOscGain);
      scrapeOscGain.connect(master);

      // Continuous wet-track water splash / spray layer
      const splashSource = ctx.createBufferSource();
      splashSource.buffer = noiseBuffer;
      splashSource.loop = true;
      const splashFilter = ctx.createBiquadFilter();
      splashFilter.type = 'bandpass';
      splashFilter.frequency.value = 680;
      splashFilter.Q.value = 0.85;
      const splashGain = ctx.createGain();
      splashGain.gain.value = 0;
      splashSource.connect(splashFilter);
      splashFilter.connect(splashGain);
      splashGain.connect(master);

      osc1.start();
      osc2.start();
      osc3.start();
      turboOsc.start();
      windSource.start();
      tireSource.start();
      scrapeSource.start();
      scrapeOsc.start();
      splashSource.start();

      this.engOsc1 = osc1;
      this.engOsc2 = osc2;
      this.engOsc3 = osc3;
      this.engSubGain = engSubGain;
      this.turboOsc = turboOsc;
      this.engGain = engGain;
      this.turboGain = turboGain;
      this.engFilter = engFilter;
      this.noiseGain = noiseGain;
      this.noiseFilter = noiseFilter;
      this.tireGain = tireGain;
      this.tireFilter = tireFilter;
      this.scrapeGain = scrapeGain;
      this.scrapeFilter = scrapeFilter;
      this.scrapeOsc = scrapeOsc;
      this.scrapeOscGain = scrapeOscGain;
      this.splashGain = splashGain;
      this.splashFilter = splashFilter;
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
    pitLimiter: boolean,
    scrapeIntensity = 0,
    wetness = 0,
    boostActive = false,
    brakeLock = false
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
      this.scrapeGain?.gain.setTargetAtTime(0, now, 0.08);
      this.scrapeOscGain?.gain.setTargetAtTime(0, now, 0.08);
      this.splashGain?.gain.setTargetAtTime(0, now, 0.1);
      return;
    }

    const rpmNorm = Math.max(0.18, Math.min(1.08, rpm / maxRpm));
    const stutter = pitLimiter && speedKmh > 74 ? (Math.sin(now * 62) > 0 ? 0.8 : 1.0) : 1.0;

    // Richer V6 hybrid tone + subtle exhaust burr on lift-off
    const liftBurble = throttle < 0.06 && rpmNorm > 0.45 ? 1 + Math.sin(now * 95) * 0.018 : 1.0;
    const fBase = (80 + rpmNorm * 455 * stutter) * liftBurble;
    this.engOsc1.frequency.setTargetAtTime(fBase, now, 0.022);
    this.engOsc2.frequency.setTargetAtTime(fBase * 1.99, now, 0.022);
    this.engOsc3?.frequency.setTargetAtTime(fBase * (boostActive ? 3.04 : 2.98), now, 0.022);
    this.engSubGain?.gain.setTargetAtTime(0.18 + throttle * 0.24 + (boostActive ? 0.12 : 0), now, 0.04);
    this.engFilter.frequency.setTargetAtTime(300 + rpmNorm * 1650 + throttle * 520 + (boostActive ? 420 : 0), now, 0.028);

    const engVol = (0.095 + throttle * 0.165 + rpmNorm * 0.065 + (boostActive ? 0.03 : 0)) * stutter;
    this.engGain.gain.setTargetAtTime(engVol, now, 0.028);

    if (this.turboOsc && this.turboGain) {
      const turboFreq = 680 + rpmNorm * 2350 + (boostActive ? 750 : 0);
      this.turboOsc.frequency.setTargetAtTime(turboFreq, now, 0.035);
      this.turboGain.gain.setTargetAtTime(
        0.014 + throttle * rpmNorm * 0.038 + (boostActive ? 0.028 : 0),
        now,
        0.04
      );
    }

    const speedNorm = Math.min(1, speedKmh / 335);

    if (this.noiseGain && this.noiseFilter) {
      const turbBoost = turbulent ? 0.065 : 0;
      this.noiseFilter.frequency.setTargetAtTime(turbulent ? 420 : 950 + speedNorm * 680, now, 0.05);
      this.noiseGain.gain.setTargetAtTime(speedNorm * 0.075 + turbBoost + (boostActive ? 0.035 : 0), now, 0.06);
    }

    if (this.tireGain && this.tireFilter) {
      if (onKerb && speedKmh > 30) {
        this.tireFilter.frequency.setTargetAtTime(112 + (speedKmh / 300) * 62, now, 0.02);
        this.tireFilter.Q.setTargetAtTime(2.0, now, 0.02);
        this.tireGain.gain.setTargetAtTime(0.16, now, 0.02);
      } else if (brakeLock && speedKmh > 35) {
        // Sharp non-ABS locked-tire screech
        this.tireFilter.frequency.setTargetAtTime(1620 + speedNorm * 420, now, 0.02);
        this.tireFilter.Q.setTargetAtTime(6.8, now, 0.02);
        this.tireGain.gain.setTargetAtTime(Math.min(0.16, 0.08 + speedNorm * 0.08), now, 0.025);
      } else if (slipMag > 0.25 && speedKmh > 40) {
        const sVol = Math.min(0.125, (slipMag - 0.25) * 0.16);
        this.tireFilter.frequency.setTargetAtTime(1380 + slipMag * 300, now, 0.03);
        this.tireFilter.Q.setTargetAtTime(5.2, now, 0.03);
        this.tireGain.gain.setTargetAtTime(sVol, now, 0.03);
      } else {
        this.tireGain.gain.setTargetAtTime(0, now, 0.05);
      }
    }

    // Metallic barrier scraping sound (filtered harsh hiss + low grinding buzz)
    if (this.scrapeGain && this.scrapeFilter && this.scrapeOsc && this.scrapeOscGain) {
      if (scrapeIntensity > 0.02 && speedKmh > 8) {
        const s = Math.min(1, scrapeIntensity);
        const mod = 0.85 + 0.15 * Math.sin(now * 84);
        this.scrapeFilter.frequency.setTargetAtTime(1450 + speedNorm * 1950, now, 0.02);
        this.scrapeGain.gain.setTargetAtTime(s * 0.22 * mod, now, 0.018);
        this.scrapeOsc.frequency.setTargetAtTime(118 + s * 145 + speedNorm * 90, now, 0.02);
        this.scrapeOscGain.gain.setTargetAtTime(s * 0.075 * mod, now, 0.018);
      } else {
        this.scrapeGain.gain.setTargetAtTime(0, now, 0.055);
        this.scrapeOscGain.gain.setTargetAtTime(0, now, 0.055);
      }
    }

    // Wet-track water splash / spray roar scaled by track wetness and speed
    if (this.splashGain && this.splashFilter) {
      const wetFactor = Math.max(0, Math.min(1, wetness));
      if (wetFactor > 0.04 && speedKmh > 18) {
        const kerbSplash = onKerb ? 1.28 : 1.0;
        const wVol = Math.min(0.24, wetFactor * Math.pow(speedNorm, 1.15) * 0.22 * kerbSplash);
        this.splashFilter.frequency.setTargetAtTime(520 + speedNorm * 1150, now, 0.05);
        this.splashGain.gain.setTargetAtTime(wVol, now, 0.06);
      } else {
        this.splashGain.gain.setTargetAtTime(0, now, 0.08);
      }
    }
  }

  playShiftPop(): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.07);
    g.gain.setValueAtTime(0.15, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playBoostPad(): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(1040, now + 0.34);
    g.gain.setValueAtTime(0.13, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.4);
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
    osc.frequency.setValueAtTime(98, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.15);
    g.gain.setValueAtTime(Math.min(0.28, 0.06 + intensity * 0.2), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }
}
