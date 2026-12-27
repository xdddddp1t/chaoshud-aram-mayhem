// Subtle, soft modern UI micro-sounds with configurable volume (low-pass filtered glass taps)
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

function volScale(volumePct = 60) {
  const v = Number(volumePct);
  if (!Number.isFinite(v)) return 0.6;
  return Math.max(0.05, Math.min(1.2, v / 100));
}

// Ordinary button clicks stay silent — sounds play ONLY for rare, exciting moments
// (Match Found, Favorite Champion in lobby, MUST HAVE / Favorite card on screen).
export function playSoftTap() {
  return;
}

export function playSoftNotify(enabled = true, special = false, volumePct = 60) {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const notes = special ? [440, 587.33, 783.99] : [493.88, 659.25];
    const peak = 0.034 * volScale(volumePct);
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.068);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, now);

      gain.gain.setValueAtTime(0.0001, now + i * 0.068);
      gain.gain.linearRampToValueAtTime(peak, now + i * 0.068 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.068 + 0.19);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.068);
      osc.stop(now + i * 0.068 + 0.21);
    });
  } catch (_) {}
}

export function playFavoriteFanfare(enabled = true, volumePct = 65) {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    const peak = 0.042 * volScale(volumePct);
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.055);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2200, now);
      gain.gain.setValueAtTime(0.0001, now + i * 0.055);
      gain.gain.linearRampToValueAtTime(peak, now + i * 0.055 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.055 + 0.32);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.055);
      osc.stop(now + i * 0.055 + 0.35);
    });
  } catch (_) {}
}

export const playHextechClick = playSoftTap;
export const playHextechChime = playSoftNotify;
