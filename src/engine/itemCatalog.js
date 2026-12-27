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
