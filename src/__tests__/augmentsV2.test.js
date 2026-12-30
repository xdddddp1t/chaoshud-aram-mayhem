import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const AUGS_V2_PATH = path.resolve(
  import.meta.dirname, '..', '..', 'src-tauri', 'data_v2', 'augments_v2.json'
);
const ITEMS_V2_PATH = path.resolve(
  import.meta.dirname, '..', '..', 'src-tauri', 'data_v2', 'items_v2.json'
);

const VALID_CATEGORIES = new Set([
  'stat_stick', 'converter', 'on_hit', 'crit', 'heal_shield', 'item_upgrade',
  'quest', 'ultimate', 'mobility', 'cc', 'mana', 'skill_upgrade', 'summoner',
  'combat_proc', 'other'
]);

function normalizePlKey(raw) {
  return String(raw || '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

describe('src-tauri/data_v2/augments_v2.json schema & integrity', () => {
  const raw = fs.readFileSync(AUGS_V2_PATH, 'utf8');
  const parsed = JSON.parse(raw);
  const augs = parsed.augments;
  const items = JSON.parse(fs.readFileSync(ITEMS_V2_PATH, 'utf8')).items;

  it('contains zero forbidden ranking/winrate fields', () => {
    for (const forbidden of [
      'winRate', 'pickRate', 'aramkit', 'blitzTier', 'blitzTopChamps', 'bestUsers', '% WR', 'sampleSize'
    ]) {
      expect(raw.toLowerCase()).not.toContain(forbidden.toLowerCase());
    }
  });

  it('validates 244 augments (238 active + 6 retired) and unique Polish OCR lookup', () => {
    expect(parsed.schemaVersion).toBe(2);
    const list = Object.values(augs);
    expect(list.length).toBe(244);
    expect(list.filter((a) => !a.retired).length).toBe(238);
    expect(list.filter((a) => a.retired).length).toBe(6);

    const plLookup = new Map();
    for (const [id, a] of Object.entries(augs)) {
      expect(a.id).toBe(id);
      expect(['Silver', 'Gold', 'Prismatic']).toContain(a.tier);
      expect(VALID_CATEGORIES.has(a.category), `${id}.category=${a.category}`).toBe(true);
      expect(typeof a.retired).toBe('boolean');
      expect(typeof a.isUnknownPlaceholder).toBe('boolean');
      expect(Array.isArray(a.ocrAliases)).toBe(true);
      expect(Array.isArray(a.requires.allOf)).toBe(true);
      expect(Array.isArray(a.requires.anyOf)).toBe(true);
      expect(Array.isArray(a.upgradeTargetItemIds)).toBe(true);
      expect(Array.isArray(a.tags)).toBe(true);

      if (!a.retired) {
        expect(a.nameEn.length, `${id}.nameEn`).toBeGreaterThan(0);
        expect(a.namePl.length, `${id}.namePl`).toBeGreaterThan(0);
        expect(a.descriptionEn.length, `${id}.descriptionEn`).toBeGreaterThan(0);
        expect(a.descriptionPl.length, `${id}.descriptionPl`).toBeGreaterThan(0);
      }

      for (const targetItemId of a.upgradeTargetItemIds) {
        expect(items[targetItemId], `${id} references missing item ${targetItemId}`).toBeDefined();
      }

      const normPl = normalizePlKey(a.namePl);
      expect(plLookup.has(normPl), `Duplicate normalized Polish name '${normPl}'`).toBe(false);
      plLookup.set(normPl, id);
    }
    expect(plLookup.size).toBe(244);
  });

  it('validates all key converters, requirements, upgrades, and special cards', () => {
    expect(augs.mystic_guard.requires.allOf).toEqual([]);
    expect(augs.mystic_guard.requires.special).toBe('mystic_guard');
    expect(augs.mystic_guard.grants.mrFlat).toBe(20);
    expect(augs.mystic_guard.grants.bonusMrAmpPct).toBe(25);

    for (const convId of [
      'adapt', 'escapade', 'mind_to_matter', 'gift_of_the_drowned',
      'no_mana_no_problem', 'purist_caster', 'big_shot', 'tickle_monster'
    ]) {
      expect(augs[convId].category, convId).toBe('converter');
      expect(augs[convId].converter, convId).toBeTruthy();
      expect(augs[convId].converter.from).toBeTruthy();
      expect(augs[convId].converter.to).toBeTruthy();
      expect(augs[convId].converter.rate).toBeGreaterThan(0);
    }
    expect(augs.mind_to_matter.converter.keepsOriginal).toBe(true);
    expect(augs.purist_caster.converter.bonus.totalCdrPct).toBe(10);

    expect(augs.dashing.requires.anyOf).toEqual(expect.arrayContaining(['dash', 'blink']));
    expect(augs.shadow_runner.requires.anyOf).toEqual(expect.arrayContaining(['dash', 'blink', 'stealth']));
    expect(augs.cruelty.requires.anyOf).toEqual(expect.arrayContaining(['immobilize', 'ground']));
    expect(augs.juiced.requires.allOf).toContain('mana');
    expect(augs.overflow.requires.allOf).toContain('mana');
    expect(augs.bolstered.requires.allOf).toContain('shieldSkill');
    expect(augs.bonk.requires.allOf).toContain('aaEmpower');
    expect(augs.group_hug.requires.allOf).toContain('groupHugEligible');
    expect(augs.jeweled_gauntlet.grants.critPct).toBe(25);
    expect(augs.tank_it_or_leave_it.grants.critPct).toBe(25);
    expect(augs.ethereal_weapon.tags).toContain('on_hit_enabler');
    expect(augs.bees.tags).toContain('on_hit_enabler');

    for (const breadId of ['bread_and_butter', 'bread_and_cheese', 'bread_and_jam']) {
      expect(augs[breadId].tags).toContain('bread_trio');
    }

    expect(augs.stackosaurus_rex.retired).toBe(true);
    expect(augs.stackosaurus_rex.grants.permanentStackAmpPct).toBe(75);
    expect(augs.stackosaurus_rex.requires.allOf).toContain('permanentStacks');

    const upgradeAugs = Object.values(augs).filter((a) => a.upgradeTargetItemIds.length > 0);
    expect(upgradeAugs.length).toBe(10);

    // Final audit polish checks (closing data_v2/)
    expect(augs.draw_your_sword.requires.allOf).toContain('ranged');
    expect(augs.impassable.requires.anyOf).toEqual(expect.arrayContaining(['immobilize', 'ground']));
    expect(augs.lil_extra_help.requires.allOf).toContain('aaEmpower');
    expect(augs.big_shot.converter.rate).toBe(0.67);
    expect(augs.big_shot.converter.convertFraction).toBe(0.75);
    expect(augs.tickle_monster.converter.onHitDmg).toEqual([5, 50]);
    for (const breadId of ['bread_and_butter', 'bread_and_cheese', 'bread_and_jam']) {
      expect(augs[breadId].tags).toContain('bread_trio');
      expect(augs[breadId].comboGroup).toBe('bread_trio');
    }
    expect(augs.ultimate_unstoppable.descriptionPl).toContain('3 s');
    expect(augs.divine_intervention.descriptionPl).toContain('35 s');
    expect(augs.phenomenal_evil.descriptionPl).toContain('1 s globalnie');
    expect(augs.group_hug.descriptionPl).toContain('600 jedn.');

    const blindActive = Object.values(augs).filter(
      (a) =>
        !a.retired &&
        !a.isUnknownPlaceholder &&
        a.tags.length === 0 &&
        Object.keys(a.grants).length === 0 &&
        !a.converter &&
        a.upgradeTargetItemIds.length === 0
    );
    expect(blindActive.length, `Found blind active augments: ${blindActive.map((x) => x.id)}`).toBe(0);

    // Final audit checks: evalProfile, zero duplicate tag aliases, single-source converter.bonus, big_shot, bread_trio, 9 PL descs
    for (const a of Object.values(augs)) {
      if (!a.retired && !a.isUnknownPlaceholder) {
        expect(a.evalProfile, `${a.id}.evalProfile`).toBeTruthy();
        expect(a.evalProfile.scalesWith.length, `${a.id}.evalProfile.scalesWith`).toBeGreaterThan(0);
        expect(['physical', 'magic', 'true', 'adaptive', 'none']).toContain(a.evalProfile.damageType);
        expect(a.evalProfile.archetypeFit.length, `${a.id}.evalProfile.archetypeFit`).toBeGreaterThan(0);
      }
      for (const badTag of ['ms', 'ah', 'ability_haste', 'onhit']) {
        expect(a.tags, `${a.id} has duplicate alias tag '${badTag}'`).not.toContain(badTag);
      }
      if (a.converter) {
        expect(Object.keys(a.grants).length, `${a.id} must keep bonuses only in converter.bonus`).toBe(0);
      }
    }
    expect(augs.big_shot.tags).not.toContain('on_hit');
    expect(augs.mystic_guard.grants.specialSpec?.type).toBe('mystic_guard');
    expect(augs.fortified.grants.specialSpec?.type).toBe('fortified');
    expect(augs.donation.tags.length).toBeGreaterThan(0);
    expect(augs.flashy.tags.length).toBeGreaterThan(0);
    expect(augs.minionmancer.tags.length).toBeGreaterThan(0);
    expect(augs.omni_soul.tags.length).toBeGreaterThan(0);
    for (const bid of ['bread_and_butter', 'bread_and_cheese', 'bread_and_jam']) {
      expect(augs[bid].comboGroupSpec).toEqual({
        group: 'bread_trio',
        minOwned: 3,
        bonus: 'to_verify_in_game'
      });
    }
    expect(augs.shrink_ray.descriptionPl).toContain('85%');
    expect(augs.ultimate_revolution.descriptionPl).toContain('75 s');
    expect(augs.upgrade_zhonya_s.descriptionPl).toContain('45 s');
    expect(augs.stay_resolute.descriptionPl).toContain('+20 pancerza');
    expect(augs.totentanz.descriptionPl).toContain('stracony');
    expect(augs.hellbent.descriptionPl).toContain('35%–75%');
  });
});
