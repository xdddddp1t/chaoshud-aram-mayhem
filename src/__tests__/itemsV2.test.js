import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ITEMS_V2_PATH = path.resolve(
  import.meta.dirname,
  '..',
  '..',
  'src-tauri',
  'data_v2',
  'items_v2.json'
);

const REQUIRED_STATS = [
  'ad', 'ap', 'apAmpPct', 'adaptiveForce', 'hp', 'armor', 'mr', 'mana', 'asPct', 'critPct',
  'critDmgPct', 'ah', 'ultAh', 'lethality', 'armorPenPct', 'magicPenFlat', 'magicPenPct',
  'healShieldPower', 'msPct', 'msFlat', 'lifesteal', 'omnivamp', 'hpRegenPct',
  'manaRegenPct', 'tenacity'
];

const REQUIRED_FLAGS = [
  'hasActive', 'hasOnHit', 'hasDoT', 'hasGrievous', 'hasAntiShield', 'hasShield',
  'hasHeal', 'hasImmolate', 'hasSheen', 'stacksHp', 'isUpgradeableByAugment'
];

describe('src-tauri/data_v2/items_v2.json schema & Data Dragon 16.24.1 integrity', () => {
  const raw = fs.readFileSync(ITEMS_V2_PATH, 'utf8');
  const parsed = JSON.parse(raw);
  const items = parsed.items;

  it('contains zero forbidden ranking/winrate fields', () => {
    for (const forbidden of [
      'winRate', 'pickRate', 'aramkit', 'blitzTier', 'blitzTopChamps', 'bestUsers', '% WR'
    ]) {
      expect(raw.toLowerCase()).not.toContain(forbidden.toLowerCase());
    }
  });

  it('validates schema, types, and non-negative numeric stats on every item', () => {
    expect(parsed.schemaVersion).toBe(2);
    expect(parsed.ddragonVersion).toBe('16.24.1');
    expect(Object.keys(items).length).toBeGreaterThanOrEqual(270);

    for (const [key, item] of Object.entries(items)) {
      expect(item.id).toBe(key);
      expect(typeof item.nameEn).toBe('string');
      expect(typeof item.namePl).toBe('string');
      expect(typeof item.price).toBe('number');
      expect(typeof item.isMayhem).toBe('boolean');
      expect(typeof item.isBoot).toBe('boolean');
      expect(typeof item.isStarter).toBe('boolean');
      expect(typeof item.isVoucherOrArenaOnly).toBe('boolean');
      expect(Array.isArray(item.components)).toBe(true);
      for (const compId of item.components) {
        expect(items[compId], `${key} references missing component ${compId}`).toBeDefined();
      }
      for (const s of REQUIRED_STATS) {
        expect(typeof item.stats[s], `${key}.stats.${s}`).toBe('number');
        expect(item.stats[s], `${key}.stats.${s} >= 0`).toBeGreaterThanOrEqual(0);
      }
      for (const f of REQUIRED_FLAGS) {
        expect(typeof item.flags[f], `${key}.flags.${f}`).toBe('boolean');
      }
    }
  });

  it('verifies exact Data Dragon 16.24.1 stats & flags on 10 reference items and Mayhem items', () => {
    expect(items['3089'].stats.ap).toBe(130);
    expect(items['3089'].stats.apAmpPct).toBe(30);
    expect(items['3157'].stats.ap).toBe(105);
    expect(items['3157'].stats.armor).toBe(50);
    expect(items['3157'].flags.hasActive).toBe(true);
    expect(items['3157'].flags.isUpgradeableByAugment).toBe(true);
    expect(items['3165'].stats.ap).toBe(75);
    expect(items['3165'].stats.hp).toBe(350);
    expect(items['3165'].stats.ah).toBe(15);
    expect(items['3165'].flags.hasGrievous).toBe(true);
    expect(items['3084'].stats.hp).toBe(900);
    expect(items['3084'].flags.stacksHp).toBe(true);
    expect(items['3031'].stats.ad).toBe(75);
    expect(items['3031'].stats.critPct).toBe(25);
    expect(items['3031'].stats.critDmgPct).toBe(30);
    expect(items['6676'].stats.ad).toBe(50);
    expect(items['6676'].stats.lethality).toBe(10);
    expect(items['6676'].stats.critPct).toBe(25);
    expect(items['4646'].stats.ap).toBe(90);
    expect(items['4646'].stats.magicPenFlat).toBe(15);
    expect(items['4646'].stats.msPct).toBe(6);
    expect(items['3068'].flags.hasImmolate).toBe(true);
    expect(items['6610'].stats.ad).toBe(40);
    expect(items['6610'].stats.hp).toBe(400);
    expect(items['6610'].flags.hasHeal).toBe(true);
    expect(items['4011'].isMayhem).toBe(true);
    expect(items['4011'].stats.healShieldPower).toBe(12);
    expect(items['4011'].flags.hasOnHit).toBe(true);
    expect(items['4011'].flags.isUpgradeableByAugment).toBe(true);
    expect(items['3065'].flags.hasAntiShield).toBe(false);
    expect(items['6695'].flags.hasAntiShield).toBe(true);
    expect(items['2503'].flags.hasDoT).toBe(true);
    expect(items['443090'].flags.isUpgradeableByAugment).toBe(false);
    // 7 base components added + adaptiveForce + Sheen upgrades + DDragon spot checks
    for (const baseId of ['1001', '1004', '1006', '1027', '1029', '1042', '2022']) {
      expect(items[baseId], `Missing base component ${baseId}`).toBeDefined();
    }
    const afItems = Object.values(items).filter((it) => it.stats.adaptiveForce > 0);
    expect(afItems.length).toBe(9);
    for (const sheenId of ['2510', '3508', '226632', '446632']) {
      expect(items[sheenId].flags.hasSheen).toBe(true);
      expect(items[sheenId].flags.isUpgradeableByAugment).toBe(true);
    }
    expect(items['223069'].stats.hp).toBe(1000);
    expect(items['223069'].stats.armor).toBe(100);
    expect(items['223069'].stats.mr).toBe(80);
    expect(items['223181'].stats.ad).toBe(40);
    expect(items['223181'].stats.hp).toBe(500);
  });
});
