import { SoundThemeId } from '../types/chess';

let audioCtx: AudioContext | null = null;
let masterBus: AudioNode | null = null;
let noiseBuffer: AudioBuffer | null = null;

function getAudioGraph(): { ctx: AudioContext; out: AudioNode; noise: AudioBuffer | null } | null {
  if (typeof window === 'undefined') return null;

  if (!audioCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    audioCtx = new AudioCtx();

    const lp = audioCtx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3800;
    lp.Q.value = 0.65;

    const comp = audioCtx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 14;
    comp.ratio.value = 4;
    comp.attack.value = 0.003;
    comp.release.value = 0.14;

    const masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.85;

    lp.connect(comp);
    comp.connect(masterGain);
    masterGain.connect(audioCtx.destination);
    masterBus = lp;

    try {
      const len = Math.floor(audioCtx.sampleRate * 0.035);
      const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const decay = 1 - i / len;
        ch[i] = (Math.random() * 2 - 1) * decay * decay;
      }
      noiseBuffer = buf;
    } catch {
      noiseBuffer = null;
    }
  }

  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }

  if (!masterBus) return null;
  return { ctx: audioCtx, out: masterBus, noise: noiseBuffer };
}

export type ChessSoundType =
  | 'move'
  | 'capture'
  | 'check'
  | 'mate'
  | 'castle'
  | 'promote'
  | 'illegal'
  | 'end';

type SoundStep =
  | {
      kind?: 'note';
      freq: number;
      endFreq?: number;
      dur: number;
      gain: number;
      delay?: number;
      attack?: number;
      harmonicRatio?: number;
      harmonicGain?: number;
      filterHz?: number;
    }
  | {
      kind: 'tap';
      centerHz: number;
      bodyHz: number;
      gain: number;
      delay?: number;
    };

const n = (
  freq: number,
  dur: number,
  gain: number,
  opts: Omit<Extract<SoundStep, { freq: number }>, 'kind' | 'freq' | 'dur' | 'gain'> = {}
): SoundStep => ({ freq, dur, gain, ...opts });

const tap = (centerHz: number, bodyHz: number, gain: number, delay = 0): SoundStep => ({
  kind: 'tap',
  centerHz,
  bodyHz,
  gain,
  delay,
});

const SOUND_PATTERNS: Record<SoundThemeId, Record<ChessSoundType, SoundStep[]>> = {
  melodic: {
    move: [n(392.0, 0.125, 0.13, { attack: 0.007, harmonicRatio: 2, harmonicGain: 0.2, filterHz: 2200 })],
    capture: [
      n(293.66, 0.14, 0.13, { attack: 0.006, harmonicRatio: 2, harmonicGain: 0.25, filterHz: 2400 }),
      n(440.0, 0.17, 0.12, { delay: 0.032, attack: 0.006, harmonicRatio: 2, harmonicGain: 0.22, filterHz: 2600 }),
    ],
    castle: [
      n(392.0, 0.14, 0.11, { attack: 0.007, harmonicRatio: 2, harmonicGain: 0.2, filterHz: 2300 }),
      n(587.33, 0.19, 0.13, { delay: 0.072, attack: 0.007, harmonicRatio: 2, harmonicGain: 0.2, filterHz: 2500 }),
    ],
    promote: [
      n(523.25, 0.15, 0.11, { harmonicRatio: 2, filterHz: 2600 }),
      n(659.25, 0.17, 0.11, { delay: 0.052, harmonicRatio: 2, filterHz: 2800 }),
      n(783.99, 0.2, 0.11, { delay: 0.104, harmonicRatio: 2, filterHz: 2900 }),
      n(1046.5, 0.3, 0.12, { delay: 0.156, harmonicRatio: 2, filterHz: 3100 }),
    ],
    check: [
      n(659.25, 0.16, 0.12, { attack: 0.007, harmonicRatio: 2, harmonicGain: 0.24, filterHz: 2700 }),
      n(987.77, 0.23, 0.11, { delay: 0.045, attack: 0.007, harmonicRatio: 2, harmonicGain: 0.18, filterHz: 2900 }),
    ],
    mate: [
      n(261.63, 0.5, 0.12, { attack: 0.009, harmonicRatio: 2, filterHz: 2500 }),
      n(392.0, 0.52, 0.11, { delay: 0.06, attack: 0.009, harmonicRatio: 2, filterHz: 2600 }),
      n(523.25, 0.56, 0.11, { delay: 0.12, attack: 0.009, harmonicRatio: 2, filterHz: 2700 }),
      n(659.25, 0.6, 0.11, { delay: 0.18, attack: 0.009, harmonicRatio: 2, filterHz: 2800 }),
      n(783.99, 0.68, 0.12, { delay: 0.24, attack: 0.009, harmonicRatio: 2, filterHz: 2900 }),
    ],
    end: [
      n(392.0, 0.2, 0.11, { harmonicRatio: 2, filterHz: 2400 }),
      n(523.25, 0.32, 0.12, { delay: 0.09, harmonicRatio: 2, filterHz: 2500 }),
    ],
    illegal: [n(115, 0.085, 0.1, { endFreq: 98, attack: 0.006, filterHz: 650 })],
  },
  velvet_piano: {
    move: [n(293.66, 0.16, 0.13, { attack: 0.01, harmonicRatio: 2, harmonicGain: 0.24, filterHz: 1500 })],
    capture: [
      n(220.0, 0.19, 0.12, { attack: 0.008, harmonicRatio: 2, harmonicGain: 0.25, filterHz: 1700 }),
      n(329.63, 0.22, 0.12, { delay: 0.028, attack: 0.008, harmonicRatio: 2, harmonicGain: 0.2, filterHz: 1850 }),
    ],
    castle: [
      n(261.63, 0.16, 0.11, { attack: 0.01, harmonicRatio: 2, filterHz: 1600 }),
      n(392.0, 0.22, 0.13, { delay: 0.075, attack: 0.01, harmonicRatio: 2, filterHz: 1800 }),
    ],
    promote: [
      n(523.25, 0.18, 0.1, { harmonicRatio: 2, filterHz: 2200 }),
      n(659.25, 0.2, 0.1, { delay: 0.055, harmonicRatio: 2, filterHz: 2400 }),
      n(783.99, 0.24, 0.11, { delay: 0.11, harmonicRatio: 2, filterHz: 2500 }),
      n(1174.66, 0.34, 0.1, { delay: 0.165, harmonicRatio: 1.5, filterHz: 2600 }),
    ],
    check: [
      n(587.33, 0.18, 0.12, { attack: 0.008, harmonicRatio: 2, harmonicGain: 0.22, filterHz: 2300 }),
      n(880.0, 0.26, 0.12, { delay: 0.055, attack: 0.008, harmonicRatio: 2, harmonicGain: 0.18, filterHz: 2500 }),
    ],
    mate: [
      n(261.63, 0.55, 0.11, { attack: 0.012, harmonicRatio: 2, filterHz: 2100 }),
      n(329.63, 0.55, 0.1, { delay: 0.06, attack: 0.012, harmonicRatio: 2, filterHz: 2200 }),
      n(392.0, 0.58, 0.1, { delay: 0.12, attack: 0.012, harmonicRatio: 2, filterHz: 2300 }),
      n(493.88, 0.62, 0.1, { delay: 0.18, attack: 0.012, harmonicRatio: 2, filterHz: 2400 }),
      n(587.33, 0.72, 0.11, { delay: 0.24, attack: 0.012, harmonicRatio: 2, filterHz: 2500 }),
    ],
    end: [
      n(349.23, 0.22, 0.11, { harmonicRatio: 2, filterHz: 1800 }),
      n(261.63, 0.36, 0.12, { delay: 0.09, harmonicRatio: 2, filterHz: 1800 }),
    ],
    illegal: [n(110.0, 0.09, 0.1, { endFreq: 96.0, attack: 0.006, filterHz: 600 })],
  },
  crystal_harp: {
    move: [n(659.25, 0.15, 0.09, { attack: 0.006, harmonicRatio: 2, harmonicGain: 0.16, filterHz: 3200 })],
    capture: [
      n(493.88, 0.17, 0.095, { attack: 0.006, harmonicRatio: 2, harmonicGain: 0.18, filterHz: 3400 }),
      n(659.25, 0.22, 0.1, { delay: 0.035, attack: 0.006, harmonicRatio: 2, harmonicGain: 0.2, filterHz: 3400 }),
    ],
    castle: [
      n(440.0, 0.18, 0.09, { attack: 0.007, harmonicRatio: 2, filterHz: 3200 }),
      n(659.25, 0.24, 0.1, { delay: 0.075, attack: 0.007, harmonicRatio: 2, filterHz: 3400 }),
    ],
    promote: [
      n(659.25, 0.2, 0.085, { harmonicRatio: 2, filterHz: 3400 }),
      n(830.61, 0.22, 0.085, { delay: 0.05, harmonicRatio: 2, filterHz: 3400 }),
      n(987.77, 0.26, 0.09, { delay: 0.1, harmonicRatio: 2, filterHz: 3500 }),
      n(1318.51, 0.36, 0.095, { delay: 0.15, harmonicRatio: 2, filterHz: 3600 }),
    ],
    check: [
      n(880.0, 0.22, 0.095, { attack: 0.006, harmonicRatio: 2, harmonicGain: 0.22, filterHz: 3400 }),
      n(1318.51, 0.3, 0.085, { delay: 0.05, attack: 0.006, harmonicRatio: 2, harmonicGain: 0.15, filterHz: 3600 }),
    ],
    mate: [
      n(329.63, 0.55, 0.095, { attack: 0.008, harmonicRatio: 2, filterHz: 3200 }),
      n(493.88, 0.58, 0.09, { delay: 0.055, attack: 0.008, harmonicRatio: 2, filterHz: 3300 }),
      n(659.25, 0.62, 0.09, { delay: 0.11, attack: 0.008, harmonicRatio: 2, filterHz: 3400 }),
      n(830.61, 0.68, 0.085, { delay: 0.165, attack: 0.008, harmonicRatio: 2, filterHz: 3500 }),
      n(987.77, 0.75, 0.095, { delay: 0.22, attack: 0.008, harmonicRatio: 2, filterHz: 3600 }),
    ],
    end: [
      n(493.88, 0.24, 0.09, { harmonicRatio: 2, filterHz: 3200 }),
      n(659.25, 0.36, 0.1, { delay: 0.09, harmonicRatio: 2, filterHz: 3400 }),
    ],
    illegal: [n(164.81, 0.09, 0.09, { endFreq: 146.83, attack: 0.006, filterHz: 900 })],
  },
  classic_wood: {
    move: [tap(920, 175, 0.15)],
    capture: [tap(1240, 225, 0.17), tap(780, 145, 0.13, 0.022)],
    castle: [tap(880, 165, 0.14), tap(1040, 195, 0.15, 0.08)],
    promote: [
      tap(1050, 190, 0.12),
      n(440.0, 0.14, 0.11, { delay: 0.025, harmonicRatio: 2, filterHz: 2400 }),
      n(659.25, 0.22, 0.12, { delay: 0.08, harmonicRatio: 2, filterHz: 2600 }),
    ],
    check: [
      tap(1150, 200, 0.12),
      n(587.33, 0.18, 0.11, { delay: 0.015, harmonicRatio: 2, filterHz: 2500 }),
      n(880.0, 0.24, 0.11, { delay: 0.065, harmonicRatio: 2, filterHz: 2700 }),
    ],
    mate: [
      tap(1200, 210, 0.13),
      n(261.63, 0.45, 0.11, { delay: 0.03, harmonicRatio: 2, filterHz: 2400 }),
      n(392.0, 0.5, 0.11, { delay: 0.09, harmonicRatio: 2, filterHz: 2500 }),
      n(523.25, 0.58, 0.12, { delay: 0.15, harmonicRatio: 2, filterHz: 2600 }),
      n(659.25, 0.65, 0.11, { delay: 0.21, harmonicRatio: 2, filterHz: 2700 }),
    ],
    end: [
      n(329.63, 0.2, 0.11, { harmonicRatio: 2, filterHz: 2200 }),
      n(440.0, 0.32, 0.12, { delay: 0.09, harmonicRatio: 2, filterHz: 2400 }),
    ],
    illegal: [n(112, 0.08, 0.11, { endFreq: 92, attack: 0.005, filterHz: 600 })],
  },
};

export function playChessSound(
  type: ChessSoundType,
  enabled: boolean,
  theme: SoundThemeId = 'melodic'
): void {
  if (!enabled) return;
  const graph = getAudioGraph();
  if (!graph) return;

  const { ctx, out, noise } = graph;
  const now = ctx.currentTime;

  const playNote = (step: Extract<SoundStep, { freq: number }>) => {
    const startAt = now + (step.delay ?? 0);
    const attack = step.attack ?? 0.008;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(step.freq, startAt);
    if (step.endFreq && step.endFreq !== step.freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, step.endFreq), startAt + step.dur);
    }

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(step.filterHz ?? 2600, startAt);
    filter.Q.value = 0.7;

    env.gain.setValueAtTime(0.0001, startAt);
    env.gain.linearRampToValueAtTime(step.gain, startAt + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, startAt + step.dur);

    osc.connect(filter);
    filter.connect(env);
    env.connect(out);
    osc.start(startAt);
    osc.stop(startAt + step.dur + 0.025);

    if (step.harmonicRatio && step.harmonicRatio > 1) {
      const overtone = ctx.createOscillator();
      const overtoneEnv = ctx.createGain();
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(step.freq * step.harmonicRatio, startAt);
      overtoneEnv.gain.setValueAtTime(0.0001, startAt);
      overtoneEnv.gain.linearRampToValueAtTime(
        step.gain * (step.harmonicGain ?? 0.18),
        startAt + attack
      );
      overtoneEnv.gain.exponentialRampToValueAtTime(0.0001, startAt + step.dur * 0.65);

      overtone.connect(overtoneEnv);
      overtoneEnv.connect(filter);
      overtone.start(startAt);
      overtone.stop(startAt + step.dur * 0.7 + 0.02);
    }
  };

  const steps = (SOUND_PATTERNS[theme] ?? SOUND_PATTERNS.melodic)[type];
  for (const step of steps) {
    if (step.kind === 'tap') {
      const delay = step.delay ?? 0;
      const startAt = now + delay;
      if (noise) {
        const src = ctx.createBufferSource();
        src.buffer = noise;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(step.centerHz, startAt);
        bp.Q.value = 1.8;

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, startAt);
        env.gain.linearRampToValueAtTime(step.gain * 0.85, startAt + 0.003);
        env.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.028);

        src.connect(bp);
        bp.connect(env);
        env.connect(out);
        src.start(startAt);
        src.stop(startAt + 0.035);
      }
      playNote({
        freq: step.bodyHz,
        endFreq: step.bodyHz * 0.78,
        dur: 0.065,
        gain: step.gain,
        delay,
        attack: 0.004,
        filterHz: 1100,
      });
    } else {
      playNote(step);
    }
  }
}
