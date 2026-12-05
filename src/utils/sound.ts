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

interface NoteOptions {
  freq: number;
  endFreq?: number;
  dur: number;
  gain: number;
  delay?: number;
  attack?: number;
  wave?: OscillatorType;
  harmonicRatio?: number;
  harmonicGain?: number;
  filterHz?: number;
}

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

  const note = ({
    freq,
    endFreq,
    dur,
    gain,
    delay = 0,
    attack = 0.008,
    wave = 'sine',
    harmonicRatio,
    harmonicGain = 0.18,
    filterHz = 2600,
  }: NoteOptions) => {
    const startAt = now + delay;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc.type = wave;
    osc.frequency.setValueAtTime(freq, startAt);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), startAt + dur);
    }

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterHz, startAt);
    filter.Q.value = 0.7;

    env.gain.setValueAtTime(0.0001, startAt);
    env.gain.linearRampToValueAtTime(gain, startAt + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);

    osc.connect(filter);
    filter.connect(env);
    env.connect(out);

    osc.start(startAt);
    osc.stop(startAt + dur + 0.025);

    if (harmonicRatio && harmonicRatio > 1) {
      const overtone = ctx.createOscillator();
      const overtoneEnv = ctx.createGain();
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(freq * harmonicRatio, startAt);
      overtoneEnv.gain.setValueAtTime(0.0001, startAt);
      overtoneEnv.gain.linearRampToValueAtTime(gain * harmonicGain, startAt + attack);
      overtoneEnv.gain.exponentialRampToValueAtTime(0.0001, startAt + dur * 0.65);

      overtone.connect(overtoneEnv);
      overtoneEnv.connect(filter);

      overtone.start(startAt);
      overtone.stop(startAt + dur * 0.7 + 0.02);
    }
  };

  const woodTap = (centerHz: number, bodyHz: number, gain: number, delay = 0) => {
    const startAt = now + delay;
    if (noise) {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(centerHz, startAt);
      bp.Q.value = 1.8;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startAt);
      env.gain.linearRampToValueAtTime(gain * 0.85, startAt + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.028);

      src.connect(bp);
      bp.connect(env);
      env.connect(out);
      src.start(startAt);
      src.stop(startAt + 0.035);
    }

    note({
      freq: bodyHz,
      endFreq: bodyHz * 0.78,
      dur: 0.065,
      gain,
      delay,
      attack: 0.004,
      wave: 'sine',
      filterHz: 1100,
    });
  };

  if (theme === 'velvet_piano') {
    switch (type) {
      case 'move':
        note({ freq: 293.66, dur: 0.16, gain: 0.13, attack: 0.01, harmonicRatio: 2, harmonicGain: 0.24, filterHz: 1500 });
        break;
      case 'capture':
        note({ freq: 220.0, dur: 0.19, gain: 0.12, delay: 0, attack: 0.008, harmonicRatio: 2, harmonicGain: 0.25, filterHz: 1700 });
        note({ freq: 329.63, dur: 0.22, gain: 0.12, delay: 0.028, attack: 0.008, harmonicRatio: 2, harmonicGain: 0.2, filterHz: 1850 });
        break;
      case 'castle':
        note({ freq: 261.63, dur: 0.16, gain: 0.11, delay: 0, attack: 0.01, harmonicRatio: 2, filterHz: 1600 });
        note({ freq: 392.0, dur: 0.22, gain: 0.13, delay: 0.075, attack: 0.01, harmonicRatio: 2, filterHz: 1800 });
        break;
      case 'promote':
        note({ freq: 523.25, dur: 0.18, gain: 0.1, delay: 0, harmonicRatio: 2, filterHz: 2200 });
        note({ freq: 659.25, dur: 0.2, gain: 0.1, delay: 0.055, harmonicRatio: 2, filterHz: 2400 });
        note({ freq: 783.99, dur: 0.24, gain: 0.11, delay: 0.11, harmonicRatio: 2, filterHz: 2500 });
        note({ freq: 1174.66, dur: 0.34, gain: 0.1, delay: 0.165, harmonicRatio: 1.5, filterHz: 2600 });
        break;
      case 'check':
        note({ freq: 587.33, dur: 0.18, gain: 0.12, delay: 0, attack: 0.008, harmonicRatio: 2, harmonicGain: 0.22, filterHz: 2300 });
        note({ freq: 880.0, dur: 0.26, gain: 0.12, delay: 0.055, attack: 0.008, harmonicRatio: 2, harmonicGain: 0.18, filterHz: 2500 });
        break;
      case 'mate':
        note({ freq: 261.63, dur: 0.55, gain: 0.11, delay: 0, attack: 0.012, harmonicRatio: 2, filterHz: 2100 });
        note({ freq: 329.63, dur: 0.55, gain: 0.1, delay: 0.06, attack: 0.012, harmonicRatio: 2, filterHz: 2200 });
        note({ freq: 392.0, dur: 0.58, gain: 0.1, delay: 0.12, attack: 0.012, harmonicRatio: 2, filterHz: 2300 });
        note({ freq: 493.88, dur: 0.62, gain: 0.1, delay: 0.18, attack: 0.012, harmonicRatio: 2, filterHz: 2400 });
        note({ freq: 587.33, dur: 0.72, gain: 0.11, delay: 0.24, attack: 0.012, harmonicRatio: 2, filterHz: 2500 });
        break;
      case 'end':
        note({ freq: 349.23, dur: 0.22, gain: 0.11, delay: 0, harmonicRatio: 2, filterHz: 1800 });
        note({ freq: 261.63, dur: 0.36, gain: 0.12, delay: 0.09, harmonicRatio: 2, filterHz: 1800 });
        break;
      case 'illegal':
        note({ freq: 110.0, endFreq: 96.0, dur: 0.09, gain: 0.1, attack: 0.006, filterHz: 600 });
        break;
    }
    return;
  }

  if (theme === 'crystal_harp') {
    switch (type) {
      case 'move':
        note({ freq: 659.25, dur: 0.15, gain: 0.09, attack: 0.006, harmonicRatio: 2, harmonicGain: 0.16, filterHz: 3200 });
        break;
      case 'capture':
        note({ freq: 493.88, dur: 0.17, gain: 0.095, delay: 0, attack: 0.006, harmonicRatio: 2, harmonicGain: 0.18, filterHz: 3400 });
        note({ freq: 659.25, dur: 0.22, gain: 0.1, delay: 0.035, attack: 0.006, harmonicRatio: 2, harmonicGain: 0.2, filterHz: 3400 });
        break;
      case 'castle':
        note({ freq: 440.0, dur: 0.18, gain: 0.09, delay: 0, attack: 0.007, harmonicRatio: 2, filterHz: 3200 });
        note({ freq: 659.25, dur: 0.24, gain: 0.1, delay: 0.075, attack: 0.007, harmonicRatio: 2, filterHz: 3400 });
        break;
      case 'promote':
        note({ freq: 659.25, dur: 0.2, gain: 0.085, delay: 0, harmonicRatio: 2, filterHz: 3400 });
        note({ freq: 830.61, dur: 0.22, gain: 0.085, delay: 0.05, harmonicRatio: 2, filterHz: 3400 });
        note({ freq: 987.77, dur: 0.26, gain: 0.09, delay: 0.1, harmonicRatio: 2, filterHz: 3500 });
        note({ freq: 1318.51, dur: 0.36, gain: 0.095, delay: 0.15, harmonicRatio: 2, filterHz: 3600 });
        break;
      case 'check':
        note({ freq: 880.0, dur: 0.22, gain: 0.095, delay: 0, attack: 0.006, harmonicRatio: 2, harmonicGain: 0.22, filterHz: 3400 });
        note({ freq: 1318.51, dur: 0.3, gain: 0.085, delay: 0.05, attack: 0.006, harmonicRatio: 2, harmonicGain: 0.15, filterHz: 3600 });
        break;
      case 'mate':
        note({ freq: 329.63, dur: 0.55, gain: 0.095, delay: 0, attack: 0.008, harmonicRatio: 2, filterHz: 3200 });
        note({ freq: 493.88, dur: 0.58, gain: 0.09, delay: 0.055, attack: 0.008, harmonicRatio: 2, filterHz: 3300 });
        note({ freq: 659.25, dur: 0.62, gain: 0.09, delay: 0.11, attack: 0.008, harmonicRatio: 2, filterHz: 3400 });
        note({ freq: 830.61, dur: 0.68, gain: 0.085, delay: 0.165, attack: 0.008, harmonicRatio: 2, filterHz: 3500 });
        note({ freq: 987.77, dur: 0.75, gain: 0.095, delay: 0.22, attack: 0.008, harmonicRatio: 2, filterHz: 3600 });
        break;
      case 'end':
        note({ freq: 493.88, dur: 0.24, gain: 0.09, delay: 0, harmonicRatio: 2, filterHz: 3200 });
        note({ freq: 659.25, dur: 0.36, gain: 0.1, delay: 0.09, harmonicRatio: 2, filterHz: 3400 });
        break;
      case 'illegal':
        note({ freq: 164.81, endFreq: 146.83, dur: 0.09, gain: 0.09, attack: 0.006, filterHz: 900 });
        break;
    }
    return;
  }

  if (theme === 'classic_wood') {
    switch (type) {
      case 'move':
        woodTap(920, 175, 0.15, 0);
        break;
      case 'capture':
        woodTap(1240, 225, 0.17, 0);
        woodTap(780, 145, 0.13, 0.022);
        break;
      case 'castle':
        woodTap(880, 165, 0.14, 0);
        woodTap(1040, 195, 0.15, 0.08);
        break;
      case 'promote':
        woodTap(1050, 190, 0.12, 0);
        note({ freq: 440.0, dur: 0.14, gain: 0.11, delay: 0.025, harmonicRatio: 2, filterHz: 2400 });
        note({ freq: 659.25, dur: 0.22, gain: 0.12, delay: 0.08, harmonicRatio: 2, filterHz: 2600 });
        break;
      case 'check':
        woodTap(1150, 200, 0.12, 0);
        note({ freq: 587.33, dur: 0.18, gain: 0.11, delay: 0.015, harmonicRatio: 2, filterHz: 2500 });
        note({ freq: 880.0, dur: 0.24, gain: 0.11, delay: 0.065, harmonicRatio: 2, filterHz: 2700 });
        break;
      case 'mate':
        woodTap(1200, 210, 0.13, 0);
        note({ freq: 261.63, dur: 0.45, gain: 0.11, delay: 0.03, harmonicRatio: 2, filterHz: 2400 });
        note({ freq: 392.0, dur: 0.5, gain: 0.11, delay: 0.09, harmonicRatio: 2, filterHz: 2500 });
        note({ freq: 523.25, dur: 0.58, gain: 0.12, delay: 0.15, harmonicRatio: 2, filterHz: 2600 });
        note({ freq: 659.25, dur: 0.65, gain: 0.11, delay: 0.21, harmonicRatio: 2, filterHz: 2700 });
        break;
      case 'end':
        note({ freq: 329.63, dur: 0.2, gain: 0.11, delay: 0, harmonicRatio: 2, filterHz: 2200 });
        note({ freq: 440.0, dur: 0.32, gain: 0.12, delay: 0.09, harmonicRatio: 2, filterHz: 2400 });
        break;
      case 'illegal':
        note({ freq: 112, endFreq: 92, dur: 0.08, gain: 0.11, attack: 0.005, filterHz: 600 });
        break;
    }
    return;
  }

  // Default: 'melodic' (Warm marimba & bell chimes)
  switch (type) {
    case 'move':
      note({
        freq: 392.0,
        dur: 0.125,
        gain: 0.13,
        attack: 0.007,
        wave: 'sine',
        harmonicRatio: 2,
        harmonicGain: 0.2,
        filterHz: 2200,
      });
      break;
    case 'capture':
      note({
        freq: 293.66,
        dur: 0.14,
        gain: 0.13,
        delay: 0,
        attack: 0.006,
        wave: 'sine',
        harmonicRatio: 2,
        harmonicGain: 0.25,
        filterHz: 2400,
      });
      note({
        freq: 440.0,
        dur: 0.17,
        gain: 0.12,
        delay: 0.032,
        attack: 0.006,
        wave: 'sine',
        harmonicRatio: 2,
        harmonicGain: 0.22,
        filterHz: 2600,
      });
      break;
    case 'castle':
      note({
        freq: 392.0,
        dur: 0.14,
        gain: 0.11,
        delay: 0,
        attack: 0.007,
        harmonicRatio: 2,
        harmonicGain: 0.2,
        filterHz: 2300,
      });
      note({
        freq: 587.33,
        dur: 0.19,
        gain: 0.13,
        delay: 0.072,
        attack: 0.007,
        harmonicRatio: 2,
        harmonicGain: 0.2,
        filterHz: 2500,
      });
      break;
    case 'promote':
      note({ freq: 523.25, dur: 0.15, gain: 0.11, delay: 0, harmonicRatio: 2, filterHz: 2600 });
      note({ freq: 659.25, dur: 0.17, gain: 0.11, delay: 0.052, harmonicRatio: 2, filterHz: 2800 });
      note({ freq: 783.99, dur: 0.2, gain: 0.11, delay: 0.104, harmonicRatio: 2, filterHz: 2900 });
      note({ freq: 1046.5, dur: 0.3, gain: 0.12, delay: 0.156, harmonicRatio: 2, filterHz: 3100 });
      break;
    case 'check':
      note({
        freq: 659.25,
        dur: 0.16,
        gain: 0.12,
        delay: 0,
        attack: 0.007,
        harmonicRatio: 2,
        harmonicGain: 0.24,
        filterHz: 2700,
      });
      note({
        freq: 987.77,
        dur: 0.23,
        gain: 0.11,
        delay: 0.045,
        attack: 0.007,
        harmonicRatio: 2,
        harmonicGain: 0.18,
        filterHz: 2900,
      });
      break;
    case 'mate':
      note({ freq: 261.63, dur: 0.5, gain: 0.12, delay: 0, attack: 0.009, harmonicRatio: 2, filterHz: 2500 });
      note({ freq: 392.0, dur: 0.52, gain: 0.11, delay: 0.06, attack: 0.009, harmonicRatio: 2, filterHz: 2600 });
      note({ freq: 523.25, dur: 0.56, gain: 0.11, delay: 0.12, attack: 0.009, harmonicRatio: 2, filterHz: 2700 });
      note({ freq: 659.25, dur: 0.6, gain: 0.11, delay: 0.18, attack: 0.009, harmonicRatio: 2, filterHz: 2800 });
      note({ freq: 783.99, dur: 0.68, gain: 0.12, delay: 0.24, attack: 0.009, harmonicRatio: 2, filterHz: 2900 });
      break;
    case 'end':
      note({ freq: 392.0, dur: 0.2, gain: 0.11, delay: 0, harmonicRatio: 2, filterHz: 2400 });
      note({ freq: 523.25, dur: 0.32, gain: 0.12, delay: 0.09, harmonicRatio: 2, filterHz: 2500 });
      break;
    case 'illegal':
      note({ freq: 115, endFreq: 98, dur: 0.085, gain: 0.1, attack: 0.006, filterHz: 650 });
      break;
  }
}
