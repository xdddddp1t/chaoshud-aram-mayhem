/**
 * Lightweight JS adapter & catalog hydration for ChaosHub (`v0.60.0`).
 * Core scoring, Empirical Bayes normalization, anti-trap rules, strict synergies
 * (champion passive or card-to-card only), EV reroll and OCR matching live in Rust
 * (`src-tauri/src/card_engine/`).
 */
import augmentsData from '../data/augments.json';
import championsData from '../data/champions.json';
import itemsData from '../data/items.json';
import combosData from '../data/combos.json';
import { getChampionIconUrl } from '../utils/ddragon';
import { rustBridge } from '../bridge';

// v0.61.0: Lazy-load mayhemItems22.json after first paint so startup JS bundle & parse stay fast
let mayhemItems22 = {};
if (typeof window !== 'undefined') {
  setTimeout(() => {
    import('../data/mayhemItems22.json')
      .then((m) => { mayhemItems22 = m?.default || m || {}; })
      .catch(() => {});
  }, 600);
}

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
    out[id] = { ...tpl, augmentTags: tpl.augmentTags || tpl.augmentWeights };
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
    const championBuilds = Array.isArray(ch.championBuilds)
      ? ch.championBuilds.map((cb) => {
          const merged = { ...(templates[cb.id] || {}), ...cb };
          merged.augmentTags = cb.augmentTags || merged.augmentWeights;
          return merged;
        })
      : (ch.builds || [])
          .map((bid) => {
            const base = templates[bid];
            if (!base) return null;
            const ov = ch.buildOverrides?.[bid];
            if (!ov) return base;
            const merged = { ...base, ...ov };
            merged.augmentTags = ov.augmentTags || merged.augmentWeights;
            return merged;
          })
          .filter(Boolean);
    return { ...ch, icon, kit, aramModifiers, mechanicTags: ch.mechanicTags || [], championBuilds };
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

const CORE_TO_STARTER_COMPONENT = {
  luden_s_echo: 'lost_chapter',
  luden_s_companion: 'lost_chapter',
  blackfire_torch: 'lost_chapter',
  malignance: 'lost_chapter',
  archangel_s_staff: 'lost_chapter',
  seraph_s_embrace: 'lost_chapter',
  liandry_s_torment: 'fated_ashes',
  riftmaker: 'haunting_guise',
  bloodletter_s_curse: 'haunting_guise',
  rod_of_ages: 'catalyst_of_aeons',
  stormsurge: 'lost_chapter',
  shadowflame: 'haunting_guise',
  lich_bane: 'sheen',
  nashor_s_tooth: 'recurve_bow',
  hextech_rocketbelt: 'haunting_guise',
  hextech_gunblade: 'haunting_guise',
  hubris: 'serrated_dirk',
  youmuu_s_ghostblade: 'serrated_dirk',
  opportunity: 'serrated_dirk',
  voltaic_cyclosword: 'serrated_dirk',
  serpent_s_fang: 'serrated_dirk',
  edge_of_night: 'serrated_dirk',
  axiom_arc: 'serrated_dirk',
  the_collector: 'serrated_dirk',
  profane_hydra: 'tiamat',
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
  yun_tal_wildarrows: 'noonquiver',
  kraken_slayer: 'noonquiver',
  statikk_shiv: 'noonquiver',
  stormrazor: 'noonquiver',
  essence_reaver: 'sheen',
  blade_of_the_ruined_king: 'recurve_bow',
  guinsoo_s_rageblade: 'recurve_bow',
  terminus: 'recurve_bow',
  wit_s_end: 'recurve_bow',
  sunfire_aegis: 'bami_s_cinder',
  hollow_radiance: 'bami_s_cinder',
  heartsteel: 'bami_s_cinder',
  unending_despair: 'bami_s_cinder',
  iceborn_gauntlet: 'sheen',
  fimbulwinter: 'catalyst_of_aeons',
  warmog_s_armor: 'bami_s_cinder',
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
  if (coreFirstKey && CORE_TO_STARTER_COMPONENT[coreFirstKey] && ITEMS_MAP[CORE_TO_STARTER_COMPONENT[coreFirstKey]]) {
    return CORE_TO_STARTER_COMPONENT[coreFirstKey];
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
  if (rawStarter.length > 0) return { ...build, starter: rawStarter };
  const comp = getFirstBuyComponentKey((build.core || [])[0] || '', build.id || build.damageType || '');
  return { ...build, starter: comp && ITEMS_MAP[comp] ? [comp] : [] };
}

const AUGMENT_BY_ID = Object.fromEntries(ALL_AUGMENTS.map((a) => [a.id, a]));
const CHAMPION_BY_ID = Object.fromEntries(ALL_CHAMPIONS.map((c) => [c.id, c]));
const CHAMPION_BY_KEY = Object.fromEntries(ALL_CHAMPIONS.map((c) => [c.key, c]));
const ITEM_BY_NUM_ID = Object.fromEntries(Object.values(ITEMS_MAP).map((it) => [String(it.id), it]));

export function getItemByNumericId(numId) {
  const key = String(numId);
  if (ITEM_BY_NUM_ID[key]) return ITEM_BY_NUM_ID[key];
  if (mayhemItems22[key]) return mayhemItems22[key];
  const n = Number(numId);
  if (Number.isFinite(n) && n >= 220000 && n < 230000) return ITEM_BY_NUM_ID[String(n - 220000)] || null;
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
  item_haste: 'Item Haste',
  move_speed: 'Mobilność / MS'
};

const CHAMPION_NAME_MAP = new Map();
for (const c of ALL_CHAMPIONS) {
  for (const k of [c.id, c.name, c.namePl || '', c.id === 'MonkeyKing' ? 'Wukong' : '', c.id === 'Renata' ? 'Renata Glasc' : '']) {
    const nk = (k || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (nk) CHAMPION_NAME_MAP.set(nk, c);
  }
}

export function getChampionById(id) { return CHAMPION_BY_ID[id] || ALL_CHAMPIONS[0]; }
export function getChampionByKey(key) { return CHAMPION_BY_KEY[Number(key)] || null; }
export function findChampionByName(name) {
  if (!name) return null;
  return CHAMPION_NAME_MAP.get(name.toLowerCase().replace(/[^a-z0-9]/g, '')) || null;
}
export function getItem(key) { return ITEMS_MAP[key] || ITEM_BY_NUM_ID[String(key)] || null; }

export function getBuildsForChampion(champion, customBuildsMap = null) {
  if (!champion) return { preferred: Object.values(BUILD_TEMPLATES).map(sanitizeBuildStarters), others: [] };
  const userList = Array.isArray(customBuildsMap?.[champion.id])
    ? customBuildsMap[champion.id].map((b) => sanitizeBuildStarters({ ...b, isCustom: true }))
    : [];
  const basePreferred = (
    champion.championBuilds?.length > 0
      ? champion.championBuilds
      : (champion.builds || []).map((bid) => BUILD_TEMPLATES[bid]).filter(Boolean)
  ).map(sanitizeBuildStarters);
  const customIds = new Set(userList.map((b) => b.id));
  const preferred = [...userList, ...basePreferred.filter((b) => !customIds.has(b.id))];
  const usedIds = new Set(preferred.map((b) => b.id));
  const others = Object.values(BUILD_TEMPLATES).filter((b) => !usedIds.has(b.id)).map(sanitizeBuildStarters);
  return { preferred, others };
}

export function resolveSelectedBuild(champion, buildId, customBuildsMap = null) {
  const { preferred, others } = getBuildsForChampion(champion, customBuildsMap);
  return preferred.find((b) => b.id === buildId) || others.find((b) => b.id === buildId) || preferred[0] || sanitizeBuildStarters(Object.values(BUILD_TEMPLATES)[0]);
}

export function scoreToTier(score) {
  if (score >= 84) return 'S+';
  if (score >= 72) return 'S';
  if (score >= 60) return 'A';
  if (score >= 48) return 'B';
  if (score >= 36) return 'C';
  return 'D';
}

export function assignLetterTiers(list) {
  return list.map((a) => ({ ...a, dynamicTier: a.letterTier || scoreToTier(a.score) }));
}

// Rust ranking cache: when running inside Tauri, `rankAugmentsAsyncRs` populates this cache
// from `src-tauri/src/card_engine/scoring.rs` so UI gets native Rust scores with zero duplication.
const RUST_RANK_CACHE = new Map();
const RUST_RANK_LISTENERS = new Set();

export function subscribeRustRankCache(listener) {
  if (typeof listener !== 'function') return () => {};
  RUST_RANK_LISTENERS.add(listener);
  return () => RUST_RANK_LISTENERS.delete(listener);
}

function makeRustRankKey(req) {
  const ls = req?.liveStats || null;
  const lsKey = ls
    ? `${ls.healShieldPower || 0}:${Math.round((ls.abilityPower || 0) / 25)}:${Math.round((ls.attackDamage || 0) / 25)}:${Math.round((ls.maxHealth || 0) / 200)}:${Math.round(((ls.armor || 0) + (ls.magicResist || 0)) / 30)}:${Math.round((ls.abilityHaste || 0) / 15)}:${Math.round((ls.critChance || 0) / 10)}`
    : '';
  return `${req.championId}|${req.buildId}|${(req.pickedIds || []).join(',')}|${(req.enemyIds || []).join(',')}|${req.stage || 1}|${(req.playerItemIds || []).join(',')}|${(req.enemyItemIds || []).join(',')}|${lsKey}`;
}

export async function rankAugmentsAsyncRs(req) {
  if (!rustBridge.isDesktop || !req?.championId) return null;
  const key = makeRustRankKey(req);
  const res = await rustBridge.rankAugmentsRs(req).catch(() => null);
  if (Array.isArray(res) && res.length > 0) {
    RUST_RANK_CACHE.set(key, res);
    if (RUST_RANK_CACHE.size > 32) RUST_RANK_CACHE.delete(RUST_RANK_CACHE.keys().next().value);
    for (const fn of RUST_RANK_LISTENERS) {
      try { fn(key); } catch (_) {}
    }
    return res;
  }
  return null;
}

const MANALESS_SET = new Set([
  'Aatrox','Akali','Ambessa','Belveth','Briar','DrMundo','Garen','Gnar','Katarina','Kennen',
  'Kled','LeeSin','Mordekaiser','RekSai','Renekton','Rengar','Riven','Rumble','Sett','Shen',
  'Shyvana','Tryndamere','Viego','Vladimir','Yasuo','Yone','Zac','Zed'
]);

/**
 * Hydrates Rust `RankedAugmentScore` entries (or lightweight synchronous fallback for browser/first-frame)
 * with full augment metadata for React components.
 * Passes live player items, enemy live builds, and live stats directly to the native Rust v0.70.0 engine.
 */
export function getRankedAugments(
  champion,
  selectedBuild,
  pickedAugmentIds = [],
  playerItemIds = [],
  favoriteIds = [],
  enemyIds = [],
  personalProfile = null,
  liveEnemyProfile = null,
  _liveMayhemMeta = null,
  liveMatchExtras = null
) {
  const ch = champion || ALL_CHAMPIONS[0];
  const build = selectedBuild || resolveSelectedBuild(ch, '');
  const stage = Math.min(4, Math.max(1, (pickedAugmentIds?.length || 0) + 1));
  const cleanPlayerItems = (playerItemIds || []).map(Number).filter((n) => n > 0 && n !== 2052);
  const cleanEnemyItems = (liveMatchExtras?.enemyItemIds || []).map(Number).filter((n) => n > 0 && n !== 2052);
  const liveStats = liveMatchExtras?.liveStats || null;
  const allyIds = liveMatchExtras?.allyIds || [];

  const reqPayload = {
    championId: ch.id,
    buildId: build.id,
    pickedIds: pickedAugmentIds || [],
    favoriteIds: favoriteIds || [],
    enemyIds: enemyIds || [],
    enemyContext: liveEnemyProfile || null,
    stage,
    playerItemIds: cleanPlayerItems,
    enemyItemIds: cleanEnemyItems,
    liveStats,
    allyIds
  };
  const cacheKey = makeRustRankKey(reqPayload);
  const favSet = new Set(favoriteIds || []);
  const pickedSet = new Set(pickedAugmentIds || []);

  // Trigger background Rust refresh if cache miss on desktop
  if (rustBridge.isDesktop && !RUST_RANK_CACHE.has(cacheKey)) {
    const champPers = {};
    const rawChAugs = personalProfile?.byChampion?.[ch.id]?.augments || {};
    for (const [aid, st] of Object.entries(rawChAugs)) {
      champPers[aid] = { ratedGames: st.ratedGames || 0, wins: st.wins || 0 };
    }
    const globPers = {};
    for (const [aid, st] of Object.entries(personalProfile?.globalAugments || {})) {
      globPers[aid] = { ratedGames: st.ratedGames || 0, wins: st.wins || 0 };
    }
    rankAugmentsAsyncRs({
      ...reqPayload,
      personalChampAugments: champPers,
      personalGlobalAugments: globPers
    });
  }

  const cachedRs = RUST_RANK_CACHE.get(cacheKey);
  if (cachedRs) {
    return cachedRs
      .map((r) => {
        const base = AUGMENT_BY_ID[r.id];
        if (!base) return null;
        return {
          ...base,
          score: r.score,
          dynamicTier: r.letterTier,
          letterTier: r.letterTier,
          isFavorite: favSet.has(r.id),
          isPicked: pickedSet.has(r.id),
          isHardTrap: r.isHardTrap,
          isRetired: r.isRetired,
          confidence: { level: r.confidenceLevel, score: r.confidenceScore, sampleEst: r.sampleEst },
          activeSynergies: r.activeSynergies || [],
          reasons: (r.reasons || []).slice(0, 2)
        };
      })
      .filter(Boolean);
  }

  // Lightweight synchronous fallback (mirrors `src-tauri/src/card_engine/` until Rust cache resolves)
  const kit = ch.kit || {};
  const isManaless = !kit.hasMana || MANALESS_SET.has(ch.id);
  const pureAp = build.damageType === 'AP' || (build.id || '').startsWith('ap_');
  const pureAd = build.damageType === 'AD' || (build.id || '').startsWith('ad_') || (build.id || '').startsWith('adc_');
  const canOnHit = Boolean(kit.isAutoAttacker || kit.abilitiesApplyOnHit || kit.isAPAutoAttacker || (build.id || '').includes('onhit'));
  const pickedNamesLower = (pickedAugmentIds || [])
    .map((id) => AUGMENT_BY_ID[id])
    .filter(Boolean)
    .map((a) => ({ en: a.name.toLowerCase(), disp: a.namePl || a.name }));

  const scored = ALL_AUGMENTS.map((aug) => {
    const prof = aug.profile || {};
    const tags = new Set([...(aug.tags || []), ...(aug.mechanicTags || [])].map((t) => String(t).toLowerCase()));
    let score = 50;
    let hardTrap = false;
    const isRetired = Boolean(aug.retired);
    const reasons = [];
    const activeSynergies = [];

    const isPlaceholder = Boolean(aug.isPlaceholder || aug.id === '3176' || String(aug.name || '').toLowerCase().includes('goh_pentakillaug_generic'));
    if (isPlaceholder) {
      return {
        ...aug,
        score: 50,
        dynamicTier: '?',
        letterTier: '?',
        isFavorite: favSet.has(aug.id),
        isPicked: pickedSet.has(aug.id),
        isHardTrap: false,
        isRetired,
        confidence: { level: 'LOW', score: 0, sampleEst: 0 },
        activeSynergies: [],
        reasons: ['Karta bez pełnego opisu — brak automatycznej oceny']
      };
    }

    const isSkillCritOrSelfCrit = ['jeweled_gauntlet', 'jeweled_bracelet', 'vulnerability', 'critical_healing', 'twin_fire', 'tank_it_or_leave_it'].includes(aug.id);
    const hasSkillOnhit = pickedSet.has('ethereal_weapon') || pickedSet.has('bees');
    if (isManaless && (prof.scalesMana || tags.has('mana') || tags.has('mana_scaling'))) {
      hardTrap = true;
      reasons.push('Pułapka: postać nie używa many');
    } else if (!canOnHit && !(hasSkillOnhit && prof.isOnHitPayload) && (prof.isOnHitPayload || prof.isSustainedAA || tags.has('onhit'))) {
      hardTrap = true;
      reasons.push('Pułapka: brak AA / on-hit w kicie');
    } else if (prof.scalesHealShield && !prof.worksOnSelfHealShield && !kit.hasAllySupport && build.damageType !== 'Enchanter') {
      hardTrap = true;
      reasons.push('Pułapka: brak leczenia/tarcz na sojuszników');
    } else if (pureAp && !pickedSet.has('adapt') && !isSkillCritOrSelfCrit && (prof.scalesAD || tags.has('lethality'))) {
      hardTrap = true;
      reasons.push('Pułapka: karta AD/Lethality pod build AP');
    } else if (pureAd && !pickedSet.has('escapade') && !kit.isAPAutoAttacker && aug.id !== 'jeweled_gauntlet' && prof.scalesAP && !prof.scalesAD && !prof.scalesAdaptive) {
      hardTrap = true;
      reasons.push('Pułapka: karta AP pod czysty build AD');
    }

    if (!hardTrap) {
      if ((aug.bestUsers || []).includes(ch.id) || (aug.blitzTopChamps || []).includes(ch.key)) {
        score += 12;
        reasons.push('Świetnie dopasowana do tego bohatera');
      }
      for (const t of aug.tags || []) score += Math.round((build.augmentWeights?.[t] || 0) / 4);

      // Strict card-to-card combo only
      for (const c of combosData || []) {
        const aL = aug.name.toLowerCase();
        const inA = (c.a || []).some((x) => x.toLowerCase() === aL);
        const inB = (c.b || []).some((x) => x.toLowerCase() === aL);
        if (!inA && !inB) continue;
        const target = inA ? c.b : c.a;
        const hit = pickedNamesLower.find((p) => target.some((x) => x.toLowerCase() === p.en));
        if (hit) {
          score += Math.min(24, c.bonus || 18);
          activeSynergies.push({ kind: 'card', label: `Combo z ${hit.disp}`, partnerName: hit.disp, bonus: c.bonus || 18 });
          reasons.unshift(`Combo z ${hit.disp}`);
          break;
        }
      }
      if (kit.hasPassiveDot && (tags.has('dot') || tags.has('burn'))) {
        score += 11;
        activeSynergies.push({ kind: 'passive', label: 'Synergia z pasywką', partnerName: `Pasywka ${ch.name}`, bonus: 11 });
        reasons.unshift('Synergia z pasywką');
      }
      if (isRetired) score -= 30;
      score = Math.max(20, Math.min(99, score));
    } else {
      score = Math.max(10, Math.min(37, score - 30));
    }

    const letter = hardTrap ? 'D' : scoreToTier(score);
    return {
      ...aug,
      score,
      dynamicTier: letter,
      letterTier: letter,
      isFavorite: favSet.has(aug.id),
      isPicked: pickedSet.has(aug.id),
      isHardTrap: hardTrap,
      isRetired,
      confidence: { level: 'LOW', score: 0.45, sampleEst: 0 },
      activeSynergies,
      reasons: reasons.slice(0, 2)
    };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored;
}

const ENEMY_HEAL_ITEMS = new Set([6610, 3072, 3153, 4633, 3065, 6617, 3074, 6630]);
const ENEMY_TANK_HP_ITEMS = new Set([3084, 3083, 6665, 2502, 3068, 6664, 3119, 3121]);
const ENEMY_SHIELD_ITEMS = new Set([3053, 6692, 3040, 6673, 2504, 3121, 3190, 3222]);
const ENEMY_ARMOR_ITEMS = new Set([3075, 3143, 3110, 3068, 3026, 3047, 2502, 3742, 6665]);
const ENEMY_MR_ITEMS = new Set([2504, 3065, 4401, 3111, 3091, 3156, 3102, 6665]);

export function getCounterRecommendations(enemyChampionIds = [], buildTemplate, enemyItemIds = []) {
  const enemies = enemyChampionIds.map((id) => CHAMPION_BY_ID[id]).filter(Boolean);
  if (enemies.length === 0) return [];
  const damageType = buildTemplate?.damageType || 'AD';
  const eItems = new Set((enemyItemIds || []).map(Number));
  const countSet = (s) => [...s].filter((id) => eItems.has(id)).length;
  const liveHeal = countSet(ENEMY_HEAL_ITEMS);
  const liveTank = countSet(ENEMY_TANK_HP_ITEMS);
  const liveShield = countSet(ENEMY_SHIELD_ITEMS);
  const liveArmor = countSet(ENEMY_ARMOR_ITEMS);
  const liveMr = countSet(ENEMY_MR_ITEMS);

  const results = [];
  for (const rule of COUNTER_RULES) {
    const matching = enemies.filter((e) => (e.threats || []).includes(rule.threat));
    const liveHit =
      (rule.id === 'anti_heal' && liveHeal >= 2) ||
      (rule.id === 'anti_tank' && (liveTank >= 2 || (damageType === 'AD' && liveArmor >= 2) || (damageType === 'AP' && liveMr >= 2))) ||
      (rule.id === 'anti_shield' && liveShield >= 2);
    if (matching.length < rule.minThreats && !liveHit) continue;
    const items = (rule.itemsByDamage?.[damageType] || []).map((k) => getItem(k)).filter(Boolean);
    if (items.length === 0) continue;
    results.push({
      id: rule.id,
      title: rule.titleByDamage?.[damageType] || rule.title,
      reason: liveHit ? 'Wykryto przedmioty u wroga na żywo!' : rule.reason,
      liveDetected: liveHit,
      priority: liveHit || matching.length >= 2 ? 'HIGH' : 'MEDIUM',
      enemies: matching.length > 0 ? matching : enemies.slice(0, 3),
      items
    });
  }
  return results.sort((a, b) => (a.priority === b.priority ? b.enemies.length - a.enemies.length : a.priority === 'HIGH' ? -1 : 1));
}

export function normalizePl(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function levenshteinDistance(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = new Array(n + 1);
  let curr = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

function ocrNameSimilarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.includes(b) || b.includes(a)) {
    const minLen = Math.min(a.length, b.length);
    const maxLen = Math.max(a.length, b.length);
    if (minLen >= 4) {
      const ratio = minLen / maxLen;
      if (ratio >= 0.65) {
        return Math.min(0.98, 0.78 + 0.2 * ratio);
      }
      return Math.min(0.74, 0.45 + 0.42 * ratio);
    }
  }
  const maxLen = Math.max(a.length, b.length, 1);
  const levSim = Math.max(0, 1 - levenshteinDistance(a, b) / maxLen);
  const ta = a.split(' ');
  const tb = b.split(' ');
  if (ta.length >= 2 && tb.length >= 2) {
    const hits = ta.filter((w) => tb.some((bw) => bw === w || (w.length >= 4 && bw.startsWith(w)))).length;
    const tokSim = (2 * hits) / (ta.length + tb.length);
    return Math.max(levSim, tokSim * 0.96);
  }
  return levSim;
}

export function matchAugmentFromText(rawText, rankedAugments = ALL_AUGMENTS, detectedRarity = null) {
  const norm = normalizePl(rawText);
  if (norm.length < 3) return null;
  let best = null;
  let secondBest = 0;
  for (const aug of rankedAugments || ALL_AUGMENTS) {
    const cands = [aug.name, aug.namePl, ...(aug.ocrAliases || [])].map(normalizePl).filter(Boolean);
    const rBonus = detectedRarity ? (aug.tier?.toLowerCase() === detectedRarity.toLowerCase() ? 0.04 : -0.04) : 0;
    let augBest = 0;
    let augExact = false;
    for (const c of cands) {
      if (norm === c) augExact = true;
      const conf = Math.max(0, Math.min(1, ocrNameSimilarity(norm, c) + rBonus));
      if (conf > augBest) augBest = conf;
    }
    const isBetter =
      !best ||
      (augExact && !best.exact) ||
      (augExact === best.exact && augBest > best.confidence);
    if (isBetter) {
      if (best) secondBest = Math.max(secondBest, best.confidence);
      best = { augment: aug, confidence: augBest, exact: augExact };
    } else if (augBest > secondBest) {
      secondBest = augBest;
    }
  }
  if (!best || best.confidence < 0.66) return null;
  // Reject ambiguous generic prefixes (e.g. "Upgrade", "Ulepszenie") unless exact match
  if (!best.exact && best.confidence < 0.85 && best.confidence - secondBest < 0.05) {
    return null;
  }
  return { augment: best.augment, confidence: best.confidence };
}

export function matchAugmentFromTooltipLines(lines = [], rankedAugments = ALL_AUGMENTS) {
  let best = null;
  for (const line of (lines || []).slice(0, 4)) {
    const m = matchAugmentFromText(line, rankedAugments);
    if (m && (!best || m.confidence > best.confidence)) best = m;
  }
  return best && best.confidence >= 0.72 ? best : null;
}

const QUEST_ITEM_MAP = {
  'Quest: Steel Your Heart': [['heartsteel', 'Zadanie wymaga Stalowego Serca!', null]],
  "Quest: Wooglet's Witchcap": [
    ['rabadon_s_deathcap', 'Składnik Woogleta!', null],
    ['zhonya_s_hourglass', 'Składnik Woogleta!', null]
  ],
  "Quest: Icathia's Fall": [
    ['sunfire_aegis', 'Składnik Upadku Icathii!', null],
    ['hollow_radiance', 'Składnik Upadku Icathii!', null]
  ],
  'Upgrade Collector': [['the_collector', 'Karta ulepsza Kolekcjonera!', null]],
  'Upgrade Infinity Edge': [['infinity_edge', 'Karta ulepsza Ostrze Nieskończoności!', null]],
  "Upgrade Death's Dance": [['death_s_dance', 'Karta ulepsza Taniec Śmierci!', null]],
  'Upgrade Ravenous Hydra': [['ravenous_hydra', 'Karta ulepsza Krwiożerczą Hydrę!', null]],
  'Upgrade Sword of Blossoming Dawn': [
    ['sword_of_blossoming_dawn', 'Karta zwiększa leczenie Miecza Świtu o +250% i daje +100% AS!', null]
  ],
  "Upgrade Zhonya's": [['zhonya_s_hourglass', 'Karta ulepsza Klepsydrę Zhonyi!', null]],
  'Upgrade Stormsurge': [['stormsurge', 'Karta ulepsza Przepływ Burzy!', null]],
  'Upgrade Sundered Sky': [['sundered_sky', 'Karta ulepsza Rozdarte Niebo!', null]],
  'Upgrade Immolate': [
    ['sunfire_aegis', 'Karta wzmacnia aurę Pożogi na Słonecznej Egidzie!', null],
    ['hollow_radiance', 'Karta wzmacnia aurę Pożogi na Głuchej Poświacie!', null]
  ],
  'Upgrade Sheen': [
    ['lich_bane', 'Karta wzmacnia Blask na Zmorze Licza!', ['AP', 'Hybrid']],
    ['iceborn_gauntlet', 'Karta wzmacnia Blask na Lodowej Rękawicy!', ['Tank']],
    ['trinity_force', 'Karta wzmacnia Blask na Mocy Trójcy!', ['AD', 'Hybrid']]
  ],
  'Purist - Caster': [
    ['sword_of_blossoming_dawn', 'Ożywienie zamienia Siłę Leczenia w AS, a Purysta w Ability Haste!', ['Enchanter']]
  ],
  'Apex Inventor': [
    ['zhonya_s_hourglass', 'Apex Inventor skraca CD Stazy!', ['AP', 'Hybrid']],
    ['archangel_s_staff', 'Apex Inventor skraca CD tarczy Serafina!', ['AP']],
    ['banshee_s_veil', 'Apex Inventor błyskawicznie odnawia Całun Banshee!', ['AP']],
    ['heartsteel', 'Apex Inventor skraca CD Stalowego Serca!', ['Tank']],
    ['unending_despair', 'Apex Inventor skraca CD Niekończącej się Rozpaczy!', ['Tank']],
    ['winter_s_approach', 'Apex Inventor skraca CD tarcz Wielkiej Zimy!', ['Tank']],
    ['sundered_sky', 'Apex Inventor resetuje Rozdarte Niebo!', ['AD', 'Hybrid']],
    ['eclipse', 'Apex Inventor skraca CD tarcz Zaćmienia!', ['AD', 'Hybrid']],
    ['redemption', 'Apex Inventor skraca CD Odkupienia!', ['Enchanter']],
    ['locket_of_the_iron_solari', 'Apex Inventor skraca CD Naszyjnika Solari!', ['Enchanter']]
  ]
};

export function getAugmentAdaptedItems(champion, selectedBuild, pickedAugmentIds = []) {
  if (!champion || !selectedBuild || !pickedAugmentIds?.length) return [];
  const dmgType = selectedBuild.damageType || '';
  const out = [];
  const seen = new Set();
  for (const augId of pickedAugmentIds) {
    const aug = AUGMENT_BY_ID[augId];
    if (!aug) continue;
    for (const [itemKey, reason, roles] of QUEST_ITEM_MAP[aug.name] || []) {
      if (roles && dmgType && !roles.some((r) => r.toLowerCase() === dmgType.toLowerCase())) continue;
      const item = getItem(itemKey);
      if (!item || seen.has(item.key)) continue;
      seen.add(item.key);
      out.push({
        item,
        augmentId: aug.id,
        augmentName: aug.namePl || aug.name,
        augmentNames: [aug.namePl || aug.name],
        augmentIcon: aug.icon || null,
        reason,
        priority: 100
      });
    }
  }
  return out;
}

export function buildAllRiotItemSets(champion, selectedBuild, enemyIds = [], pickedAugmentIds = [], customBuildsMap = null) {
  const { preferred } = getBuildsForChampion(champion, customBuildsMap);
  const ordered = [selectedBuild, ...preferred.filter((b) => b.id !== selectedBuild.id)].slice(0, 4);
  return ordered.map((b, idx) => ({
    title: `[#${idx + 1}] ${champion.name} — ${b.name}`,
    blocks: buildRiotItemSet(champion, b, enemyIds, pickedAugmentIds).blocks
  }));
}

export function buildRiotItemSet(champion, selectedBuild, enemyIds = [], pickedAugmentIds = []) {
  const toEntries = (keys) => {
    const seen = new Set();
    const res = [];
    for (const k of keys || []) {
      const it = getItem(k);
      if (it?.id && !seen.has(it.id)) {
        seen.add(it.id);
        res.push({ id: String(it.id), count: 1 });
      }
    }
    return res;
  };
  const blocks = [];
  const adapted = getAugmentAdaptedItems(champion, selectedBuild, pickedAugmentIds);
  if (adapted.length) blocks.push({ type: `★ Pod Twoje Karty`, items: adapted.map((r) => ({ id: String(r.item.id), count: 1 })) });
  const starter = toEntries(selectedBuild.starter);
  if (starter.length) blocks.push({ type: 'Start (ARAM)', items: starter });
  const core = toEntries(selectedBuild.core);
  if (core.length) blocks.push({ type: `Core Build: ${selectedBuild.name}`, items: core });
  const boots = toEntries(selectedBuild.boots);
  if (boots.length) blocks.push({ type: 'Buty (po 1. przedmiocie)', items: boots });
  for (const c of getCounterRecommendations(enemyIds, selectedBuild).slice(0, 3)) {
    const cItems = c.items.map((it) => ({ id: String(it.id), count: 1 }));
    if (cItems.length) blocks.push({ type: `Kontra: ${c.title}`, items: cItems });
  }
  const sit = toEntries(selectedBuild.situational);
  if (sit.length) blocks.push({ type: 'Sytuacyjne', items: sit });
  return { title: `Mayhem: ${champion.name} — ${selectedBuild.name}`, blocks };
}
