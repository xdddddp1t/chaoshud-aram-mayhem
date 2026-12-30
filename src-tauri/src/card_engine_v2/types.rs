//! Strict, zero-winrate data and output types for `card_engine_v2`.
//! Enforces `#[serde(deny_unknown_fields)]` across all `data_v2/*.json` catalogs
//! so schema drift or typos fail loudly instead of silently defaulting to `5`.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

// =========================================================================
// 1. ITEMS (`src-tauri/data_v2/items_v2.json`)
// =========================================================================

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ItemsV2File {
    pub schema_version: u32,
    pub ddragon_version: String,
    pub items: HashMap<String, ItemV2>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ItemV2 {
    pub id: String,
    pub name_en: String,
    pub name_pl: String,
    pub price: u32,
    pub is_mayhem: bool,
    pub is_boot: bool,
    pub is_starter: bool,
    #[serde(default)]
    pub is_voucher_or_arena_only: bool,
    pub components: Vec<String>,
    pub stats: ItemStatsV2,
    pub flags: ItemFlagsV2,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ItemStatsV2 {
    pub ad: f64,
    pub ap: f64,
    pub ap_amp_pct: f64,
    pub adaptive_force: f64,
    pub hp: f64,
    pub armor: f64,
    pub mr: f64,
    pub mana: f64,
    pub as_pct: f64,
    pub crit_pct: f64,
    pub crit_dmg_pct: f64,
    pub ah: f64,
    pub ult_ah: f64,
    pub lethality: f64,
    pub armor_pen_pct: f64,
    pub magic_pen_flat: f64,
    pub magic_pen_pct: f64,
    pub heal_shield_power: f64,
    pub ms_pct: f64,
    pub ms_flat: f64,
    pub lifesteal: f64,
    pub omnivamp: f64,
    pub hp_regen_pct: f64,
    pub mana_regen_pct: f64,
    pub tenacity: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ItemFlagsV2 {
    pub has_active: bool,
    pub has_on_hit: bool,
    #[serde(rename = "hasDoT")]
    pub has_dot: bool,
    pub has_grievous: bool,
    pub has_anti_shield: bool,
    pub has_shield: bool,
    pub has_heal: bool,
    pub has_immolate: bool,
    pub has_sheen: bool,
    pub stacks_hp: bool,
    pub is_upgradeable_by_augment: bool,
}

// =========================================================================
// 2. CHAMPIONS (`src-tauri/data_v2/champions_v2.json`)
// =========================================================================

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ChampionsV2File {
    pub schema_version: u32,
    pub ddragon_version: String,
    pub champions: HashMap<String, ChampionV2>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum RangeType {
    Melee,
    Ranged,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum DamageStyle {
    Ad,
    Ap,
    Hybrid,
    Tank,
    Support,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ChampionDamageType {
    Physical,
    Magic,
    Mixed,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ChampionV2 {
    pub id: String,
    pub key: String,
    pub name_en: String,
    pub name_pl: String,
    pub range_type: RangeType,
    pub attack_range: f64,
    pub resource_type: String,
    pub has_mana: bool,
    pub base_stats: BaseStatsV2,
    pub passive: ChampionPassiveV2,
    pub spells: Vec<ChampionSpellV2>,
    pub damage_style: DamageStyle,
    pub damage_type: ChampionDamageType,
    pub auto_damage_share: u8,
    pub weights: ChampionWeightsV2,
    pub planned_build_archetypes: Vec<String>,
    pub kit: ChampionKitV2,
    #[serde(default)]
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BaseStatsV2 {
    pub hp: f64,
    pub hp_per_level: f64,
    pub mp: f64,
    pub mp_per_level: f64,
    pub armor: f64,
    pub armor_per_level: f64,
    pub mr: f64,
    pub mr_per_level: f64,
    pub ad: f64,
    pub ad_per_level: f64,
    pub attack_speed: f64,
    pub attack_speed_per_level: f64,
    pub move_speed: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ChampionPassiveV2 {
    pub name_en: String,
    pub name_pl: String,
    pub desc_en: String,
    pub desc_pl: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum SpellDamageKind {
    Physical,
    Magic,
    Mixed,
    True,
    Utility,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SpellScalingV2 {
    pub ap_ratio: f64,
    pub ad_ratio: f64,
    pub hp_ratio: f64,
    pub armor_ratio: f64,
    pub mr_ratio: f64,
    pub damage_kind: SpellDamageKind,
    pub has_cc: bool,
    pub has_heal_shield: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ChampionSpellV2 {
    pub slot: String,
    pub id: String,
    pub name_en: String,
    pub name_pl: String,
    pub desc_en: String,
    pub desc_pl: String,
    pub scaling: SpellScalingV2,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ChampionWeightsV2 {
    pub ad: u8,
    pub ap: u8,
    #[serde(rename = "as")]
    pub attack_speed: u8,
    pub crit: u8,
    pub ah: u8,
    pub hp: u8,
    pub armor: u8,
    pub mr: u8,
    pub lethality: u8,
    pub on_hit: u8,
    pub heal_shield: u8,
    pub mana: u8,
    pub move_speed: u8,
    pub tenacity: u8,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ChampionKitV2 {
    pub has_dash: bool,
    pub has_blink: bool,
    pub has_immobilize: bool,
    pub has_ground: bool,
    pub has_knockback: bool,
    pub has_terrain: bool,
    pub has_slow: bool,
    pub has_stealth: bool,
    pub has_channel: bool,
    pub has_spin: bool,
    pub has_minion: bool,
    pub has_self_heal_shield: bool,
    pub has_ally_heal_shield: bool,
    pub group_hug_eligible: bool,
    pub has_shield_skill: bool,
    #[serde(rename = "hasAAEmpower")]
    pub has_aa_empower: bool,
    pub has_permanent_stacks: bool,
    pub has_on_hit_passive: bool,
    pub passive_gives_armor: bool,
    pub passive_gives_mr: bool,
}

// =========================================================================
// 3. AUGMENTS (`src-tauri/data_v2/augments_v2.json`)
// =========================================================================

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AugmentsV2File {
    pub schema_version: u32,
    pub ddragon_version: String,
    pub augments: HashMap<String, AugmentV2>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
pub enum AugmentTier {
    Silver,
    Gold,
    Prismatic,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum AugmentCategory {
    StatStick,
    Converter,
    OnHit,
    Crit,
    HealShield,
    ItemUpgrade,
    Quest,
    Ultimate,
    Mobility,
    Cc,
    Mana,
    SkillUpgrade,
    Summoner,
    CombatProc,
    Other,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum EvalDamageType {
    Physical,
    Magic,
    True,
    Adaptive,
    None,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum EvalTrigger {
    Passive,
    Auto,
    Ability,
    Ultimate,
    Cc,
    Dash,
    HealShield,
    Death,
    Takedown,
    Summoner,
    Item,
    Active,
    Always,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AugmentRequiresV2 {
    pub all_of: Vec<String>,
    pub any_of: Vec<String>,
    #[serde(default)]
    pub special: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AugmentConverterV2 {
    pub from: String,
    pub to: String,
    pub rate: f64,
    #[serde(default)]
    pub convert_fraction: Option<f64>,
    pub keeps_original: bool,
    pub bonus: serde_json::Map<String, serde_json::Value>,
    #[serde(default)]
    pub hurts_archetype: Option<String>,
    #[serde(default)]
    pub on_hit_dmg: Option<[f64; 2]>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ComboGroupSpecV2 {
    pub group: String,
    pub min_owned: u8,
    pub bonus: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EvalProfileV2 {
    pub scales_with: Vec<String>,
    pub damage_type: EvalDamageType,
    pub trigger: EvalTrigger,
    pub archetype_fit: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AugmentV2 {
    pub id: String,
    #[serde(default)]
    pub numeric_id: Option<String>,
    pub name_en: String,
    pub name_pl: String,
    pub ocr_aliases: Vec<String>,
    pub tier: AugmentTier,
    pub retired: bool,
    #[serde(default)]
    pub retired_reason: Option<String>,
    pub description_en: String,
    pub description_pl: String,
    pub is_unknown_placeholder: bool,
    pub category: AugmentCategory,
    pub requires: AugmentRequiresV2,
    pub grants: serde_json::Map<String, serde_json::Value>,
    #[serde(default)]
    pub converter: Option<AugmentConverterV2>,
    pub upgrade_target_item_ids: Vec<String>,
    pub tags: Vec<String>,
    #[serde(default)]
    pub combo_group: Option<String>,
    #[serde(default)]
    pub combo_group_spec: Option<ComboGroupSpecV2>,
    #[serde(default)]
    pub eval_profile: Option<EvalProfileV2>,
}

// =========================================================================
// 4. IN-MEMORY CATALOG & RIOT-COMPLIANT PUBLIC OUTPUT
// =========================================================================

pub struct EngineDataV2 {
    pub ddragon_version: String,
    pub items: HashMap<String, ItemV2>,
    pub champions: HashMap<String, ChampionV2>,
    pub augments: HashMap<String, AugmentV2>,
    pub name_pl_to_id: HashMap<String, String>,
    pub augment_alias_to_id: HashMap<String, String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PickStatus {
    Scored,
    Unknown,
    Ineligible,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
pub enum Tier {
    #[serde(rename = "D")]
    D,
    #[serde(rename = "C")]
    C,
    #[serde(rename = "B")]
    B,
    #[serde(rename = "A")]
    A,
    #[serde(rename = "S")]
    S,
    #[serde(rename = "S+")]
    SPlus,
}

/// Public card evaluation payload exposed to UI / overlay.
/// Strictly Riot-policy-compliant: ZERO win rates, pick rates, or external tier labels.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicPick {
    pub card_id: String,
    pub status: PickStatus,
    pub tier: Option<Tier>,
    pub score: Option<u8>,
    pub highlight: bool,
}

/// Internal crate-only scoring trace used by regression tests (never sent to UI/IPC).
#[cfg(test)]
#[derive(Debug, Clone, Default)]
pub(crate) struct Trace {
    pub card_id: String,
    pub base_score: f64,
    pub components: Vec<(&'static str, f64)>,
    pub trap_reason: Option<String>,
    pub final_score: Option<u8>,
}
