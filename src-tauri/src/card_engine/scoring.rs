//! Full Native Rust Augment Scoring & Ranking Engine (`v0.60.0`).
//! Combines per-rarity Empirical Bayes baseline, champion+build fit, anti-trap rules,
//! strict synergies (passive or card-to-card only), enemy composition context,
//! match stage (1..4), Howling Abyss balance modifiers, and Bayesian personal history.
//! Emits AT MOST 2 short, concrete Polish reasons per card.

use super::anti_trap::evaluate_anti_trap;
use super::dataset::{
    compute_normalized_baseline, get_dataset, get_live_meta, AugmentDef, BuildTemplateDef,
    ChampionDef, StaticDataset,
};
use super::synergy::{evaluate_synergies, ActiveSynergy};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct EnemyContextInput {
    #[serde(default)]
    pub hp_tank_count: u32,
    #[serde(default)]
    pub melee_count: u32,
    #[serde(default)]
    pub ranged_count: u32,
    #[serde(default)]
    pub heal_drain_count: u32,
    #[serde(default)]
    pub shield_count: u32,
    #[serde(default)]
    pub squishy_count: u32,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PersonalAugStat {
    #[serde(default)]
    pub rated_games: u32,
    #[serde(default)]
    pub wins: u32,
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
    #[serde(default)]
    pub enemy_context: Option<EnemyContextInput>,
    #[serde(default = "default_stage")]
    pub stage: u8, // 1..=4
    #[serde(default)]
    pub personal_champ_augments: HashMap<String, PersonalAugStat>,
    #[serde(default)]
    pub personal_global_augments: HashMap<String, PersonalAugStat>,
}

fn default_stage() -> u8 {
    1
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RankedAugmentScore {
    pub id: String,
    pub tier: String,
    pub score: i32,
    pub letter_tier: String, // "S+" | "S" | "A" | "B" | "C" | "D"
    pub is_favorite: bool,
    pub is_picked: bool,
    pub is_hard_trap: bool,
    pub is_retired: bool,
    pub confidence_level: String, // "HIGH" | "MED" | "LOW"
    pub confidence_score: f64,
    pub sample_est: u32,
    pub active_synergies: Vec<ActiveSynergy>,
    /// Strictly max 2 short, concrete Polish reasons for quick ARAM decision-making
    pub reasons: Vec<String>,
}

fn has_tag(aug: &AugmentDef, tag: &str) -> bool {
    aug.tags.iter().any(|t| t.eq_ignore_ascii_case(tag))
        || aug.mechanic_tags.iter().any(|t| t.eq_ignore_ascii_case(tag))
}

fn resolve_build<'a>(champ: &ChampionDef, build_id: &str, ds: &'a StaticDataset) -> &'a BuildTemplateDef {
    if !build_id.is_empty() {
        if let Some(b) = ds.build_templates.get(build_id) {
            return b;
        }
    }
    if let Some(first_id) = champ.builds.first() {
        if let Some(b) = ds.build_templates.get(first_id) {
            return b;
        }
    }
    ds.build_templates
        .values()
        .next()
        .expect("buildTemplates must not be empty")
}

fn derive_enemy_context(enemy_ids: &[String], override_ctx: Option<&EnemyContextInput>, ds: &StaticDataset) -> EnemyContextInput {
    if let Some(ctx) = override_ctx {
        if ctx.hp_tank_count + ctx.ranged_count + ctx.melee_count + ctx.squishy_count > 0 {
            return ctx.clone();
        }
    }
    let mut ctx = EnemyContextInput::default();
    for eid in enemy_ids {
        if let Some(&idx) = ds.champion_by_id.get(eid) {
            let e = &ds.champions[idx];
            if e.range_type.eq_ignore_ascii_case("ranged") {
                ctx.ranged_count += 1;
            } else {
                ctx.melee_count += 1;
            }
            let is_tank = e.threats.iter().any(|t| t == "tanky")
                || e.builds.first().map(|b| b.starts_with("tank")).unwrap_or(false);
            if is_tank {
                ctx.hp_tank_count += 1;
            } else {
                ctx.squishy_count += 1;
            }
            if e.threats.iter().any(|t| t == "healing") {
                ctx.heal_drain_count += 1;
            }
            if e.threats.iter().any(|t| t == "shields") {
                ctx.shield_count += 1;
            }
        }
    }
    ctx
}

fn compute_build_and_champ_fit(aug: &AugmentDef, champ: &ChampionDef, build: &BuildTemplateDef) -> (i32, Option<String>) {
    let mut delta = 0i32;
    let mut reason: Option<String> = None;

    // Direct champion WR / best-user affinity (champion-specific, not just global WR!)
    let is_best_user = aug
        .best_users
        .iter()
        .any(|u| u.eq_ignore_ascii_case(&champ.id) || u.eq_ignore_ascii_case(&champ.name));
    let is_blitz_top = champ.key > 0 && aug.blitz_top_champs.contains(&champ.key);

    if is_best_user && is_blitz_top {
        delta += 18;
        reason = Some("Top WR na tym bohaterze".to_string());
    } else if is_best_user {
        delta += 13;
        reason = Some("Top WR na tym bohaterze".to_string());
    } else if is_blitz_top {
        delta += 10;
        reason = Some("Wysokie WR na tej postaci".to_string());
    }

    // Build template augmentWeights (suitability for build direction, NOT labeled as synergy)
    let mut weight_sum = 0i32;
    for tag in &aug.tags {
        if let Some(&w) = build.augment_weights.get(tag) {
            weight_sum += w;
        }
    }
    for mtag in &aug.mechanic_tags {
        if let Some(&w) = build.augment_weights.get(mtag) {
            weight_sum += w / 2;
        }
    }
    let build_bonus = (weight_sum / 4).clamp(0, 14);
    delta += build_bonus;

    // Kit alignment bonuses
    let kit = &champ.kit;
    let prof = &aug.profile;
    let name_l = aug.name.to_ascii_lowercase();
    let is_enchanter = build.damage_type.eq_ignore_ascii_case("Enchanter")
        || build.id.contains("enchanter");
    let is_ap_build = build.damage_type.eq_ignore_ascii_case("AP")
        || build.id.starts_with("ap_")
        || build.id.contains("mage");
    let is_ad_build = build.damage_type.eq_ignore_ascii_case("AD")
        || build.id.starts_with("ad_")
        || build.id.starts_with("adc_");
    let is_tank_build = build.damage_type.eq_ignore_ascii_case("Tank")
        || build.id.starts_with("tank");

    // Hard CC procs (especially Cruelty / Okrucieństwo — comet on immobilize/ground)
    if kit.has_hard_cc && (has_tag(aug, "cc_utility") || has_tag(aug, "cc_proc") || aug.id == "cruelty") {
        delta += if aug.id == "cruelty" { 22 } else { 10 };
        if reason.is_none() {
            reason = Some("Stałe aktywacje po Twoim CC".to_string());
        }
    }

    // Item-upgrade augments ("Upgrade Stormsurge", "Upgrade Collector", etc.) grant a massive item upgrade + 500g spike!
    let is_upgrade_aug = aug.id.starts_with("upgrade_") || name_l.starts_with("upgrade ");
    if is_upgrade_aug {
        let matches_role = (is_ap_build && (prof.scales_ap || has_tag(aug, "ap")))
            || (is_ad_build && (prof.scales_ad || has_tag(aug, "ad")))
            || (is_tank_build && (prof.scales_self_hp || prof.scales_armor_mr || has_tag(aug, "defense")))
            || (is_enchanter && (prof.scales_heal_shield || prof.scales_ap || has_tag(aug, "heal")));
        if matches_role {
            delta += 17;
            reason = Some("Ulepszenie przedmiotu + 500g".to_string());
        }
    }

    // Purist - Caster (AS -> Ability Haste converter): huge value on Enchanters (Sword of Blossoming Dawn / Ardent) & Haste casters
    if aug.id == "purist_caster" && (is_enchanter || kit.has_ally_support) {
        delta += 24;
        reason = Some("Konwersja AS → Haste (Miecz Kwitnącego Świtu)".to_string());
    } else if aug.id == "purist_caster" && is_ap_build && !kit.is_auto_attacker {
        delta += 9;
        if reason.is_none() {
            reason = Some("Konwersja AS → Haste dla maga".to_string());
        }
    }

    // Snowball augments are fun engage/utility, NOT top-priority over real CC/AP/DoT carries on squishy ranged mages
    if aug.id == "biggest_snowball_ever" && is_ap_build && champ.range_type.eq_ignore_ascii_case("ranged") {
        delta -= 12;
    }

    if kit.has_dash && has_tag(aug, "dash") {
        delta += 5;
    }
    if kit.has_ally_support && prof.scales_heal_shield {
        delta += 8;
        if reason.is_none() {
            reason = Some("Wzmacnia leczenie/tarcze".to_string());
        }
    }
    if kit.loves_back_to_basics && prof.seals_ultimate {
        delta += 14;
        reason = Some("Idealne pod kit bez ulta".to_string());
    }
    if kit.is_auto_attacker && (prof.is_sustained_aa || prof.is_attack_range) {
        delta += 7;
    }
    if kit.is_armor_tank && prof.scales_armor_mr {
        delta += 6;
    }

    (delta.clamp(-14, 44), reason)
}

fn compute_enemy_comp_delta(aug: &AugmentDef, enemy: &EnemyContextInput) -> (i32, Option<String>) {
    let prof = &aug.profile;
    let mut delta = 0i32;
    let mut reason: Option<String> = None;

    // Tanks / HP stackers -> %HP, penetration, burn
    if enemy.hp_tank_count >= 2
        && (prof.scales_enemy_hp || prof.scales_pen || has_tag(aug, "burn") || has_tag(aug, "dot"))
    {
        delta += if enemy.hp_tank_count >= 3 { 9 } else { 6 };
        reason = Some(format!("Kontra na {} tanków", enemy.hp_tank_count));
    }

    // Heavy melee -> kiting / anti-dive / AoE / CC
    if enemy.melee_count >= 3
        && (prof.grants_ms || has_tag(aug, "cc_utility") || has_tag(aug, "kiting") || has_tag(aug, "aoe"))
    {
        delta += 5;
        if reason.is_none() {
            reason = Some("Silne na skład melee".to_string());
        }
    }

    // Heavy ranged/poke -> sustain / engage / range
    if enemy.ranged_count >= 3
        && (prof.self_sustain || prof.is_attack_range || has_tag(aug, "dash") || has_tag(aug, "defense"))
    {
        delta += 5;
        if reason.is_none() {
            reason = Some("Kontra na poke wroga".to_string());
        }
    }

    // Heavy heal/shields -> burst / anti-heal / pen
    if (enemy.heal_drain_count >= 2 || enemy.shield_count >= 2)
        && (has_tag(aug, "burst_proc") || has_tag(aug, "anti_heal") || prof.scales_pen)
    {
        delta += 5;
        if reason.is_none() {
            reason = Some("Kontra na leczenie/tarcze".to_string());
        }
    }

    // Squishy enemy team -> burst / lethality / flat pen
    if enemy.squishy_count >= 4 && (has_tag(aug, "burst_proc") || has_tag(aug, "lethality") || prof.scales_crit) {
        delta += 4;
        if reason.is_none() {
            reason = Some("Mocny burst na kruchych".to_string());
        }
    }

    (delta.clamp(0, 12), reason)
}

fn compute_stage_delta(aug: &AugmentDef, stage: u8) -> (i32, Option<String>) {
    let name_l = aug.name.to_ascii_lowercase();
    let is_scaling = name_l.contains("quest:")
        || name_l.contains("phenomenal evil")
        || name_l.contains("slap around")
        || name_l.contains("stack")
        || has_tag(aug, "gold")
        || has_tag(aug, "hp_stack");

    let is_immediate_spike = has_tag(aug, "burst_proc")
        || aug.profile.scales_pen
        || aug.profile.empowers_ult
        || aug.profile.is_glass_cannon;

    if stage <= 2 && is_scaling {
        (5, Some("Świetne wczesne skalowanie".to_string()))
    } else if stage >= 3 && is_scaling {
        (-5, None)
    } else if stage >= 3 && is_immediate_spike {
        (4, Some("Mocny spike w late game".to_string()))
    } else {
        (0, None)
    }
}

fn compute_howling_abyss_delta(aug: &AugmentDef, champ: &ChampionDef, build: &BuildTemplateDef) -> i32 {
    let mods = &champ.aram_modifiers;
    let mut delta = 0i32;

    if mods.dmg_dealt <= 0.92 {
        if has_tag(aug, "ability_haste") || has_tag(aug, "cc_utility") || has_tag(aug, "utility") {
            delta += 3;
        } else if has_tag(aug, "burst_proc") && !build.damage_type.eq_ignore_ascii_case("Tank") {
            delta -= 2;
        }
    } else if mods.dmg_dealt >= 1.06
        && (has_tag(aug, "burst_proc")
            || aug.profile.scales_crit
            || has_tag(aug, "ap_amp")
            || has_tag(aug, "ad_amp"))
    {
        delta += 3;
    }

    if mods.dmg_taken >= 1.06 && (has_tag(aug, "defense") || has_tag(aug, "shield") || aug.profile.self_sustain) {
        delta += 3;
    }

    if mods.healing <= 0.85 && has_tag(aug, "heal") && !build.damage_type.eq_ignore_ascii_case("Enchanter") {
        delta -= 3;
    } else if mods.shielding >= 1.08 && has_tag(aug, "shield") {
        delta += 2;
    }

    delta.clamp(-5, 6)
}

fn compute_personal_delta(
    aug_id: &str,
    champ_stats: &HashMap<String, PersonalAugStat>,
    global_stats: &HashMap<String, PersonalAugStat>,
    prior_m: f64,
) -> i32 {
    if let Some(st) = champ_stats.get(aug_id) {
        if st.rated_games >= 2 {
            let shrunk = (st.wins as f64 + 0.5 * prior_m) / (st.rated_games as f64 + prior_m);
            return ((shrunk - 0.5) * 26.0).round().clamp(-6.0, 8.0) as i32;
        }
    }
    if let Some(st) = global_stats.get(aug_id) {
        if st.rated_games >= 4 {
            let shrunk = (st.wins as f64 + 0.5 * prior_m) / (st.rated_games as f64 + prior_m);
            return ((shrunk - 0.5) * 16.0).round().clamp(-4.0, 5.0) as i32;
        }
    }
    0
}

fn assign_letter_tiers(items: &mut [RankedAugmentScore]) {
    // v0.64.0 Calibrated 1-100 scale:
    // S+ = 85-99, S = 75-84, A = 65-74, B = 52-64, C = 38-51, D = 10-37 (hard traps always D)
    for item in items.iter_mut() {
        let sc = item.score;
        let letter = if item.is_hard_trap || sc < 38 {
            "D"
        } else if sc >= 85 {
            "S+"
        } else if sc >= 75 {
            "S"
        } else if sc >= 65 {
            "A"
        } else if sc >= 52 {
            "B"
        } else {
            "C"
        };
        item.letter_tier = letter.to_string();
    }
}

/// Main native Rust card ranking entry point.
/// Uses in-memory `OnceLock` dataset — frontend sends only lightweight match context.
pub fn rank_augments_rs(req: &RankAugmentsRequest) -> Vec<RankedAugmentScore> {
    let ds = get_dataset();
    let live_meta = get_live_meta();
    let champ = ds
        .champion_by_id
        .get(&req.champion_id)
        .map(|&i| &ds.champions[i])
        .or_else(|| ds.champions.first())
        .expect("champions dataset must not be empty");

    let build = resolve_build(champ, &req.build_id, ds);
    let picked_set: HashSet<String> = req.picked_ids.iter().cloned().collect();
    let fav_set: HashSet<String> = req.favorite_ids.iter().cloned().collect();
    let enemy_ctx = derive_enemy_context(&req.enemy_ids, req.enemy_context.as_ref(), ds);
    let stage = req.stage.clamp(1, 4);
    let pers_prior = ds.rules.priors.personal_history_prior_games.max(1.0);

    let mut out: Vec<RankedAugmentScore> = Vec::with_capacity(ds.augments.len());

    for aug in &ds.augments {
        let base = compute_normalized_baseline(aug, ds, &live_meta);
        let trap = evaluate_anti_trap(aug, champ, build, &picked_set);
        let syn = evaluate_synergies(aug, champ, &picked_set, ds);
        let (fit_delta, fit_reason) = compute_build_and_champ_fit(aug, champ, build);
        let (enemy_delta, enemy_reason) = compute_enemy_comp_delta(aug, &enemy_ctx);
        let (stage_delta, stage_reason) = compute_stage_delta(aug, stage);
        let ha_delta = compute_howling_abyss_delta(aug, champ, build);
        let pers_delta = compute_personal_delta(
            &aug.id,
            &req.personal_champ_augments,
            &req.personal_global_augments,
            pers_prior,
        );
        let is_fav = fav_set.contains(&aug.id);
        let is_picked = picked_set.contains(&aug.id);

        // Retired augments are heavily penalized so patch-guard prevents recommending removed cards
        let retired_pen = if base.is_retired { -30 } else { 0 };

        // Do not let synergies artificially inflate hard-trap cards!
        let effective_syn_bonus = if trap.is_hard_trap { 0 } else { syn.total_bonus };

        let raw_score = base.baseline_score
            + fit_delta
            + effective_syn_bonus
            + enemy_delta
            + stage_delta
            + ha_delta
            + pers_delta
            + trap.penalty
            + retired_pen
            + if is_fav { 6 } else { 0 };

        let final_score = if trap.is_hard_trap {
            raw_score.clamp(10, 37)
        } else {
            raw_score.clamp(20, 99)
        };

        // Strictly MAX 2 short, concrete Polish reasons per card
        let mut reasons: Vec<String> = Vec::with_capacity(2);
        if let Some(w) = trap.warning_pl {
            reasons.push(w);
        } else {
            if let Some(sr) = syn.short_reason_pl {
                reasons.push(sr);
            }
            if reasons.len() < 2 {
                if let Some(er) = enemy_reason {
                    reasons.push(er);
                }
            }
            if reasons.len() < 2 {
                if let Some(fr) = fit_reason {
                    reasons.push(fr);
                }
            }
            if reasons.len() < 2 {
                if let Some(str_r) = stage_reason {
                    reasons.push(str_r);
                }
            }
        }
        reasons.truncate(2);

        out.push(RankedAugmentScore {
            id: aug.id.clone(),
            tier: aug.tier.clone(),
            score: final_score,
            letter_tier: "B".to_string(),
            is_favorite: is_fav,
            is_picked,
            is_hard_trap: trap.is_hard_trap,
            is_retired: base.is_retired,
            confidence_level: base.confidence_level,
            confidence_score: base.confidence_score,
            sample_est: base.sample_est,
            active_synergies: if trap.is_hard_trap {
                vec![]
            } else {
                syn.active_synergies
            },
            reasons,
        });
    }

    assign_letter_tiers(&mut out);
    out.sort_by(|a, b| b.score.cmp(&a.score).then_with(|| a.id.cmp(&b.id)));
    out
}
