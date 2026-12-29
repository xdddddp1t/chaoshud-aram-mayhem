/**
 * Unified Item Catalog & Multi-Category Encyclopedia Classifier (`v0.69.0`).
 * Strictly separates Lethality (physical), Armor Pen (%), and Magic Pen,
 * and adds specialist filters (Ultimate Ability Haste, Lifesteal, Omnivamp,
 * Heal & Shield Power, Anti-Shield, Tenacity, ARAM: Mayhem).
 * Native Rust mirror lives in `src-tauri/src/item_catalog.rs`.
 */
import { TIER2_BOOTS_IDS } from './matchHelpers';

export const ITEM_BASIC_CATEGORIES = [
  { id: 'ap', label: 'AP' },
  { id: 'ad', label: 'AD' },
  { id: 'hp', label: 'Zdrowie' },
  { id: 'armor', label: 'Pancerz' },
  { id: 'mr', label: 'Odp. mag.' },
  { id: 'as_onhit', label: 'AS / On-Hit' },
  { id: 'haste', label: 'AH / CDR' },
  { id: 'crit', label: 'Krytyk' },
  { id: 'ms', label: 'MS' },
  { id: 'mana', label: 'Mana' },
  { id: 'boots', label: 'Buty' }
];

export const ITEM_EFFECT_CATEGORIES = [
  { id: 'ult_haste', label: 'Ultimate Ability Haste' },
  { id: 'magic_pen', label: 'Przebicie magii' },
  { id: 'lethality', label: 'Lethality' },
  { id: 'armor_pen', label: 'Przebicie pancerza %' },
  { id: 'lifesteal', label: 'Kradzież życia' },
  { id: 'omnivamp', label: 'Wszechwampiryzm' },
  { id: 'heal_shield', label: 'Siła leczenia i tarcz' },
  { id: 'anti_heal', label: 'Anty-heal' },
  { id: 'anti_shield', label: 'Anty-tarcze' },
  { id: 'tenacity', label: 'Nieustępliwość' },
  { id: 'burn', label: 'Podpalenie' },
  { id: 'mayhem', label: 'ARAM: Mayhem' }
];

export const ITEM_CATEGORIES = [
  ...ITEM_BASIC_CATEGORIES,
  ...ITEM_EFFECT_CATEGORIES,
  { id: 'shield_supp', label: 'Tarcze / Supp' },
  { id: 'components', label: 'Komponenty' }
];

const CAT_PATTERNS = {
  armor: /thornmail|randuin|frozen_heart|sunfire|unending_despair|dead_man|iceborn|jak_sho|zhonya|guardian_angel|death_s_dance|steelcaps|armored_advance|locket|knight_s_vow|zeke|trailblazer|warden|bramble|chain_vest|cloth_armor|armguard|buckler/,
  mr: /force_of_nature|kaenic|spirit_visage|abyssal|hollow_radiance|jak_sho|banshee|maw_of|wit_s_end|scimitar|mercury|chainlaced|locket|mikael|verdant|hexdrinker|negatron|cowl|null_magic/,
  crit: /infinity_edge|yun_tal|collector|dominik|mortal_reminder|phantom_dancer|firecannon|runaan|navori|essence_reaver|shieldbow|shadowflame|noonquiver|zeal|cloak_of_agility|hexoptics|fiendhunter|rite_of_ruin|atma_s_reckoning/,
  lethality: /hubris|youmuu|opportunity|axiom|profane|edge_of_night|serpent|voltaic|umbral|collector|serrated_dirk|the_brutalizer|lifeline|spectral_cutlass/,
  armor_pen: /lord_dominik|mortal_reminder|serylda|black_cleaver|terminus|last_whisper|perplexity/,
  magic_pen: /stormsurge|shadowflame|void_staff|cryptbloom|bloodletter|sorcerer_s_shoes|blighting_jewel|terminus|perplexity/,
  ult_haste: /malignance|experimental_hexplate|fiendhunter_bolts|axiom_arc/,
  anti_heal: /morello|mortal_reminder|chempunk|thornmail|oblivion_orb|executioner|bramble/,
  anti_shield: /serpent_s_fang/,
  shield_supp: /moonstone|helia|dawncore|ardent|flowing_water|redemption|mikael|locket|shurelya|mandate|knight_s_vow|zeke|sterak|eclipse|archangel|seraph|fimbulwinter|winter_s_approach|shieldbow|kaenic|maw_of|bandleglass|forbidden_idol|sword_of_blossoming_dawn|whispering_circlet/,
  as_onhit: /ruined_king|guinsoo|kraken|terminus|wit_s_end|nashor|runaan|phantom_dancer|firecannon|navori|yun_tal|trinity|stridebreaker|hexplate|berserker|recurve|hearthbound|zeal|dagger|fiendhunter|dusk_and_dawn|stormrazor/,
  hp: /heartsteel|warmog|sunfire|hollow_radiance|unending_despair|jak_sho|thornmail|randuin|spirit_visage|kaenic|force_of_nature|dead_man|abyssal|iceborn|winter_s|fimbulwinter|rod_of_ages|liandry|rylai|riftmaker|cosmic_drive|bloodletter|cleaver|sundered_sky|sterak|titanic|stridebreaker|trinity|shojin|overlord|hexplate|hullbreaker|chempunk|phage|bami|haunting|catalyst|giant_s_belt|kindlegem|ruby_crystal|sword_of_blossoming_dawn|atma_s_reckoning|dusk_and_dawn|bandlepipes|protoplasm|whispering_circlet/,
  haste: /blackfire|malignance|luden|cosmic_drive|horizon|cryptbloom|archangel|zhonya|banshee|riftmaker|morello|bloodletter|cleaver|shojin|sundered_sky|death_s_dance|trinity|eclipse|ravenous|profane|axiom|hubris|serylda|chempunk|maw_of|essence_reaver|navori|frozen_heart|iceborn|spirit_visage|unending_despair|abyssal|ionian|moonstone|helia|redemption|shurelya|mandate|mikael|lost_chapter|fiendish|caulfield|kindlegem|bandleglass|sword_of_blossoming_dawn|rite_of_ruin|dusk_and_dawn|bandlepipes|protoplasm/,
  mana: /luden|blackfire|malignance|archangel|seraph|rod_of_ages|muramana|manamune|fimbulwinter|winter_s|frozen_heart|essence_reaver|lost_chapter|tear_of|catalyst|sapphire|buckler|sheen|whispering_circlet|actualizer/,
  burn: /liandry|blackfire|malignance|sunfire|hollow_radiance|bami|fated_ashes/
};

export function getItemCategories(item) {
  if (!item) return [];
  const k = String(item.key || '');
  const id = String(item.id || '');
  const desc = String(item.plainDesc || '').toLowerCase();
  const mtags = new Set((item.mechanicTags || []).map((t) => String(t).toLowerCase()));
  const cats = new Set();

  const isBoot =
    TIER2_BOOTS_IDS.has(id) ||
    id === '1001' ||
    /boots|greaves|shoes|treads|steelcaps/.test(k);
  if (isBoot) {
    cats.add('boots');
    cats.add('ms');
  }
  if (!isBoot && Number(item.gold || 0) > 0 && Number(item.gold || 0) <= 1400 && !k.startsWith('guardian_s_')) {
    cats.add('components');
  }

  const hasApStat =
    mtags.has('ap_amp') ||
    mtags.has('burn_dot') ||
    mtags.has('ad_to_ap') ||
    /mocy umiejętności|ability power/.test(desc) ||
    /deathcap|shadowflame|stormsurge|luden|void_staff|cryptbloom|zhonya|banshee|lich_bane|nashor|horizon|cosmic|rylai|riftmaker|morello|rod_of_ages|archangel|rocketbelt|gunblade|lost_chapter|fated_ashes|haunting|large_rod|blasting|amplifying|fiendish|oblivion|perplexity|rite_of_ruin|sword_of_blossoming_dawn|dusk_and_dawn|actualizer/.test(k);

  const hasAdStat =
    (mtags.has('ad_amp') ||
      mtags.has('ad_to_ap') ||
      /obrażeń od ataku|attack damage/.test(desc) ||
      /hubris|youmuu|opportunity|axiom|profane|edge_of_night|serpent|serylda|voltaic|umbral|cleaver|sundered|death_s_dance|sterak|eclipse|shojin|trinity|ravenous|titanic|stridebreaker|ruined_king|bloodthirster|kraken|terminus|guardian_angel|maw_of|scimitar|manamune|muramana|chempunk|hullbreaker|hexplate|overlord|endless_hunger|gunblade|dirk|phage|tiamat|noonquiver|b_f_sword|pickaxe|long_sword|vampiric|caulfield|lifeline|spectral_cutlass/.test(k)) &&
    k !== 'shadowflame';

  if (hasApStat) cats.add('ap');
  if (hasAdStat) cats.add('ad');

  for (const [cat, re] of Object.entries(CAT_PATTERNS)) {
    if (re.test(k)) cats.add(cat);
  }

  // Dynamic text-backed classification so stats & special effects stay 100% accurate
  if (mtags.has('magic_pen') || /przebici[ae]\s+odporno[sś]ci\s+na\s+magi|zmniejsza.*odporno[sś]ć\s+na\s+magi|magic\s+pen/.test(desc)) {
    cats.add('magic_pen');
  }
  if (
    (mtags.has('lethality') || /destrukcji|lethality/.test(desc)) &&
    !(hasApStat && !hasAdStat)
  ) {
    cats.add('lethality');
  }
  if (/przebici[ae]\s+pancerza|zmniejsza\s+pancerz|armor\s+pen/.test(desc)) {
    cats.add('armor_pen');
  }
  if (
    mtags.has('ult_haste') ||
    /przyspieszeni[ae]\s+superumiej|ultimate\s+(?:ability\s+)?haste|czasu?\s+odnowienia\s+twojej\s+superumiej/.test(desc)
  ) {
    cats.add('ult_haste');
  }
  if (/kradzież[yą]?\s+życia|life\s*steal/.test(desc)) {
    cats.add('lifesteal');
  }
  if (/wszechwampiryzm|omnivamp/.test(desc)) {
    cats.add('omnivamp');
  }
  if (/sił[yęa]\s+leczenia\s+i\s+tarcz|heal\s+and\s+shield/.test(desc)) {
    cats.add('heal_shield');
  }
  if (mtags.has('anti_shield') || /obniża\s+(?:wartość|wytrzymałość).*tarcz/.test(desc)) {
    cats.add('anti_shield');
  }
  if (mtags.has('anti_heal') || /głębokie\s+rany|grievous\s+wounds/.test(desc)) {
    cats.add('anti_heal');
  }
  if (/nieustępliwoś|tenacity/.test(desc)) {
    cats.add('tenacity');
  }
  if (/prędkości\s+ruchu|move(?:ment)?\s+speed/.test(desc) || mtags.has('move_speed')) {
    cats.add('ms');
  }
  if (/przyspieszenia\s+umiejętności|ability\s+haste/.test(desc) || mtags.has('ability_haste')) {
    cats.add('haste');
  }
  if (/pkt\.\s*many|regeneracji\s+many|\bmana\b/.test(desc) || mtags.has('mana_scaling')) {
    cats.add('mana');
  }
  if (/szansy\s+na\s+trafienie\s+krytyczne|critical\s+strike/.test(desc) || mtags.has('crit_spell')) {
    cats.add('crit');
  }
  if (/prędkości\s+ataku|przy\s+trafieniu|attack\s+speed|on-hit/.test(desc) || mtags.has('on_hit') || mtags.has('attack_speed_convert')) {
    cats.add('as_onhit');
  }
  if (/pkt\.\s*zdrowia|health/.test(desc) || mtags.has('hp_stack') || mtags.has('tank_burn')) {
    cats.add('hp');
  }
  if (/pkt\.\s*pancerza|pancerza\b/.test(desc) && !/przebici[ae]\s+pancerza/.test(desc)) {
    cats.add('armor');
  }
  if (/pkt\.\s*odporności\s+na\s+magię/.test(desc)) {
    cats.add('mr');
  }
  if (mtags.has('burn_dot') || mtags.has('tank_burn')) cats.add('burn');
  if (item.isMayhemExclusive) cats.add('mayhem');

  // Hard invariant: pure AP items (without AD) can NEVER carry Lethality
  if (cats.has('ap') && !cats.has('ad')) {
    cats.delete('lethality');
  }

  return [...cats];
}
