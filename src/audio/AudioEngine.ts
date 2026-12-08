import { assetUrl } from '../content/assets';

/**
 * Placeholder soundscape, generated with WebAudio (no audio files, nothing to license):
 * soft wind, the occasional bird, and a chime when a zone lights up.
 * Final recordings can replace it later (public/assets/audio/README.md).
 * Mute silences everything immediately. Nothing plays before a user gesture.
 */
export type SoundKind = 'pick' | 'drop' | 'tick' | 'note' | 'chirp' | 'rustle' | 'whoosh' | 'chime' | 'knock' | 'pluck' | 'basket' | 'creak' | 'bell' | 'hop' | 'hover' | 'snort' | 'squirrel' | 'snuffle' | 'thump' | 'peck' | 'drum' | 'tubebell' | 'howl' | 'growl' | 'yowl' | 'bark';

interface Voice {
  base: number;
  type: OscillatorType;
  formant: [number, number];
  tempo: number;
  /** How much of the pentatonic-ish scale the voice uses (smaller = flatter, calmer). */
  range: number;
  gain: number;
}

/** Placeholder voices, one per character (and a soft one for the narrator). */
const VOICES: Record<string, Voice> = {
  skats: { base: 330, type: 'triangle', formant: [1000, 2100], tempo: 1, range: 1, gain: 0.07 },
  austina: { base: 440, type: 'sine', formant: [1200, 2600], tempo: 1.1, range: 0.8, gain: 0.08 },
  odzina: { base: 370, type: 'triangle', formant: [800, 1700], tempo: 0.95, range: 1, gain: 0.07 },
  deguntins: { base: 255, type: 'sawtooth', formant: [600, 1300], tempo: 1.05, range: 0.9, gain: 0.04 },
  plaukstina: { base: 300, type: 'triangle', formant: [700, 1500], tempo: 0.9, range: 0.7, gain: 0.07 },
  narrator: { base: 190, type: 'sine', formant: [500, 900], tempo: 1.15, range: 0.5, gain: 0.04 },
  // the characters of the trail
  annele: { base: 400, type: 'triangle', formant: [1100, 2300], tempo: 1, range: 0.9, gain: 0.07 },
  spriditis: { base: 340, type: 'triangle', formant: [1000, 2000], tempo: 0.95, range: 1, gain: 0.07 },
  rukis: { base: 480, type: 'square', formant: [900, 2200], tempo: 0.9, range: 1.1, gain: 0.03 },
  'forest-mother': { base: 270, type: 'sine', formant: [700, 1500], tempo: 1.2, range: 0.6, gain: 0.08 },
  'forest-king': { base: 140, type: 'sawtooth', formant: [450, 1000], tempo: 1.3, range: 0.5, gain: 0.04 },
  sikstulis: { base: 175, type: 'sawtooth', formant: [550, 1200], tempo: 1.05, range: 0.8, gain: 0.04 },
  lutausis: { base: 120, type: 'sawtooth', formant: [400, 900], tempo: 1.2, range: 0.6, gain: 0.04 },
};

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private birdTimer: ReturnType<typeof setTimeout> | null = null;
  private ambTimer: ReturnType<typeof setTimeout> | null = null;
  /** Decoded voice clips by key (public/assets/audio/voices/<key>.mp3), and the one playing now. */
  private readonly clips = new Map<string, AudioBuffer>();
  private readonly loading = new Map<string, Promise<void>>();
  private voiceNow: AudioBufferSourceNode | null = null;
  /** The river: a looping water sound placed in 3D at the nearest point of the river. */
  private river: { panner: PannerNode; gain: GainNode } | null = null;
  private muted = false;

  get supported(): boolean {
    return typeof window !== 'undefined' && typeof window.AudioContext === 'function';
  }

  /** Call from a user gesture (a click or key press). Safe to call repeatedly. */
  start(): void {
    if (!this.supported) return;
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.7;
    master.connect(ctx.destination);
    this.master = master;
    this.startWind(ctx, master);
    this.startRiver(ctx, master);
    this.scheduleBird();
    this.scheduleAmbience();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.master) {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.setTargetAtTime(muted ? 0 : 0.7, this.ctx.currentTime, 0.05);
    }
  }

  /** Short pentatonic chime. `index` picks the note so each zone sounds different. */
  chime(index = 0): void {
    const ctx = this.ctx;
    const master = this.out ?? this.master;
    if (!ctx || !master || this.muted) return;
    const scale = [392, 440, 523.25, 587.33, 659.25, 783.99];
    const base = scale[index % scale.length] ?? 440;
    [0, 2, 4].forEach((step, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = scale[(index + step) % scale.length] ?? base;
      const t0 = ctx.currentTime + i * 0.12;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.12, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.1);
      osc.connect(gain).connect(master);
      osc.start(t0);
      osc.stop(t0 + 1.2);
    });
  }

  /** Sounds of the things you touch in a scene (all generated, nothing to license). */
  play(kind: SoundKind, index = 0, at?: readonly [number, number, number]): void {
    if (!at) {
      this.playNow(kind, index);
      return;
    }
    // A sound that comes from a place: it is routed through a panner at that world position (the listener follows the head)
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.muted) return;
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 1.5;
    panner.rolloffFactor = 1.1;
    panner.positionX.value = at[0];
    panner.positionY.value = at[1];
    panner.positionZ.value = at[2];
    panner.connect(master);
    const before = this.out;
    this.out = panner;
    try {
      this.playNow(kind, index);
    } finally {
      this.out = before;
    }
    setTimeout(() => panner.disconnect(), 6000); // after the longest sound has died away
  }

  /** Where the sounds being made right now go (a panner, for sounds that come from a place); null = straight to the mix. */
  private out: AudioNode | null = null;

  /** Plays a later part of a sound (a chatter, a second bark) to the same place as the first. */
  private later(fn: () => void, ms: number): void {
    const out = this.out;
    setTimeout(() => {
      const before = this.out;
      this.out = out;
      try {
        fn();
      } finally {
        this.out = before;
      }
    }, ms);
  }

  private playNow(kind: SoundKind, index: number): void {
    switch (kind) {
      case 'chime':
        this.chime(index);
        break;
      case 'chirp':
        this.chirp();
        break;
      case 'note': {
        // a wooden bar: a clear tone with a short, bright overtone
        const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5];
        const f = scale[((index % 8) + 8) % 8] ?? 523.25;
        this.blip('sine', f, f, 0.9, 0.2);
        this.blip('triangle', f * 4, f * 4, 0.12, 0.05);
        break;
      }
      case 'knock':
        this.blip('triangle', 340, 190, 0.1, 0.22);
        this.blip('square', 900, 500, 0.03, 0.04);
        break;
      case 'tick':
        this.blip('triangle', 1200, 900, 0.05, 0.08);
        break;
      case 'pick':
        this.blip('sine', 520, 720, 0.08, 0.1);
        break;
      case 'drop':
        this.blip('sine', 320, 190, 0.11, 0.14);
        break;
      case 'rustle':
        this.noise(0.7, 'highpass', 2200, 3600, 0.09);
        break;
      case 'pluck':
        this.noise(0.12, 'lowpass', 900, 500, 0.16);
        this.blip('sine', 240, 110, 0.14, 0.2);
        break;
      case 'basket':
        this.blip('sine', 150, 80, 0.16, 0.22);
        this.noise(0.18, 'bandpass', 1800, 1200, 0.07);
        break;
      case 'creak':
        this.blip('sawtooth', 150, 105, 0.38, 0.045);
        break;
      case 'bell':
        this.blip('sine', 988, 988, 1.3, 0.1);
        this.blip('sine', 1976, 1976, 0.7, 0.04);
        break;
      case 'hop':
        this.blip('sine', 280, 640, 0.13, 0.13);
        break;
      case 'hover':
        this.blip('sine', 1700, 1900, 0.03, 0.025);
        break;
      case 'snort':
        this.noise(0.28, 'bandpass', 500, 280, 0.2);
        this.blip('sawtooth', 130, 90, 0.2, 0.05);
        break;
      case 'squirrel':
        // a rapid, scolding chatter
        for (let i = 0; i < 9; i++) this.later(() => this.blip('square', 2400 + (i % 3) * 260, 1900, 0.035, 0.05), i * 70);
        break;
      case 'snuffle':
        for (let i = 0; i < 4; i++) this.later(() => this.noise(0.1, 'bandpass', 1500, 2400, 0.1), i * 140);
        break;
      case 'thump':
        this.blip('sine', 110, 55, 0.14, 0.3);
        this.later(() => this.blip('sine', 100, 50, 0.14, 0.26), 120);
        break;
      case 'peck':
        // a woodpecker's drumming: a fast burst of dry knocks
        for (let i = 0; i < 9; i++) this.later(() => this.blip('square', 1500, 600, 0.022, 0.07), i * 56);
        break;
      case 'whoosh':
        this.noise(1.1, 'bandpass', 300, 1400, 0.12);
        break;
      case 'drum': {
        // a skin drum: a quick pitch drop and a soft slap; three sizes, deepest first
        const f = [78, 120, 190][((index % 3) + 3) % 3]!;
        this.blip('sine', f * 2.1, f, 0.32, 0.5);
        this.blip('triangle', f * 3.2, f * 1.4, 0.12, 0.12);
        this.noise(0.05, 'bandpass', 1800, 2400, 0.1);
        break;
      }
      case 'tubebell': {
        // a tubular bell: inharmonic partials with a long ring; low bell first, seven in a pentatonic scale
        const scale = [392, 440, 523.25, 587.33, 659.25, 783.99, 880];
        const f = scale[((index % 7) + 7) % 7]!;
        [1, 2.76, 5.4].forEach((m, i) => this.blip('sine', f * m, f * m, 2.4 / (1 + i), 0.18 / (1 + i * 1.6)));
        this.noise(0.03, 'highpass', 4000, 5000, 0.06);
        break;
      }
      case 'howl':
        // a wolf: a long rising and falling note with a wavering voice
        this.call('sawtooth', [[0, 300], [0.5, 560], [1.6, 540], [2.5, 330]], 2.6, 0.13, 5.5, 14, 1400);
        this.call('sine', [[0, 600], [0.5, 1120], [1.6, 1080], [2.5, 660]], 2.6, 0.04, 5.5, 20, 3000);
        break;
      case 'growl':
        // a bear: a low rumble that flutters, with a breath of noise
        this.call('sawtooth', [[0, 78], [0.5, 68], [1.2, 52]], 1.3, 0.2, 26, 9, 420);
        this.noise(1.1, 'lowpass', 600, 300, 0.12);
        break;
      case 'yowl':
        // a lynx: a rare, drawn-out cat call, twice
        this.call('triangle', [[0, 480], [0.25, 880], [0.7, 520]], 0.75, 0.14, 7, 18, 2200);
        this.later(() => this.call('triangle', [[0, 520], [0.3, 940], [0.8, 560]], 0.85, 0.12, 7, 18, 2200), 950);
        this.noise(0.5, 'bandpass', 2600, 3400, 0.04);
        break;
      case 'bark':
        // a roe deer's alarm bark: short, hoarse, repeated
        [0, 280, 620].forEach((d, i) => this.later(() => {
          this.call('sawtooth', [[0, 330 - i * 20], [0.12, 240]], 0.14, 0.14, 0, 0, 1100);
          this.noise(0.12, 'bandpass', 900, 700, 0.12);
        }, d));
        break;
    }
  }

  /**
   * One animal call: an oscillator whose pitch follows `path` ([seconds, Hz] points), with an optional vibrato
   * (Hz, depth in Hz), a low-pass "mouth" and a soft attack and release.
   */
  private call(type: OscillatorType, path: ReadonlyArray<readonly [number, number]>, dur: number, gain: number, vibHz: number, vibDepth: number, lowpass: number): void {
    const ctx = this.ctx;
    const master = this.out ?? this.master;
    if (!ctx || !master || this.muted) return;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(path[0]![1], t0);
    for (const [t, f] of path.slice(1)) osc.frequency.linearRampToValueAtTime(f, t0 + t);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + Math.min(0.25, dur * 0.2));
    g.gain.setValueAtTime(gain, t0 + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(filter).connect(g).connect(master);
    if (vibHz > 0) {
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = vibHz;
      depth.gain.value = vibDepth;
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(t0);
      lfo.stop(t0 + dur + 0.05);
    }
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  /** Starts loading and decoding the voice clips (call after the first tap, when audio is allowed). */
  preload(keys: readonly string[]): void {
    for (const key of keys) void this.load(key);
  }

  private load(key: string): Promise<void> {
    const ctx = this.ctx;
    let p = this.loading.get(key);
    if (!p && ctx) {
      p = fetch(assetUrl(`audio/voices/${key}.mp3`))
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((data) => ctx.decodeAudioData(data))
        .then((buffer) => {
          this.clips.set(key, buffer);
        })
        .catch((error: unknown) => {
          console.warn(`[voice] "${key}" could not be loaded; the generated babble is used instead`, error);
        });
      this.loading.set(key, p);
    }
    return p ?? Promise.resolve();
  }

  /** Stops whatever is being said. */
  stopSpeech(): void {
    try {
      this.voiceNow?.stop();
    } catch {
      // already ended
    }
    this.voiceNow = null;
  }

  /**
   * A character says a line. With a voice clip (the generated speech of the trail) it plays that; if the clip is
   * not ready, or there is none, it falls back to a placeholder babble of short pitched syllables shaped by the
   * text (one to three per word, pauses at punctuation, a lift at a question mark), one pitch and timbre per
   * character. Empty text just stops the voice. Returns the length in seconds (the mouth moves for that long).
   */
  speak(voice: string, text: string, clip?: string): number {
    this.stopSpeech();
    if (!text) return 0;
    const buffer = clip ? this.clips.get(clip) : undefined;
    if (clip && !buffer) void this.load(clip); // ready for next time
    if (buffer && this.ctx && this.master) {
      if (!this.muted) {
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(this.master);
        src.onended = () => {
          if (this.voiceNow === src) this.voiceNow = null;
        };
        src.start();
        this.voiceNow = src;
      }
      return buffer.duration;
    }
    return this.babble(voice, text);
  }

  private babble(voice: string, text: string): number {
    const v = VOICES[voice] ?? VOICES.narrator!;
    const words = text.split(/\s+/).filter(Boolean);
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
    const scale = [0, 2, 4, 7, 9, 12, 14, 16];
    let t = 0;
    for (const word of words) {
      const syll = 1 + (word.length > 4 ? 1 : 0) + (word.length > 8 ? 1 : 0);
      for (let s = 0; s < syll && t < 8; s++) {
        h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
        const step = scale[h % scale.length]! * v.range;
        const last = s === syll - 1;
        const lift = last && word.endsWith('?') ? 1.28 : last && /[.!]$/.test(word) ? 0.92 : 1;
        this.syllable(v, v.base * 2 ** (step / 12) * lift, t, 0.07 + (h % 5) * 0.008, (h >>> 8) % 3);
        t += 0.1 * v.tempo;
      }
      t += 0.045 * v.tempo + (/[,;:]$/.test(word) ? 0.14 : /[.!?…]$/.test(word) ? 0.3 : 0);
    }
    return t;
  }

  private syllable(v: Voice, f: number, at: number, dur: number, vowel: number): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.muted) return;
    const t0 = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    osc.type = v.type;
    osc.frequency.setValueAtTime(f * 0.96, t0);
    osc.frequency.linearRampToValueAtTime(f, t0 + dur * 0.4);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 6 + vowel;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = f * 0.012;
    lfo.connect(lfoGain).connect(osc.frequency);
    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.value = v.formant[0] + (v.formant[1] - v.formant[0]) * (vowel / 2);
    formant.Q.value = 2.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(v.gain, t0 + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(formant).connect(g).connect(master);
    osc.start(t0);
    lfo.start(t0);
    osc.stop(t0 + dur + 0.02);
    lfo.stop(t0 + dur + 0.02);
  }

  private blip(type: OscillatorType, f0: number, f1: number, dur: number, gain: number): void {
    const ctx = this.ctx;
    const master = this.out ?? this.master;
    if (!ctx || !master || this.muted) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const t0 = ctx.currentTime;
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, filter: BiquadFilterType, f0: number, f1: number, gain: number): void {
    const ctx = this.ctx;
    const master = this.out ?? this.master;
    if (!ctx || !master || this.muted) return;
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    const t0 = ctx.currentTime;
    f.frequency.setValueAtTime(f0, t0);
    f.frequency.exponentialRampToValueAtTime(f1, t0 + dur * 0.5);
    f.frequency.exponentialRampToValueAtTime(f0, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t0);
  }

  dispose(): void {
    if (this.birdTimer) clearTimeout(this.birdTimer);
    this.birdTimer = null;
    if (this.ambTimer) clearTimeout(this.ambTimer);
    this.ambTimer = null;
    void this.ctx?.close();
    this.ctx = null;
    this.master = null;
  }

  private startWind(ctx: AudioContext, out: AudioNode): void {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      // Brown-ish noise: soft and low
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      data[i] = last * 3.5;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    const gain = ctx.createGain();
    gain.gain.value = 0.16;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 0.07;
    lfo.connect(lfoDepth).connect(gain.gain);
    src.connect(filter).connect(gain).connect(out);
    src.start();
    lfo.start();
  }

  /**
   * Running water: pink-ish noise through a band that rushes (slowly swelling) and a bright sparkle, played from a
   * point in space, so it is louder and clearer as you walk toward the river and fades as you walk away.
   */
  private startRiver(ctx: AudioContext, out: AudioNode): void {
    const length = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.11;
    }
    // (the loop's end meets its start: cross-fade a short stretch so there is no click)
    const fade = Math.floor(ctx.sampleRate * 0.05);
    for (let i = 0; i < fade; i++) data[length - fade + i] = data[length - fade + i]! * (1 - i / fade) + data[i]! * (i / fade);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const rush = ctx.createBiquadFilter();
    rush.type = 'bandpass';
    rush.frequency.value = 650;
    rush.Q.value = 0.55;
    const rushGain = ctx.createGain();
    rushGain.gain.value = 0.55;
    const sparkle = ctx.createBiquadFilter();
    sparkle.type = 'highpass';
    sparkle.frequency.value = 2600;
    const sparkleGain = ctx.createGain();
    sparkleGain.gain.value = 0.2;
    for (const [rate, depth, target] of [
      [0.31, 0.22, rushGain.gain],
      [1.1, 0.09, sparkleGain.gain],
    ] as const) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = rate;
      const d = ctx.createGain();
      d.gain.value = depth;
      lfo.connect(d).connect(target);
      lfo.start();
    }
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 3.5;
    panner.rolloffFactor = 1.15;
    panner.maxDistance = 140;
    src.connect(rush).connect(rushGain).connect(gain);
    src.connect(sparkle).connect(sparkleGain).connect(gain);
    gain.connect(panner).connect(out);
    src.start();
    this.river = { panner, gain };
  }

  /** Where the listener is and faces, and where the river is (every frame); the water only sounds in the forest. */
  setSpatial(s: { listener: readonly number[]; forward: readonly number[]; river: readonly number[]; active: boolean }): void {
    const ctx = this.ctx;
    const river = this.river;
    if (!ctx || !river) return;
    const L = ctx.listener;
    const [x, y, z] = s.listener as [number, number, number];
    const [fx, fy, fz] = s.forward as [number, number, number];
    if (L.positionX) {
      L.positionX.value = x;
      L.positionY.value = y;
      L.positionZ.value = z;
      L.forwardX.value = fx;
      L.forwardY.value = fy;
      L.forwardZ.value = fz;
      L.upX.value = 0;
      L.upY.value = 1;
      L.upZ.value = 0;
    } else {
      (L as unknown as { setPosition(a: number, b: number, c: number): void }).setPosition(x, y, z);
      (L as unknown as { setOrientation(...a: number[]): void }).setOrientation(fx, fy, fz, 0, 1, 0);
    }
    river.panner.positionX.value = s.river[0]!;
    river.panner.positionY.value = 0.3;
    river.panner.positionZ.value = s.river[2]!;
    river.gain.gain.setTargetAtTime(s.active ? 1 : 0, ctx.currentTime, 0.4);
  }

  /** Now and then: a gust through the pines, or a woodpecker far away. */
  private scheduleAmbience(): void {
    this.ambTimer = setTimeout(
      () => {
        if (Math.random() < 0.28) this.woodpecker();
        else this.noise(1.8 + Math.random(), 'bandpass', 700, 1500, 0.045);
        this.scheduleAmbience();
      },
      7000 + Math.random() * 9000,
    );
  }

  private woodpecker(): void {
    const n = 6 + Math.floor(Math.random() * 5);
    for (let i = 0; i < n; i++) setTimeout(() => this.blip('square', 1600, 700, 0.025, 0.035), i * 78);
  }

  private scheduleBird(): void {
    this.birdTimer = setTimeout(
      () => {
        this.chirp();
        this.scheduleBird();
      },
      3500 + Math.random() * 5000,
    );
  }

  private chirp(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.muted) return;
    const f = 2400 + Math.random() * 900;
    for (let i = 0; i < 2; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = ctx.currentTime + i * 0.14;
      osc.frequency.setValueAtTime(f, t0);
      osc.frequency.exponentialRampToValueAtTime(f * 1.35, t0 + 0.09);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.035, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
      osc.connect(gain).connect(master);
      osc.start(t0);
      osc.stop(t0 + 0.14);
    }
  }
}
