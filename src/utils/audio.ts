let audioCtx: AudioContext | null = null;

function getOrCreateAudioContext(): AudioContext | null {
  try {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return null;
    if (!audioCtx) {
      audioCtx = new AudioContextClass();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

export function playTingChime(): void {
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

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

export function playHourlyChime(): void {
  try {
    const audio = new Audio('/assets/aistudio/speech-6a81e848-take1_187ebb05.mp3');
    audio.volume = 1.0;
    setMusicDuckFactor(0.18);
    const restore = () => setMusicDuckFactor(1.0);
    audio.addEventListener('ended', restore, { once: true });
    audio.addEventListener('error', restore, { once: true });
    audio.play().catch(() => restore());
  } catch {
    setMusicDuckFactor(1.0);
  }
}

// ============================================================================
// Jingle Bells Background Music Engine (Public Domain, 1857)
// Synthesized via Web Audio API: celesta melody + warm chords + sleigh bells
// ============================================================================

const NOTE_FREQ: Record<string, number> = {
  G2: 98.0,
  A2: 110.0,
  B2: 123.47,
  C3: 130.81,
  D3: 146.83,
  E3: 164.81,
  F3: 174.61,
  'F#3': 185.0,
  G3: 196.0,
  A3: 220.0,
  B3: 246.94,
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  G4: 392.0,
  A4: 440.0,
  B4: 493.88,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  F5: 698.46,
  G5: 783.99,
  A5: 880.0,
};

const CHORDS: Record<string, string[]> = {
  C: ['C3', 'E3', 'G3', 'C4'],
  F: ['F3', 'A3', 'C4'],
  G7: ['G2', 'B2', 'D3', 'F3'],
  Dm: ['D3', 'F3', 'A3'],
  D7: ['D3', 'F#3', 'A3', 'C4'],
};

interface MelodyNote {
  note?: string; // undefined = rest
  beats: number;
}

interface ChordCue {
  beatOffset: number;
  chord: string;
  durationBeats: number;
  jingle?: boolean;
}

const BEAT_SECONDS = 0.455; // ~132 BPM cheerful, relaxed store tempo

const JINGLE_BELLS_MELODY: MelodyNote[] = [
  // Chorus A: "Jingle bells, jingle bells, jingle all the way!"
  { note: 'E5', beats: 1 }, { note: 'E5', beats: 1 }, { note: 'E5', beats: 2 },
  { note: 'E5', beats: 1 }, { note: 'E5', beats: 1 }, { note: 'E5', beats: 2 },
  { note: 'E5', beats: 1 }, { note: 'G5', beats: 1 }, { note: 'C5', beats: 1.5 }, { note: 'D5', beats: 0.5 },
  { note: 'E5', beats: 4 },
  // "Oh what fun it is to ride in a one-horse open sleigh!"
  { note: 'F5', beats: 1 }, { note: 'F5', beats: 1 }, { note: 'F5', beats: 1.5 }, { note: 'F5', beats: 0.5 },
  { note: 'F5', beats: 1 }, { note: 'E5', beats: 1 }, { note: 'E5', beats: 1 }, { note: 'E5', beats: 0.5 }, { note: 'E5', beats: 0.5 },
  { note: 'E5', beats: 1 }, { note: 'D5', beats: 1 }, { note: 'D5', beats: 1 }, { note: 'E5', beats: 1 },
  { note: 'D5', beats: 2 }, { note: 'G5', beats: 2 },

  // Chorus B
  { note: 'E5', beats: 1 }, { note: 'E5', beats: 1 }, { note: 'E5', beats: 2 },
  { note: 'E5', beats: 1 }, { note: 'E5', beats: 1 }, { note: 'E5', beats: 2 },
  { note: 'E5', beats: 1 }, { note: 'G5', beats: 1 }, { note: 'C5', beats: 1.5 }, { note: 'D5', beats: 0.5 },
  { note: 'E5', beats: 4 },
  { note: 'F5', beats: 1 }, { note: 'F5', beats: 1 }, { note: 'F5', beats: 1.5 }, { note: 'F5', beats: 0.5 },
  { note: 'F5', beats: 1 }, { note: 'E5', beats: 1 }, { note: 'E5', beats: 1 }, { note: 'E5', beats: 0.5 }, { note: 'E5', beats: 0.5 },
  { note: 'G5', beats: 1 }, { note: 'G5', beats: 1 }, { note: 'F5', beats: 1 }, { note: 'D5', beats: 1 },
  { note: 'C5', beats: 3.5 }, { beats: 0.5 },

  // Verse: "Dashing through the snow..."
  { note: 'G4', beats: 1 }, { note: 'E5', beats: 1 }, { note: 'D5', beats: 1 }, { note: 'C5', beats: 1 },
  { note: 'G4', beats: 3 }, { note: 'G4', beats: 0.5 }, { note: 'G4', beats: 0.5 },
  { note: 'G4', beats: 1 }, { note: 'E5', beats: 1 }, { note: 'D5', beats: 1 }, { note: 'C5', beats: 1 },
  { note: 'A4', beats: 4 },
  { note: 'A4', beats: 1 }, { note: 'F5', beats: 1 }, { note: 'E5', beats: 1 }, { note: 'D5', beats: 1 },
  { note: 'B4', beats: 4 },
  { note: 'G5', beats: 1 }, { note: 'G5', beats: 1 }, { note: 'F5', beats: 1 }, { note: 'D5', beats: 1 },
  { note: 'E5', beats: 4 },

  { note: 'G4', beats: 1 }, { note: 'E5', beats: 1 }, { note: 'D5', beats: 1 }, { note: 'C5', beats: 1 },
  { note: 'G4', beats: 4 },
  { note: 'G4', beats: 1 }, { note: 'E5', beats: 1 }, { note: 'D5', beats: 1 }, { note: 'C5', beats: 1 },
  { note: 'A4', beats: 3 }, { note: 'A4', beats: 1 },
  { note: 'A4', beats: 1 }, { note: 'F5', beats: 1 }, { note: 'E5', beats: 1 }, { note: 'D5', beats: 1 },
  { note: 'G5', beats: 1 }, { note: 'G5', beats: 1 }, { note: 'G5', beats: 1 }, { note: 'G5', beats: 1 },
  { note: 'A5', beats: 1 }, { note: 'G5', beats: 1 }, { note: 'F5', beats: 1 }, { note: 'D5', beats: 1 },
  { note: 'C5', beats: 4 },

  // Gentle breath before looping back to Chorus
  { beats: 2 },
];

const JINGLE_BELLS_CHORDS: ChordCue[] = [
  // Chorus A (beats 0..31)
  { beatOffset: 0, chord: 'C', durationBeats: 4, jingle: true },
  { beatOffset: 4, chord: 'C', durationBeats: 4, jingle: true },
  { beatOffset: 8, chord: 'C', durationBeats: 4, jingle: true },
  { beatOffset: 12, chord: 'C', durationBeats: 4, jingle: true },
  { beatOffset: 16, chord: 'F', durationBeats: 4, jingle: true },
  { beatOffset: 20, chord: 'C', durationBeats: 4, jingle: true },
  { beatOffset: 24, chord: 'D7', durationBeats: 4, jingle: true },
  { beatOffset: 28, chord: 'G7', durationBeats: 4, jingle: true },
  // Chorus B (beats 32..63)
  { beatOffset: 32, chord: 'C', durationBeats: 4, jingle: true },
  { beatOffset: 36, chord: 'C', durationBeats: 4, jingle: true },
  { beatOffset: 40, chord: 'C', durationBeats: 4, jingle: true },
  { beatOffset: 44, chord: 'C', durationBeats: 4, jingle: true },
  { beatOffset: 48, chord: 'F', durationBeats: 4, jingle: true },
  { beatOffset: 52, chord: 'C', durationBeats: 4, jingle: true },
  { beatOffset: 56, chord: 'G7', durationBeats: 4, jingle: true },
  { beatOffset: 60, chord: 'C', durationBeats: 4, jingle: true },
  // Verse (beats 64..127)
  { beatOffset: 64, chord: 'C', durationBeats: 4 },
  { beatOffset: 68, chord: 'C', durationBeats: 4 },
  { beatOffset: 72, chord: 'C', durationBeats: 4 },
  { beatOffset: 76, chord: 'F', durationBeats: 4 },
  { beatOffset: 80, chord: 'Dm', durationBeats: 4 },
  { beatOffset: 84, chord: 'G7', durationBeats: 4 },
  { beatOffset: 88, chord: 'G7', durationBeats: 4 },
  { beatOffset: 92, chord: 'C', durationBeats: 4 },
  { beatOffset: 96, chord: 'C', durationBeats: 4 },
  { beatOffset: 100, chord: 'C', durationBeats: 4 },
  { beatOffset: 104, chord: 'C', durationBeats: 4 },
  { beatOffset: 108, chord: 'F', durationBeats: 4 },
  { beatOffset: 112, chord: 'F', durationBeats: 4 },
  { beatOffset: 116, chord: 'C', durationBeats: 4 },
  { beatOffset: 120, chord: 'G7', durationBeats: 4 },
  { beatOffset: 124, chord: 'C', durationBeats: 4 },
];

const TOTAL_LOOP_BEATS = JINGLE_BELLS_MELODY.reduce((acc, item) => acc + item.beats, 0);

let masterGainNode: GainNode | null = null;
let sessionGainNode: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let schedulerTimer: number | null = null;
let loopStartCtxTime = 0;
let currentVolume = 0.35;
let duckFactor = 1.0;
let isMusicRunning = false;
let scheduledUntilBeat = 0;
let unlockListenerAttached = false;

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer) return noiseBuffer;
  const length = Math.floor(ctx.sampleRate * 0.14);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

function ensureMasterGain(ctx: AudioContext): GainNode {
  if (!masterGainNode || masterGainNode.context !== ctx) {
    masterGainNode = ctx.createGain();
    masterGainNode.gain.setValueAtTime(currentVolume * duckFactor, ctx.currentTime);
    masterGainNode.connect(ctx.destination);
  }
  return masterGainNode;
}

function createFreshSessionGain(ctx: AudioContext): GainNode {
  const master = ensureMasterGain(ctx);
  if (sessionGainNode) {
    const oldSession = sessionGainNode;
    try {
      oldSession.gain.cancelScheduledValues(ctx.currentTime);
      oldSession.gain.setTargetAtTime(0, ctx.currentTime, 0.06);
      window.setTimeout(() => {
        try {
          oldSession.disconnect();
        } catch {
          // Ignore already disconnected
        }
      }, 300);
    } catch {
      // Ignore cleanup errors
    }
  }
  const fresh = ctx.createGain();
  fresh.gain.setValueAtTime(1, ctx.currentTime);
  fresh.connect(master);
  sessionGainNode = fresh;
  return fresh;
}

function updateMasterGainSmooth(): void {
  if (!audioCtx || !masterGainNode) return;
  const target = isMusicRunning ? Math.max(0, Math.min(1, currentVolume)) * duckFactor : 0;
  masterGainNode.gain.setTargetAtTime(target, audioCtx.currentTime, 0.12);
}

function setMusicDuckFactor(factor: number): void {
  duckFactor = Math.max(0.05, Math.min(1, factor));
  updateMasterGainSmooth();
}

function scheduleMelodyNote(
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  startTime: number,
  durationSec: number
): void {
  // Primary celesta sine tone
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, startTime);

  const release = Math.max(0.18, Math.min(0.95, durationSec * 1.15));
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(0.28, startTime + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0008, startTime + release);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(startTime);
  osc.stop(startTime + release + 0.04);

  // Subtle music-box bell overtone
  const overtone = ctx.createOscillator();
  const overGain = ctx.createGain();
  overtone.type = 'triangle';
  overtone.frequency.setValueAtTime(freq * 2, startTime);
  overGain.gain.setValueAtTime(0.0001, startTime);
  overGain.gain.linearRampToValueAtTime(0.045, startTime + 0.008);
  overGain.gain.exponentialRampToValueAtTime(0.0005, startTime + Math.min(0.32, release * 0.55));

  overtone.connect(overGain);
  overGain.connect(dest);
  overtone.start(startTime);
  overtone.stop(startTime + Math.min(0.36, release * 0.6) + 0.02);
}

function scheduleChordPad(
  ctx: AudioContext,
  dest: AudioNode,
  chordName: string,
  startTime: number,
  durationSec: number
): void {
  const notes = CHORDS[chordName];
  if (!notes) return;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(950, startTime);

  const padGain = ctx.createGain();
  padGain.gain.setValueAtTime(0.0001, startTime);
  padGain.gain.linearRampToValueAtTime(0.045, startTime + 0.08);
  padGain.gain.exponentialRampToValueAtTime(0.0008, startTime + durationSec * 0.96);

  filter.connect(padGain);
  padGain.connect(dest);

  for (const n of notes) {
    const freq = NOTE_FREQ[n];
    if (!freq) continue;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, startTime);
    osc.connect(filter);
    osc.start(startTime);
    osc.stop(startTime + durationSec);
  }
}

function scheduleSleighBellShake(
  ctx: AudioContext,
  dest: AudioNode,
  startTime: number,
  accent: boolean
): void {
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);

  const hp = ctx.createBiquadFilter();
  hp.type = 'bandpass';
  hp.frequency.setValueAtTime(accent ? 6800 : 7600, startTime);
  hp.Q.setValueAtTime(1.8, startTime);

  const g = ctx.createGain();
  const peak = accent ? 0.055 : 0.032;
  g.gain.setValueAtTime(0.0001, startTime);
  g.gain.linearRampToValueAtTime(peak, startTime + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0005, startTime + 0.11);

  src.connect(hp);
  hp.connect(g);
  g.connect(dest);
  src.start(startTime);
  src.stop(startTime + 0.13);
}

function runSchedulerTick(): void {
  if (!isMusicRunning) return;
  const ctx = getOrCreateAudioContext();
  if (!ctx || ctx.state !== 'running' || !sessionGainNode) return;

  const dest = sessionGainNode;
  const nowBeat = (ctx.currentTime - loopStartCtxTime) / BEAT_SECONDS;
  const lookAheadBeats = 6;

  // Build cumulative beat positions once per loop iteration
  while (scheduledUntilBeat < nowBeat + lookAheadBeats) {
    const loopIndex = Math.floor(scheduledUntilBeat / TOTAL_LOOP_BEATS);
    const loopBaseBeat = loopIndex * TOTAL_LOOP_BEATS;

    // Schedule melody notes overlapping the current scheduling window
    let cursor = 0;
    for (const item of JINGLE_BELLS_MELODY) {
      const globalBeat = loopBaseBeat + cursor;
      if (globalBeat >= scheduledUntilBeat && globalBeat < loopBaseBeat + TOTAL_LOOP_BEATS) {
        if (item.note) {
          const freq = NOTE_FREQ[item.note];
          if (freq) {
            const startTime = loopStartCtxTime + globalBeat * BEAT_SECONDS;
            scheduleMelodyNote(ctx, dest, freq, startTime, item.beats * BEAT_SECONDS);
          }
        }
      }
      cursor += item.beats;
    }

    // Schedule warm chords and delicate sleigh bells for this loop
    for (const cue of JINGLE_BELLS_CHORDS) {
      const chordBeat = loopBaseBeat + cue.beatOffset;
      if (chordBeat >= scheduledUntilBeat && chordBeat < loopBaseBeat + TOTAL_LOOP_BEATS) {
        const startTime = loopStartCtxTime + chordBeat * BEAT_SECONDS;
        scheduleChordPad(ctx, dest, cue.chord, startTime, cue.durationBeats * BEAT_SECONDS);
        if (cue.jingle) {
          for (let b = 0; b < cue.durationBeats; b += 1) {
            const bellTime = startTime + b * BEAT_SECONDS;
            scheduleSleighBellShake(ctx, dest, bellTime, b % 2 === 0);
          }
        }
      }
    }

    scheduledUntilBeat = loopBaseBeat + TOTAL_LOOP_BEATS;
  }
}

function attachUnlockListeners(): void {
  if (unlockListenerAttached || typeof window === 'undefined') return;
  unlockListenerAttached = true;

  const unlock = () => {
    if (!isMusicRunning) return;
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => {
          if (isMusicRunning) {
            createFreshSessionGain(ctx);
            loopStartCtxTime = ctx.currentTime + 0.05;
            scheduledUntilBeat = 0;
            updateMasterGainSmooth();
            runSchedulerTick();
          }
        })
        .catch(() => {});
    }
  };

  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
}

export function setBackgroundMusicVolume(volume: number): void {
  currentVolume = Math.max(0, Math.min(1, volume));
  updateMasterGainSmooth();
}

export function isJingleBellsPlaying(): boolean {
  return isMusicRunning;
}

export function startJingleBellsMusic(volume?: number): void {
  if (typeof volume === 'number' && Number.isFinite(volume)) {
    currentVolume = Math.max(0, Math.min(1, volume));
  }
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;

  attachUnlockListeners();

  if (isMusicRunning) {
    updateMasterGainSmooth();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return;
  }

  isMusicRunning = true;
  ensureMasterGain(ctx);

  const begin = () => {
    if (!isMusicRunning) return;
    createFreshSessionGain(ctx);
    loopStartCtxTime = ctx.currentTime + 0.08;
    scheduledUntilBeat = 0;
    updateMasterGainSmooth();
    runSchedulerTick();
    if (schedulerTimer !== null) {
      window.clearInterval(schedulerTimer);
    }
    schedulerTimer = window.setInterval(runSchedulerTick, 800);
  };

  if (ctx.state === 'suspended') {
    ctx.resume().then(begin).catch(() => {
      if (schedulerTimer !== null) {
        window.clearInterval(schedulerTimer);
      }
      schedulerTimer = window.setInterval(runSchedulerTick, 800);
    });
  } else {
    begin();
  }
}

export function stopJingleBellsMusic(): void {
  isMusicRunning = false;
  if (schedulerTimer !== null) {
    window.clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
  updateMasterGainSmooth();
  if (audioCtx && sessionGainNode) {
    const oldSession = sessionGainNode;
    sessionGainNode = null;
    try {
      oldSession.gain.cancelScheduledValues(audioCtx.currentTime);
      oldSession.gain.setTargetAtTime(0, audioCtx.currentTime, 0.06);
      window.setTimeout(() => {
        try {
          oldSession.disconnect();
        } catch {
          // Ignore already disconnected
        }
      }, 300);
    } catch {
      // Ignore cleanup errors
    }
  }
}
