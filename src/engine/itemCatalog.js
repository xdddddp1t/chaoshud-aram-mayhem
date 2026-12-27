import { TIER2_BOOTS_IDS } from './matchHelpers';

export const ITEM_CATEGORIES = [
  { id: 'ap', label: 'AP' },
  { id: 'ad', label: 'AD' },
  { id: 'crit', label: 'Krytyk' },
  { id: 'as_onhit', label: 'AS / On-Hit' },
  { id: 'pen_lethality', label: 'Lethality / Pen' },
  { id: 'burn', label: 'Podpalenie' },
  { id: 'hp', label: 'HP / Tank' },
  { id: 'armor', label: 'Pancerz' },
  { id: 'mr', label: 'Odporność MR' },
  { id: 'haste', label: 'Haste / CDR' },
  { id: 'mana', label: 'Mana' },
  { id: 'heal_vamp', label: 'Heal / Vamp' },
  { id: 'anti_heal', label: 'Anty-Heal' },
  { id: 'shield_supp', label: 'Tarcze / Supp' },
  { id: 'ms', label: 'Mobilność' },
  { id: 'boots', label: 'Buty' },
  { id: 'components', label: 'Komponenty' }
];

const ARMOR_KEYS = new Set([
  'thornmail', 'randuin_s_omen', 'frozen_heart', 'sunfire_aegis', 'unending_despair',
  'dead_man_s_plate', 'iceborn_gauntlet', 'jak_sho_the_protean', 'zhonya_s_hourglass',
  'guardian_angel', 'death_s_dance', 'plated_steelcaps', 'armored_advance',
  'locket_of_the_iron_solari', 'knight_s_vow', 'zeke_s_convergence', 'trailblazer',
  'warden_s_mail', 'bramble_vest', 'chain_vest', 'cloth_armor', 'seeker_s_armguard', 'glacial_buckler'
]);

const MR_KEYS = new Set([
  'force_of_nature', 'kaenic_rookern', 'spirit_visage', 'abyssal_mask', 'hollow_radiance',
  'jak_sho_the_protean', 'banshee_s_veil', 'maw_of_malmortius', 'wit_s_end', 'mercurial_scimitar',
  'mercury_s_treads', 'chainlaced_crushers', 'locket_of_the_iron_solari', 'mikael_s_blessing',
  'verdant_barrier', 'hexdrinker', 'negatron_cloak', 'spectre_s_cowl', 'null_magic_mantle'
]);

const CRIT_KEYS = new Set([
  'infinity_edge', 'yun_tal_wildarrows', 'the_collector', 'lord_dominik_s_regards',
  'mortal_reminder', 'phantom_dancer', 'rapid_firecannon', 'runaan_s_hurricane',
  'navori_flickerblade', 'essence_reaver', 'immortal_shieldbow', 'shadowflame',
  'noonquiver', 'zeal', 'cloak_of_agility', 'hexoptics_c44'
]);

const PEN_LETHALITY_KEYS = new Set([
  'hubris', 'youmuu_s_ghostblade', 'opportunity', 'axiom_arc', 'profane_hydra',
  'edge_of_night', 'serpent_s_fang', 'serylda_s_grudge', 'voltaic_cyclosword',
  'umbral_glaive', 'the_collector', 'void_staff', 'cryptbloom', 'bloodletter_s_curse',
  'shadowflame', 'stormsurge', 'lord_dominik_s_regards', 'mortal_reminder',
  'black_cleaver', 'terminus', 'sorcerer_s_shoes', 'serrated_dirk', 'last_whisper',
  'blighting_jewel', 'the_brutalizer'
]);

const ANTI_HEAL_KEYS = new Set([
  'morellonomicon', 'mortal_reminder', 'chempunk_chainsword', 'thornmail',
  'oblivion_orb', 'executioner_s_calling', 'bramble_vest'
]);

const HEAL_VAMP_KEYS = new Set([
  'bloodthirster', 'blade_of_the_ruined_king', 'ravenous_hydra', 'sundered_sky',
  'death_s_dance', 'riftmaker', 'hextech_gunblade', 'immortal_shieldbow',
  'mercurial_scimitar', 'spirit_visage', 'warmog_s_armor', 'unending_despair',
  'moonstone_renewer', 'echoes_of_helia', 'redemption', 'dawncore', 'mikael_s_blessing',
  'endless_hunger', 'vampiric_scepter', 'knight_s_vow'
]);

const SHIELD_SUPP_KEYS = new Set([
  'moonstone_renewer', 'echoes_of_helia', 'dawncore', 'ardent_censer',
  'staff_of_flowing_water', 'redemption', 'mikael_s_blessing', 'locket_of_the_iron_solari',
  'shurelya_s_battlesong', 'imperial_mandate', 'knight_s_vow', 'zeke_s_convergence',
  'sterak_s_gage', 'eclipse', 'archangel_s_staff', 'seraph_s_embrace',
  'fimbulwinter', 'winter_s_approach', 'immortal_shieldbow', 'kaenic_rookern',
  'maw_of_malmortius', 'bandleglass_mirror', 'forbidden_idol'
]);

const AS_ONHIT_KEYS = new Set([
  'blade_of_the_ruined_king', 'guinsoo_s_rageblade', 'kraken_slayer', 'terminus',
  'wit_s_end', 'nashor_s_tooth', 'runaan_s_hurricane', 'phantom_dancer',
  'rapid_firecannon', 'navori_flickerblade', 'yun_tal_wildarrows', 'trinity_force',
  'stridebreaker', 'experimental_hexplate', 'berserker_s_greaves', 'recurve_bow',
  'hearthbound_axe', 'zeal', 'dagger'
]);

const HP_TANK_KEYS = new Set([
  'heartsteel', 'warmog_s_armor', 'sunfire_aegis', 'hollow_radiance', 'unending_despair',
  'jak_sho_the_protean', 'thornmail', 'randuin_s_omen', 'spirit_visage', 'kaenic_rookern',
  'force_of_nature', 'dead_man_s_plate', 'abyssal_mask', 'iceborn_gauntlet',
  'winter_s_approach', 'fimbulwinter', 'rod_of_ages', 'liandry_s_torment',
  'rylai_s_crystal_scepter', 'riftmaker', 'cosmic_drive', 'bloodletter_s_curse',
  'black_cleaver', 'sundered_sky', 'sterak_s_gage', 'titanic_hydra', 'stridebreaker',
  'trinity_force', 'spear_of_shojin', 'overlord_s_bloodmail', 'experimental_hexplate',
  'hullbreaker', 'chempunk_chainsword', 'phage', 'bami_s_cinder', 'haunting_guise',
  'catalyst_of_aeons', 'giant_s_belt', 'kindlegem', 'ruby_crystal'
]);

const HASTE_KEYS = new Set([
  'blackfire_torch', 'malignance', 'luden_s_echo', 'cosmic_drive', 'horizon_focus',
  'cryptbloom', 'archangel_s_staff', 'zhonya_s_hourglass', 'banshee_s_veil',
  'riftmaker', 'morellonomicon', 'bloodletter_s_curse', 'black_cleaver', 'spear_of_shojin',
  'sundered_sky', 'death_s_dance', 'trinity_force', 'eclipse', 'ravenous_hydra',
  'profane_hydra', 'axiom_arc', 'hubris', 'serylda_s_grudge', 'chempunk_chainsword',
  'maw_of_malmortius', 'essence_reaver', 'navori_flickerblade', 'frozen_heart',
  'iceborn_gauntlet', 'spirit_visage', 'unending_despair', 'abyssal_mask',
  'ionian_boots_of_lucidity', 'moonstone_renewer', 'echoes_of_helia', 'redemption',
  'shurelya_s_battlesong', 'imperial_mandate', 'mikael_s_blessing', 'lost_chapter',
  'fiendish_codex', 'caulfield_s_warhammer', 'kindlegem', 'bandleglass_mirror'
]);

const MANA_KEYS = new Set([
  'luden_s_echo', 'blackfire_torch', 'malignance', 'archangel_s_staff', 'seraph_s_embrace',
  'rod_of_ages', 'muramana', 'manamune', 'fimbulwinter', 'winter_s_approach',
  'frozen_heart', 'essence_reaver', 'lost_chapter', 'tear_of_the_goddess',
  'catalyst_of_aeons', 'sapphire_crystal', 'glacial_buckler', 'sheen'
]);

const BURN_KEYS = new Set([
  'liandry_s_torment', 'blackfire_torch', 'malignance', 'sunfire_aegis',
  'hollow_radiance', 'bami_s_cinder', 'fated_ashes'
]);

/**
 * Classifies any item from `items.json` into accurate multi-category tags for Items Encyclopedia & Build Editor.
 */
export function getItemCategories(item) {
  if (!item) return [];
  const k = String(item.key || '');
  const id = String(item.id || '');
  const mtags = new Set((item.mechanicTags || []).map((t) => String(t).toLowerCase()));
  const cats = new Set();

  const isBoot = TIER2_BOOTS_IDS.has(id) || id === '1001' || k.includes('boots') || k.includes('greaves') || k.includes('shoes') || k.includes('treads') || k.includes('steelcaps');
  if (isBoot) cats.add('boots');
  if (!isBoot && Number(item.gold || 0) > 0 && Number(item.gold || 0) <= 1400 && !k.startsWith('guardian_s_')) {
    cats.add('components');
  }

  if (mtags.has('ap_amp') || mtags.has('burn_dot') || mtags.has('ad_to_ap') || ['rabadon_s_deathcap', 'shadowflame', 'stormsurge', 'luden_s_echo', 'void_staff', 'cryptbloom', 'zhonya_s_hourglass', 'banshee_s_veil', 'lich_bane', 'nashor_s_tooth', 'horizon_focus', 'cosmic_drive', 'rylai_s_crystal_scepter', 'riftmaker', 'morellonomicon', 'rod_of_ages', 'archangel_s_staff', 'hextech_rocketbelt', 'hextech_gunblade', 'lost_chapter', 'fated_ashes', 'haunting_guise', 'needlessly_large_rod', 'blasting_wand', 'amplifying_tome', 'fiendish_codex', 'oblivion_orb'].includes(k)) {
    cats.add('ap');
  }
  if (mtags.has('ad_amp') || mtags.has('ad_to_ap') || CRIT_KEYS.has(k) || ['hubris', 'youmuu_s_ghostblade', 'opportunity', 'axiom_arc', 'profane_hydra', 'edge_of_night', 'serpent_s_fang', 'serylda_s_grudge', 'voltaic_cyclosword', 'umbral_glaive', 'black_cleaver', 'sundered_sky', 'death_s_dance', 'sterak_s_gage', 'eclipse', 'spear_of_shojin', 'trinity_force', 'ravenous_hydra', 'titanic_hydra', 'stridebreaker', 'blade_of_the_ruined_king', 'bloodthirster', 'kraken_slayer', 'terminus', 'guardian_angel', 'maw_of_malmortius', 'mercurial_scimitar', 'manamune', 'muramana', 'chempunk_chainsword', 'hullbreaker', 'experimental_hexplate', 'overlord_s_bloodmail', 'endless_hunger', 'hextech_gunblade', 'serrated_dirk', 'phage', 'tiamat', 'noonquiver', 'b_f_sword', 'pickaxe', 'long_sword', 'vampiric_scepter', 'caulfield_s_warhammer'].includes(k)) {
    if (k !== 'shadowflame') cats.add('ad');
  }
  if (CRIT_KEYS.has(k) || mtags.has('crit_spell')) cats.add('crit');
  if (AS_ONHIT_KEYS.has(k) || mtags.has('on_hit') || mtags.has('attack_speed_convert')) cats.add('as_onhit');
  if (PEN_LETHALITY_KEYS.has(k)) cats.add('pen_lethality');
  if (BURN_KEYS.has(k) || mtags.has('burn_dot') || mtags.has('tank_burn')) cats.add('burn');
  if (HP_TANK_KEYS.has(k) || mtags.has('hp_stack') || mtags.has('tank_burn')) cats.add('hp');
  if (ARMOR_KEYS.has(k)) cats.add('armor');
  if (MR_KEYS.has(k)) cats.add('mr');
  if (HASTE_KEYS.has(k) || mtags.has('ability_haste')) cats.add('haste');
  if (MANA_KEYS.has(k) || mtags.has('mana_scaling')) cats.add('mana');
  if (HEAL_VAMP_KEYS.has(k)) cats.add('heal_vamp');
  if (ANTI_HEAL_KEYS.has(k)) cats.add('anti_heal');
  if (SHIELD_SUPP_KEYS.has(k) || mtags.has('shield_heal_amp')) cats.add('shield_supp');
  if (isBoot || mtags.has('move_speed') || ['cosmic_drive', 'lich_bane', 'stormsurge', 'youmuu_s_ghostblade', 'opportunity', 'phantom_dancer', 'dead_man_s_plate', 'force_of_nature', 'shurelya_s_battlesong', 'trailblazer', 'stridebreaker', 'hullbreaker', 'zeal'].includes(k)) {
    cats.add('ms');
  }

  return Array.from(cats);
}

/**
 * Curated Rune Presets (for Classic ARAM 450 & Summoner's Rift — ARAM: Mayhem disables runes).
 * Uses exact Riot LCU Perk Style & Rune IDs.
 */
export const RUNE_STYLE_NAMES = {
  8000: { name: 'Precyzja', color: '#eab308' },
  8100: { name: 'Dominacja', color: '#ef4444' },
  8200: { name: 'Czarnoksięstwo', color: '#8b5cf6' },
  8300: { name: 'Inspiracja', color: '#38bdf8' },
  8400: { name: 'Determinacja', color: '#22c55e' }
};

export const RECOMMENDED_RUNE_PRESETS = [
  {
    id: 'ap_burst_dh',
    label: 'AP Burst — Mroczne Żniwa',
    matchBuilds: ['ap_burst', 'ap_assassin'],
    primaryStyleId: 8100,
    subStyleId: 8200,
    keystoneName: 'Mroczne Żniwa (Dark Harvest)',
    summary: 'Mroczne Żniwa · Cios Poniżej Pasa · Kolekcja Oczu · Superłowca | Przepływ Many · Transcendencja',
    selectedPerkIds: [8128, 8126, 8138, 8106, 8226, 8210, 5008, 5008, 5001]
  },
  {
    id: 'ap_burn_comet',
    label: 'AP Podpalenie / Poke — Ezoteryczna Kometa',
    matchBuilds: ['ap_burn', 'ap_mana', 'ap_bruiser'],
    primaryStyleId: 8200,
    subStyleId: 8000,
    keystoneName: 'Ezoteryczna Kometa (Arcane Comet)',
    summary: 'Kometa · Opaska Przepływu Many · Transcendencja · Poparzenie | Rozwój Umysłu · Ostateczny Cios',
    selectedPerkIds: [8229, 8226, 8210, 8237, 8009, 8014, 5007, 5008, 5001]
  },
  {
    id: 'adc_tempo',
    label: 'ADC / On-Hit — Zabójcze Tempo',
    matchBuilds: ['adc_crit', 'adc_onhit'],
    primaryStyleId: 8000,
    subStyleId: 8100,
    keystoneName: 'Zabójcze Tempo (Lethal Tempo)',
    summary: 'Zabójcze Tempo · Rozwój Umysłu · Legenda: Żwawość · Ostateczny Cios | Smak Krwi · Łowca Skarbów',
    selectedPerkIds: [8008, 8009, 9104, 8014, 8139, 8135, 5005, 5008, 5001]
  },
  {
    id: 'ad_lethality_dh',
    label: 'AD Lethality / Zabójca — Mroczne Żniwa',
    matchBuilds: ['ad_lethality', 'ad_assassin'],
    primaryStyleId: 8100,
    subStyleId: 8000,
    keystoneName: 'Mroczne Żniwa (Dark Harvest)',
    summary: 'Mroczne Żniwa · Niespodziewane Uderzenie · Kolekcja Oczu · Superłowca | Triumf · Ostateczny Cios',
    selectedPerkIds: [8128, 8143, 8138, 8106, 9111, 8014, 5008, 5008, 5001]
  },
  {
    id: 'ad_bruiser_conq',
    label: 'AD Bruiser — Zdobywca (Conqueror)',
    matchBuilds: ['ad_bruiser', 'ad_caster_trinity'],
    primaryStyleId: 8000,
    subStyleId: 8400,
    keystoneName: 'Zdobywca (Conqueror)',
    summary: 'Zdobywca · Triumf · Legenda: Przyspieszenie · Ostatni Bastion | Nawiązanie · Przerost',
    selectedPerkIds: [8010, 9111, 9105, 8299, 8473, 8451, 5005, 5008, 5001]
  },
  {
    id: 'tank_grasp',
    label: 'Tank — Uścisk Nieumarłego (Grasp)',
    matchBuilds: ['tank_heartsteel', 'tank_bruiser', 'tank'],
    primaryStyleId: 8400,
    subStyleId: 8000,
    keystoneName: 'Uścisk Nieumarłego (Grasp of the Undying)',
    summary: 'Uścisk Nieumarłego · Źródło Życia · Szkolenie Sprawnościowe · Przerost | Triumf · Legenda: Przyspieszenie',
    selectedPerkIds: [8437, 8463, 8429, 8451, 9111, 9105, 5007, 5001, 5001]
  },
  {
    id: 'enchanter_aery',
    label: 'Wsparcie / Enchanter — Przywołanie Aery',
    matchBuilds: ['enchanter_heal', 'enchanter_mandate'],
    primaryStyleId: 8200,
    subStyleId: 8400,
    keystoneName: 'Przywołanie Aery (Summon Aery)',
    summary: 'Aery · Opaska Przepływu Many · Transcendencja · Nadchodząca Burza | Źródło Życia · Ożywienie',
    selectedPerkIds: [8214, 8226, 8210, 8236, 8463, 8453, 5007, 5008, 5001]
  }
];

export function getRecommendedRunePreset(champion, selectedBuild) {
  const bid = selectedBuild?.id || '';
  const dmg = selectedBuild?.damageType || '';
  const exact = RECOMMENDED_RUNE_PRESETS.find((r) => r.matchBuilds.includes(bid));
  if (exact) return exact;
  if (dmg === 'Tank') return RECOMMENDED_RUNE_PRESETS.find((r) => r.id === 'tank_grasp');
  if (dmg === 'Enchanter') return RECOMMENDED_RUNE_PRESETS.find((r) => r.id === 'enchanter_aery');
  if (dmg === 'AD' && champion?.rangeType === 'melee') {
    return RECOMMENDED_RUNE_PRESETS.find((r) => r.id === 'ad_bruiser_conq');
  }
  if (dmg === 'AD' || dmg === 'Hybrid') {
    return RECOMMENDED_RUNE_PRESETS.find((r) => r.id === 'adc_tempo');
  }
  return RECOMMENDED_RUNE_PRESETS[0];
}
