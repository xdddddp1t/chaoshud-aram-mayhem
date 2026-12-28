/**
 * ARAM: Mayhem Estimated Level Progress (%) & Pixel-Verified LoL GlobalScale QWER Auto-Calibration Engine.
 *
 * Calibrated directly against real ARAM: Mayhem match telemetry:
 *  - Lv 3 start (0:00), waves meet ~0:55
 *  - Lv 5 ~55% @ 2:59 (179s), Lv 6 ~95% @ 4:21 (261s -> Lv 7 @ ~266s)
 *  - Lv 10 ~50% @ 9:04 (544s -> Lv 10 @ ~500s, Lv 11 @ ~588s)
 * Persists tracker state in sessionStorage so transient reconnects NEVER reset % to 5%!
 */

const AUGMENT_MILESTONES = [3, 7, 11, 15];
const TRACKER_STORAGE_KEY = 'chaoshud_level_tracker_v2';

// Real ARAM: Mayhem cumulative gameTime (seconds) baseline per level (for graceful mid-game launch)
const ARAM_BASELINE_LEVEL_TIMES = {
  3: 0,
  4: 82,
  5: 142,
  6: 202,
  7: 266,
  8: 338,
  9: 416,
  10: 500,
  11: 588,
  12: 682,
  13: 782,
  14: 888,
  15: 1000,
  16: 1120,
  17: 1245,
  18: 1380
};

/**
 * Exact League of Legends XP needed to advance from `level` to `level + 1`.
 * Lv 3->4: 480, Lv 6->7: 780, Lv 10->11: 1180, Lv 14->15: 1580.
 */
export function xpForNextLevel(level) {
  const lv = Math.max(1, Math.min(17, Math.floor(Number(level || 1))));
  return 180 + 100 * lv;
}

export function createInitialLevelTracker() {
  return {
    matchSig: '',
    level: 0,
    levelStartTime: 0,
    levelStartTakedowns: 0,
    levelStartCs: 0,
    lastSampleTime: 0,
    deadSecondsInLevel: 0,
    observedXpPerSec: null,
    calibrated: false,
    seedProgressPct: 0
  };
}

export function loadPersistedLevelTracker(matchSig) {
  try {
    if (typeof sessionStorage === 'undefined' || !matchSig) return null;
    const raw = sessionStorage.getItem(TRACKER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.matchSig === matchSig) return parsed;
  } catch (_) {}
  return null;
}

function savePersistedLevelTracker(tracker) {
  try {
    if (typeof sessionStorage === 'undefined' || !tracker?.matchSig) return;
    sessionStorage.setItem(TRACKER_STORAGE_KEY, JSON.stringify(tracker));
  } catch (_) {}
}

/**
 * Updates the match level tracker whenever new Live Client stats arrive.
 */
export function updateLevelTracker(prev, snapshot) {
  let base = prev || createInitialLevelTracker();
  if (!snapshot || !snapshot.inGame || !snapshot.level || snapshot.level < 1) {
    // Keep existing tracker alive through brief flickers; only reset when a genuinely new match starts!
    return base;
  }

  const level = Math.floor(Number(snapshot.level));
  const gameTime = Math.max(0, Number(snapshot.gameTime || 0));
  const takedowns = Math.max(0, Number(snapshot.takedowns || 0));
  const cs = Math.max(0, Number(snapshot.cs || 0));
  const isDead = Boolean(snapshot.isDead);
  const matchSig = snapshot.matchSig || 'match';

  // Recover persisted tracker for the SAME match if component remounted mid-game
  if (!base.matchSig) {
    const restored = loadPersistedLevelTracker(matchSig);
    if (restored && gameTime + 25 >= restored.lastSampleTime && level >= restored.level) {
      base = restored;
    }
  }

  // Brand-new match or game restart (champion changed or gameTime jumped backwards sharply)
  const isNewMatch =
    !base.matchSig ||
    (base.matchSig.split('__')[0] !== matchSig.split('__')[0]) ||
    (base.lastSampleTime > 60 && gameTime + 30 < base.lastSampleTime);

  if (isNewMatch) {
    let seedPct = 0;
    const calibrated = level <= 3 && gameTime <= 90;
    if (!calibrated && level >= 3 && level < 18) {
      const tCur = ARAM_BASELINE_LEVEL_TIMES[level] ?? 0;
      const tNext = ARAM_BASELINE_LEVEL_TIMES[level + 1] ?? tCur + 88;
      const span = Math.max(45, tNext - tCur);
      // Estimate realistic mid-level progress without clamping negative offsets to 5%
      const est = Math.round(((gameTime - tCur) / span) * 100);
      seedPct = Math.max(12, Math.min(82, est));
    }
    const next = {
      matchSig,
      level,
      levelStartTime: gameTime,
      levelStartTakedowns: takedowns,
      levelStartCs: cs,
      lastSampleTime: gameTime,
      deadSecondsInLevel: 0,
      observedXpPerSec: null,
      calibrated,
      seedProgressPct: seedPct
    };
    savePersistedLevelTracker(next);
    return next;
  }

  // Real level-up observed! Calibrate this match's real XP/s pace!
  if (level > base.level) {
    let nextObs = base.observedXpPerSec;
    const elapsed = Math.max(1, gameTime - base.levelStartTime);
    if (base.calibrated && elapsed >= 20 && elapsed <= 300 && level - base.level === 1) {
      const xpEarned = xpForNextLevel(base.level);
      const tdDelta = Math.max(0, takedowns - base.levelStartTakedowns);
      const tdXp = tdDelta * (62 + 9 * base.level);
      const aliveTime = Math.max(12, elapsed - base.deadSecondsInLevel);
      const passiveDeadXp = base.deadSecondsInLevel * 2.5;
      const rawRate = Math.max(6.5, Math.min(20.0, (xpEarned - tdXp - passiveDeadXp) / aliveTime));
      nextObs = nextObs == null ? rawRate : nextObs * 0.6 + rawRate * 0.4;
    }

    const next = {
      matchSig,
      level,
      levelStartTime: gameTime,
      levelStartTakedowns: takedowns,
      levelStartCs: cs,
      lastSampleTime: gameTime,
      deadSecondsInLevel: 0,
      observedXpPerSec: nextObs,
      calibrated: true,
      seedProgressPct: 0
    };
    savePersistedLevelTracker(next);
    return next;
  }

  // Same level: accumulate dead seconds smoothly
  const dt = Math.max(0, Math.min(15, gameTime - base.lastSampleTime));
  const next = {
    ...base,
    matchSig,
    lastSampleTime: Math.max(base.lastSampleTime, gameTime),
    deadSecondsInLevel: base.deadSecondsInLevel + (isDead ? dt : 0)
  };
  savePersistedLevelTracker(next);
  return next;
}

/**
 * Computes current estimated % progress toward the next level + ETA + Augment milestone urgency!
 */
export function computeLevelProgress(tracker, snapshot) {
  const level = Math.floor(Number(snapshot?.level || tracker?.level || 0));
  if (!snapshot?.inGame || level < 1) {
    return null;
  }
  if (level >= 18) {
    return {
      level: 18,
      nextLevel: null,
      pct: 100,
      etaSeconds: 0,
      nextMilestone: null,
      isApproachingMilestone: false,
      waitForMilestone: false,
      isCalibrated: true
    };
  }

  const gameTime = Math.max(tracker?.levelStartTime || 0, Number(snapshot.gameTime || 0));
  const takedowns = Math.max(tracker?.levelStartTakedowns || 0, Number(snapshot.takedowns || 0));
  const cs = Math.max(tracker?.levelStartCs || 0, Number(snapshot.cs || 0));
  const isDead = Boolean(snapshot.isDead);

  const xpNeeded = xpForNextLevel(level);
  // Real ARAM: Mayhem ambient + minion wave XP/s (Lv3 ~9.2, Lv6 ~10.8, Lv10 ~12.8, Lv14 ~14.8)
  const baseRate = 7.7 + 0.52 * level;
  const aliveRate =
    tracker?.observedXpPerSec != null
      ? tracker.observedXpPerSec * 0.6 + baseRate * 0.4
      : baseRate;

  // Before first ARAM wave clash (~0:52), only light ambient XP flows
  const startEff =
    level === 3 ? Math.max(tracker?.levelStartTime || 0, 50) : tracker?.levelStartTime || 0;
  const elapsed = Math.max(0, gameTime - startEff);
  const extraDead = isDead ? Math.max(0, gameTime - (tracker?.lastSampleTime || gameTime)) : 0;
  const deadSec = Math.min(elapsed, (tracker?.deadSecondsInLevel || 0) + extraDead);
  const aliveSec = Math.max(0, elapsed - deadSec);

  const tdDelta = Math.max(0, takedowns - (tracker?.levelStartTakedowns || 0));
  const csDelta = Math.max(0, cs - (tracker?.levelStartCs || 0));
  const seedXp = ((tracker?.seedProgressPct || 0) / 100) * xpNeeded;

  // Shared 5v5 ARAM kill/assist XP chunk is modest (~62 + 9*Lv) so it doesn't prematurely pin at 99%!
  const estXp =
    seedXp +
    aliveSec * aliveRate +
    deadSec * 2.5 +
    tdDelta * (62 + 9 * level) +
    csDelta * 4.5;

  const rawPct = Math.round((estXp / xpNeeded) * 100);
  const pct = Math.max(0, Math.min(98, rawPct));
  const remainingXp = Math.max(0, xpNeeded - estXp);
  const etaSeconds = Math.max(2, Math.round(remainingXp / Math.max(4.0, aliveRate)));

  const nextMilestone = AUGMENT_MILESTONES.find((m) => level < m) || null;
  const isApproachingMilestone = nextMilestone !== null && nextMilestone - level === 1;
  const waitForMilestone = isApproachingMilestone && pct >= 75;

  return {
    level,
    nextLevel: level + 1,
    pct,
    etaSeconds,
    nextMilestone,
    isApproachingMilestone,
    waitForMilestone,
    isCalibrated: Boolean(tracker?.calibrated)
  };
}

/**
 * Pixel-verified Q/W/E/R Overlay Auto-Calibration from Riot's `PersistedSettings.json` `GlobalScale`!
 * Measured directly against real 1920x1080 LoL HUD frames at GlobalScale = 0.10:
 *   Q = 41.70..43.75%, W = 44.08..46.13%, E = 46.46..48.51%, R = 48.84..50.89%
 *   CenterX = 46.30%, Bottom = 5.20%, Icon Height = 3.65vh (-> scale = 87% of 4.18vh, gap = 0.67vh).
 */
export function computeSkillHudCalibration(lolHudConfig) {
  const gs = Math.max(0.0, Math.min(1.0, Number(lolHudConfig?.globalScale ?? 0.5)));
  const width = Number(lolHudConfig?.width || 1920);
  const height = Number(lolHudConfig?.height || 1080);
  const aspect = width > 0 && height > 0 ? width / height : 16 / 9;

  const m = 0.65 + 0.35 * gs;
  // Exact pixel-lock calibration against measured 1920x1080 Borderless LoL HUD frame at GlobalScale = 0.10:
  // k = 1.000 at gs = 0.10 -> centerX = 46.30%, bottom = 5.20%, box = 3.65vh, gap = 0.67vh, scale = 100%.
  const k = m / 0.685;
  const skillSlotScale = Math.max(70, Math.min(160, Math.round(k * 100)));
  const skillSlotBottomPct = Number((5.2 * k).toFixed(2));
  const skillSlotCenterXPct = Number((50.0 - ((3.7 * (16 / 9)) / aspect) * k).toFixed(2));

  return {
    globalScalePct: Math.round(gs * 100),
    width,
    height,
    skillSlotScale,
    skillSlotBottomPct,
    skillSlotCenterXPct
  };
}
