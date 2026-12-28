//! Native Rust Card Normalization, EV Reroll / Hacked Reroll & Headliner Engine (`v0.55.0`).
//! Moves performance-critical and deterministic card-selection math from JS into Rust.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AugmentPoolEntry {
    pub id: String,
    pub tier: String, // "Silver" | "Gold" | "Prismatic"
    pub score: i32,
    #[serde(default)]
    pub is_favorite: bool,
    #[serde(default)]
    pub has_combo: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RerollEvalRequest {
    pub slot: AugmentPoolEntry,
    pub all_slots: Vec<AugmentPoolEntry>,
    pub ranked_pool: Vec<AugmentPoolEntry>,
    #[serde(default)]
    pub headliner_id: Option<String>,
    #[serde(default)]
    pub hacked_reroll_available: bool,
    #[serde(default)]
    pub picked_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RerollVerdict {
    pub code: String,  // "FAV" | "HACKED_REROLL" | "COMBO" | "BEST" | "REROLL" | "SCORE"
    pub label: String,
    pub tone: String,  // "fav" | "hacked" | "combo" | "best" | "reroll" | "neutral"
    pub ev_delta: i32,
    #[serde(default)]
    pub tip: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PentakillOption {
    pub id: String,
    pub name: String,
    pub slot: String,
    pub score: i32,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NormalizedBaselineRs {
    pub shrunk_wr: f64,
    pub percentile: f64,
    pub baseline_score: i32,
    pub confidence_level: String,
}

/// Empirical Bayes shrunk winrate + per-rarity percentile normalization in native Rust.
pub fn normalize_augment_baseline_rs(
    raw_wr: f64,
    sample_n: f64,
    prior_m: f64,
    sorted_rarity_wrs: &[f64],
) -> NormalizedBaselineRs {
    let shrunk = empirical_bayes_wr(raw_wr, sample_n, prior_m);
    let pct = percentile_in_sorted(sorted_rarity_wrs, shrunk);
    let baseline = (28.0 + pct * 32.0).round().clamp(24.0, 62.0) as i32;
    let conf = if sample_n >= 220.0 {
        "HIGH"
    } else if sample_n >= 80.0 {
        "MED"
    } else {
        "LOW"
    };
    NormalizedBaselineRs {
        shrunk_wr: (shrunk * 100.0).round() / 100.0,
        percentile: (pct * 1000.0).round() / 1000.0,
        baseline_score: baseline,
        confidence_level: conf.to_string(),
    }
}

/// Empirical Bayes shrunk winrate: `(wr * n + 50 * m) / (n + m)`.
pub fn empirical_bayes_wr(raw_wr: f64, sample_n: f64, prior_m: f64) -> f64 {
    let n = sample_n.max(0.0);
    let m = prior_m.max(1.0);
    (raw_wr * n + 50.0 * m) / (n + m)
}

/// Percentile of `val` inside a sorted ascending slice `arr` (0.0..=1.0).
pub fn percentile_in_sorted(arr: &[f64], val: f64) -> f64 {
    if arr.is_empty() {
        return 0.5;
    }
    let idx = arr.partition_point(|&x| x < val);
    (idx as f64 / (arr.len().saturating_sub(1).max(1)) as f64).clamp(0.0, 1.0)
}

fn upgrade_rarity(tier: &str) -> Option<&'static str> {
    match tier {
        "Silver" => Some("Gold"),
        "Gold" => Some("Prismatic"),
        _ => None,
    }
}

/// Native Rust Expected-Value (EV) Reroll & COMMAND LINE Hacked Reroll decision engine.
pub fn evaluate_reroll_decision_rs(req: &RerollEvalRequest) -> RerollVerdict {
    if req.slot.is_favorite {
        return RerollVerdict {
            code: "FAV".into(),
            label: "★ ULUBIONA".into(),
            tone: "fav".into(),
            ev_delta: 0,
            tip: None,
        };
    }

    let mut slot_scores: Vec<i32> = req.all_slots.iter().map(|s| s.score).collect();
    slot_scores.sort_unstable_by(|a, b| b.cmp(a));
    let top_score = slot_scores.first().copied().unwrap_or(req.slot.score);
    let second_score = slot_scores.get(1).copied().unwrap_or(0);
    let min_score = slot_scores.last().copied().unwrap_or(req.slot.score);
    let is_best = req.all_slots.len() >= 2 && req.slot.score == top_score;
    let is_worst = req.all_slots.len() >= 2 && req.slot.score == min_score;
    let lead = (top_score - second_score).max(0);

    let shown_ids: std::collections::HashSet<&str> =
        req.all_slots.iter().map(|s| s.id.as_str()).collect();
    let picked_ids: std::collections::HashSet<&str> =
        req.picked_ids.iter().map(|s| s.as_str()).collect();

    let pool_scores = |rarity: &str| -> Vec<i32> {
        let mut v: Vec<i32> = req
            .ranked_pool
            .iter()
            .filter(|a| {
                a.tier == rarity
                    && !picked_ids.contains(a.id.as_str())
                    && !shown_ids.contains(a.id.as_str())
            })
            .map(|a| a.score)
            .collect();
        v.sort_unstable_by(|a, b| b.cmp(a));
        v
    };

    let same_pool = pool_scores(&req.slot.tier);
    let expected_same = if same_pool.is_empty() {
        58.0
    } else {
        same_pool.iter().map(|&s| s as f64).sum::<f64>() / same_pool.len() as f64
    };
    let top15 = same_pool
        .get((same_pool.len() as f64 * 0.15) as usize)
        .copied()
        .unwrap_or(76);
    let top35 = same_pool
        .get((same_pool.len() as f64 * 0.35) as usize)
        .copied()
        .unwrap_or(65);

    let hl = req.headliner_id.as_deref().unwrap_or("");
    let jhin_shift = if hl == "jhin" { 3 } else { 0 };
    let keep_threshold = (top35 + jhin_shift).clamp(58, 78);

    // COMMAND LINE Hacked Reroll EV check (Silver -> Gold, Gold -> Prismatic)
    if hl == "command_line" && req.hacked_reroll_available {
        if let Some(up_tier) = upgrade_rarity(&req.slot.tier) {
            let next_pool = pool_scores(up_tier);
            let expected_up = if next_pool.is_empty() {
                expected_same + 9.0
            } else {
                next_pool.iter().map(|&s| s as f64).sum::<f64>() / next_pool.len() as f64
            };
            let weight = if up_tier == "Prismatic" { 1.10 } else { 1.05 };
            let ev_delta = (expected_up * weight - req.slot.score as f64).round() as i32;

            let should_hack = (is_worst && top_score < 86 && ev_delta >= 2)
                || (!is_best && req.slot.score < keep_threshold && ev_delta >= 5)
                || (top_score < keep_threshold && is_worst);

            if should_hack {
                let short_next = if up_tier == "Prismatic" { "PRISM" } else { "GOLD" };
                return RerollVerdict {
                    code: "HACKED_REROLL".into(),
                    label: format!("⚡ HACK → {}", short_next),
                    tone: "hacked".into(),
                    ev_delta,
                    tip: Some(format!(
                        "COMMAND LINE: 1. reroll podniesie ten slot do {} (EV {:+} pkt).",
                        up_tier, ev_delta
                    )),
                };
            }
        }
    }

    if req.slot.has_combo && req.slot.score >= keep_threshold {
        return RerollVerdict {
            code: "COMBO".into(),
            label: format!("COMBO · {}", req.slot.score),
            tone: "combo".into(),
            ev_delta: 0,
            tip: None,
        };
    }

    if is_best && req.slot.score >= keep_threshold {
        if req.slot.score >= top15 && req.slot.tier == "Silver" {
            return RerollVerdict {
                code: "BEST".into(),
                label: "#1 TOP SILVER".into(),
                tone: "best".into(),
                ev_delta: 0,
                tip: None,
            };
        }
        return RerollVerdict {
            code: "BEST".into(),
            label: if lead >= 8 {
                format!("#1 (+{})", lead)
            } else {
                format!("#1 · {}", req.slot.score)
            },
            tone: "best".into(),
            ev_delta: 0,
            tip: None,
        };
    }

    let ev_delta = (expected_same - req.slot.score as f64).round() as i32;
    if ev_delta >= 3 || (top_score < keep_threshold && !is_best) {
        return RerollVerdict {
            code: "REROLL".into(),
            label: if ev_delta >= 8 {
                format!("↻ REROLL (+{})", ev_delta)
            } else {
                "↻ REROLL".into()
            },
            tone: "reroll".into(),
            ev_delta,
            tip: None,
        };
    }

    RerollVerdict {
        code: "SCORE".into(),
        label: req.slot.score.to_string(),
        tone: "neutral".into(),
        ev_delta,
        tip: None,
    }
}

/// Native Rust PENTAKILL ability choice evaluator (`HEAVY Q` / `POWER W` / `THRASH E` / `DOOM R`).
pub fn evaluate_pentakill_choice_rs(
    skill_order: &[String],
    level: u8,
    ult_dependent: bool,
    empowered_slots: &[String],
) -> Vec<PentakillOption> {
    let already: std::collections::HashSet<String> = empowered_slots
        .iter()
        .map(|s| s.trim().to_ascii_uppercase())
        .collect();

    let defs = [
        ("heavy", "HEAVY", "Q", 1u8),
        ("power", "POWER", "W", 1u8),
        ("thrash", "THRASH", "E", 1u8),
        ("doom", "DOOM", "R", 18u8),
    ];

    let mut out: Vec<PentakillOption> = defs
        .iter()
        .filter(|(_, _, slot, min_lv)| level >= *min_lv && !already.contains(*slot))
        .map(|(id, name, slot, _)| {
            let (score, reason) = if *slot == "R" {
                if ult_dependent {
                    (95, "Kluczowy ult — DOOM (R) to #1 na poz. 18!".to_string())
                } else {
                    (82, "Silny spike na poz. 18 (+20 AH i +10% mocy dla R)".to_string())
                }
            } else {
                let idx = skill_order
                    .iter()
                    .position(|s| s.eq_ignore_ascii_case(slot));
                match idx {
                    Some(0) => (92, format!("Główna maksowana umiejętność ({}) — maksymalny zysk!", slot)),
                    Some(1) => (74, format!("Druga maksowana umiejętność ({})", slot)),
                    _ => (54, format!("Umiejętność maksowana jako ostatnia ({})", slot)),
                }
            };
            PentakillOption {
                id: (*id).to_string(),
                name: (*name).to_string(),
                slot: (*slot).to_string(),
                score,
                reason,
            }
        })
        .collect();

    out.sort_by_key(|o| std::cmp::Reverse(o.score));
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_rust_ev_hacked_reroll_recommends_upgrade() {
        let low = AugmentPoolEntry {
            id: "low_g".into(),
            tier: "Gold".into(),
            score: 48,
            is_favorite: false,
            has_combo: false,
        };
        let mid = AugmentPoolEntry {
            id: "mid_g".into(),
            tier: "Gold".into(),
            score: 68,
            is_favorite: false,
            has_combo: false,
        };
        let hi = AugmentPoolEntry {
            id: "hi_g".into(),
            tier: "Gold".into(),
            score: 76,
            is_favorite: false,
            has_combo: false,
        };
        let prism_pool = vec![
            AugmentPoolEntry { id: "p1".into(), tier: "Prismatic".into(), score: 92, is_favorite: false, has_combo: false },
            AugmentPoolEntry { id: "p2".into(), tier: "Prismatic".into(), score: 85, is_favorite: false, has_combo: false },
            AugmentPoolEntry { id: "p3".into(), tier: "Prismatic".into(), score: 78, is_favorite: false, has_combo: false },
        ];
        let req = RerollEvalRequest {
            slot: low.clone(),
            all_slots: vec![low, mid, hi],
            ranked_pool: prism_pool,
            headliner_id: Some("command_line".into()),
            hacked_reroll_available: true,
            picked_ids: vec![],
        };
        let v = evaluate_reroll_decision_rs(&req);
        assert_eq!(v.code, "HACKED_REROLL");
        assert!(v.label.contains("PRISM"));
        assert!(v.ev_delta > 20);
    }

    #[test]
    fn test_rust_empirical_bayes_and_pentakill() {
        let shrunk = empirical_bayes_wr(100.0, 2.0, 150.0);
        assert!((shrunk - 50.65).abs() < 0.1, "Small sample must shrink strongly toward 50%");

        let order = vec!["E".into(), "Q".into(), "W".into()];
        let lv3 = evaluate_pentakill_choice_rs(&order, 3, true, &[]);
        assert_eq!(lv3[0].name, "THRASH");
        assert_eq!(lv3[0].slot, "E");

        let lv18 = evaluate_pentakill_choice_rs(&order, 18, true, &["E".into()]);
        assert_eq!(lv18[0].name, "DOOM");
        assert_eq!(lv18[0].slot, "R");
    }
}
