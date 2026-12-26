import { BackgroundSoundId, DEFAULT_PROMO_SOUND_URL } from '../data/slides';
import { loadCustomSound } from './soundStore';

export interface BackgroundSoundOption {
  id: BackgroundSoundId;
  label: string;
  icon: string;
  description: string;
}

export const BACKGROUND_SOUND_OPTIONS: BackgroundSoundOption[] = [
  {
    id: 'store_voice',
    label: 'Store Voice',
    icon: 'record_voice_over',
    description: 'Default store announcement clip',
  },
  {
    id: 'soft_chime',
    label: 'Soft Chime',
    icon: 'notifications_active',
    description: 'Warm bell chord chime',
  },
  {
    id: 'crystal_ding',
    label: 'Crystal Ding',
    icon: 'doorbell',
    description: 'Bright two-note entrance bell',
  },
  {
    id: 'golden_arpeggio',
    label: 'Welcome Melody',
    icon: 'music_note',
    description: 'Gentle ascending welcome notes',
  },
  {
    id: 'custom',
    label: 'Custom Audio',
    icon: 'upload_file',
    description: 'Upload your own MP3 / WAV',
  },
];

let audioCtx: AudioContext | null = null;
let activeHtmlAudio: HTMLAudioElement | null = null;
let activeObjectUrl: string | null = null;
let stopTimer: number | null = null;

function getAudioContext(): AudioContext | null {
  try {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return null;
    if (!audioCtx) {
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

export function stopBackgroundSound(): void {
  if (stopTimer !== null) {
    window.clearTimeout(stopTimer);
    stopTimer = null;
  }
  if (activeHtmlAudio) {
    try {
      activeHtmlAudio.pause();
      activeHtmlAudio.currentTime = 0;
    } catch {
      // Ignore audio cleanup errors
    }
    activeHtmlAudio = null;
  }
  if (activeObjectUrl) {
    URL.revokeObjectURL(activeObjectUrl);
    activeObjectUrl = null;
  }
}

function playBellTone(
  ctx: AudioContext,
  freq: number,
  startTime: number,
  duration: number,
  peakGain: number,
  type: OscillatorType = 'sine'
): void {
  const osc = ctx.createOscillator();
  const harmonic = ctx.createOscillator();
  const gain = ctx.createGain();
  const harmGain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, startTime);

  harmonic.type = 'sine';
  harmonic.frequency.setValueAtTime(freq * 2, startTime);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  harmGain.gain.setValueAtTime(0.0001, startTime);
  harmGain.gain.linearRampToValueAtTime(peakGain * 0.25, startTime + 0.012);
  harmGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration * 0.6);

  osc.connect(gain);
  harmonic.connect(harmGain);
  gain.connect(ctx.destination);
  harmGain.connect(ctx.destination);

  osc.start(startTime);
  harmonic.start(startTime);
  osc.stop(startTime + duration + 0.05);
  harmonic.stop(startTime + duration * 0.65 + 0.05);
}

function playSynthesizedPreset(
  preset: 'soft_chime' | 'crystal_ding' | 'golden_arpeggio',
  volume: number,
  onEnded?: () => void
): void {
  const ctx = getAudioContext();
  if (!ctx) {
    onEnded?.();
    return;
  }
  const now = ctx.currentTime;
  const vol = Math.max(0.05, Math.min(1, volume));
  let totalMs = 1800;

  if (preset === 'soft_chime') {
    // Warm C major 9 bell chord
    playBellTone(ctx, 523.25, now, 2.2, 0.22 * vol);
    playBellTone(ctx, 659.25, now + 0.14, 2.0, 0.2 * vol);
    playBellTone(ctx, 783.99, now + 0.28, 1.9, 0.18 * vol);
    playBellTone(ctx, 1046.5, now + 0.44, 1.8, 0.16 * vol);
    totalMs = 2300;
  } else if (preset === 'crystal_ding') {
    // Classic bright two-note retail ding-dong (E5 -> C5)
    playBellTone(ctx, 1318.51, now, 1.35, 0.28 * vol, 'triangle');
    playBellTone(ctx, 1046.5, now + 0.45, 1.75, 0.26 * vol, 'triangle');
    totalMs = 2250;
  } else {
    // Gentle ascending pentatonic welcome melody
    const notes = [523.25, 587.33, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      playBellTone(ctx, freq, now + idx * 0.19, 1.25, 0.22 * vol);
    });
    totalMs = 2250;
  }

  stopTimer = window.setTimeout(() => {
    stopTimer = null;
    onEnded?.();
  }, totalMs);
}

export function playTingChime(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(1046.5, now);
    osc.frequency.exponentialRampToValueAtTime(1318.5, now + 0.08);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.6);
  } catch {
    // Ignore audio autoplay restrictions before first user interaction
  }
}

export async function playBackgroundSound(options?: {
  soundId?: BackgroundSoundId;
  volume?: number;
  customUrl?: string;
  onEnded?: () => void;
}): Promise<boolean> {
  const soundId: BackgroundSoundId = options?.soundId ?? 'custom';
  const volume = Math.max(0, Math.min(1, typeof options?.volume === 'number' ? options.volume : 1));
  const onEnded = options?.onEnded;

  stopBackgroundSound();

  if (volume <= 0) {
    onEnded?.();
    return false;
  }

  if (soundId === 'soft_chime' || soundId === 'crystal_ding' || soundId === 'golden_arpeggio') {
    playSynthesizedPreset(soundId, volume, onEnded);
    return true;
  }

  let src = '/assets/aistudio/speech-6a81e848-take1_187ebb05.mp3';
  let createdObjectUrl: string | null = null;

  if (soundId === 'custom') {
    const cloudUrl = (options?.customUrl || '').trim();
    if (cloudUrl && /^https?:\/\//i.test(cloudUrl)) {
      src = cloudUrl;
    } else {
      const stored = await loadCustomSound();
      if (stored?.blob) {
        createdObjectUrl = URL.createObjectURL(stored.blob);
        activeObjectUrl = createdObjectUrl;
        src = createdObjectUrl;
      } else {
        src = DEFAULT_PROMO_SOUND_URL || '/assets/aistudio/Promotion_Mon_-_Fri_ad9f5e09.mp3';
      }
    }
  }

  try {
    const audio = new Audio(src);
    audio.volume = volume;
    activeHtmlAudio = audio;
    const cleanup = () => {
      if (activeHtmlAudio === audio) {
        activeHtmlAudio = null;
      }
      if (createdObjectUrl && activeObjectUrl === createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
        activeObjectUrl = null;
      }
      onEnded?.();
    };
    audio.addEventListener('ended', cleanup, { once: true });
    audio.addEventListener('error', cleanup, { once: true });
    await audio.play();
    return true;
  } catch {
    if (createdObjectUrl && activeObjectUrl === createdObjectUrl) {
      URL.revokeObjectURL(createdObjectUrl);
      activeObjectUrl = null;
    }
    activeHtmlAudio = null;
    onEnded?.();
    return false;
  }
}

export function playHourlyChime(): void {
  void playBackgroundSound({ soundId: 'store_voice', volume: 1 });
}
