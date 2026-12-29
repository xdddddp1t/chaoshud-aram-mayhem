//! Static in-memory dataset loader (`OnceLock` + `include_str!`) (`v0.70.0`).
//! Zero IPC overhead for static JSON catalogs — loaded once per process in native Rust.
//! Fixes all serde acronym mappings (`scalesAD`, `scalesAP`, `hasHardCC`, etc.),
//! loads `items.json` for live inventory & enemy-build analysis, and provides a neutral
//! mechanics-first baseline (no global winrate bias).

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{OnceLock, RwLock};

const AUGMENTS_JSON: &str = include_str!("../../../src/data/augments.json");
const CHAMPIONS_JSON: &str = include_str!("../../../src/data/champions.json");
const COMBOS_JSON: &str = include_str!("../../../src/data/combos.json");
const RULES_JSON: &str = include_str!("../../../src/data/rules_26_24.json");
const ITEMS_JSON: &str = include_str!("../../../src/data/items.json");
const MAYHEM_ITEMS_22_JSON: &str = include_str!("../../../src/data/mayhemItems22.json");

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AugmentsFile {
    #[serde(default)]
    pub augments: Vec<AugmentDef>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
#[allow(dead_code)]
pub struct AramkitStats {
    #[serde(default)]
    pub win_rate: Option<f64>,
    #[serde(default)]
    pub pick_rate: Option<f64>,
    #[serde(default)]
    pub sample_size: Option<f64>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AugmentProfile {
    #[serde(default)]
    pub ability_applies_on_hit: bool,
    #[serde(default)]
    pub cripples_attack_speed: bool,
    #[serde(default)]
    pub empowers_ult: bool,
    #[serde(default, rename = "grantsHaste", alias = "grants_haste")]
    pub grants_haste: bool,
    #[serde(default, rename = "grantsMS", alias = "grantsMs")]
    pub grants_ms: bool,
    #[serde(default)]
    pub is_attack_range: bool,
    #[serde(default)]
    pub is_glass_cannon: bool,
    #[serde(default, rename = "isOnAttackAP", alias = "isOnAttackAp")]
    pub is_on_attack_ap: bool,
    #[serde(default)]
    pub is_on_hit_payload: bool,
    #[serde(default)]
    pub is_spell_weave: bool,
    #[serde(default, rename = "isSustainedAA", alias = "isSustainedAa")]
    pub is_sustained_aa: bool,
    #[serde(default)]
    pub requires_channel: bool,
    #[serde(default)]
    pub requires_pets: bool,
    #[serde(default)]
    pub requires_spin: bool,
    #[serde(default, rename = "scalesAD", alias = "scalesAd")]
    pub scales_ad: bool,
    #[serde(default, rename = "scalesAP", alias = "scalesAp")]
    pub scales_ap: bool,
    #[serde(default)]
    pub scales_adaptive: bool,
    #[serde(default, rename = "scalesArmorMR", alias = "scalesArmorMr")]
    pub scales_armor_mr: bool,
    #[serde(default)]
    pub scales_crit: bool,
    #[serde(default, rename = "scalesEnemyHP", alias = "scalesEnemyHp")]
    pub scales_enemy_hp: bool,
    #[serde(default)]
    pub scales_heal_shield: bool,
    #[serde(default)]
    pub scales_mana: bool,
    #[serde(default)]
    pub scales_pen: bool,
    #[serde(default, rename = "scalesSelfHP", alias = "scalesSelfHp")]
    pub scales_self_hp: bool,
    #[serde(default)]
    pub seals_ultimate: bool,
    #[serde(default)]
    pub self_sustain: bool,
    #[serde(default)]
    pub works_on_self_heal_shield: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
#[allow(dead_code)]
pub struct AugmentDef {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub name_pl: String,
    #[serde(default = "default_tier")]
    pub tier: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub mechanic_tags: Vec<String>,
    #[serde(default)]
    pub synergy_groups: Vec<String>,
    #[serde(default)]
    pub best_users: Vec<String>,
    #[serde(default)]
    pub blitz_top_champs: Vec<u32>,
    #[serde(default)]
    pub blitz_tier: Option<u8>,
    #[serde(default)]
    pub aramkit: Option<AramkitStats>,
    #[serde(default)]
    pub profile: AugmentProfile,
    #[serde(default)]
    pub ocr_aliases: Vec<String>,
}

fn default_tier() -> String {
    "Gold".to_string()
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChampionsFile {
    #[serde(default)]
    pub build_templates: HashMap<String, BuildTemplateDef>,
    #[serde(default)]
    pub champions: Vec<ChampionDef>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
#[allow(dead_code)]
pub struct BuildTemplateDef {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub damage_type: String,
    #[serde(default, alias = "augmentTags")]
    pub augment_weights: HashMap<String, i32>,
    #[serde(default)]
    pub starter: Vec<String>,
    #[serde(default)]
    pub boots: Vec<String>,
    #[serde(default)]
    pub core: Vec<String>,
    #[serde(default)]
    pub situational: Vec<String>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ChampionBuildDef {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub core: Option<Vec<String>>,
    #[serde(default)]
    pub situational: Option<Vec<String>>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
#[allow(dead_code)]
pub struct ChampionKit {
    #[serde(default)]
    pub abilities_apply_on_hit: bool,
    #[serde(default)]
    pub has_ally_support: bool,
    #[serde(default)]
    pub has_channel: bool,
    #[serde(default)]
    pub has_dash: bool,
    #[serde(default, rename = "hasDoT", alias = "hasDot")]
    pub has_dot: bool,
    #[serde(default, rename = "hasHardCC", alias = "hasHardCc")]
    pub has_hard_cc: bool,
    #[serde(default)]
    pub has_mana: bool,
    #[serde(default)]
    pub has_passive_dot: bool,
    #[serde(default)]
    pub has_permanent_stacks: bool,
    #[serde(default)]
    pub has_pets: bool,
    #[serde(default)]
    pub has_self_heal_or_shield: bool,
    #[serde(default)]
    pub has_spam: bool,
    #[serde(default)]
    pub has_spin: bool,
    #[serde(default, rename = "isAPAutoAttacker", alias = "isApAutoAttacker")]
    pub is_ap_auto_attacker: bool,
    #[serde(default)]
    pub is_armor_tank: bool,
    #[serde(default)]
    pub is_artillery_poke: bool,
    #[serde(default)]
    pub is_auto_attacker: bool,
    #[serde(default)]
    pub is_drain_healer: bool,
    #[serde(default)]
    pub is_spell_weaver: bool,
    #[serde(default)]
    pub loves_back_to_basics: bool,
    #[serde(default)]
    pub passive_on_hit: bool,
    #[serde(default)]
    pub passive_on_hit_pl: Option<String>,
    #[serde(default)]
    pub ult_dependent: bool,
}

#[derive(Debug, Clone, Deserialize, Default)]
pub struct AramModifiers {
    #[serde(default = "default_one")]
    pub dmg_dealt: f64,
    #[serde(default = "default_one")]
    pub dmg_taken: f64,
    #[serde(default = "default_one")]
    pub healing: f64,
    #[serde(default = "default_one")]
    pub shielding: f64,
}

fn default_one() -> f64 {
    1.0
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
#[allow(dead_code)]
pub struct ChampionDef {
    pub id: String,
    #[serde(default)]
    pub key: u32,
    pub name: String,
    #[serde(default)]
    pub range_type: String,
    #[serde(default)]
    pub builds: Vec<String>,
    #[serde(default)]
    pub champion_builds: Vec<ChampionBuildDef>,
    #[serde(default)]
    pub threats: Vec<String>,
    #[serde(default)]
    pub kit: ChampionKit,
    #[serde(default)]
    pub aram_modifiers: AramModifiers,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemsFile {
    #[serde(default)]
    pub items: HashMap<String, ItemDef>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
#[allow(dead_code)]
pub struct ItemDef {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub key: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub name_pl: String,
    #[serde(default)]
    pub gold: u32,
    #[serde(default)]
    pub mechanic_tags: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ComboDef {
    pub a: Vec<String>,
    pub b: Vec<String>,
    #[serde(default = "default_combo_bonus")]
    pub bonus: i32,
    #[serde(default)]
    pub why_pl: Option<String>,
}

fn default_combo_bonus() -> i32 {
    20
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
#[allow(dead_code)]
pub struct RulesPriors {
    #[serde(default = "default_ext_prior")]
    pub external_win_rate_prior_games: f64,
    #[serde(default = "default_pers_prior")]
    pub personal_history_prior_games: f64,
    #[serde(default = "default_fallback_w")]
    pub non_mayhem_fallback_weight: f64,
}

fn default_ext_prior() -> f64 {
    150.0
}
fn default_pers_prior() -> f64 {
    5.0
}
fn default_fallback_w() -> f64 {
    0.35
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct RulesFile {
    #[serde(default = "default_patch")]
    pub expected_patch: String,
    #[serde(default)]
    pub stats_date: String,
    #[serde(default)]
    pub priors: RulesPriors,
}

fn default_patch() -> String {
    "26.24".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct LiveAugmentRow {
    #[serde(default)]
    pub pick_rate: f64,
    #[serde(default)]
    pub pick_rate_rank: u32,
    #[serde(default)]
    pub pick_rate_change: f64,
    #[serde(default)]
    pub retired_patch: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveMayhemMeta {
    pub expected_patch: String,
    pub live_patch: String,
    pub patch_status: String,
    pub stats_date: String,
    pub augments_count: usize,
    #[serde(default)]
    pub augments_by_key: HashMap<String, LiveAugmentRow>,
}

pub struct RarityBucket {
    pub wrs: Vec<f64>,
    pub prs: Vec<f64>,
}

#[allow(dead_code)]
pub struct StaticDataset {
    pub augments: Vec<AugmentDef>,
    pub augment_by_id: HashMap<String, usize>,
    pub champions: Vec<ChampionDef>,
    pub champion_by_id: HashMap<String, usize>,
    pub build_templates: HashMap<String, BuildTemplateDef>,
    pub items_by_key: HashMap<String, ItemDef>,
    pub item_key_by_id: HashMap<u32, String>,
    pub combos: Vec<ComboDef>,
    pub rules: RulesFile,
    pub rarity_buckets: HashMap<String, RarityBucket>,
}

static STATIC_DATASET: OnceLock<StaticDataset> = OnceLock::new();
static LIVE_META: OnceLock<RwLock<LiveMayhemMeta>> = OnceLock::new();

pub fn norm_slug(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut prev_us = true;
    for ch in s.chars() {
        let lower = match ch {
            'ą' | 'Ą' => 'a',
            'ć' | 'Ć' => 'c',
            'ę' | 'Ę' => 'e',
            'ł' | 'Ł' => 'l',
            'ń' | 'Ń' => 'n',
            'ó' | 'Ó' => 'o',
            'ś' | 'Ś' => 's',
            'ź' | 'Ź' | 'ż' | 'Ż' => 'z',
            c => c.to_ascii_lowercase(),
        };
        if lower.is_ascii_alphanumeric() {
            out.push(lower);
            prev_us = false;
        } else if !prev_us {
            out.push('_');
            prev_us = true;
        }
    }
    out.trim_end_matches('_').to_string()
}

/// Normalized champion name comparison (handles `"Dr Mundo"` vs `"Dr. Mundo"`, `"Nunu & Willump"` vs `"Nunu and Willump"`, etc.).
pub fn champ_name_matches(candidate: &str, champ: &ChampionDef) -> bool {
    if candidate.eq_ignore_ascii_case(&champ.id) || candidate.eq_ignore_ascii_case(&champ.name) {
        return true;
    }
    let cn = norm_slug(candidate).replace("_and_", "_");
    let cid = norm_slug(&champ.id);
    let cname = norm_slug(&champ.name).replace("_and_", "_");
    !cn.is_empty() && (cn == cid || cn == cname)
}

/// Single source of truth mapping every `upgrade_*` augment to its target item key(s) in `items.json` / `mayhemItems22.json`.
pub fn upgrade_target_items(aug_id: &str) -> &'static [&'static str] {
    match aug_id {
        "upgrade_infinity_edge" => &["infinity_edge"],
        "upgrade_collector" => &["the_collector"],
        "upgrade_death_s_dance" => &["death_s_dance"],
        "upgrade_ravenous_hydra" => &["ravenous_hydra"],
        "upgrade_stormsurge" => &["stormsurge"],
        "upgrade_sundered_sky" => &["sundered_sky"],
        "upgrade_zhonya_s" => &["zhonya_s_hourglass", "seeker_s_armguard", "wooglet_s_witchcap"],
        "upgrade_immolate" => &[
            "sunfire_aegis",
            "hollow_radiance",
            "bami_s_cinder",
            "void_immolation",
        ],
        "upgrade_sheen" => &["trinity_force", "lich_bane", "iceborn_gauntlet", "sheen"],
        "upgrade_sword_of_blossoming_dawn" => &["sword_of_blossoming_dawn"],
        _ => &[],
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BuildItemPlacement {
    Core,
    Situational,
    None,
}

/// Checks whether a given `item_key` appears in the active build template or matching champion build override.
pub fn build_item_placement(
    champ: &ChampionDef,
    build: &BuildTemplateDef,
    item_key: &str,
) -> BuildItemPlacement {
    // Check champion-specific build override matching this template id first
    if let Some(cb) = champ
        .champion_builds
        .iter()
        .find(|b| b.id.eq_ignore_ascii_case(&build.id))
    {
        if let Some(core) = &cb.core {
            if core.iter().any(|k| k.eq_ignore_ascii_case(item_key)) {
                return BuildItemPlacement::Core;
            }
        }
        if let Some(sit) = &cb.situational {
            if sit.iter().any(|k| k.eq_ignore_ascii_case(item_key)) {
                return BuildItemPlacement::Situational;
            }
        }
    }
    if build.core.iter().any(|k| k.eq_ignore_ascii_case(item_key)) {
        return BuildItemPlacement::Core;
    }
    if build
        .situational
        .iter()
        .any(|k| k.eq_ignore_ascii_case(item_key))
    {
        return BuildItemPlacement::Situational;
    }
    BuildItemPlacement::None
}

/// Resolves a numeric LoL item ID (including 22xxxx / 44xxxx Arena/Mayhem variants) to its `items.json` key.
pub fn resolve_item_key_by_id(ds: &StaticDataset, item_id: u32) -> Option<&str> {
    if let Some(k) = ds.item_key_by_id.get(&item_id) {
        return Some(k.as_str());
    }
    if item_id >= 220_000 {
        let base_id = item_id % 10_000;
        if let Some(k) = ds.item_key_by_id.get(&base_id) {
            return Some(k.as_str());
        }
    }
    None
}

pub fn empirical_bayes_wr(raw_wr: f64, sample_n: f64, prior_m: f64) -> f64 {
    let n = sample_n.max(0.0);
    let m = prior_m.max(1.0);
    (raw_wr * n + 50.0 * m) / (n + m)
}

pub fn percentile_in_sorted(arr: &[f64], val: f64) -> f64 {
    if arr.is_empty() {
        return 0.5;
    }
    let idx = arr.partition_point(|&x| x < val);
    (idx as f64 / (arr.len().saturating_sub(1).max(1)) as f64).clamp(0.0, 1.0)
}

pub fn get_dataset() -> &'static StaticDataset {
    STATIC_DATASET.get_or_init(|| {
        let aug_file: AugmentsFile =
            serde_json::from_str(AUGMENTS_JSON).unwrap_or(AugmentsFile { augments: vec![] });
        let champ_file: ChampionsFile = serde_json::from_str(CHAMPIONS_JSON).unwrap_or(
            ChampionsFile {
                build_templates: HashMap::new(),
                champions: vec![],
            },
        );
        let items_file: ItemsFile = serde_json::from_str(ITEMS_JSON).unwrap_or(ItemsFile {
            items: HashMap::new(),
        });
        let combos: Vec<ComboDef> = serde_json::from_str(COMBOS_JSON).unwrap_or_default();
        let rules: RulesFile = serde_json::from_str(RULES_JSON).unwrap_or_default();

        let mut augment_by_id = HashMap::with_capacity(aug_file.augments.len());
        let mut buckets: HashMap<String, RarityBucket> = HashMap::new();
        for tier in ["Silver", "Gold", "Prismatic"] {
            buckets.insert(
                tier.to_string(),
                RarityBucket {
                    wrs: Vec::new(),
                    prs: Vec::new(),
                },
            );
        }

        for (i, aug) in aug_file.augments.iter().enumerate() {
            augment_by_id.insert(aug.id.clone(), i);
            let bucket = buckets
                .entry(aug.tier.clone())
                .or_insert_with(|| RarityBucket {
                    wrs: Vec::new(),
                    prs: Vec::new(),
                });
            if let Some(ak) = &aug.aramkit {
                if let Some(wr) = ak.win_rate {
                    if wr > 20.0 && wr < 85.0 {
                        bucket.wrs.push(wr);
                    }
                }
                if let Some(pr) = ak.pick_rate {
                    if pr > 0.0 {
                        bucket.prs.push(pr);
                    }
                }
            }
        }

        for b in buckets.values_mut() {
            b.wrs.sort_by(|a, c| a.total_cmp(c));
            b.prs.sort_by(|a, c| a.total_cmp(c));
        }

        let mut champion_by_id = HashMap::with_capacity(champ_file.champions.len());
        for (i, ch) in champ_file.champions.iter().enumerate() {
            champion_by_id.insert(ch.id.clone(), i);
        }

        let mut items_by_key = items_file.items;
        let mut item_key_by_id = HashMap::with_capacity(items_by_key.len() + 128);
        for (key, item) in &items_by_key {
            if let Ok(num_id) = item.id.parse::<u32>() {
                item_key_by_id.insert(num_id, key.clone());
            }
        }

        // Also ingest ARAM: Mayhem / Arena 22xxxx & 44xxxx items (e.g. Fimbulwinter, Seraph's Embrace,
        // Muramana, Guardian Angel, Opportunity, Wooglet's Witchcap, Void Immolation) so both live 22xxxx IDs
        // and standard 4-digit IDs resolve cleanly to normalized item keys!
        let mayhem_map: HashMap<String, ItemDef> =
            serde_json::from_str(MAYHEM_ITEMS_22_JSON).unwrap_or_default();
        for (raw_id, mut item) in mayhem_map {
            let slug = norm_slug(&item.name);
            if slug.is_empty() {
                continue;
            }
            item.key = slug.clone();
            items_by_key.entry(slug.clone()).or_insert_with(|| item.clone());
            if let Ok(num_id) = raw_id.parse::<u32>() {
                item_key_by_id.entry(num_id).or_insert_with(|| slug.clone());
                if num_id >= 220_000 {
                    let base_id = num_id % 10_000;
                    if base_id >= 1000 {
                        item_key_by_id.entry(base_id).or_insert_with(|| slug.clone());
                    }
                }
            }
        }

        StaticDataset {
            augments: aug_file.augments,
            augment_by_id,
            champions: champ_file.champions,
            champion_by_id,
            build_templates: champ_file.build_templates,
            items_by_key,
            item_key_by_id,
            combos,
            rules,
            rarity_buckets: buckets,
        }
    })
}

pub fn get_live_meta() -> LiveMayhemMeta {
    let lock = LIVE_META.get_or_init(|| {
        let ds = get_dataset();
        RwLock::new(LiveMayhemMeta {
            expected_patch: ds.rules.expected_patch.clone(),
            live_patch: ds.rules.expected_patch.clone(),
            patch_status: "offline".to_string(),
            stats_date: ds.rules.stats_date.clone(),
            augments_count: 0,
            augments_by_key: HashMap::new(),
        })
    });
    lock.read().map(|g| g.clone()).unwrap_or_else(|_| LiveMayhemMeta {
        expected_patch: "26.24".into(),
        live_patch: "26.24".into(),
        patch_status: "offline".into(),
        stats_date: String::new(),
        augments_count: 0,
        augments_by_key: HashMap::new(),
    })
}

pub fn update_live_meta(meta: LiveMayhemMeta) {
    let lock = LIVE_META.get_or_init(|| RwLock::new(meta.clone()));
    if let Ok(mut guard) = lock.write() {
        *guard = meta;
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BaselineOutcome {
    pub baseline_score: i32,
    pub consensus_norm: i32,
    pub provenance: String,
    pub is_retired: bool,
    pub live_pick_rate: Option<f64>,
    pub confidence_level: String,
    pub confidence_score: f64,
    pub sample_est: u32,
}

/// Neutral mechanics-first baseline (`v0.70.0`).
/// Intentionally does NOT bias scores using global internet winrate or fabricated sample sizes:
/// every active card starts at a neutral `50` and earns its final 1-100 score purely from
/// champion kit, build direction, card combos, live stats/items, and enemy team/builds.
/// `context_richness`: 0 = template-only, 1 = partial match context, 2 = full live match context.
pub fn compute_normalized_baseline(
    aug: &AugmentDef,
    _ds: &StaticDataset,
    live_meta: &LiveMayhemMeta,
    context_richness: u8,
) -> BaselineOutcome {
    let slug = norm_slug(&aug.name);
    let am_row = live_meta.augments_by_key.get(&slug);
    let is_retired = am_row.and_then(|r| r.retired_patch.as_ref()).is_some();
    let live_pr = am_row
        .map(|r| r.pick_rate)
        .filter(|&p| p > 0.0)
        .map(|p| (p * 100.0).round() / 100.0);

    let (conf_level, conf_score, provenance) = match context_richness {
        2 => ("HIGH", 0.85, "live_match_context"),
        1 => ("MED", 0.65, "match_draft_context"),
        _ => ("LOW", 0.45, "template_only"),
    };

    BaselineOutcome {
        baseline_score: 50,
        consensus_norm: 50,
        provenance: provenance.to_string(),
        is_retired,
        live_pick_rate: live_pr,
        confidence_level: conf_level.to_string(),
        confidence_score: conf_score,
        sample_est: 0,
    }
}
