//! Static in-memory dataset loader (`OnceLock` + `include_str!`) and per-rarity Empirical Bayes normalization.
//! Zero IPC overhead for static JSON catalogs — loaded once per process in native Rust.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{OnceLock, RwLock};

const AUGMENTS_JSON: &str = include_str!("../../../src/data/augments.json");
const CHAMPIONS_JSON: &str = include_str!("../../../src/data/champions.json");
const COMBOS_JSON: &str = include_str!("../../../src/data/combos.json");
const RULES_JSON: &str = include_str!("../../../src/data/rules_26_24.json");

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AugmentsFile {
    #[serde(default)]
    pub augments: Vec<AugmentDef>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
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
    #[serde(default)]
    pub grants_ms: bool,
    #[serde(default)]
    pub is_attack_range: bool,
    #[serde(default)]
    pub is_glass_cannon: bool,
    #[serde(default)]
    pub is_on_hit_payload: bool,
    #[serde(default)]
    pub is_spell_weave: bool,
    #[serde(default)]
    pub is_sustained_aa: bool,
    #[serde(default)]
    pub requires_channel: bool,
    #[serde(default)]
    pub requires_pets: bool,
    #[serde(default)]
    pub requires_spin: bool,
    #[serde(default)]
    pub scales_ad: bool,
    #[serde(default)]
    pub scales_ap: bool,
    #[serde(default)]
    pub scales_adaptive: bool,
    #[serde(default)]
    pub scales_armor_mr: bool,
    #[serde(default)]
    pub scales_crit: bool,
    #[serde(default)]
    pub scales_enemy_hp: bool,
    #[serde(default)]
    pub scales_heal_shield: bool,
    #[serde(default)]
    pub scales_mana: bool,
    #[serde(default)]
    pub scales_pen: bool,
    #[serde(default)]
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
pub struct BuildTemplateDef {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub damage_type: String,
    #[serde(default)]
    pub augment_weights: HashMap<String, i32>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ChampionKit {
    #[serde(default)]
    pub abilities_apply_on_hit: bool,
    #[serde(default)]
    pub has_ally_support: bool,
    #[serde(default)]
    pub has_channel: bool,
    #[serde(default)]
    pub has_dash: bool,
    #[serde(default)]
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
    pub has_spin: bool,
    #[serde(default)]
    pub is_ap_auto_attacker: bool,
    #[serde(default)]
    pub is_armor_tank: bool,
    #[serde(default)]
    pub is_auto_attacker: bool,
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
    pub threats: Vec<String>,
    #[serde(default)]
    pub kit: ChampionKit,
    #[serde(default)]
    pub aram_modifiers: AramModifiers,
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

pub struct StaticDataset {
    pub augments: Vec<AugmentDef>,
    pub augment_by_id: HashMap<String, usize>,
    pub champions: Vec<ChampionDef>,
    pub champion_by_id: HashMap<String, usize>,
    pub build_templates: HashMap<String, BuildTemplateDef>,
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
        let combos: Vec<ComboDef> = serde_json::from_str(COMBOS_JSON).unwrap_or_default();
        let rules: RulesFile = serde_json::from_str(RULES_JSON).unwrap_or_default();

        let mut augment_by_id = HashMap::with_capacity(aug_file.augments.len());
        let prior_m = rules.priors.external_win_rate_prior_games.max(1.0);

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
                        let raw_pr = ak.pick_rate.unwrap_or(0.0);
                        let n_est = ak.sample_size.unwrap_or_else(|| (raw_pr * 85.0).max(40.0));
                        bucket.wrs.push(empirical_bayes_wr(wr, n_est, prior_m));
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

        StaticDataset {
            augments: aug_file.augments,
            augment_by_id,
            champions: champ_file.champions,
            champion_by_id,
            build_templates: champ_file.build_templates,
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

/// Computes rarity-normalized baseline (24..62) with Empirical Bayes shrinkage & confidence.
pub fn compute_normalized_baseline(
    aug: &AugmentDef,
    ds: &StaticDataset,
    live_meta: &LiveMayhemMeta,
) -> BaselineOutcome {
    let bucket = ds.rarity_buckets.get(&aug.tier);
    let prior_m = ds.rules.priors.external_win_rate_prior_games.max(1.0);
    let slug = norm_slug(&aug.name);
    let am_row = live_meta.augments_by_key.get(&slug);

    let mut signals: Vec<(f64, f64)> = Vec::with_capacity(3);
    let mut provenance = "mayhem_curated";

    if let Some(bt) = aug.blitz_tier {
        let norm = match bt {
            1 => Some(88.0),
            2 => Some(72.0),
            3 => Some(54.0),
            4 => Some(34.0),
            5 => Some(20.0),
            _ => None,
        };
        if let Some(n) = norm {
            signals.push((n, 1.0));
        }
    }

    let mut sample_est = 0.0_f64;
    let ak_pr = aug.aramkit.as_ref().and_then(|a| a.pick_rate).unwrap_or(0.0);
    if let Some(wr) = aug.aramkit.as_ref().and_then(|a| a.win_rate) {
        if wr > 20.0 && wr < 85.0 {
            provenance = "mayhem_live";
            sample_est = aug
                .aramkit
                .as_ref()
                .and_then(|a| a.sample_size)
                .unwrap_or_else(|| (ak_pr * 85.0).max(40.0));
            let wr_adj = empirical_bayes_wr(wr, sample_est, prior_m);
            let pct = bucket
                .map(|b| percentile_in_sorted(&b.wrs, wr_adj) * 100.0)
                .unwrap_or(50.0);
            let reliability = (sample_est / 260.0).min(1.0);
            signals.push((pct, 0.75 + 0.55 * reliability));
        }
    }

    let live_pr = am_row.map(|r| r.pick_rate).unwrap_or(ak_pr);
    let is_retired = am_row.and_then(|r| r.retired_patch.as_ref()).is_some();
    if let Some(r) = am_row {
        provenance = "mayhem_live";
        sample_est = sample_est.max((r.pick_rate * 95.0).round());
    }

    let prov_mult = match provenance {
        "mayhem_live" => 1.0,
        "mayhem_curated" => 0.92,
        _ => ds.rules.priors.non_mayhem_fallback_weight,
    };

    let (w_sum, t_w) = signals
        .iter()
        .fold((0.0, 0.0), |(s, w), (v, wt)| (s + v * wt, w + wt));
    let consensus = if t_w > 0.0 { w_sum / t_w } else { 50.0 };

    let disagreement = if signals.len() >= 2 {
        let min_v = signals.iter().map(|(v, _)| *v).fold(f64::INFINITY, f64::min);
        let max_v = signals
            .iter()
            .map(|(v, _)| *v)
            .fold(f64::NEG_INFINITY, f64::max);
        (max_v - min_v).max(0.0)
    } else {
        0.0
    };

    let pr_pct = if live_pr > 0.0 {
        bucket
            .map(|b| percentile_in_sorted(&b.prs, live_pr))
            .unwrap_or(0.5)
    } else {
        0.5
    };
    let pr_nudge = (pr_pct - 0.5) * 5.0;

    let raw_base = 38.0 + (consensus / 100.0) * 34.0 + pr_nudge;
    let baseline_score = (raw_base * prov_mult + (1.0 - prov_mult) * 52.0)
        .round()
        .clamp(34.0, 72.0) as i32;

    let sample_factor = (sample_est / 280.0).min(1.0);
    let agree_factor = (1.0 - disagreement / 75.0).max(0.35);
    let src_factor = if signals.len() >= 2 { 1.0 } else { 0.72 };
    let conf_score = ((0.25 + 0.75 * sample_factor * agree_factor * src_factor) * 100.0).round() / 100.0;
    let conf_level = if conf_score >= 0.74 {
        "HIGH"
    } else if conf_score >= 0.48 {
        "MED"
    } else {
        "LOW"
    };

    BaselineOutcome {
        baseline_score,
        consensus_norm: consensus.round() as i32,
        provenance: provenance.to_string(),
        is_retired,
        live_pick_rate: if live_pr > 0.0 {
            Some((live_pr * 100.0).round() / 100.0)
        } else {
            None
        },
        confidence_level: conf_level.to_string(),
        confidence_score: conf_score,
        sample_est: sample_est.round() as u32,
    }
}
