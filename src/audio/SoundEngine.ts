import { EngineProfile, GameSettings } from '../types/game';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;

  private osc1: OscillatorNode | null = null;
  private osc2: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;

  private tireGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private boostGain: GainNode | null = null;

  private musicTimer: number | null = null;
  private musicStep = 0;

  private initialized = false;
  private settings: GameSettings;
  private profile: EngineProfile = 'formula-v6';
  private isRacingActive = false;

  constructor(settings: GameSettings) {
    this.settings = settings;
  }

  public init() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.engineGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.ambientGain = this.ctx.createGain();

      this.musicGain.connect(this.masterGain);
      this.engineGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.ambientGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Smooth warm motorsport engine synthesizer (filtered triangle + detuned saw + sub sine)
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 260;
      this.engineFilter.Q.value = 1.1;

      const engineVolNode = this.ctx.createGain();
      engineVolNode.gain.value = 0.0;
      this.engineFilter.connect(engineVolNode);
      engineVolNode.connect(this.engineGain);

      this.osc1 = this.ctx.createOscillator();
      this.osc2 = this.ctx.createOscillator();
      this.oscSub = this.ctx.createOscillator();

      this.osc1.type = 'triangle';
      this.osc2.type = 'sawtooth';
      this.oscSub.type = 'sine';

      const osc2Gain = this.ctx.createGain();
      osc2Gain.gain.value = 0.32;
      const subGain = this.ctx.createGain();
      subGain.gain.value = 0.45;

      this.osc1.connect(this.engineFilter);
      this.osc2.connect(osc2Gain);
      osc2Gain.connect(this.engineFilter);
      this.oscSub.connect(subGain);
      subGain.connect(this.engineFilter);

      this.osc1.frequency.value = 72;
      this.osc2.frequency.value = 108;
      this.oscSub.frequency.value = 36;

      this.osc1.start();
      this.osc2.start();
      this.oscSub.start();

      // Store engineVolNode in engineGain child via silence/active scaling
      this.engineGateNode = engineVolNode;

      // Filtered noise buffer for tire squeal, wind, and boost
      const bufSize = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      const tireNoise = this.ctx.createBufferSource();
      tireNoise.buffer = noiseBuf;
      tireNoise.loop = true;
      const tireFilter = this.ctx.createBiquadFilter();
      tireFilter.type = 'bandpass';
      tireFilter.frequency.value = 1200;
      tireFilter.Q.value = 5.5;
      this.tireGain = this.ctx.createGain();
      this.tireGain.gain.value = 0;
      tireNoise.connect(tireFilter);
      tireFilter.connect(this.tireGain);
      this.tireGain.connect(this.sfxGain);
      tireNoise.start();

      const windNoise = this.ctx.createBufferSource();
      windNoise.buffer = noiseBuf;
      windNoise.loop = true;
      const windFilter = this.ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 420;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;
      windNoise.connect(windFilter);
      windFilter.connect(this.windGain);
      this.windGain.connect(this.ambientGain);
      windNoise.start();

      const boostNoise = this.ctx.createBufferSource();
      boostNoise.buffer = noiseBuf;
      boostNoise.loop = true;
      const boostFilter = this.ctx.createBiquadFilter();
      boostFilter.type = 'bandpass';
      boostFilter.frequency.value = 640;
      boostFilter.Q.value = 1.6;
      this.boostGain = this.ctx.createGain();
      this.boostGain.gain.value = 0;
      boostNoise.connect(boostFilter);
      boostFilter.connect(this.boostGain);
      this.boostGain.connect(this.sfxGain);
      boostNoise.start();

      this.initialized = true;
      this.applySettings(this.settings);
      this.startMusicLoop();
    } catch {
      // AudioContext blocked or unavailable
    }
  }

  private engineGateNode: GainNode | null = null;

  private startMusicLoop() {
    if (this.musicTimer !== null) return;
    // Atmospheric Motorsport Synthwave / F1 Pulse (118 BPM 8th-note steps ~ 254ms)
    const bassProgression = [
      110.0, 110.0, 110.0, 110.0, // A2
      87.31, 87.31, 87.31, 87.31, // F2
      130.81, 130.81, 130.81, 130.81, // C3
      98.0, 98.0, 123.47, 98.0, // G2 -> B2 -> G2
    ];
    const arpNotes = [
      440, 523.25, 659.25, 523.25,
      349.23, 440, 523.25, 440,
      523.25, 659.25, 783.99, 659.25,
      392.0, 493.88, 587.33, 493.88,
    ];

    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running') return;
      if (this.settings.musicVolume <= 0.01 || this.settings.masterVolume <= 0.01) return;

      const t = this.ctx.currentTime;
      const step = this.musicStep % 16;
      this.musicStep += 1;

      // Warm rolling synth bass pulse
      const bassOsc = this.ctx.createOscillator();
      const bassFilter = this.ctx.createBiquadFilter();
      const bassEnv = this.ctx.createGain();
      bassOsc.type = 'sawtooth';
      bassOsc.frequency.setValueAtTime(bassProgression[step], t);
      bassFilter.type = 'lowpass';
      bassFilter.frequency.setValueAtTime(this.isRacingActive ? 420 : 280, t);
      bassFilter.frequency.exponentialRampToValueAtTime(120, t + 0.22);

      bassEnv.gain.setValueAtTime(0.001, t);
      bassEnv.gain.linearRampToValueAtTime(0.11, t + 0.015);
      bassEnv.gain.exponentialRampToValueAtTime(0.001, t + 0.23);

      bassOsc.connect(bassFilter);
      bassFilter.connect(bassEnv);
      bassEnv.connect(this.musicGain);
      bassOsc.start(t);
      bassOsc.stop(t + 0.24);

      // Subtle atmospheric synth pluck on alternating beats
      if (step % 2 === 0) {
        const arpOsc = this.ctx.createOscillator();
        const arpFilter = this.ctx.createBiquadFilter();
        const arpEnv = this.ctx.createGain();
        arpOsc.type = 'triangle';
        arpOsc.frequency.setValueAtTime(arpNotes[step], t);
        arpFilter.type = 'lowpass';
        arpFilter.frequency.setValueAtTime(1400, t);

        arpEnv.gain.setValueAtTime(0.001, t);
        arpEnv.gain.linearRampToValueAtTime(this.isRacingActive ? 0.065 : 0.045, t + 0.02);
        arpEnv.gain.exponentialRampToValueAtTime(0.001, t + 0.42);

        arpOsc.connect(arpFilter);
        arpFilter.connect(arpEnv);
        arpEnv.connect(this.musicGain);
        arpOsc.start(t);
        arpOsc.stop(t + 0.45);
      }

      // Soft warm chord pad at bar boundaries
      if (step % 4 === 0) {
        const chordFreq = bassProgression[step] * 2;
        const padOsc = this.ctx.createOscillator();
        const padEnv = this.ctx.createGain();
        padOsc.type = 'sine';
        padOsc.frequency.setValueAtTime(chordFreq, t);
        padEnv.gain.setValueAtTime(0.001, t);
        padEnv.gain.linearRampToValueAtTime(0.06, t + 0.18);
        padEnv.gain.exponentialRampToValueAtTime(0.001, t + 0.95);
        padOsc.connect(padEnv);
        padEnv.connect(this.musicGain);
        padOsc.start(t);
        padOsc.stop(t + 1.0);
      }
    }, 254);
  }

  public setEngineProfile(profile: EngineProfile) {
    this.profile = profile;
    if (!this.osc1 || !this.osc2) return;
    if (profile === 'electric-whine') {
      this.osc1.type = 'sine';
      this.osc2.type = 'triangle';
    } else if (profile === 'formula-v6') {
      this.osc1.type = 'triangle';
      this.osc2.type = 'sawtooth';
    } else {
      this.osc1.type = 'triangle';
      this.osc2.type = 'sawtooth';
    }
  }

  public applySettings(settings: GameSettings) {
    this.settings = settings;
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.engineGain || !this.sfxGain || !this.ambientGain) return;
    const t = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(settings.masterVolume, t, 0.04);
    this.musicGain.gain.setTargetAtTime(settings.musicVolume, t, 0.04);
    this.engineGain.gain.setTargetAtTime(settings.engineVolume, t, 0.04);
    this.sfxGain.gain.setTargetAtTime(settings.sfxVolume, t, 0.04);
    this.ambientGain.gain.setTargetAtTime(settings.ambientVolume, t, 0.04);
  }

  public updateTelemetry(
    rpmRatio: number,
    throttle: number,
    speedKmh: number,
    isDrifting: boolean,
    isBoosting: boolean,
    isPaused: boolean
  ) {
    if (!this.initialized || !this.ctx || !this.osc1 || !this.osc2 || !this.oscSub || !this.engineFilter) return;
    const t = this.ctx.currentTime;
    this.isRacingActive = !isPaused;

    if (isPaused) {
      this.engineGateNode?.gain.setTargetAtTime(0, t, 0.04);
      if (this.tireGain) this.tireGain.gain.setTargetAtTime(0, t, 0.04);
      if (this.windGain) this.windGain.gain.setTargetAtTime(0, t, 0.04);
      if (this.boostGain) this.boostGain.gain.setTargetAtTime(0, t, 0.04);
      return;
    }

    this.engineGateNode?.gain.setTargetAtTime(0.17 + throttle * 0.06, t, 0.04);

    const clampedRpm = Math.max(0.1, Math.min(1.05, rpmRatio));
    let baseFreq = 58 + clampedRpm * 165;
    let harmonicMult = 1.5;

    if (this.profile === 'formula-v6') {
      baseFreq = 92 + clampedRpm * 245;
      harmonicMult = 1.5;
    } else if (this.profile === 'v10') {
      baseFreq = 72 + clampedRpm * 195;
      harmonicMult = 1.66;
    } else if (this.profile === 'v8') {
      baseFreq = 46 + clampedRpm * 130;
      harmonicMult = 2.0;
    } else if (this.profile === 'electric-whine') {
      baseFreq = 190 + clampedRpm * 520;
      harmonicMult = 1.5;
    }

    this.osc1.frequency.setTargetAtTime(baseFreq, t, 0.035);
    this.osc2.frequency.setTargetAtTime(baseFreq * harmonicMult, t, 0.035);
    this.oscSub.frequency.setTargetAtTime(baseFreq * 0.5, t, 0.035);
    this.engineFilter.frequency.setTargetAtTime(240 + clampedRpm * 980 + throttle * 360, t, 0.04);

    if (this.tireGain) {
      this.tireGain.gain.setTargetAtTime(isDrifting ? 0.12 : 0, t, 0.05);
    }
    if (this.windGain) {
      const windLevel = Math.max(0, (speedKmh - 100) / 260) * 0.12;
      this.windGain.gain.setTargetAtTime(windLevel, t, 0.08);
    }
    if (this.boostGain) {
      this.boostGain.gain.setTargetAtTime(isBoosting ? 0.16 : 0, t, 0.04);
    }
  }

  public playCountdownBeep(isGo: boolean) {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isGo ? 880 : 440, t);
    g.gain.setValueAtTime(0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (isGo ? 0.42 : 0.2));
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + (isGo ? 0.44 : 0.22));
  }

  public playGearShift() {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(60, t + 0.06);
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  public playCollision(intensity: number) {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(100, t);
    osc.frequency.exponentialRampToValueAtTime(30, t + 0.16);
    g.gain.setValueAtTime(Math.min(0.32, intensity * 0.28), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.19);
  }

  public playFinishFanfare() {
    if (!this.ctx || !this.sfxGain) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    const t0 = this.ctx.currentTime;
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const start = t0 + idx * 0.09;
      osc.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.16, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.42);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.44);
    });
  }

  public silence() {
    this.isRacingActive = false;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engineGateNode?.gain.setTargetAtTime(0, t, 0.03);
    if (this.tireGain) this.tireGain.gain.setTargetAtTime(0, t, 0.03);
    if (this.windGain) this.windGain.gain.setTargetAtTime(0, t, 0.03);
    if (this.boostGain) this.boostGain.gain.setTargetAtTime(0, t, 0.03);
  }

  public dispose() {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    try {
      this.osc1?.stop();
      this.osc2?.stop();
      this.oscSub?.stop();
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.initialized = false;
  }
}
