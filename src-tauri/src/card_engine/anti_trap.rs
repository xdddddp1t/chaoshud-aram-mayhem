//! Hard Anti-Trap & Kit Validation rules (`v0.60.0`).
//! Ruthlessly penalizes nonsensical / dead augments for the champion's kit, resource type, build direction, or already-picked cards.

use super::dataset::{AugmentDef, BuildTemplateDef, ChampionDef};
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

/// Evaluates hard anti-trap rules for `aug` on `(champ, build, picked_ids)`.
pub fn evaluate_anti_trap(
    aug: &AugmentDef,
    champ: &ChampionDef,
    build: &BuildTemplateDef,
    picked_ids: &HashSet<String>,
) -> AntiTrapResult {
    let kit = &champ.kit;
    let prof = &aug.profile;
    let id = aug.id.as_str();
    let name_l = aug.name.to_ascii_lowercase();

    let has_adapt = picked_ids.contains("adapt");
    let has_escapade = picked_ids.contains("escapade");
    let pure_ap = is_pure_ap_build(build);
    let pure_ad = is_pure_ad_build(build);
    let enchanter = is_enchanter_build(build);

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

    // 2. On-hit / sustained AA augments on pure mages/casters without AA or on-hit abilities
    let can_use_onhit = kit.is_auto_attacker
        || kit.abilities_apply_on_hit
        || kit.is_ap_auto_attacker
        || build.id.contains("onhit")
        || build.id.contains("adc");
    if !can_use_onhit && (prof.is_on_hit_payload || prof.is_sustained_aa || has_tag(aug, "onhit")) {
        let pen = if pure_ap { -34 } else { -24 };
        apply(pen, true, "Pułapka: brak AA / on-hit w kicie");
    }

    // 3. Ally heal/shield amp augments on champions without ally healing/shielding
    let is_ally_support_aug = prof.scales_heal_shield && !prof.works_on_self_heal_shield;
    if is_ally_support_aug && !kit.has_ally_support && !enchanter {
        apply(-30, true, "Pułapka: brak leczenia/tarcz na sojuszników");
    }

    // 4. AD / Lethality / Crit augments on pure AP builds (unless ADAPt / EscAPADe converter active or Jeweled Gauntlet spell crit)
    let is_spell_crit = has_tag(aug, "spell_crit") || name_l.contains("jeweled gauntlet");
    if pure_ap && !has_adapt && !has_escapade && !is_spell_crit {
        if prof.scales_ad || has_tag(aug, "lethality") || has_tag(aug, "ad_amp") {
            apply(-28, true, "Pułapka: karta AD/Lethality pod build AP");
        } else if prof.scales_crit && !kit.is_auto_attacker {
            apply(-26, true, "Pułapka: Crit bez AD/AA w buildzie AP");
        }
    }

    // 5. Pure AP augments on pure AD builds (unless EscAPADe / ADAPt active or AP auto-attacker)
    if pure_ad
        && !has_adapt
        && !has_escapade
        && !kit.is_ap_auto_attacker
        && prof.scales_ap
        && !prof.scales_ad
        && !prof.scales_adaptive
    {
        apply(-26, true, "Pułapka: karta AP pod czysty build AD");
    }

    // 6. Converter sanity checks (ADAPt / EscAPADe)
    if id == "adapt" && pure_ad && !kit.is_ap_auto_attacker {
        apply(-30, true, "Pułapka: ADAPt niszczy bonus AD w buildzie AD");
    }
    if id == "escapade" && pure_ap {
        apply(-30, true, "Pułapka: EscAPADe konwertuje Twoje AP na AD");
    }

    // 7. Kit-specific hard requirements (pets, spin, channel, ultimate sealing)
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
    // Stat-converter cards (Purist AS->AH, ADAPt, EscAPADe, Mind to Matter) are never blindly trapped on enchanters/casters
    let is_as_to_ah_converter = id == "purist_caster"
        || name_l.contains("purist")
        || has_tag(aug, "attack_speed_convert");

    if prof.cripples_attack_speed
        && !enchanter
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

    // 9. Retired patch guard
    AntiTrapResult {
        penalty: penalty.max(-48),
        is_hard_trap: hard_trap,
        warning_pl: warning,
    }
}
