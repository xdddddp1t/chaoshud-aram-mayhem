//! Honest Expected-Value (EV) Reroll Engine (`v0.70.0`, 3-card and 4-card offers).
//! Rules:
//! - `is_favorite` is strictly a display icon — NEVER overrides reroll decisions or masks traps!
//! - Hard traps are ALWAYS rerolled, with an HONEST `ev_delta` (never fabricated `>= 10`).
//! - Non-trap cards are NEVER recommended to reroll when expected value `ev_delta <= 0`.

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
    pub code: String, // "COMBO" | "BEST" | "REROLL" | "SCORE"
    pub label: String,
    pub tone: String, // "combo" | "best" | "reroll" | "neutral"
    pub ev_delta: i32,
    #[serde(default)]
    pub tip: Option<String>,
}

/// Evaluates honest EV reroll decision for a single offered slot within a 3- or 4-card offer.
pub fn evaluate_reroll_decision_rs(req: &RerollEvalRequest) -> RerollVerdict {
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
        req.slot.score as f64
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

    // Honest EV difference (can be negative when remaining pool is weaker than current slot!)
    let ev_delta = (expected_same - req.slot.score as f64).round() as i32;

    // 1. Hard traps are ALWAYS rerolled (even if marked as favorite!), with honest `ev_delta`
    if req.slot.is_hard_trap {
        let label = if ev_delta > 0 {
            format!("↻ REROLL (+{})", ev_delta)
        } else {
            "↻ REROLL".to_string()
        };
        let tip = if req.slot.is_favorite {
            "Ulubiona karta, ale na tym bohaterze to pułapka — przerolluj ten slot.".into()
        } else {
            "Pułapka pod tego bohatera — przerolluj ten slot.".into()
        };
        return RerollVerdict {
            code: "REROLL".into(),
            label,
            tone: "reroll".into(),
            ev_delta,
            tip: Some(tip),
        };
    }

    // 2. Active card-to-card combo on a strong card -> COMBO
    if req.slot.has_combo && req.slot.score >= keep_threshold {
        return RerollVerdict {
            code: "COMBO".into(),
            label: format!("COMBO · {}", req.slot.score),
            tone: "combo".into(),
            ev_delta,
            tip: None,
        };
    }

    // 3. Never tell the player to reroll a genuinely strong / top-20% best card
    if is_best && (req.slot.score >= keep_threshold || req.slot.score >= top20) {
        return RerollVerdict {
            code: "BEST".into(),
            label: if lead >= 8 {
                format!("#1 BIERZ (+{})", lead)
            } else {
                format!("#1 BIERZ · {}", req.slot.score)
            },
            tone: "best".into(),
            ev_delta,
            tip: None,
        };
    }

    // 4. Honest EV reroll check: NEVER recommend REROLL when expected value is negative or zero!
    if ev_delta >= 4 || (top_score < keep_threshold && ev_delta >= 2) {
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

    // 5. Otherwise if this is the best card in the offer (and reroll wasn't EV-positive), recommend keeping it!
    // Prevents discontinuity when pool average is `slot + 1` (ev_delta = +1 -> still BEST, not neutral SCORE).
    if is_best {
        return RerollVerdict {
            code: "BEST".into(),
            label: if lead >= 8 {
                format!("#1 BIERZ (+{})", lead)
            } else {
                format!("#1 BIERZ · {}", req.slot.score)
            },
            tone: "best".into(),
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
