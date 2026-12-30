import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const CHAMPS_V2_PATH = path.resolve(
  import.meta.dirname,
  '..',
  '..',
  'src-tauri',
  'data_v2',
  'champions_v2.json'
);

const REQUIRED_BASE_STATS = [
  'hp', 'hpPerLevel', 'mp', 'mpPerLevel', 'armor', 'armorPerLevel',
  'mr', 'mrPerLevel', 'ad', 'adPerLevel', 'attackSpeed', 'attackSpeedPerLevel', 'moveSpeed'
];

const REQUIRED_WEIGHTS = [
  'ad', 'ap', 'as', 'crit', 'ah', 'hp', 'armor', 'mr',
  'lethality', 'onHit', 'healShield', 'mana', 'moveSpeed', 'tenacity'
];

const REQUIRED_KIT_FLAGS = [
  'hasDash', 'hasBlink', 'hasImmobilize', 'hasGround', 'hasKnockback', 'hasTerrain',
  'hasSlow', 'hasStealth', 'hasChannel', 'hasSpin', 'hasMinion',
  'hasSelfHealShield', 'hasAllyHealShield', 'groupHugEligible',
  'hasShieldSkill', 'hasAAEmpower', 'hasPermanentStacks', 'hasOnHitPassive',
  'passiveGivesArmor', 'passiveGivesMr'
];

describe('src-tauri/data_v2/champions_v2.json schema & Data Dragon 16.24.1 integrity', () => {
  const raw = fs.readFileSync(CHAMPS_V2_PATH, 'utf8');
  const parsed = JSON.parse(raw);
  const champs = parsed.champions;

  it('contains zero forbidden ranking/winrate fields', () => {
    for (const forbidden of [
      'winRate', 'pickRate', 'aramkit', 'blitzTier', 'blitzTopChamps', 'bestUsers', '% WR'
    ]) {
      expect(raw.toLowerCase()).not.toContain(forbidden.toLowerCase());
    }
  });

  it('validates all 173 DDragon 16.24.1 champions with zero missing fields', () => {
    expect(parsed.schemaVersion).toBe(2);
    expect(parsed.ddragonVersion).toBe('16.24.1');
    expect(Object.keys(champs).length).toBe(173);

    for (const [id, c] of Object.entries(champs)) {
      expect(c.id).toBe(id);
      expect(typeof c.key).toBe('string');
      expect(c.nameEn.length).toBeGreaterThan(0);
      expect(c.namePl.length).toBeGreaterThan(0);
      expect(['melee', 'ranged']).toContain(c.rangeType);
      expect(typeof c.attackRange).toBe('number');
      expect(typeof c.resourceType).toBe('string');
      expect(typeof c.hasMana).toBe('boolean');

      for (const s of REQUIRED_BASE_STATS) {
        expect(typeof c.baseStats[s], `${id}.baseStats.${s}`).toBe('number');
      }
      expect(c.passive.nameEn.length).toBeGreaterThan(0);
      expect(c.passive.namePl.length).toBeGreaterThan(0);
      expect(c.passive.descEn.length).toBeGreaterThan(0);
      expect(c.passive.descPl.length).toBeGreaterThan(0);
      expect(c.spells.length).toBe(4);
      for (const [idx, slot] of ['Q', 'W', 'E', 'R'].entries()) {
        expect(c.spells[idx].slot).toBe(slot);
        expect(c.spells[idx].nameEn.length).toBeGreaterThan(0);
        expect(c.spells[idx].namePl.length).toBeGreaterThan(0);
        expect(c.spells[idx].descEn.length).toBeGreaterThan(0);
        expect(c.spells[idx].descPl.length).toBeGreaterThan(0);
        const sc = c.spells[idx].scaling;
        expect(sc, `${id}.${slot}.scaling`).toBeDefined();
        expect(['physical', 'magic', 'mixed', 'true', 'utility']).toContain(sc.damageKind);
        for (const rk of ['apRatio', 'adRatio', 'hpRatio', 'armorRatio', 'mrRatio']) {
          expect(typeof sc[rk], `${id}.${slot}.scaling.${rk}`).toBe('number');
          expect(sc[rk]).toBeGreaterThanOrEqual(0);
        }
        expect(typeof sc.hasCc).toBe('boolean');
        expect(typeof sc.hasHealShield).toBe('boolean');
      }

      expect(['ad', 'ap', 'hybrid', 'tank', 'support']).toContain(c.damageStyle);
      expect(['physical', 'magic', 'mixed']).toContain(c.damageType);
      expect(c.autoDamageShare).toBeGreaterThanOrEqual(0);
      expect(c.autoDamageShare).toBeLessThanOrEqual(100);
      expect(Array.isArray(c.plannedBuildArchetypes)).toBe(true);
      expect(c.plannedBuildArchetypes.length).toBeGreaterThan(0);

      for (const wk of REQUIRED_WEIGHTS) {
        const val = c.weights[wk];
        expect(typeof val, `${id}.weights.${wk}`).toBe('number');
        expect(val, `${id}.weights.${wk} in 0..10`).toBeGreaterThanOrEqual(0);
        expect(val, `${id}.weights.${wk} in 0..10`).toBeLessThanOrEqual(10);
      }
      for (const fk of REQUIRED_KIT_FLAGS) {
        expect(typeof c.kit[fk], `${id}.kit.${fk}`).toBe('boolean');
      }
    }
  });

  it('verifies all reference champion edge cases', () => {
    expect(champs.Thresh.kit.passiveGivesArmor).toBe(true);
    expect(champs.Thresh.kit.passiveGivesMr).toBe(false);
    expect(champs.Thresh.kit.hasPermanentStacks).toBe(true);

    expect(champs.Pyke.damageStyle).toBe('ad');
    expect(champs.Pyke.plannedBuildArchetypes.some((b) => b.includes('lethality'))).toBe(true);
    expect(champs.Pyke.plannedBuildArchetypes.some((b) => b.includes('bruiser'))).toBe(true);
    expect(champs.Pyke.kit.hasChannel).toBe(true);
    expect(champs.Pyke.kit.hasAllyHealShield).toBe(false);

    expect(champs.Morgana.kit.hasAllyHealShield).toBe(true);
    expect(champs.Morgana.kit.groupHugEligible).toBe(true);

    expect(champs.Ezreal.kit.hasBlink).toBe(true);
    expect(champs.Katarina.kit.hasBlink).toBe(true);

    expect(champs.Garen.hasMana).toBe(false);
    expect(champs.Garen.kit.groupHugEligible).toBe(false);

    expect(champs.Veigar.hasMana).toBe(true);
    expect(champs.Veigar.kit.hasPermanentStacks).toBe(true);

    expect(champs.Soraka.kit.groupHugEligible).toBe(true);
    expect(champs.Bard.kit.groupHugEligible).toBe(false);
    expect(champs.MasterYi.hasMana).toBe(true);

    expect(champs.Locke.kit.hasBlink).toBe(true);
    expect(champs.Mel.kit.hasAllyHealShield).toBe(true);

    // CommunityDragon real adPerLevel (Senna is the only champion with 0)
    expect(champs.Ezreal.baseStats.adPerLevel).toBeGreaterThan(0);
    expect(champs.Garen.baseStats.adPerLevel).toBeGreaterThan(0);
    expect(champs.Senna.baseStats.adPerLevel).toBe(0);
    expect(Object.values(champs).filter((c) => c.baseStats.adPerLevel > 0).length).toBeGreaterThanOrEqual(165);

    // 9 missing hasShieldSkill fixes
    for (const id of ['Thresh', 'Yone', 'Olaf', 'Shyvana', 'Skarner', 'Azir', 'Kled', 'Naafiri', 'Senna']) {
      expect(champs[id].kit.hasShieldSkill, `${id}.kit.hasShieldSkill`).toBe(true);
    }

    // Tanks & supports damageType accuracy
    for (const id of ['Galio', 'Malphite', 'Ornn', 'Nautilus', 'Leona', 'Amumu', 'Maokai', 'Sejuani', 'Braum', 'Lulu', 'Nami', 'Soraka']) {
      expect(champs[id].damageType, `${id}.damageType`).toBe('magic');
    }

    // Ezreal, Thresh, Soraka weight & archetype fixes
    expect(champs.Ezreal.weights.lethality).toBe(3);
    expect(champs.Ezreal.plannedBuildArchetypes[0]).toBe('ad_caster_trinity');
    expect(champs.Thresh.plannedBuildArchetypes).not.toContain('adc_crit');
    expect(champs.Soraka.plannedBuildArchetypes).not.toContain('tank_heartsteel');

    // Edge-case notes for Senna Q ally heal & Tahm Kench R ally shield/eat
    expect(champs.Senna.notes).toMatch(/Q.*sojusznik/i);
    expect(champs.TahmKench.notes).toMatch(/R.*sojusznik/i);

    // Final 6 surgical fixes
    expect(champs.Belveth.damageStyle).toBe('ad');
    expect(champs.Belveth.damageType).toBe('physical');
    expect(champs.Belveth.weights.ap).toBeLessThanOrEqual(1);
    expect(champs.Qiyana.damageStyle).toBe('ad');
    expect(champs.Qiyana.damageType).toBe('physical');
    expect(champs.Qiyana.weights.ap).toBeLessThanOrEqual(1);
    expect(champs.Shaco.damageStyle).toBe('ad');
    expect(champs.Shaco.damageType).toBe('mixed');
    expect(champs.Ezreal.weights.hp).toBe(3);
    expect(champs.Ezreal.weights.armor).toBe(2);
    expect(champs.Ezreal.weights.mr).toBe(2);
    expect(champs.Ezreal.weights.tenacity).toBe(3);
    expect(champs.Senna.kit.groupHugEligible).toBe(true);
    expect(champs.Renata.damageStyle).toBe('support');
    expect(champs.Renata.plannedBuildArchetypes[0]).toBe('enchanter');
    expect(champs.Braum.kit.hasAllyHealShield).toBe(false);
    expect(champs.Maokai.kit.hasMinion).toBe(true);

    // Hybrid/flex archetypes never conflict with weight 0
    for (const id of ['Ezreal', 'Lucian', 'MissFortune', 'Smolder', 'Twitch', 'Varus', 'Jax', 'Shyvana']) {
      expect(champs[id].weights.ap, `${id}.weights.ap`).toBeGreaterThan(0);
    }
    for (const id of ['Katarina', 'Teemo']) {
      expect(champs[id].weights.ad, `${id}.weights.ad`).toBeGreaterThan(0);
    }
  });
});
