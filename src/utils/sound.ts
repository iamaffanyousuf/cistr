let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export type ChessSoundType = 'move' | 'capture' | 'check' | 'castle' | 'promote' | 'illegal' | 'end';

export function playChessSound(type: ChessSoundType, enabled: boolean): void {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime;

  const tone = (freq: number, dur: number, gainPeak: number, wave: OscillatorType = 'triangle', delay = 0) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, now + delay);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.55), now + delay + dur);
    gain.gain.setValueAtTime(0.001, now + delay);
    gain.gain.linearRampToValueAtTime(gainPeak, now + delay + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + delay);
    osc.stop(now + delay + dur + 0.01);
  };

  switch (type) {
    case 'move':
      tone(220, 0.055, 0.14, 'triangle');
      break;
    case 'capture':
      tone(160, 0.075, 0.22, 'sawtooth');
      tone(320, 0.04, 0.1, 'triangle', 0.01);
      break;
    case 'castle':
      tone(210, 0.05, 0.12, 'triangle', 0);
      tone(260, 0.055, 0.14, 'triangle', 0.065);
      break;
    case 'check':
      tone(520, 0.09, 0.16, 'sine', 0);
      tone(740, 0.12, 0.12, 'sine', 0.03);
      break;
    case 'promote':
      tone(380, 0.08, 0.15, 'triangle', 0);
      tone(560, 0.11, 0.14, 'triangle', 0.05);
      break;
    case 'illegal':
      tone(130, 0.09, 0.14, 'square');
      break;
    case 'end':
      tone(392, 0.14, 0.14, 'sine', 0);
      tone(494, 0.14, 0.12, 'sine', 0.09);
      tone(587, 0.22, 0.15, 'sine', 0.18);
      break;
  }
}
