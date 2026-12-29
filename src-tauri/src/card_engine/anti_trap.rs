//! Hard Anti-Trap & Kit Validation rules (`v0.70.0`).
//! Ruthlessly penalizes dead/nonsensical augments for the champion's kit, resource type,
//! build direction, or conflicting cards — while NEVER falsely trapping hybrid scalers,
//! active stat-converters (Purist, ADAPt, EscAPADe, Ethereal Weapon), or compatible
//! item-upgrade cards (e.g. Upgrade Sword of Blossoming Dawn on Enchanters).

use super::dataset::{
    build_item_placement, upgrade_target_items, AugmentDef, BuildItemPlacement, BuildTemplateDef,
    ChampionDef,
};
use std::collections::HashSet;

#[derive(Debug, Clone, Default)]
pub struct AntiTrapResult {
    pub penalty: i32, // negative or zero
    pub is_hard_trap: bool,
    pub warning_pl: Option<String>,
}

const MANALESS_CHAMPS: &[&str] = &[
    "Aatrox", "Akali", "Ambessa", "Belveth", "Briar", "DrMundo", "Garen", "Gnar", "Katarina",
    "Kennen", "Kled", "LeeSin", "Mordekaiser", "RekSai", "Renekton", "Rengar", "Riven", "Rumble",
    "Sett", "Shen", "Shyvana", "Tryndamere", "Viego", "Vladimir", "Yasuo", "Yone", "Zac", "Zed",
];

fn has_tag(aug: &AugmentDef, tag: &str) -> bool {
    aug.tags.iter().any(|t| t.eq_ignore_ascii_case(tag))
        || aug.mechanic_tags.iter().any(|t| t.eq_ignore_ascii_case(tag))
}

fn is_pure_ap_build(build: &BuildTemplateDef) -> bool {
    build.damage_type.eq_ignore_ascii_case("AP")
        || build.id.starts_with("ap_")
        || build.id.contains("mage")
}

fn is_pure_ad_build(build: &BuildTemplateDef) -> bool {
    build.damage_type.eq_ignore_ascii_case("AD")
        || build.id.starts_with("ad_")
        || build.id.starts_with("adc_")
        || build.id.contains("lethality")
        || build.id.contains("crit")
}

fn is_enchanter_build(build: &BuildTemplateDef) -> bool {
    build.damage_type.eq_ignore_ascii_case("Enchanter") || build.id.contains("enchanter")
}

/// Returns true if an `upgrade_*` augment is compatible with this champion/build or owned items.
fn is_compatible_upgrade(
    aug_id: &str,
    champ: &ChampionDef,
    build: &BuildTemplateDef,
    picked_ids: &HashSet<String>,
    owned_item_keys: &HashSet<&str>,
) -> bool {
    let targets = upgrade_target_items(aug_id);
    if targets.is_empty() {
        return false;
    }
    // Owning the target item always makes the upgrade valid
    if targets.iter().any(|k| owned_item_keys.contains(k)) {
        return true;
    }
    // Build core or situational includes the target item
    if targets
        .iter()
        .any(|k| build_item_placement(champ, build, k) != BuildItemPlacement::None)
    {
        return true;
    }
    // Explicit role-level compatibility (e.g. Sword of Blossoming Dawn ONLY on Enchanter builds or Purist!)
    match aug_id {
        "upgrade_sword_of_blossoming_dawn" => {
            is_enchanter_build(build) || picked_ids.contains("purist_caster")
        }
        "upgrade_stormsurge" | "upgrade_zhonya_s" => is_pure_ap_build(build),
        "upgrade_immolate" => {
            build.damage_type.eq_ignore_ascii_case("Tank") || build.id.starts_with("tank")
        }
        "upgrade_sheen" => {
            champ.kit.is_spell_weaver
                || build.id.contains("trinity")
                || build.id.contains("onhit")
                || build.id.contains("bruiser")
        }
        _ => false,
    }
}

/// Evaluates hard anti-trap rules for `aug` on `(champ, build, picked_ids, owned_item_keys)`.
pub fn evaluate_anti_trap(
    aug: &AugmentDef,
    champ: &ChampionDef,
    build: &BuildTemplateDef,
    picked_ids: &HashSet<String>,
    owned_item_keys: &HashSet<&str>,
) -> AntiTrapResult {
    let kit = &champ.kit;
    let prof = &aug.profile;
    let id = aug.id.as_str();
    let name_l = aug.name.to_ascii_lowercase();

    let has_adapt = picked_ids.contains("adapt");
    let has_escapade = picked_ids.contains("escapade");
    let has_purist = picked_ids.contains("purist_caster");
    let has_skill_onhit_enabler =
        picked_ids.contains("ethereal_weapon") || picked_ids.contains("bees");

    let pure_ap = is_pure_ap_build(build);
    let pure_ad = is_pure_ad_build(build);
    let enchanter = is_enchanter_build(build);
    let is_melee = champ.range_type.eq_ignore_ascii_case("melee");
    let compatible_upgrade = is_compatible_upgrade(id, champ, build, picked_ids, owned_item_keys);

    let mut penalty = 0i32;
    let mut hard_trap = false;
    let mut warning: Option<String> = None;

    let mut apply = |pen: i32, hard: bool, msg: &str| {
        penalty += pen;
        if hard {
            hard_trap = true;
        }
        if warning.is_none() {
            warning = Some(msg.to_string());
        }
    };

    // 1. Mana augments on manaless champions
    let is_manaless = !kit.has_mana || MANALESS_CHAMPS.contains(&champ.id.as_str());
    if is_manaless
        && (prof.scales_mana
            || has_tag(aug, "mana")
            || has_tag(aug, "mana_scaling")
            || name_l.contains("mind to matter")
            || name_l.contains("overflow"))
    {
        apply(-38, true, "Pułapka: postać nie używa many");
    }

    // 2. On-hit / sustained AA augments on pure non-AA casters
    // Exempt: active Purist converter (AS -> AH), active Ethereal Weapon / BEES (skills apply on-hit),
    // compatible item upgrades (e.g. Sword of Blossoming Dawn on Soraka), melee HP on-hit (Heavy Hitter),
    // ability-on-hit enablers (Ethereal Weapon, Blade Waltz, Spin Me Right Round), and melee bruiser Mystic Punch.
    let can_use_onhit = kit.is_auto_attacker
        || kit.abilities_apply_on_hit
        || kit.is_ap_auto_attacker
        || build.id.contains("onhit")
        || build.id.contains("adc");
    let is_as_source_for_purist = has_purist
        && !prof.is_on_hit_payload
        && (has_tag(aug, "as") || has_tag(aug, "attack_speed_convert"));
    let is_enabled_by_skill_onhit = has_skill_onhit_enabler && prof.is_on_hit_payload;
    let is_melee_hp_onhit = is_melee && prof.scales_self_hp && id == "heavy_hitter";
    let is_ability_onhit_enabler =
        prof.ability_applies_on_hit && !prof.is_on_hit_payload && !prof.is_sustained_aa;
    let is_melee_spellweaver_punch =
        is_melee && id == "mystic_punch" && (kit.is_spell_weaver || build.id.contains("bruiser"));

    if !can_use_onhit
        && !compatible_upgrade
        && !is_as_source_for_purist
        && !is_enabled_by_skill_onhit
        && !is_melee_hp_onhit
        && !is_ability_onhit_enabler
        && !is_melee_spellweaver_punch
        && (prof.is_on_hit_payload || prof.is_sustained_aa || has_tag(aug, "onhit"))
    {
        let pen = if pure_ap || enchanter { -34 } else { -24 };
        apply(pen, true, "Pułapka: brak AA / on-hit w kicie");
    }

    // 3. Ally heal/shield amp augments on champions without ally healing/shielding
    // Exempt `upgrade_sword_of_blossoming_dawn`: the item ITSELF creates ally heal-on-hit (non-AA non-enchanters are already caught by Rule 2).
    let is_ally_support_aug = prof.scales_heal_shield
        && !prof.works_on_self_heal_shield
        && id != "upgrade_sword_of_blossoming_dawn";
    if is_ally_support_aug && !kit.has_ally_support && !enchanter && !compatible_upgrade {
        apply(-30, true, "Pułapka: brak leczenia/tarcz na sojuszników");
    }

    // 4. Pure AD / Lethality / AA-Crit augments on pure AP builds
    // NEVER trap hybrid/adaptive cards (Infernal Conduit, Earthwake, Biggest Snowball, Master of Duality, etc.),
    // dual-pen cards (Thread the Needle, Tooth Fairy), or spell/DoT/heal crit cards (Jeweled Gauntlet, Vulnerability, etc.).
    let is_spell_or_dot_crit = matches!(
        id,
        "jeweled_gauntlet"
            | "jeweled_bracelet"
            | "vulnerability"
            | "critical_healing"
            | "twin_fire"
    );
    let is_hybrid_or_ap =
        prof.scales_ap || prof.scales_adaptive || has_tag(aug, "ap") || has_tag(aug, "ap_amp");

    if pure_ap && !has_adapt && !has_escapade && !is_spell_or_dot_crit && !compatible_upgrade {
        if !is_hybrid_or_ap
            && (prof.scales_ad || has_tag(aug, "lethality") || has_tag(aug, "ad_amp"))
        {
            apply(-28, true, "Pułapka: karta AD/Lethality pod build AP");
        } else if prof.scales_crit
            && !is_hybrid_or_ap
            && !kit.is_auto_attacker
            && !kit.is_ap_auto_attacker
        {
            apply(-26, true, "Pułapka: Crit bez AD/AA w buildzie AP");
        }
    }

    // 5. Pure AP-only augments on pure AD builds
    // Exempt cards with strong non-AP base stats/utility (Zealot AS+Crit, Jeweled Gauntlet spell crit,
    // Sonata utility, Terrain'd base dmg, Cruelty CC comet, Warlock Juicebox omnivamp, Empyrean Promise, Ravenous Bind).
    let has_non_ap_value = prof.scales_ad
        || prof.scales_adaptive
        || prof.scales_crit
        || prof.is_sustained_aa
        || prof.scales_self_hp
        || prof.scales_heal_shield
        || prof.self_sustain
        || matches!(
            id,
            "jeweled_gauntlet"
                | "zealot"
                | "sonata"
                | "terrain_d"
                | "cruelty"
                | "warlock_juicebox"
                | "empyrean_promise"
                | "ravenous_bind"
        );
    let is_strict_ap_only = (prof.scales_ap || prof.is_on_attack_ap) && !has_non_ap_value;

    if pure_ad
        && !has_adapt
        && !has_escapade
        && !kit.is_ap_auto_attacker
        && !compatible_upgrade
        && is_strict_ap_only
    {
        apply(-26, true, "Pułapka: karta wyłącznie pod AP w buildzie AD");
    }

    // 6. Converter sanity checks (ADAPt / EscAPADe)
    if id == "adapt" && pure_ad && !kit.is_ap_auto_attacker {
        apply(-30, true, "Pułapka: ADAPt zamienia Twoje AD w AP");
    }
    if id == "escapade" && pure_ap {
        apply(-30, true, "Pułapka: EscAPADe zamienia Twoje AP w AD");
    }

    // 7. Kit-specific hard requirements (pets, spin, channel, ultimate sealing, crippling AS)
    if prof.requires_pets && !kit.has_pets {
        apply(-34, true, "Pułapka: postać nie ma przywołańców");
    }
    if prof.requires_spin && !kit.has_spin {
        apply(-34, true, "Pułapka: postać nie ma umiejętności typu spin");
    }
    if prof.requires_channel && !kit.has_channel {
        apply(-28, true, "Pułapka: postać nie ma umiejętności kanałowanej");
    }
    if prof.seals_ultimate && kit.ult_dependent && !kit.loves_back_to_basics {
        apply(-32, true, "Pułapka: blokuje kluczowego ulta");
    }

    let is_as_to_ah_converter = id == "purist_caster"
        || name_l.contains("purist")
        || has_tag(aug, "converter");

    if prof.cripples_attack_speed
        && !enchanter
        && !kit.has_ally_support
        && (kit.is_auto_attacker || build.id.contains("onhit") || build.id.contains("adc"))
    {
        let pen = if is_as_to_ah_converter { -18 } else { -26 };
        apply(pen, !is_as_to_ah_converter, "Pułapka: blokuje prędkość ataku (AS)");
    }

    // 8. Conflicting / duplicate effects with already-picked cards
    if picked_ids.contains("back_to_basics") && prof.empowers_ult {
        apply(-35, true, "Konflikt: Back to Basics blokuje R");
    }
    if picked_ids.contains("adapt") && id == "escapade" {
        apply(-35, true, "Konflikt konwerterów AD/AP");
    }
    if picked_ids.contains("escapade") && id == "adapt" {
        apply(-35, true, "Konflikt konwerterów AD/AP");
    }

    AntiTrapResult {
        penalty: penalty.max(-48),
        is_hard_trap: hard_trap,
        warning_pl: warning,
    }
}
