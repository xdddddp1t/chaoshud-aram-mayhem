import { describe, expect, it } from 'vitest';
import { computeHighlightedIds, formatOverlayScore } from '../utils/cardHighlight';
import { ALL_AUGMENTS, matchAugmentFromText } from '../engine/recommender';

describe('OverlayView highlight & unknown/ineligible score guards (AUD-37, AUD-41)', () => {
  it('highlights both tied top non-trap cards and ignores lower cards', () => {
    const slots = [
      { augment: { id: 'a', score: 70, dynamicTier: 'A', isHardTrap: false } },
      { augment: { id: 'b', score: 70, dynamicTier: 'A', isHardTrap: false } },
      { augment: { id: 'c', score: 40, dynamicTier: 'C', isHardTrap: false } }
    ];
    expect([...computeHighlightedIds(slots, true)]).toEqual(['a', 'b']);
  });

  it('never highlights when all cards are traps, unknown, or retired', () => {
    const traps = [
      { augment: { id: 't1', score: 28, dynamicTier: 'D', isHardTrap: true } },
      { augment: { id: 't2', score: 28, dynamicTier: 'D', isHardTrap: true } },
      { augment: { id: 't3', score: 16, dynamicTier: 'D', isHardTrap: true } }
    ];
    expect(computeHighlightedIds(traps, true).size).toBe(0);
  });

  it('highlights only the valid card beside an unknown placeholder', () => {
    const slots = [
      { augment: { id: '3176', score: 0, dynamicTier: '?', isHardTrap: false } },
      { augment: { id: 'ok', score: 48, dynamicTier: 'C', isHardTrap: false } }
    ];
    expect([...computeHighlightedIds(slots, true)]).toEqual(['ok']);
  });

  it('disables highlight completely when highlightTopCard is false', () => {
    const slots = [
      { augment: { id: 'a', score: 92, dynamicTier: 'S+', isHardTrap: false } },
      { augment: { id: 'b', score: 50, dynamicTier: 'B', isHardTrap: false } }
    ];
    expect(computeHighlightedIds(slots, false).size).toBe(0);
  });

  it('never renders 0 pkt for unknown or retired cards', () => {
    expect(formatOverlayScore({ score: 0, dynamicTier: '?' })).toEqual({
      value: '—',
      showUnit: false
    });
    expect(formatOverlayScore({ score: 0, dynamicTier: 'D', isRetired: true })).toEqual({
      value: '—',
      showUnit: false
    });
    expect(formatOverlayScore({ score: 87, dynamicTier: 'S+' })).toEqual({
      value: '87',
      showUnit: true
    });
  });

  it('matches Polish card names and realistic WinRT OCR typos above the 0.72 overlay threshold', () => {
    const cases = [
      ['Bułka z Serem', 'bread_and_cheese', 'Gold'],
      ['Buka z Serem', 'bread_and_cheese', 'Gold'],
      ['Butka z Serem', 'bread_and_cheese', 'Gold'],
      ['Bułka z Masłem', 'bread_and_butter', 'Gold'],
      ['Buka z Maslem', 'bread_and_butter', 'Gold'],
      ['Bułka z Dżemem', 'bread_and_jam', 'Gold'],
      ['Brylantowa Rękawica', 'jeweled_gauntlet', 'Prismatic'],
      ['Brylantowa Rekamica', 'jeweled_gauntlet', 'Prismatic'],
      ['Piekielna Dusza', 'infernal_soul', 'Silver'],
      ['Piekielna Ousza', 'infernal_soul', 'Silver'],
      ['Eureka', 'eureka', 'Prismatic'],
      ['Eureha', 'eureka', 'Prismatic']
    ];
    for (const [ocrText, expectedId, rarity] of cases) {
      const m = matchAugmentFromText(ocrText, ALL_AUGMENTS, rarity);
      expect(m, `Expected OCR match for "${ocrText}"`).not.toBeNull();
      expect(m.augment.id).toBe(expectedId);
      expect(m.confidence).toBeGreaterThanOrEqual(0.72);
    }

    // Generic ambiguous prefixes must stay rejected
    expect(matchAugmentFromText('Upgrade', ALL_AUGMENTS, null)).toBeNull();
    expect(matchAugmentFromText('Ulepszenie', ALL_AUGMENTS, null)).toBeNull();
  });
});
