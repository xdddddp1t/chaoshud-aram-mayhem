//! Honest Expected-Value (EV) Reroll Engine (`v0.60.0`, 3-card and 4-card offers).
//! Zero Headliners, zero Hacked Reroll — purely evaluates real remaining same-rarity pool EV
//! for the current champion and build.

use serde::{Deserialize, Serialize};
use std::collections::HashSet;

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
    pub code: String,  // "FAV" | "COMBO" | "BEST" | "REROLL" | "SCORE"
    pub label: String,
    pub tone: String,  // "fav" | "combo" | "best" | "reroll" | "neutral"
    pub ev_delta: i32,
    #[serde(default)]
    pub tip: Option<String>,
}

/// Evaluates honest EV reroll decision for a single offered slot within a 3- or 4-card offer.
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
    let is_best = req.all_slots.len() >= 2 && req.slot.score == top_score;
    let lead = (top_score - second_score).max(0);
    let is_four_card = req.all_slots.len() >= 4;

    let shown_ids: HashSet<&str> = req.all_slots.iter().map(|s| s.id.as_str()).collect();
    let picked_ids: HashSet<&str> = req.picked_ids.iter().map(|s| s.as_str()).collect();

    // Real remaining same-rarity pool for this champion/build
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
    same_pool.sort_unstable_by(|a, b| b.cmp(a));

    let expected_same = if same_pool.is_empty() {
        56.0
    } else {
        same_pool.iter().map(|&s| s as f64).sum::<f64>() / same_pool.len() as f64
    };
    let top20 = same_pool
        .get((same_pool.len() as f64 * 0.20) as usize)
        .copied()
        .unwrap_or(74);
    let top35 = same_pool
        .get((same_pool.len() as f64 * 0.35) as usize)
        .copied()
        .unwrap_or(64);

    // 4-card offers have slightly higher keep bar (+2) since 1 extra card is visible
    let keep_threshold = (top35 + if is_four_card { 2 } else { 0 }).clamp(58, 76);

    // Hard traps are ALWAYS rerolled
    if req.slot.is_hard_trap {
        let ev_delta = (expected_same - req.slot.score as f64).round().max(10.0) as i32;
        return RerollVerdict {
            code: "REROLL".into(),
            label: format!("↻ REROLL (+{})", ev_delta),
            tone: "reroll".into(),
            ev_delta,
            tip: Some("Pułapka pod tego bohatera — przerolluj ten slot.".into()),
        };
    }

    // Active card-to-card combo on a strong card -> COMBO
    if req.slot.has_combo && req.slot.score >= keep_threshold {
        return RerollVerdict {
            code: "COMBO".into(),
            label: format!("COMBO · {}", req.slot.score),
            tone: "combo".into(),
            ev_delta: 0,
            tip: None,
        };
    }

    // Never tell the player to reroll a genuinely strong / top-20% card!
    if is_best && (req.slot.score >= keep_threshold || req.slot.score >= top20) {
        return RerollVerdict {
            code: "BEST".into(),
            label: if lead >= 8 {
                format!("#1 BIERZ (+{})", lead)
            } else {
                format!("#1 BIERZ · {}", req.slot.score)
            },
            tone: "best".into(),
            ev_delta: 0,
            tip: None,
        };
    }

    let ev_delta = (expected_same - req.slot.score as f64).round() as i32;

    // Never defend weak offers: if ALL cards are below keep_threshold or EV gain >= +4 -> REROLL
    if ev_delta >= 4 || top_score < keep_threshold {
        return RerollVerdict {
            code: "REROLL".into(),
            label: if ev_delta >= 7 {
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
