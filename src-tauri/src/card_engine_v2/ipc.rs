//! Clean Tauri IPC types, OCR fuzzy matching, and EV reroll logic for `card_engine_v2`.
//! Zero external winrate/pickrate metadata, zero favorite score bias, zero legacy `card_engine` dependency.

use super::anti_trap::{evaluate_trap_with_data, TrapContext, TrapVerdict};
use super::converters::compute_base_stats_at_level;
use super::load::{engine_data_v2, fold_pl_ascii};
use super::scoring::{rank_offers_v2, ScoreContextV2};
use super::types::{AugmentTier, AugmentV2, PickStatus, Tier};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, HashSet};

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct LivePlayerStatsInput {
    #[serde(default)]
    pub current_gold: i64,
    #[serde(default)]
    pub ability_haste: i32,
    #[serde(default)]
    pub crit_chance: i32,
    #[serde(default)]
    pub attack_speed_x100: i32,
    #[serde(default)]
    pub ability_power: i32,
    #[serde(default)]
    pub attack_damage: i32,
    #[serde(default)]
    pub armor: i32,
    #[serde(default)]
    pub magic_resist: i32,
    #[serde(default)]
    pub max_health: i32,
    #[serde(default)]
    pub heal_shield_power: i32,
    #[serde(default)]
    pub move_speed: i32,
    #[serde(default)]
    pub level: u8,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct RankAugmentsRequest {
    pub champion_id: String,
    #[serde(default)]
    pub build_id: String,
    #[serde(default)]
    pub picked_ids: Vec<String>,
    #[serde(default)]
    pub favorite_ids: Vec<String>,
    #[serde(default)]
    pub enemy_ids: Vec<String>,
    #[serde(default = "default_stage")]
    pub stage: u8,
    #[serde(default)]
    pub player_item_ids: Vec<u32>,
    #[serde(default)]
    pub enemy_item_ids: Vec<u32>,
    #[serde(default)]
    pub live_stats: Option<LivePlayerStatsInput>,
    #[serde(default)]
    pub ally_ids: Vec<String>,
}

fn default_stage() -> u8 {
    1
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveSynergy {
    pub kind: String,
    pub label: String,
    pub partner_name: String,
    pub bonus: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RankedAugmentScore {
    pub id: String,
    pub tier: String,
    pub score: i32,
    pub letter_tier: String,
    /// Display-only UI flag: NEVER alters score or reroll verdicts.
    pub is_favorite: bool,
    pub is_picked: bool,
    pub is_hard_trap: bool,
    pub is_retired: bool,
    pub confidence_level: String,
    pub confidence_score: f64,
    pub sample_est: u32,
    pub active_synergies: Vec<ActiveSynergy>,
    pub reasons: Vec<String>,
}

/// Normalizes crit chance from either `0.0..=1.0` ratio or `0..=100` percentage (`AUD-42`).
pub fn normalize_crit_pct(raw: f64) -> f64 {
    if raw > 0.0 && raw <= 1.0 {
        (raw * 100.0).clamp(0.0, 100.0)
    } else {
        raw.clamp(0.0, 100.0)
    }
}

/// Primary IPC entrypoint: ranks every augment through `rank_offers_v2` deterministically.
pub fn rank_augments_ipc(req: &RankAugmentsRequest) -> Vec<RankedAugmentScore> {
    let data = engine_data_v2();
    let inferred_lvl = req
        .live_stats
        .as_ref()
        .map(|s| s.level)
        .filter(|&l| l >= 1)
        .unwrap_or(match req.stage {
            1 => 3,
            2 => 7,
            3 => 11,
            _ => 15,
        });

    let (live_bonus_mr, live_bonus_armor, live_bonus_hp, live_ap, live_bonus_ad) =
        if let (Some(st), Some(champ)) = (req.live_stats.as_ref(), data.champions.get(&req.champion_id))
        {
            let base = compute_base_stats_at_level(champ, inferred_lvl);
            let mr = if st.magic_resist > 0 {
                Some((st.magic_resist as f64 - base.base_mr).max(0.0))
            } else {
                None
            };
            let arm = if st.armor > 0 {
                Some((st.armor as f64 - base.base_armor).max(0.0))
            } else {
                None
            };
            let hp = if st.max_health > 0 {
                Some((st.max_health as f64 - base.base_hp).max(0.0))
            } else {
                None
            };
            let ap = if st.ability_power > 0 {
                Some(st.ability_power as f64)
            } else {
                None
            };
            let bonus_ad = if st.attack_damage > 0 {
                Some((st.attack_damage as f64 - base.base_ad).max(0.0))
            } else {
                None
            };
            (mr, arm, hp, ap, bonus_ad)
        } else {
            (None, None, None, None, None)
        };

    let ctx = ScoreContextV2 {
        level: inferred_lvl,
        picked_ids: req.picked_ids.clone(),
        owned_item_ids: req.player_item_ids.iter().map(|id| id.to_string()).collect(),
        enemy_champion_ids: req.enemy_ids.clone(),
        enemy_item_ids: req.enemy_item_ids.iter().map(|id| id.to_string()).collect(),
        live_bonus_mr,
        live_bonus_armor,
        live_bonus_hp,
        live_ap,
        live_bonus_ad,
        live_crit_pct: req
            .live_stats
            .as_ref()
            .map(|s| normalize_crit_pct(s.crit_chance as f64)),
        live_heal_shield_power: req.live_stats.as_ref().map(|s| s.heal_shield_power as f64),
        favorite_ids: req.favorite_ids.clone(),
    };

    let fav_set: BTreeSet<&str> = req.favorite_ids.iter().map(String::as_str).collect();
    let picked_set: BTreeSet<&str> = req.picked_ids.iter().map(String::as_str).collect();

    let all_ids: Vec<String> = data.augments.keys().cloned().collect();
    let ranked = rank_offers_v2(data, &req.champion_id, &all_ids, &ctx);

    ranked
        .into_iter()
        .map(|p| {
            let aug = &data.augments[&p.card_id];
            let letter = match p.tier {
                Some(Tier::SPlus) => "S+",
                Some(Tier::S) => "S",
                Some(Tier::A) => "A",
                Some(Tier::B) => "B",
                Some(Tier::C) => "C",
                Some(Tier::D) => "D",
                None => "?",
            };
            let is_trap = p.status == PickStatus::Scored
                && p.score.map(|s| s <= 28).unwrap_or(false)
                && matches!(
                    evaluate_trap_with_data(
                        data,
                        &p.card_id,
                        &req.champion_id,
                        &TrapContext {
                            picked_ids: &req.picked_ids,
                            owned_item_ids: &ctx.owned_item_ids,
                        },
                    ),
                    TrapVerdict::NoEffect { .. } | TrapVerdict::Harmful { .. }
                );
            let tier_str = match aug.tier {
                AugmentTier::Prismatic => "Prismatic",
                AugmentTier::Gold => "Gold",
                AugmentTier::Silver => "Silver",
            };
            RankedAugmentScore {
                id: p.card_id.clone(),
                tier: tier_str.to_string(),
                score: p.score.unwrap_or(0) as i32,
                letter_tier: letter.to_string(),
                is_favorite: fav_set.contains(p.card_id.as_str()),
                is_picked: picked_set.contains(p.card_id.as_str()),
                is_hard_trap: is_trap,
                is_retired: aug.retired,
                confidence_level: if p.status == PickStatus::Unknown {
                    "LOW".to_string()
                } else {
                    "HIGH".to_string()
                },
                confidence_score: if p.status == PickStatus::Unknown {
                    0.0
                } else {
                    0.9
                },
                sample_est: 0,
                active_synergies: vec![],
                reasons: vec![],
            }
        })
        .collect()
}

// =========================================================================
// OCR FUZZY AUGMENT MATCHER (`data_v2/augments_v2.json`)
// =========================================================================

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OcrMatchResult {
    pub augment_id: String,
    pub confidence: f64,
    pub matched_name: String,
}

fn levenshtein_distance(a: &str, b: &str) -> usize {
    let ab: Vec<char> = a.chars().collect();
    let bb: Vec<char> = b.chars().collect();
    let m = ab.len();
    let n = bb.len();
    if m == 0 {
        return n;
    }
    if n == 0 {
        return m;
    }
    let mut prev: Vec<usize> = (0..=n).collect();
    let mut curr = vec![0usize; n + 1];
    for i in 1..=m {
        curr[0] = i;
        for j in 1..=n {
            let cost = usize::from(ab[i - 1] != bb[j - 1]);
            curr[j] = (prev[j] + 1).min(curr[j - 1] + 1).min(prev[j - 1] + cost);
        }
        std::mem::swap(&mut prev, &mut curr);
    }
    prev[n]
}

fn ocr_similarity(a: &str, b: &str) -> f64 {
    if a.is_empty() || b.is_empty() {
        return 0.0;
    }
    if a == b {
        return 1.0;
    }
    if a.contains(b) || b.contains(a) {
        let min_len = a.len().min(b.len()) as f64;
        let max_len = a.len().max(b.len()) as f64;
        if min_len >= 4.0 {
            let ratio = min_len / max_len;
            return if ratio >= 0.65 {
                (0.78 + 0.20 * ratio).min(0.98)
            } else {
                (0.45 + 0.42 * ratio).min(0.74)
            };
        }
    }
    let max_len = a.chars().count().max(b.chars().count()).max(1) as f64;
    let dist = levenshtein_distance(a, b) as f64;
    let lev_sim = (1.0 - dist / max_len).max(0.0);

    let ta: Vec<&str> = a.split_whitespace().collect();
    let tb: Vec<&str> = b.split_whitespace().collect();
    if ta.len() >= 2 && tb.len() >= 2 {
        let hits = ta
            .iter()
            .filter(|w| {
                tb.iter()
                    .any(|bw| bw == *w || (w.len() >= 4 && bw.starts_with(**w)))
            })
            .count();
        let tok_sim = (2.0 * hits as f64) / (ta.len() + tb.len()) as f64;
        return lev_sim.max(tok_sim * 0.96);
    }
    lev_sim
}

fn tier_matches_hint(tier: AugmentTier, hint: &str) -> bool {
    match tier {
        AugmentTier::Prismatic => hint.eq_ignore_ascii_case("prismatic"),
        AugmentTier::Gold => hint.eq_ignore_ascii_case("gold"),
        AugmentTier::Silver => hint.eq_ignore_ascii_case("silver"),
    }
}

fn candidate_names_v2(aug: &AugmentV2) -> Vec<String> {
    let mut out = Vec::with_capacity(2 + aug.ocr_aliases.len());
    out.push(fold_pl_ascii(&aug.name_en));
    if !aug.name_pl.is_empty() {
        out.push(fold_pl_ascii(&aug.name_pl));
    }
    for alias in &aug.ocr_aliases {
        let n = fold_pl_ascii(alias);
        if !n.is_empty() && !out.contains(&n) {
            out.push(n);
        }
    }
    out
}

/// Fuzzy OCR matcher over `data_v2/augments_v2.json` with Polish folding, Levenshtein distance,
/// rarity hint, and generic-prefix ambiguity rejection.
pub fn match_augment_from_text_v2(
    raw_text: &str,
    detected_rarity: Option<&str>,
) -> Option<OcrMatchResult> {
    let norm = fold_pl_ascii(raw_text);
    if norm.len() < 3 {
        return None;
    }

    let data = engine_data_v2();
    let mut best: Option<(f64, bool, &AugmentV2)> = None;
    let mut second_best_sim = 0.0_f64;

    for aug in data.augments.values() {
        let rarity_bonus = match detected_rarity {
            Some(r) if !r.is_empty() && tier_matches_hint(aug.tier, r) => 0.04,
            Some(r) if !r.is_empty() => -0.04,
            _ => 0.0,
        };
        let mut aug_best_sim = 0.0_f64;
        let mut aug_exact = false;
        for cand in candidate_names_v2(aug) {
            if norm == cand {
                aug_exact = true;
            }
            let sim = (ocr_similarity(&norm, &cand) + rarity_bonus).clamp(0.0, 1.0);
            if sim > aug_best_sim {
                aug_best_sim = sim;
            }
        }

        let is_better = match best {
            None => true,
            Some((b_sim, b_exact, _)) => {
                (aug_exact && !b_exact) || (aug_exact == b_exact && aug_best_sim > b_sim)
            }
        };
        if is_better {
            if let Some((prev_sim, _, _)) = best {
                second_best_sim = second_best_sim.max(prev_sim);
            }
            best = Some((aug_best_sim, aug_exact, aug));
        } else if aug_best_sim > second_best_sim {
            second_best_sim = aug_best_sim;
        }
    }

    let (conf, exact, aug) = best?;
    if conf < 0.66 {
        return None;
    }
    if !exact && conf < 0.85 && (conf - second_best_sim) < 0.05 {
        return None;
    }
    Some(OcrMatchResult {
        augment_id: aug.id.clone(),
        confidence: (conf * 1000.0).round() / 1000.0,
        matched_name: if aug.name_pl.is_empty() {
            aug.name_en.clone()
        } else {
            aug.name_pl.clone()
        },
    })
}

pub fn match_augment_from_tooltip_lines_v2(lines: &[String]) -> Option<OcrMatchResult> {
    let mut best: Option<OcrMatchResult> = None;
    for line in lines.iter().take(4) {
        if let Some(m) = match_augment_from_text_v2(line, None) {
            if best
                .as_ref()
                .map(|b| m.confidence > b.confidence)
                .unwrap_or(true)
            {
                best = Some(m);
            }
        }
    }
    best.filter(|m| m.confidence >= 0.72)
}

// =========================================================================
// HONEST EXPECTED-VALUE (EV) REROLL EVALUATOR
// =========================================================================

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AugmentPoolEntry {
    pub id: String,
    pub tier: String,
    pub score: i32,
    #[serde(default)]
    pub is_favorite: bool,
    #[serde(default)]
    pub has_combo: bool,
    #[serde(default)]
    pub is_hard_trap: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RerollEvalRequest {
    pub slot: AugmentPoolEntry,
    pub all_slots: Vec<AugmentPoolEntry>,
    pub ranked_pool: Vec<AugmentPoolEntry>,
    #[serde(default)]
    pub picked_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RerollVerdict {
    pub code: String,
    pub label: String,
    pub tone: String,
    pub ev_delta: i32,
    #[serde(default)]
    pub tip: Option<String>,
}

/// Evaluates honest EV reroll decision for a single offered slot (zero favorite score bias).
pub fn evaluate_reroll_decision_v2(req: &RerollEvalRequest) -> RerollVerdict {
    let mut slot_scores: Vec<i32> = req.all_slots.iter().map(|s| s.score).collect();
    slot_scores.sort_unstable_by(|a, b| b.cmp(a));
    let top_score = slot_scores.first().copied().unwrap_or(req.slot.score);
    let second_score = slot_scores.get(1).copied().unwrap_or(0);
    let is_best = req.all_slots.len() >= 2 && req.slot.score == top_score;
    let lead = (top_score - second_score).max(0);
    let is_four_card = req.all_slots.len() >= 4;

    let shown_ids: HashSet<&str> = req.all_slots.iter().map(|s| s.id.as_str()).collect();
    let picked_ids: HashSet<&str> = req.picked_ids.iter().map(|s| s.as_str()).collect();

    let mut same_pool: Vec<i32> = req
        .ranked_pool
        .iter()
        .filter(|a| {
            a.tier == req.slot.tier
                && !picked_ids.contains(a.id.as_str())
                && !shown_ids.contains(a.id.as_str())
        })
        .map(|a| a.score)
        .collect();
    same_pool.sort_unstable();

    let pool_avg = if same_pool.is_empty() {
        60.0
    } else {
        same_pool.iter().map(|&s| s as f64).sum::<f64>() / same_pool.len() as f64
    };
    let ev_delta = (pool_avg - req.slot.score as f64).round() as i32;

    if req.slot.is_hard_trap {
        return RerollVerdict {
            code: "REROLL".into(),
            label: "REROLL".into(),
            tone: "reroll".into(),
            ev_delta,
            tip: Some("Pułapka mechaniczna — warto przerolować".into()),
        };
    }

    if req.slot.has_combo && req.slot.score >= 65 {
        return RerollVerdict {
            code: "COMBO".into(),
            label: "COMBO".into(),
            tone: "combo".into(),
            ev_delta,
            tip: Some("Aktywna synergia z wybraną kartą".into()),
        };
    }

    if is_best && req.slot.score >= 65 {
        let tip = if lead >= 10 {
            Some(format!("Najwyższa ocena (+{lead} pkt nad #2)"))
        } else {
            None
        };
        return RerollVerdict {
            code: "BEST".into(),
            label: "TOP".into(),
            tone: "best".into(),
            ev_delta,
            tip,
        };
    }

    let reroll_floor = if is_four_card { 58 } else { 54 };
    if ev_delta > 6 && req.slot.score < reroll_floor {
        return RerollVerdict {
            code: "REROLL".into(),
            label: "REROLL".into(),
            tone: "reroll".into(),
            ev_delta,
            tip: Some(format!("Średnia z puli jest wyższa o ~+{ev_delta} pkt")),
        };
    }

    RerollVerdict {
        code: "SCORE".into(),
        label: "OK".into(),
        tone: "neutral".into(),
        ev_delta,
        tip: None,
    }
}
