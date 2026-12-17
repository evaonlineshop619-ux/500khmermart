let audioCtx: AudioContext | null = null;

export function playTingChime(): void {
  try {
    const AudioContextClass =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    if (!audioCtx) {
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = 'sine';
    // Pleasant high bell pitch (C6 ~ 1046.5 Hz or E6 ~ 1318.5 Hz)
    osc.frequency.setValueAtTime(1046.5, now);
    osc.frequency.exponentialRampToValueAtTime(1318.5, now + 0.08);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);

    osc.connect(gain);
    gain.connect(audioCtx.destination);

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
    audio.play().catch(() => {});
  } catch {
    // Ignore autoplay restrictions
  }
}
