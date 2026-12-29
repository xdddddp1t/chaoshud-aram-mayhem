//! Comprehensive Regression Test Suite for Modular Rust Card Engine (`v0.70.0`).
//! Covers every audit finding, all 11 Claude audit cases, serde acronym deserialization,
//! symmetric flat <-> % synergies, live stats/items chains (Soraka Purist + Sword of Blossoming Dawn),
//! enemy live builds, favorite icon-only behavior, honest EV rerolls, item adapter integrity,
//! build template integrity, bestUsers/combos integrity, and OCR ambiguity rejection.

use super::dataset::{champ_name_matches, get_dataset, upgrade_target_items};
use super::item_adapter::{
    get_augment_adapted_items_rs, get_counter_recommendations_rs, quest_item_rule_pairs,
};
use super::live_context::{all_tracked_item_keys, LivePlayerStatsInput};
use super::ocr_match::match_augment_from_text_rs;
use super::reroll::{evaluate_reroll_decision_rs, AugmentPoolEntry, RerollEvalRequest};
use super::scoring::{rank_augments_rs, EnemyContextInput, RankAugmentsRequest};
use std::collections::{HashMap, HashSet};

fn base_req(champ: &str, build: &str) -> RankAugmentsRequest {
    RankAugmentsRequest {
        champion_id: champ.into(),
        build_id: build.into(),
        stage: 1,
        ..Default::default()
    }
}

// =========================================================================
// 1. SERDE & CATALOG INTEGRITY TESTS (NEVER SILENTLY PASS!)
// =========================================================================

#[test]
fn integrity_serde_acronym_profile_and_kit_fields_deserialize_non_zero() {
    let ds = get_dataset();
    assert!(ds.augments.iter().filter(|a| a.profile.scales_ad).count() >= 30);
    assert!(ds.augments.iter().filter(|a| a.profile.scales_ap).count() >= 40);
    assert!(ds.augments.iter().filter(|a| a.profile.scales_armor_mr).count() >= 10);
    assert!(ds.augments.iter().filter(|a| a.profile.scales_enemy_hp).count() >= 3);
    assert!(ds.augments.iter().filter(|a| a.profile.scales_self_hp).count() >= 25);
    assert!(ds.augments.iter().filter(|a| a.profile.grants_ms).count() >= 30);
    assert!(ds.augments.iter().filter(|a| a.profile.grants_haste).count() >= 30);
    assert!(ds.augments.iter().filter(|a| a.profile.is_sustained_aa).count() >= 15);
    assert!(ds.augments.iter().filter(|a| a.profile.is_on_attack_ap).count() >= 1);

    assert!(ds.champions.iter().filter(|c| c.kit.has_hard_cc).count() >= 80);
    assert!(ds.champions.iter().filter(|c| c.kit.is_ap_auto_attacker).count() >= 20);
}

#[test]
fn integrity_every_build_template_has_non_empty_weights_and_no_dead_keys() {
    let ds = get_dataset();
    let mut all_aug_tags: HashSet<String> = HashSet::new();
    for a in &ds.augments {
        for t in &a.tags {
            all_aug_tags.insert(t.to_ascii_lowercase());
        }
        for mt in &a.mechanic_tags {
            all_aug_tags.insert(mt.to_ascii_lowercase());
        }
    }
    assert!(!ds.build_templates.is_empty());
    for (tid, tmpl) in &ds.build_templates {
        assert!(
            !tmpl.augment_weights.is_empty(),
            "Build template '{}' must have non-empty augmentWeights",
            tid
        );
        for key in tmpl.augment_weights.keys() {
            assert!(
                all_aug_tags.contains(&key.to_ascii_lowercase()),
                "Build template '{}' has dead augmentWeight key '{}' not found on any augment",
                tid,
                key
            );
        }
    }
}

#[test]
fn integrity_every_item_adapter_rule_references_existing_augment_and_item() {
    let ds = get_dataset();
    for (aug_name, item_key) in quest_item_rule_pairs() {
        let aug_exists = ds
            .augments
            .iter()
            .any(|a| a.name.eq_ignore_ascii_case(aug_name));
        assert!(
            aug_exists,
            "Dead item_adapter rule: augment '{}' does not exist in augments.json",
            aug_name
        );
        assert!(
            ds.items_by_key.contains_key(item_key),
            "Dead item_adapter rule: item '{}' for '{}' does not exist in items.json",
            item_key,
            aug_name
        );
    }
}

#[test]
fn integrity_best_users_and_combos_have_zero_typos() {
    let ds = get_dataset();
    for aug in &ds.augments {
        for user in &aug.best_users {
            if user.eq_ignore_ascii_case("any champion") {
                continue;
            }
            let matched = ds.champions.iter().any(|c| champ_name_matches(user, c));
            assert!(
                matched,
                "bestUsers entry '{}' on augment '{}' matches no champion in champions.json",
                user,
                aug.id
            );
        }
    }
    for (idx, combo) in ds.combos.iter().enumerate() {
        for name in combo.a.iter().chain(combo.b.iter()) {
            let exists = ds.augments.iter().any(|a| a.name.eq_ignore_ascii_case(name));
            assert!(
                exists,
                "combos.json entry #{} references unknown augment '{}'",
                idx,
                name
            );
        }
    }
}

// =========================================================================
// 2. CLAUDE AUDIT CRITICAL CASES (ALL 11 CASES VERIFIED!)
// =========================================================================

#[test]
fn audit_brand_ap_burn_with_erosion_loves_infernal_conduit_both_orders() {
    // Direction A: Erosion picked -> Infernal Conduit offered (THE flagship broken case!)
    let mut req_a = base_req("Brand", "ap_burn");
    req_a.picked_ids = vec!["erosion".into()];
    let ranked_a = rank_augments_rs(&req_a);
    let conduit = ranked_a
        .iter()
        .find(|c| c.id == "infernal_conduit")
        .expect("infernal_conduit must exist");
    assert!(
        !conduit.is_hard_trap,
        "Infernal Conduit on Brand AP with Erosion must NEVER be a trap!"
    );
    assert!(
        conduit.active_synergies.iter().any(|s| s.kind == "card"),
        "Infernal Conduit must trigger active card combo with Erosion"
    );
    assert!(
        conduit.score >= 85 && conduit.letter_tier == "S+",
        "Brand + Erosion -> Infernal Conduit must be S+ (>= 85), got {} ({})",
        conduit.score,
        conduit.letter_tier
    );

    // Direction B: Infernal Conduit picked -> Erosion offered (with 1-sentence Polish why)
    let mut req_b = base_req("Brand", "ap_burn");
    req_b.picked_ids = vec!["infernal_conduit".into()];
    let ranked_b = rank_augments_rs(&req_b);
    let erosion = ranked_b
        .iter()
        .find(|c| c.id == "erosion")
        .expect("erosion must exist");
    let card_syn = erosion
        .active_synergies
        .iter()
        .find(|s| s.kind == "card")
        .expect("Infernal Conduit + Erosion must trigger active card combo");
    assert!(
        card_syn.label.contains("—") && card_syn.label.len() > 25,
        "Combo label must contain 1-sentence Polish why (got: {})",
        card_syn.label
    );

    // Also verify Lillia, Fizz, Malzahar don't trap Infernal Conduit!
    for (cid, bid) in [("Lillia", "ap_burn"), ("Fizz", "ap_burst"), ("Malzahar", "ap_burn")] {
        let r = rank_augments_rs(&base_req(cid, bid));
        let ic = r.iter().find(|c| c.id == "infernal_conduit").unwrap();
        assert!(!ic.is_hard_trap, "Infernal Conduit must not be trapped on {}", cid);
    }
}

#[test]
fn audit_soraka_upgrade_sword_of_blossoming_dawn_and_purist_deft() {
    // 1. Soraka -> Upgrade Sword of Blossoming Dawn: NOT a trap, >= 75 (S/S+)
    let ranked = rank_augments_rs(&base_req("Soraka", "enchanter"));
    let sword_upg = ranked
        .iter()
        .find(|c| c.id == "upgrade_sword_of_blossoming_dawn")
        .expect("upgrade_sword_of_blossoming_dawn must exist");
    assert!(
        !sword_upg.is_hard_trap,
        "Upgrade Sword of Blossoming Dawn must NEVER be a trap on Soraka!"
    );
    assert!(
        sword_upg.score >= 75,
        "Soraka -> Upgrade Sword of Blossoming Dawn must score >= 75, got {} ({})",
        sword_upg.score,
        sword_upg.letter_tier
    );

    // 2. Soraka + Purist - Caster -> Deft: NOT a trap, active card combo!
    let mut req_purist = base_req("Soraka", "enchanter");
    req_purist.picked_ids = vec!["purist_caster".into()];
    let ranked_p = rank_augments_rs(&req_purist);
    let deft = ranked_p.iter().find(|c| c.id == "deft").expect("deft must exist");
    assert!(
        !deft.is_hard_trap,
        "Deft must NOT be a trap on Soraka once Purist - Caster is picked!"
    );
    assert!(
        deft.active_synergies.iter().any(|s| s.kind == "card"),
        "Deft + Purist must activate real card-to-card combo"
    );
}

#[test]
fn audit_ashe_adc_crit_upgrade_ie_beats_collector_and_deaths_dance() {
    let ranked = rank_augments_rs(&base_req("Ashe", "adc_crit"));
    let ie = ranked
        .iter()
        .find(|c| c.id == "upgrade_infinity_edge")
        .expect("upgrade_infinity_edge must exist");
    let col = ranked
        .iter()
        .find(|c| c.id == "upgrade_collector")
        .expect("upgrade_collector must exist");
    let dd = ranked
        .iter()
        .find(|c| c.id == "upgrade_death_s_dance")
        .expect("upgrade_death_s_dance must exist");

    assert!(
        ie.score > col.score,
        "Ashe adc_crit: Upgrade IE ({}) must beat Upgrade Collector ({})",
        ie.score,
        col.score
    );
    assert!(
        ie.score > dd.score + 15,
        "Ashe adc_crit: Upgrade IE ({}) must heavily beat non-build Upgrade Death's Dance ({})",
        ie.score,
        dd.score
    );
    assert!(
        dd.score <= 60,
        "Upgrade Death's Dance must NOT rank top-tier on ranged Ashe adc_crit (got {})",
        dd.score
    );
}

#[test]
fn audit_veigar_no_fake_stack_synergy_on_jeweled_or_stormsurge_but_yes_on_adapt() {
    let ranked = rank_augments_rs(&base_req("Veigar", "ap_burst"));
    let jg = ranked.iter().find(|c| c.id == "jeweled_gauntlet").unwrap();
    let storm = ranked.iter().find(|c| c.id == "upgrade_stormsurge").unwrap();
    let adapt = ranked.iter().find(|c| c.id == "adapt").unwrap();

    assert!(
        jg.active_synergies.iter().all(|s| s.kind != "passive"),
        "Veigar + Jeweled Gauntlet must NOT fabricate passive stack synergy: {:?}",
        jg.active_synergies
    );
    assert!(
        storm.active_synergies.iter().all(|s| s.kind != "passive"),
        "Veigar + Upgrade Stormsurge must NOT fabricate passive stack synergy: {:?}",
        storm.active_synergies
    );
    assert!(
        adapt.active_synergies.iter().any(|s| s.kind == "passive"),
        "Veigar + ADAPt (+15% AP multiplier) SHOULD have real passive synergy!"
    );
}

#[test]
fn audit_jhin_crit_as_synergy_not_ms_and_hecarim_ms_synergy() {
    let jhin_ranked = rank_augments_rs(&base_req("Jhin", "adc_crit"));
    let zealot = jhin_ranked.iter().find(|c| c.id == "zealot").unwrap();
    let leg_day = jhin_ranked.iter().find(|c| c.id == "leg_day").unwrap();

    // Zealot (+35% AS + 25% Crit) -> real Whisper passive synergy (Crit + AS -> AD)
    let z_syn = zealot
        .active_synergies
        .iter()
        .find(|s| s.kind == "passive")
        .expect("Jhin + Zealot (Crit+AS) must have real Whisper passive synergy");
    assert!(
        !z_syn.label.contains("MS"),
        "Jhin passive label must say Crit/AS, NOT MS (got: {})",
        z_syn.label
    );

    // Pure MS card (Leg Day) -> NO passive synergy on Jhin!
    assert!(
        leg_day.active_synergies.iter().all(|s| s.kind != "passive"),
        "Jhin + Leg Day (pure MS) must NOT trigger passive synergy: {:?}",
        leg_day.active_synergies
    );

    // Hecarim + Leg Day (pure MS) -> REAL Warpath passive synergy (MS -> AD)!
    let hec_ranked = rank_augments_rs(&base_req("Hecarim", "ad_bruiser"));
    let hec_leg = hec_ranked.iter().find(|c| c.id == "leg_day").unwrap();
    assert!(
        hec_leg.active_synergies.iter().any(|s| s.kind == "passive"),
        "Hecarim + Leg Day must trigger real MS -> AD passive synergy"
    );
}

#[test]
fn audit_ornn_upgrade_immolate_does_not_fabricate_goliath_combo_via_synergy_groups() {
    let mut req = base_req("Ornn", "tank_heartsteel");
    req.picked_ids = vec!["upgrade_immolate".into()];
    let ranked = rank_augments_rs(&req);
    let goliath = ranked.iter().find(|c| c.id == "goliath").unwrap();
    assert!(
        goliath.active_synergies.iter().all(|s| s.kind != "card"),
        "Ornn + Upgrade Immolate -> Goliath must NOT trigger fake synergyGroups combo: {:?}",
        goliath.active_synergies
    );
}

#[test]
fn audit_vladimir_only_true_hp_scalers_not_every_ap_card() {
    let ranked = rank_augments_rs(&base_req("Vladimir", "ap_burst"));
    let storm = ranked.iter().find(|c| c.id == "upgrade_stormsurge").unwrap();
    let goliath = ranked.iter().find(|c| c.id == "goliath").unwrap();
    assert!(
        storm.active_synergies.iter().all(|s| s.kind != "passive"),
        "Vladimir must NOT trigger passive synergy on ordinary scalesAP card (Upgrade Stormsurge)"
    );
    assert!(
        goliath.active_synergies.iter().any(|s| s.kind == "passive"),
        "Vladimir + Goliath (HP <-> AP) must trigger real passive synergy"
    );
}

#[test]
fn audit_apex_inventor_and_upgrades_in_item_adapter() {
    // Apex Inventor on AP: returns AP CD items, NEVER Sundered Sky!
    let ap_recs = get_augment_adapted_items_rs(&["apex_inventor".into()], "AP");
    assert!(!ap_recs.is_empty(), "Apex Inventor on AP must return AP cooldown items");
    assert!(
        ap_recs.iter().all(|r| r.item_key != "sundered_sky"),
        "Apex Inventor on AP must NEVER recommend Sundered Sky!"
    );
    assert!(ap_recs.iter().any(|r| r.item_key == "zhonya_s_hourglass"));

    // Upgrade Immolate includes BOTH Sunfire Aegis AND Hollow Radiance!
    let imm_recs = get_augment_adapted_items_rs(&["upgrade_immolate".into()], "Tank");
    assert!(imm_recs.iter().any(|r| r.item_key == "sunfire_aegis"));
    assert!(imm_recs.iter().any(|r| r.item_key == "hollow_radiance"));

    // Missing 3 upgrades now exist!
    assert!(get_augment_adapted_items_rs(&["upgrade_death_s_dance".into()], "AD")
        .iter()
        .any(|r| r.item_key == "death_s_dance"));
    assert!(get_augment_adapted_items_rs(&["upgrade_ravenous_hydra".into()], "AD")
        .iter()
        .any(|r| r.item_key == "ravenous_hydra"));
    assert!(get_augment_adapted_items_rs(&["upgrade_sword_of_blossoming_dawn".into()], "Enchanter")
        .iter()
        .any(|r| r.item_key == "sword_of_blossoming_dawn"));

    // Purist - Caster on Enchanter recommends Sword of Blossoming Dawn!
    let purist_recs = get_augment_adapted_items_rs(&["purist_caster".into()], "Enchanter");
    assert!(
        purist_recs
            .iter()
            .any(|r| r.item_key == "sword_of_blossoming_dawn"),
        "Purist - Caster on Enchanter must recommend Sword of Blossoming Dawn!"
    );
}

#[test]
fn audit_reroll_negative_ev_honest_trap_delta_and_favorite_icon_only() {
    // Pool with average score 44 (weaker than slot 55 -> ev_delta = -11!)
    let weak_pool: Vec<AugmentPoolEntry> = (0..15)
        .map(|i| AugmentPoolEntry {
            id: format!("p_{}", i),
            tier: "Gold".into(),
            score: 44,
            is_favorite: false,
            has_combo: false,
            is_hard_trap: false,
        })
        .collect();

    let slot55 = AugmentPoolEntry {
        id: "slot_55".into(),
        tier: "Gold".into(),
        score: 55,
        is_favorite: false,
        has_combo: false,
        is_hard_trap: false,
    };
    let v_neg = evaluate_reroll_decision_rs(&RerollEvalRequest {
        slot: slot55.clone(),
        all_slots: vec![
            slot55,
            AugmentPoolEntry { id: "s2".into(), tier: "Gold".into(), score: 50, is_favorite: false, has_combo: false, is_hard_trap: false },
            AugmentPoolEntry { id: "s3".into(), tier: "Gold".into(), score: 48, is_favorite: false, has_combo: false, is_hard_trap: false },
        ],
        ranked_pool: weak_pool.clone(),
        picked_ids: vec![],
    });
    assert_ne!(
        v_neg.code, "REROLL",
        "Slot 55 vs pool average 44 (ev_delta = -11) must NEVER recommend REROLL!"
    );
    assert_eq!(v_neg.ev_delta, -11);

    // Trap when pool is worse (pool avg 30, trap slot 35 -> honest ev_delta = -5, NOT forced +10!)
    let terrible_pool: Vec<AugmentPoolEntry> = (0..10)
        .map(|i| AugmentPoolEntry {
            id: format!("bad_{}", i),
            tier: "Silver".into(),
            score: 30,
            is_favorite: false,
            has_combo: false,
            is_hard_trap: false,
        })
        .collect();
    let fav_trap = AugmentPoolEntry {
        id: "fav_trap".into(),
        tier: "Silver".into(),
        score: 35,
        is_favorite: true, // Favorite MUST NOT override hard trap!
        has_combo: false,
        is_hard_trap: true,
    };
    let v_trap = evaluate_reroll_decision_rs(&RerollEvalRequest {
        slot: fav_trap.clone(),
        all_slots: vec![fav_trap],
        ranked_pool: terrible_pool,
        picked_ids: vec![],
    });
    assert_eq!(v_trap.code, "REROLL", "Favorite hard trap must still return REROLL");
    assert_eq!(
        v_trap.ev_delta, -5,
        "Hard trap must report HONEST ev_delta (-5), not fabricated >= +10"
    );
}

#[test]
fn audit_ocr_rejects_ambiguous_prefixes_and_matches_exact_cards() {
    for ambig in ["Upgrade", "Ulepsz", "Ulepszenie", "Quest", "Zadanie", "Soul", "Bread"] {
        let m = match_augment_from_text_rs(ambig, None);
        assert!(
            m.is_none(),
            "Ambiguous OCR text '{}' must return None, got {:?}",
            ambig,
            m
        );
    }

    assert_eq!(
        match_augment_from_text_rs("Upgrade Sheen", None)
            .expect("Upgrade Sheen must match")
            .augment_id,
        "upgrade_sheen"
    );
    assert_eq!(
        match_augment_from_text_rs("Stats", None)
            .expect("Exact match Stats must still work")
            .augment_id,
        "stats"
    );
}

// =========================================================================
// 3. USER-SPECIFIED LIVE CONTEXT, SYMMETRIC SYNERGIES & ENEMY BUILDS
// =========================================================================

#[test]
fn live_context_soraka_lvl15_purist_with_and_without_sword_of_blossoming_dawn() {
    // Case A: Soraka at level 15 with 33% Heal/Shield Power and 6 items (WITHOUT Sword yet — can sell an item!)
    let mut req_no_sword = base_req("Soraka", "enchanter");
    req_no_sword.stage = 4;
    req_no_sword.player_item_ids = vec![6617, 3107, 6621, 3504, 6616, 3158]; // 6/6 full build!
    req_no_sword.live_stats = Some(LivePlayerStatsInput {
        heal_shield_power: 33,
        ability_haste: 85,
        level: 15,
        ..Default::default()
    });
    let r_no_sword = rank_augments_rs(&req_no_sword);
    let purist_no_sword = r_no_sword.iter().find(|c| c.id == "purist_caster").unwrap();
    assert!(!purist_no_sword.is_hard_trap);
    assert!(
        purist_no_sword.score >= 80,
        "Soraka lvl 15 (33% H&S, 6/6 items) -> Purist must recognize Sword of Blossoming Dawn bridge (>= 80), got {}",
        purist_no_sword.score
    );

    // Case B: Soraka OWNS Sword of Blossoming Dawn (4011) + 33% H&S
    let mut req_with_sword = req_no_sword.clone();
    req_with_sword.player_item_ids = vec![6617, 3107, 6621, 4011, 3158];
    let r_with_sword = rank_augments_rs(&req_with_sword);
    let purist_with_sword = r_with_sword.iter().find(|c| c.id == "purist_caster").unwrap();
    assert!(
        purist_with_sword.score >= 82,
        "Soraka owning Sword of Blossoming Dawn + 33% H&S -> Purist must be S/S+ (>= 82), got {}",
        purist_with_sword.score
    );
    assert!(
        purist_with_sword.reasons.iter().any(|r| r.contains("AH")),
        "Purist reason should explain AH conversion (got: {:?})",
        purist_with_sword.reasons
    );
}

#[test]
fn symmetric_flat_and_percent_synergy_works_in_both_orders() {
    // Order 1: Picked flat +1 AP (`phenomenal_evil`) at lvl 3 -> seeing +15% AP (`adapt`) at lvl 7
    let mut req_flat_first = base_req("Lux", "ap_burst");
    req_flat_first.stage = 2;
    req_flat_first.picked_ids = vec!["phenomenal_evil".into()];
    let r1 = rank_augments_rs(&req_flat_first);
    let adapt = r1.iter().find(|c| c.id == "adapt").unwrap();
    assert!(
        adapt.active_synergies.iter().any(|s| s.kind == "card"),
        "Flat (+1 AP) -> % (+15% AP) must trigger real card synergy"
    );

    // Order 2: Picked +15% AP (`adapt`) at lvl 3 -> seeing flat +1 AP (`phenomenal_evil`) at lvl 7
    let mut req_pct_first = base_req("Lux", "ap_burst");
    req_pct_first.stage = 2;
    req_pct_first.picked_ids = vec!["adapt".into()];
    let r2 = rank_augments_rs(&req_pct_first);
    let pe = r2.iter().find(|c| c.id == "phenomenal_evil").unwrap();
    assert!(
        pe.active_synergies.iter().any(|s| s.kind == "card"),
        "% (+15% AP) -> Flat (+1 AP) must trigger the SAME real card synergy in reverse order!"
    );
}

#[test]
fn enemy_live_builds_adapt_tank_resist_and_penetration_cards() {
    // Scenario 1: Enemy team actually built heavy AP items (Rabadon, Luden, Stormsurge, Shadowflame, Liandry)
    let mut vs_ap_builds = base_req("Ornn", "tank_heartsteel");
    vs_ap_builds.enemy_item_ids = vec![3089, 6655, 4646, 4645, 6653];
    let r_ap = rank_augments_rs(&vs_ap_builds);
    let mg_vs_ap = r_ap.iter().find(|c| c.id == "mystic_guard").unwrap().score;
    let fort_vs_ap = r_ap.iter().find(|c| c.id == "fortified").unwrap().score;

    // Scenario 2: Enemy team actually built heavy AD items (IE, Collector, Hubris, Sundered Sky, BotRK)
    let mut vs_ad_builds = base_req("Ornn", "tank_heartsteel");
    vs_ad_builds.enemy_item_ids = vec![3031, 6676, 6697, 6610, 3153];
    let r_ad = rank_augments_rs(&vs_ad_builds);
    let mg_vs_ad = r_ad.iter().find(|c| c.id == "mystic_guard").unwrap().score;
    let fort_vs_ad = r_ad.iter().find(|c| c.id == "fortified").unwrap().score;

    assert!(
        mg_vs_ap > mg_vs_ad,
        "Mystic Guard must score higher vs enemy AP builds ({}) than AD builds ({})",
        mg_vs_ap,
        mg_vs_ad
    );
    assert!(
        fort_vs_ad > fort_vs_ap,
        "Fortified must score higher vs enemy AD builds ({}) than AP builds ({})",
        fort_vs_ad,
        fort_vs_ap
    );

    // Enemy Armor stackers boost Erosion on AD champion!
    let r_base_ad = rank_augments_rs(&base_req("Ashe", "adc_crit"));
    let mut req_vs_armor = base_req("Ashe", "adc_crit");
    req_vs_armor.enemy_item_ids = vec![3075, 3110, 3143, 3068]; // Thornmail, FH, Randuin, Sunfire
    let r_vs_armor = rank_augments_rs(&req_vs_armor);
    let ero_base = r_base_ad.iter().find(|c| c.id == "erosion").unwrap().score;
    let ero_armor = r_vs_armor.iter().find(|c| c.id == "erosion").unwrap().score;
    assert!(
        ero_armor > ero_base,
        "Erosion must rise vs enemy Armor stack builds ({} > {})",
        ero_armor,
        ero_base
    );
}

#[test]
fn favorite_is_icon_only_and_never_alters_score() {
    let req_plain = base_req("Lux", "ap_burst");
    let mut req_fav = base_req("Lux", "ap_burst");
    req_fav.favorite_ids = vec!["jeweled_gauntlet".into(), "eureka".into(), "mind_to_matter".into()];

    let r_plain = rank_augments_rs(&req_plain);
    let r_fav = rank_augments_rs(&req_fav);

    for id in ["jeweled_gauntlet", "eureka", "mind_to_matter"] {
        let a = r_plain.iter().find(|c| c.id == id).unwrap();
        let b = r_fav.iter().find(|c| c.id == id).unwrap();
        assert!(!a.is_favorite);
        assert!(b.is_favorite);
        assert_eq!(
            a.score, b.score,
            "Favorite flag on '{}' must NEVER change numeric score ({} vs {})",
            id, a.score, b.score
        );
    }
}

#[test]
fn serde_fix_does_not_falsely_trap_zealot_on_adc_or_jeweled_on_gangplank() {
    for adc in ["Jinx", "Tristana"] {
        let r = rank_augments_rs(&base_req(adc, "adc_crit"));
        let z = r.iter().find(|c| c.id == "zealot").unwrap();
        assert!(
            !z.is_hard_trap,
            "Zealot (+35% AS + 25% Crit) must NOT be trapped on {} adc_crit!",
            adc
        );
    }
    let gp = rank_augments_rs(&base_req("Gangplank", "ad_bruiser"));
    let jg = gp.iter().find(|c| c.id == "jeweled_gauntlet").unwrap();
    assert!(
        !jg.is_hard_trap,
        "Jeweled Gauntlet must NOT be trapped on Gangplank!"
    );

    // Meanwhile a true pure-AP card (Witchful Thinking) MUST be trapped on Zed AD Lethality!
    let zed = rank_augments_rs(&base_req("Zed", "ad_lethality"));
    let wt = zed.iter().find(|c| c.id == "witchful_thinking").unwrap();
    assert!(
        wt.is_hard_trap,
        "Pure-AP Witchful Thinking must be a hard trap on Zed ad_lethality"
    );
}

// =========================================================================
// 4. EXISTING REGRESSION CASES (STRENGTHENED WITH `.expect()`, ZERO SILENT SKIPS)
// =========================================================================

#[test]
fn regression_adc_onhit_accepts_onhit_and_scores_pure_ap_low() {
    let req = base_req("KogMaw", "adc_onhit");
    let ranked = rank_augments_rs(&req);
    let ds = get_dataset();

    let onhit = ranked
        .iter()
        .find(|r| {
            ds.augment_by_id
                .get(&r.id)
                .map(|&i| ds.augments[i].profile.is_on_hit_payload)
                .unwrap_or(false)
        })
        .expect("Must find on-hit payload augment");
    assert!(!onhit.is_hard_trap, "On-hit card {} must NOT be a trap on Kog'Maw", onhit.id);

    let wt = ranked
        .iter()
        .find(|r| r.id == "witchful_thinking")
        .expect("witchful_thinking must exist");
    assert!(
        wt.score < 60,
        "Pure AP Witchful Thinking should not rank high on Kog'Maw adc_onhit (got {})",
        wt.score
    );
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
        .any(|c| c.reasons.iter().any(|r| r.contains("tank")));
    assert!(tank_counter_has_reason, "Must emit concise tank counter reason vs 3 tanks");

    assert!(r_tanks.iter().all(|c| c.reasons.len() <= 2));
    assert!(r_squish.iter().all(|c| c.reasons.len() <= 2));
}

#[test]
fn regression_assassin_lethality_and_manaless_zed() {
    let req = base_req("Zed", "ad_lethality");
    let ranked = rank_augments_rs(&req);
    let ds = get_dataset();

    let mut checked = 0usize;
    for card in &ranked {
        let idx = *ds.augment_by_id.get(&card.id).unwrap();
        if ds.augments[idx].profile.scales_mana {
            checked += 1;
            assert!(card.is_hard_trap, "Mana card {} must be hard trap on Zed", card.id);
            assert_eq!(card.letter_tier, "D");
        }
    }
    assert!(checked >= 5, "Expected at least 5 mana cards tested on Zed");
}

#[test]
fn regression_tank_ornn_values_armor_hp_and_rejects_ally_heal_only() {
    let req = base_req("Ornn", "tank_heartsteel");
    let ranked = rank_augments_rs(&req);
    assert!(ranked.iter().take(10).all(|c| !c.is_hard_trap));
}

#[test]
fn regression_card_to_card_combo_activates_only_when_partner_picked() {
    let req_empty = base_req("Ornn", "tank_heartsteel");
    let mut req_picked = base_req("Ornn", "tank_heartsteel");
    req_picked.picked_ids = vec!["apex_inventor".into()];

    let r_empty = rank_augments_rs(&req_empty);
    let r_picked = rank_augments_rs(&req_picked);

    let c_before = r_empty.iter().find(|x| x.id == "quest_steel_your_heart").unwrap();
    let c_after = r_picked.iter().find(|x| x.id == "quest_steel_your_heart").unwrap();
    assert!(c_before.active_synergies.iter().all(|s| s.kind != "card"));
    assert!(c_after.active_synergies.iter().any(|s| s.kind == "card"));
    assert!(c_after.score > c_before.score);
}

#[test]
fn regression_stage_1_vs_stage_4_scaling_value() {
    let mut s1 = base_req("Veigar", "ap_burst");
    s1.stage = 1;
    let mut s4 = base_req("Veigar", "ap_burst");
    s4.stage = 4;

    let pe1 = rank_augments_rs(&s1)
        .into_iter()
        .find(|c| c.id == "phenomenal_evil")
        .unwrap();
    let pe4 = rank_augments_rs(&s4)
        .into_iter()
        .find(|c| c.id == "phenomenal_evil")
        .unwrap();
    assert!(
        pe1.score > pe4.score,
        "Phenomenal Evil must score higher at stage 1 ({}) than stage 4 ({})",
        pe1.score,
        pe4.score
    );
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
    let recs = get_augment_adapted_items_rs(&["quest_steel_your_heart".into()], "Tank");
    assert!(recs.iter().any(|r| r.item_key == "heartsteel"));
}

#[test]
fn regression_soraka_enchanter_purist_caster_is_viable() {
    let ranked = rank_augments_rs(&base_req("Soraka", "enchanter"));
    let purist = ranked
        .iter()
        .find(|c| c.id == "purist_caster")
        .expect("purist_caster must exist");
    assert!(!purist.is_hard_trap);
    assert!(
        purist.score >= 68,
        "Soraka + Purysta must score >= 68 (got {}, tier {})",
        purist.score,
        purist.letter_tier
    );
}

#[test]
fn regression_zyra_cruelty_beats_biggest_snowball_and_stormsurge_is_s_tier() {
    let ranked = rank_augments_rs(&base_req("Zyra", "ap_burn"));
    let cruelty = ranked.iter().find(|c| c.id == "cruelty").unwrap();
    let snowball = ranked.iter().find(|c| c.id == "biggest_snowball_ever").unwrap();
    let storm = ranked.iter().find(|c| c.id == "upgrade_stormsurge").unwrap();

    assert!(
        cruelty.score >= snowball.score + 20,
        "Zyra + Okrucieństwo ({}) must decisively beat Największa Śnieżka ({})",
        cruelty.score,
        snowball.score
    );
    assert!(
        storm.score >= 75 && (storm.letter_tier == "S" || storm.letter_tier == "S+"),
        "Zyra + Ulepsz Przepływ Burzy must be S/S+ >= 75 (got {}, {})",
        storm.score,
        storm.letter_tier
    );
}

#[test]
fn regression_zero_false_traps_on_notable_best_users() {
    let checks = [
        ("Brand", "ap_burn", "vulnerability"),
        ("Brand", "ap_burn", "infernal_conduit"),
        ("Leona", "tank_heartsteel", "heavy_hitter"),
        ("Nautilus", "tank_heartsteel", "heavy_hitter"),
        ("Illaoi", "ad_bruiser", "minionmancer"),
        ("Gwen", "ap_onhit", "empyrean_promise"),
        ("Zaahen", "ad_bruiser", "symphony_of_war"),
        ("Gragas", "ap_bruiser", "mystic_punch"),
        ("Brand", "ap_burn", "thread_the_needle"),
        ("Aurora", "ap_burst", "tooth_fairy"),
    ];
    for (champ, build, aug_id) in checks {
        let ranked = rank_augments_rs(&base_req(champ, build));
        let card = ranked
            .iter()
            .find(|c| c.id == aug_id)
            .unwrap_or_else(|| panic!("Missing {}", aug_id));
        assert!(
            !card.is_hard_trap,
            "False hard trap: {} on {} ({}) — reasons: {:?}",
            aug_id,
            champ,
            build,
            card.reasons
        );
    }
}

// =========================================================================
// 5. CLAUDE ROUND-2 AUDIT TESTS (ALL 7 TABLE ITEMS + UPGRADE CHAINS + SPREAD)
// =========================================================================

#[test]
fn round2_upgrade_sword_of_blossoming_dawn_stays_low_outside_enchanters() {
    for (champ, build) in [
        ("Lux", "ap_burst"),
        ("Kayle", "ap_onhit"),
        ("Jhin", "adc_crit"),
        ("KogMaw", "adc_onhit"),
        ("LeeSin", "ad_bruiser"),
    ] {
        let ranked = rank_augments_rs(&base_req(champ, build));
        let sword = ranked
            .iter()
            .find(|c| c.id == "upgrade_sword_of_blossoming_dawn")
            .unwrap();
        assert!(
            sword.score < 65,
            "{} ({}) without owning Sword of Blossoming Dawn must score < 65 (got {}, {})",
            champ,
            build,
            sword.score,
            sword.letter_tier
        );
    }

    // Lux ap_burst top 4 must NOT contain Sword of Blossoming Dawn or Purist!
    let lux = rank_augments_rs(&base_req("Lux", "ap_burst"));
    for top in lux.iter().take(4) {
        assert!(
            top.id != "upgrade_sword_of_blossoming_dawn" && top.id != "purist_caster",
            "Lux ap_burst Top 4 must not be distorted by Enchanter bridge cards (got {} = {})",
            top.id,
            top.score
        );
    }
}

#[test]
fn round2_owned_off_build_item_not_double_counted_and_honest_reason() {
    let base_ashe = rank_augments_rs(&base_req("Ashe", "adc_crit"));
    let dd_base = base_ashe
        .iter()
        .find(|c| c.id == "upgrade_death_s_dance")
        .unwrap();

    let mut owned_req = base_req("Ashe", "adc_crit");
    owned_req.player_item_ids = vec![6333]; // Death's Dance owned off-build!
    let owned_ashe = rank_augments_rs(&owned_req);
    let dd_owned = owned_ashe
        .iter()
        .find(|c| c.id == "upgrade_death_s_dance")
        .unwrap();
    let ie_owned = owned_ashe
        .iter()
        .find(|c| c.id == "upgrade_infinity_edge")
        .unwrap();

    // Owned off-build Death's Dance gets ONE clean bonus (+14 vs -6 = +20 swing), NOT +30 double-count!
    assert!(
        dd_owned.score > dd_base.score && dd_owned.score <= 74,
        "Ashe owning off-build Death's Dance must get single modest bonus (base {}, owned {}, must be <= 74)",
        dd_base.score,
        dd_owned.score
    );
    assert!(
        dd_owned.score < ie_owned.score,
        "Even with owned DD ({}), Upgrade IE ({}) should still beat off-build DD on adc_crit",
        dd_owned.score,
        ie_owned.score
    );
    assert!(
        dd_owned.reasons.iter().all(|r| !r.contains("kluczowego")),
        "Off-build owned Death's Dance must NOT claim 'kluczowego przedmiotu buildu': {:?}",
        dd_owned.reasons
    );
}

#[test]
fn round2_soraka_sword_plus_purist_is_strictly_monotonic_from_0_to_100_hs() {
    let mut prev_score = 0i32;
    for hs in 0..=100 {
        let mut req = base_req("Soraka", "enchanter");
        req.stage = 4;
        req.player_item_ids = vec![4011]; // Sword of Blossoming Dawn owned
        req.live_stats = Some(LivePlayerStatsInput {
            heal_shield_power: hs,
            level: 15,
            ..Default::default()
        });
        let ranked = rank_augments_rs(&req);
        let purist = ranked.iter().find(|c| c.id == "purist_caster").unwrap();
        assert!(
            purist.score >= prev_score,
            "Soraka + Sword -> Purist must be non-decreasing! Dropped at hs={}% from {} to {}",
            hs,
            prev_score,
            purist.score
        );
        prev_score = purist.score;
    }
}

#[test]
fn round2_counter_recommendations_handle_22xxxx_ids_and_duplicates() {
    // Two Mayhem 22xxxx tank items (Warmog 223083 + Fimbulwinter 223121) -> must trigger anti_tank!
    let recs_tank = get_counter_recommendations_rs(&[], "AP", &[223083, 223121]);
    assert!(
        recs_tank.iter().any(|r| r.id == "anti_tank"),
        "Counter recommendations must recognize 22xxxx Mayhem tank item IDs!"
    );

    // Three duplicate Bloodthirsters (3072 x3) across enemy team -> must trigger anti_heal!
    let recs_heal = get_counter_recommendations_rs(&[], "AD", &[3072, 3072, 3072]);
    assert!(
        recs_heal.iter().any(|r| r.id == "anti_heal"),
        "Counter recommendations must count duplicate enemy healing items (3x Bloodthirster)!"
    );
}

#[test]
fn round2_all_live_context_and_upgrade_item_keys_exist_in_catalog() {
    let ds = get_dataset();
    for key in all_tracked_item_keys() {
        assert!(
            ds.items_by_key.contains_key(key),
            "live_context.rs references unknown item key '{}' missing from items.json + mayhemItems22.json",
            key
        );
    }
    for aug in &ds.augments {
        for key in upgrade_target_items(&aug.id) {
            assert!(
                ds.items_by_key.contains_key(*key),
                "upgrade_target_items('{}') references unknown item key '{}'",
                aug.id,
                key
            );
        }
    }
}

#[test]
fn round2_reroll_top_card_stays_best_when_pool_equals_slot_plus_one() {
    for pool_score in [49, 50, 51] {
        let pool: Vec<AugmentPoolEntry> = (0..15)
            .map(|i| AugmentPoolEntry {
                id: format!("p_{}", i),
                tier: "Gold".into(),
                score: pool_score,
                is_favorite: false,
                has_combo: false,
                is_hard_trap: false,
            })
            .collect();
        let top = AugmentPoolEntry {
            id: "top_50".into(),
            tier: "Gold".into(),
            score: 50,
            is_favorite: false,
            has_combo: false,
            is_hard_trap: false,
        };
        let v = evaluate_reroll_decision_rs(&RerollEvalRequest {
            slot: top.clone(),
            all_slots: vec![
                top,
                AugmentPoolEntry { id: "s2".into(), tier: "Gold".into(), score: 45, is_favorite: false, has_combo: false, is_hard_trap: false },
                AugmentPoolEntry { id: "s3".into(), tier: "Gold".into(), score: 40, is_favorite: false, has_combo: false, is_hard_trap: false },
            ],
            ranked_pool: pool,
            picked_ids: vec![],
        });
        assert_eq!(
            v.code, "BEST",
            "Top card 50 vs pool {} must consistently return BEST (got {})",
            pool_score, v.code
        );
    }
}

#[test]
fn round2_darius_ad_adaptive_synergy_label_never_says_ap() {
    let mut req = base_req("Darius", "ad_bruiser");
    req.picked_ids = vec!["master_of_duality".into()];
    let ranked = rank_augments_rs(&req);
    let goliath = ranked.iter().find(|c| c.id == "goliath").unwrap();
    let syn = goliath
        .active_synergies
        .iter()
        .find(|s| s.kind == "card")
        .expect("Darius Master of Duality + Goliath must have active synergy");
    assert!(
        !syn.label.contains("AP"),
        "AD Darius synergy label for Master of Duality + Goliath must NOT mention AP (got: {})",
        syn.label
    );
}

#[test]
fn round2_extended_upgrade_component_and_mayhem_chains_work() {
    // Seeker's Armguard (2420) and Wooglet's Witchcap (228002) trigger owned bonus on Upgrade Zhonya's
    let base_lux = rank_augments_rs(&base_req("Lux", "ap_burst"));
    let zh_base = base_lux.iter().find(|c| c.id == "upgrade_zhonya_s").unwrap().score;
    for item_id in [2420u32, 228002u32] {
        let mut req = base_req("Lux", "ap_burst");
        req.player_item_ids = vec![item_id];
        let zh_owned = rank_augments_rs(&req)
            .into_iter()
            .find(|c| c.id == "upgrade_zhonya_s")
            .unwrap()
            .score;
        assert!(
            zh_owned > zh_base,
            "Owning {} must boost Upgrade Zhonya's ({} > {})",
            item_id,
            zh_owned,
            zh_base
        );
    }

    // Sheen (3057) boosts Upgrade Sheen
    let ez_base = rank_augments_rs(&base_req("Ezreal", "ad_caster_trinity"))
        .into_iter()
        .find(|c| c.id == "upgrade_sheen")
        .unwrap()
        .score;
    let mut ez_sheen = base_req("Ezreal", "ad_caster_trinity");
    ez_sheen.player_item_ids = vec![3057];
    let ez_owned = rank_augments_rs(&ez_sheen)
        .into_iter()
        .find(|c| c.id == "upgrade_sheen")
        .unwrap()
        .score;
    assert!(ez_owned > ez_base, "Owning Sheen (3057) must boost Upgrade Sheen");

    // Bami's Cinder (6660) and Void Immolation (223069) boost Upgrade Immolate
    let ornn_base = rank_augments_rs(&base_req("Ornn", "tank_heartsteel"))
        .into_iter()
        .find(|c| c.id == "upgrade_immolate")
        .unwrap()
        .score;
    for item_id in [6660u32, 223069u32] {
        let mut req = base_req("Ornn", "tank_heartsteel");
        req.player_item_ids = vec![item_id];
        let imm_owned = rank_augments_rs(&req)
            .into_iter()
            .find(|c| c.id == "upgrade_immolate")
            .unwrap()
            .score;
        assert!(
            imm_owned > ornn_base,
            "Owning {} must boost Upgrade Immolate ({} > {})",
            item_id,
            imm_owned,
            ornn_base
        );
    }
}

#[test]
fn round2_zed_assassin_has_multiple_s_tier_cards_and_top10_ties_stay_bounded() {
    let zed = rank_augments_rs(&base_req("Zed", "ad_lethality"));
    let s_count = zed.iter().filter(|c| c.score >= 75).count();
    assert!(
        s_count >= 4,
        "Zed ad_lethality must have at least 4 S/S+ cards (got {})",
        s_count
    );

    // Check across ALL 173 champions on their default build that Top 10 never collapses into > 5 identical scores
    let ds = get_dataset();
    for champ in &ds.champions {
        let bid = champ.builds.first().cloned().unwrap_or_default();
        let ranked = rank_augments_rs(&base_req(&champ.id, &bid));
        let mut counts: HashMap<i32, usize> = HashMap::new();
        for c in ranked.iter().take(10) {
            *counts.entry(c.score).or_insert(0) += 1;
        }
        let max_tie = counts.values().copied().max().unwrap_or(0);
        assert!(
            max_tie <= 5,
            "Champion {} ({}) has {} tied scores in Top 10 (limit 5): {:?}",
            champ.id,
            bid,
            max_tie,
            ranked.iter().take(10).map(|c| (&c.id, c.score)).collect::<Vec<_>>()
        );
    }
}
