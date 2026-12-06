import { GateMode } from '../types/attendance';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

let speechPrimed = false;

/**
 * Call on user gestures (tap/click) so Web Audio API and SpeechSynthesis are unlocked on iOS/Chrome.
 */
export function unlockAudioEngine(): void {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (ctx) {
      // Play a silent 1-sample buffer to unlock mobile Safari audio
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
    }
  } catch {
    // Ignore audio unlock errors on restricted browsers
  }

  // Prime window.speechSynthesis on user gesture so async voice announcements work on iOS Safari
  if (!speechPrimed && typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      const primer = new SpeechSynthesisUtterance('');
      primer.volume = 0;
      window.speechSynthesis.speak(primer);
      speechPrimed = true;
    } catch {
      // Ignore speech primer errors
    }
  }
}

function playToneSequence(
  notes: Array<{ freq: number; delay: number; duration: number; type?: OscillatorType }>,
  volumeGain = 1.0,
): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const baseTime = ctx.currentTime + 0.02;

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = note.type ?? 'triangle';
      osc.frequency.setValueAtTime(note.freq, baseTime + note.delay);

      // Fast crisp attack and clean decay to avoid clicks while maximizing loudness
      gain.gain.setValueAtTime(0.0001, baseTime + note.delay);
      gain.gain.linearRampToValueAtTime(volumeGain, baseTime + note.delay + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, baseTime + note.delay + note.duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(baseTime + note.delay);
      osc.stop(baseTime + note.delay + note.duration + 0.02);
    }
  } catch {
    // Ignore audio synthesis errors
  }
}

export function speakText(
  text: string,
  options?: { volume?: number; rate?: number; pitch?: number },
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.volume = options?.volume ?? 1;
    utterance.rate = options?.rate ?? 1.0;
    utterance.pitch = options?.pitch ?? 1.05;
    utterance.lang = 'en-US';
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore speech synthesis errors
  }
}

/**
 * Loud two-tone confirmation chime (max gain) + voice greeting for Gate Kiosk scans.
 */
export function announceGateScan(params: {
  studentName: string;
  mode: GateMode;
  muted: boolean;
}): void {
  if (params.muted) return;

  // Two-tone loud gate chime
  if (params.mode === 'morning') {
    playToneSequence(
      [
        { freq: 880, delay: 0, duration: 0.16, type: 'triangle' }, // A5
        { freq: 1174.66, delay: 0.14, duration: 0.28, type: 'triangle' }, // D6
      ],
      1.0,
    );
  } else {
    playToneSequence(
      [
        { freq: 783.99, delay: 0, duration: 0.16, type: 'triangle' }, // G5
        { freq: 1046.5, delay: 0.14, duration: 0.28, type: 'triangle' }, // C6
      ],
      1.0,
    );
  }

  const greeting = params.mode === 'morning' ? 'Welcome' : 'Goodbye';

  window.setTimeout(() => {
    speakText(greeting, { volume: 1, rate: 0.98 });
  }, 240);
}

/**
 * Short gentle tone + brief reminder when a student already completed today's Morning Entry or Afternoon Exit.
 */
export function announceAlreadyScanned(params: {
  studentName: string;
  mode: GateMode;
  muted: boolean;
}): void {
  if (params.muted) return;

  playToneSequence(
    [
      { freq: 523.25, delay: 0, duration: 0.11, type: 'sine' }, // C5
      { freq: 440, delay: 0.12, duration: 0.16, type: 'sine' }, // A4 gentle step down
    ],
    0.35,
  );

  const notice =
    params.mode === 'morning' ? 'Entry already done' : 'Exit already done';

  window.setTimeout(() => {
    speakText(notice, { volume: 0.85, rate: 1.0 });
  }, 240);
}

/**
 * Alert tone + spoken reminder when Afternoon Exit is attempted before Morning Entry today.
 */
export function announceEntryRequired(params: { muted: boolean }): void {
  if (params.muted) return;

  playToneSequence(
    [
      { freq: 392, delay: 0, duration: 0.14, type: 'triangle' }, // G4
      { freq: 329.63, delay: 0.15, duration: 0.22, type: 'triangle' }, // E4
    ],
    0.55,
  );

  window.setTimeout(() => {
    speakText('Entry required first', { volume: 0.95, rate: 1.0 });
  }, 260);
}

/**
 * Soft chime + spoken step prompt for 3D Face Enrollment.
 */
export function announceEnrollmentStep(params: {
  phrase: string;
  isComplete?: boolean;
  playChime?: boolean;
  muted: boolean;
}): void {
  if (params.muted) return;

  if (params.playChime !== false) {
    if (params.isComplete) {
      playToneSequence(
        [
          { freq: 659.25, delay: 0, duration: 0.14, type: 'sine' }, // E5
          { freq: 880, delay: 0.12, duration: 0.14, type: 'sine' }, // A5
          { freq: 1174.66, delay: 0.24, duration: 0.28, type: 'sine' }, // D6
        ],
        0.55,
      );
    } else {
      playToneSequence([{ freq: 740, delay: 0, duration: 0.14, type: 'sine' }], 0.45);
    }
  }

  window.setTimeout(
    () => {
      speakText(params.phrase, { volume: 1, rate: 1.0 });
    },
    params.playChime === false ? 0 : 120,
  );
}
