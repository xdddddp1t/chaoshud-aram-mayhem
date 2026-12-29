//! Modular Native Rust Card Engine (`v0.70.0`) — ARAM: Mayhem.
//!
//! Architecture:
//! - `dataset.rs`: `OnceLock` in-memory static JSON catalogs (augments, champions, items, combos) + neutral mechanics-first baseline
//! - `anti_trap.rs`: hard kit validation & trap penalties (manaless, on-hit mages, ally-heal, AD/AP mismatch, converters & upgrades)
//! - `synergy.rs`: STRICT synergies ONLY with champion passive or already-picked cards (incl. symmetric flat <-> % pairs, zero synergyGroups)
//! - `live_context.rs`: real-time stat chains (e.g. H&S -> Sword of Blossoming Dawn -> AS -> Purist -> AH), owned items & enemy live builds
//! - `scoring.rs`: full card ranking (champion/build fit, enemy comp+builds, live stats/items, stage 1..4, Howling Abyss mods, max 2 short PL reasons)
//! - `reroll.rs`: honest EV reroll engine for 3- and 4-card offers (never rerolls on negative EV, favorite is icon-only)
//! - `item_adapter.rs`: role-aware item adaptation for quests, upgrades, Apex Inventor, and converter bridges
//! - `ocr_match.rs`: native Polish/English OCR name & tooltip matching with ambiguity rejection

pub mod anti_trap;
pub mod combos;
pub mod dataset;
pub mod item_adapter;
pub mod live_context;
pub mod ocr_match;
pub mod reroll;
pub mod scoring;
pub mod synergy;
#[cfg(test)]
mod tests_regression;

pub use combos::{get_combo_hunt_targets_rs, ComboHuntTargetRs};
pub use dataset::{
    empirical_bayes_wr, percentile_in_sorted, update_live_meta, LiveMayhemMeta,
};
pub use item_adapter::{
    build_riot_item_set_rs, get_augment_adapted_items_rs, get_counter_recommendations_rs,
    AdaptedItemRecRs, CounterRecRs, RiotItemSetRs,
};
pub use ocr_match::{
    match_augment_from_text_rs, match_augment_from_tooltip_lines_rs, OcrMatchResult,
};
pub use reroll::{evaluate_reroll_decision_rs, RerollEvalRequest, RerollVerdict};
pub use scoring::{rank_augments_rs, RankAugmentsRequest, RankedAugmentScore};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NormalizedBaselineRs {
    pub shrunk_wr: f64,
    pub percentile: f64,
    pub baseline_score: i32,
    pub confidence_level: String,
}

/// Empirical Bayes shrunk winrate + per-rarity percentile helper (kept for IPC backwards compatibility).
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

#[cfg(test)]
mod tests {
    use super::dataset::get_dataset;
    use super::reroll::AugmentPoolEntry;
    use super::*;

    fn make_req(champ: &str, build: &str) -> RankAugmentsRequest {
        RankAugmentsRequest {
            champion_id: champ.into(),
            build_id: build.into(),
            stage: 1,
            ..Default::default()
        }
    }

    #[test]
    fn test_dataset_loads_once_and_populates_all_catalogs() {
        let ds = get_dataset();
        assert!(ds.augments.len() > 200, "Expected 200+ augments in OnceLock");
        assert!(ds.champions.len() > 160, "Expected 160+ champions in OnceLock");
        assert!(ds.items_by_key.len() > 150, "Expected 150+ items in OnceLock");
        assert!(!ds.combos.is_empty(), "Expected combos.json loaded");
    }

    #[test]
    fn test_manaless_champion_penalizes_mana_augments() {
        let req = make_req("Yasuo", "adc_crit");
        let ranked = rank_augments_rs(&req);
        let mana_cards: Vec<&RankedAugmentScore> = ranked
            .iter()
            .filter(|a| a.id.contains("mind_to_matter") || a.id.contains("overflow"))
            .collect();
        assert!(!mana_cards.is_empty(), "Should find mana augments in catalog");
        for mc in mana_cards {
            assert!(mc.is_hard_trap, "Mana card {} must be hard trap on Yasuo", mc.id);
            assert!(mc.score <= 37, "Trap score must be capped <= 37, got {}", mc.score);
            assert_eq!(mc.letter_tier, "D");
        }
    }

    #[test]
    fn test_ap_mage_penalizes_onhit_and_ad_traps() {
        let req = make_req("Lux", "ap_burst");
        let ranked = rank_augments_rs(&req);
        let ds = get_dataset();
        let onhit_card = ranked
            .iter()
            .find(|r| {
                ds.augment_by_id
                    .get(&r.id)
                    .map(|&i| ds.augments[i].profile.is_on_hit_payload)
                    .unwrap_or(false)
            })
            .expect("Must find at least one on-hit payload card");
        assert!(onhit_card.is_hard_trap, "On-hit card {} must be hard trap on Lux", onhit_card.id);
        assert!(onhit_card.score <= 37);
    }

    #[test]
    fn test_enchanter_vs_non_enchanter_ally_heal_amp() {
        let soraka = rank_augments_rs(&make_req("Soraka", "enchanter"));
        let zed = rank_augments_rs(&make_req("Zed", "ad_lethality"));
        let ds = get_dataset();
        let ally_heal_id = ds
            .augments
            .iter()
            .find(|a| a.profile.scales_heal_shield && !a.profile.works_on_self_heal_shield)
            .map(|a| a.id.clone())
            .expect("Must find ally-only heal/shield card");
        let s_card = soraka.iter().find(|x| x.id == ally_heal_id).unwrap();
        let z_card = zed.iter().find(|x| x.id == ally_heal_id).unwrap();
        assert!(!s_card.is_hard_trap, "Soraka should love ally heal/shield card");
        assert!(z_card.is_hard_trap, "Zed must treat ally heal/shield card as hard trap");
        assert!(s_card.score > z_card.score + 20);
    }

    #[test]
    fn test_max_two_short_reasons_and_strict_synergies_only() {
        let mut req = make_req("Brand", "ap_burn");
        req.enemy_ids = vec!["DrMundo".into(), "Ornn".into(), "Sion".into()];
        let ranked = rank_augments_rs(&req);
        for item in &ranked {
            assert!(
                item.reasons.len() <= 2,
                "Card {} has {} reasons (max 2 allowed)",
                item.id,
                item.reasons.len()
            );
            for syn in &item.active_synergies {
                assert!(
                    syn.kind == "passive" || syn.kind == "card",
                    "Invalid synergy kind: {}",
                    syn.kind
                );
            }
        }
    }

    #[test]
    fn test_ev_reroll_three_weak_cards_recommends_reroll_and_protects_strong_card() {
        let pool: Vec<AugmentPoolEntry> = (0..25)
            .map(|i| AugmentPoolEntry {
                id: format!("g_{}", i),
                tier: "Gold".into(),
                score: 50 + (i * 2),
                is_favorite: false,
                has_combo: false,
                is_hard_trap: false,
            })
            .collect();

        // Scenario A: 3 weak cards with higher pool EV -> REROLL
        let weak_slots = vec![
            AugmentPoolEntry { id: "w1".into(), tier: "Gold".into(), score: 42, is_favorite: false, has_combo: false, is_hard_trap: false },
            AugmentPoolEntry { id: "w2".into(), tier: "Gold".into(), score: 46, is_favorite: false, has_combo: false, is_hard_trap: false },
            AugmentPoolEntry { id: "w3".into(), tier: "Gold".into(), score: 50, is_favorite: false, has_combo: false, is_hard_trap: false },
        ];
        let v_weak = evaluate_reroll_decision_rs(&RerollEvalRequest {
            slot: weak_slots[0].clone(),
            all_slots: weak_slots,
            ranked_pool: pool.clone(),
            picked_ids: vec![],
        });
        assert_eq!(v_weak.code, "REROLL", "Weak offer must suggest REROLL");

        // Scenario B: 1 top S+ card in 4-card offer -> BEST (never reroll top card!)
        let strong_slots = vec![
            AugmentPoolEntry { id: "top".into(), tier: "Gold".into(), score: 92, is_favorite: false, has_combo: false, is_hard_trap: false },
            AugmentPoolEntry { id: "m1".into(), tier: "Gold".into(), score: 62, is_favorite: false, has_combo: false, is_hard_trap: false },
            AugmentPoolEntry { id: "m2".into(), tier: "Gold".into(), score: 55, is_favorite: false, has_combo: false, is_hard_trap: false },
            AugmentPoolEntry { id: "m3".into(), tier: "Gold".into(), score: 44, is_favorite: false, has_combo: false, is_hard_trap: false },
        ];
        let v_top = evaluate_reroll_decision_rs(&RerollEvalRequest {
            slot: strong_slots[0].clone(),
            all_slots: strong_slots,
            ranked_pool: pool,
            picked_ids: vec![],
        });
        assert_eq!(v_top.code, "BEST", "Top S+ card must NEVER be rerolled");
    }

    #[test]
    fn test_ocr_matcher_polish_and_english() {
        let en = match_augment_from_text_rs("Jeweled Gauntlet", Some("Prismatic"));
        assert!(en.is_some());
        assert_eq!(en.unwrap().augment_id, "jeweled_gauntlet");

        let pl = match_augment_from_text_rs("AD-AP-tacja", Some("Silver"));
        assert!(pl.is_some());
        assert_eq!(pl.unwrap().augment_id, "adapt");
    }

    #[test]
    fn test_empirical_bayes_shrinkage() {
        let shrunk = empirical_bayes_wr(100.0, 2.0, 150.0);
        assert!((shrunk - 50.65).abs() < 0.1);
        let hunts = get_combo_hunt_targets_rs(&["apex_inventor".into()], None);
        assert!(!hunts.is_empty(), "Apex Inventor must have real card combo hunt targets");
    }
}
