//! End-to-end regression suite for `card_engine_v2` (Step 5/5).
//! Covers all audit scenarios against real `src-tauri/data_v2/*.json`,
//! poisoned-JSON rejection (`AUD-27`), and zero forbidden strings in production code.

use super::converters::{aggregate_inventory_stats, evaluate_converter};
use super::load::engine_data_v2;
use super::scoring::{rank_offers_v2, score_card_v2, ScoreContextV2};
use super::types::{
    AugmentsV2File, ChampionsV2File, ItemsV2File, PickStatus, Tier,
};
use std::fs;
use std::path::Path;

fn ctx_lvl(level: u8) -> ScoreContextV2 {
    ScoreContextV2 {
        level,
        ..Default::default()
    }
}

#[test]
fn regression_thresh_mystic_guard_end_to_end() {
    let data = engine_data_v2();
    let vs_5ad = ScoreContextV2 {
        level: 11,
        enemy_champion_ids: vec!["Jinx", "Zed", "Draven", "Talon", "Caitlyn"]
            .into_iter()
            .map(String::from)
            .collect(),
        ..Default::default()
    };
    let vs_3ap = ScoreContextV2 {
        level: 11,
        enemy_champion_ids: vec!["Syndra", "Brand", "Lux", "Jinx", "Zed"]
            .into_iter()
            .map(String::from)
            .collect(),
        ..Default::default()
    };
    let vs_5ap = ScoreContextV2 {
        level: 11,
        enemy_champion_ids: vec!["Syndra", "Brand", "Lux", "Xerath", "Veigar"]
            .into_iter()
            .map(String::from)
            .collect(),
        ..Default::default()
    };
    let high_mr = ScoreContextV2 {
        level: 15,
        live_bonus_mr: Some(300.0),
        enemy_champion_ids: vec!["Jinx", "Zed", "Draven", "Talon", "Caitlyn"]
            .into_iter()
            .map(String::from)
            .collect(),
        ..Default::default()
    };

    let s_5ad = score_card_v2(data, "Thresh", "mystic_guard", &vs_5ad);
    let s_3ap = score_card_v2(data, "Thresh", "mystic_guard", &vs_3ap);
    let s_5ap = score_card_v2(data, "Thresh", "mystic_guard", &vs_5ap);
    let s_mr = score_card_v2(data, "Thresh", "mystic_guard", &high_mr);

    assert!(!s_5ad.is_trap);
    assert!(s_5ad.public.score.unwrap() <= 45);
    assert!(s_3ap.public.score.unwrap() >= 75);
    assert!(s_5ap.public.score.unwrap() >= 85 && s_5ap.public.tier == Some(Tier::SPlus));
    assert!(s_mr.public.score.unwrap() >= 85 && s_mr.public.tier == Some(Tier::SPlus));

    for res in [s_5ad, s_3ap, s_5ap, s_mr] {
        assert!(res
            .trace
            .components
            .iter()
            .all(|(k, _)| !k.contains("soul") && !k.contains("armor")));
    }
}

#[test]
fn regression_garen_ezreal_katarina_syndra_pyke() {
    let data = engine_data_v2();
    let empty = ctx_lvl(1);

    // Garen
    for mana_card in ["overflow", "juiced", "mind_to_matter", "blue_barrier"] {
        let r = score_card_v2(data, "Garen", mana_card, &empty);
        assert!(r.is_trap && r.public.score == Some(28), "Garen + {mana_card}");
    }
    assert_eq!(score_card_v2(data, "Garen", "draw_your_sword", &empty).public.score, Some(28));
    assert!(!score_card_v2(data, "Garen", "bolstered", &empty).is_trap);
    assert_eq!(score_card_v2(data, "Garen", "group_hug", &empty).public.score, Some(28));

    // Ezreal & Katarina (hasBlink == true)
    for champ in ["Ezreal", "Katarina"] {
        for mob in ["dashing", "earthwake"] {
            assert!(!score_card_v2(data, champ, mob, &empty).is_trap, "{champ} + {mob}");
        }
    }

    // Syndra
    assert_eq!(score_card_v2(data, "Syndra", "dual_wield", &empty).public.score, Some(28));
    let with_eth = ScoreContextV2 {
        level: 7,
        picked_ids: vec!["ethereal_weapon".into()],
        ..Default::default()
    };
    let with_bees = ScoreContextV2 {
        level: 7,
        picked_ids: vec!["bees".into()],
        ..Default::default()
    };
    assert!(!score_card_v2(data, "Syndra", "dual_wield", &with_eth).is_trap);
    assert!(!score_card_v2(data, "Syndra", "dual_wield", &with_bees).is_trap);
    assert_eq!(score_card_v2(data, "Syndra", "escapade", &empty).public.score, Some(16));
    assert!(score_card_v2(data, "Syndra", "jeweled_gauntlet", &ctx_lvl(11)).public.score.unwrap() >= 75);

    let zh_owned = score_card_v2(
        data,
        "Syndra",
        "upgrade_zhonya_s",
        &ScoreContextV2 {
            level: 11,
            owned_item_ids: vec!["3157".into()],
            ..Default::default()
        },
    );
    let zh_none = score_card_v2(data, "Syndra", "upgrade_zhonya_s", &ctx_lvl(11));
    assert!(zh_owned.public.score.unwrap() > zh_none.public.score.unwrap() + 10);

    // Pyke (lvl 1, 0 items)
    assert_eq!(score_card_v2(data, "Pyke", "adapt", &empty).public.score, Some(16));
}

#[test]
fn regression_supports_hybrids_veigar_and_role_splits() {
    let data = engine_data_v2();
    let empty = ctx_lvl(1);

    // Group Hug eligibility
    for ok_champ in ["Soraka", "Morgana", "Senna"] {
        assert!(!score_card_v2(data, ok_champ, "group_hug", &empty).is_trap, "{ok_champ} group_hug");
    }
    assert_eq!(score_card_v2(data, "Bard", "group_hug", &empty).public.score, Some(28));

    // Bel'Veth, Qiyana (AD physical) vs Shaco (AD mixed)
    assert_eq!(score_card_v2(data, "Belveth", "adapt", &empty).public.score, Some(16));
    assert_eq!(score_card_v2(data, "Qiyana", "adapt", &empty).public.score, Some(16));
    assert_eq!(score_card_v2(data, "Shaco", "adapt", &empty).public.score, Some(16));
    assert!(!score_card_v2(data, "Belveth", "escapade", &empty).is_trap);
    assert!(!score_card_v2(data, "Qiyana", "escapade", &empty).is_trap);
    assert!(!score_card_v2(data, "Shaco", "escapade", &empty).is_trap);

    // Veigar: Mind to Matter OK, No Mana No Problem 1000 item mana = 100 AP before +15%
    assert!(!score_card_v2(data, "Veigar", "mind_to_matter", &ctx_lvl(11)).is_trap);
    let inv_mana = aggregate_inventory_stats(
        data,
        &data.champions["Veigar"],
        &["6655".into(), "3040".into()], // Luden's (600) + Seraph's (1000) or fallback check below
    );
    let custom = super::converters::InventoryTotals {
        item_mana: 1000.0,
        ..inv_mana
    };
    let nmp = evaluate_converter(&data.augments["no_mana_no_problem"], &data.champions["Veigar"], 11, &custom).unwrap();
    assert!((nmp.gained_primary - 100.0).abs() < 0.01);

    // Jinx vs Syndra: big_shot & purist_caster
    let jinx_bs = score_card_v2(data, "Jinx", "big_shot", &ctx_lvl(11)).public.score.unwrap();
    let syndra_bs = score_card_v2(data, "Syndra", "big_shot", &ctx_lvl(11)).public.score.unwrap();
    assert!(jinx_bs > syndra_bs + 15, "Jinx big_shot ({jinx_bs}) > Syndra ({syndra_bs})");

    let syndra_pc = score_card_v2(data, "Syndra", "purist_caster", &ctx_lvl(11)).public.score.unwrap();
    let jinx_pc = score_card_v2(data, "Jinx", "purist_caster", &ctx_lvl(11)).public.score.unwrap();
    assert!(syndra_pc > jinx_pc + 10, "Syndra purist_caster ({syndra_pc}) > Jinx ({jinx_pc})");
}

#[test]
fn regression_retired_placeholders_and_highlight_rules() {
    let data = engine_data_v2();
    let ctx = ctx_lvl(11);

    for rid in [
        "stackosaurus_rex",
        "snap_back",
        "guilty_pleasure",
        "yowch_my_coins",
        "reload",
        "snowblast",
    ] {
        let p = score_card_v2(data, "Lux", rid, &ctx).public;
        assert_eq!(p.status, PickStatus::Ineligible, "{rid} must be Ineligible");
        assert!(!p.highlight);
    }
    for uid in ["3176", "GoH_PentakillAug_Generic", "unknown_card_v2_test"] {
        let p = score_card_v2(data, "Lux", uid, &ctx).public;
        assert_eq!(p.status, PickStatus::Unknown, "{uid} must be Unknown");
        assert!(!p.highlight);
    }

    // [unknown, normal] -> highlight ONLY on normal
    let vs_5ad = ScoreContextV2 {
        level: 11,
        enemy_champion_ids: vec!["Jinx", "Zed", "Draven", "Talon", "Caitlyn"]
            .into_iter()
            .map(String::from)
            .collect(),
        ..Default::default()
    };
    let r1 = rank_offers_v2(data, "Thresh", &["3176".into(), "mystic_guard".into()], &vs_5ad);
    assert!(r1[0].highlight && r1[0].card_id == "mystic_guard");
    assert!(!r1[1].highlight && r1[1].status == PickStatus::Unknown);

    // Tied top non-traps -> BOTH highlighted (Aphelios W & E utility slots tie cleanly)
    let r2 = rank_offers_v2(
        data,
        "Aphelios",
        &["bread_and_jam".into(), "bread_and_cheese".into(), "dashing".into()],
        &ctx,
    );
    assert_eq!(r2[0].score, r2[1].score);
    assert!(r2[0].highlight && r2[1].highlight && !r2[2].highlight);

    // All traps/unknown/ineligible -> ZERO highlights
    let r3 = rank_offers_v2(
        data,
        "Garen",
        &["overflow".into(), "stackosaurus_rex".into(), "3176".into()],
        &ctx,
    );
    assert!(r3.iter().all(|p| !p.highlight));
}

#[test]
fn poisoned_json_is_rejected_by_deny_unknown_fields() {
    for forbidden_key in ["aramkit", "winRate", "pickRate", "blitzTier", "bestUsers"] {
        let bad_items = format!(
            r#"{{"schemaVersion":2,"ddragonVersion":"16.24.1","items":{{}},"{forbidden_key}":123}}"#
        );
        assert!(
            serde_json::from_str::<ItemsV2File>(&bad_items).is_err(),
            "ItemsV2File must reject forbidden key {forbidden_key}"
        );

        let bad_champs = format!(
            r#"{{"schemaVersion":2,"ddragonVersion":"16.24.1","champions":{{}},"{forbidden_key}":123}}"#
        );
        assert!(
            serde_json::from_str::<ChampionsV2File>(&bad_champs).is_err(),
            "ChampionsV2File must reject forbidden key {forbidden_key}"
        );

        let bad_augs = format!(
            r#"{{"schemaVersion":2,"ddragonVersion":"16.24.1","augments":{{}},"{forbidden_key}":123}}"#
        );
        assert!(
            serde_json::from_str::<AugmentsV2File>(&bad_augs).is_err(),
            "AugmentsV2File must reject forbidden key {forbidden_key}"
        );
    }
}

/// Extracts production code before the trailing `#[cfg(test)] mod tests` block (`AUD-30`).
/// Never truncates prematurely on inline `#[cfg(test)] use ...;` or `#[cfg(test)] pub(crate) struct ...;`.
fn production_part(source: &str) -> &str {
    let lines: Vec<&str> = source.lines().collect();
    let mut offset = 0usize;
    for (i, line) in lines.iter().enumerate() {
        let trimmed = line.trim();
        if trimmed == "#[cfg(test)]" {
            let next_sig = lines[i + 1..]
                .iter()
                .map(|l| l.trim())
                .find(|l| !l.is_empty() && !l.starts_with("#["));
            if let Some(sig) = next_sig {
                if sig.starts_with("mod tests") {
                    return &source[..offset];
                }
            }
        }
        offset += line.len() + 1; // + '\n' (safe even on CRLF since we only slice byte boundary at start of line)
    }
    source
}

#[test]
fn aud30_36_41_42_production_grep_adapter_and_crit_scale() {
    // AUD-30 self-test: `#[cfg(test)] use ...;` must NOT hide forbidden tokens below it!
    let sample = "pub fn a() {}\n#[cfg(test)]\nuse super::foo;\npub fn b() { let _ = \"winRate\"; }\n#[cfg(test)]\nmod tests {}\n";
    assert!(
        production_part(sample).contains("winRate"),
        "production_part() must catch forbidden tokens after `#[cfg(test)] use ...`"
    );

    // AUD-42: crit_chance normalization (0.75 -> 75.0, 50.0 -> 50.0)
    assert!((super::normalize_crit_pct(0.75) - 75.0).abs() < 0.001);
    assert!((super::normalize_crit_pct(50.0) - 50.0).abs() < 0.001);

    // AUD-36 & AUD-41: adapter forwards real liveStats bonus MR (Thresh +300 MR -> mystic_guard >= 85)
    // and marks retired card without marking it as hard trap.
    let req = super::RankAugmentsRequest {
        champion_id: "Thresh".into(),
        build_id: "tank_engage".into(),
        stage: 4,
        enemy_ids: vec!["Jinx", "Zed", "Draven", "Talon", "Caitlyn"]
            .into_iter()
            .map(String::from)
            .collect(),
        live_stats: Some(super::LivePlayerStatsInput {
            level: 15,
            magic_resist: 350, // ~300 bonus MR over Thresh base MR at lvl 15
            armor: 180,
            max_health: 3600,
            ..Default::default()
        }),
        ..Default::default()
    };
    let adapted = super::rank_augments_ipc(&req);
    let mg = adapted.iter().find(|x| x.id == "mystic_guard").unwrap();
    assert!(
        mg.score >= 85,
        "AUD-36: live_stats 350 MR on Thresh must boost mystic_guard >= 85, got {}",
        mg.score
    );
    let retired = adapted.iter().find(|x| x.id == "stackosaurus_rex").unwrap();
    assert!(retired.is_retired);
    assert!(!retired.is_hard_trap, "AUD-41: retired card must not masquerade as hard trap");
    assert_eq!(retired.letter_tier, "?");
}

#[test]
fn production_code_in_card_engine_v2_contains_zero_forbidden_strings() {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("src/card_engine_v2");
    let forbidden = [
        "winRate",
        "win_rate",
        "pickRate",
        "pick_rate",
        "sampleSize",
        "sample_size",
        "aramkit",
        "blitzTier",
        "% WR",
        "BIERZ",
    ];

    for entry in fs::read_dir(&dir).expect("read card_engine_v2 dir") {
        let path = entry.expect("dir entry").path();
        if path.extension().and_then(|s| s.to_str()) != Some("rs") {
            continue;
        }
        if path.file_name().and_then(|s| s.to_str()) == Some("tests_regression.rs") {
            continue;
        }
        let full = fs::read_to_string(&path).expect("read source file");
        let prod = production_part(&full);
        for token in forbidden {
            assert!(
                !prod.contains(token),
                "Forbidden token '{token}' found in production code of {:?}",
                path
            );
        }
    }
}

#[test]
fn regression_ap_miss_fortune_live_style_bread_slots_and_polish_ocr() {
    let data = engine_data_v2();

    // Real ARAM match build: Blackfire Torch (2503), Ionian Boots (3158),
    // Liandry's Torment (6653), Rylai's Crystal Scepter (3116), Needlessly Large Rod (1058)
    let ap_mf_items: Vec<String> = vec!["2503", "3158", "6653", "3116", "1058"]
        .into_iter()
        .map(String::from)
        .collect();
    let ap_mf_with_picks = ScoreContextV2 {
        level: 14,
        owned_item_ids: ap_mf_items.clone(),
        picked_ids: vec!["eureka".into(), "jeweled_gauntlet".into()],
        ..Default::default()
    };

    // 1. Bread cards on AP Miss Fortune: E (bread_and_cheese) MUST beat Q (bread_and_butter) by >= +15 pkt and W (bread_and_jam)
    let e_score = score_card_v2(data, "MissFortune", "bread_and_cheese", &ap_mf_with_picks)
        .public
        .score
        .unwrap();
    let q_score = score_card_v2(data, "MissFortune", "bread_and_butter", &ap_mf_with_picks)
        .public
        .score
        .unwrap();
    let w_score = score_card_v2(data, "MissFortune", "bread_and_jam", &ap_mf_with_picks)
        .public
        .score
        .unwrap();

    assert!(
        e_score >= q_score + 15,
        "AP Miss Fortune bread_and_cheese (E={e_score}) must beat bread_and_butter (Q={q_score}) by >= +15 pkt (W={w_score})"
    );
    assert!(
        q_score > w_score,
        "AP Miss Fortune Q ({q_score}) should beat W ({w_score})"
    );

    let ranked_breads = rank_offers_v2(
        data,
        "MissFortune",
        &[
            "bread_and_butter".into(),
            "bread_and_cheese".into(),
            "bread_and_jam".into(),
        ],
        &ap_mf_with_picks,
    );
    assert_eq!(ranked_breads[0].card_id, "bread_and_cheese");
    assert!(ranked_breads[0].highlight);
    assert!(!ranked_breads[1].highlight);

    // 2. AP Miss Fortune vs AD Miss Fortune: live_style flips Eureka, Jeweled Gauntlet, Burn & Bread priority
    let ap_mf_pre_pick = ScoreContextV2 {
        level: 14,
        owned_item_ids: ap_mf_items,
        ..Default::default()
    };
    let ad_mf_ctx = ScoreContextV2 {
        level: 14,
        owned_item_ids: vec!["6676".into(), "3031".into()], // Collector + Infinity Edge
        ..Default::default()
    };

    let eureka_ap = score_card_v2(data, "MissFortune", "eureka", &ap_mf_pre_pick)
        .public
        .score
        .unwrap();
    let eureka_ad = score_card_v2(data, "MissFortune", "eureka", &ad_mf_ctx)
        .public
        .score
        .unwrap();
    assert!(
        eureka_ap >= 75 && eureka_ap >= eureka_ad + 15,
        "AP MF Eureka ({eureka_ap}) must be S/S+ and strongly beat AD MF ({eureka_ad})"
    );

    let jg_ap = score_card_v2(data, "MissFortune", "jeweled_gauntlet", &ap_mf_pre_pick)
        .public
        .score
        .unwrap();
    assert!(
        jg_ap >= 80,
        "AP MF Jeweled Gauntlet must be S/S+ (>= 80), got {jg_ap}"
    );

    let burn_ap = score_card_v2(data, "MissFortune", "infernal_conduit", &ap_mf_pre_pick)
        .public
        .score
        .unwrap();
    let burn_ad = score_card_v2(data, "MissFortune", "infernal_conduit", &ad_mf_ctx)
        .public
        .score
        .unwrap();
    assert!(
        burn_ap > burn_ad + 5,
        "AP MF with Blackfire+Liandry+Rylai must rate Infernal Conduit ({burn_ap}) higher than AD MF ({burn_ad})"
    );

    // On AD Miss Fortune, Q (bread_and_butter) beats E (bread_and_cheese)
    let ad_q = score_card_v2(data, "MissFortune", "bread_and_butter", &ad_mf_ctx)
        .public
        .score
        .unwrap();
    let ad_e = score_card_v2(data, "MissFortune", "bread_and_cheese", &ad_mf_ctx)
        .public
        .score
        .unwrap();
    assert!(
        ad_q > ad_e + 10,
        "AD Miss Fortune Q ({ad_q}) must beat E ({ad_e})"
    );

    // 3. Universal multi-champion verification (ZERO hardcoded champion lists!):
    // AP Kai'Sa (Luden's 6655 + Shadowflame 4645 + Rabadon 3089) -> W (bread_and_jam) beats Q & E
    let ap_kaisa = ScoreContextV2 {
        level: 14,
        owned_item_ids: vec!["6655".into(), "4645".into(), "3089".into()],
        ..Default::default()
    };
    let ad_kaisa = ScoreContextV2 {
        level: 14,
        owned_item_ids: vec!["6676".into(), "3031".into()],
        ..Default::default()
    };
    let kaisa_ap_w = score_card_v2(data, "Kaisa", "bread_and_jam", &ap_kaisa).public.score.unwrap();
    let kaisa_ap_q = score_card_v2(data, "Kaisa", "bread_and_butter", &ap_kaisa).public.score.unwrap();
    let kaisa_ad_q = score_card_v2(data, "Kaisa", "bread_and_butter", &ad_kaisa).public.score.unwrap();
    let kaisa_ad_w = score_card_v2(data, "Kaisa", "bread_and_jam", &ad_kaisa).public.score.unwrap();
    assert!(
        kaisa_ap_w > kaisa_ap_q + 5,
        "AP Kai'Sa W ({kaisa_ap_w}) must beat Q ({kaisa_ap_q})"
    );
    assert!(
        kaisa_ad_q > kaisa_ad_w,
        "AD Kai'Sa Q ({kaisa_ad_q}) must beat W ({kaisa_ad_w})"
    );

    // AP Twitch -> E (2.10 AP ratio Contaminate) beats Q & W by >= +15 pkt
    let ap_twitch = ScoreContextV2 {
        level: 14,
        owned_item_ids: vec!["3115".into(), "4645".into(), "3089".into()],
        ..Default::default()
    };
    let tw_e = score_card_v2(data, "Twitch", "bread_and_cheese", &ap_twitch).public.score.unwrap();
    let tw_q = score_card_v2(data, "Twitch", "bread_and_butter", &ap_twitch).public.score.unwrap();
    assert!(
        tw_e >= tw_q + 15,
        "AP Twitch E ({tw_e}) must beat Q ({tw_q}) by >= +15 pkt"
    );

    // AD Thresh -> E (2.10 AD Flay) beats Q (0 AD)
    let ad_thresh = ScoreContextV2 {
        level: 14,
        owned_item_ids: vec!["3031".into(), "6676".into(), "3072".into()],
        ..Default::default()
    };
    let th_e = score_card_v2(data, "Thresh", "bread_and_cheese", &ad_thresh).public.score.unwrap();
    let th_q = score_card_v2(data, "Thresh", "bread_and_butter", &ad_thresh).public.score.unwrap();
    assert!(
        th_e >= th_q + 15,
        "AD Thresh E ({th_e}) must beat Q ({th_q}) by >= +15 pkt"
    );

    // Tank Fizz (Heartsteel 3084 + Sunfire 3068 + Force of Nature 4401) -> LiveStyle::Tank
    let tank_fizz = ScoreContextV2 {
        level: 14,
        owned_item_ids: vec!["3084".into(), "3068".into(), "4401".into()],
        ..Default::default()
    };
    let ap_fizz = ScoreContextV2 {
        level: 14,
        owned_item_ids: vec!["6655".into(), "4645".into(), "3089".into()],
        ..Default::default()
    };
    let fizz_tank_ti = score_card_v2(data, "Fizz", "tank_it_or_leave_it", &tank_fizz).public.score.unwrap();
    let fizz_ap_ti = score_card_v2(data, "Fizz", "tank_it_or_leave_it", &ap_fizz).public.score.unwrap();
    assert!(
        fizz_tank_ti > fizz_ap_ti,
        "Tank Fizz tank_it_or_leave_it ({fizz_tank_ti}) must beat AP Fizz ({fizz_ap_ti})"
    );

    // Tank Malphite (Sunfire + Thornmail + Frozen Heart) -> E (armor ratio + CC) beats Q
    let tank_malph = ScoreContextV2 {
        level: 14,
        owned_item_ids: vec!["3068".into(), "3075".into(), "3110".into()],
        ..Default::default()
    };
    let malph_e = score_card_v2(data, "Malphite", "bread_and_cheese", &tank_malph).public.score.unwrap();
    let malph_q = score_card_v2(data, "Malphite", "bread_and_butter", &tank_malph).public.score.unwrap();
    assert!(
        malph_e > malph_q + 5,
        "Tank Malphite E ({malph_e}) must beat Q ({malph_q})"
    );

    // 4. Polish & ASCII-folded OCR alias resolution in card_engine_v2
    for (raw, expected) in [
        ("Bułka z Serem", "bread_and_cheese"),
        ("Bulka z Serem", "bread_and_cheese"),
        ("Bułka z Masłem", "bread_and_butter"),
        ("Bulka z Maslem", "bread_and_butter"),
        ("Bułka z Dżemem", "bread_and_jam"),
        ("Bulka z Dzemem", "bread_and_jam"),
        ("Brylantowa Rękawica", "jeweled_gauntlet"),
        ("Brylantowa Rekawica", "jeweled_gauntlet"),
        ("Piekielna Dusza", "infernal_soul"),
        ("Eureka", "eureka"),
    ] {
        assert_eq!(
            super::resolve_augment_id_v2(raw),
            Some(expected),
            "resolve_augment_id_v2('{raw}') failed"
        );
    }
}

#[test]
fn regression_sejuani_and_global_173x238_distribution_calibration() {
    let data = engine_data_v2();
    let ctx = ctx_lvl(11);

    // 1. Sejuani real-game screenshot check: Q (bread_and_butter) & arcane_axiom >> get_jinxed (>= +18 pkt)
    let sej_q = score_card_v2(data, "Sejuani", "bread_and_butter", &ctx)
        .public
        .score
        .unwrap();
    let sej_ax = score_card_v2(data, "Sejuani", "arcane_axiom", &ctx)
        .public
        .score
        .unwrap();
    let sej_jinx = score_card_v2(data, "Sejuani", "get_jinxed", &ctx)
        .public
        .score
        .unwrap();
    println!(
        "SEJUANI_SCORES: bread_and_butter(Q)={sej_q}, arcane_axiom={sej_ax}, get_jinxed={sej_jinx}"
    );
    let mao_mm = score_card_v2(data, "Maokai", "minionmancer", &ctx);
    assert!(!mao_mm.is_trap, "Maokai + minionmancer must NOT be a trap");
    let ap_mf_ctx = ScoreContextV2 {
        level: 14,
        owned_item_ids: vec!["2503", "3158", "6653", "3116", "1058"]
            .into_iter()
            .map(String::from)
            .collect(),
        picked_ids: vec!["eureka".into(), "jeweled_gauntlet".into()],
        ..Default::default()
    };
    let mf_e = score_card_v2(data, "MissFortune", "bread_and_cheese", &ap_mf_ctx).public.score.unwrap();
    let mf_q = score_card_v2(data, "MissFortune", "bread_and_butter", &ap_mf_ctx).public.score.unwrap();
    let mf_w = score_card_v2(data, "MissFortune", "bread_and_jam", &ap_mf_ctx).public.score.unwrap();
    println!(
        "MAOKAI_MINIONMANCER={} | AP_MF_BREADS: E={mf_e}, Q={mf_q}, W={mf_w}",
        mao_mm.public.score.unwrap()
    );
    assert!(
        sej_q >= 65 && sej_q >= sej_jinx + 18,
        "Sejuani bread_and_butter ({sej_q}) must be >= 65 and beat get_jinxed ({sej_jinx}) by >= +18 pkt"
    );
    assert!(
        sej_ax >= 65 && sej_ax >= sej_jinx + 18,
        "Sejuani arcane_axiom ({sej_ax}) must be >= 65 and beat get_jinxed ({sej_jinx}) by >= +18 pkt"
    );
    assert!(
        sej_jinx <= 46,
        "Sejuani get_jinxed ({sej_jinx}) should stay weak (<= 46)"
    );

    // 2. Global 173 x 238 active non-trap score distribution must have healthy real spread
    let mut scores: Vec<u8> = Vec::with_capacity(173 * 238);
    let active_ids: Vec<&str> = data
        .augments
        .iter()
        .filter(|(_, a)| !a.retired && !a.is_unknown_placeholder)
        .map(|(k, _)| k.as_str())
        .collect();
    for cid in data.champions.keys() {
        for &aid in &active_ids {
            let res = score_card_v2(data, cid, aid, &ctx);
            if !res.is_trap {
                if let Some(s) = res.public.score {
                    scores.push(s);
                }
            }
        }
    }
    scores.sort_unstable();
    let n = scores.len();
    let pct = |p: usize| scores[(n * p / 100).min(n - 1)];
    let p10 = pct(10);
    let p25 = pct(25);
    let p50 = pct(50);
    let p75 = pct(75);
    let p90 = pct(90);
    let p95 = pct(95);
    println!(
        "GLOBAL_173x238_NON_TRAP (n={n}): p10={p10} p25={p25} p50={p50} p75={p75} p90={p90} p95={p95}"
    );
    assert!(
        p10 <= 45,
        "p10 ({p10}) must reach weak band (<= 45), not stay compressed at 50+"
    );
    assert!(
        p90 >= 70,
        "p90 ({p90}) must reach good/great band (>= 70)"
    );
    assert!(
        p90 - p10 >= 28,
        "Global p90 - p10 spread ({} - {} = {}) must be >= 28 pts",
        p90,
        p10,
        p90 - p10
    );
}
