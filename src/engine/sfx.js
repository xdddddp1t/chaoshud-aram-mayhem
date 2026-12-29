// v0.63.0 Calm, warm, non-intrusive low-pass chime sounds with configurable volume
let audioCtx = null;

function getCtx() {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function volScale(volumePct = 55) {
  const v = Number(volumePct);
  if (!Number.isFinite(v)) return 0.55;
  return Math.max(0.04, Math.min(1.0, v / 100));
}

export function playSoftTap() {
  return;
}

/**
 * Calm, soft warm chime (gentle lowpass 920 Hz, slow attack/decay — never harsh or jarring).
 */
export function playSoftNotify(enabled = true, special = false, volumePct = 55) {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const notes = special ? [392.0, 493.88, 587.33] : [392.0, 523.25];
    const peak = 0.022 * volScale(volumePct);
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      const t0 = now + i * 0.085;

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(920, t0);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(peak, t0 + 0.024);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.30);
    });
  } catch (_) {}
}

export function playFavoriteFanfare(enabled = true, volumePct = 55) {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const notes = [440.0, 554.37, 659.25];
    const peak = 0.026 * volScale(volumePct);
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      const t0 = now + i * 0.075;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1100, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(peak, t0 + 0.022);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.34);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.36);
    });
  } catch (_) {}
}
