export type SoundCue =
  | 'click'
  | 'build'
  | 'recruit'
  | 'march'
  | 'battle'
  | 'discovery'
  | 'conquest'
  | 'error'
  | 'ram_hit'
  | 'catapult_boom'
  | 'sword_clash';

type AudioContextCtor = typeof AudioContext;

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

class ProceduralSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private ambienceOscA: OscillatorNode | null = null;
  private ambienceOscB: OscillatorNode | null = null;
  private muted = false;
  private sfxVolume = 0.6;
  private ambienceEnabled = false;
  private visibilityBound = false;

  constructor() {
    this.bindVisibilityListener();
  }

  public isAvailable(): boolean {
    return getAudioContextCtor() !== null;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public getSfxVolume(): number {
    return this.sfxVolume;
  }

  public isAmbienceEnabled(): boolean {
    return this.ambienceEnabled;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncGains();
  }

  public setSfxVolume(volume: number): void {
    const clamped = Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 0.6;
    this.sfxVolume = clamped;
    this.syncGains();
  }

  public setAmbienceEnabled(enabled: boolean): void {
    this.ambienceEnabled = enabled;
    if (enabled) {
      const ctx = this.ensureContext();
      if (ctx) {
        this.startAmbience(ctx);
      }
    } else {
      this.stopAmbience();
    }
    this.syncGains();
  }

  public suspend(): void {
    if (!this.ctx) return;
    try {
      if (this.ctx.state === 'running') {
        void this.ctx.suspend();
      }
    } catch {
      // ignore in restricted environments
    }
  }

  public resume(): void {
    if (!this.ctx) return;
    try {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      // ignore
    }
  }

  public play(cue: SoundCue): void {
    if (this.muted || this.sfxVolume <= 0.001) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      try {
        void ctx.resume();
      } catch {
        return;
      }
    }
    if (!this.masterGain) return;

    const now = ctx.currentTime;
    try {
      switch (cue) {
        case 'click':
          this.playClick(ctx, now);
          break;
        case 'build':
          this.playBuild(ctx, now);
          break;
        case 'recruit':
          this.playRecruit(ctx, now);
          break;
        case 'march':
          this.playMarch(ctx, now);
          break;
        case 'battle':
          this.playBattle(ctx, now);
          break;
        case 'discovery':
          this.playDiscovery(ctx, now);
          break;
        case 'conquest':
          this.playConquest(ctx, now);
          break;
        case 'error':
          this.playError(ctx, now);
          break;
        case 'ram_hit':
          this.playRamHit(ctx, now);
          break;
        case 'catapult_boom':
          this.playCatapultBoom(ctx, now);
          break;
        case 'sword_clash':
          this.playSwordClash(ctx, now);
          break;
      }
    } catch {
      // Safe no-op if audio graph fails in headless/sandboxed browser
    }
  }

  private bindVisibilityListener(): void {
    if (this.visibilityBound || typeof document === 'undefined') return;
    this.visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.suspend();
      } else if (document.visibilityState === 'visible' && !this.muted) {
        this.resume();
      }
    });
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;
    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.setValueAtTime(this.muted ? 0 : this.sfxVolume, ctx.currentTime);
      master.connect(ctx.destination);
      this.ctx = ctx;
      this.masterGain = master;
      if (this.ambienceEnabled) {
        this.startAmbience(ctx);
      }
      return ctx;
    } catch {
      return null;
    }
  }

  private syncGains(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.masterGain) {
      const target = this.muted ? 0 : this.sfxVolume;
      this.masterGain.gain.setTargetAtTime(target, now, 0.02);
    }
    if (this.ambienceGain) {
      const ambTarget = this.muted || !this.ambienceEnabled ? 0 : 0.035 * Math.max(0.25, this.sfxVolume);
      this.ambienceGain.gain.setTargetAtTime(ambTarget, now, 0.12);
    }
  }

  private startAmbience(ctx: AudioContext): void {
    if (this.ambienceOscA) return;
    try {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(220, ctx.currentTime);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, ctx.currentTime);

      const oscA = ctx.createOscillator();
      oscA.type = 'sine';
      oscA.frequency.setValueAtTime(73.42, ctx.currentTime); // D2

      const oscB = ctx.createOscillator();
      oscB.type = 'triangle';
      oscB.frequency.setValueAtTime(110.0, ctx.currentTime); // A2

      oscA.connect(filter);
      oscB.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      oscA.start();
      oscB.start();

      this.ambienceGain = gain;
      this.ambienceOscA = oscA;
      this.ambienceOscB = oscB;
    } catch {
      // ignore
    }
  }

  private stopAmbience(): void {
    try {
      if (this.ambienceOscA) {
        this.ambienceOscA.stop();
        this.ambienceOscA.disconnect();
      }
      if (this.ambienceOscB) {
        this.ambienceOscB.stop();
        this.ambienceOscB.disconnect();
      }
      if (this.ambienceGain) {
        this.ambienceGain.disconnect();
      }
    } catch {
      // ignore
    }
    this.ambienceOscA = null;
    this.ambienceOscB = null;
    this.ambienceGain = null;
  }

  private createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    // Deterministic-ish lightweight noise for percussion synthesis
    let seed = 0x13579bdf;
    for (let i = 0; i < length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      channel[i] = (seed / 0xffffffff) * 2 - 1;
    }
    return buffer;
  }

  private playClick(ctx: AudioContext, t: number): void {
    if (!this.masterGain) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(920, t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.032);
    gain.gain.setValueAtTime(0.08, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.038);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.04);
  }

  private playBuild(ctx: AudioContext, t: number): void {
    if (!this.masterGain) return;
    // Timber + stone mallet thud
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, t);
    osc.frequency.exponentialRampToValueAtTime(62, t + 0.14);
    gain.gain.setValueAtTime(0.22, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.17);

    // Subtle stone tap transient
    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(ctx, 0.06);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(750, t);
    filter.Q.setValueAtTime(2.5, t);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.09, t);
    nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(t);
  }

  private playRecruit(ctx: AudioContext, t: number): void {
    if (!this.masterGain) return;
    // Double war-drum muster
    const hits = [0, 0.11];
    for (const offset of hits) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(135, t + offset);
      osc.frequency.exponentialRampToValueAtTime(54, t + offset + 0.11);
      gain.gain.setValueAtTime(0.2, t + offset);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + offset + 0.12);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t + offset);
      osc.stop(t + offset + 0.13);
    }
  }

  private playMarch(ctx: AudioContext, t: number): void {
    if (!this.masterGain) return;
    // Brass war-horn fifth interval
    const notes = [
      { freq: 220, start: 0, dur: 0.14 },
      { freq: 329.63, start: 0.09, dur: 0.24 },
    ];
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(n.freq, t + n.start);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(880, t + n.start);
      gain.gain.setValueAtTime(0.001, t + n.start);
      gain.gain.linearRampToValueAtTime(0.09, t + n.start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + n.start + n.dur);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t + n.start);
      osc.stop(t + n.start + n.dur + 0.02);
    }
  }

  private playBattle(ctx: AudioContext, t: number): void {
    if (!this.masterGain) return;
    // Metallic clash + low impact
    const freqs = [1180, 1690, 2340];
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, t + 0.18);
      gain.gain.setValueAtTime(0.055, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.2);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(ctx, 0.14);
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(900, t);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.11, t);
    nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(t);
  }

  private playDiscovery(ctx: AudioContext, t: number): void {
    if (!this.masterGain) return;
    // Astrolabe crystalline triad
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      if (!this.masterGain) return;
      const start = t + idx * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.36);
    });
  }

  private playConquest(ctx: AudioContext, t: number): void {
    if (!this.masterGain) return;
    // Sovereign brass fanfare chord progression
    const notes = [
      { freq: 293.66, start: 0, dur: 0.14 },
      { freq: 369.99, start: 0.11, dur: 0.14 },
      { freq: 440.0, start: 0.22, dur: 0.18 },
      { freq: 587.33, start: 0.34, dur: 0.38 },
    ];
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(n.freq, t + n.start);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1250, t + n.start);
      gain.gain.setValueAtTime(0.001, t + n.start);
      gain.gain.linearRampToValueAtTime(0.1, t + n.start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + n.start + n.dur);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t + n.start);
      osc.stop(t + n.start + n.dur + 0.02);
    }
  }

  /** Deep timber thud with a splintering crack: a battering ram striking the gate. */
  private playRamHit(ctx: AudioContext, t: number): void {
    if (!this.masterGain) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.28);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.32, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.36);

    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(ctx, 0.22);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, t);
    filter.frequency.exponentialRampToValueAtTime(160, t + 0.2);
    filter.Q.setValueAtTime(0.9, t);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.2, t);
    nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(t);
  }

  /** Low boom with a rumbling noise tail: a catapult boulder landing. */
  private playCatapultBoom(ctx: AudioContext, t: number): void {
    if (!this.masterGain) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(92, t);
    osc.frequency.exponentialRampToValueAtTime(30, t + 0.55);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.3, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.62);

    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(ctx, 0.7);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, t);
    filter.frequency.exponentialRampToValueAtTime(140, t + 0.65);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, t);
    nGain.gain.linearRampToValueAtTime(0.22, t + 0.015);
    nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.68);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(t);
  }

  /** Short bright steel ring with a scrape: blades meeting in melee. */
  private playSwordClash(ctx: AudioContext, t: number): void {
    if (!this.masterGain) return;
    const partials = [2093, 3136, 4186];
    partials.forEach((f, idx) => {
      if (!this.masterGain) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.94, t + 0.16);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.045 / (idx + 1), t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18 - idx * 0.03);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.2);
    });

    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(ctx, 0.08);
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(2600, t);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.08, t);
    nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(t);
  }

  private playError(ctx: AudioContext, t: number): void {
    if (!this.masterGain) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(88, t + 0.14);
    gain.gain.setValueAtTime(0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.17);
  }
}

export const soundEngine = new ProceduralSoundEngine();
