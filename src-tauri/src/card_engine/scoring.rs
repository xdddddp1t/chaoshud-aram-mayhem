//! Full Native Rust Augment Scoring & Ranking Engine (`v0.70.0`).
//! Mechanics-first ranking (zero global winrate bias, zero favorite score bias):
//! combines champion kit + canonical deduplicated build weights, strict anti-trap rules,
//! strict synergies (champion passive or card-to-card incl. symmetric flat <-> %),
//! live player stats & owned items (`live_context.rs`), enemy team + enemy LIVE BUILDS,
//! ally team context, match stage (1..4), Howling Abyss modifiers, and personal history.
//! Emits AT MOST 2 short, concrete Polish reasons per card.

use super::anti_trap::evaluate_anti_trap;
use super::dataset::{
    build_item_placement, champ_name_matches, compute_normalized_baseline, get_dataset,
    get_live_meta, upgrade_target_items, AugmentDef, BuildItemPlacement, BuildTemplateDef,
    ChampionDef, StaticDataset,
};
use super::live_context::{
    evaluate_live_context, resolve_owned_item_keys, summarize_enemy_builds, EnemyBuildSummary,
    LivePlayerStatsInput,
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
    /// Live owned item IDs of the player (optional — defaults to empty outside live match)
    #[serde(default)]
    pub player_item_ids: Vec<u32>,
    /// Live item IDs built by the enemy team (optional — powers live enemy-build adaptation)
    #[serde(default)]
    pub enemy_item_ids: Vec<u32>,
    /// Live stats of the active player from Live Client Data API (optional)
    #[serde(default)]
    pub live_stats: Option<LivePlayerStatsInput>,
    /// Allied champion IDs in this match (optional)
    #[serde(default)]
    pub ally_ids: Vec<String>,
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
    /// Display-only UI flag: NEVER alters score or reroll verdicts!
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

/// Maps synonymous tag names across `tags`, `mechanicTags`, and `buildTemplates.augmentWeights`
/// into a single canonical concept so no tag pair (e.g. `burn`+`burn_dot`, `ms`+`move_speed`,
/// `haste`+`ability_haste`, `onhit`+`on_hit`, `ad`+`ad_amp`, `hp`+`hp_stack`) is ever double-counted!
pub fn canonical_tag(raw: &str) -> &'static str {
    match raw.to_ascii_lowercase().as_str() {
        "burn" | "burn_dot" => "burn",
        "haste" | "ability_haste" => "haste",
        "onhit" | "on_hit" => "onhit",
        "ms" | "move_speed" => "ms",
        "hp" | "hp_stack" => "hp",
        "mana" | "mana_scaling" => "mana",
        "ad" | "ad_amp" => "ad",
        "ap" | "ap_amp" => "ap",
        "cc" | "cc_utility" | "cc_proc" => "cc_utility",
        "as" | "attack_speed_convert" => "as",
        "heal" => "heal",
        "shield" => "shield",
        "shield_heal_amp" => "shield_heal_amp",
        "ally" => "ally",
        "crit" => "crit",
        "crit_spell" => "crit_spell",
        "burst_proc" => "burst_proc",
        "lethality" => "lethality",
        "tank" => "tank",
        "tank_burn" => "tank_burn",
        "item_haste" => "item_haste",
        "range" => "range",
        "ult" => "ult",
        "gold" => "gold",
        "converter" => "converter",
        "upgrade_item" => "upgrade_item",
        _ => "other",
    }
}

fn resolve_build<'a>(
    champ: &ChampionDef,
    build_id: &str,
    ds: &'a StaticDataset,
) -> &'a BuildTemplateDef {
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

fn derive_enemy_context(
    enemy_ids: &[String],
    override_ctx: Option<&EnemyContextInput>,
    ds: &StaticDataset,
) -> EnemyContextInput {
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

fn compute_canonical_build_weight(aug: &AugmentDef, build: &BuildTemplateDef) -> i32 {
    if build.augment_weights.is_empty() {
        return 0;
    }
    // Build canonical weight lookup (max weight per canonical concept in template)
    let mut template_canon: HashMap<&'static str, i32> = HashMap::new();
    for (k, &w) in &build.augment_weights {
        let ck = canonical_tag(k);
        if ck == "other" {
            continue;
        }
        template_canon
            .entry(ck)
            .and_modify(|cur| *cur = (*cur).max(w))
            .or_insert(w);
    }

    // Collect unique canonical tags present on the augment (NEVER double-count synonyms!)
    let mut aug_canon: HashSet<&'static str> = HashSet::new();
    for t in &aug.tags {
        let ck = canonical_tag(t);
        if ck != "other" {
            aug_canon.insert(ck);
        }
    }
    for mt in &aug.mechanic_tags {
        let ck = canonical_tag(mt);
        if ck != "other" {
            aug_canon.insert(ck);
        }
    }
    if aug.profile.grants_haste {
        aug_canon.insert("haste");
    }
    if aug.profile.grants_ms {
        aug_canon.insert("ms");
    }
    if aug.profile.scales_crit {
        aug_canon.insert("crit");
    }

    // Prevent `crit_spell` tag in augments.json (which is noisy on AA-crit cards) from inflating AP burst
    // unless the card actually lets abilities/DoT crit!
    let is_real_spell_crit = matches!(
        aug.id.as_str(),
        "jeweled_gauntlet" | "jeweled_bracelet" | "vulnerability" | "critical_healing" | "twin_fire"
    );
    if !is_real_spell_crit {
        aug_canon.remove("crit_spell");
    }

    // Prevent triple-counting heal + shield + shield_heal_amp on enchanters:
    // if `shield_heal_amp` is already counted, only keep `heal`/`shield` if not redundant.
    if aug_canon.contains("shield_heal_amp")
        && template_canon.contains_key("shield_heal_amp")
        && aug_canon.contains("heal")
        && aug_canon.contains("shield")
    {
        aug_canon.remove("shield_heal_amp");
    }

    let mut weight_sum = 0i32;
    for ck in aug_canon {
        if let Some(&w) = template_canon.get(ck) {
            weight_sum += w;
        }
    }

    ((weight_sum as f64) * 0.36).round().clamp(0.0, 20.0) as i32
}

fn compute_upgrade_fit(
    aug: &AugmentDef,
    champ: &ChampionDef,
    build: &BuildTemplateDef,
    owned_keys: &HashSet<&str>,
) -> (i32, Option<String>) {
    let targets = upgrade_target_items(&aug.id);
    if targets.is_empty() {
        return (0, None);
    }

    let is_enchanter = build.damage_type.eq_ignore_ascii_case("Enchanter")
        || build.id.contains("enchanter");
    let is_ap_build = build.damage_type.eq_ignore_ascii_case("AP")
        || build.id.starts_with("ap_")
        || build.id.contains("mage");
    let is_tank_build =
        build.damage_type.eq_ignore_ascii_case("Tank") || build.id.starts_with("tank");
    let is_ranged = champ.range_type.eq_ignore_ascii_case("ranged");

    let in_core = targets
        .iter()
        .any(|k| build_item_placement(champ, build, k) == BuildItemPlacement::Core);
    let in_sit = targets
        .iter()
        .any(|k| build_item_placement(champ, build, k) == BuildItemPlacement::Situational);
    let is_owned = targets.iter().any(|k| owned_keys.contains(k));

    // Special strict gate for Upgrade Sword of Blossoming Dawn:
    // ONLY Enchanter builds (or owning the Sword) earn the upgrade bonus — NEVER Lux AP burst / Kayle / Lee Sin / Jhin!
    if aug.id == "upgrade_sword_of_blossoming_dawn" {
        if is_enchanter {
            return if is_owned {
                (24, Some("Ulepsza Twój posiadany Miecz Kwitnącego Świtu!".to_string()))
            } else {
                (21, Some("Ulepsza Miecz Kwitnącego Świtu (+250% leczenia, +100% AS)".to_string()))
            };
        } else if is_owned {
            return (14, Some("Ulepsza Twój posiadany przedmiot (spoza szablonu)".to_string()));
        } else {
            return (-20, None);
        }
    }

    if in_core {
        return if is_owned {
            (24, Some("Ulepsza Twój posiadany kluczowy przedmiot!".to_string()))
        } else {
            (21, Some("Ulepszenie kluczowego przedmiotu buildu + złoto".to_string()))
        };
    }

    // Explicit role-core items even if not listed in default 3-item template core
    if aug.id == "upgrade_immolate" && is_tank_build {
        return if is_owned {
            (22, Some("Ulepsza Twój posiadany przedmiot Pożogi!".to_string()))
        } else {
            (18, Some("Ulepsza Słoneczną Egidę / Głuchą Poświatę (+złoto)".to_string()))
        };
    }
    if aug.id == "upgrade_stormsurge" && is_ap_build {
        return if is_owned {
            (24, Some("Ulepsza Twój posiadany Przepływ Burzy!".to_string()))
        } else {
            (21, Some("Ulepszenie Przepływu Burzy (obszarowy Szkwał + 500g)".to_string()))
        };
    }

    if in_sit {
        return if is_owned {
            (18, Some("Ulepsza Twój posiadany przedmiot!".to_string()))
        } else {
            (11, Some("Ulepszenie przedmiotu sytuacyjnego + złoto".to_string()))
        };
    }

    // Single-sourced bonus for owning an off-build item (never double-counted, honest label!)
    if is_owned {
        return (
            14,
            Some("Ulepsza Twój posiadany przedmiot (spoza szablonu)".to_string()),
        );
    }

    // Secondary reasonable buys for compatible archetypes
    match aug.id.as_str() {
        "upgrade_collector" if build.id == "adc_crit" => {
            (7, Some("Opcjonalne ulepszenie Kolekcjonera (+złoto)".to_string()))
        }
        "upgrade_zhonya_s" if is_ap_build => {
            (11, Some("Ulepszenie Klepsydry Zhonyi (ruch w Stazie)".to_string()))
        }
        "upgrade_sheen"
            if champ.kit.is_spell_weaver
                || build.id.contains("bruiser")
                || build.id.contains("onhit") =>
        {
            (12, Some("Ulepsza przedmioty z Blaskiem (+%HP dmg i leczenie)".to_string()))
        }
        // Item NOT bought by this build (e.g. Death's Dance or Ravenous Hydra on ranged ADC Crit!)
        "upgrade_death_s_dance" | "upgrade_ravenous_hydra" | "upgrade_sundered_sky"
            if is_ranged && (build.id.starts_with("adc_") || is_ap_build) =>
        {
            (-6, None)
        }
        _ => (0, None),
    }
}

fn compute_build_and_champ_fit(
    aug: &AugmentDef,
    champ: &ChampionDef,
    build: &BuildTemplateDef,
    picked_ids: &HashSet<String>,
    owned_keys: &HashSet<&str>,
) -> (i32, Option<String>) {
    let mut delta = 0i32;
    let mut reason: Option<String> = None;

    // 1. Canonical deduplicated build template weight fit
    let build_weight = compute_canonical_build_weight(aug, build);
    delta += build_weight;

    // 2. Curated champion-specific affinity (normalized name comparison!)
    // Guard against off-build bestUsers bleeding across builds (e.g. AP Kog'Maw card on ADC On-Hit Kog'Maw).
    let prof = &aug.profile;
    let is_ap_build = build.damage_type.eq_ignore_ascii_case("AP")
        || build.id.starts_with("ap_")
        || build.id.contains("mage");
    let is_adc_or_ad_build = build.damage_type.eq_ignore_ascii_case("AD")
        || build.id.starts_with("ad_")
        || build.id.starts_with("adc_");
    let is_pure_ap_off_build = is_adc_or_ad_build
        && prof.scales_ap
        && !prof.scales_ad
        && !prof.scales_adaptive
        && !prof.scales_crit
        && !prof.is_sustained_aa
        && build_weight == 0;
    let is_pure_ad_off_build = is_ap_build
        && prof.scales_ad
        && !prof.scales_ap
        && !prof.scales_adaptive
        && build_weight == 0;

    if is_pure_ap_off_build || is_pure_ad_off_build {
        delta -= 8;
    }

    let is_best_user = aug
        .best_users
        .iter()
        .any(|u| !u.eq_ignore_ascii_case("any champion") && champ_name_matches(u, champ));
    if is_best_user && !is_pure_ap_off_build && !is_pure_ad_off_build {
        delta += 11;
        reason = Some("Świetnie dopasowana do tego bohatera".to_string());
    }

    // 3. Kit alignment bonuses (all 9 serde acronym fields now work!)
    let kit = &champ.kit;
    let is_enchanter = build.damage_type.eq_ignore_ascii_case("Enchanter")
        || build.id.contains("enchanter");
    let is_ranged = champ.range_type.eq_ignore_ascii_case("ranged");

    // Hard CC procs (Cruelty / Okrucieństwo — comet on immobilize/ground)
    if kit.has_hard_cc
        && (has_tag(aug, "cc_utility") || has_tag(aug, "cc_proc") || aug.id == "cruelty")
    {
        delta += if aug.id == "cruelty" { 22 } else { 8 };
        if aug.id == "cruelty" || reason.is_none() {
            reason = Some("Stałe aktywacje po Twoim twardym CC".to_string());
        }
    }

    // Item-upgrade augments checked against build core/situational/owned items!
    let (upg_delta, upg_reason) = compute_upgrade_fit(aug, champ, build, owned_keys);
    delta += upg_delta;
    if upg_reason.is_some() {
        reason = upg_reason;
    }

    // Purist - Caster (AS -> Ability Haste converter + 10% CDR cap break)
    // Enchanter bridge bonus ONLY on Enchanter builds (never inflates Lux AP burst!).
    if aug.id == "purist_caster" && is_enchanter {
        delta += 18;
        reason = Some("Konwersja AS → Haste (Miecz Kwitnącego Świtu) + cap CDR".to_string());
    } else if aug.id == "purist_caster" && is_ap_build && !kit.is_auto_attacker {
        delta += 7;
        if reason.is_none() {
            reason = Some("Konwersja AS → Haste + przełamanie limitu CDR".to_string());
        }
    }

    // Active Purist turns pure AS cards (Deft, Zealot, etc.) into Ability Haste boosters!
    if picked_ids.contains("purist_caster")
        && !prof.is_on_hit_payload
        && (has_tag(aug, "as") || has_tag(aug, "attack_speed_convert"))
        && aug.id != "purist_caster"
    {
        delta += 9;
    }

    // Marksmage (`isOnAttackAP`) on AP auto-attackers (Kayle, Azir, Diana, Gwen, Orianna, Teemo, TF, Kog'Maw)
    if prof.is_on_attack_ap && (kit.is_ap_auto_attacker || build.id == "ap_onhit") {
        delta += 14;
        reason = Some("Dodaje 75% AP do każdego ataku podstawowego".to_string());
    }

    // Rich mechanical kit bonuses (eliminates flat assassin boards & reduces ties WITHOUT global WR!)
    let is_lethality_build = build.id.contains("lethality");
    let is_tank_build =
        build.damage_type.eq_ignore_ascii_case("Tank") || build.id.starts_with("tank");
    let is_bruiser_build = build.id.contains("bruiser") || build.id.contains("titanic");

    // Dash / mobility kits (Zed, Akali, Fizz, Ekko, Sylas, Ambessa, Riven, Lee Sin, etc.)
    if kit.has_dash
        && matches!(
            aug.id.as_str(),
            "dashing" | "earthwake" | "outlaw_s_grit" | "flashy" | "flashbang" | "blade_waltz"
        )
    {
        let b = match aug.id.as_str() {
            "dashing" => 15,
            "earthwake" => 13,
            "blade_waltz" => 10,
            _ => 7,
        };
        delta += b;
        if reason.is_none() && b >= 12 {
            reason = Some("Świetna synergia z Twoimi doskokami".to_string());
        }
    }

    // Lethality / Burst Assassin mechanical affinity (penetration, executes, glass cannon, ult bursts)
    if is_lethality_build {
        if prof.scales_pen || matches!(aug.id.as_str(), "thread_the_needle" | "tooth_fairy" | "gift_of_the_drowned") {
            delta += 10;
            if reason.is_none() {
                reason = Some("Przebicie i destrukcja pod build zabójcy".to_string());
            }
        }
        if prof.is_glass_cannon {
            delta += 11;
            if reason.is_none() {
                reason = Some("+25% obrażeń nieuchronnych pod burst".to_string());
            }
        }
    }

    // Ultimate-dependent kits (Zed, Malphite, Karthus, Kennen, Fiddlesticks, Brand, Zyra, etc.)
    if kit.ult_dependent && prof.empowers_ult {
        delta += if matches!(aug.id.as_str(), "ultimate_revolution" | "arcane_axiom" | "it_s_killing_time") {
            10
        } else {
            6
        };
        if reason.is_none() {
            reason = Some("Wzmacnia kluczową superumiejętność (R)".to_string());
        }
    }

    // Kit-specific mechanic matches (pets, spin, channel, artillery poke, drain healing)
    if kit.has_pets && prof.requires_pets {
        delta += 18;
        reason = Some("Wzmacnia Twoje przywołańce o +55%".to_string());
    }
    if kit.has_spin && prof.requires_spin {
        delta += 16;
        reason = Some("Bezpośrednio wzmacnia Twoje umiejętności spin".to_string());
    }
    if kit.has_channel && prof.requires_channel {
        delta += 14;
        reason = Some("Tarcza przy każdej kanałowanej umiejętności".to_string());
    }
    if kit.is_artillery_poke
        && matches!(
            aug.id.as_str(),
            "skilled_sniper" | "magic_missile" | "from_downtown" | "spell_split" | "multishot"
        )
    {
        delta += 9;
        if reason.is_none() {
            reason = Some("Idealne pod daleki zasięgowy poke".to_string());
        }
    }
    if (kit.is_drain_healer || kit.has_self_heal_or_shield)
        && prof.works_on_self_heal_shield
        && !is_enchanter
    {
        delta += 6;
    }

    // Snowball augments are engage/utility, NOT top priority on squishy ranged AP mages
    if aug.id == "biggest_snowball_ever" && is_ap_build && is_ranged {
        delta -= 12;
    }

    // Melee burn aura (Pressure Cooker) is much weaker on squishy ranged carries than on melee tanks/bruisers
    if aug.id == "pressure_cooker" && is_ranged && !is_tank_build {
        delta -= 14;
    }

    // Critical Healing is much weaker on champions with neither ally support nor self-healing/shielding
    if aug.id == "critical_healing"
        && !kit.has_ally_support
        && !kit.has_self_heal_or_shield
        && !is_enchanter
        && !picked_ids.contains("soul_siphon")
    {
        delta -= 12;
    }

    // Ally heal/shield bonus only on Enchanter builds (or non-sword support cards)
    if (is_enchanter || (kit.has_ally_support && aug.id != "upgrade_sword_of_blossoming_dawn"))
        && prof.scales_heal_shield
    {
        delta += if is_enchanter { 8 } else { 4 };
        if reason.is_none() && is_enchanter {
            reason = Some("Wzmacnia leczenie i tarcze dla drużyny".to_string());
        }
    }
    if kit.loves_back_to_basics && prof.seals_ultimate {
        delta += 16;
        reason = Some("Idealne pod kit bez kluczowego ulta".to_string());
    }
    if kit.is_auto_attacker && (prof.is_sustained_aa || prof.is_attack_range) {
        delta += if prof.is_attack_range { 10 } else { 7 };
    }
    if kit.is_armor_tank && prof.scales_armor_mr {
        delta += 8;
    }

    // Mechanical secondary trait granularity + rarity power class (breaks artificial 50-ties & Top-10 ties, ZERO global WR!)
    let rarity_power = match aug.tier.as_str() {
        "Prismatic" => 3,
        "Gold" => 0,
        _ => -2,
    };
    delta += rarity_power;

    let mut secondary = 0i32;
    if prof.scales_adaptive {
        secondary += if is_tank_build { 2 } else { 3 };
    }
    if prof.grants_haste {
        secondary += if is_ap_build || is_enchanter || is_lethality_build { 3 } else { 2 };
    }
    if prof.grants_ms {
        secondary += if !is_ranged { 2 } else { 1 };
    }
    if prof.self_sustain {
        secondary += if is_tank_build || is_bruiser_build { 3 } else { 1 };
    }
    if prof.scales_self_hp && (is_tank_build || is_bruiser_build) {
        secondary += if is_tank_build { 4 } else { 2 };
    }
    if prof.scales_pen && !is_tank_build && !is_enchanter {
        secondary += 3;
    }
    if prof.is_glass_cannon && is_tank_build {
        secondary -= 8;
    }
    if has_tag(aug, "gold") {
        secondary += 2;
    }
    if has_tag(aug, "item_haste") && (is_tank_build || is_bruiser_build) {
        secondary += 2;
    }
    // Versatile universal stat cards get a small positive floor vs unrelated gimmicks
    if aug.best_users.iter().any(|u| u.eq_ignore_ascii_case("any champion")) {
        secondary += 3;
    }
    // Completely unrelated cards (zero build weights, zero secondary mechanical relevance, not best user)
    if build_weight == 0 && secondary == 0 && !is_best_user && upg_delta == 0 {
        secondary -= 4;
    }
    delta += secondary.clamp(-8, 10);

    (delta.clamp(-18, 44), reason)
}

fn compute_enemy_comp_and_builds_delta(
    aug: &AugmentDef,
    build: &BuildTemplateDef,
    enemy: &EnemyContextInput,
    enemy_builds: &EnemyBuildSummary,
) -> (i32, Option<String>) {
    let prof = &aug.profile;
    let id = aug.id.as_str();
    let mut delta = 0i32;
    let mut reason: Option<String> = None;

    let is_ap_build =
        build.damage_type.eq_ignore_ascii_case("AP") || build.id.starts_with("ap_");
    let is_ad_build = build.damage_type.eq_ignore_ascii_case("AD")
        || build.id.starts_with("ad_")
        || build.id.starts_with("adc_");
    let is_tank_or_bruiser = build.damage_type.eq_ignore_ascii_case("Tank")
        || build.id.starts_with("tank")
        || build.id.contains("bruiser");

    // 1. Enemy HP / Tanks (champions OR live HP/Tank items built by enemies!)
    let tank_pressure = enemy.hp_tank_count + (enemy_builds.hp_tank_items / 2);
    if tank_pressure >= 2
        && (prof.scales_enemy_hp
            || prof.scales_pen
            || has_tag(aug, "burn")
            || has_tag(aug, "burn_dot")
            || id == "giant_slayer"
            || id == "erosion"
            || id == "thread_the_needle")
    {
        delta += if tank_pressure >= 3 { 10 } else { 6 };
        reason = Some(if enemy_builds.hp_tank_items >= 2 {
            "Kontra na tankowe buildy HP przeciwników".to_string()
        } else {
            format!("Kontra na {} tanków wroga", enemy.hp_tank_count)
        });
    }

    // 2. Enemy live Armor stackers vs AD build
    if is_ad_build && enemy_builds.armor_items >= 2 {
        if prof.scales_pen
            || matches!(
                id,
                "erosion" | "thread_the_needle" | "glass_cannon" | "en_passant" | "firebrand"
            )
        {
            delta += if enemy_builds.armor_items >= 4 { 9 } else { 6 };
            if reason.is_none() {
                reason = Some("Kontra na pancerz budowany przez wrogów".to_string());
            }
        } else if has_tag(aug, "lethality") && !prof.scales_pen {
            delta -= 3;
        }
    }

    // 3. Enemy live MR stackers vs AP build
    if is_ap_build
        && enemy_builds.mr_items >= 2
        && (prof.scales_pen
            || matches!(
                id,
                "erosion" | "thread_the_needle" | "glass_cannon" | "en_passant"
            ))
    {
        delta += if enemy_builds.mr_items >= 4 { 9 } else { 6 };
        if reason.is_none() {
            reason = Some("Kontra na odporność na magię (MR) wrogów".to_string());
        }
    }

    // 4. Enemy live AP vs AD damage profile (adapts Armor vs MR defensive cards to ACTUAL enemy builds!)
    if is_tank_or_bruiser {
        if enemy_builds.ap_items >= 3 && enemy_builds.ap_items >= enemy_builds.ad_items + 2 {
            if matches!(id, "mystic_guard" | "steadfaster_presence" | "upgrade_immolate") {
                delta += 8;
                if reason.is_none() {
                    reason = Some("Silne przeciwko buildom AP drużyny wroga".to_string());
                }
            } else if id == "fortified" {
                delta -= 4;
            }
        } else if enemy_builds.ad_items >= 3 && enemy_builds.ad_items >= enemy_builds.ap_items + 2 {
            if matches!(id, "fortified" | "armored_impact" | "steadfaster_presence") {
                delta += 8;
                if reason.is_none() {
                    reason = Some("Silne przeciwko buildom AD drużyny wroga".to_string());
                }
            } else if id == "mystic_guard" {
                delta -= 4;
            }
        }
    }

    // 5. Heavy melee -> kiting / CC / MS
    if enemy.melee_count >= 3 && (prof.grants_ms || has_tag(aug, "cc_utility")) {
        delta += 5;
        if reason.is_none() {
            reason = Some("Silne przeciwko składowi melee".to_string());
        }
    }

    // 6. Heavy ranged/poke -> sustain / engage / range / tankiness
    if enemy.ranged_count >= 3
        && (prof.self_sustain || prof.is_attack_range || has_tag(aug, "tank"))
    {
        delta += 5;
        if reason.is_none() {
            reason = Some("Kontra na zasięgowy poke wroga".to_string());
        }
    }

    // 7. Enemy Healing / Shields (champions OR live bought heal/shield items!)
    let heal_pressure = enemy.heal_drain_count + (enemy_builds.heal_items / 2);
    let shield_pressure = enemy.shield_count + (enemy_builds.shield_items / 2);
    if (heal_pressure >= 2 || shield_pressure >= 2)
        && (has_tag(aug, "burst_proc") || prof.scales_pen || has_tag(aug, "cc_utility"))
    {
        delta += 5;
        if reason.is_none() {
            reason = Some("Kontra na leczenie i tarcze wroga".to_string());
        }
    }

    // 8. Squishy enemy team (no tank builds) -> burst / lethality / crit
    if enemy.squishy_count >= 4
        && enemy_builds.hp_tank_items <= 1
        && (has_tag(aug, "burst_proc") || has_tag(aug, "lethality") || prof.scales_crit)
    {
        delta += 4;
        if reason.is_none() {
            reason = Some("Mocny burst na kruchych przeciwników".to_string());
        }
    }

    (delta.clamp(-4, 15), reason)
}

fn compute_ally_team_delta(
    aug: &AugmentDef,
    champ: &ChampionDef,
    build: &BuildTemplateDef,
    ally_ids: &[String],
    ds: &StaticDataset,
) -> i32 {
    if ally_ids.is_empty() {
        return 0;
    }
    let is_enchanter = build.damage_type.eq_ignore_ascii_case("Enchanter")
        || build.id.contains("enchanter")
        || champ.kit.has_ally_support;
    if !is_enchanter {
        return 0;
    }
    let carry_allies = ally_ids
        .iter()
        .filter(|aid| {
            ds.champion_by_id
                .get(*aid)
                .map(|&i| ds.champions[i].kit.is_auto_attacker)
                .unwrap_or(false)
        })
        .count();
    if carry_allies >= 2
        && (aug.profile.scales_heal_shield || has_tag(aug, "ally") || aug.id == "upgrade_sword_of_blossoming_dawn")
    {
        return 4;
    }
    0
}

fn compute_stage_delta(aug: &AugmentDef, stage: u8) -> (i32, Option<String>) {
    // Only apply stage curve to slow from-zero stacking/quest cards (NEVER penalize flat <-> % order!)
    let is_slow_from_zero_stacker = matches!(
        aug.id.as_str(),
        "phenomenal_evil"
            | "quest_steel_your_heart"
            | "quest_urf_s_champion"
            | "from_downtown"
            | "multishot"
            | "soul_eater"
            | "slap_around"
            | "tooth_fairy"
    );
    let is_immediate_spike =
        has_tag(aug, "burst_proc") || aug.profile.scales_pen || aug.profile.empowers_ult;

    if stage <= 2 && is_slow_from_zero_stacker {
        (5, Some("Świetne wczesne skalowanie od początku meczu".to_string()))
    } else if stage >= 4 && is_slow_from_zero_stacker {
        (-5, None)
    } else if stage >= 3 && is_immediate_spike {
        (3, None)
    } else {
        (0, None)
    }
}

fn compute_howling_abyss_delta(
    aug: &AugmentDef,
    champ: &ChampionDef,
    build: &BuildTemplateDef,
) -> i32 {
    let mods = &champ.aram_modifiers;
    let mut delta = 0i32;

    if mods.dmg_dealt <= 0.92 {
        if aug.profile.grants_haste || has_tag(aug, "haste") || has_tag(aug, "cc_utility") {
            delta += 3;
        } else if has_tag(aug, "burst_proc")
            && !has_tag(aug, "upgrade_item")
            && !build.damage_type.eq_ignore_ascii_case("Tank")
        {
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

    if mods.dmg_taken >= 1.06
        && (has_tag(aug, "tank") || has_tag(aug, "shield") || aug.profile.self_sustain)
    {
        delta += 3;
    }

    if mods.healing <= 0.85
        && has_tag(aug, "heal")
        && !build.damage_type.eq_ignore_ascii_case("Enchanter")
    {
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
    // Calibrated 1-100 scale:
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

/// Main native Rust card ranking entry point (`v0.70.0`).
/// Uses in-memory `OnceLock` dataset — evaluates champion kit, build, picked cards,
/// live stats/items, and enemy team/builds without global winrate or favorite bias.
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
    let owned_keys = resolve_owned_item_keys(&req.player_item_ids, ds);
    let enemy_ctx = derive_enemy_context(&req.enemy_ids, req.enemy_context.as_ref(), ds);
    let enemy_builds = summarize_enemy_builds(&req.enemy_item_ids, ds);
    let stage = req.stage.clamp(1, 4);
    let pers_prior = ds.rules.priors.personal_history_prior_games.max(1.0);
    let context_richness: u8 =
        if req.live_stats.is_some()
            && (!req.player_item_ids.is_empty() || !req.enemy_item_ids.is_empty())
        {
            2
        } else if req.live_stats.is_some()
            || !req.player_item_ids.is_empty()
            || !req.enemy_item_ids.is_empty()
            || !req.enemy_ids.is_empty()
            || !req.picked_ids.is_empty()
        {
            1
        } else {
            0
        };

    let mut out: Vec<RankedAugmentScore> = Vec::with_capacity(ds.augments.len());

    for aug in &ds.augments {
        let base = compute_normalized_baseline(aug, ds, &live_meta, context_richness);
        let trap = evaluate_anti_trap(aug, champ, build, &picked_set, &owned_keys);
        let syn = evaluate_synergies(aug, champ, build, &picked_set, ds);
        let (fit_delta, fit_reason) =
            compute_build_and_champ_fit(aug, champ, build, &picked_set, &owned_keys);
        let live_eval = evaluate_live_context(
            aug,
            champ,
            build,
            &picked_set,
            &owned_keys,
            req.live_stats.as_ref(),
            stage,
        );
        let (enemy_delta, enemy_reason) =
            compute_enemy_comp_and_builds_delta(aug, build, &enemy_ctx, &enemy_builds);
        let ally_delta = compute_ally_team_delta(aug, champ, build, &req.ally_ids, ds);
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

        // Do not let synergies or live context inflate hard-trap cards!
        let effective_syn_bonus = if trap.is_hard_trap { 0 } else { syn.total_bonus };
        let effective_live_delta = if trap.is_hard_trap { 0 } else { live_eval.delta };

        // Note: `is_fav` deliberately adds +0! Favorite is an icon-only UI marker.
        let raw_score = base.baseline_score
            + fit_delta
            + effective_syn_bonus
            + effective_live_delta
            + enemy_delta
            + ally_delta
            + stage_delta
            + ha_delta
            + pers_delta
            + trap.penalty
            + retired_pen;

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
                if let Some(lr) = live_eval.reason_pl {
                    reasons.push(lr);
                }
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
