import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import augmentsData from '../data/augments.json';
import itemsData from '../data/items.json';
import mayhemItems22 from '../data/mayhemItems22.json';

describe('Riot Developer Policy & v0.70.0 card dataset integrity', () => {
  it('strips winRate / win_rate / % WR from all augments, items, and mayhemItems22 datasets', () => {
    for (const aug of augmentsData.augments) {
      expect(aug.aramkit?.winRate).toBeUndefined();
      expect(aug.aramkit?.win_rate).toBeUndefined();
    }
    for (const item of Object.values(itemsData.items)) {
      expect(item.aramkit?.winRate).toBeUndefined();
      expect(item.aramkit?.win_rate).toBeUndefined();
    }
    for (const item of Object.values(mayhemItems22)) {
      expect(item.aramkit?.winRate).toBeUndefined();
      expect(item.aramkit?.win_rate).toBeUndefined();
    }
    const rawM22 = JSON.stringify(mayhemItems22);
    expect(rawM22).not.toMatch(/winRate|win_rate|% WR/i);
  });

  it('contains Stackosaurus Rex and marks all 6 currently retired cards', () => {
    const byId = Object.fromEntries(augmentsData.augments.map((a) => [a.id, a]));
    expect(byId.stackosaurus_rex).toBeDefined();
    expect(byId.stackosaurus_rex.namePl).toBe('Ładunkozaurus Rex');
    expect(byId.stackosaurus_rex.tier).toBe('Silver');
    const retiredExpected = [
      'stackosaurus_rex',
      'snap_back',
      'guilty_pleasure',
      'yowch_my_coins',
      'reload',
      'snowblast'
    ];
    for (const id of retiredExpected) {
      expect(byId[id]?.retired).toBe(true);
    }
    const active = augmentsData.augments.filter((a) => a.retired !== true);
    expect(active.length).toBe(238);
    for (const aug of active) {
      const combined = `${aug.description || ''} ${aug.descPl || ''}`;
      expect(combined, `Active card ${aug.id} mentions disabled`).not.toMatch(/disabled/i);
    }
  });

  it('keeps fixed Polish descriptions free of truncation bugs', () => {
    const byId = Object.fromEntries(augmentsData.augments.map((a) => [a.id, a]));
    expect(byId.eureka.descPl).toContain('30%');
    expect(byId.minionmancer.descPl).toContain('40%');
    expect(byId.archmage.descPl).toContain('30%');
    expect(byId.jeweled_gauntlet.descPl).not.toContain('Zyskujesz szansy na trafienie krytyczne.');
    expect(byId.fruitify.profile?.scalesMana).toBe(false);
    expect(byId.celestial_body.descPl).toContain('1500');
    expect(byId.recursion.descPl).toContain('60');
    expect(byId.flashy.descPl).toContain('3 ładunki');
    expect(byId.omni_soul.descPl).toContain('3 losowe');
    expect(byId.witchful_thinking.descPl).toContain('20–80');
    expect(byId.giant_slayer.descPl).toContain('75%');
    expect(byId.giant_slayer.descPl).toContain('20%');
    expect(byId.giant_slayer.descPl).toContain('30%');
    expect(byId.firefox.descPl).toContain('25%');
    expect(byId.firefox.descPl).toContain('40% AP');
    expect(byId.rise.descPl).toContain('25% więcej');
    expect(byId.donation.descPl).toContain('1750');
  });

  it('never renders augment winRate / % WR across card UI components and removes BIERZ from OverlayView', () => {
    const root = path.resolve(import.meta.dirname, '..');
    const cardUiFiles = [
      'AugmentCard.jsx',
      'OverlayView.jsx',
      'TierListTab.jsx',
      'CombosExplorerTab.jsx'
    ];
    for (const file of cardUiFiles) {
      const src = fs.readFileSync(path.join(root, 'components', file), 'utf8');
      expect(src, `${file} must not reference winRate/win_rate`).not.toMatch(/winRate|win_rate/i);
      expect(src, `${file} must not render % WR`).not.toMatch(/% WR/i);
    }
    const augCard = fs.readFileSync(path.join(root, 'components', 'AugmentCard.jsx'), 'utf8');
    const overlay = fs.readFileSync(path.join(root, 'components', 'OverlayView.jsx'), 'utf8');
    expect(augCard).not.toMatch(/ARAMKit/i);
    expect(overlay).not.toMatch(/\bBIERZ\b/i);
    expect(overlay).toContain(' pkt</span>');
  });
});
