//! Pure, deterministic anti-trap & eligibility gate for `card_engine_v2` (Step 2/5).
//! Operates strictly on `data_v2/` typed structs — zero winrates, zero guessing from text.

use super::load::engine_data_v2;
use super::types::{
    AugmentCategory, AugmentV2, ChampionV2, DamageStyle, EngineDataV2, EvalTrigger, RangeType,
};
use std::collections::HashSet;

pub const CAP_NO_EFFECT: u8 = 28;
pub const CAP_HARMFUL: u8 = 16;

const SLOW_ITEM_IDS: &[&str] = &[
    "3116", // Rylai's Crystal Scepter
    "6694", // Serylda's Grudge
    "6662", // Iceborn Gauntlet
    "6631", // Stridebreaker
    "3143", // Randuin's Omen
    "3153", // Blade of the Ruined King
];

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TrapVerdict {
    /// Card functions normally on this champion / context.
    None,
    /// Undocumented placeholder (e.g. `3176` / `GoH_PentakillAug_Generic`) or unknown card ID.
    UnknownPlaceholder,
    /// Card cannot be offered or selected (retired from pool or already picked).
    Ineligible { reason: String },
    /// Card provides virtually zero mechanical value on this champion.
    NoEffect { cap: u8, reason: String },
    /// Card actively harms this champion's build/kit (e.g. ADAPt on pure AD, escAPADe on pure AP).
    Harmful { cap: u8, reason: String },
}

#[derive(Debug, Clone, Default)]
pub struct TrapContext<'a> {
    pub picked_ids: &'a [String],
    pub owned_item_ids: &'a [String],
}

fn is_placeholder_raw(raw: &str) -> bool {
    let trimmed = raw.trim();
    if trimmed == "3176" {
        return true;
    }
    let lower = trimmed.to_ascii_lowercase();
    lower.contains("goh_pentakillaug_generic") || lower == "pentakillaug_generic"
}

fn has_tag(aug: &AugmentV2, tag: &str) -> bool {
    aug.tags.iter().any(|t| t == tag)
}

fn champion_satisfies_token(
    token: &str,
    champ: &ChampionV2,
    owned_items: &HashSet<&str>,
    picked: &HashSet<&str>,
) -> bool {
    let k = &champ.kit;
    match token {
        "mana" => champ.has_mana,
        "ranged" => champ.range_type == RangeType::Ranged,
        "dash" => k.has_dash,
        "blink" => k.has_blink,
        "immobilize" => k.has_immobilize,
        "ground" => k.has_ground,
        "knockback" => k.has_knockback,
        "terrain" => k.has_terrain,
        "slow" => {
            k.has_slow || SLOW_ITEM_IDS.iter().any(|id| owned_items.contains(*id))
        }
        "stealth" => k.has_stealth,
        "channel" => k.has_channel,
        "spin" => k.has_spin,
        "minion" => k.has_minion,
        "shieldSkill" => k.has_shield_skill,
        "aaEmpower" => k.has_aa_empower,
        "allyHealShield" => k.has_ally_heal_shield,
        "selfHealShield" => k.has_self_heal_shield,
        "groupHugEligible" => k.group_hug_eligible,
        "permanentStacks" => {
            k.has_permanent_stacks
                || owned_items.contains("3084")
                || owned_items.contains("223084")
                || picked.contains("phenomenal_evil")
                || picked.contains("soul_eater")
                || picked.contains("tank_engine")
                || picked.contains("quest_steel_your_heart")
        }
        _ => true,
    }
}

fn requirement_reason_pl(token: &str) -> &'static str {
    match token {
        "mana" => "postać nie używa many",
        "ranged" => "karta dostępna tylko dla bohaterów zasięgowych",
        "dash" | "blink" => "brak doskoku ani mignięcia w kicie",
        "immobilize" | "ground" => "brak unieruchomienia ani uziemienia w kicie",
        "knockback" => "brak odrzucenia (knockback) w kicie",
        "terrain" => "postać nie tworzy terenu/ścian",
        "slow" => "brak spowolnienia w kicie",
        "stealth" => "brak ukrycia w kicie",
        "channel" => "brak umiejętności kanałowanej w kicie",
        "spin" => "brak umiejętności typu spin w kicie",
        "minion" => "postać nie ma przywołańców",
        "shieldSkill" => "brak umiejętności dającej tarczę",
        "aaEmpower" => "brak wzmocnienia ataku podstawowego w kicie",
        "groupHugEligible" => "brak celowanego leczenia/tarczy na sojusznika",
        "allyHealShield" => "brak leczenia/tarcz na sojuszników",
        "selfHealShield" => "brak leczenia/tarcz w kicie",
        "permanentStacks" => "brak stałego stackowania w kicie",
        _ => "niespełniony wymóg mechaniczny karty",
    }
}

/// Evaluates hard eligibility, placeholder, no-effect, and harmful-converter rules
/// for `card_id` on `champion_id` using the global `data_v2/` catalog.
pub fn evaluate_trap(card_id: &str, champion_id: &str, ctx: &TrapContext<'_>) -> TrapVerdict {
    evaluate_trap_with_data(engine_data_v2(), card_id, champion_id, ctx)
}

pub fn evaluate_trap_with_data(
    data: &EngineDataV2,
    card_id: &str,
    champion_id: &str,
    ctx: &TrapContext<'_>,
) -> TrapVerdict {
    if is_placeholder_raw(card_id) {
        return TrapVerdict::UnknownPlaceholder;
    }
    let Some(aug) = data.augments.get(card_id) else {
        return TrapVerdict::UnknownPlaceholder;
    };
    if aug.is_unknown_placeholder {
        return TrapVerdict::UnknownPlaceholder;
    }

    // 1. Ineligible: retired from active Mayhem pool or duplicate already picked
    if aug.retired {
        return TrapVerdict::Ineligible {
            reason: aug
                .retired_reason
                .clone()
                .unwrap_or_else(|| "Karta wycofana z aktywnej puli".to_string()),
        };
    }
    let picked_set: HashSet<&str> = ctx.picked_ids.iter().map(String::as_str).collect();
    if picked_set.contains(aug.id.as_str()) {
        return TrapVerdict::Ineligible {
            reason: "Karta jest już wybrana w tym meczu".to_string(),
        };
    }

    let Some(champ) = data.champions.get(champion_id) else {
        return TrapVerdict::UnknownPlaceholder;
    };
    let owned_set: HashSet<&str> = ctx.owned_item_ids.iter().map(String::as_str).collect();

    // 2. Explicit non-trap guarantees
    if matches!(
        aug.id.as_str(),
        "mystic_guard" | "tank_it_or_leave_it" | "jeweled_gauntlet"
    ) {
        return TrapVerdict::None;
    }

    // 3. Conflicting converters & Back to Basics ultimate seal
    if (aug.id == "adapt" && picked_set.contains("escapade"))
        || (aug.id == "escapade" && picked_set.contains("adapt"))
    {
        return TrapVerdict::Harmful {
            cap: CAP_HARMFUL,
            reason: "Konflikt konwerterów ADAPt / EscAPADe".to_string(),
        };
    }
    let is_ult_card = aug.category == AugmentCategory::Ultimate
        || aug
            .eval_profile
            .as_ref()
            .map(|ep| ep.trigger == EvalTrigger::Ultimate)
            .unwrap_or(false)
        || aug.id == "jeweled_bracelet";
    if picked_set.contains("back_to_basics") && is_ult_card && aug.id != "back_to_basics" {
        return TrapVerdict::NoEffect {
            cap: CAP_NO_EFFECT,
            reason: "Back to Basics trwale blokuje superumiejętność (R)".to_string(),
        };
    }

    // 4. Harmful stat converters (works even at lvl 1 with 0 items via damageStyle + plannedBuildArchetypes)
    let owned_ap: f64 = owned_set
        .iter()
        .filter_map(|id| data.items.get(*id))
        .map(|it| it.stats.ap)
        .sum();
    let owned_ad: f64 = owned_set
        .iter()
        .filter_map(|id| data.items.get(*id))
        .map(|it| it.stats.ad)
        .sum();
    let primary_arch = champ
        .planned_build_archetypes
        .first()
        .map(String::as_str)
        .unwrap_or("");
    let primary_is_ap = primary_arch.starts_with("ap_");
    let primary_is_ad = primary_arch.starts_with("ad_") || primary_arch.starts_with("adc_");

    if let Some(conv) = &aug.converter {
        if let Some(hurts) = conv.hurts_archetype.as_deref() {
            match (aug.id.as_str(), hurts) {
                ("adapt", "ad")
                    if champ.damage_style == DamageStyle::Ad
                        && !primary_is_ap
                        && owned_ap < 60.0 =>
                {
                    return TrapVerdict::Harmful {
                        cap: CAP_HARMFUL,
                        reason: "ADAPt zamienia bonus AD w AP — szkodzi buildowi AD".to_string(),
                    };
                }
                ("escapade", "ap")
                    if (champ.damage_style == DamageStyle::Ap
                        && !primary_is_ad
                        && owned_ad < 50.0)
                        || (owned_ap >= 150.0 && owned_ap > owned_ad * 2.0) =>
                {
                    return TrapVerdict::Harmful {
                        cap: CAP_HARMFUL,
                        reason: "EscAPADe zamienia AP w bonus AD — szkodzi buildowi AP".to_string(),
                    };
                }
                ("gift_of_the_drowned", "tank")
                    if champ.damage_style == DamageStyle::Tank =>
                {
                    return TrapVerdict::Harmful {
                        cap: CAP_HARMFUL,
                        reason: "Zamienia całe bonus HP w lethality — niszczy przeżywalność tanka"
                            .to_string(),
                    };
                }
                _ => {}
            }
        }
    }

    // 5. Structured requires.allOf (every requirement must pass)
    for req_token in &aug.requires.all_of {
        if !champion_satisfies_token(req_token, champ, &owned_set, &picked_set) {
            return TrapVerdict::NoEffect {
                cap: CAP_NO_EFFECT,
                reason: format!("Pułapka: {}", requirement_reason_pl(req_token)),
            };
        }
    }

    // 6. Structured requires.anyOf (at least one requirement must pass)
    if !aug.requires.any_of.is_empty()
        && !aug
            .requires
            .any_of
            .iter()
            .any(|tok| champion_satisfies_token(tok, champ, &owned_set, &picked_set))
    {
        let first_tok = aug.requires.any_of[0].as_str();
        let reason = if aug.id == "shadow_runner" {
            "Pułapka: brak doskoku, mignięcia ani ukrycia w kicie"
        } else {
            requirement_reason_pl(first_tok)
        };
        return TrapVerdict::NoEffect {
            cap: CAP_NO_EFFECT,
            reason: if reason.starts_with("Pułapka:") {
                reason.to_string()
            } else {
                format!("Pułapka: {reason}")
            },
        };
    }

    // 7. On-hit cards on pure AP mages (`autoDamageShare < 25`), unless player owns `ethereal_weapon` or `bees`
    let is_on_hit_card = (aug.category == AugmentCategory::OnHit || has_tag(aug, "on_hit"))
        && !has_tag(aug, "on_hit_enabler")
        && !matches!(
            aug.id.as_str(),
            "hextech_soul"
                | "upgrade_sheen"
                | "upgrade_sword_of_blossoming_dawn"
                | "bonk"
                | "armored_impact"
                | "sap_magic"
                | "bouncing_bees"
                | "spin_me_right_round"
        );
    let has_onhit_enabler =
        picked_set.contains("ethereal_weapon") || picked_set.contains("bees");
    let purist_exempt = aug.id == "deft" && picked_set.contains("purist_caster");

    if is_on_hit_card
        && matches!(champ.damage_style, DamageStyle::Ap | DamageStyle::Support)
        && champ.auto_damage_share < 25
        && !champ.kit.has_on_hit_passive
        && !has_onhit_enabler
        && !purist_exempt
    {
        return TrapVerdict::NoEffect {
            cap: CAP_NO_EFFECT,
            reason: "Pułapka: karta on-hit na magu/wsparciu bez Eterycznej Broni / Pszczół"
                .to_string(),
        };
    }

    TrapVerdict::None
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ctx<'a>(picked: &'a [String], items: &'a [String]) -> TrapContext<'a> {
        TrapContext {
            picked_ids: picked,
            owned_item_ids: items,
        }
    }

    #[test]
    fn mana_cards_are_no_effect_on_garen() {
        let empty = ctx(&[], &[]);
        for card in ["overflow", "juiced", "mind_to_matter", "blue_barrier"] {
            assert!(
                matches!(
                    evaluate_trap(card, "Garen", &empty),
                    TrapVerdict::NoEffect { cap: 28, .. }
                ),
                "Expected NoEffect(28) for Garen + {card}"
            );
        }
    }

    #[test]
    fn blink_champions_ezreal_and_katarina_can_use_dashing() {
        let empty = ctx(&[], &[]);
        assert_eq!(evaluate_trap("dashing", "Ezreal", &empty), TrapVerdict::None);
        assert_eq!(evaluate_trap("dashing", "Katarina", &empty), TrapVerdict::None);
        assert!(matches!(
            evaluate_trap("dashing", "Lux", &empty),
            TrapVerdict::NoEffect { cap: 28, .. }
        ));
    }

    #[test]
    fn on_hit_on_syndra_requires_ethereal_weapon_or_bees() {
        let empty = ctx(&[], &[]);
        assert!(matches!(
            evaluate_trap("dual_wield", "Syndra", &empty),
            TrapVerdict::NoEffect { cap: 28, .. }
        ));

        let eth = vec!["ethereal_weapon".to_string()];
        assert_eq!(
            evaluate_trap("dual_wield", "Syndra", &ctx(&eth, &[])),
            TrapVerdict::None
        );

        let bees = vec!["bees".to_string()];
        assert_eq!(
            evaluate_trap("dual_wield", "Syndra", &ctx(&bees, &[])),
            TrapVerdict::None
        );

        // AUD-38: Support with low auto share & no on-hit passive (e.g. Sona)
        assert!(matches!(
            evaluate_trap("dual_wield", "Sona", &empty),
            TrapVerdict::NoEffect { cap: 28, .. }
        ));
        assert_eq!(
            evaluate_trap("dual_wield", "Sona", &ctx(&eth, &[])),
            TrapVerdict::None
        );
    }

    #[test]
    fn back_to_basics_blocks_ultimate_trigger_and_jeweled_bracelet() {
        let btb = vec!["back_to_basics".to_string()];
        for card in ["can_t_touch_this", "jeweled_bracelet"] {
            assert!(
                matches!(
                    evaluate_trap(card, "Lux", &ctx(&btb, &[])),
                    TrapVerdict::NoEffect { cap: 28, .. }
                ),
                "Expected NoEffect(28) for {card} after back_to_basics"
            );
        }
    }

    #[test]
    fn group_hug_and_kit_gates_work_accurately() {
        let empty = ctx(&[], &[]);
        assert_eq!(evaluate_trap("group_hug", "Soraka", &empty), TrapVerdict::None);
        assert!(matches!(
            evaluate_trap("group_hug", "Garen", &empty),
            TrapVerdict::NoEffect { cap: 28, .. }
        ));
        assert!(matches!(
            evaluate_trap("group_hug", "Bard", &empty),
            TrapVerdict::NoEffect { cap: 28, .. }
        ));
        assert_eq!(evaluate_trap("bolstered", "Garen", &empty), TrapVerdict::None);
        assert!(matches!(
            evaluate_trap("draw_your_sword", "Garen", &empty),
            TrapVerdict::NoEffect { cap: 28, .. }
        ));
        assert_eq!(evaluate_trap("mystic_guard", "Thresh", &empty), TrapVerdict::None);
        assert_eq!(
            evaluate_trap("tank_it_or_leave_it", "Brand", &empty),
            TrapVerdict::None
        );
        assert_eq!(
            evaluate_trap("jeweled_gauntlet", "Lux", &empty),
            TrapVerdict::None
        );
        // Maokai saplings (E) are minions -> Minionmancer is NOT a trap
        assert_eq!(
            evaluate_trap("minionmancer", "Maokai", &empty),
            TrapVerdict::None
        );
    }

    #[test]
    fn harmful_converters_catch_level_one_zero_items() {
        let empty = ctx(&[], &[]);
        assert!(matches!(
            evaluate_trap("adapt", "Pyke", &empty),
            TrapVerdict::Harmful { cap: 16, .. }
        ));
        assert!(matches!(
            evaluate_trap("escapade", "Syndra", &empty),
            TrapVerdict::Harmful { cap: 16, .. }
        ));
    }

    #[test]
    fn retired_and_placeholder_cards_return_expected_verdicts() {
        let empty = ctx(&[], &[]);
        for retired in ["stackosaurus_rex", "snap_back", "reload", "snowblast"] {
            assert!(
                matches!(evaluate_trap(retired, "Lux", &empty), TrapVerdict::Ineligible { .. }),
                "Expected Ineligible for retired card {retired}"
            );
        }
        for unknown in ["3176", "GoH_PentakillAug_Generic", "nieznana_karta_xyz"] {
            assert_eq!(
                evaluate_trap(unknown, "Lux", &empty),
                TrapVerdict::UnknownPlaceholder,
                "Expected UnknownPlaceholder for {unknown}"
            );
        }
    }
}
