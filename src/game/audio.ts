/**
 * All sound is synthesised in the browser with WebAudio.
 * No audio files — the beats below are original and written as note lists.
 */

type Note = [beat: number, midi: number, length: number];
type Stab = [beat: number, midis: number[], length: number];
type Hit = [beat: number, length: number, peak: number];

export interface Score {
  bpm: number;
  wave?: OscillatorType;
  leadPeak?: number;
  cutoff?: number;
  bass?: Note[];
  stabs?: Stab[];
  lead?: Note[];
  kick?: number[];
  snare?: number[];
  hats?: number;
  crash?: Hit;
  end: number;
}

const VICTORY_BEAT: Score = {
  bpm: 118,
  bass: [
    [0, 38, 0.75], [1, 50, 0.25], [1.5, 45, 0.5], [2.5, 48, 0.5], [3, 45, 0.5], [3.5, 41, 0.5],
    [4, 43, 0.75], [5, 55, 0.25], [5.5, 50, 0.5], [6.5, 47, 0.5], [7, 45, 0.5], [7.5, 40, 0.5], [8, 38, 3],
  ],
  stabs: [
    [1.5, [62, 65, 69, 72], 0.25], [3, [62, 65, 69, 72], 0.25], [5.5, [65, 71, 76], 0.25],
    [7, [57, 62, 64, 67], 0.35], [8, [62, 66, 69, 71, 76], 3],
  ],
  lead: [
    [1.5, 69, 0.25], [1.75, 72, 0.25], [2, 74, 1.1], [3.5, 69, 0.4], [4, 67, 0.4], [4.5, 71, 0.4],
    [5, 76, 0.8], [6, 74, 0.4], [6.5, 78, 0.4], [7, 81, 0.4], [7.5, 83, 0.4], [8, 86, 2.6],
  ],
  kick: [0, 2, 2.5, 4, 6, 6.5, 8],
  snare: [1, 3, 5, 7, 7.5, 7.75],
  hats: 8,
  crash: [8, 1.5, 0.28],
  end: 11,
};

export const SOUNDS = {
  victory: VICTORY_BEAT,
  open: {
    bpm: 132, wave: 'triangle', leadPeak: 0.24,
    bass: [[0, 38, 0.5], [0.75, 38, 0.25], [1, 45, 0.5], [2, 38, 1.5]],
    lead: [[1, 62, 0.25], [1.25, 65, 0.25], [1.5, 69, 0.25], [1.75, 76, 0.25], [2, 74, 1.4]],
    kick: [0, 2], snare: [1.75], hats: 2, crash: [2, 0.8, 0.12], end: 3.6,
  },
  right: {
    bpm: 150, leadPeak: 0.14,
    bass: [[0, 43, 0.5], [0.75, 43, 1]],
    stabs: [[0.75, [62, 67, 71, 74], 1]],
    lead: [[0, 67, 0.25], [0.25, 71, 0.25], [0.5, 74, 0.25], [0.75, 79, 1]],
    kick: [0, 0.75], crash: [0.75, 0.6, 0.16], end: 2,
  },
  wrong: {
    bpm: 120, wave: 'sawtooth', leadPeak: 0.22, cutoff: 900,
    bass: [[0, 40, 0.45], [0.6, 34, 0.95]],
    lead: [[0, 52, 0.45], [0.6, 46, 0.95]],
    kick: [0.6], end: 1.7,
  },
  message: { bpm: 120, wave: 'sine', leadPeak: 0.3, lead: [[0, 79, 0.18], [0.22, 86, 0.32]], end: 0.6 },
} satisfies Record<string, Score>;

export type SoundName = keyof typeof SOUNDS;

function playScore(ctx: AudioContext, score: Score, out: AudioNode): void {
  const beat = 60 / score.bpm;
  const start = ctx.currentTime + 0.05;
  const at = (b: number) => start + b * beat;

  const master = ctx.createGain();
  master.gain.value = 0.55;
  const limiter = ctx.createDynamicsCompressor();
  master.connect(limiter);
  limiter.connect(out);

  const envelope = (when: number, peak: number, length: number, hold: boolean) => {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(peak, when + 0.012);
    if (hold) gain.gain.setValueAtTime(peak, when + Math.max(0.02, length * 0.55));
    gain.gain.exponentialRampToValueAtTime(0.0001, when + length + 0.04);
    gain.connect(master);
    return gain;
  };

  const tone = (
    type: OscillatorType, midi: number, when: number, length: number, peak: number, cutoff: number, detune = 0,
  ) => {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    osc.type = type;
    osc.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
    osc.detune.value = detune;
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    osc.connect(filter);
    filter.connect(envelope(when, peak, length, true));
    osc.start(when);
    osc.stop(when + length + 0.1);
  };

  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

  const hiss = (when: number, length: number, peak: number, cutoff: number) => {
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    source.buffer = noise;
    filter.type = 'highpass';
    filter.frequency.value = cutoff;
    source.connect(filter);
    filter.connect(envelope(when, peak, length, false));
    source.start(when);
    source.stop(when + length + 0.1);
  };

  const kick = (when: number) => {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, when);
    osc.frequency.exponentialRampToValueAtTime(45, when + 0.13);
    osc.connect(envelope(when, 0.85, 0.22, false));
    osc.start(when);
    osc.stop(when + 0.35);
  };

  (score.kick ?? []).forEach((b) => kick(at(b)));
  (score.snare ?? []).forEach((b) => {
    const soft = b % 1 !== 0;
    hiss(at(b), 0.15, soft ? 0.18 : 0.36, 1500);
    tone('triangle', 55, at(b), 0.08, soft ? 0.1 : 0.22, 1200);
  });
  for (let b = 0; b < (score.hats ?? 0); b += 0.5) hiss(at(b), 0.04, b % 1 ? 0.14 : 0.08, 7500);
  if (score.crash) hiss(at(score.crash[0]), score.crash[1], score.crash[2], 4500);

  (score.bass ?? []).forEach((n) => {
    tone('sawtooth', n[1], at(n[0]), n[2] * beat, 0.22, 520);
    tone('sine', n[1], at(n[0]), n[2] * beat, 0.3, 2000);
  });
  (score.stabs ?? []).forEach((chord) => {
    chord[1].forEach((midi) => {
      tone('sawtooth', midi, at(chord[0]), chord[2] * beat, 0.055, 2600, -7);
      tone('sawtooth', midi, at(chord[0]), chord[2] * beat, 0.055, 2600, 7);
    });
  });
  (score.lead ?? []).forEach((n) =>
    tone(score.wave ?? 'square', n[1], at(n[0]), n[2] * beat, score.leadPeak ?? 0.13, score.cutoff ?? 3200),
  );
}

let ctx: AudioContext | null = null;
let output: GainNode | null = null;

function context(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Engine = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Engine) return null;
  if (!ctx) ctx = new Engine();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

export function stopSound(): void {
  if (output) {
    output.disconnect();
    output = null;
  }
}

/** Play a cue. A message ping may overlap other sounds; anything else replaces the last beat. */
export function playSound(name: SoundName, enabled = true): void {
  if (!enabled) return;
  const ac = context();
  if (!ac) return;
  if (name === 'message') {
    playScore(ac, SOUNDS.message, ac.destination);
    return;
  }
  stopSound();
  output = ac.createGain();
  output.connect(ac.destination);
  playScore(ac, SOUNDS[name], output);
}
