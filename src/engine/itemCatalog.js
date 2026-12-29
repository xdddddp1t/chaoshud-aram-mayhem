/**
 * Lightweight item category definitions (`v0.60.0`).
 * Native Rust classifier lives in `src-tauri/src/item_catalog.rs`.
 */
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

const CAT_PATTERNS = {
  armor: /thornmail|randuin|frozen_heart|sunfire|unending_despair|dead_man|iceborn|jak_sho|zhonya|guardian_angel|death_s_dance|steelcaps|armored_advance|locket|knight_s_vow|zeke|trailblazer|warden|bramble|chain_vest|cloth_armor|armguard|buckler/,
  mr: /force_of_nature|kaenic|spirit_visage|abyssal|hollow_radiance|jak_sho|banshee|maw_of|wit_s_end|scimitar|mercury|chainlaced|locket|mikael|verdant|hexdrinker|negatron|cowl|null_magic/,
  crit: /infinity_edge|yun_tal|collector|dominik|mortal_reminder|phantom_dancer|firecannon|runaan|navori|essence_reaver|shieldbow|shadowflame|noonquiver|zeal|cloak_of_agility|hexoptics/,
  pen_lethality: /hubris|youmuu|opportunity|axiom|profane|edge_of_night|serpent|serylda|voltaic|umbral|collector|void_staff|cryptbloom|bloodletter|shadowflame|stormsurge|dominik|mortal_reminder|cleaver|terminus|sorcerer|dirk|last_whisper|blighting|brutalizer/,
  anti_heal: /morello|mortal_reminder|chempunk|thornmail|oblivion_orb|executioner|bramble/,
  heal_vamp: /bloodthirster|ruined_king|ravenous|sundered_sky|death_s_dance|riftmaker|gunblade|shieldbow|scimitar|spirit_visage|warmog|unending_despair|moonstone|helia|redemption|dawncore|mikael|endless_hunger|vampiric|knight_s_vow/,
  shield_supp: /moonstone|helia|dawncore|ardent|flowing_water|redemption|mikael|locket|shurelya|mandate|knight_s_vow|zeke|sterak|eclipse|archangel|seraph|fimbulwinter|winter_s_approach|shieldbow|kaenic|maw_of|bandleglass|forbidden_idol/,
  as_onhit: /ruined_king|guinsoo|kraken|terminus|wit_s_end|nashor|runaan|phantom_dancer|firecannon|navori|yun_tal|trinity|stridebreaker|hexplate|berserker|recurve|hearthbound|zeal|dagger/,
  hp: /heartsteel|warmog|sunfire|hollow_radiance|unending_despair|jak_sho|thornmail|randuin|spirit_visage|kaenic|force_of_nature|dead_man|abyssal|iceborn|winter_s|fimbulwinter|rod_of_ages|liandry|rylai|riftmaker|cosmic_drive|bloodletter|cleaver|sundered_sky|sterak|titanic|stridebreaker|trinity|shojin|overlord|hexplate|hullbreaker|chempunk|phage|bami|haunting|catalyst|giant_s_belt|kindlegem|ruby_crystal/,
  haste: /blackfire|malignance|luden|cosmic_drive|horizon|cryptbloom|archangel|zhonya|banshee|riftmaker|morello|bloodletter|cleaver|shojin|sundered_sky|death_s_dance|trinity|eclipse|ravenous|profane|axiom|hubris|serylda|chempunk|maw_of|essence_reaver|navori|frozen_heart|iceborn|spirit_visage|unending_despair|abyssal|ionian|moonstone|helia|redemption|shurelya|mandate|mikael|lost_chapter|fiendish|caulfield|kindlegem|bandleglass/,
  mana: /luden|blackfire|malignance|archangel|seraph|rod_of_ages|muramana|manamune|fimbulwinter|winter_s|frozen_heart|essence_reaver|lost_chapter|tear_of|catalyst|sapphire|buckler|sheen/,
  burn: /liandry|blackfire|malignance|sunfire|hollow_radiance|bami|fated_ashes/
};

export function getItemCategories(item) {
  if (!item) return [];
  const k = String(item.key || '');
  const id = String(item.id || '');
  const mtags = new Set((item.mechanicTags || []).map((t) => String(t).toLowerCase()));
  const cats = new Set();
  const isBoot = TIER2_BOOTS_IDS.has(id) || id === '1001' || /boots|greaves|shoes|treads|steelcaps/.test(k);
  if (isBoot) { cats.add('boots'); cats.add('ms'); }
  if (!isBoot && Number(item.gold || 0) > 0 && Number(item.gold || 0) <= 1400 && !k.startsWith('guardian_s_')) cats.add('components');
  if (mtags.has('ap_amp') || mtags.has('burn_dot') || mtags.has('ad_to_ap') || /deathcap|shadowflame|stormsurge|luden|void_staff|cryptbloom|zhonya|banshee|lich_bane|nashor|horizon|cosmic|rylai|riftmaker|morello|rod_of_ages|archangel|rocketbelt|gunblade|lost_chapter|fated_ashes|haunting|large_rod|blasting|amplifying|fiendish|oblivion/.test(k)) cats.add('ap');
  if ((mtags.has('ad_amp') || mtags.has('ad_to_ap') || CAT_PATTERNS.crit.test(k) || /hubris|youmuu|opportunity|axiom|profane|edge_of_night|serpent|serylda|voltaic|umbral|cleaver|sundered|death_s_dance|sterak|eclipse|shojin|trinity|ravenous|titanic|stridebreaker|ruined_king|bloodthirster|kraken|terminus|guardian_angel|maw_of|scimitar|manamune|muramana|chempunk|hullbreaker|hexplate|overlord|endless_hunger|gunblade|dirk|phage|tiamat|noonquiver|b_f_sword|pickaxe|long_sword|vampiric|caulfield/.test(k)) && k !== 'shadowflame') cats.add('ad');
  for (const [cat, re] of Object.entries(CAT_PATTERNS)) if (re.test(k)) cats.add(cat);
  if (mtags.has('crit_spell')) cats.add('crit');
  if (mtags.has('on_hit') || mtags.has('attack_speed_convert')) cats.add('as_onhit');
  if (mtags.has('burn_dot') || mtags.has('tank_burn')) cats.add('burn');
  if (mtags.has('hp_stack') || mtags.has('tank_burn')) cats.add('hp');
  if (mtags.has('ability_haste')) cats.add('haste');
  if (mtags.has('mana_scaling')) cats.add('mana');
  if (mtags.has('shield_heal_amp')) cats.add('heal_vamp');
  if (mtags.has('move_speed')) cats.add('ms');
  return [...cats];
}
