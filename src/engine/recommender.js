import augmentsData from '../data/augments.json';
import championsData from '../data/champions.json';
import itemsData from '../data/items.json';
import mayhemItems22 from '../data/mayhemItems22.json';
import combosData from '../data/combos.json';
import { getChampionIconUrl } from '../utils/ddragon';
import {
  buildRarityNormalizationStats,
  computeNormalizedAugmentBaseline,
  computeHowlingAbyssAdjustment,
  computeBayesianPersonalDelta,
  computeHeadlinerAdjustment,
  getCachedMayhemMeta
} from './cardEngineV40';

const DEFAULT_ARAM_MODIFIERS = {
  dmg_dealt: 1,
  dmg_taken: 1,
  healing: 1,
  shielding: 1,
  ability_haste: 0,
  mana_regen: 1,
  energy_regen: 1,
  attack_speed: 1,
  movement_speed: 0,
  tenacity: 0
};

function hydrateBuildTemplates(rawTemplates = {}) {
  const out = {};
  for (const [id, tpl] of Object.entries(rawTemplates)) {
    out[id] = {
      ...tpl,
      augmentTags: tpl.augmentTags || tpl.augmentWeights
    };
  }
  return out;
}

function hydrateChampions(rawData, templates) {
  const boolKeys = rawData.kitBoolDefaults || [];
  return (rawData.champions || []).map((ch) => {
    const kit = {};
    for (const k of boolKeys) kit[k] = false;
    Object.assign(kit, ch.kit || {});
    const aramModifiers = { ...DEFAULT_ARAM_MODIFIERS, ...(ch.aramModifiers || {}) };
    const icon = ch.icon || getChampionIconUrl(ch.id);
    let championBuilds;
    if (Array.isArray(ch.championBuilds)) {
      championBuilds = ch.championBuilds.map((cb) => {
        const base = templates[cb.id] || {};
        const merged = { ...base, ...cb };
        merged.augmentTags = cb.augmentTags || merged.augmentWeights;
        return merged;
      });
    } else {
      const ovMap = ch.buildOverrides || {};
      championBuilds = (ch.builds || [])
        .map((bid) => {
          const base = templates[bid];
          if (!base) return null;
          const ov = ovMap[bid];
          if (!ov) return base;
          const merged = { ...base, ...ov };
          merged.augmentTags = ov.augmentTags || merged.augmentWeights;
          return merged;
        })
        .filter(Boolean);
    }
    return {
      ...ch,
      icon,
      kit,
      aramModifiers,
      mechanicTags: ch.mechanicTags || [],
      championBuilds
    };
  });
}

export const ALL_AUGMENTS = augmentsData.augments;
export const BUILD_TEMPLATES = hydrateBuildTemplates(championsData.buildTemplates);
export const ALL_CHAMPIONS = hydrateChampions(championsData, BUILD_TEMPLATES);
export const ITEMS_MAP = itemsData.items;
export const ALL_ITEMS = Object.values(ITEMS_MAP).sort((a, b) =>
  (a.namePl || a.name || '').localeCompare(b.namePl || b.name || '', 'pl')
);
export const COUNTER_RULES = itemsData.counterRules;

const GUARDIAN_STARTER_KEYS = new Set([
  'guardian_s_orb',
  'guardian_s_horn',
  'guardian_s_hammer',
  'guardian_s_blade'
]);

/**
 * Maps each Core #1 Legendary item to its authentic ARAM first-buy epic component
 * (replaces Guardian's Orb / Horn / Hammer / Blade so players start directly toward Core #1!).
 */
const CORE_TO_STARTER_COMPONENT = {
  // AP Mana / Lost Chapter
  luden_s_echo: 'lost_chapter',
  luden_s_companion: 'lost_chapter',
  blackfire_torch: 'lost_chapter',
  malignance: 'lost_chapter',
  archangel_s_staff: 'lost_chapter',
  seraph_s_embrace: 'lost_chapter',
  // AP Burn / Haunting Guise / Fated Ashes / Catalyst
  liandry_s_torment: 'fated_ashes',
  riftmaker: 'haunting_guise',
  bloodletter_s_curse: 'haunting_guise',
  rod_of_ages: 'catalyst_of_aeons',
  // AP Burst / On-Hit
  stormsurge: 'lost_chapter',
  shadowflame: 'haunting_guise',
  lich_bane: 'sheen',
  nashor_s_tooth: 'recurve_bow',
  hextech_rocketbelt: 'haunting_guise',
  hextech_gunblade: 'haunting_guise',
  // AD Lethality / Assassin
  hubris: 'serrated_dirk',
  youmuu_s_ghostblade: 'serrated_dirk',
  opportunity: 'serrated_dirk',
  voltaic_cyclosword: 'serrated_dirk',
  serpent_s_fang: 'serrated_dirk',
  edge_of_night: 'serrated_dirk',
  axiom_arc: 'serrated_dirk',
  the_collector: 'serrated_dirk',
  profane_hydra: 'tiamat',
  // AD Bruiser / Fighter
  trinity_force: 'sheen',
  black_cleaver: 'phage',
  sundered_sky: 'phage',
  spear_of_shojin: 'phage',
  sterak_s_gage: 'phage',
  eclipse: 'serrated_dirk',
  endless_hunger: 'tiamat',
  ravenous_hydra: 'tiamat',
  stridebreaker: 'tiamat',
  titanic_hydra: 'tiamat',
  // ADC / Marksman
  yun_tal_wildarrows: 'noonquiver',
  kraken_slayer: 'noonquiver',
  statikk_shiv: 'noonquiver',
  stormrazor: 'noonquiver',
  essence_reaver: 'sheen',
  blade_of_the_ruined_king: 'recurve_bow',
  guinsoo_s_rageblade: 'recurve_bow',
  terminous: 'recurve_bow',
  terminus: 'recurve_bow',
  wit_s_end: 'recurve_bow',
  // Tank
  sunfire_aegis: 'bami_s_cinder',
  hollow_radiance: 'bami_s_cinder',
  heartsteel: 'bami_s_cinder',
  unending_despair: 'bami_s_cinder',
  iceborn_gauntlet: 'sheen',
  fimbulwinter: 'catalyst_of_aeons',
  warmog_s_armor: 'bami_s_cinder',
  // Support / Enchanter
  moonstone_renewer: 'bandleglass_mirror',
  echoes_of_helia: 'bandleglass_mirror',
  dawncore: 'bandleglass_mirror',
  staff_of_flowing_water: 'bandleglass_mirror',
  ardent_censer: 'bandleglass_mirror',
  imperial_mandate: 'bandleglass_mirror',
  shurelya_s_battlesong: 'bandleglass_mirror',
  redemption: 'bandleglass_mirror',
  locket_of_the_iron_solari: 'bami_s_cinder'
};

export function getFirstBuyComponentKey(coreFirstKey, fallbackRole = '') {
  if (coreFirstKey && CORE_TO_STARTER_COMPONENT[coreFirstKey]) {
    const k = CORE_TO_STARTER_COMPONENT[coreFirstKey];
    if (ITEMS_MAP[k]) return k;
  }
  const lower = String(coreFirstKey || fallbackRole || '').toLowerCase();
  if (lower.includes('enchanter') || lower.includes('support')) return 'bandleglass_mirror';
  if (lower.includes('tank')) return 'bami_s_cinder';
  if (lower.includes('lethality')) return 'serrated_dirk';
  if (lower.includes('bruiser')) return 'phage';
  if (lower.includes('adc') || lower.includes('onhit')) return 'noonquiver';
  if (lower.includes('ap')) return 'lost_chapter';
  return null;
}

export function sanitizeBuildStarters(build) {
  if (!build) return build;
  const rawStarter = (build.starter || []).filter((k) => !GUARDIAN_STARTER_KEYS.has(k));
  if (rawStarter.length > 0) {
    return { ...build, starter: rawStarter };
  }
  const firstCore = (build.core || [])[0] || '';
  const comp = getFirstBuyComponentKey(firstCore, build.id || build.damageType || '');
  return {
    ...build,
    starter: comp && ITEMS_MAP[comp] ? [comp] : []
  };
}

const AUGMENT_BY_ID = Object.fromEntries(ALL_AUGMENTS.map((a) => [a.id, a]));
const CHAMPION_BY_ID = Object.fromEntries(ALL_CHAMPIONS.map((c) => [c.id, c]));
const CHAMPION_BY_KEY = Object.fromEntries(ALL_CHAMPIONS.map((c) => [c.key, c]));
const ITEM_BY_NUM_ID = Object.fromEntries(
  Object.values(ITEMS_MAP).map((it) => [String(it.id), it])
);

export function getItemByNumericId(numId) {
  const key = String(numId);
  if (ITEM_BY_NUM_ID[key]) return ITEM_BY_NUM_ID[key];
  if (mayhemItems22[key]) return mayhemItems22[key];
  const n = Number(numId);
  if (Number.isFinite(n) && n >= 220000 && n < 230000) {
    const base = ITEM_BY_NUM_ID[String(n - 220000)];
    if (base) return base;
  }
  return null;
}

export const MECHANIC_TAG_LABELS = {
  mana_scaling: 'Skalowanie Many',
  hp_stack: 'Stackowanie HP',
  ad_to_ap: 'Konwersja AD↔AP',
  ap_amp: 'Wzmocnienie AP',
  ad_amp: 'Wzmocnienie AD',
  crit_spell: 'Krytyczne Czary',
  on_hit: 'Efekty On-Hit',
  attack_speed_convert: 'Prędkość Ataku',
  melee_convert: 'Walka w Zwarciu',
  ability_haste: 'Ability Haste / CDR',
  shield_heal_amp: 'Leczenie i Tarcze',
  burn_dot: 'Podpalenie / DoT',
  burst_proc: 'Burst / Wybuch',
  tank_burn: 'Wytrzymałość / Tank',
  item_haste: 'Item Haste (CD przedmiotów)',
  move_speed: 'Mobilność / MS'
};

const CHAMPION_NAME_MAP = new Map();
for (const c of ALL_CHAMPIONS) {
  const keys = [
    c.id,
    c.name,
    c.namePl || '',
    c.id === 'MonkeyKing' ? 'Wukong' : '',
    c.id === 'Nunu' ? 'Nunu' : '',
    c.id === 'Renata' ? 'Renata Glasc' : ''
  ];
  for (const k of keys) {
    const nk = (k || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (nk) CHAMPION_NAME_MAP.set(nk, c);
  }
}

export function getChampionById(id) {
  return CHAMPION_BY_ID[id] || ALL_CHAMPIONS[0];
}

export function getChampionByKey(key) {
  return CHAMPION_BY_KEY[Number(key)] || null;
}

export function findChampionByName(name) {
  if (!name) return null;
  const norm = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  return CHAMPION_NAME_MAP.get(norm) || null;
}

export function getItem(key) {
  return ITEMS_MAP[key] || ITEM_BY_NUM_ID[String(key)] || null;
}

/**
 * Returns the champion's custom builds (if any) + Popular Build Tabs + remaining alternative templates,
 * with Guardian starter items automatically replaced by Core #1's authentic epic component.
 */
export function getBuildsForChampion(champion, customBuildsMap = null) {
  if (!champion) {
    return {
      preferred: Object.values(BUILD_TEMPLATES).map(sanitizeBuildStarters),
      others: []
    };
  }
  const userList = Array.isArray(customBuildsMap?.[champion.id])
    ? customBuildsMap[champion.id].map((b) => sanitizeBuildStarters({ ...b, isCustom: true }))
    : [];
  const basePreferred = (
    champion.championBuilds && champion.championBuilds.length > 0
      ? champion.championBuilds
      : (champion.builds || []).map((bid) => BUILD_TEMPLATES[bid]).filter(Boolean)
  ).map(sanitizeBuildStarters);

  const customIds = new Set(userList.map((b) => b.id));
  const preferred = [...userList, ...basePreferred.filter((b) => !customIds.has(b.id))];

  const usedIds = new Set(preferred.map((b) => b.id));
  const others = Object.values(BUILD_TEMPLATES)
    .filter((b) => !usedIds.has(b.id))
    .map(sanitizeBuildStarters);
  return { preferred, others };
}

export function resolveSelectedBuild(champion, buildId, customBuildsMap = null) {
  const { preferred, others } = getBuildsForChampion(champion, customBuildsMap);
  return (
    preferred.find((b) => b.id === buildId) ||
    others.find((b) => b.id === buildId) ||
    preferred[0] ||
    sanitizeBuildStarters(Object.values(BUILD_TEMPLATES)[0])
  );
}

export function scoreToTier(score) {
  if (score >= 89) return 'S+';
  if (score >= 79) return 'S';
  if (score >= 68) return 'A';
  if (score >= 56) return 'B';
  if (score >= 44) return 'C';
  return 'D';
}

const SPLUS_FLOOR = 84;
const SPLUS_MIN = 4;
const SPLUS_MAX = 7;

export function assignLetterTiers(list) {
  const ranked = [...list].sort((a, b) => b.score - a.score);
  const eligible = ranked.filter((a) => a.score >= SPLUS_FLOOR);
  const strong = eligible.filter((a) => a.score >= 89).length;
  const n = Math.min(
    SPLUS_MAX,
    Math.max(Math.min(SPLUS_MIN, eligible.length), strong || Math.min(6, eligible.length))
  );
  const plus = new Set(eligible.slice(0, n).map((a) => a.id));
  return list.map((a) => {
    const dynamicTier = plus.has(a.id)
      ? 'S+'
      : a.score >= 78
      ? 'S'
      : a.score >= 68
      ? 'A'
      : a.score >= 56
      ? 'B'
      : a.score >= 44
      ? 'C'
      : 'D';
    return {
      ...a,
      dynamicTier,
      isMustHave: dynamicTier === 'S+'
    };
  });
}

// Item-bound Upgrade / Quest augments: require specific items in your active Build Tab or Live Inventory!
const REQUIRED_UPGRADE_ITEMS = {
  'Upgrade Sheen': {
    keys: ['trinity_force', 'lich_bane', 'iceborn_gauntlet'],
    label: 'Blask (Trinity / Lich Bane / Iceborn)'
  },
  'Upgrade Collector': {
    keys: ['the_collector'],
    label: 'Kolekcjoner (The Collector)'
  },
  "Upgrade Death's Dance": {
    keys: ['death_s_dance'],
    label: 'Taniec Śmierci (Death\'s Dance)'
  },
  'Upgrade Immolate': {
    keys: ['sunfire_aegis', 'hollow_radiance'],
    label: 'Słoneczna Egida / Promienny Blask'
  },
  'Upgrade Infinity Edge': {
    keys: ['infinity_edge'],
    label: 'Ostrze Nieskończoności (IE)'
  },
  'Upgrade: Infinity Edge': {
    keys: ['infinity_edge'],
    label: 'Ostrze Nieskończoności (IE)'
  },
  'Upgrade Ravenous Hydra': {
    keys: ['ravenous_hydra', 'titanic_hydra', 'profane_hydra', 'stridebreaker'],
    label: 'Hydra'
  },
  'Upgrade Stormsurge': {
    keys: ['stormsurge'],
    label: 'Przepływ Burzy (Stormsurge)'
  },
  'Upgrade Sundered Sky': {
    keys: ['sundered_sky'],
    label: 'Rozdarte Niebo (Sundered Sky)'
  },
  'Upgrade Sword of Blossoming Dawn': {
    keys: ['sword_of_blossoming_dawn'],
    label: 'Miecz Kwitnącego Świtu'
  },
  "Upgrade Zhonya's": {
    keys: ['zhonya_s_hourglass'],
    label: 'Klepsydra Zhonyi'
  },
  "Upgrade Mikael's": {
    keys: ['mikael_s_blessing'],
    label: 'Błogosławieństwo Mikaela'
  },
  'Quest: Steel Your Heart': {
    keys: ['heartsteel'],
    label: 'Stalowe Serce (Heartsteel)'
  },
  "Quest: Wooglet's Witchcap": {
    keys: ['rabadon_s_deathcap', 'zhonya_s_hourglass'],
    label: 'Rabadon + Zhonya'
  },
  "Quest: Icathia's Fall": {
    keys: ['sunfire_aegis', 'hollow_radiance'],
    label: 'Słoneczna Egida + Promienny Blask'
  },
  'Ultra Hydra': {
    keys: ['profane_hydra', 'ravenous_hydra', 'titanic_hydra'],
    label: 'Hydra (Profane / Ravenous / Titanic)'
  }
};

const ONHIT_AND_SPELLBLADE_ITEM_KEYS = new Set([
  'lich_bane',
  'nashor_s_tooth',
  'trinity_force',
  'iceborn_gauntlet',
  'blade_of_the_ruined_king',
  'wit_s_end',
  'terminus',
  'titanic_hydra',
  'ravenous_hydra',
  'sword_of_blossoming_dawn',
  'kraken_slayer',
  'statikk_shiv',
  'guinsoo_s_rageblade'
]);

const PERMANENT_STACKING_AUG_NAMES = new Set([
  'Phenomenal Evil',
  'Soul Eater',
  'Slap Around',
  'Tank Engine',
  'Shrink Engine',
  'Quest: Steel Your Heart',
  'Tooth Fairy',
  'Third Times the Harm',
  'Stay Resolute',
  'Double Time'
]);

const PURE_LETHALITY_NO_MPEN = new Set([
  'Gift of the Drowned',
  'Upgrade Collector'
]);

// Pure Ally-Only Enchanter augments (NOTE: Wee Woo Wee Woo, Critical Healing, Spirit Bomb, Protein Shake ALSO work on self-heals/shields/lifesteal/tanks per STheHero Videos 16, 19, 20!)
const TRUE_ALLY_ENCHANTER_AUGS = new Set([
  'All For You',
  "Windspeaker's Blessing",
  'First-Aid Kit',
  'Sonic Boom',
  'Spirit Link',
  'Empowered By The Faithful',
  'Empyrean Promise',
  'Enchanting Butterflies',
  'Sonata',
  'Sound Barrier',
  'Upgrade Sword of Blossoming Dawn',
  "Upgrade Mikael's",
  'Bolstered'
]);

const UNIVERSAL_HEAL_SHIELD_AUGS = new Set([
  'Wee Woo Wee Woo',
  'Critical Healing',
  'Spirit Bomb',
  'Protein Shake'
]);

const VULN_S_A_ITEM_KEYS = new Set([
  'blade_of_the_ruined_king',
  'liandry_s_torment',
  'blackfire_torch',
  'lich_bane',
  'nashor_s_tooth',
  'kraken_slayer',
  'trinity_force',
  'muramana',
  'guinsoo_s_rageblade',
  'terminus',
  'malignance',
  'luden_s_echo',
  'stormsurge',
  'runaan_s_hurricane',
  'statikk_shiv',
  'sunfire_aegis',
  'hollow_radiance',
  'unending_despair',
  'heartsteel',
  'titanic_hydra',
  'ravenous_hydra',
  'profane_hydra'
]);
const NORM_ALNUM = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const NORM_ALPHA = (s) => (s || '').toLowerCase().replace(/[^a-z]/g, '');

const PL_COLLATOR = new Intl.Collator('pl');
const SORTED_AUG_ORDER = new Map(
  [...ALL_AUGMENTS]
    .sort((a, b) => PL_COLLATOR.compare(a.namePl || a.name, b.namePl || b.name))
    .map((a, idx) => [a.id, idx])
);

// Pre-index per-augment static lookup structures ONCE at module load for ~20x faster scoring!
const AUG_STATIC_BY_ID = new Map(
  ALL_AUGMENTS.map((a) => [
    a.id,
    {
      normName: NORM_ALNUM(a.name),
      sortOrder: SORTED_AUG_ORDER.get(a.id) ?? 0,
      mechTags: new Set(a.mechanicTags || []),
      bestUserNorms: new Set((a.bestUsers || []).map(NORM_ALPHA)),
      isBread: (a.synergyGroups || []).includes('bread_sandwich'),
      synergyItemObjs: (a.synergyItems || []).map((k) => getItem(k)).filter(Boolean)
    }
  ])
);

const PREINDEXED_COMBOS = combosData.map((combo) => ({
  label: combo.label,
  whyPl: combo.whyPl || '',
  bonus: combo.bonus || 20,
  aNorms: (combo.a || []).map(NORM_ALNUM),
  bNorms: (combo.b || []).map(NORM_ALNUM),
  aSet: new Set((combo.a || []).map(NORM_ALNUM)),
  bSet: new Set((combo.b || []).map(NORM_ALNUM))
}));

const ONHIT_ITEM_ENTRIES = Array.from(ONHIT_AND_SPELLBLADE_ITEM_KEYS).map((k) => [k, getItem(k)]);
const VULN_ITEM_ENTRIES = Array.from(VULN_S_A_ITEM_KEYS).map((k) => [k, getItem(k)]);

function buildScoringContext(champion, buildTemplate, pickedIds = [], liveItemIds = [], enemyIds = []) {
  const enemies = (enemyIds || []).map((eid) => CHAMPION_BY_ID[eid]).filter(Boolean);
  let enemyTankCount = 0;
  let enemyMeleeCount = 0;
  let enemyRangedCount = 0;
  for (const e of enemies) {
    if ((e.threats || []).includes('tanky') || (e.kit && e.kit.isArmorTank)) enemyTankCount++;
    if (e.rangeType === 'melee') enemyMeleeCount++;
    else if (e.rangeType === 'ranged') enemyRangedCount++;
  }

  const pickedIdSet = new Set(pickedIds || []);
  const pickedAugs = (pickedIds || []).map((id) => AUGMENT_BY_ID[id]).filter(Boolean);
  const pickedNames = new Set();
  const pickedNormMap = new Map();
  let pickedBreadCount = 0;
  let holdsOnHitPayloadAug = false;
  let hasStackingAugInRun = false;

  for (const p of pickedAugs) {
    pickedNames.add(p.name);
    const st = AUG_STATIC_BY_ID.get(p.id);
    if (st) {
      pickedNormMap.set(st.normName, p);
      if (st.isBread) pickedBreadCount++;
    }
    if (p.profile && p.profile.isOnHitPayload) holdsOnHitPayloadAug = true;
    if (PERMANENT_STACKING_AUG_NAMES.has(p.name)) hasStackingAugInRun = true;
  }

  const buildCoreSet = new Set(buildTemplate?.core || []);
  const buildSitSet = new Set(buildTemplate?.situational || []);
  const liveNumSet = new Set((liveItemIds || []).map((x) => String(x)));

  let hasOnHitItemInBuildOrInv = false;
  for (const [k, it] of ONHIT_ITEM_ENTRIES) {
    if (buildCoreSet.has(k) || buildSitSet.has(k) || (it && liveNumSet.has(String(it.id)))) {
      hasOnHitItemInBuildOrInv = true;
      break;
    }
  }

  let vulnItemHits = 0;
  for (const [k, it] of VULN_ITEM_ENTRIES) {
    if (buildCoreSet.has(k) || (it && liveNumSet.has(String(it.id)))) vulnItemHits++;
  }

  const holdsSpellOnHitProducer =
    pickedNames.has('Ethereal Weapon') ||
    pickedNames.has('BEES!!!') ||
    pickedNames.has('Blade Waltz');

  const curatedPoolSet = new Set();
  if (champion && champion.curatedBestAugs) {
    for (const arr of [
      champion.curatedBestAugs.silver,
      champion.curatedBestAugs.gold,
      champion.curatedBestAugs.prismatic
    ]) {
      if (Array.isArray(arr)) {
        for (const nm of arr) curatedPoolSet.add(NORM_ALNUM(nm));
      }
    }
  }

  return {
    enemyTankCount,
    enemyMeleeCount,
    enemyRangedCount,
    pickedIdSet,
    pickedAugs,
    pickedNormMap,
    pickedBreadCount,
    holdsOnHitPayloadAug,
    holdsSpellOnHitProducer,
    hasStackingAugInRun,
    buildCoreSet,
    buildSitSet,
    liveNumSet,
    hasOnHitItemInBuildOrInv,
    vulnItemHits,
    curatedPoolSet,
    champAlphaName: champion ? NORM_ALPHA(champion.name) : ''
  };
}

/**
 * 100% Mechanical Synergy Engine:
 * Evaluates cards strictly on:
 *  1. Currently Selected Build Tab & Items (planned build items + live bought items in match)
 *  2. Champion's Kit & Abilities (mana, dash, CC, range, DoT, AA vs spellcaster, ally support, 62 On-Hit passives)
 *  3. Previously Picked Cards in the Current Run (63 verified combos, Bread Sandwich, stacked mechanics)
 *  4. Per-Champion Starred Favorites (saved on disk -> always 100 PKT MUST HAVE) & Personal Match Learning
 */
export function scoreAugment(
  augment,
  champion,
  buildTemplate,
  pickedIds = [],
  liveItemIds = [],
  favoriteSet = new Set(),
  headlinerId = null,
  enemyIds = [],
  personalProfile = null,
  precomputedCtx = null
) {
  const ctx =
    precomputedCtx ||
    buildScoringContext(champion, buildTemplate, pickedIds, liveItemIds, enemyIds);
  const normStats = ctx.normStats || buildRarityNormalizationStats(ALL_AUGMENTS, getCachedMayhemMeta());
  const augSt = AUG_STATIC_BY_ID.get(augment.id);
  const kit = (champion && champion.kit) || {
    hasMana: true,
    hasDash: false,
    hasHardCC: false,
    hasAllySupport: false,
    hasSelfHeal: false,
    hasDoT: false,
    hasLongRange: false,
    isAutoAttacker: false,
    hasSpam: false
  };
  const mech = augment.mechanics || {};
  const prof = augment.profile || {};
  const augMechTags = augSt ? augSt.mechTags : new Set(augment.mechanicTags || []);
  const name = augment.name || '';
  const dmg = buildTemplate?.damageType || 'AD';
  const buildId = buildTemplate?.id || '';
  const isRanged = champion ? champion.rangeType === 'ranged' : false;
  const isTankOrBruiserBuild =
    dmg === 'Tank' ||
    buildId.includes('tank') ||
    buildId.includes('bruiser') ||
    buildId.includes('titanic');
  const isOnHitOrCritBuild =
    buildId.includes('onhit') || buildId.includes('crit');
  const isSquishyRangedBuild = isRanged && !isTankOrBruiserBuild;
  const isConverter = name === 'ADAPt' || name === 'EscAPADe' || name === 'escAPADe';
  const isFavorite = favoriteSet && favoriteSet.has(augment.id);

  const {
    enemyTankCount,
    enemyMeleeCount,
    enemyRangedCount,
    pickedIdSet,
    pickedAugs,
    pickedNormMap,
    pickedBreadCount,
    holdsOnHitPayloadAug,
    holdsSpellOnHitProducer,
    hasStackingAugInRun,
    buildCoreSet,
    buildSitSet,
    liveNumSet,
    hasOnHitItemInBuildOrInv,
    vulnItemHits,
    curatedPoolSet,
    champAlphaName
  } = ctx;

  const canDeliverOnHitViaSpells =
    Boolean(kit.abilitiesApplyOnHit) || holdsSpellOnHitProducer;

  // v0.40 Rarity-Normalized Multi-Source Baseline (AramKit Empirical Bayes WR + Blitz Tier + AramMayhem Live PR)
  const bTier = Number(augment.blitzTier || 3);
  const baseInfo = computeNormalizedAugmentBaseline(augment, normStats);
  let score = baseInfo.baselineScore;

  const reasons = [];
  const warnings = [];
  const activeSynergies = [];

  if (baseInfo.isRetired) {
    score -= 18;
    warnings.push('Uwaga: karta oznaczona jako wycofana w patchu 26.24');
  }

  // Howling Abyss champion balance modifiers (dmg_dealt / dmg_taken / healing / shielding)
  const haAdj = computeHowlingAbyssAdjustment(augment, champion, buildTemplate);
  if (haAdj.delta !== 0) {
    score += haAdj.delta;
    if (haAdj.reason) reasons.push(haAdj.reason);
  }

  // Active Headliner adjustment (PENTAKILL / COMMAND LINE / K/DA / Superfans / HEARTSTEEL / Jhin)
  const matchStage = Math.min(4, Math.max(1, (pickedIds?.length || 0) + 1));
  const hlAdj = computeHeadlinerAdjustment(augment, headlinerId, champion, buildTemplate, matchStage);
  if (hlAdj.delta !== 0) {
    score += hlAdj.delta;
    if (hlAdj.reason) reasons.push(hlAdj.reason);
  }

  // ===================================================================
  // PILLAR 1: SELECTED BUILD TAB, SCALING RATIOS & ITEM SYNERGY
  // ===================================================================
  const weights = buildTemplate?.augmentWeights || buildTemplate?.augmentTags || {};
  let buildWeightSum = 0;
  const isTrueEnchanterAug =
    TRUE_ALLY_ENCHANTER_AUGS.has(name) || UNIVERSAL_HEAL_SHIELD_AUGS.has(name);

  for (const mt of augMechTags) {
    if (mt === 'shield_heal_amp' && dmg === 'Enchanter' && !isTrueEnchanterAug) continue;
    if (mt === 'on_hit' && !isOnHitOrCritBuild && !prof.abilityAppliesOnHit && !prof.isSpellWeave && !canDeliverOnHitViaSpells && !kit.passiveOnHit) {
      continue;
    }
    if (weights[mt]) buildWeightSum += weights[mt];
  }
  for (const t of augment.tags || []) {
    if (t === 'ap' && mech.isPhysicalOnly) continue;
    if (t === 'ad' && mech.isMagicOnly) continue;
    if (t === 'lethality' && dmg === 'AP' && PURE_LETHALITY_NO_MPEN.has(name)) continue;
    if ((t === 'heal' || t === 'shield') && dmg === 'Enchanter' && !isTrueEnchanterAug) continue;
    if (weights[t]) buildWeightSum += weights[t] * 0.62;
  }

  if (dmg === 'Enchanter' && isTrueEnchanterAug) {
    buildWeightSum += 18;
  }

  const buildTagBonus = Math.min(20, Math.round(buildWeightSum * 0.44));
  score += buildTagBonus;
  if (buildTagBonus >= 13) {
    reasons.push(`Świetnie pasuje pod styl: ${buildTemplate.name}`);
  }

  // Video 01: Weapon of Destiny (#1 universal augment in ARAM: Mayhem 26.24!)
  if (name === 'Weapon of Destiny') {
    score += 18;
    const recItem =
      dmg === 'AP'
        ? 'Płomień Cienia'
        : dmg === 'Tank'
        ? 'Stalowe Serce'
        : dmg === 'Enchanter'
        ? 'Rdzeń Świtu'
        : buildId === 'ad_lethality'
        ? 'Kieł Węża'
        : 'BotRK / Krwiopijec';
    reasons.unshift(`+200g statystyk na 1. przedmiot za każdy udział w zabójstwie (najlepszy 1. item: ${recItem})!`);
  }

  // Deep Formula Scaling Alignment (reads actual AP/AD/HP/Armor/MR/Penetration scalings!)
  if (dmg === 'AP') {
    if (name === 'Thread the Needle' || name === 'Erosion') {
      score += 13;
      reasons.unshift(
        name === 'Erosion'
          ? `Obniża pancerz i MR wrogów o -30% dla CAŁEJ drużyny (Liandry's / Pochodnia szybko stackują)!`
          : `Daje przebicie odporności na magię pod obrażenia ${champion.name}`
      );
    } else if (name === 'Tooth Fairy') {
      if (buildId === 'ap_burst' || buildId === 'ap_assassin') {
        score += 12;
        reasons.unshift(`Daje płaskie przebicie MR pod szybki burst ${champion.name}`);
      } else {
        score -= 8;
        warnings.push(`Wróżka Zębuszka wymaga szybkiego burstu — słabsza pod stałe podpalenie (DoT)`);
      }
    } else if (name === 'No Mana, No Problem' && kit.hasMana) {
      score += 14;
      reasons.unshift(`Zamienia manę z przedmiotów w ogromne AP (+15% AP)`);
    } else if (name === 'Big Brain' || name === 'Warlock Juicebox') {
      score += 10;
      reasons.unshift(`Silny przelicznik z AP pod ${buildTemplate.name}`);
    } else if (prof.scalesEnemyHP && !mech.isCloseRange && !prof.isSustainedAA) {
      score += 7;
      reasons.push(`Obrażenia % max HP świetnie topią przednią linię wroga`);
    }
  } else if (dmg === 'AD' || dmg === 'Hybrid') {
    if (name === 'Thread the Needle' || name === 'Erosion') {
      score += 11;
      if (name === 'Erosion' && isOnHitOrCritBuild) {
        score += 10;
        reasons.unshift(`Efekty On-Hit (BotRK/Runaan's) błyskawicznie wbijają -30% pancerza i MR dla całej drużyny!`);
      } else {
        reasons.unshift(`Przebicie odporności wzmacnia cały Twój DPS`);
      }
    } else if (name === 'Tooth Fairy') {
      if (buildId === 'ad_lethality' || buildId === 'ad_assassin' || kit.hasLethalityRatio) {
        score += 12;
        reasons.unshift(`Stała Destrukcja (Lethality) z szybkiego burstu`);
      }
    } else if (name === 'Gift of the Drowned' && buildId === 'ad_lethality') {
      score += 14;
      reasons.unshift(`Konwertuje bonusowe HP prosto w ogromne Lethality`);
    }
  } else if (dmg === 'Tank') {
    if (prof.scalesArmorMR) {
      score += 13;
      reasons.unshift(`Skaluje się bezpośrednio z pancerzem i odpornością na magię`);
    } else if (prof.scalesSelfHP && !prof.isSustainedAA) {
      score += 9;
      reasons.push(`Skaluje się z dużą pulą zdrowia Tanka`);
    }
  }

  // Video 17: Pyke is the ONLY champion in League with Lethality ratios in his kit!
  if (name === 'Tooth Fairy' && kit.hasLethalityRatio) {
    score += 22;
    reasons.unshift(`Pyke jako jedyny bohater ma przeliczniki z Lethality — nieskończone Zęby są tu broken!`);
  }

  // Direct Item Synergy
  const matchedLiveItems = [];
  const matchedBuildCoreItems = [];
  let matchedSitCount = 0;

  const synObjs = augSt ? augSt.synergyItemObjs : (augment.synergyItems || []).map((k) => getItem(k)).filter(Boolean);
  const resolvedSynergyItems = synObjs
    .map((it) => {
      const owned = liveNumSet.has(String(it.id));
      const inCore = buildCoreSet.has(it.key);
      const inSit = buildSitSet.has(it.key);
      if (owned) matchedLiveItems.push(it.namePl || it.name);
      else if (inCore) matchedBuildCoreItems.push(it.namePl || it.name);
      else if (inSit) matchedSitCount++;
      return { ...it, owned, inBuild: inCore || inSit };
    })
    .sort((a, b) => Number(b.owned) - Number(a.owned) || Number(b.inBuild) - Number(a.inBuild));

  if (matchedLiveItems.length > 0) {
    score += Math.min(14, 7 + matchedLiveItems.length * 3);
    reasons.push(`Wysoka zgodność z Twoim obecnym ekwipunkiem`);
  } else if (matchedBuildCoreItems.length > 0) {
    score += Math.min(10, 4 + matchedBuildCoreItems.length * 3 + matchedSitCount);
    reasons.push(`Dobrze współgra z przedmiotami ${buildTemplate.name}`);
  } else if (matchedSitCount > 0) {
    score += Math.min(4, matchedSitCount * 2);
  }

  // Strict Item-Bound Upgrade / Quest Check
  const reqUpgrade = REQUIRED_UPGRADE_ITEMS[name];
  if (reqUpgrade) {
    const hasRequiredLive = reqUpgrade.keys.some((k) => {
      const it = getItem(k);
      return it && liveNumSet.has(String(it.id));
    });
    const hasRequiredInBuild = reqUpgrade.keys.some(
      (k) => buildCoreSet.has(k) || buildSitSet.has(k)
    );
    if (hasRequiredLive) {
      score += 18;
      reasons.unshift(`Ulepsza Twój kupiony przedmiot: ${reqUpgrade.label}`);
    } else if (hasRequiredInBuild) {
      score += 10;
      reasons.unshift(`Ulepsza przedmiot z Twojego buildu: ${reqUpgrade.label}`);
    } else {
      score -= 30;
      warnings.unshift(`Wymaga przedmiotu spoza buildu: ${reqUpgrade.label}`);
    }
  }

  if (name === "It's Killing Time" && (dmg === 'Enchanter' || dmg === 'Tank')) {
    score -= 18;
    warnings.push(`Karta pod burst po ulcie — słaba na ${buildTemplate.name}`);
  }

  // Smart Damage-Type & Stat Conversion Mismatch Checks (never penalizes dual-pen cards like Thread the Needle or Tooth Fairy!)
  if (!isConverter) {
    if ((dmg === 'AP' || dmg === 'Enchanter') && mech.isPhysicalOnly) {
      score -= 26;
      warnings.push(`Skalowanie czysto fizyczne — słabe pod ${buildTemplate.name}`);
    } else if ((dmg === 'AP' || dmg === 'Tank' || dmg === 'Enchanter') && PURE_LETHALITY_NO_MPEN.has(name)) {
      score -= 30;
      warnings.push(`Czyste Lethality — nie działa pod ${buildTemplate.name}`);
    } else if ((dmg === 'AD' || dmg === 'Tank') && name === 'No Mana, No Problem') {
      score -= 26;
      warnings.push(`Konwersja many na AP — nie pasuje pod ${buildTemplate.name}`);
    } else if (dmg === 'AD' && !isOnHitOrCritBuild && mech.isMagicOnly && !mech.requiresAutoAttack) {
      score -= 22;
      warnings.push(`Czyste AP — słabe pod build ${buildTemplate.name}`);
    }
  }

  if (name === 'ADAPt' && (dmg === 'AD' || dmg === 'Tank')) {
    score -= 22;
    warnings.push(`Konwertuje AD na AP — zmienia typ obrażeń Twojego buildu`);
  }
  if ((name === 'EscAPADe' || name === 'escAPADe') && (dmg === 'AP' || dmg === 'Enchanter' || dmg === 'Tank')) {
    score -= 24;
    warnings.push(`Konwertuje całe AP na AD — niszczy skalowanie AP/Enchanter`);
  }

  // Tank vs Squishy Mismatches
  if (!isTankOrBruiserBuild && (augMechTags.has('tank_burn') || prof.scalesArmorMR)) {
    if (name !== 'Protein Shake' || dmg !== 'Enchanter') {
      score -= 18;
      warnings.push(`Wymaga pancerza/MR lub stania w zwarciu jako Tank`);
    }
  }
  if (dmg === 'Tank' && (prof.isSustainedAA || name === 'Jeweled Gauntlet' || name === 'Glass Cannon')) {
    score -= 22;
    warnings.push(`Karta pod czysty DPS — nie pasuje pod rolę Tanka`);
  }

  // ===================================================================
  // PILLAR 2: DEEP CHAMPION KIT & TRIGGER REASONING
  // ===================================================================
  // 2a. Special Niche Kit Gates (Pets, Spins, Channels, Permanent Stacks, Ultimate Seal, Glass Cannon!)
  if (prof.requiresPets) {
    if (kit.hasPets) {
      score = Math.max(score, 57) + 27;
      reasons.unshift(`Potężne +40% obrażeń i HP dla przywołańców ${champion.name}!`);
    } else {
      score -= 42;
      warnings.unshift(`${champion.name} nie posiada żadnych przywołańców/petów`);
    }
  }

  if (prof.requiresSpin) {
    if (kit.hasSpin) {
      score += 24;
      reasons.unshift(`+30–50% obrażeń i +30 Haste na obrotowe skille ${champion.name}!`);
    } else {
      score -= 42;
      warnings.unshift(`${champion.name} nie posiada obrotowych umiejętności`);
    }
  }

  if (prof.requiresChannel) {
    if (kit.hasChannel) {
      score += 15;
      reasons.unshift(`Duża tarcza podczas ładowania/channelowania umiejętności ${champion.name}`);
    } else {
      score -= 30;
      warnings.unshift(`${champion.name} nie ma ładowanych (channelowanych) umiejętności`);
    }
  }

  if (prof.requiresPermanentStacks) {
    if (kit.hasPermanentStacks) {
      score += 28;
      reasons.unshift(`Podwaja (+100%) stałe ładunki z umiejętności ${champion.name}!`);
    } else if (hasStackingAugInRun) {
      score += 20;
      reasons.unshift(`Przyspiesza zbieranie ładunków z Twoich kart!`);
    } else {
      score -= 40;
      warnings.unshift(`${champion.name} nie zbiera stałych ładunków z umiejętności`);
    }
  }

  if (prof.sealsUltimate) {
    if (kit.ultDependent) {
      score -= 38;
      warnings.unshift(`Blokuje R, które jest kluczowe na ${champion.name}!`);
    } else if (kit.lovesBackToBasics) {
      score += 22;
      reasons.unshift(`+35% obrażeń/leczenia i +70 Haste bez utraty kluczowego R!`);
    } else {
      score -= 10;
      warnings.push(`Uwaga: trwale blokuje superumiejętność (R)`);
    }
  }

  if (prof.isGlassCannon) {
    if (isTankOrBruiserBuild || !isRanged) {
      score -= 35;
      warnings.unshift(`Limit 70% HP jest zabójczy w zwarciu / na tanku`);
    } else if (kit.isArtilleryPoke && (dmg === 'AP' || dmg === 'AD')) {
      score += 15;
      reasons.unshift(`Daleki zasięg ${champion.name} bezpiecznie wykorzystuje bonusowy true damage`);
    }
  }

  // 2b. Core Kit Requirements (Mana, Dash, Hard CC, Ally Support, Drain Healing)
  if (mech.requiresMana) {
    if (!kit.hasMana) {
      score -= 45;
      warnings.unshift(`${champion.name} nie posiada many!`);
    } else if (buildId === 'ap_mana_battlemage' || buildId === 'ad_caster_trinity') {
      score += 15;
      reasons.push(`Świetne skalowanie z dużą pulą many`);
    } else {
      score += 5;
    }
  }

  if (mech.requiresDash) {
    if (!kit.hasDash) {
      score -= 36;
      warnings.unshift(`${champion.name} nie ma dasha/doskoku w umiejętnościach`);
    } else {
      score += 14;
      reasons.push(`Ciągłe aktywacje z doskoków ${champion.name}`);
    }
  }

  if (mech.requiresHardCC) {
    if (!kit.hasHardCC) {
      score -= 30;
      warnings.unshift(`${champion.name} nie ma częstego twardego CC`);
    } else if (isTankOrBruiserBuild || dmg === 'Enchanter') {
      score += 15;
      reasons.push(`Ciągłe aktywacje z twardego CC ${champion.name}`);
    } else {
      score += 8;
    }
  }

  // Strict gating for Heal & Shield augments so damage mages/ADCs (Brand, Malzahar, Aurora, Kayle AP) NEVER get Enchanter cards!
  const TRUE_DEDICATED_HEALERS = new Set([
    'Soraka', 'Sona', 'Yuumi', 'Milio', 'Nami', 'Seraphine', 'Taric', 'Senna', 'Bard', 'Nidalee'
  ]);
  const TRUE_ALLY_ENCHANTER_CHAMPS = new Set([
    'Soraka', 'Sona', 'Yuumi', 'Milio', 'Lulu', 'Nami', 'Janna', 'Karma', 'Seraphine', 'Ivern', 'Taric', 'Renata Glasc', 'Senna', 'Bard'
  ]);
  const AA_EMPOWER_CHAMPS = new Set([
    'Nasus', 'Jax', 'Wukong', 'Vayne', 'Illaoi', 'Camille', 'Trundle', 'Yorick', 'Blitzcrank',
    'Ekko', 'Leona', 'Poppy', 'Renekton', 'Shyvana', 'Volibear', 'Darius', 'Garen', 'Mordekaiser',
    'Kayle', 'Kassadin', 'Fizz', 'Nidalee', 'Elise', 'Rengar', 'Talon', 'Vi', 'Sett', 'Dr. Mundo',
    'Shen', 'Nautilus', 'Jayce', 'Twisted Fate', 'Hecarim', 'Xin Zhao', 'Udyr', 'Master Yi', 'Aatrox'
  ]);

  if (mech.requiresAAEmpower || name === 'BONK!') {
    if (AA_EMPOWER_CHAMPS.has(champion.name) && (dmg !== 'Enchanter' && buildId !== 'ap_burn')) {
      score += 14;
      reasons.unshift(`Wzmacnia umiejętność ulepszającą atak podstawowy ${champion.name} (+30% obr. obszarowych)!`);
    } else {
      score -= 36;
      warnings.unshift(`${champion.name} nie bazuje na umiejętności wzmacniającej atak podstawowy`);
    }
  }

  if (name === 'Wee Woo Wee Woo') {
    if (dmg === 'Enchanter' || TRUE_ALLY_ENCHANTER_CHAMPS.has(champion.name)) {
      score += 18;
      reasons.unshift(`+50% leczenia i tarcz na sojuszników oraz ogromna prędkość ruchu!`);
    } else if (kit.isDrainHealer || (isTankOrBruiserBuild && kit.hasSelfHealOrShield)) {
      score += 9;
      reasons.unshift(`Wzmacnia samoleczenie/tarcze (działa też z przedmiotami leczącymi)`);
    } else {
      score -= 20;
      warnings.unshift(`Karta pod leczenie i tarcze — słaba na ${champion.name} (${buildTemplate.name})`);
    }
  } else if (name === 'Critical Healing') {
    if (dmg === 'Enchanter' || TRUE_ALLY_ENCHANTER_CHAMPS.has(champion.name)) {
      score += 16;
      reasons.unshift(`Z Rytuałem Ruiny wzmacnia każde leczenie i tarcze o +40%!`);
    } else if (buildId === 'adc_crit') {
      score += 14;
      reasons.unshift(`+25% kryta i +40% wzmocnienia kradzieży życia (Lifesteal) oraz tarcz!`);
    } else if (kit.isDrainHealer) {
      score += 6;
      reasons.push(`Wzmacnia samoleczenie i wszechwampiryzm`);
    } else {
      score -= 18;
      warnings.push(`Słabe bez leczenia, tarcz lub buildu pod trafienia krytyczne`);
    }
  } else if (name === 'Spirit Bomb') {
    if (dmg === 'Enchanter' || (TRUE_ALLY_ENCHANTER_CHAMPS.has(champion.name) && dmg !== 'AD')) {
      score += 20;
      reasons.unshift(`Nieśmiertelna drużyna — z Echami Helii i Kamieniem Księżycowym rzuca bomby non-stop!`);
    } else if (isTankOrBruiserBuild && kit.hasSelfHealOrShield) {
      score += 14;
      reasons.unshift(`Ładuje się z samoleczenia i tarcz (Niekończąca się Rozpacz + Oblicze Ducha)!`);
    } else {
      score -= 26;
      warnings.unshift(`Wymaga ciągłego leczenia/tarczowania — nie pasuje pod ${buildTemplate.name}`);
    }
  } else if (name === 'Protein Shake') {
    if (isTankOrBruiserBuild && kit.hasSelfHealOrShield) {
      score += 16;
      reasons.unshift(`Zamienia pancerz i MR w ogromną siłę samoleczenia i tarcz!`);
    } else if (dmg === 'Enchanter') {
      score += 14;
      reasons.unshift(`Umożliwia budowanie odporności dla ogromnej siły leczenia i tarcz!`);
    } else {
      score -= 22;
      warnings.push(`Wymaga odporności oraz silnego leczenia lub tarcz`);
    }
  } else if (mech.requiresAllySupport) {
    if (!kit.hasAllySupport && dmg !== 'Enchanter') {
      score -= 38;
      warnings.unshift(`${champion.name} nie leczy ani nie tarczuje sojuszników`);
    } else if (dmg === 'Enchanter') {
      score += 16;
      reasons.push(`Kluczowe wzmocnienie leczenia i tarcz dla ${champion.name}`);
    } else {
      score += 6;
    }
  }

  if (name === 'Circle of Death') {
    if (kit.isDrainHealer || TRUE_DEDICATED_HEALERS.has(champion.name)) {
      score += 15;
      reasons.unshift(`Zamienia 70% leczenia (nawet Plemiennej Zbroi!) w obrażenia magiczne!`);
    } else {
      score -= 22;
      warnings.unshift(`Słabe bez ciągłego leczenia — ${champion.name} nie ma stałego heala`);
    }
  }

  if (name === 'Clown College') {
    if (isSquishyRangedBuild || dmg === 'Enchanter') {
      score -= 24;
      warnings.unshift(`Niewidzialność i Cios w Plecy słabo pasują do zasięgowego ${champion.name}`);
    } else if (!isRanged && (buildId === 'ad_lethality' || buildId === 'ap_assassin' || buildId === 'ad_assassin')) {
      score += 14;
      reasons.unshift(`Niewidzialność Shaco Q + cios w plecy świetne na zabójcy melee!`);
    }
  }

  // Video 08: Double Time (needs 2 distinct damaging abilities within 4s)
  if (name === 'Double Time') {
    if (!kit.hasMana) {
      score -= 45;
      warnings.unshift(`${champion.name} nie posiada many!`);
    } else if (kit.canProcDoubleTime) {
      score += 14;
      reasons.unshift(`Szybkie 2 umiejętności w 4 s stale stackują manę i zadają +10% maks. many obrażeń!`);
    } else {
      score -= 22;
      warnings.unshift(`${champion.name} ma trudność z trafianiem 2 różnymi skillami obrażeń w 4 s`);
    }
  }

  // Video 14: Purist - Caster (+10% ADDITIVE CDR past 500 haste cap, but CRIPPLES AS champions!)
  if (name === 'Purist - Caster') {
    const adSpellCasters = new Set(['Smolder', 'Ezreal', 'Jayce', 'Gangplank', 'Corki', 'Jhin', 'Samira']);
    const isAsDependent =
      (isOnHitOrCritBuild || (kit.isAutoAttacker && dmg === 'AD')) &&
      buildId !== 'ad_caster_trinity' &&
      !adSpellCasters.has(champion.name);
    if (isAsDependent) {
      score -= 42;
      warnings.unshift(`Zabiera całą prędkość ataku — niszczy postacie oparte o Attack Speed!`);
    } else if (dmg === 'AP' || dmg === 'Enchanter' || buildId === 'ad_caster_trinity' || adSpellCasters.has(champion.name) || kit.hasSpam) {
      score += 16;
      reasons.unshift(`Dodaje +10% CDR PONAD limit 500 Haste (do 93% CDR = jak +900 Haste)!`);
    }
  }

  // Video 15: Forged By The Master (+45% item & augment damage)
  if (name === 'Forged By The Master') {
    if (vulnItemHits >= 1 || dmg === 'AP' || dmg === 'Tank' || isOnHitOrCritBuild) {
      score += 14;
      reasons.unshift(`+45% obrażeń przedmiotów (Liandry's / BotRK / Niekończąca się Rozpacz) i kart!`);
    }
  }

  // Video 21: Triggered Inferno (Samira R at 7 unique style stacks)
  if (name === 'Triggered Inferno') {
    if (kit.canProcTriggeredInferno) {
      score += 12;
      reasons.unshift(`${champion.name} łatwo wbija 7 unikalnych trafień i odpala obszarowe R Samiry!`);
    } else {
      score -= 26;
      warnings.unshift(`${champion.name} ma za mało szybkich umiejętności, by aktywować 7 stacków`);
    }
  }

  // Video 06: Master of Duality (truly an AP auto-attacker / hybrid on-hit augment!)
  if (name === 'Master of Duality') {
    if (kit.isAPAutoAttacker || hasOnHitItemInBuildOrInv || holdsSpellOnHitProducer) {
      score += 16;
      reasons.unshift(`Ataki i On-Hit błyskawicznie stackują nieskończone AP na ${champion.name}!`);
    } else if (dmg === 'AD' && !isOnHitOrCritBuild) {
      score -= 14;
      warnings.push(`Główną siłą jest AP z auto-ataków — słabe na czystym AD casterze`);
    }
  }

  // Video 07: Lonely Warrior (massive early/mid stats for melee divers/tanks)
  if (name === 'Lonely Warrior') {
    if (!isRanged || isTankOrBruiserBuild) {
      score += 14;
      if (enemyMeleeCount >= 3) {
        score += 7;
        reasons.unshift(`Dużo melee u wroga: darmowe +45–60% AS i +30–40 Pancerza/MR w walce!`);
      } else {
        reasons.unshift(`Ogromne statystyki AS + Pancerz/MR dla wchodzących w walkę wojowników i tanków!`);
      }
    }
  }

  // Video 18 & 22: Live Enemy Matchup Awareness (Pressure Cooker vs Firebrand vs Giant Slayer!)
  if (name === 'Pressure Cooker') {
    if (isTankOrBruiserBuild || !isRanged) {
      if (enemyMeleeCount >= 3) {
        score += 14;
        reasons.unshift(`Dużo postaci melee u wroga — łatwo utrzymać nieskończone podpalenie Szybkowaru!`);
      } else if (enemyRangedCount >= 4) {
        score -= 42;
        warnings.unshift(`Przeciwko ${enemyRangedCount} zasięgowym trudno utrzymać stosy Szybkowaru!`);
      }
    }
  }
  if (name === 'Firebrand' && enemyTankCount >= 2 && warnings.length === 0) {
    score = Math.max(score, 68) + 22;
    reasons.unshift(`Najlepsza kontra na tanków wroga (${enemyTankCount} tanków) — 4% maks. HP na trafienie!`);
  }
  if (name === 'Giant Slayer' && enemyTankCount >= 2 && !isTankOrBruiserBuild) {
    score += 8;
    reasons.unshift(`Potężna kontra na wysokie HP drużyny wroga!`);
  }

  // Video 23: Vulnerability (DoTs including Brand/Twitch passive + S/A-tier Item Damage crits!)
  if (name === 'Vulnerability') {
    if (kit.hasPassiveDot || kit.hasDoT || vulnItemHits >= 2) {
      score += 16;
      reasons.unshift(
        kit.hasPassiveDot || kit.hasDoT
          ? `Twoje obrażenia w czasie (DoT) oraz przedmioty trafiają krytycznie za 145%+!`
          : `Obrażenia Twoich przedmiotów (Liandry's/BotRK/Zmora Licza/Runaan's) trafiają krytycznie!`
      );
    }
  }

  // 2c. INTELLIGENT ON-HIT (62 EXACT CHAMPION PASSIVES!), SPELL-WEAVE & AUTO-ATTACK EVALUATION
  if (name === 'Ethereal Weapon') {
    if (kit.passiveOnHit && kit.passiveOnHitPl) {
      score += 22;
      reasons.unshift(`Czary aktywują: ${kit.passiveOnHitPl}!`);
    } else if (holdsOnHitPayloadAug || hasOnHitItemInBuildOrInv || kit.abilitiesApplyOnHit) {
      score += 16;
      reasons.unshift(`Twoje czary aktywują efekty On-Hit z Twojego buildu i kart!`);
    } else {
      score -= 6;
      reasons.push(`Najlepsze z pasywkami On-Hit lub przedmiotem On-Hit (Zmora Licza / BotRK / Nashor)`);
    }
  } else if (name === 'BEES!!!') {
    if (kit.passiveOnHit && kit.passiveOnHitPl) {
      score += 18;
      reasons.unshift(`PSZCZOŁY!!! nakładają obszarowo: ${kit.passiveOnHitPl}!`);
    } else if (dmg === 'Tank') {
      score -= 8;
      warnings.push(`Karta pod obrażenia z czarów/On-Hit — słabsza na czystym Tanku`);
    } else if (dmg === 'AP' || dmg === 'Enchanter' || kit.hasSpam || kit.hasLongRange) {
      score += 12;
      reasons.unshift(`Trafienia czarami ${champion.name} wysyłają wybuchowy rój pszczół (obr. magiczne + slow + 4x on-hit)!`);
    } else {
      score += 5;
    }
    if ((holdsOnHitPayloadAug || hasOnHitItemInBuildOrInv) && dmg !== 'Tank') {
      score += 7;
      if (!kit.passiveOnHit) {
        reasons.unshift(`Pszczoły ze skilli 4-krotnie nakładają Twoje efekty przy trafieniu!`);
      }
    }
  } else if (prof.isSpellWeave) {
    // Cards like The Boom and the Bass, CRIMSON COBALT, Bouncing Bees, Armored Impact, Sap Magic, Mercy's Strike
    if (name === 'Armored Impact') {
      if (dmg === 'Tank' || buildId.includes('tank') || kit.isArmorTank) {
        score += 18;
        reasons.unshift(`0 s CD obszarowy efekt Blasku (+220% bonusowego pancerza) przy każdym przeplataniu ataku!`);
      }
    } else if (name === "Mercy's Strike") {
      if (dmg === 'Enchanter' || TRUE_ALLY_ENCHANTER_CHAMPS.has(champion.name)) {
        score += 14;
        reasons.unshift(`+300 zasięgu ataku i % max HP obrażeń skalujących się z siłą leczenia/tarcz!`);
      } else {
        score -= 18;
      }
    } else if (name === 'Bouncing Bees') {
      if ((dmg === 'AD' || dmg === 'Hybrid') && (isOnHitOrCritBuild || buildId === 'ad_caster_trinity')) {
        score += 12;
        reasons.unshift(`Wzmocniony atak po czarze odbija pszczoły i daje stałe AD z questu`);
      } else {
        score -= 22;
        warnings.unshift(`Skacząca Pszczółka skaluje się czysto z AD — nie pasuje pod ${buildTemplate.name}`);
      }
    } else if (kit.isSpellWeaver || hasOnHitItemInBuildOrInv) {
      score += 9;
      reasons.unshift(`Idealnie pasuje pod przeplatanie czaru i wzmocnionego ataku na ${champion.name}`);
    }
  } else if (mech.requiresAutoAttack) {
    // CRITICAL TECH (aramtheory): Marksmage is ON-ATTACK, NOT ON-HIT (does NOT proc off BEES!!! / Ethereal Weapon!)
    if (name === 'Marksmage') {
      if (dmg === 'AP' && (kit.isAPAutoAttacker || buildId === 'ap_onhit')) {
        score += 18;
        reasons.unshift(`+75% AP przy każdym ataku na AP auto-attackerze (${champion.name})!`);
      } else if (dmg === 'AP' && (kit.isSpellWeaver || hasOnHitItemInBuildOrInv)) {
        score += 4;
        reasons.push(`Dodaje +75% AP do wplatanych ataków (on-attack, nie działa ze skilli)`);
      } else {
        score -= 26;
        warnings.unshift(`Czarostrzelec działa wyłącznie przy atakach (on-attack), nie z umiejętności`);
      }
    } else if (prof.isOnHitPayload && !prof.isSustainedAA && canDeliverOnHitViaSpells) {
      score += 14;
      reasons.unshift(`Twoje umiejętności nakładają ten efekt przy trafieniu (On-Hit)!`);
    } else if (!kit.isAutoAttacker && !isOnHitOrCritBuild) {
      score -= 28;
      warnings.unshift(`${champion.name} opiera się na umiejętnościach, nie ciągłych auto-atakach`);
    } else if (isOnHitOrCritBuild) {
      score += 14;
      reasons.push(`Świetnie wzmacnia ciągłe auto-ataki (${buildTemplate.name})`);
    } else {
      score += 7;
    }
  }

  if (mech.isCloseRange) {
    if (isSquishyRangedBuild) {
      score -= 25;
      warnings.push(`Wymaga stania w zwarciu — ryzykowne na zasięgowym ${champion.name}`);
    } else if (!isRanged || isTankOrBruiserBuild) {
      score += 10;
    }
  }

  if (mech.isSnowball) {
    if (!isRanged || isTankOrBruiserBuild) {
      score += 10;
      reasons.push(`Świetne wejście ze Śnieżki dla ${champion.name}`);
    } else if (isSquishyRangedBuild) {
      score -= 18;
      warnings.push(`Śnieżka słabo pasuje do zasięgowego stylu ${champion.name}`);
    }
  }

  if (mech.isSkillUpgrade && warnings.length === 0 && buildTagBonus >= 6) {
    score += 5;
    reasons.push(`Bezpośrednie ulepszenie umiejętności ${champion.name}`);
  }

  // Videos 03 & 12: Draw Your Sword exact base-range multiplier (500 -> x1.0, 650 Caitlyn -> x2.0!) & Smolder/MF trap!
  if (name === 'Draw Your Sword') {
    const atkRange = Number(kit.attackRange || 550);
    const mult =
      atkRange > 500
        ? (1 + Math.min(1, (atkRange - 500) / 150)).toFixed(2)
        : '1.00';
    if (!isRanged) {
      score -= 40;
      warnings.unshift(`Karta dostępna i użyteczna tylko dla postaci zasięgowych`);
    } else if (kit.drawYourSwordTier === 'trap') {
      score = Math.min(score - 38, 42);
      warnings.unshift(`Pułapka: skraca zasięg Q na ${champion.name} (skaluje się z zasięgiem ataku)!`);
    } else if ((dmg === 'AD' || dmg === 'Hybrid') && kit.drawYourSwordTier === 'god') {
      const rangeBonus = atkRange >= 600 ? 22 : atkRange >= 550 ? 18 : 14;
      score += rangeBonus;
      reasons.unshift(
        atkRange >= 600
          ? `Mnożnik x${mult} statystyk z ${atkRange} zasięgu! Ogromne AD, HP, AS i kradzież życia!`
          : `Świetnie działa z zestawem ${champion.name} (mnożnik x${mult} statystyk)!`
      );
    } else if (dmg === 'AP' || dmg === 'Enchanter') {
      score -= 28;
      warnings.unshift(`Skalowanie czysto fizyczne — nie pasuje pod ${buildTemplate.name}`);
    } else if (isSquishyRangedBuild) {
      score -= 12;
      warnings.push(`Zamiana na 200 zasięgu (melee) — uważaj na wrogie CC`);
    }
  }

  // Specific High-Skill Kit Synergies
  if (name === 'Skilled Sniper') {
    if (kit.isArtilleryPoke && !isTankOrBruiserBuild) {
      score = Math.max(score, 56) + 25;
      reasons.unshift(`Zwraca 65–80% CD przy każdym trafieniu z dystansu na ${champion.name}!`);
    } else if (!isRanged) {
      score -= 24;
      warnings.push(`Wymaga trafiania z dystansu powyżej 600 jedn.`);
    }
  }

  if (name === 'From Downtown') {
    if (kit.isArtilleryPoke && !isTankOrBruiserBuild) {
      score += 16;
      reasons.unshift(`Daleki zasięg ${champion.name} łatwo wbija quest i zrzuca wielkie meteory`);
    } else if (!isRanged) {
      score -= 18;
    }
  }

  if (
    kit.hasDoT &&
    (dmg === 'AP' || buildId === 'ap_burn') &&
    (name === 'Infernal Conduit' ||
      name === 'Vulnerability' ||
      name === 'Erosion' ||
      name === 'Magic Missile' ||
      name === 'Phenomenal Evil')
  ) {
    score += 18;
    reasons.unshift(`Potężna synergia z obrażeniami w czasie (DoT) ${champion.name}!`);
  }

  if (
    kit.hasSpam &&
    (dmg === 'AP' || buildId === 'ad_caster_trinity' || dmg === 'Enchanter') &&
    (name === 'Eureka' ||
      name === 'Infinite Recursion' ||
      name === 'Recursion' ||
      name === 'Archmage' ||
      name === 'Master of Duality' ||
      name === 'Phenomenal Evil')
  ) {
    score += 12;
    reasons.push(`Idealne pod częste rzucanie umiejętności ${champion.name}`);
  }

  if (kit.ultDependent && prof.empowersUlt && warnings.length === 0) {
    score += 10;
    reasons.push(`Wzmacnia kluczową superumiejętność (R) ${champion.name}`);
  }

  if (isRanged && isOnHitOrCritBuild && prof.isAttackRange) {
    score += 16;
    reasons.unshift(`Dodatkowy zasięg ataku daje ogromną przewagę na ${champion.name}`);
  } else if (!isOnHitOrCritBuild && !kit.isAutoAttacker && prof.isAttackRange) {
    score -= 20;
  }

  const isAtBestUser =
    Boolean(champAlphaName && augSt && augSt.bestUserNorms.has(champAlphaName));

  // STheHero curated 173-champion Silver/Gold/Prismatic top picks check!
  const myNorm = augSt ? augSt.normName : NORM_ALNUM(name);
  const isCuratedForChamp = curatedPoolSet.has(myNorm);

  if ((isAtBestUser || isCuratedForChamp) && warnings.length === 0) {
    score += isCuratedForChamp && isAtBestUser ? 12 : 9;
    if (reasons.length === 0) {
      reasons.unshift(`Jedna z najsilniejszych kart pod mechaniki ${champion.name}`);
    }
  }

  // ===================================================================
  // PILLAR 3: PREVIOUSLY PICKED CARDS IN THIS RUN (DYNAMIC COMBOS!)
  // ===================================================================

  // 3a. Secret Bread Sandwich Set
  if (augSt && augSt.isBread && !pickedIdSet.has(augment.id)) {
    if (pickedBreadCount === 2) {
      score += 45;
      activeSynergies.unshift({
        id: 'bread_sandwich',
        label: '🍞 BREAD SANDWICH 3/3 (+250 Ult Haste!)',
        highlight: true
      });
      reasons.unshift('DOMYKA sekretny zestaw Bread Sandwich (+250 Ult Haste + 50 Basic Haste)!');
    } else if (pickedBreadCount === 1) {
      score += 20;
      activeSynergies.push({
        id: 'bread_sandwich',
        label: '🍞 Bread Sandwich (2/3)',
        highlight: true
      });
      reasons.unshift('2/3 zestawu Bread Sandwich — ogromna synergia z poprzednią kartą!');
    }
  }

  // 3b. ONLY Genuine, Mechanically Verified Combos with already-picked cards (pre-indexed!)
  if (!pickedIdSet.has(augment.id) && pickedAugs.length > 0) {
    for (const combo of PREINDEXED_COMBOS) {
      const inA = combo.aSet.has(myNorm);
      const inB = !inA && combo.bSet.has(myNorm);
      if (!inA && !inB) continue;

      const partnerNorms = inA ? combo.bNorms : combo.aNorms;
      const partnerAugs = [];
      for (const pn of partnerNorms) {
        const hit = pickedNormMap.get(pn);
        if (hit) partnerAugs.push(hit);
      }

      if (partnerAugs.length > 0) {
        score += combo.bonus;
        const partnerPl = partnerAugs.map((pa) => pa.namePl || pa.name).join(', ');
        activeSynergies.unshift({
          id: combo.label,
          label: combo.label,
          partners: partnerPl,
          why: combo.whyPl,
          highlight: true
        });
        reasons.unshift(combo.whyPl || `${combo.label} z kartą: ${partnerPl}`);
        break;
      }
    }
  }

  // 3c. Champion Top-Pick Recognition from Patch 16.24 Blitz data (only if build-compatible!)
  if (
    champion &&
    warnings.length === 0 &&
    Array.isArray(augment.blitzTopChamps) &&
    augment.blitzTopChamps.includes(Number(champion.key))
  ) {
    score += 7;
    reasons.push(`Bardzo silna na ${champion.name}`);
  }

  // 3d-3e. v0.40 Bayesian Personal Match-History Learning (m=5 prior shrinkage — zero overfitting on 1-2 games!)
  const personalAdj =
    warnings.length === 0
      ? computeBayesianPersonalDelta(personalProfile, champion, augment)
      : { delta: 0, reason: null };
  if (personalAdj.delta !== 0) {
    score += personalAdj.delta;
    if (personalAdj.reason) reasons.unshift(personalAdj.reason);
  }

  // ===================================================================
  // PILLAR 3.5: LIVE ENEMY BUILD ADAPTATION (WHAT ENEMIES ACTUALLY BUILD!)
  // ===================================================================
  const ep = ctx?.liveEnemyProfile || null;
  if (ep && warnings.length === 0) {
    const augTags = new Set((augment.tags || []).map((t) => String(t).toLowerCase()));
    const augMechTags = new Set((augment.mechanicTags || []).map((t) => String(t).toLowerCase()));
    let enemyDelta = 0;
    let enemyReason = null;

    // A. Enemy stacking HP / Tanks (live items or 2+ tanks)
    if (ep.hpTankCount >= 2 || ep.dominatingBuildKey === 'hp_tank') {
      const tankList = ep.tankNames?.length ? ` (${ep.tankNames.join(', ')})` : '';
      if (name === 'Giant Slayer') {
        enemyDelta += 12;
        enemyReason = `Wrogowie idą w HP/Tanka${tankList} — maksymalna premia obrażeń!`;
      } else if (
        ['Infernal Conduit', 'Firebrand', 'Vulnerability', 'Erosion'].includes(name) ||
        augMechTags.has('burn_dot')
      ) {
        enemyDelta += 7;
        enemyReason = `Topi wrogich tanków HP${tankList} w długich walkach!`;
      } else if (name === 'Weapon of Destiny' && dmg === 'AD') {
        enemyDelta += 6;
        enemyReason = `Szybszy BotRK przeciwko wrogim tankom HP${tankList}!`;
      }
    } else if (ep.hpTankCount === 0 && ep.squishyCount >= 4) {
      // B. Enemy team is 4-5 full squishies (zero tanks!)
      if (name === 'Giant Slayer') {
        enemyDelta -= 6;
        warnings.push('Wrogowie nie budują HP (brak tanków — mniejszy bonus % obrażeń)');
      } else if (
        ['Jeweled Gauntlet', 'Biggest Snowball Ever', 'Shadow Runner', 'Skilled Sniper'].includes(name) ||
        augMechTags.has('burst_proc')
      ) {
        enemyDelta += 6;
        enemyReason = 'Przeciwnicy idą w miękkie buildy — łatwy burst i szybkie eliminacje!';
      }
    }

    // C. Heavy Live AP Burst (e.g. AP Malphite + AP Kai'Sa + Mage!)
    if (ep.apBurstCount >= 3 || ep.dominatingBuildKey === 'ap_burst' || ep.dominatingBuildKey === 'ap_burn') {
      const apList = ep.apNames?.length ? ` (${ep.apNames.join(', ')})` : '';
      if (
        ['Can\'t Touch This', 'Courage of the Colossus', 'Goliath', 'Apex Inventor', 'Dashing', 'Spirit Link', 'Dive Bomber', 'Mystic Guard'].includes(name)
      ) {
        enemyDelta += 7;
        enemyReason = `Wrogowie idą mocno w AP${apList} — świetna przeżywalność na ich burst!`;
      }
    }

    // D. Heavy Live AD / Crit / Lethality
    if (
      ep.adCritCount + ep.lethalityCount >= 3 ||
      ep.dominatingBuildKey === 'ad_crit' ||
      ep.dominatingBuildKey === 'ad_lethality'
    ) {
      const adList = ep.adNames?.length ? ` (${ep.adNames.join(', ')})` : '';
      if (
        ['Outlaw\'s Grit', 'Shrink Ray', 'Ice Cold', 'Can\'t Touch This', 'Apex Inventor', 'Courage of the Colossus', 'Tank It Or Leave It', 'Protein Shake'].includes(name) ||
        augTags.has('armor')
      ) {
        enemyDelta += 7;
        enemyReason = `Wrogowie budują AD/Krytyk${adList} — odcina ich obrażenia w walkach!`;
      }
    }

    // E. Heavy Live Armor stacking against our AD Lethality build
    if (dmg === 'AD' && buildId === 'ad_lethality' && ep.armorStackCount >= 2) {
      if (name === 'Tooth Fairy' || name === 'Blunt Force') {
        enemyDelta -= 4;
      } else if (name === 'Erosion' || name === 'Giant Slayer' || name === 'Blade Waltz') {
        enemyDelta += 7;
        enemyReason = 'Wrogowie składają Pancerz — przebijasz ich odporności!';
      }
    }

    // F. Heavy Live Shields / Healing (only AD Serpent's Fang shreds shields; Shadowflame no longer counters shields!)
    if (ep.shieldCount >= 2 && name === 'Weapon of Destiny' && dmg === 'AD') {
      enemyDelta += 8;
      enemyReason = 'Wrogowie mają silne tarcze — szybki Kieł Węża jako 1. przedmiot!';
    }
    if (ep.healDrainCount >= 2) {
      const hList = ep.healNames?.length ? ` (${ep.healNames.join(', ')})` : '';
      if (['Shrink Ray', 'Infernal Conduit', 'Jeweled Gauntlet'].includes(name)) {
        enemyDelta += 5;
        if (!enemyReason) enemyReason = `Wrogowie mają duże leczenie${hList} — szybsze dobicie celu!`;
      }
    }

    if (enemyDelta !== 0) {
      score += Math.max(-8, Math.min(13, enemyDelta));
      if (enemyReason) reasons.unshift(enemyReason);
    }
  }

  // ===================================================================
  // PILLAR 4: PER-CHAMPION STARRED FAVORITE & REALISTIC TIER CEILING
  // ===================================================================
  if (isFavorite) {
    reasons.unshift(`Twoja ulubiona karta dla ${champion.name}`);
  }

  const fallbackReason = () => {
    const firstMt = (augment.mechanicTags || [])[0];
    if (firstMt && MECHANIC_TAG_LABELS[firstMt]) {
      return `Wspiera: ${MECHANIC_TAG_LABELS[firstMt]}`;
    }
    return `Bonus użytkowy (${augment.tier})`;
  };

  // Track genuine niche kit unlocks so niche cards (e.g. Minionmancer on Malzahar, Skilled Sniper on Lux,
  // All For You on Enchanter Seraphine, CRIMSON COBALT on SpellWeavers) aren't capped by global average bTier!
  const hasMajorNicheUnlock =
    warnings.length === 0 &&
    ((prof.requiresPets && kit.hasPets) ||
      (prof.requiresSpin && kit.hasSpin) ||
      (prof.requiresPermanentStacks && kit.hasPermanentStacks) ||
      (prof.sealsUltimate && kit.lovesBackToBasics) ||
      ((name === 'Skilled Sniper' || name === 'From Downtown') && kit.isArtilleryPoke && !isTankOrBruiserBuild) ||
      (dmg === 'Enchanter' && isTrueEnchanterAug) ||
      (name === 'Armored Impact' && (dmg === 'Tank' || buildId.includes('tank') || kit.isArmorTank)) ||
      ((name === 'BEES!!!' || name === 'Ethereal Weapon') && kit.passiveOnHit) ||
      (name === 'Spirit Bomb' && isTankOrBruiserBuild && kit.hasSelfHealOrShield) ||
      (name === 'Draw Your Sword' && (dmg === 'AD' || dmg === 'Hybrid') && kit.drawYourSwordTier === 'god') ||
      (name === 'Tooth Fairy' && kit.hasLethalityRatio) ||
      (name === 'Erosion' && (isOnHitOrCritBuild || dmg === 'AP' || kit.hasDoT)) ||
      (name === 'Firebrand' && (isOnHitOrCritBuild || canDeliverOnHitViaSpells) && enemyTankCount >= 2) ||
      (canDeliverOnHitViaSpells && prof.isOnHitPayload && !prof.isSustainedAA));

  const hasSecondaryKitUnlock =
    warnings.length === 0 &&
    ((prof.isSpellWeave && (kit.isSpellWeaver || hasOnHitItemInBuildOrInv)) ||
      (prof.requiresChannel && kit.hasChannel) ||
      (prof.isGlassCannon && kit.isArtilleryPoke && isRanged && !isTankOrBruiserBuild) ||
      (name === 'Critical Healing' && (buildId === 'adc_crit' || dmg === 'Enchanter')) ||
      (name === 'Purist - Caster' && (dmg === 'AP' || buildId === 'ad_caster_trinity')) ||
      Boolean(isAtBestUser) ||
      Boolean(isCuratedForChamp));

  // Hard cap generic weak C/D-tier cards (e.g. Brass Blast, Dive Bomber, Flash 2) so they NEVER appear as S or MUST HAVE unless starred, part of a real combo, or unlocking a specific champion mechanic!
  let maxAllowed = 99;
  if (!isFavorite && activeSynergies.length === 0) {
    let tierCap = 99;
    if (bTier === 5) tierCap = 58; // max B
    else if (bTier === 4) tierCap = 66; // max B+
    else if (bTier === 3 && warnings.length === 0) tierCap = 78; // max A+ (never MUST HAVE without combo or niche unlock)

    if (hasMajorNicheUnlock) {
      maxAllowed = Math.max(tierCap, 96);
    } else if (hasSecondaryKitUnlock) {
      maxAllowed = Math.max(tierCap, 86);
    } else {
      maxAllowed = tierCap;
    }
  }

  // Smooth diminishing-returns compression above 78 so top cards differentiate cleanly (e.g. 95 / 91 / 88 / 85)
  // instead of flattening the top 8 cards into an identical wall of "MUST 99"!
  let calibratedScore = score;
  if (calibratedScore > 78) {
    const excess = calibratedScore - 78;
    const headroom = activeSynergies.length > 0 ? 21 : 19;
    calibratedScore = 78 + (headroom * excess) / (excess + 28);
  }

  const finalScore = Math.max(15, Math.min(maxAllowed, Math.round(calibratedScore)));
  const dynamicTier = scoreToTier(finalScore);
  const isMustHave = dynamicTier === 'S+';

  const displayReasons =
    !isFavorite && finalScore < 68 && warnings.length > 0
      ? warnings
      : reasons.length > 0
      ? reasons
      : warnings.length > 0
      ? warnings
      : [fallbackReason()];

  return {
    ...augment,
    score: finalScore,
    dynamicTier,
    isMustHave,
    isFavorite,
    isAtBestUser: Boolean(isAtBestUser && warnings.length === 0),
    resolvedSynergyItems,
    reasons: displayReasons,
    warnings,
    activeSynergies,
    isPicked: pickedIdSet.has(augment.id),
    confidence: baseInfo.confidence,
    provenance: baseInfo.provenance,
    livePickRate: baseInfo.livePickRate,
    pickRateChange: baseInfo.pickRateChange,
    isRetired: baseInfo.isRetired,
    scoreBreakdown: {
      baseline: baseInfo.baselineScore,
      howlingAbyss: haAdj.delta,
      headliner: hlAdj.delta,
      personal: personalAdj.delta
    }
  };
}

export function getRankedAugments(
  champion,
  buildTemplate,
  pickedIds = [],
  liveItemIds = [],
  favoriteIds = [],
  headlinerId = null,
  enemyIds = [],
  personalProfile = null,
  liveEnemyProfile = null,
  liveMayhemMeta = null
) {
  const favSet = new Set(favoriteIds || []);
  const ctx = buildScoringContext(champion, buildTemplate, pickedIds, liveItemIds, enemyIds);
  ctx.liveEnemyProfile = liveEnemyProfile || null;
  ctx.normStats = buildRarityNormalizationStats(ALL_AUGMENTS, liveMayhemMeta || getCachedMayhemMeta());
  const rawScored = ALL_AUGMENTS.map((a) =>
    scoreAugment(
      a,
      champion,
      buildTemplate,
      pickedIds,
      liveItemIds,
      favSet,
      headlinerId,
      enemyIds,
      personalProfile,
      ctx
    )
  );
  const tiered = assignLetterTiers(rawScored);
  const TIER_ORD = { 'S+': 6, S: 5, A: 4, B: 3, C: 2, D: 1 };
  return tiered.sort(
    (a, b) =>
      (TIER_ORD[b.dynamicTier] || 0) - (TIER_ORD[a.dynamicTier] || 0) ||
      b.score - a.score ||
      Number(b.isFavorite) - Number(a.isFavorite) ||
      (AUG_STATIC_BY_ID.get(a.id)?.sortOrder ?? 0) - (AUG_STATIC_BY_ID.get(b.id)?.sortOrder ?? 0)
  );
}

const ENEMY_HEAL_ITEMS = new Set([6610, 3072, 3153, 4633, 3065, 6617, 3074, 6630, 3142]);
const ENEMY_TANK_HP_ITEMS = new Set([3084, 3083, 6665, 2502, 3068, 6664, 3119, 3121]);
const ENEMY_SHIELD_ITEMS = new Set([3053, 6692, 3040, 6673, 2504, 3121, 3190, 3222]);
const ENEMY_ARMOR_ITEMS = new Set([3075, 3143, 3110, 3068, 3026, 3047, 2502, 3742, 6665]);
const ENEMY_MR_ITEMS = new Set([2504, 3065, 4401, 3111, 3091, 3156, 3102, 6665]);

export function getCounterRecommendations(
  enemyChampionIds = [],
  buildTemplate,
  enemyItemIds = []
) {
  const enemies = enemyChampionIds.map((id) => CHAMPION_BY_ID[id]).filter(Boolean);
  if (enemies.length === 0) return [];

  const damageType = (buildTemplate && buildTemplate.damageType) || 'AD';
  const eItems = new Set((enemyItemIds || []).map(Number));
  const countEnemyItems = (set) => {
    let n = 0;
    for (const id of set) if (eItems.has(id)) n++;
    return n;
  };
  const liveHealItems = countEnemyItems(ENEMY_HEAL_ITEMS);
  const liveTankItems = countEnemyItems(ENEMY_TANK_HP_ITEMS);
  const liveShieldItems = countEnemyItems(ENEMY_SHIELD_ITEMS);
  const liveArmorItems = countEnemyItems(ENEMY_ARMOR_ITEMS);
  const liveMrItems = countEnemyItems(ENEMY_MR_ITEMS);

  const results = [];

  for (const rule of COUNTER_RULES) {
    const matchingEnemies = enemies.filter((e) => (e.threats || []).includes(rule.threat));
    const liveItemTriggered =
      (rule.id === 'anti_heal' && liveHealItems >= 2) ||
      (rule.id === 'anti_tank' && liveTankItems >= 2) ||
      (rule.id === 'anti_shield' && liveShieldItems >= 2) ||
      (rule.id === 'anti_tank' && damageType === 'AD' && liveArmorItems >= 2) ||
      (rule.id === 'anti_tank' && damageType === 'AP' && liveMrItems >= 2);

    if (matchingEnemies.length >= rule.minThreats || liveItemTriggered) {
      const itemKeys = rule.itemsByDamage[damageType];
      if (!itemKeys || itemKeys.length === 0) continue;
      const items = itemKeys.map((k) => getItem(k)).filter(Boolean);
      if (items.length === 0) continue;

      const priority =
        liveItemTriggered ||
        matchingEnemies.length >= 3 ||
        (rule.id === 'anti_heal' && matchingEnemies.length >= 2) ||
        (rule.id === 'anti_tank' && matchingEnemies.length >= 2)
          ? 'HIGH'
          : 'MEDIUM';

      const dynamicTitle =
        (rule.titleByDamage && rule.titleByDamage[damageType]) || rule.title;

      const liveNote =
        rule.id === 'anti_heal' && liveHealItems >= 2
          ? 'Wykryto przedmioty leczące u wroga na żywo!'
          : rule.id === 'anti_tank' && (liveTankItems >= 2 || liveArmorItems >= 2 || liveMrItems >= 2)
          ? 'Wrogowie składają dużo HP / odporności w tym meczu!'
          : rule.id === 'anti_shield' && liveShieldItems >= 2
          ? 'Wrogowie kupili silne przedmioty z tarczami!'
          : null;

      results.push({
        id: rule.id,
        title: dynamicTitle,
        reason: liveNote || rule.reason,
        liveDetected: Boolean(liveNote),
        priority,
        enemies: matchingEnemies.length > 0 ? matchingEnemies : enemies.slice(0, 3),
        items
      });
    }
  }

  results.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority === 'HIGH' ? -1 : 1;
    if (Boolean(b.liveDetected) !== Boolean(a.liveDetected)) return b.liveDetected ? 1 : -1;
    return b.enemies.length - a.enemies.length;
  });

  return results;
}

export function normalizePl(str) {
  return (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/0/g, 'o') // Fixes Windows OCR reading "Ooo" / "OOO" as "000" (e.g. "Eee 000 Eee 000"!)
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => i);
  for (let j = 1; j <= b.length; j++) {
    let prev = dp[0];
    dp[0] = j;
    for (let i = 1; i <= a.length; i++) {
      const tmp = dp[i];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i] = Math.min(dp[i] + 1, dp[i - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[a.length];
}

// Pre-indexed OCR table (including official Riot pl_pl names, stripped Quest prefixes, and ocrAliases) for O(1) exact/fuzzy lookup!
const PREINDEXED_AUGS = ALL_AUGMENTS.map((a) => {
  const primaryNames = [a.namePl || '', a.name || ''].filter(Boolean);
  const aliasNames = [...(a.ocrAliases || [])];
  // LoL card UI omits "Zadanie: " / "Quest: " prefix on the card title itself (e.g. "Wiedźmi Kapelusz Woogleta")!
  for (const base of primaryNames) {
    const stripped = base.replace(/^(zadanie|quest)\s*:\s*/i, '').trim();
    if (stripped && stripped !== base) aliasNames.push(stripped);
  }
  const seen = new Set();
  const cands = [];
  for (const rn of [...primaryNames, ...aliasNames]) {
    const s = normalizePl(rn);
    if (s && !seen.has(s)) {
      seen.add(s);
      cands.push({
        str: s,
        compact: s.replace(/\s+/g, ''),
        wordCount: s.split(' ').length,
        isPrimary: primaryNames.some((p) => normalizePl(p) === s)
      });
    }
  }
  return { id: a.id, cands };
});
const EXACT_OCR_MAP = new Map();
const COMPACT_OCR_MAP = new Map();
// Pass 1: primary names take absolute priority so aliases never shadow a real card title
for (const entry of PREINDEXED_AUGS) {
  for (const c of entry.cands) {
    if (!c.isPrimary) continue;
    EXACT_OCR_MAP.set(c.str, entry.id);
    if (c.compact.length >= 5) COMPACT_OCR_MAP.set(c.compact, entry.id);
  }
}
// Pass 2: aliases & stripped Quest titles fill remaining slots without overwriting primary names
for (const entry of PREINDEXED_AUGS) {
  for (const c of entry.cands) {
    if (c.isPrimary) continue;
    if (!EXACT_OCR_MAP.has(c.str)) EXACT_OCR_MAP.set(c.str, entry.id);
    if (c.compact.length >= 5 && !COMPACT_OCR_MAP.has(c.compact)) {
      COMPACT_OCR_MAP.set(c.compact, entry.id);
    }
  }
}

// Category tag-pill words that sit immediately below 1-line augment card titles in LoL UI
const OCR_TAG_PILL_WORDS = new Set([
  'obrazenia',
  'szybkosc',
  'uzytkowa',
  'wytrzymalosc',
  'obrona',
  'leczenie',
  'kontrola',
  'wsparcie',
  'damage',
  'speed',
  'utility',
  'defense',
  'healing',
  'support'
]);

function stripOcrTagPills(normStr) {
  const words = normStr.split(' ').filter(Boolean);
  if (words.length <= 1) return normStr;
  // Only strip known LoL card category tags from the tail if at least 1 real title word remains
  let end = words.length;
  while (end > 1 && OCR_TAG_PILL_WORDS.has(words[end - 1])) {
    end--;
  }
  return words.slice(0, end).join(' ');
}

export function matchAugmentFromText(rawText, rankedAugments, detectedRarity = null) {
  const rawNorm = normalizePl(rawText);
  if (rawNorm.length < 3) return null;

  const byId = new Map(rankedAugments.map((a) => [a.id, a]));
  const cleanedNorm = stripOcrTagPills(rawNorm);

  // Try exact normalized & compact lookup on BOTH cleaned (tag-pill stripped) and raw text
  for (const candidateInput of cleanedNorm !== rawNorm ? [cleanedNorm, rawNorm] : [rawNorm]) {
    const exactId = EXACT_OCR_MAP.get(candidateInput);
    if (exactId && byId.has(exactId)) {
      return { augment: byId.get(exactId), confidence: 1.0 };
    }
    const compactExact = candidateInput.replace(/\s+/g, '');
    const compactExactId = COMPACT_OCR_MAP.get(compactExact);
    if (compactExactId && byId.has(compactExactId)) {
      return { augment: byId.get(compactExactId), confidence: 0.97 };
    }
  }

  const normInput = cleanedNorm;
  const compactInput = normInput.replace(/\s+/g, '');
  let bestId = null;
  let bestScore = 0;

  for (const entry of PREINDEXED_AUGS) {
    if (!byId.has(entry.id)) continue;
    const candAug = byId.get(entry.id);
    const rarityNudge =
      detectedRarity && candAug?.tier && candAug.tier === detectedRarity ? 0.03 : 0;
    for (const c of entry.cands) {
      const cand = c.str;

      // Coverage-weighted containment: longer/fuller matches ALWAYS beat shorter substrings!
      if (normInput.includes(cand) && cand.length >= 6) {
        const coverage = cand.length / Math.max(1, normInput.length);
        if (coverage >= 0.52) {
          const sc = 0.76 + 0.19 * coverage + rarityNudge;
          if (sc > bestScore) {
            bestScore = sc;
            bestId = entry.id;
          }
        }
      } else if (cand.includes(normInput) && normInput.length >= 6) {
        const coverage = normInput.length / Math.max(1, cand.length);
        if (coverage >= 0.58) {
          const sc = 0.74 + 0.16 * coverage + rarityNudge;
          if (sc > bestScore) {
            bestScore = sc;
            bestId = entry.id;
          }
        }
      }

      // Full-string Levenshtein (NEVER truncates multi-word titles down to 1 word!)
      if (Math.abs(normInput.length - cand.length) <= 5) {
        const dist = levenshtein(normInput, cand);
        const maxLen = Math.max(normInput.length, cand.length);
        const sim = 1 - dist / maxLen + rarityNudge;
        if (sim > bestScore) {
          bestScore = sim;
          bestId = entry.id;
        }
      }

      if (compactInput.length >= 5 && Math.abs(compactInput.length - c.compact.length) <= 4) {
        const distC = levenshtein(compactInput, c.compact);
        const simC = 1 - distC / Math.max(compactInput.length, c.compact.length) + rarityNudge;
        if (simC > bestScore) {
          bestScore = simC;
          bestId = entry.id;
        }
      }
    }
  }

  if (bestId && bestScore >= 0.72 && byId.has(bestId)) {
    return { augment: byId.get(bestId), confidence: Math.min(1, bestScore) };
  }
  return null;
}

/**
 * Strict full-line matcher for Hover-Sync Tooltip OCR (`Alt+A`).
 * Unlike card-strip OCR, tooltips contain full description prose below the title,
 * so we NEVER do substring containment — we require high whole-line similarity
 * on short title-like lines (plus adjacent 2-line wrapped titles).
 */
export function matchAugmentFromTooltipLines(lines, rankedAugments) {
  if (!Array.isArray(lines) || lines.length === 0 || !Array.isArray(rankedAugments)) {
    return null;
  }

  const byId = new Map(rankedAugments.map((a) => [a.id, a]));
  const isProseLine = (raw) => {
    const s = String(raw || '').trim();
    if (s.length < 3 || s.length > 52) return true;
    if (s.endsWith('.')) return true; // No augment name ends with a period
    if (/[%+()]/.test(s)) return true; // Percentages, +stats, parenthetical formulas
    if (/\b\d{2,}\b/.test(s)) return true; // Multi-digit stat values (Flash 2 / Błysk 2 has only single digit '2')
    if (/\b(sek|pkt|obrazen|obrażeń|zdrowia|prędkości|predkosci|czasu|odnowienia|cooldown|damage|health|armor)\b/i.test(s)) {
      return true;
    }
    const words = s.split(/\s+/);
    if (words.length > 7) return true;
    return false;
  };

  // Build single-line + 2-line wrapped title candidates (top-to-bottom)
  const candidates = [];
  for (let i = 0; i < Math.min(lines.length, 16); i++) {
    const raw = String(lines[i] || '').trim();
    if (!isProseLine(raw)) {
      candidates.push({ raw, lineIdx: i });
    }
    if (i + 1 < Math.min(lines.length, 16)) {
      const nextRaw = String(lines[i + 1] || '').trim();
      const joined = `${raw} ${nextRaw}`.trim();
      if (!isProseLine(raw) && !isProseLine(nextRaw) && joined.length <= 52 && joined.split(/\s+/).length <= 7) {
        candidates.push({ raw: joined, lineIdx: i });
      }
    }
  }

  let best = null;
  for (const { raw, lineIdx } of candidates) {
    const norm = normalizePl(raw);
    if (norm.length < 3) continue;
    const compact = norm.replace(/\s+/g, '');

    let id = null;
    let score = 0;

    const exactId = EXACT_OCR_MAP.get(norm);
    if (exactId && byId.has(exactId)) {
      id = exactId;
      score = 1.0;
    } else if (compact.length >= 5 && COMPACT_OCR_MAP.has(compact)) {
      const cid = COMPACT_OCR_MAP.get(compact);
      if (byId.has(cid)) {
        id = cid;
        score = 0.97;
      }
    } else {
      for (const entry of PREINDEXED_AUGS) {
        if (!byId.has(entry.id)) continue;
        for (const c of entry.cands) {
          const cand = c.str;
          if (cand.length <= 6) {
            if (Math.abs(norm.length - cand.length) <= 1) {
              const d = levenshtein(norm, cand);
              const sim = 1 - d / Math.max(norm.length, cand.length);
              if (d <= 1 && sim >= 0.84 && sim > score) {
                score = sim;
                id = entry.id;
              }
            }
            continue;
          }
          if (Math.abs(norm.length - cand.length) <= 3) {
            const d = levenshtein(norm, cand);
            const sim = 1 - d / Math.max(norm.length, cand.length);
            if (sim >= 0.84 && sim > score) {
              score = sim;
              id = entry.id;
            }
          }
          if (compact.length >= 6 && Math.abs(compact.length - c.compact.length) <= 2) {
            const dc = levenshtein(compact, c.compact);
            const simC = 1 - dc / Math.max(compact.length, c.compact.length);
            if (simC >= 0.86 && simC > score) {
              score = simC;
              id = entry.id;
            }
          }
        }
      }
    }

    if (id && score >= 0.84) {
      // Slightly prefer lines closer to the top of the tooltip when scores are equal
      const rankScore = score + (lineIdx <= 2 ? 0.015 : 0);
      if (!best || rankScore > best.rankScore) {
        best = { augment: byId.get(id), confidence: score, matchedLine: raw, rankScore };
      }
    }
  }

  return best ? { augment: best.augment, confidence: best.confidence, matchedLine: best.matchedLine } : null;
}

/**
 * Dynamically adapts recommended items based on augments picked during this match!
 * Returns sorted list of { item, augmentId, augmentName, augmentIcon, reason, priority }
 * for instant display in GRA, Build & Mechanics, Overlay HUD, and Riot ZESTAWY export.
 */
export function getAugmentAdaptedItems(champion, selectedBuild, pickedAugmentIds = []) {
  if (!champion || !selectedBuild || !Array.isArray(pickedAugmentIds) || pickedAugmentIds.length === 0) {
    return [];
  }

  const dmg = selectedBuild.damageType || 'AP';
  const buildId = selectedBuild.id || '';
  const kit = champion.kit || {};
  const isBruiser = buildId.includes('bruiser');
  const isLethality = buildId.includes('lethality') || buildId.includes('assassin');

  const recsByKey = new Map();
  const addRec = (itemKey, aug, reason, priority = 70) => {
    const item = getItem(itemKey);
    if (!item || !item.id) return;
    const augName = aug.namePl || aug.name;
    const prev = recsByKey.get(item.key);
    if (prev) {
      if (priority > prev.priority) {
        prev.priority = priority;
        prev.reason = reason;
        prev.augmentName = augName;
        prev.augmentIcon = aug.icon || prev.augmentIcon;
      }
      if (!prev.augmentNames.includes(augName)) {
        prev.augmentNames.push(augName);
      }
      return;
    }
    recsByKey.set(item.key, {
      item,
      augmentId: aug.id,
      augmentName: augName,
      augmentNames: [augName],
      augmentIcon: aug.icon || null,
      reason,
      priority
    });
  };

  for (const augId of pickedAugmentIds) {
    const aug = AUGMENT_BY_ID[augId];
    if (!aug) continue;
    const name = aug.name;

    // 1. Direct Quest & Upgrade Item Requirements (highest priority = 100)
    if (name === 'Quest: Steel Your Heart') {
      addRec('heartsteel', aug, 'Zadanie wymaga Stalowego Serca — kup jako 1. przedmiot!', 100);
    } else if (name === "Quest: Wooglet's Witchcap") {
      addRec('rabadon_s_deathcap', aug, 'Składnik zadania na Wiedźmi Kapelusz Woogleta!', 100);
      addRec('zhonya_s_hourglass', aug, 'Składnik zadania na Wiedźmi Kapelusz Woogleta!', 99);
    } else if (name === "Quest: Icathia's Fall") {
      addRec('sunfire_aegis', aug, 'Składnik zadania Upadek Icathii!', 100);
      addRec('hollow_radiance', aug, 'Składnik zadania Upadek Icathii!', 99);
    } else if (name === 'Upgrade Collector') {
      addRec('the_collector', aug, 'Karta potężnie ulepsza Kolekcjonera!', 100);
    } else if (name === 'Upgrade Infinity Edge' || name === 'Upgrade: Infinity Edge') {
      addRec('infinity_edge', aug, 'Karta bezpośrednio ulepsza Ostrze Nieskończoności!', 100);
    } else if (name === "Upgrade Zhonya's") {
      addRec('zhonya_s_hourglass', aug, 'Karta ulepsza Klepsydrę Zhonyi!', 100);
    } else if (name === 'Upgrade Stormsurge') {
      addRec('stormsurge', aug, 'Karta ulepsza Przepływ Burzy!', 100);
    } else if (name === 'Upgrade Sundered Sky') {
      addRec('sundered_sky', aug, 'Karta ulepsza Rozdarte Niebo!', 100);
    } else if (name === "Upgrade Death's Dance") {
      addRec('death_s_dance', aug, 'Karta ulepsza Taniec Śmierci!', 100);
    } else if (name === 'Upgrade Sword of Blossoming Dawn') {
      addRec('sword_of_blossoming_dawn', aug, 'Karta ulepsza Miecz Kwitnącego Świtu!', 100);
    } else if (name === "Upgrade Mikael's") {
      addRec('mikael_s_blessing', aug, 'Karta ulepsza Błogosławieństwo Mikaela!', 100);
    } else if (name === 'Upgrade Immolate') {
      addRec(dmg === 'AP' ? 'hollow_radiance' : 'sunfire_aegis', aug, 'Karta potężnie wzmacnia pasywkę Pożogi!', 98);
    } else if (name === 'Upgrade Sheen') {
      const sheenKey =
        dmg === 'AP' || dmg === 'Enchanter'
          ? 'lich_bane'
          : dmg === 'Tank'
          ? 'iceborn_gauntlet'
          : 'trinity_force';
      addRec(sheenKey, aug, 'Karta ulepsza efekt Blasku — kup przedmiot z Blaskiem!', 98);
    } else if (name === 'Upgrade Ravenous Hydra' || name === 'Ultra Hydra') {
      const hydraKey =
        dmg === 'Tank'
          ? 'titanic_hydra'
          : isLethality
          ? 'profane_hydra'
          : 'ravenous_hydra';
      addRec(hydraKey, aug, 'Karta ulepsza pasywkę i statystyki Hydry!', 98);
    }

    // 2. Weapon of Destiny (Broń Przeznaczenia) — exact class-optimal 1st Legendary Rush Items!
    // Mage: Shadowflame | ADC: BotRK (+ Bloodthirster) | AD Assassin: Serpent's Fang
    // Bruiser: Endless Hunger (+ Hextech Gunblade) | Tank: Heartsteel | Support: Dawncore
    if (name === 'Weapon of Destiny') {
      const isHybridApBruiser =
        isBruiser &&
        (dmg === 'AP' ||
          ['Jax', 'Kayle', 'Mordekaiser', 'Gwen', 'Sylas', 'Volibear', 'Shyvana', 'Udyr'].includes(
            champion?.id
          ));
      if (dmg === 'Enchanter') {
        addRec('dawncore', aug, 'Broń Przeznaczenia (Support) — Rdzeń Świtu to najlepszy 1. legendarny przedmiot!', 92);
      } else if (dmg === 'Tank') {
        addRec('heartsteel', aug, 'Broń Przeznaczenia (Tank) — Stalowe Serce skaluje się najlepiej z +200g/udział!', 92);
      } else if (isHybridApBruiser) {
        addRec('hextech_gunblade', aug, 'Broń Przeznaczenia (Bruiser/Hybrid) — Miecz-Pistolet Hextech daje ogromne AP+AD+Omnivamp!', 92);
        addRec('endless_hunger', aug, 'Alternatywa Bruiser pod Broń Przeznaczenia: Nienasycony Głód.', 78);
      } else if (dmg === 'AP') {
        addRec('shadowflame', aug, 'Broń Przeznaczenia (Mag) — Płomień Cienia (Shadowflame) daje największy zysk statystyk!', 92);
      } else if (isLethality) {
        addRec('serpent_s_fang', aug, 'Broń Przeznaczenia (Asasyn AD) — Kieł Węża daje błyskawiczny 1. spike i przebija tarcze!', 92);
      } else if (isBruiser) {
        addRec('endless_hunger', aug, 'Broń Przeznaczenia (Bruiser) — Nienasycony Głód to topowy 1. legendarny item!', 92);
        addRec('hextech_gunblade', aug, 'Opcja hybrydowa Bruiser pod Broń Przeznaczenia: Miecz-Pistolet Hextech.', 78);
      } else {
        addRec('blade_of_the_ruined_king', aug, 'Broń Przeznaczenia (ADC) — Ostrze Zniszczonego Króla to #1 rush!', 92);
        addRec('bloodthirster', aug, 'Alternatywa ADC pod Broń Przeznaczenia: Krwiopijec (ogromny AD + tarcza).', 78);
      }
    }

    // 3. Critical Healing — unlocks Rite of Ruin / Spirit Visage / Bloodthirster!
    if (name === 'Critical Healing') {
      if (dmg === 'Enchanter' || dmg === 'AP') {
        addRec('rite_of_ruin', aug, 'Rytuał Ruiny daje szansę na kryt + tarcze z Leczeniem Krytycznym!', 86);
        if (dmg === 'Enchanter') {
          addRec('moonstone_renewer', aug, 'Odbicia Odnowienia Kamienia Księżycowego trafiają krytycznie!', 80);
        }
      } else if (dmg === 'Tank' || isBruiser) {
        addRec('spirit_visage', aug, 'Oblicze Ducha mnoży krytyczne leczenie i tarcze o +25%!', 85);
        addRec('unending_despair', aug, 'Ciągłe leczenie z Niekończącej się Rozpaczy może krytować!', 81);
      } else {
        addRec('bloodthirster', aug, 'Krwiopijec + Leczenie Krytyczne zapewnia ogromny sustain!', 84);
      }
    }

    // 4. Giant HP Scaling (Tank Engine / Goliath)
    if (name === 'Tank Engine' || name === 'Goliath') {
      if (dmg === 'Tank' || isBruiser) {
        addRec('heartsteel', aug, 'Stalowe Serce skaluje się wykładniczo z Twoją pulą HP!', 86);
        addRec(
          dmg === 'AD' ? 'overlord_s_bloodmail' : 'riftmaker',
          aug,
          'Zamienia gigantyczne bonusowe HP w czyste obrażenia!',
          78
        );
      } else if (dmg === 'AP' && name === 'Goliath') {
        addRec('riftmaker', aug, 'Bonusowe HP i AP z Goliata świetnie wzmacnia Szczelinotwórcę!', 78);
        addRec('liandry_s_torment', aug, 'Bonusowe HP + obrażenia % HP z Goliata!', 74);
      }
    }

    // 5. Vulnerability — DoT & Item Damage Crits!
    if (name === 'Vulnerability') {
      if (dmg === 'AP' || dmg === 'Enchanter') {
        addRec('liandry_s_torment', aug, 'Podpalenie Liandry’s trafia krytycznie z Wrażliwością!', 84);
        addRec('blackfire_torch', aug, 'Podpalenie Pochodni Mrocznego Ognia trafia krytycznie!', 80);
      } else if (dmg === 'Tank') {
        addRec('unending_despair', aug, 'Pasywka Niekończącej się Rozpaczy trafia krytycznie!', 82);
        addRec('sunfire_aegis', aug, 'Aura Pożogi trafia krytycznie z Wrażliwością!', 76);
      } else {
        addRec('blade_of_the_ruined_king', aug, 'Obrażenia % HP z BotRK trafiają krytycznie!', 84);
        if (buildId.includes('adc')) {
          addRec('runaan_s_hurricane', aug, 'Pociski Huraganu nakładają krytyczne efekty przedmiotów!', 76);
        }
      }
    }

    // 6. Ethereal Weapon & BEES!!! — Spell-triggered On-Hit procs!
    if (name === 'Ethereal Weapon' || name === 'BEES!!!') {
      if (dmg === 'AP' || dmg === 'Enchanter') {
        addRec('lich_bane', aug, 'Umiejętności / pszczoły odpalają efekt Zmory Licza!', 82);
        addRec('nashor_s_tooth', aug, 'Ząb Nashora dodaje silny efekt On-Hit na każde trafienie!', 76);
      } else if (dmg === 'Tank') {
        addRec('iceborn_gauntlet', aug, 'Umiejętności / pszczoły aktywują obszarowe spowolnienie Blasku!', 80);
        addRec('titanic_hydra', aug, 'Aktywuje obszarowy efekt On-Hit Hydry skalujący się z HP!', 76);
      } else {
        addRec('blade_of_the_ruined_king', aug, 'Umiejętności / pszczoły nakładają % HP On-Hit z BotRK!', 82);
        addRec('wit_s_end', aug, 'Dodatkowe magiczne obrażenia On-Hit i MR!', 74);
      }
    }

    // 7. Jeweled Gauntlet / Jeweled Bracelet — Spell Crit amplification!
    if (name === 'Jeweled Gauntlet' || name === 'Jeweled Bracelet') {
      if (dmg === 'AP' || dmg === 'Enchanter') {
        addRec('shadowflame', aug, 'Płomień Cienia wzmacnia krytyczne obrażenia umiejętności!', 80);
        addRec('rite_of_ruin', aug, '+Szansa na kryt + AP — idealne pod Brylantową Rękawicę!', 78);
      } else if (dmg === 'AD' || dmg === 'Hybrid') {
        addRec('infinity_edge', aug, 'Ostrze Nieskończoności potężnie zwiększa obrażenia krytów ze skilli!', 82);
        addRec('the_collector', aug, '+25% Kryta + egzekucja pod krytyczne zaklęcia!', 76);
      }
    }

    // 8. Apex Inventor — 300 Item Haste (4x faster item cooldowns!)
    if (name === 'Apex Inventor') {
      if (dmg === 'Tank') {
        addRec('heartsteel', aug, '300 Item Haste skraca CD Stalowego Serca 4-krotnie!', 86);
        addRec('unending_despair', aug, '300 Item Haste odpala Niekończącą się Rozpacz niemal bez przerwy!', 85);
      } else if (dmg === 'AP') {
        addRec('luden_s_echo', aug, '300 Item Haste błyskawicznie ładuje pociski Echa Luden!', 80);
        addRec('zhonya_s_hourglass', aug, '300 Item Haste daje Klepsydrę Zhonyi w każdej walce!', 78);
      } else if (dmg === 'Enchanter') {
        addRec('redemption', aug, '300 Item Haste skraca CD Odkupienia 4-krotnie!', 82);
        addRec('locket_of_the_iron_solari', aug, '300 Item Haste daje tarcze Naszyjnika w każdym starciu!', 78);
      } else {
        addRec('sundered_sky', aug, '300 Item Haste skraca CD krytycznego leczenia Rozdartego Nieba!', 84);
        addRec('eclipse', aug, '300 Item Haste odpala tarczę i % HP Zaćmienia co chwilę!', 80);
      }
    }

    // 9. Spirit Bomb / Wee Woo Wee Woo / Protein Shake
    if (name === 'Spirit Bomb' || name === 'Wee Woo Wee Woo' || name === 'Protein Shake') {
      if (dmg === 'Tank' || isBruiser) {
        addRec('unending_despair', aug, 'Ciągłe samoleczenie napędza synergię Twojej karty!', 80);
        addRec('spirit_visage', aug, 'Oblicze Ducha wzmacnia wszystkie tarcze i leczenie z karty!', 78);
      } else if (dmg === 'Enchanter') {
        addRec('moonstone_renewer', aug, 'Maksymalizuje wartość leczenia i tarcz z karty!', 80);
        addRec('echoes_of_helia', aug, 'Błyskawiczne leczenie + obrażenia w walkach drużynowych!', 76);
      }
    }

    // 10. Mana-Scaling Cards (No Mana No Problem / Overflow / Mind to Matter / Double Time)
    if (
      kit.hasMana !== false &&
      (name === 'No Mana, No Problem' ||
        name === 'Overflow' ||
        name === 'Mind to Matter' ||
        name === 'Double Time')
    ) {
      if (dmg === 'AP' || dmg === 'Enchanter') {
        addRec('archangel_s_staff', aug, 'Kostur Archanioła maksymalizuje skalowanie z maksymalnej Many!', 80);
        addRec('rod_of_ages', aug, 'Dodatkowa Mana, AP i HP skalujące się z kartą!', 74);
      } else if (dmg === 'Tank') {
        addRec('winter_s_approach', aug, 'Zamienia dodatkową Manę w ogromne HP i tarcze Fimbulwinter!', 82);
        addRec('frozen_heart', aug, 'Mana + 75 Pancerza + aura spowolnienia ataku!', 74);
      } else {
        addRec('manamune', aug, 'Zamienia Twoją Manę w ogromne bonusowe AD (Muramana)!', 82);
      }
    }

    // 11. Erosion / Infernal Conduit / Forged By The Master
    if (name === 'Erosion' || name === 'Infernal Conduit') {
      if (dmg === 'AP' || dmg === 'Enchanter') {
        addRec('liandry_s_torment', aug, 'Podpalenie błyskawicznie nakłada stosy i redukuje odporności / CD!', 80);
        addRec('blackfire_torch', aug, 'Podwójne podpalenie pod Erozję / Piekielnego Przewodnika!', 78);
      } else if (dmg === 'AD' || dmg === 'Hybrid') {
        addRec('blade_of_the_ruined_king', aug, 'Szybkie trafienia błyskawicznie zbijają odporności wroga!', 76);
      }
    }

    if (name === 'Forged By The Master') {
      if (dmg === 'AP') {
        addRec('liandry_s_torment', aug, '+45% obrażeń pasywek przedmiotów (Liandry’s)!', 82);
        addRec('malignance', aug, '+45% obrażeń strefy Złowrogości!', 76);
      } else if (dmg === 'Tank') {
        addRec('unending_despair', aug, '+45% obrażeń pasywki Niekończącej się Rozpaczy!', 82);
        addRec('heartsteel', aug, '+45% obrażeń detonacji Stalowego Serca!', 80);
      } else {
        addRec('blade_of_the_ruined_king', aug, '+45% obrażeń % HP z BotRK!', 82);
        addRec('kraken_slayer', aug, '+45% obrażeń co trzeciego ataku z Pogromcy Krakenów!', 76);
      }
    }

    // 12. Draw Your Sword — unlocks full MELEE values on Death's Dance & Sterak's!
    if (name === 'Draw Your Sword' && (dmg === 'AD' || dmg === 'Hybrid')) {
      addRec('death_s_dance', aug, 'Jako postać melee zyskujesz pełną redukcję 30% na Tańcu Śmierci!', 80);
      addRec('sterak_s_gage', aug, 'Ogromna tarcza i nieustępliwość w walce w zwarciu!', 75);
    }
  }

  return Array.from(recsByKey.values())
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 5);
}

/**
 * Builds ALL popular distinct builds for this champion as separate Riot Item Set files
 * (`!mayhem-0.json`, `!mayhem-1.json`, `!mayhem-2.json`...) so ALL popular builds
 * show up as separate selectable builds in LoL Shop -> "ZESTAWY"!
 */
export function buildAllRiotItemSets(
  champion,
  selectedBuild,
  enemyIds = [],
  pickedAugmentIds = [],
  customBuildsMap = null
) {
  const { preferred } = getBuildsForChampion(champion, customBuildsMap);
  const ordered = [
    selectedBuild,
    ...preferred.filter((b) => b.id !== selectedBuild.id)
  ].slice(0, 4);

  return ordered.map((b, idx) => {
    const single = buildRiotItemSet(champion, b, enemyIds, pickedAugmentIds);
    return {
      title: `[#${idx + 1}] ${champion.name} — ${b.name}`,
      blocks: single.blocks
    };
  });
}

/**
 * Exports a single Build Tab + Augment-Adapted Items + Enemy Counters into LoL Shop -> "ZESTAWY".
 */
export function buildRiotItemSet(
  champion,
  selectedBuild,
  enemyIds = [],
  pickedAugmentIds = []
) {
  const toEntries = (keys) => {
    const seen = new Set();
    const out = [];
    for (const k of keys || []) {
      const it = getItem(k);
      if (it && it.id && !seen.has(it.id)) {
        seen.add(it.id);
        out.push({ id: String(it.id), count: 1 });
      }
    }
    return out;
  };

  const blocks = [];
  const adapted = getAugmentAdaptedItems(champion, selectedBuild, pickedAugmentIds);
  if (adapted.length > 0) {
    blocks.push({
      type: `★ Pod Twoje Karty (${adapted.map((r) => r.augmentName).slice(0, 2).join(', ')})`,
      items: adapted.map((r) => ({ id: String(r.item.id), count: 1 }))
    });
  }

  const starter = toEntries(selectedBuild.starter);
  if (starter.length) {
    blocks.push({ type: 'Start (ARAM)', items: starter });
  }

  const core = toEntries(selectedBuild.core);
  if (core.length) {
    blocks.push({ type: `Core Build: ${selectedBuild.name}`, items: core });
  }

  const boots = toEntries(selectedBuild.boots);
  if (boots.length) {
    blocks.push({ type: 'Buty (po 1. przedmiocie)', items: boots });
  }

  const counters = getCounterRecommendations(enemyIds, selectedBuild);
  if (counters.length > 0) {
    for (const c of counters.slice(0, 3)) {
      const enemyNames = c.enemies.map((e) => e.name).slice(0, 3).join(', ');
      const cItems = c.items.map((it) => ({ id: String(it.id), count: 1 }));
      if (cItems.length) {
        blocks.push({
          type: `Kontra: ${c.title} (vs ${enemyNames})`,
          items: cItems
        });
      }
    }
  }

  const situational = toEntries(selectedBuild.situational);
  if (situational.length) {
    blocks.push({ type: `Sytuacyjne`, items: situational });
  }

  return {
    title: `Mayhem: ${champion.name} — ${selectedBuild.name}`,
    blocks
  };
}
