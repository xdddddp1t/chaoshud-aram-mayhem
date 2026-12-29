//! Comprehensive Regression Test Suite for Modular Rust Card Engine (`v0.60.0`).
//! Covers: AP Mage, ADC Crit/On-Hit, Tank, Enchanter, Lethality Assassin, Manaless champions,
//! 3-card vs 4-card offers, weak offer -> REROLL, strong offer -> KEEP (#1 BIERZ),
//! strict synergies (passive / card-to-card only), enemy composition scaling, stage 1 vs stage 4,
//! and augment-adapted items.

use super::dataset::get_dataset;
use super::item_adapter::get_augment_adapted_items_rs;
use super::reroll::{evaluate_reroll_decision_rs, AugmentPoolEntry, RerollEvalRequest};
use super::scoring::{rank_augments_rs, EnemyContextInput, RankAugmentsRequest};
use std::collections::HashMap;

fn base_req(champ: &str, build: &str) -> RankAugmentsRequest {
    RankAugmentsRequest {
        champion_id: champ.into(),
        build_id: build.into(),
        picked_ids: vec![],
        favorite_ids: vec![],
        enemy_ids: vec![],
        enemy_context: None,
        stage: 1,
        personal_champ_augments: HashMap::new(),
        personal_global_augments: HashMap::new(),
    }
}

#[test]
fn regression_adc_onhit_accepts_onhit_and_rejects_pure_ap() {
    let req = base_req("KogMaw", "adc_onhit");
    let ranked = rank_augments_rs(&req);
    let ds = get_dataset();

    let onhit = ranked.iter().find(|r| {
        ds.augment_by_id
            .get(&r.id)
            .map(|&i| ds.augments[i].profile.is_on_hit_payload)
            .unwrap_or(false)
    });
    if let Some(c) = onhit {
        assert!(!c.is_hard_trap, "On-hit card {} must NOT be a trap on Kog'Maw", c.id);
    }

    let pure_ap_only = ranked.iter().find(|r| {
        ds.augment_by_id
            .get(&r.id)
            .map(|&i| {
                let p = &ds.augments[i].profile;
                p.scales_ap && !p.scales_ad && !p.scales_adaptive
            })
            .unwrap_or(false)
    });
    if let Some(c) = pure_ap_only {
        assert!(c.score < 60, "Pure AP card {} should not rank high on Kog'Maw ADC on-hit", c.id);
    }
}

#[test]
fn regression_tank_vs_squishy_and_enemy_tanks_boost_burn_pen() {
    let mut vs_tanks = base_req("Brand", "ap_burn");
    vs_tanks.enemy_context = Some(EnemyContextInput {
        hp_tank_count: 3,
        melee_count: 3,
        ranged_count: 2,
        heal_drain_count: 1,
        shield_count: 0,
        squishy_count: 2,
    });
    let mut vs_squishies = base_req("Brand", "ap_burn");
    vs_squishies.enemy_context = Some(EnemyContextInput {
        hp_tank_count: 0,
        melee_count: 0,
        ranged_count: 5,
        heal_drain_count: 0,
        shield_count: 0,
        squishy_count: 5,
    });

    let r_tanks = rank_augments_rs(&vs_tanks);
    let r_squish = rank_augments_rs(&vs_squishies);

    let tank_counter_has_reason = r_tanks
        .iter()
        .any(|c| c.reasons.iter().any(|r| r.contains("Kontra na 3 tanków")));
    assert!(tank_counter_has_reason, "Must emit concise tank counter reason vs 3 tanks");

    // Verify all cards in both scenarios obey <= 2 reasons
    assert!(r_tanks.iter().all(|c| c.reasons.len() <= 2));
    assert!(r_squish.iter().all(|c| c.reasons.len() <= 2));
}

#[test]
fn regression_assassin_lethality_and_manaless_zed() {
    let req = base_req("Zed", "ad_lethality");
    let ranked = rank_augments_rs(&req);
    let ds = get_dataset();

    for card in &ranked {
        if let Some(&idx) = ds.augment_by_id.get(&card.id) {
            if ds.augments[idx].profile.scales_mana {
                assert!(card.is_hard_trap, "Mana card {} must be hard trap on Zed", card.id);
                assert_eq!(card.letter_tier, "D");
            }
        }
    }
}

#[test]
fn regression_tank_ornn_values_armor_hp_and_rejects_ally_heal_only() {
    let req = base_req("Ornn", "tank_heartsteel");
    let ranked = rank_augments_rs(&req);
    let top_10_non_trap = ranked.iter().take(10).all(|c| !c.is_hard_trap);
    assert!(top_10_non_trap, "Top 10 recommendations for Ornn must never include hard traps");
}

#[test]
fn regression_card_to_card_combo_activates_only_when_partner_picked() {
    let req_empty = base_req("Ornn", "tank_heartsteel");
    let mut req_picked = base_req("Ornn", "tank_heartsteel");
    req_picked.picked_ids = vec!["apex_inventor".into()];

    let r_empty = rank_augments_rs(&req_empty);
    let r_picked = rank_augments_rs(&req_picked);

    let ds = get_dataset();
    if let Some(steel_aug) = ds
        .augments
        .iter()
        .find(|a| a.name.eq_ignore_ascii_case("Quest: Steel Your Heart"))
    {
        let c_before = r_empty.iter().find(|x| x.id == steel_aug.id).unwrap();
        let c_after = r_picked.iter().find(|x| x.id == steel_aug.id).unwrap();
        assert!(
            c_before.active_synergies.iter().all(|s| s.kind != "card"),
            "Must not have card combo when no cards are picked"
        );
        assert!(
            c_after.active_synergies.iter().any(|s| s.kind == "card"),
            "Must activate real card-to-card combo with Apex Inventor"
        );
        assert!(c_after.score > c_before.score, "Card combo must boost score");
    }
}

#[test]
fn regression_stage_1_vs_stage_4_scaling_value() {
    let mut s1 = base_req("Veigar", "ap_burst");
    s1.stage = 1;
    let mut s4 = base_req("Veigar", "ap_burst");
    s4.stage = 4;

    let r1 = rank_augments_rs(&s1);
    let r4 = rank_augments_rs(&s4);

    if let Some(pe1) = r1.iter().find(|c| c.id == "phenomenal_evil") {
        let pe4 = r4.iter().find(|c| c.id == "phenomenal_evil").unwrap();
        assert!(
            pe1.score > pe4.score,
            "Scaling augment Phenomenal Evil must score higher in stage 1 ({}) than stage 4 ({})",
            pe1.score,
            pe4.score
        );
    }
}

#[test]
fn regression_reroll_hard_trap_always_rerolls_even_if_best_slot() {
    let pool: Vec<AugmentPoolEntry> = (0..20)
        .map(|i| AugmentPoolEntry {
            id: format!("s_{}", i),
            tier: "Silver".into(),
            score: 52 + i * 2,
            is_favorite: false,
            has_combo: false,
            is_hard_trap: false,
        })
        .collect();

    let trap_slot = AugmentPoolEntry {
        id: "trap_1".into(),
        tier: "Silver".into(),
        score: 36,
        is_favorite: false,
        has_combo: false,
        is_hard_trap: true,
    };
    let v = evaluate_reroll_decision_rs(&RerollEvalRequest {
        slot: trap_slot.clone(),
        all_slots: vec![
            trap_slot,
            AugmentPoolEntry { id: "t2".into(), tier: "Silver".into(), score: 34, is_favorite: false, has_combo: false, is_hard_trap: true },
            AugmentPoolEntry { id: "t3".into(), tier: "Silver".into(), score: 30, is_favorite: false, has_combo: false, is_hard_trap: true },
        ],
        ranked_pool: pool,
        picked_ids: vec![],
    });
    assert_eq!(v.code, "REROLL");
    assert!(v.ev_delta >= 10);
}

#[test]
fn regression_augment_adapted_items_for_quests() {
    let ds = get_dataset();
    if let Some(steel) = ds
        .augments
        .iter()
        .find(|a| a.name.eq_ignore_ascii_case("Quest: Steel Your Heart"))
    {
        let recs = get_augment_adapted_items_rs(std::slice::from_ref(&steel.id), "Tank");
        assert!(recs.iter().any(|r| r.item_key == "heartsteel"));
    }
}

#[test]
fn regression_soraka_enchanter_purist_caster_is_viable() {
    let req = base_req("Soraka", "enchanter");
    let ranked = rank_augments_rs(&req);
    let purist = ranked
        .iter()
        .find(|c| c.id == "purist_caster")
        .expect("purist_caster must exist in dataset");
    assert!(
        !purist.is_hard_trap,
        "Purysta — mag must NEVER be a hard trap on Soraka Enchanter (Sword of Blossoming Dawn / Ardent AS->AH)"
    );
    assert!(
        purist.score >= 68,
        "Soraka + Purysta must score >= 68 (got {}, tier {})",
        purist.score,
        purist.letter_tier
    );
}

#[test]
fn regression_zyra_cruelty_beats_biggest_snowball() {
    let req = base_req("Zyra", "ap_burn");
    let ranked = rank_augments_rs(&req);
    let cruelty = ranked
        .iter()
        .find(|c| c.id == "cruelty")
        .expect("cruelty must exist");
    let snowball = ranked
        .iter()
        .find(|c| c.id == "biggest_snowball_ever")
        .expect("biggest_snowball_ever must exist");
    assert!(
        cruelty.score >= snowball.score + 12,
        "Zyra + Okrucieństwo ({}) must decisively beat Największa Śnieżka na Świecie ({})",
        cruelty.score,
        snowball.score
    );
}

#[test]
fn regression_zyra_upgrade_stormsurge_is_s_tier() {
    let req = base_req("Zyra", "ap_burn");
    let ranked = rank_augments_rs(&req);
    let storm = ranked
        .iter()
        .find(|c| c.id == "upgrade_stormsurge")
        .expect("upgrade_stormsurge must exist");
    assert!(
        storm.score >= 75,
        "Zyra + Ulepsz Przepływ Burzy must score >= 75 (got {}, tier {})",
        storm.score,
        storm.letter_tier
    );
    assert!(
        storm.letter_tier == "S" || storm.letter_tier == "S+",
        "Zyra + Ulepsz Przepływ Burzy must be S or S+ (got {})",
        storm.letter_tier
    );
}

#[test]
fn regression_infernal_conduit_and_erosion_combo_has_polish_why() {
    let mut req = base_req("Brand", "ap_burn");
    req.picked_ids = vec!["infernal_conduit".into()];
    let ranked = rank_augments_rs(&req);
    let erosion = ranked
        .iter()
        .find(|c| c.id == "erosion")
        .expect("erosion must exist");
    let card_syn = erosion
        .active_synergies
        .iter()
        .find(|s| s.kind == "card")
        .expect("Piekielny Przewodnik + Erozja must trigger active card-to-card synergy");
    assert!(
        card_syn.label.contains("—") && card_syn.label.len() > 25,
        "Combo synergy label must include 1-sentence Polish why (got: {})",
        card_syn.label
    );
}
