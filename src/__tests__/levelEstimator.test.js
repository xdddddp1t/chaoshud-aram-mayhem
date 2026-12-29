import { describe, it, expect } from 'vitest';
import {
  xpForNextLevel,
  createInitialLevelTracker,
  updateLevelTracker,
  computeLevelProgress,
  computeSkillHudCalibration
} from '../engine/levelEstimator';

describe('levelEstimator', () => {
  it('computes expected XP curve per level', () => {
    expect(xpForNextLevel(1)).toBe(280);
    expect(xpForNextLevel(3)).toBe(480);
    expect(xpForNextLevel(17)).toBe(1880);
    expect(xpForNextLevel(99)).toBe(1880);
  });

  it('tracks ARAM level progress and approaches milestone cleanly', () => {
    let tracker = createInitialLevelTracker();
    tracker = updateLevelTracker(tracker, {
      inGame: true,
      matchSig: 'game1__Ahri',
      level: 3,
      gameTime: 40,
      takedowns: 0,
      cs: 0,
      isDead: false
    });
    expect(tracker.calibrated).toBe(true);

    const prog = computeLevelProgress(tracker, {
      inGame: true,
      level: 6,
      gameTime: 260,
      takedowns: 3,
      cs: 15,
      isDead: false
    });
    expect(prog).not.toBeNull();
    expect(prog.nextMilestone).toBe(7);
    expect(prog.isApproachingMilestone).toBe(true);
    expect(prog.pct).toBeGreaterThan(0);
    expect(prog.pct).toBeLessThanOrEqual(98);
  });

  it('calibrates QWER HUD precisely for 16:9 gs=0.10, gs=0.50 and 21:9', () => {
    const gs10 = computeSkillHudCalibration({ globalScale: 0.1, width: 1920, height: 1080 });
    expect(gs10.skillSlotCenterXPct).toBeCloseTo(46.25, 1);
    expect(gs10.skillSlotBottomPct).toBeCloseTo(4.63, 1);
    expect(gs10.skillSlotScale).toBeCloseTo(83.0, 0);

    const gs50 = computeSkillHudCalibration({ globalScale: 0.5, width: 1920, height: 1080 });
    expect(gs50.skillSlotScale).toBeCloseTo(100.0, 1);
    expect(gs50.skillSlotBottomPct).toBeCloseTo(5.58, 1);

    const uw = computeSkillHudCalibration({ globalScale: 0.5, width: 2560, height: 1080 });
    expect(uw.skillSlotCenterXPct).toBeGreaterThan(gs50.skillSlotCenterXPct);
  });
});
