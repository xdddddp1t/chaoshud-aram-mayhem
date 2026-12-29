/**
 * Lightweight ARAM Level Progress & QWER HUD Calibration helper (`v0.60.0`).
 * Core level progression formulas live in `src-tauri/src/live_match.rs`.
 */
const AUGMENT_MILESTONES = [3, 7, 11, 15];
const TRACKER_STORAGE_KEY = 'chaoshud_level_tracker_v2';
const BASELINE_TIMES = { 3: 0, 4: 82, 5: 142, 6: 202, 7: 266, 8: 338, 9: 416, 10: 500, 11: 588, 12: 682, 13: 782, 14: 888, 15: 1000, 16: 1120, 17: 1245, 18: 1380 };

export function xpForNextLevel(level) {
  return 180 + 100 * Math.max(1, Math.min(17, Math.floor(Number(level || 1))));
}

export function createInitialLevelTracker() {
  return { matchSig: '', level: 0, levelStartTime: 0, levelStartTakedowns: 0, levelStartCs: 0, lastSampleTime: 0, deadSecondsInLevel: 0, observedXpPerSec: null, calibrated: false, seedProgressPct: 0 };
}

export function loadPersistedLevelTracker(matchSig) {
  try {
    if (typeof sessionStorage === 'undefined' || !matchSig) return null;
    const p = JSON.parse(sessionStorage.getItem(TRACKER_STORAGE_KEY) || 'null');
    return p?.matchSig === matchSig ? p : null;
  } catch { return null; }
}

const saveTracker = (t) => {
  try { if (typeof sessionStorage !== 'undefined' && t?.matchSig) sessionStorage.setItem(TRACKER_STORAGE_KEY, JSON.stringify(t)); } catch {}
};

export function updateLevelTracker(prev, snapshot) {
  let base = prev || createInitialLevelTracker();
  if (!snapshot?.inGame || !snapshot.level || snapshot.level < 1) return base;
  const level = Math.floor(Number(snapshot.level));
  const gameTime = Math.max(0, Number(snapshot.gameTime || 0));
  const takedowns = Math.max(0, Number(snapshot.takedowns || 0));
  const cs = Math.max(0, Number(snapshot.cs || 0));
  const matchSig = snapshot.matchSig || 'match';

  if (!base.matchSig) {
    const r = loadPersistedLevelTracker(matchSig);
    if (r && gameTime + 25 >= r.lastSampleTime && level >= r.level) base = r;
  }

  const isNew = !base.matchSig || base.matchSig.split('__')[0] !== matchSig.split('__')[0] || (base.lastSampleTime > 60 && gameTime + 30 < base.lastSampleTime);
  if (isNew) {
    const calibrated = level <= 3 && gameTime <= 90;
    let seedProgressPct = 0;
    if (!calibrated && level >= 3 && level < 18) {
      const tCur = BASELINE_TIMES[level] ?? 0;
      const span = Math.max(45, (BASELINE_TIMES[level + 1] ?? tCur + 88) - tCur);
      seedProgressPct = Math.max(12, Math.min(82, Math.round(((gameTime - tCur) / span) * 100)));
    }
    const next = { matchSig, level, levelStartTime: gameTime, levelStartTakedowns: takedowns, levelStartCs: cs, lastSampleTime: gameTime, deadSecondsInLevel: 0, observedXpPerSec: null, calibrated, seedProgressPct };
    saveTracker(next);
    return next;
  }

  if (level > base.level) {
    let nextObs = base.observedXpPerSec;
    const elapsed = Math.max(1, gameTime - base.levelStartTime);
    if (base.calibrated && elapsed >= 20 && elapsed <= 300 && level - base.level === 1) {
      const tdXp = Math.max(0, takedowns - base.levelStartTakedowns) * (62 + 9 * base.level);
      const aliveTime = Math.max(12, elapsed - base.deadSecondsInLevel);
      const rawRate = Math.max(6.5, Math.min(20.0, (xpForNextLevel(base.level) - tdXp - base.deadSecondsInLevel * 2.5) / aliveTime));
      nextObs = nextObs == null ? rawRate : nextObs * 0.6 + rawRate * 0.4;
    }
    const next = { matchSig, level, levelStartTime: gameTime, levelStartTakedowns: takedowns, levelStartCs: cs, lastSampleTime: gameTime, deadSecondsInLevel: 0, observedXpPerSec: nextObs, calibrated: true, seedProgressPct: 0 };
    saveTracker(next);
    return next;
  }

  const dt = Math.max(0, Math.min(15, gameTime - base.lastSampleTime));
  const next = { ...base, matchSig, lastSampleTime: Math.max(base.lastSampleTime, gameTime), deadSecondsInLevel: base.deadSecondsInLevel + (snapshot.isDead ? dt : 0) };
  saveTracker(next);
  return next;
}

export function computeLevelProgress(tracker, snapshot) {
  const level = Math.floor(Number(snapshot?.level || tracker?.level || 0));
  if (!snapshot?.inGame || level < 1) return null;
  if (level >= 18) return { level: 18, nextLevel: null, pct: 100, etaSeconds: 0, nextMilestone: null, isApproachingMilestone: false, waitForMilestone: false, isCalibrated: true };

  const gameTime = Math.max(tracker?.levelStartTime || 0, Number(snapshot.gameTime || 0));
  const xpNeeded = xpForNextLevel(level);
  const baseRate = 7.7 + 0.52 * level;
  const aliveRate = tracker?.observedXpPerSec != null ? tracker.observedXpPerSec * 0.6 + baseRate * 0.4 : baseRate;
  const startEff = level === 3 ? Math.max(tracker?.levelStartTime || 0, 50) : tracker?.levelStartTime || 0;
  const elapsed = Math.max(0, gameTime - startEff);
  const deadSec = Math.min(elapsed, (tracker?.deadSecondsInLevel || 0) + (snapshot.isDead ? Math.max(0, gameTime - (tracker?.lastSampleTime || gameTime)) : 0));
  const estXp = ((tracker?.seedProgressPct || 0) / 100) * xpNeeded + Math.max(0, elapsed - deadSec) * aliveRate + deadSec * 2.5 + Math.max(0, Number(snapshot.takedowns || 0) - (tracker?.levelStartTakedowns || 0)) * (62 + 9 * level) + Math.max(0, Number(snapshot.cs || 0) - (tracker?.levelStartCs || 0)) * 4.5;
  const pct = Math.max(0, Math.min(98, Math.round((estXp / xpNeeded) * 100)));
  const nextMilestone = AUGMENT_MILESTONES.find((m) => level < m) || null;
  const isApproachingMilestone = nextMilestone !== null && nextMilestone - level === 1;
  return { level, nextLevel: level + 1, pct, etaSeconds: Math.max(2, Math.round(Math.max(0, xpNeeded - estXp) / Math.max(4, aliveRate))), nextMilestone, isApproachingMilestone, waitForMilestone: isApproachingMilestone && pct >= 75, isCalibrated: Boolean(tracker?.calibrated) };
}

export const QWER_BASE_SLOT_VH = 4.70;
export const QWER_BASE_GAP_VH = 0.43;

export function computeSkillHudCalibration(lolHudConfig) {
  const gs = Math.max(0, Math.min(1, Number(lolHudConfig?.globalScale ?? 0.5)));
  const w = Number(lolHudConfig?.width || (typeof window !== 'undefined' ? window.screen?.width : 1920) || 1920);
  const h = Number(lolHudConfig?.height || (typeof window !== 'undefined' ? window.screen?.height : 1080) || 1080);
  const dpr = typeof window !== 'undefined' && Number(window.devicePixelRatio) > 0 ? Number(window.devicePixelRatio) : 1;
  const effW = w >= 640 ? w : w * dpr;
  const effH = h >= 480 ? h : h * dpr;
  const aspectFactor = (16 / 9) / (effW / Math.max(1, effH));
  // Universal Riot HUD formula anchored to gs = 0.50 (m_ref = 0.825, slot = 4.70vh, gap = 0.43vh).
  // Verified sub-pixel exact against two independent 16:9 Aurora frames at GlobalScale = 0.10 (m = 0.685, ratio = 0.8303):
  // Q: 41.6-43.7%, W: 44.0-46.1%, E: 46.4-48.5%, R: 48.8-50.9% -> centerX = 46.25%, bottomPct = 4.63%,
  // slot = 3.90vh (42.1px @ 1080p), gap = 0.36vh (3.9px @ 1080p), pitch = 4.26vh (46.0px @ 1080p).
  const m = 0.65 + 0.35 * gs;
  const ref = 0.825; // gs = 0.50 CSS baseline
  const ratio = m / ref;
  const centerX = Number(Math.max(38, Math.min(52, 50 - 4.516 * aspectFactor * ratio)).toFixed(2));
  const bottomPct = Number(Math.max(2.6, Math.min(9.5, 5.58 * ratio)).toFixed(2));
  const scalePct = Number(Math.max(70, Math.min(145, 100 * ratio)).toFixed(1));
  const effScale = scalePct / 100;
  return {
    // Primary keys consumed by App.jsx / OverlayView.jsx / defaultSettings.js
    skillSlotCenterXPct: centerX,
    skillSlotBottomPct: bottomPct,
    skillSlotScale: scalePct,
    skillSlotSizeVh: Number((QWER_BASE_SLOT_VH * effScale).toFixed(3)),
    skillSlotGapVh: Number((QWER_BASE_GAP_VH * effScale).toFixed(3)),
    // Backward-compatible aliases
    skillHudCenterXPct: centerX,
    skillHudBottomPct: bottomPct,
    skillHudScale: scalePct,
    skillHudGapPct: Number((QWER_BASE_GAP_VH * effScale).toFixed(2)),
    globalScalePct: Math.round(gs * 100),
    width: Math.round(effW),
    height: Math.round(effH)
  };
}
