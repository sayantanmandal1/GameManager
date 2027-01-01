import type { RacketSportKey } from '@/shared';

const MUTE_KEY = 'gameverse:racket-muted';

type AudioContextCtor = typeof AudioContext;

/** Procedural sports audio: every sound is synthesized, so nothing has to be downloaded. */
export class RacketAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private applause: AudioBuffer | null = null;
  private muted: boolean;

  constructor(private readonly sport: RacketSportKey) {
    let stored = false;
    try {
      stored = window.localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      stored = false;
    }
    this.muted = stored;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    } catch {
      // Storage can be unavailable in private browsing; the toggle still works for this session.
    }
    if (this.master && this.context) this.master.gain.setTargetAtTime(muted ? 0 : 0.8, this.context.currentTime, 0.02);
  }

  /** Must run inside a user gesture on iOS/Android before any sound can play. */
  unlock(): void {
    if (this.context) {
      if (this.context.state === 'suspended') void this.context.resume().catch(() => undefined);
      return;
    }
    const Ctor: AudioContextCtor | undefined = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
    if (!Ctor) return;
    try {
      const context = new Ctor();
      const master = context.createGain();
      master.gain.value = this.muted ? 0 : 0.8;
      const compressor = context.createDynamicsCompressor();
      master.connect(compressor);
      compressor.connect(context.destination);
      this.context = context;
      this.master = master;
      this.noise = createNoise(context, 1);
      this.applause = createApplause(context, 2.6);
    } catch {
      this.context = null;
    }
  }

  hit(power: number, perfect: boolean): void {
    const clamped = Math.min(1, Math.max(0.2, power));
    if (this.sport === 'table-tennis') {
      this.tone(1350, 700, 0.05, 0.5 * clamped, 'sine');
      this.burst(4200, 6, 0.025, 0.35 * clamped);
    } else if (this.sport === 'badminton') {
      this.burst(2800, 2.5, 0.05, 0.9 * clamped);
      this.tone(420, 260, 0.05, 0.25 * clamped, 'triangle');
    } else {
      this.burst(1700, 2, 0.06, 0.9 * clamped);
      this.tone(210, 120, 0.09, 0.55 * clamped, 'sine');
    }
    if (perfect) this.tone(1560, 1980, 0.16, 0.12, 'triangle');
  }

  bounce(onTable: boolean): void {
    if (this.sport === 'table-tennis') {
      if (onTable) this.tone(1050, 820, 0.045, 0.45, 'sine');
      else this.tone(700, 500, 0.05, 0.25, 'sine');
      return;
    }
    if (this.sport === 'badminton') {
      this.burst(900, 1.2, 0.05, 0.25);
      return;
    }
    this.tone(150, 90, 0.07, 0.5, 'sine');
    this.burst(700, 1.5, 0.04, 0.3);
  }

  net(): void {
    this.burst(500, 0.8, 0.18, 0.55);
  }

  whoosh(): void {
    const context = this.ready();
    if (!context || !this.noise || !this.master) return;
    const source = context.createBufferSource();
    source.buffer = this.noise;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.4;
    const now = context.currentTime;
    filter.frequency.setValueAtTime(500, now);
    filter.frequency.exponentialRampToValueAtTime(2400, now + 0.16);
    const gain = envelope(context, now, 0.18, 0.18);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(now, Math.random() * 0.5, 0.2);
  }

  crowd(intensity: number): void {
    const context = this.ready();
    if (!context || !this.applause || !this.master) return;
    const source = context.createBufferSource();
    source.buffer = this.applause;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1400;
    filter.Q.value = 0.5;
    const gain = context.createGain();
    const now = context.currentTime;
    const peak = 0.12 + 0.3 * Math.min(1, intensity);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.25);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.5);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(now);
  }

  fault(): void {
    this.tone(520, 380, 0.22, 0.18, 'square');
  }

  dispose(): void {
    const context = this.context;
    this.context = null;
    this.master = null;
    if (context) void context.close().catch(() => undefined);
  }

  private ready(): AudioContext | null {
    if (!this.context || this.muted || this.context.state !== 'running') return null;
    return this.context;
  }

  private tone(from: number, to: number, seconds: number, volume: number, type: OscillatorType): void {
    const context = this.ready();
    if (!context || !this.master) return;
    const now = context.currentTime;
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, to), now + seconds);
    const gain = envelope(context, now, seconds, volume);
    oscillator.connect(gain).connect(this.master);
    oscillator.start(now);
    oscillator.stop(now + seconds + 0.02);
  }

  private burst(frequency: number, q: number, seconds: number, volume: number): void {
    const context = this.ready();
    if (!context || !this.noise || !this.master) return;
    const now = context.currentTime;
    const source = context.createBufferSource();
    source.buffer = this.noise;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const gain = envelope(context, now, seconds, volume);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(now, Math.random() * 0.5, seconds + 0.02);
  }
}

function envelope(context: AudioContext, now: number, seconds: number, volume: number): GainNode {
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), now + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
  return gain;
}

function createNoise(context: AudioContext, seconds: number): AudioBuffer {
  const buffer = context.createBuffer(1, Math.floor(context.sampleRate * seconds), context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
  return buffer;
}

/** Many overlapping short claps approximate a crowd applauding. */
function createApplause(context: AudioContext, seconds: number): AudioBuffer {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.floor(rate * seconds), rate);
  const data = buffer.getChannelData(0);
  const claps = Math.floor(seconds * 260);
  for (let clap = 0; clap < claps; clap += 1) {
    const start = Math.floor(Math.random() * (data.length - rate * 0.03));
    const length = Math.floor(rate * (0.006 + Math.random() * 0.012));
    const amplitude = 0.25 + Math.random() * 0.5;
    for (let index = 0; index < length; index += 1) {
      data[start + index] += (Math.random() * 2 - 1) * amplitude * (1 - index / length);
    }
  }
  for (let index = 0; index < data.length; index += 1) data[index] = Math.max(-1, Math.min(1, data[index] * 0.6));
  return buffer;
}
