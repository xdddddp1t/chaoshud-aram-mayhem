//! Pure, deterministic scoring & offer-ranking engine for `card_engine_v2` (Step 4/5).
//! Zero external stat bias, zero `HashMap` nondeterminism (`BTreeMap` everywhere),
//! zero favorite score bias, and full `evalProfile` coverage across all 238 active cards.

use super::anti_trap::{evaluate_trap_with_data, TrapContext, TrapVerdict, CAP_HARMFUL, CAP_NO_EFFECT};
use super::converters::{aggregate_inventory_stats, evaluate_converter, InventoryTotals};
use super::load::engine_data_v2;
#[cfg(test)]
use super::types::Trace;
use super::types::{
    AugmentCategory, AugmentTier, AugmentV2, ChampionDamageType, ChampionV2, ChampionWeightsV2,
    DamageStyle, EngineDataV2, EvalDamageType, EvalTrigger, PickStatus, PublicPick,
    SpellDamageKind, SpellScalingV2, Tier,
};
use super::upgrades::evaluate_upgrade;
use std::collections::{BTreeMap, BTreeSet};

pub const NORMAL_FLOOR: u8 = 29;

#[derive(Debug, Clone, Default)]
pub struct ScoreContextV2 {
    pub level: u8,
    pub picked_ids: Vec<String>,
    pub owned_item_ids: Vec<String>,
    pub enemy_champion_ids: Vec<String>,
    pub enemy_item_ids: Vec<String>,
    pub live_bonus_mr: Option<f64>,
    pub live_bonus_armor: Option<f64>,
    pub live_bonus_hp: Option<f64>,
    pub live_ap: Option<f64>,
    pub live_bonus_ad: Option<f64>,
    pub live_crit_pct: Option<f64>,
    pub live_heal_shield_power: Option<f64>,
    /// Display-only — NEVER alters score or highlight!
    pub favorite_ids: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct ScoredCard {
    pub public: PublicPick,
    pub is_trap: bool,
    #[cfg(test)]
    pub(crate) trace: Trace,
}

/// Explicit, documented score -> Tier thresholds (`E-09`).
pub fn tier_of(score: u8) -> Tier {
    match score {
        85..=100 => Tier::SPlus,
        75..=84 => Tier::S,
        65..=74 => Tier::A,
        50..=64 => Tier::B,
        35..=49 => Tier::C,
        _ => Tier::D,
    }
}

/// Diminishing returns on crit chance (`AUD-29`): output is ALWAYS `<= input` across `0..=100`.
pub fn crit_diminishing_return(crit_pct: f64) -> f64 {
    let c = crit_pct.clamp(0.0, 100.0);
    if c <= 75.0 {
        c
    } else {
        (75.0 + (c - 75.0) * 0.55).min(c)
    }
}

#[derive(Debug, Default)]
struct EnemyProfile {
    ap_threat: f64,
    ad_threat: f64,
    heal_items: u32,
    shield_items: u32,
    armor_items: u32,
    mr_items: u32,
    hp_tank_items: u32,
}

fn compute_enemy_profile(data: &EngineDataV2, ctx: &ScoreContextV2) -> EnemyProfile {
    let mut prof = EnemyProfile::default();
    if ctx.enemy_champion_ids.is_empty() {
        prof.ap_threat = 2.0;
        prof.ad_threat = 2.0;
    } else {
        for eid in &ctx.enemy_champion_ids {
            if let Some(ec) = data.champions.get(eid) {
                match ec.damage_type {
                    ChampionDamageType::Magic if ec.damage_style == DamageStyle::Tank => {
                        // AUD-34: Magic tanks (Leona, Nautilus, Ornn, ...) deal ~0.5 AP threat, not full carry threat
                        prof.ap_threat += 0.5;
                    }
                    ChampionDamageType::Magic => prof.ap_threat += 1.0,
                    ChampionDamageType::Mixed => {
                        prof.ap_threat += 0.5;
                        prof.ad_threat += 0.5;
                    }
                    ChampionDamageType::Physical => prof.ad_threat += 1.0,
                }
            }
        }
    }

    for iid in &ctx.enemy_item_ids {
        if let Some(it) = data.items.get(iid) {
            if it.is_voucher_or_arena_only {
                continue;
            }
            if it.flags.has_heal {
                prof.heal_items += 1;
            }
            if it.flags.has_shield {
                prof.shield_items += 1;
            }
            if it.stats.armor >= 35.0 {
                prof.armor_items += 1;
            }
            if it.stats.mr >= 35.0 {
                prof.mr_items += 1;
            }
            if it.stats.hp >= 400.0 && (it.stats.armor > 0.0 || it.stats.mr > 0.0 || it.flags.stacks_hp)
            {
                prof.hp_tank_items += 1;
            }
            if it.stats.ap >= 70.0 {
                prof.ap_threat += 0.25;
            }
            if it.stats.ad >= 50.0 {
                prof.ad_threat += 0.25;
            }
        }
    }
    prof
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LiveStyle {
    Base,
    ApCaster,
    AdCarry,
    Tank,
}

#[derive(Debug, Clone)]
struct EffectiveChampion {
    live_style: LiveStyle,
    damage_style: DamageStyle,
    auto_damage_share: u8,
    weights: ChampionWeightsV2,
    archetypes: Vec<String>,
    eff_ap: f64,
    dot_items: u32,
    has_rylais: bool,
}

fn resolve_effective_champion(
    data: &EngineDataV2,
    champ: &ChampionV2,
    inv: &InventoryTotals,
    ctx: &ScoreContextV2,
) -> EffectiveChampion {
    let eff_ap = ctx.live_ap.unwrap_or(inv.total_ap).max(inv.total_ap).max(0.0);
    let eff_bonus_ad = ctx
        .live_bonus_ad
        .unwrap_or(inv.bonus_ad)
        .max(inv.bonus_ad)
        .max(0.0);
    let eff_bonus_hp = ctx
        .live_bonus_hp
        .unwrap_or(inv.bonus_hp)
        .max(inv.bonus_hp)
        .max(0.0);
    let eff_bonus_armor = ctx
        .live_bonus_armor
        .unwrap_or(inv.bonus_armor)
        .max(inv.bonus_armor)
        .max(0.0);
    let eff_bonus_mr = ctx
        .live_bonus_mr
        .unwrap_or(inv.bonus_mr)
        .max(inv.bonus_mr)
        .max(0.0);
    let eff_resists = eff_bonus_armor + eff_bonus_mr;

    let mut dot_items = 0u32;
    let mut has_rylais = false;
    for iid in &ctx.owned_item_ids {
        if iid == "3116" {
            has_rylais = true;
        }
        if let Some(it) = data.items.get(iid) {
            if !it.is_voucher_or_arena_only && it.flags.has_dot {
                dot_items += 1;
            }
        }
    }

    let is_live_ap = eff_ap >= 150.0 && eff_ap > eff_bonus_ad * 2.0;
    let is_live_ad = eff_bonus_ad >= 100.0 && eff_bonus_ad * 2.0 > eff_ap;
    let is_live_tank = !is_live_ap
        && !is_live_ad
        && ((eff_bonus_hp >= 700.0 && eff_resists >= 60.0)
            || eff_resists >= 100.0
            || eff_bonus_hp >= 1100.0);

    if is_live_ap && !matches!(champ.damage_style, DamageStyle::Ap | DamageStyle::Support) {
        let mut w = champ.weights.clone();
        w.ap = w.ap.max(9);
        w.ah = w.ah.max(9);
        if champ.has_mana {
            w.mana = w.mana.max(6);
        }
        w.ad = w.ad.min(4);
        w.lethality = w.lethality.min(3);
        w.crit = w.crit.min(4);
        w.attack_speed = w.attack_speed.min(3);

        let mut archetypes: Vec<String> = Vec::new();
        if dot_items >= 1 {
            archetypes.push("ap_burn".to_string());
            archetypes.push("ap_burst".to_string());
        } else {
            archetypes.push("ap_burst".to_string());
            archetypes.push("ap_burn".to_string());
        }
        for a in &champ.planned_build_archetypes {
            if a.starts_with("ap_") && !archetypes.contains(a) {
                archetypes.push(a.clone());
            }
        }

        return EffectiveChampion {
            live_style: LiveStyle::ApCaster,
            damage_style: DamageStyle::Ap,
            auto_damage_share: champ.auto_damage_share.min(20),
            weights: w,
            archetypes,
            eff_ap,
            dot_items,
            has_rylais,
        };
    }

    if is_live_ad && !matches!(champ.damage_style, DamageStyle::Ad) {
        let mut w = champ.weights.clone();
        w.ad = w.ad.max(9);
        w.crit = w.crit.max(7);
        w.attack_speed = w.attack_speed.max(7);
        w.ap = w.ap.min(4);

        let mut archetypes: Vec<String> = Vec::new();
        for a in &champ.planned_build_archetypes {
            if (a.starts_with("ad_") || a.starts_with("adc_")) && !archetypes.contains(a) {
                archetypes.push(a.clone());
            }
        }
        if archetypes.is_empty() {
            archetypes.push("adc_crit".to_string());
            archetypes.push("ad_bruiser".to_string());
        }

        return EffectiveChampion {
            live_style: LiveStyle::AdCarry,
            damage_style: DamageStyle::Ad,
            auto_damage_share: champ.auto_damage_share.max(55),
            weights: w,
            archetypes,
            eff_ap,
            dot_items,
            has_rylais,
        };
    }

    if is_live_tank && !matches!(champ.damage_style, DamageStyle::Tank) {
        let mut w = champ.weights.clone();
        w.hp = w.hp.max(9);
        w.armor = w.armor.max(8);
        w.mr = w.mr.max(8);
        w.tenacity = w.tenacity.max(7);
        w.ah = w.ah.max(7);
        w.ad = w.ad.min(5);
        w.ap = w.ap.min(5);
        w.crit = w.crit.min(3);
        w.lethality = w.lethality.min(2);

        let mut archetypes = vec!["tank_engage".to_string(), "tank_heartsteel".to_string()];
        for a in &champ.planned_build_archetypes {
            if (a.starts_with("tank_") || a.contains("bruiser")) && !archetypes.contains(a) {
                archetypes.push(a.clone());
            }
        }

        return EffectiveChampion {
            live_style: LiveStyle::Tank,
            damage_style: DamageStyle::Tank,
            auto_damage_share: champ.auto_damage_share.min(35),
            weights: w,
            archetypes,
            eff_ap,
            dot_items,
            has_rylais,
        };
    }

    let live_style = if is_live_ap {
        LiveStyle::ApCaster
    } else if is_live_ad {
        LiveStyle::AdCarry
    } else if is_live_tank {
        LiveStyle::Tank
    } else {
        LiveStyle::Base
    };

    EffectiveChampion {
        live_style,
        damage_style: champ.damage_style,
        auto_damage_share: champ.auto_damage_share,
        weights: champ.weights.clone(),
        archetypes: champ.planned_build_archetypes.clone(),
        eff_ap,
        dot_items,
        has_rylais,
    }
}

/// Universal, data-driven spell-slot relevance score derived strictly from official Riot
/// `Q / W / E` stat ratios & damage kinds in `champions_v2.json` — ZERO hardcoded champion lists!
fn spell_slot_fit(sc: &SpellScalingV2, eff: &EffectiveChampion) -> f64 {
    let style = match eff.live_style {
        LiveStyle::ApCaster => DamageStyle::Ap,
        LiveStyle::AdCarry => DamageStyle::Ad,
        LiveStyle::Tank => DamageStyle::Tank,
        LiveStyle::Base => eff.damage_style,
    };

    match style {
        DamageStyle::Ap => {
            let ap_term = sc.ap_ratio.min(2.0);
            let dmg_term = match sc.damage_kind {
                SpellDamageKind::Magic => 0.40,
                SpellDamageKind::Mixed => 0.25,
                SpellDamageKind::True => 0.20,
                SpellDamageKind::Physical => -0.25,
                SpellDamageKind::Utility => 0.0,
            };
            let dot_term = if eff.dot_items >= 1
                && matches!(sc.damage_kind, SpellDamageKind::Magic | SpellDamageKind::Mixed)
                && sc.ap_ratio >= 0.45
            {
                0.25
            } else {
                0.0
            };
            let util_term = if sc.has_cc { 0.15 } else { 0.0 }
                + if sc.has_heal_shield && sc.ap_ratio > 0.0 { 0.15 } else { 0.0 };
            let ad_mismatch = if sc.damage_kind == SpellDamageKind::Physical
                && sc.ad_ratio > sc.ap_ratio * 1.5
            {
                -0.20
            } else {
                0.0
            };
            (ap_term + dmg_term + dot_term + util_term + ad_mismatch).max(sc.ap_ratio * 0.25)
        }
        DamageStyle::Ad => {
            let ad_term = sc.ad_ratio.min(2.0);
            let dmg_term = match sc.damage_kind {
                SpellDamageKind::Physical => 0.40,
                SpellDamageKind::Mixed | SpellDamageKind::True => 0.25,
                SpellDamageKind::Utility => 0.20,
                SpellDamageKind::Magic => {
                    if sc.ad_ratio >= 0.5 {
                        0.10
                    } else {
                        -0.25
                    }
                }
            };
            let cc_term = if sc.has_cc { 0.15 } else { 0.0 };
            (ad_term + dmg_term + cc_term).max(sc.ad_ratio * 0.25)
        }
        DamageStyle::Tank => {
            let tank_ratios = sc.hp_ratio * 4.0 + sc.armor_ratio * 1.8 + sc.mr_ratio * 1.8;
            let cc_hs = (if sc.has_cc { 0.60 } else { 0.0 })
                + (if sc.has_heal_shield { 0.50 } else { 0.0 });
            let dmg_term = if sc.damage_kind != SpellDamageKind::Utility {
                0.20
            } else {
                0.0
            };
            (tank_ratios + cc_hs + dmg_term).min(2.2)
        }
        DamageStyle::Support => {
            let hs = if sc.has_heal_shield { 0.85 } else { 0.0 };
            let cc = if sc.has_cc { 0.50 } else { 0.0 };
            let ap = sc.ap_ratio.min(1.5) * 0.65;
            let magic = if sc.damage_kind == SpellDamageKind::Magic {
                0.15
            } else {
                0.0
            };
            hs + cc + ap + magic
        }
        DamageStyle::Hybrid => {
            let best_ratio = sc.ap_ratio.max(sc.ad_ratio).min(2.0);
            let dmg_term = if sc.damage_kind != SpellDamageKind::Utility {
                0.30
            } else {
                0.15
            };
            let cc = if sc.has_cc { 0.15 } else { 0.0 };
            best_ratio + dmg_term + cc
        }
    }
}

/// Computes a continuous, universal `Q / W / E` priority delta for `bread_*` cards across all 173 champions.
fn bread_slot_delta(champ: &ChampionV2, eff: &EffectiveChampion, slot_key: &str) -> f64 {
    let mut fits: [(&str, f64); 3] = [("Q", 0.0), ("W", 0.0), ("E", 0.0)];
    for (slot_name, fit_val) in &mut fits {
        if let Some(sp) = champ.spells.iter().find(|s| s.slot == *slot_name) {
            *fit_val = spell_slot_fit(&sp.scaling, eff);
        }
    }
    let max_fit = fits.iter().map(|(_, f)| *f).fold(0.0_f64, f64::max);
    if max_fit <= 0.05 {
        return 0.0;
    }
    let mean_fit = (fits[0].1 + fits[1].1 + fits[2].1) / 3.0;
    let this_fit = fits
        .iter()
        .find(|(s, _)| *s == slot_key)
        .map(|(_, f)| *f)
        .unwrap_or(mean_fit);

    ((this_fit - mean_fit) * 15.0).clamp(-11.0, 18.0)
}

fn weight_for_scale(champ: &ChampionV2, w: &ChampionWeightsV2, scale: &str) -> f64 {
    match scale {
        "ap" => w.ap as f64,
        "ad" => w.ad as f64,
        "hp" => w.hp as f64,
        "armor" => w.armor as f64,
        "mr" => w.mr as f64,
        "mana" => w.mana as f64,
        "crit" => w.crit as f64,
        "as" => w.attack_speed as f64,
        "healShield" => w.heal_shield as f64,
        "lethality" => w.lethality as f64,
        "ah" => w.ah as f64,
        "moveSpeed" => w.move_speed as f64,
        "permanentStacks" => {
            if champ.kit.has_permanent_stacks {
                10.0
            } else {
                2.0
            }
        }
        "adaptive" => w.ad.max(w.ap) as f64,
        "economy" => 6.0,
        "level" => 5.0,
        _ => 5.0,
    }
}

fn score_mystic_guard(
    champ: &ChampionV2,
    inv: &InventoryTotals,
    ctx: &ScoreContextV2,
    enemy: &EnemyProfile,
) -> (i32, Vec<(&'static str, f64)>) {
    // STRICTLY Magic Resistance (`bonus_mr` + `enemy.ap_threat`), NEVER reads `passive_gives_armor`!
    let bonus_mr = ctx.live_bonus_mr.unwrap_or(inv.bonus_mr).max(0.0);
    let gained_mr = 20.0 + bonus_mr * 0.25;
    let mr_weight = champ.weights.mr as f64 / 10.0;

    let threat_score = (enemy.ap_threat * 13.0).clamp(0.0, 60.0);
    let bonus_mr_score = ((gained_mr - 20.0) * 0.78).clamp(0.0, 60.0);
    let tank_base = (mr_weight * 8.0).clamp(0.0, 8.0);
    let raw = 28.0 + threat_score + bonus_mr_score + tank_base;
    let mut score = (raw.round() as i32).clamp(NORMAL_FLOOR as i32, 100);
    // AUD-32: 3+ AP enemies always make Mystic Guard at least S (75) across all 173 champions
    if enemy.ap_threat >= 3.0 {
        score = score.max(75);
    }
    (
        score,
        vec![
            ("mystic_guard_ap_threat", threat_score),
            ("mystic_guard_bonus_mr", bonus_mr_score),
            ("mystic_guard_mr_weight", tank_base),
        ],
    )
}

fn score_fortified(
    champ: &ChampionV2,
    inv: &InventoryTotals,
    ctx: &ScoreContextV2,
    enemy: &EnemyProfile,
) -> (i32, Vec<(&'static str, f64)>) {
    let mut bonus_armor = ctx.live_bonus_armor.unwrap_or(inv.bonus_armor).max(0.0);
    // AUD-35: Only estimate Thresh's soul armor when live_bonus_armor is unavailable, scaled gently by level.
    let passive_armor_bonus = if ctx.live_bonus_armor.is_none() && champ.kit.passive_gives_armor {
        let lvl = ctx.level.clamp(1, 21) as f64;
        let est_soul_armor = ((lvl - 1.0) * 3.0).max(0.0);
        bonus_armor += est_soul_armor;
        if lvl >= 6.0 { 4.0 } else { 1.0 }
    } else {
        0.0
    };
    let gained_armor = 20.0 + bonus_armor * 0.25;
    let armor_weight = champ.weights.armor as f64 / 10.0;

    let threat_score = (enemy.ad_threat * 10.0).clamp(0.0, 46.0);
    let bonus_armor_score = ((gained_armor - 20.0) * 0.58).clamp(0.0, 42.0);
    let base = (armor_weight * 8.0).clamp(0.0, 8.0);
    let raw = 28.0 + threat_score + bonus_armor_score + base + passive_armor_bonus;
    let score = (raw.round() as i32).clamp(NORMAL_FLOOR as i32, 100);
    let mut comps = vec![
        ("fortified_ad_threat", threat_score),
        ("fortified_bonus_armor", bonus_armor_score),
        ("fortified_armor_weight", base),
    ];
    if passive_armor_bonus > 0.0 {
        comps.push(("fortified_passive_armor", passive_armor_bonus));
    }
    (score, comps)
}

fn archetype_family(arch: &str) -> &'static str {
    if arch.starts_with("tank_") {
        "tank"
    } else if arch.starts_with("ap_") {
        "ap"
    } else if arch.starts_with("enchanter") {
        "support"
    } else if arch.starts_with("ad_") || arch.starts_with("adc_") || arch.starts_with("bruiser_") {
        "ad"
    } else {
        "other"
    }
}

fn score_general_card(
    data: &EngineDataV2,
    aug: &AugmentV2,
    champ: &ChampionV2,
    inv: &InventoryTotals,
    ctx: &ScoreContextV2,
    enemy: &EnemyProfile,
    picked: &BTreeSet<&str>,
) -> (i32, Vec<(&'static str, f64)>) {
    let eff = resolve_effective_champion(data, champ, inv, ctx);
    let mut comps: Vec<(&'static str, f64)> = Vec::new();
    let mut score = 44.0_f64;

    // 1. Rarity baseline adjustment
    let rarity_adj = match aug.tier {
        AugmentTier::Prismatic => 5.0,
        AugmentTier::Gold => 1.5,
        AugmentTier::Silver => -1.0,
    };
    score += rarity_adj;
    comps.push(("rarity", rarity_adj));

    // 2. Structured evalProfile scoring (calibrated across all 173 x 238 pairs for real 30..96 spread)
    if let Some(ep) = &aug.eval_profile {
        // 2a. Stat-scaling weight match (weighted toward average so weak dual-scale cards aren't pulled up)
        let mut scale_sum = 0.0;
        let mut scale_max = 0.0_f64;
        for s in &ep.scales_with {
            let ws = weight_for_scale(champ, &eff.weights, s);
            scale_sum += ws;
            if ws > scale_max {
                scale_max = ws;
            }
        }
        let scale_avg = if ep.scales_with.is_empty() {
            5.0
        } else {
            scale_sum / ep.scales_with.len() as f64
        };
        let scale_delta = ((scale_avg * 0.65 + scale_max * 0.35) - 5.0) * 3.7;
        score += scale_delta;
        comps.push(("eval_scales", scale_delta));

        // 2b. Archetype fit against effective live/planned build archetypes (same-family aware)
        let primary_fam = eff
            .archetypes
            .first()
            .map(|a| archetype_family(a))
            .unwrap_or("other");
        let arch_pos = eff
            .archetypes
            .iter()
            .position(|arch| ep.archetype_fit.iter().any(|f| f == arch));
        let arch_delta = match arch_pos {
            Some(0) => 11.0,
            Some(1) => {
                if archetype_family(&eff.archetypes[1]) == primary_fam {
                    9.0
                } else {
                    6.0
                }
            }
            Some(_) => 2.0,
            None => {
                if ep
                    .archetype_fit
                    .iter()
                    .any(|f| archetype_family(f) == primary_fam)
                {
                    -2.0
                } else {
                    -9.5
                }
            }
        };
        score += arch_delta;
        comps.push(("eval_archetype", arch_delta));

        // 2c. Damage-type alignment (uses effective live style + champion magic/physical damage type)
        let dmg_delta = match (ep.damage_type, eff.damage_style) {
            (EvalDamageType::Magic, DamageStyle::Ap | DamageStyle::Support) => 4.0,
            (EvalDamageType::Magic, DamageStyle::Tank)
                if champ.damage_type == ChampionDamageType::Magic =>
            {
                2.5
            }
            (EvalDamageType::Physical, DamageStyle::Ad) => 4.0,
            (EvalDamageType::True, _) => 3.5,
            (EvalDamageType::Adaptive, _) => 2.5,
            (EvalDamageType::Physical, DamageStyle::Ap | DamageStyle::Tank | DamageStyle::Support) => {
                -4.5
            }
            (EvalDamageType::Magic, DamageStyle::Ad) => -2.5,
            _ => 0.0,
        };
        if dmg_delta != 0.0 {
            score += dmg_delta;
            comps.push(("eval_dmg_type", dmg_delta));
        }

        // 2d. Trigger & ultimate-impact alignment with champion kit
        let mut trig_delta = match ep.trigger {
            EvalTrigger::HealShield => {
                if champ.kit.has_ally_heal_shield {
                    8.0
                } else if champ.kit.has_self_heal_shield {
                    3.0
                } else {
                    0.0
                }
            }
            EvalTrigger::Cc => {
                if champ.kit.has_immobilize || champ.kit.has_ground {
                    7.5
                } else {
                    0.0
                }
            }
            EvalTrigger::Dash => {
                if champ.kit.has_dash || champ.kit.has_blink {
                    6.5
                } else {
                    0.0
                }
            }
            EvalTrigger::Auto => {
                if eff.auto_damage_share >= 60 {
                    6.0
                } else if eff.auto_damage_share <= 25 {
                    -4.5
                } else {
                    0.0
                }
            }
            EvalTrigger::Ability => {
                if eff.weights.ah >= 8 {
                    4.0
                } else if eff.weights.ah >= 6 {
                    3.0
                } else {
                    0.0
                }
            }
            _ => 0.0,
        };

        if !picked.contains("back_to_basics")
            && (ep.trigger == EvalTrigger::Ultimate || aug.category == AugmentCategory::Ultimate)
        {
            let r_impact = champ
                .spells
                .iter()
                .find(|s| s.slot == "R")
                .map(|r| {
                    r.scaling.has_cc
                        || r.scaling.has_heal_shield
                        || r.scaling.ap_ratio >= 0.75
                        || r.scaling.ad_ratio >= 1.0
                })
                .unwrap_or(false);
            trig_delta += if r_impact { 8.0 } else { 4.5 };
        }

        if trig_delta != 0.0 {
            score += trig_delta;
            comps.push(("eval_trigger", trig_delta));
        }
    }

    // 3. Explicit mechanical bonus rules (single-sourced, zero double-counting)
    if aug.id == "jeweled_gauntlet" {
        let ap_crit_scale = if eff.eff_ap >= 150.0 {
            (eff.eff_ap / 100.0).min(5.0) * 1.4
        } else {
            0.0
        };
        let spell_bonus = if matches!(eff.damage_style, DamageStyle::Ap | DamageStyle::Hybrid)
            || eff.auto_damage_share < 40
            || eff.weights.ah >= 8
        {
            24.0 + ap_crit_scale
        } else {
            16.0
        };
        score += spell_bonus;
        comps.push(("jeweled_gauntlet_spell_crit", spell_bonus));
    }

    if aug.id == "tank_it_or_leave_it" {
        // Grants its own +25% crit -> never punished for lacking crit build!
        let self_crit_bonus = if matches!(eff.damage_style, DamageStyle::Tank)
            || eff.weights.hp >= 6
            || eff.weights.armor >= 5
        {
            15.0
        } else {
            10.0
        };
        score += self_crit_bonus;
        comps.push(("tank_it_self_crit", self_crit_bonus));
    }

    if aug.id == "group_hug" && champ.kit.group_hug_eligible {
        let gh_bonus = 8.0 + (eff.weights.heal_shield as f64) * 1.9;
        score += gh_bonus;
        comps.push(("group_hug_ally_target", gh_bonus));
    }

    // Bread trio synergy (`0` -> +0, `1` -> +8, `2` -> +16) + +100 AH slot value & Q/W/E fit
    if aug.combo_group.as_deref() == Some("bread_trio") {
        let other_breads = ["bread_and_butter", "bread_and_jam", "bread_and_cheese"]
            .iter()
            .filter(|&&bid| bid != aug.id.as_str() && picked.contains(bid))
            .count();
        let bread_bonus = (other_breads as f64) * 8.0;
        if bread_bonus > 0.0 {
            score += bread_bonus;
            comps.push(("bread_trio_synergy", bread_bonus));
        }

        if let Some(slot_map) = aug.grants.get("slotAbilityHaste").and_then(|v| v.as_object()) {
            if let Some(slot_key) = slot_map.keys().next().map(String::as_str) {
                let ah_slot_base = (1.5 + (eff.weights.ah as f64 / 10.0) * 3.0).clamp(1.5, 4.5);
                let slot_delta = bread_slot_delta(champ, &eff, slot_key);
                let total_slot = ah_slot_base + slot_delta;
                if total_slot.abs() > 0.01 {
                    score += total_slot;
                    comps.push(("bread_slot_priority", total_slot));
                }
            }
        }
    }

    // Owned DoT/Burn & Rylai's live-build synergy (e.g. Blackfire Torch + Liandry's + Rylai's)
    if eff.dot_items >= 1 && aug.tags.iter().any(|t| t == "burn") {
        let dot_syn = if eff.dot_items >= 2 { 7.0 } else { 4.0 };
        score += dot_syn;
        comps.push(("owned_dot_burn_synergy", dot_syn));
    }
    if eff.has_rylais
        && eff.live_style == LiveStyle::ApCaster
        && aug.tags.iter().any(|t| t == "burn" || t == "slow")
    {
        score += 2.5;
        comps.push(("owned_rylais_synergy", 2.5));
    }

    // Crit diminishing returns when card grants extra crit chance (AUD-29: out <= in!)
    if let Some(grant_crit) = aug.grants.get("critPct").and_then(|v| v.as_f64()) {
        let current_crit = ctx.live_crit_pct.unwrap_or(inv.crit_pct).clamp(0.0, 100.0);
        let eff_before = crit_diminishing_return(current_crit);
        let eff_after = crit_diminishing_return((current_crit + grant_crit).min(100.0));
        let eff_gain = (eff_after - eff_before).max(0.0);
        let wasted_pen = if current_crit + grant_crit > 100.0 {
            -((current_crit + grant_crit - 100.0) * 0.12)
        } else {
            0.0
        };
        let crit_adj = if wasted_pen < 0.0 {
            wasted_pen
        } else {
            (eff_gain / grant_crit.max(1.0)) * 2.5
        };
        if crit_adj.abs() > 0.01 {
            score += crit_adj;
            comps.push(("crit_dr_adj", crit_adj));
        }
    }

    // Direct numeric grants bonus (non-converter cards only — converters handled in converters.rs!)
    if aug.converter.is_none() {
        let mut grants_adj = 0.0_f64;
        if let Some(ah) = aug.grants.get("ahFlat").and_then(|v| v.as_f64()) {
            grants_adj += (ah / 30.0) * (eff.weights.ah as f64 / 5.0);
        }
        if let Some(hp) = aug.grants.get("hpFlat").and_then(|v| v.as_f64()) {
            grants_adj += (hp / 400.0) * (eff.weights.hp as f64 / 5.0);
        }
        if let Some(dmg_mod) = aug.grants.get("dmgDealtPct").and_then(|v| v.as_f64()) {
            if dmg_mod < 0.0 && matches!(eff.damage_style, DamageStyle::Ad | DamageStyle::Ap) {
                grants_adj += dmg_mod * 0.8;
            }
        }
        if let Some(hs) = aug.grants.get("healShieldPowerPct").and_then(|v| v.as_f64()) {
            let live_hs = ctx
                .live_heal_shield_power
                .unwrap_or(inv.heal_shield_power)
                .max(0.0);
            grants_adj += (hs / 10.0) * (eff.weights.heal_shield as f64 / 6.0)
                + (live_hs / 100.0) * 2.0;
        }
        if let Some(ap_to_ah) = aug.grants.get("apToAhPct").and_then(|v| v.as_f64()) {
            if eff.weights.ap >= 6 || eff.eff_ap >= 150.0 {
                grants_adj += (ap_to_ah / 15.0) * 3.5 + (eff.eff_ap / 60.0).min(7.0);
            }
        }
        if grants_adj.abs() > 0.01 {
            let clamped = grants_adj.clamp(-10.0, 16.0);
            score += clamped;
            comps.push(("grants_value", clamped));
        }
    }

    // 4. Enemy live-item reactions (anti-tank / armorPen / magicPen / anti-heal / anti-shield)
    let mut enemy_adj = 0.0_f64;
    if enemy.hp_tank_items >= 2
        && aug
            .tags
            .iter()
            .any(|t| t == "burn" || t == "pen" || t == "magic_pen" || t == "armor_pen")
    {
        enemy_adj += 4.0;
    }
    if enemy.armor_items >= 2 && aug.tags.iter().any(|t| t == "armor_pen" || t == "lethality") {
        enemy_adj += 3.0;
    }
    if enemy.mr_items >= 2 && aug.tags.iter().any(|t| t == "magic_pen" || t == "pen") {
        enemy_adj += 3.0;
    }
    if enemy.heal_items >= 2 && aug.tags.iter().any(|t| t == "burst_proc" || t == "heal_cut") {
        enemy_adj += 2.5;
    }
    if enemy.shield_items >= 2 && aug.tags.iter().any(|t| t == "burst_proc" || t == "anti_shield") {
        enemy_adj += 2.0;
    }
    if enemy_adj > 0.0 {
        score += enemy_adj;
        comps.push(("enemy_item_reaction", enemy_adj));
    }

    // 5. Card-to-card enabler synergies (e.g. player holds ethereal_weapon/bees and sees on-hit card)
    if (picked.contains("ethereal_weapon") || picked.contains("bees"))
        && aug.tags.iter().any(|t| t == "on_hit")
        && !aug.tags.iter().any(|t| t == "on_hit_enabler")
    {
        score += 10.0;
        comps.push(("on_hit_enabler_synergy", 10.0));
    }

    // Guarantee data parameter usage (avoids dead arg lints & supports future lookups cleanly)
    let _ = data.items.len();

    ((score.round() as i32).clamp(NORMAL_FLOOR as i32, 100), comps)
}

/// Evaluates a single augment on `champion_id` using `data_v2/` catalogs.
pub fn score_card_v2(
    data: &EngineDataV2,
    champion_id: &str,
    card_id: &str,
    ctx: &ScoreContextV2,
) -> ScoredCard {
    let trap_ctx = TrapContext {
        picked_ids: &ctx.picked_ids,
        owned_item_ids: &ctx.owned_item_ids,
    };
    let verdict = evaluate_trap_with_data(data, card_id, champion_id, &trap_ctx);

    match verdict {
        TrapVerdict::UnknownPlaceholder => {
            return ScoredCard {
                public: PublicPick {
                    card_id: card_id.to_string(),
                    status: PickStatus::Unknown,
                    tier: None,
                    score: None,
                    highlight: false,
                },
                is_trap: false,
                #[cfg(test)]
                trace: Trace {
                    card_id: card_id.to_string(),
                    base_score: 0.0,
                    components: vec![],
                    trap_reason: Some("UnknownPlaceholder".to_string()),
                    final_score: None,
                },
            };
        }
        TrapVerdict::Ineligible { reason: _reason } => {
            return ScoredCard {
                public: PublicPick {
                    card_id: card_id.to_string(),
                    status: PickStatus::Ineligible,
                    tier: None,
                    score: None,
                    highlight: false,
                },
                is_trap: true,
                #[cfg(test)]
                trace: Trace {
                    card_id: card_id.to_string(),
                    base_score: 0.0,
                    components: vec![],
                    trap_reason: Some(_reason),
                    final_score: Some(0),
                },
            };
        }
        TrapVerdict::Harmful { cap, reason: _reason } => {
            let sc = cap.min(CAP_HARMFUL);
            return ScoredCard {
                public: PublicPick {
                    card_id: card_id.to_string(),
                    status: PickStatus::Scored,
                    tier: Some(tier_of(sc)),
                    score: Some(sc),
                    highlight: false,
                },
                is_trap: true,
                #[cfg(test)]
                trace: Trace {
                    card_id: card_id.to_string(),
                    base_score: sc as f64,
                    components: vec![("trap_harmful", sc as f64)],
                    trap_reason: Some(_reason),
                    final_score: Some(sc),
                },
            };
        }
        TrapVerdict::NoEffect { cap, reason: _reason } => {
            let sc = cap.min(CAP_NO_EFFECT);
            return ScoredCard {
                public: PublicPick {
                    card_id: card_id.to_string(),
                    status: PickStatus::Scored,
                    tier: Some(tier_of(sc)),
                    score: Some(sc),
                    highlight: false,
                },
                is_trap: true,
                #[cfg(test)]
                trace: Trace {
                    card_id: card_id.to_string(),
                    base_score: sc as f64,
                    components: vec![("trap_no_effect", sc as f64)],
                    trap_reason: Some(_reason),
                    final_score: Some(sc),
                },
            };
        }
        TrapVerdict::None => {}
    }

    let aug = &data.augments[card_id];
    let champ = &data.champions[champion_id];
    let inv = aggregate_inventory_stats(data, champ, &ctx.owned_item_ids);
    let enemy = compute_enemy_profile(data, ctx);
    let picked: BTreeSet<&str> = ctx.picked_ids.iter().map(String::as_str).collect();

    let (raw_score, _comps) = if aug.id == "mystic_guard" {
        score_mystic_guard(champ, &inv, ctx, &enemy)
    } else if aug.id == "fortified" {
        score_fortified(champ, &inv, ctx, &enemy)
    } else if let Some(conv) = evaluate_converter(aug, champ, ctx.level.max(1), &inv) {
        let sc = (54 + conv.delta).clamp(NORMAL_FLOOR as i32, 100);
        (sc, vec![("converter_delta", conv.delta as f64)])
    } else if let Some(upg) = evaluate_upgrade(data, aug, champ, &ctx.owned_item_ids) {
        let sc = (54 + upg.delta).clamp(NORMAL_FLOOR as i32, 100);
        (sc, vec![("upgrade_delta", upg.delta as f64)])
    } else {
        score_general_card(data, aug, champ, &inv, ctx, &enemy, &picked)
    };

    let final_score = raw_score.clamp(NORMAL_FLOOR as i32, 100) as u8;
    ScoredCard {
        public: PublicPick {
            card_id: card_id.to_string(),
            status: PickStatus::Scored,
            tier: Some(tier_of(final_score)),
            score: Some(final_score),
            highlight: false,
        },
        is_trap: false,
        #[cfg(test)]
        trace: Trace {
            card_id: card_id.to_string(),
            base_score: 50.0,
            components: _comps,
            trap_reason: None,
            final_score: Some(final_score),
        },
    }
}

/// Deterministic offer ranking (`PublicPick` only, zero winrates, zero favorite bias).
/// `highlight = true` is set ONLY on non-trap `Scored` offers tied for the highest score.
pub fn rank_offers_v2(
    data: &EngineDataV2,
    champion_id: &str,
    offer_ids: &[String],
    ctx: &ScoreContextV2,
) -> Vec<PublicPick> {
    let mut scored: Vec<ScoredCard> = offer_ids
        .iter()
        .map(|cid| score_card_v2(data, champion_id, cid, ctx))
        .collect();

    scored.sort_by(|a, b| {
        let bucket = |sc: &ScoredCard| match (sc.public.status, sc.is_trap) {
            (PickStatus::Scored, false) => 0u8,
            (PickStatus::Scored, true) => 1u8,
            (PickStatus::Unknown, _) => 2u8,
            (PickStatus::Ineligible, _) => 3u8,
        };
        bucket(a)
            .cmp(&bucket(b))
            .then_with(|| b.public.score.unwrap_or(0).cmp(&a.public.score.unwrap_or(0)))
            .then_with(|| a.public.card_id.cmp(&b.public.card_id))
    });

    let best_non_trap = scored
        .iter()
        .filter(|s| s.public.status == PickStatus::Scored && !s.is_trap)
        .filter_map(|s| s.public.score)
        .max();

    if let Some(best) = best_non_trap {
        for s in &mut scored {
            if s.public.status == PickStatus::Scored
                && !s.is_trap
                && s.public.score == Some(best)
            {
                s.public.highlight = true;
            }
        }
    }

    scored.into_iter().map(|s| s.public).collect()
}

/// Ranks every active catalog card deterministically via `BTreeMap` (used by tests & catalog UI).
pub fn rank_all_active_v2(champion_id: &str, ctx: &ScoreContextV2) -> Vec<PublicPick> {
    let data = engine_data_v2();
    let ordered: BTreeMap<&str, &AugmentV2> = data
        .augments
        .iter()
        .filter(|(_, a)| !a.retired && !a.is_unknown_placeholder)
        .map(|(k, v)| (k.as_str(), v))
        .collect();
    let ids: Vec<String> = ordered.keys().map(|k| (*k).to_string()).collect();
    rank_offers_v2(data, champion_id, &ids, ctx)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeSet;

    #[test]
    fn tier_boundaries_match_exact_spec() {
        let cases = [
            (100, Tier::SPlus),
            (85, Tier::SPlus),
            (84, Tier::S),
            (75, Tier::S),
            (74, Tier::A),
            (65, Tier::A),
            (64, Tier::B),
            (50, Tier::B),
            (49, Tier::C),
            (35, Tier::C),
            (34, Tier::D),
            (0, Tier::D),
        ];
        for (sc, expected) in cases {
            assert_eq!(tier_of(sc), expected, "tier_of({sc}) mismatch");
        }
    }

    #[test]
    fn thresh_mystic_guard_uses_enemy_ap_and_bonus_mr_never_souls() {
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

        let r_5ad = score_card_v2(data, "Thresh", "mystic_guard", &vs_5ad);
        let r_3ap = score_card_v2(data, "Thresh", "mystic_guard", &vs_3ap);
        let r_5ap = score_card_v2(data, "Thresh", "mystic_guard", &vs_5ap);
        let r_mr = score_card_v2(data, "Thresh", "mystic_guard", &high_mr);

        assert!(!r_5ad.is_trap);
        assert!(
            r_5ad.public.score.unwrap() <= 45,
            "Thresh mystic_guard vs 5 AD w/o MR must be <= 45, got {:?}",
            r_5ad.public
        );
        assert!(
            r_3ap.public.score.unwrap() >= 75,
            "Thresh mystic_guard vs 3 AP must be S/S+ (>= 75), got {:?}",
            r_3ap.public
        );
        assert!(
            r_5ap.public.score.unwrap() >= 85 && r_5ap.public.tier == Some(Tier::SPlus),
            "Thresh mystic_guard vs 5 AP must be S+ (>= 85), got {:?}",
            r_5ap.public
        );
        assert!(
            r_mr.public.score.unwrap() >= 85 && r_mr.public.tier == Some(Tier::SPlus),
            "Thresh mystic_guard w/ 300 bonus MR must be S+ (>= 85), got {:?}",
            r_mr.public
        );
        for res in [r_5ad, r_3ap, r_5ap, r_mr] {
            assert!(
                res.trace
                    .components
                    .iter()
                    .all(|(k, _)| !k.contains("soul") && !k.contains("armor")),
                "mystic_guard trace must NEVER mention souls or armor: {:?}",
                res.trace
            );
        }
    }

    #[test]
    fn jeweled_tank_it_group_hug_and_bread_trio_score_accurately() {
        let data = engine_data_v2();
        let base = ScoreContextV2 {
            level: 11,
            ..Default::default()
        };

        let jg = score_card_v2(data, "Syndra", "jeweled_gauntlet", &base);
        assert!(
            jg.public.score.unwrap() >= 75,
            "Syndra + jeweled_gauntlet must be S/S+ (>= 75), got {:?}",
            jg.public
        );

        for tank in ["Garen", "Ornn"] {
            let ti = score_card_v2(data, tank, "tank_it_or_leave_it", &base);
            assert!(!ti.is_trap);
            assert!(
                ti.public.score.unwrap() >= 50,
                "{tank} + tank_it_or_leave_it must be >= 50, got {:?}",
                ti.public
            );
        }

        let gh = score_card_v2(data, "Soraka", "group_hug", &base);
        assert!(
            gh.public.score.unwrap() >= 75,
            "Soraka + group_hug must be S/S+ (>= 75), got {:?}",
            gh.public
        );

        let b0 = score_card_v2(data, "Lux", "bread_and_cheese", &base)
            .public
            .score
            .unwrap();
        let b1 = score_card_v2(
            data,
            "Lux",
            "bread_and_cheese",
            &ScoreContextV2 {
                level: 11,
                picked_ids: vec!["bread_and_butter".into()],
                ..Default::default()
            },
        )
        .public
        .score
        .unwrap();
        let b2 = score_card_v2(
            data,
            "Lux",
            "bread_and_cheese",
            &ScoreContextV2 {
                level: 11,
                picked_ids: vec!["bread_and_butter".into(), "bread_and_jam".into()],
                ..Default::default()
            },
        )
        .public
        .score
        .unwrap();
        assert!(b0 < b1 && b1 < b2, "Bread trio must rise monotonically: {b0} < {b1} < {b2}");
    }

    #[test]
    fn crit_diminishing_return_never_exceeds_input() {
        for c in 0..=100 {
            let x = c as f64;
            let out = crit_diminishing_return(x);
            assert!(out <= x && out >= 0.0, "crit_dr({x}) = {out} violated <= input");
        }
    }

    #[test]
    fn rank_offers_highlight_rules_and_all_card_diversity() {
        let data = engine_data_v2();
        let ctx = ScoreContextV2 {
            level: 11,
            ..Default::default()
        };

        // Case 1: [unknown, normal(mystic_guard vs 5 AD -> low ~35..45)] -> highlight ONLY on normal
        let vs_5ad = ScoreContextV2 {
            level: 11,
            enemy_champion_ids: vec!["Jinx", "Zed", "Draven", "Talon", "Caitlyn"]
                .into_iter()
                .map(String::from)
                .collect(),
            ..Default::default()
        };
        let r_unk = rank_offers_v2(
            data,
            "Thresh",
            &["3176".into(), "mystic_guard".into()],
            &vs_5ad,
        );
        assert_eq!(r_unk[0].card_id, "mystic_guard");
        assert!(r_unk[0].highlight);
        assert_eq!(r_unk[1].status, PickStatus::Unknown);
        assert!(!r_unk[1].highlight);

        // Case 2: Tie between two genuinely equal non-trap offers (Aphelios W & E utility slots tie cleanly)
        let r_tie = rank_offers_v2(
            data,
            "Aphelios",
            &[
                "bread_and_jam".into(),
                "bread_and_cheese".into(),
                "dashing".into(), // trap (28)
            ],
            &ctx,
        );
        assert_eq!(r_tie[0].score, r_tie[1].score);
        assert!(r_tie[0].highlight && r_tie[1].highlight, "Both tied top non-traps must highlight");
        assert!(!r_tie[2].highlight, "Trap must never highlight");

        // Case 3: All traps / unknown / ineligible -> ZERO highlights
        let r_all_bad = rank_offers_v2(
            data,
            "Garen",
            &[
                "overflow".into(),       // NoEffect(28)
                "stackosaurus_rex".into(), // Ineligible
                "3176".into(),           // Unknown
            ],
            &ctx,
        );
        assert!(
            r_all_bad.iter().all(|p| !p.highlight),
            "No highlight allowed when no non-trap scored cards exist: {r_all_bad:?}"
        );

        // Case 4: Diversity across ALL active cards on Syndra and Jinx (never flat 58!)
        for champ_id in ["Syndra", "Jinx"] {
            let all = rank_all_active_v2(champ_id, &ctx);
            let distinct: BTreeSet<u8> = all.iter().filter_map(|p| p.score).collect();
            assert!(
                distinct.len() >= 15,
                "{champ_id} must have >= 15 distinct scores across active pool, got {} ({distinct:?})",
                distinct.len()
            );
        }
    }

    #[test]
    fn aud32_34_35_mystic_guard_all_173_magic_tanks_and_fortified_live_armor() {
        let data = engine_data_v2();

        // AUD-32: across ALL 173 champions -> 3 AP + 2 AD >= 75, 4 AD + 1 AP <= 49
        let ctx_3ap = ScoreContextV2 {
            level: 11,
            enemy_champion_ids: vec!["Syndra", "Brand", "Lux", "Jinx", "Zed"]
                .into_iter()
                .map(String::from)
                .collect(),
            ..Default::default()
        };
        let ctx_4ad = ScoreContextV2 {
            level: 11,
            enemy_champion_ids: vec!["Jinx", "Zed", "Draven", "Talon", "Syndra"]
                .into_iter()
                .map(String::from)
                .collect(),
            ..Default::default()
        };
        for cid in data.champions.keys() {
            let s3 = score_card_v2(data, cid, "mystic_guard", &ctx_3ap)
                .public
                .score
                .unwrap();
            let s4 = score_card_v2(data, cid, "mystic_guard", &ctx_4ad)
                .public
                .score
                .unwrap();
            assert!(s3 >= 75, "AUD-32 failed on {cid} (3 AP + 2 AD): {s3} < 75");
            assert!(s4 <= 49, "AUD-32 failed on {cid} (4 AD + 1 AP): {s4} > 49");
        }

        // AUD-34: magic tanks count as 0.5 AP threat -> Leona+Nautilus+Ornn+Jinx+Zed = 1.5 < 3.0
        let tank_enemy_ctx = ScoreContextV2 {
            level: 11,
            enemy_champion_ids: vec!["Leona", "Nautilus", "Ornn", "Jinx", "Zed"]
                .into_iter()
                .map(String::from)
                .collect(),
            ..Default::default()
        };
        let prof = compute_enemy_profile(data, &tank_enemy_ctx);
        assert!(prof.ap_threat < 3.0, "Expected ap_threat < 3.0, got {}", prof.ap_threat);

        // AUD-35: live_bonus_armor = Some(x) never adds estimated soul armor component
        let live_fort = score_card_v2(
            data,
            "Thresh",
            "fortified",
            &ScoreContextV2 {
                level: 15,
                live_bonus_armor: Some(120.0),
                ..Default::default()
            },
        );
        assert!(
            live_fort
                .trace
                .components
                .iter()
                .all(|(k, _)| *k != "fortified_passive_armor"),
            "fortified w/ live_bonus_armor must not add soul estimate: {:?}",
            live_fort.trace
        );
    }
}
