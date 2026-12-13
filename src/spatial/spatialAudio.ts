type AudioContextConstructor = typeof AudioContext;

let audioCtx: AudioContext | null = null;
let muted = false;
let lastHoverTickAt = 0;
let lastTentativeHumAt = 0;

const HOVER_GAIN_LINEAR = Math.pow(10, -28 / 20); // ~0.0398 (-28 dB)
const HOVER_DEBOUNCE_MS = 45;
const TENTATIVE_DEBOUNCE_MS = 65;

function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function getAudioContextCtor(): AudioContextConstructor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const win = window as unknown as {
    AudioContext?: AudioContextConstructor;
    webkitAudioContext?: AudioContextConstructor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function ensureAudioContext(): AudioContext | null {
  if (muted) return null;

  if (!audioCtx) {
    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }

  if (audioCtx.state === "suspended") {
    try {
      const maybePromise = audioCtx.resume();
      if (maybePromise && typeof maybePromise.catch === "function") {
        maybePromise.catch(() => {
          // AudioContext remains locked until user gesture; fail silently.
        });
      }
    } catch {
      return null;
    }
  }

  return audioCtx.state === "running" ? audioCtx : null;
}

export function setMuted(nextMuted: boolean): void {
  muted = Boolean(nextMuted);
}

export function isMuted(): boolean {
  return muted;
}

/**
 * Stage 1 (Pre-Activation): -28 dB subtle low-fatigue air tick when entering
 * a magnetic hotzone or scrubbing radial sectors.
 */
export function playHoverTick(): void {
  if (muted) return;
  const tMs = nowMs();
  if (tMs - lastHoverTickAt < HOVER_DEBOUNCE_MS) return;
  lastHoverTickAt = tMs;

  const ctx = ensureAudioContext();
  if (!ctx) return;

  try {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(1320, t);
    osc.frequency.exponentialRampToValueAtTime(760, t + 0.025);

    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1200, t);
    filter.Q.setValueAtTime(2.2, t);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(HOVER_GAIN_LINEAR, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(t);
    osc.stop(t + 0.032);
  } catch {
    // Ignore Web Audio scheduling errors in restricted contexts.
  }
}

/**
 * Stage 2 (Tentative): Soft crystalline resonance whose pitch rises with
 * pinch closure / drag commit progress [0..1].
 */
export function playTentativeHum(progress: number): void {
  if (muted) return;
  const tMs = nowMs();
  if (tMs - lastTentativeHumAt < TENTATIVE_DEBOUNCE_MS) return;
  lastTentativeHumAt = tMs;

  const ctx = ensureAudioContext();
  if (!ctx) return;

  const p = Math.min(Math.max(progress, 0), 1);

  try {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const harmonic = ctx.createOscillator();
    const gain = ctx.createGain();

    const baseFreq = 310 + p * 410;
    osc.type = "sine";
    osc.frequency.setValueAtTime(baseFreq, t);

    harmonic.type = "sine";
    harmonic.frequency.setValueAtTime(baseFreq * 1.5, t);

    const peakGain = 0.016 + p * 0.028;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(peakGain, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.068);

    osc.connect(gain);
    harmonic.connect(gain);
    gain.connect(ctx.destination);

    osc.start(t);
    harmonic.start(t);
    osc.stop(t + 0.072);
    harmonic.stop(t + 0.072);
  } catch {
    // Ignore Web Audio scheduling errors in restricted contexts.
  }
}

/**
 * Stage 3 (Post-Commit): Crisp mechanical rotary detent click.
 */
export function playCommitDetent(): void {
  if (muted) return;
  const ctx = ensureAudioContext();
  if (!ctx) return;

  try {
    const t = ctx.currentTime;

    // Mechanical transient body
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = "triangle";
    bodyOsc.frequency.setValueAtTime(1650, t);
    bodyOsc.frequency.exponentialRampToValueAtTime(380, t + 0.016);

    bodyGain.gain.setValueAtTime(0.0001, t);
    bodyGain.gain.linearRampToValueAtTime(0.11, t + 0.002);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.024);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(ctx.destination);
    bodyOsc.start(t);
    bodyOsc.stop(t + 0.028);

    // High-frequency crisp click overtone
    const clickOsc = ctx.createOscillator();
    const clickGain = ctx.createGain();
    clickOsc.type = "sine";
    clickOsc.frequency.setValueAtTime(2800, t);
    clickOsc.frequency.exponentialRampToValueAtTime(1100, t + 0.012);

    clickGain.gain.setValueAtTime(0.0001, t);
    clickGain.gain.linearRampToValueAtTime(0.055, t + 0.0015);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.015);

    clickOsc.connect(clickGain);
    clickGain.connect(ctx.destination);
    clickOsc.start(t);
    clickOsc.stop(t + 0.018);
  } catch {
    // Ignore Web Audio scheduling errors in restricted contexts.
  }
}

/**
 * Soft downward air whoosh on fist cancel / elastic rollback / exit.
 */
export function playCancelWhoosh(): void {
  if (muted) return;
  const ctx = ensureAudioContext();
  if (!ctx) return;

  try {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(460, t);
    osc.frequency.exponentialRampToValueAtTime(125, t + 0.135);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1400, t);
    filter.frequency.exponentialRampToValueAtTime(220, t + 0.135);
    filter.Q.setValueAtTime(1.4, t);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.055, t + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.145);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(t);
    osc.stop(t + 0.15);
  } catch {
    // Ignore Web Audio scheduling errors in restricted contexts.
  }
}

export const spatialAudio = {
  playHoverTick,
  playTentativeHum,
  playCommitDetent,
  playCancelWhoosh,
  setMuted,
  isMuted,
};
