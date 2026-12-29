//! Strict Synergy Engine (`v0.70.0`).
//! RULE: Synergies are computed and shown EXCLUSIVELY for:
//!   1. Real champion passive/kit mechanical interactions (`passive`)
//!   2. Real card-to-card combos with already picked augments (`card`) — from `combos.json`
//!      and symmetric multiplicative stat pairs (`flat stacker <-> % multiplier / converter`,
//!      working identically regardless of pick order!).
//!
//! NEVER uses arbitrary `synergyGroups` fallbacks or generic `ap_amp`/`scales_ap` tags.

use super::dataset::{AugmentDef, BuildTemplateDef, ChampionDef, StaticDataset};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ActiveSynergy {
    pub kind: String, // "passive" | "card"
    pub label: String,
    pub partner_name: Option<String>,
    pub bonus: i32,
}

#[derive(Debug, Clone, Default)]
pub struct SynergyEval {
    pub total_bonus: i32,
    pub active_synergies: Vec<ActiveSynergy>,
    pub short_reason_pl: Option<String>,
}

fn has_any_tag(aug: &AugmentDef, needles: &[&str]) -> bool {
    needles.iter().any(|n| {
        aug.tags.iter().any(|t| t.eq_ignore_ascii_case(n))
            || aug.mechanic_tags.iter().any(|t| t.eq_ignore_ascii_case(n))
    })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum StatFamilyDomain {
    Ap,
    Ad,
    Adaptive,
    Hp,
    Resist,
    Mana,
    HealShield,
}

/// Symmetric multiplicative stat synergy families (`flat generator <-> % multiplier / converter`).
/// Order-independent: works identically whether the player picked flat first or % first!
struct StatSynergyFamily {
    domain: StatFamilyDomain,
    generators: &'static [&'static str],
    multipliers: &'static [&'static str],
    bonus: i32,
    why_pl: &'static str,
}

const STAT_SYNERGY_FAMILIES: &[StatSynergyFamily] = &[
    StatSynergyFamily {
        domain: StatFamilyDomain::Ap,
        generators: &["phenomenal_evil"],
        multipliers: &[
            "adapt",
            "no_mana_no_problem",
            "quest_wooglet_s_witchcap",
            "hand_of_baron",
            "mad_scientist",
            "goliath",
            "eureka",
        ],
        bonus: 18,
        why_pl: "Procentowy mnożnik/konwersja wzmacnia nastackowane płaskie AP!",
    },
    StatSynergyFamily {
        domain: StatFamilyDomain::Ap,
        generators: &["master_of_duality", "slap_around"],
        multipliers: &["adapt", "no_mana_no_problem", "quest_wooglet_s_witchcap", "eureka"],
        bonus: 18,
        why_pl: "Procentowy mnożnik/konwersja wzmacnia nastackowane płaskie AP!",
    },
    StatSynergyFamily {
        domain: StatFamilyDomain::Ad,
        generators: &["slap_around", "master_of_duality"],
        multipliers: &["escapade", "draw_your_sword", "blunt_force", "big_shot", "tickle_monster"],
        bonus: 18,
        why_pl: "Procentowy mnożnik/konwersja wzmacnia nastackowane AD!",
    },
    StatSynergyFamily {
        domain: StatFamilyDomain::Adaptive,
        generators: &["master_of_duality", "slap_around"],
        multipliers: &["goliath", "hand_of_baron", "mad_scientist"],
        bonus: 18,
        why_pl: "Procentowy mnożnik siły adaptacyjnej wzmacnia Twoje nastackowane statystyki!",
    },
    StatSynergyFamily {
        domain: StatFamilyDomain::Hp,
        generators: &[
            "soul_eater",
            "mosh_monster",
            "quest_steel_your_heart",
            "tank_engine",
        ],
        multipliers: &[
            "goliath",
            "mad_scientist",
            "growth_spurt",
            "heavy_hitter",
            "dawnbringer_s_resolve",
            "final_form",
        ],
        bonus: 18,
        why_pl: "Mnoży i skaluje Twoje nastackowane płaskie HP!",
    },
    StatSynergyFamily {
        domain: StatFamilyDomain::Resist,
        generators: &["outlaw_s_grit", "lonely_warrior"],
        multipliers: &[
            "fortified",
            "mystic_guard",
            "steadfaster_presence",
            "protein_shake",
            "armored_impact",
        ],
        bonus: 16,
        why_pl: "Procentowe odporności i konwersja mnożą Twój dodatkowy pancerz/MR!",
    },
    StatSynergyFamily {
        domain: StatFamilyDomain::Mana,
        generators: &["double_time"],
        multipliers: &[
            "mind_to_matter",
            "overflow",
            "no_mana_no_problem",
            "blue_barrier",
        ],
        bonus: 18,
        why_pl: "Rosnąca maksymalna mana bezpośrednio wzmacnia konwersję many!",
    },
    StatSynergyFamily {
        domain: StatFamilyDomain::HealShield,
        generators: &[
            "first_aid_kit",
            "all_for_you",
            "empyrean_promise",
            "protein_shake",
        ],
        multipliers: &[
            "purist_caster",
            "upgrade_sword_of_blossoming_dawn",
            "critical_healing",
            "wee_woo_wee_woo",
            "circle_of_death",
            "mercy_s_strike",
        ],
        bonus: 18,
        why_pl: "Wzmacnia łańcuch skalowania Twojej siły leczenia i tarcz!",
    },
];

/// Checks if `aug` has a real, mechanical interaction with `champ`'s passive ability.
fn evaluate_passive_synergy(aug: &AugmentDef, champ: &ChampionDef) -> Option<ActiveSynergy> {
    let kit = &champ.kit;
    let prof = &aug.profile;
    let champ_id = champ.id.as_str();
    let aug_id = aug.id.as_str();

    // 1. Explicit passive on-hit interaction from champions.json (Kayle, Kog'Maw, Vayne, Varus, Kai'Sa, Diana, Ekko, Teemo, Fizz, Jax, Master Yi, etc.)
    if kit.passive_on_hit
        && (prof.is_on_hit_payload
            || prof.ability_applies_on_hit
            || matches!(
                aug_id,
                "dual_wield"
                    | "double_tap"
                    | "typhoon"
                    | "firebrand"
                    | "mystic_punch"
                    | "ethereal_weapon"
                    | "marksmage"
                    | "light_em_up"
            ))
    {
        let label = kit
            .passive_on_hit_pl
            .clone()
            .unwrap_or_else(|| format!("Pasywka {} aktywuje efekty przy trafieniu", champ.name));
        return Some(ActiveSynergy {
            kind: "passive".to_string(),
            label,
            partner_name: Some(format!("Pasywka {}", champ.name)),
            bonus: 11,
        });
    }

    // 2. Passive DoT / Burn champions (Brand, Darius, Lillia, Mordekaiser, Teemo, Twitch, Cassiopeia, Malzahar, Zyra, Singed, Fizz)
    let is_ranged = champ.range_type.eq_ignore_ascii_case("ranged");
    let is_dot_synergy_card = matches!(
        aug_id,
        "infernal_conduit" | "vulnerability" | "erosion" | "phenomenal_evil" | "firebrand"
    ) || (has_any_tag(aug, &["burn", "burn_dot"])
        && !(aug_id == "upgrade_immolate" && is_ranged));
    if kit.has_passive_dot && is_dot_synergy_card {
        return Some(ActiveSynergy {
            kind: "passive".to_string(),
            label: format!("Pasywka {} (DoT) nieustannie aktywuje tę kartę", champ.name),
            partner_name: Some(format!("Pasywka {}", champ.name)),
            bonus: 12,
        });
    }

    // 3. Permanent-stacking passive champions — STRICTLY matched to the stat they actually stack!
    // NEVER triggers from generic `ap_amp` (fixes Veigar + Jeweled Gauntlet / Upgrade Stormsurge!).
    match champ_id {
        "Veigar" | "AurelionSol"
            if matches!(
                aug_id,
                "adapt"
                    | "no_mana_no_problem"
                    | "quest_wooglet_s_witchcap"
                    | "hand_of_baron"
                    | "mad_scientist"
                    | "goliath"
                    | "eureka"
            ) =>
        {
            return Some(ActiveSynergy {
                kind: "passive".to_string(),
                label: format!(
                    "Mnoży lub konwertuje nastackowane AP z pasywki {}",
                    champ.name
                ),
                partner_name: Some(format!("Pasywka {}", champ.name)),
                bonus: 12,
            });
        }
        "Sion" | "Chogath" | "Swain"
            if matches!(
                aug_id,
                "goliath"
                    | "mad_scientist"
                    | "tank_engine"
                    | "heavy_hitter"
                    | "growth_spurt"
                    | "dawnbringer_s_resolve"
                    | "final_form"
                    | "quest_steel_your_heart"
            ) =>
        {
            return Some(ActiveSynergy {
                kind: "passive".to_string(),
                label: format!("Mnoży/skaluje nastackowane HP z pasywki {}", champ.name),
                partner_name: Some(format!("Pasywka {}", champ.name)),
                bonus: 12,
            });
        }
        "Thresh"
            if prof.scales_armor_mr
                || matches!(
                    aug_id,
                    "fortified" | "armored_impact" | "protein_shake" | "steadfaster_presence"
                ) =>
        {
            return Some(ActiveSynergy {
                kind: "passive".to_string(),
                label: "Dusze z pasywki Thresha dają pancerz mnożony przez tę kartę".to_string(),
                partner_name: Some("Pasywka Thresh".to_string()),
                bonus: 11,
            });
        }
        _ => {}
    }

    // 4. Champion-specific iconic passive synergies
    match champ_id {
        "Yasuo" | "Yone" if prof.scales_crit => Some(ActiveSynergy {
            kind: "passive".to_string(),
            label: "Pasywka (×2 Kryt) podwaja szansę na trafienie krytyczne".to_string(),
            partner_name: Some(format!("Pasywka {}", champ.name)),
            bonus: 12,
        }),
        // Jhin's Whisper converts Crit Chance AND Attack Speed into Bonus AD (NOT Movement Speed!)
        "Jhin"
            if prof.scales_crit || has_any_tag(aug, &["as", "attack_speed_convert"]) =>
        {
            Some(ActiveSynergy {
                kind: "passive".to_string(),
                label: "Pasywka Jhina zamienia Kryt i Prędkość Ataku (AS) w AD".to_string(),
                partner_name: Some("Pasywka Jhin".to_string()),
                bonus: 11,
            })
        }
        // Hecarim's Warpath converts Movement Speed into Bonus AD
        "Hecarim" if prof.grants_ms || has_any_tag(aug, &["ms", "move_speed"]) => {
            Some(ActiveSynergy {
                kind: "passive".to_string(),
                label: "Pasywka Hecarima zamienia prędkość ruchu w dodatkowe AD".to_string(),
                partner_name: Some("Pasywka Hecarim".to_string()),
                bonus: 11,
            })
        }
        "Lucian" | "Riven" | "Sylas" | "Ezreal" | "Sona" if prof.is_spell_weave => {
            Some(ActiveSynergy {
                kind: "passive".to_string(),
                label: format!("Pasywka {} (czar → atak) idealnie odpala tę kartę", champ.name),
                partner_name: Some(format!("Pasywka {}", champ.name)),
                bonus: 10,
            })
        }
        // Vladimir's Crimson Pact converts Bonus HP -> AP and AP -> HP; only true HP/stack scalers qualify (NOT every AP card!)
        "Vladimir"
            if matches!(
                aug_id,
                "goliath"
                    | "tank_engine"
                    | "mad_scientist"
                    | "growth_spurt"
                    | "soul_eater"
                    | "mosh_monster"
                    | "celestial_body"
                    | "quest_steel_your_heart"
                    | "phenomenal_evil"
            ) =>
        {
            Some(ActiveSynergy {
                kind: "passive".to_string(),
                label: "Pasywka Vladimira (HP ↔ AP) podwójnie skaluje zdrowie i AP".to_string(),
                partner_name: Some("Pasywka Vladimir".to_string()),
                bonus: 11,
            })
        }
        "Ryze" if prof.scales_mana || has_any_tag(aug, &["mana", "mana_scaling"]) => {
            Some(ActiveSynergy {
                kind: "passive".to_string(),
                label: "Pasywka Ryze’a zamienia maksymalną manę w moc umiejętności".to_string(),
                partner_name: Some("Pasywka Ryze".to_string()),
                bonus: 12,
            })
        }
        "Malphite" | "Rammus" | "Ornn" | "KSante" if prof.scales_armor_mr => Some(ActiveSynergy {
            kind: "passive".to_string(),
            label: format!("Pasywka {} bezpośrednio skaluje się z pancerzem/MR", champ.name),
            partner_name: Some(format!("Pasywka {}", champ.name)),
            bonus: 11,
        }),
        "Katarina" | "Jinx" | "MasterYi" | "Samira" | "Viego" | "Tristana"
            if matches!(
                aug_id,
                "get_excited" | "get_jinxed" | "rise" | "it_s_killing_time" | "arcane_axiom"
            ) =>
        {
            Some(ActiveSynergy {
                kind: "passive".to_string(),
                label: format!("Pasywka {} (resety po zabójstwie) napędza tę kartę", champ.name),
                partner_name: Some(format!("Pasywka {}", champ.name)),
                bonus: 10,
            })
        }
        "Evelynn" | "Shaco" | "Twitch" | "Pyke" | "Khazix" | "Rengar"
            if matches!(aug_id, "clown_college" | "vanish" | "shadow_runner") =>
        {
            Some(ActiveSynergy {
                kind: "passive".to_string(),
                label: format!("Pasywka {} (niewidzialność) wzmacnia wejścia z tej karty", champ.name),
                partner_name: Some(format!("Pasywka {}", champ.name)),
                bonus: 10,
            })
        }
        _ => None,
    }
}

/// Evaluates ONLY real passive synergies and real card-to-card combos with `picked_ids`.
pub fn evaluate_synergies(
    aug: &AugmentDef,
    champ: &ChampionDef,
    build: &BuildTemplateDef,
    picked_ids: &HashSet<String>,
    ds: &StaticDataset,
) -> SynergyEval {
    let mut active: Vec<ActiveSynergy> = Vec::new();
    let mut total_bonus = 0i32;

    let is_ad_build = build.damage_type.eq_ignore_ascii_case("AD")
        || build.id.starts_with("ad_")
        || build.id.starts_with("adc_");
    let is_ap_build = build.damage_type.eq_ignore_ascii_case("AP")
        || build.id.starts_with("ap_")
        || build.id.contains("mage");

    // 1. Card-to-card combos from combos.json + symmetric multiplicative stat synergies
    if !picked_ids.is_empty() {
        let aug_name_l = aug.name.to_ascii_lowercase();
        let mut picked_entries: Vec<(&str, String, String)> = Vec::new();
        for pid in picked_ids {
            if pid == &aug.id {
                continue;
            }
            if let Some(&idx) = ds.augment_by_id.get(pid) {
                let p = &ds.augments[idx];
                let disp = if !p.name_pl.is_empty() {
                    p.name_pl.clone()
                } else {
                    p.name.clone()
                };
                picked_entries.push((p.id.as_str(), p.name.to_ascii_lowercase(), disp));
            }
        }

        // Track best combo per partner (picks max bonus if multiple entries overlap in combos.json)
        let mut best_by_partner: HashMap<String, (i32, String)> = HashMap::new();

        for combo in &ds.combos {
            let in_a = combo.a.iter().any(|x| x.eq_ignore_ascii_case(&aug_name_l));
            let in_b = combo.b.iter().any(|x| x.eq_ignore_ascii_case(&aug_name_l));
            if !in_a && !in_b {
                continue;
            }
            let target_side = if in_a { &combo.b } else { &combo.a };
            for (_, p_en_l, p_disp) in &picked_entries {
                if target_side.iter().any(|x| x.eq_ignore_ascii_case(p_en_l)) {
                    let b = combo.bonus.clamp(10, 26);
                    let label = match combo.why_pl.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
                        Some(why) => format!("Combo z {} — {}", p_disp, why),
                        None => format!("Combo z {}", p_disp),
                    };
                    let replace = best_by_partner
                        .get(p_disp)
                        .map(|(cur_b, _)| b > *cur_b)
                        .unwrap_or(true);
                    if replace {
                        best_by_partner.insert(p_disp.clone(), (b, label));
                    }
                }
            }
        }

        // Symmetric multiplicative stat pairs (flat <-> % / converter), order-independent & build-aware!
        for fam in STAT_SYNERGY_FAMILIES {
            let aug_is_gen = fam.generators.contains(&aug.id.as_str());
            let aug_is_mul = fam.multipliers.contains(&aug.id.as_str());
            if !aug_is_gen && !aug_is_mul {
                continue;
            }
            for &(p_id, _, ref p_disp) in &picked_entries {
                let partner_matches = (aug_is_gen && fam.multipliers.contains(&p_id))
                    || (aug_is_mul && fam.generators.contains(&p_id));
                if partner_matches {
                    let why = match fam.domain {
                        StatFamilyDomain::Adaptive if is_ad_build => {
                            "Procentowy mnożnik AD / siły adaptacyjnej wzmacnia Twoje nastackowane AD!"
                        }
                        StatFamilyDomain::Adaptive if is_ap_build => {
                            "Procentowy mnożnik AP / siły adaptacyjnej wzmacnia Twoje nastackowane AP!"
                        }
                        _ => fam.why_pl,
                    };
                    let label = format!("Combo z {} — {}", p_disp, why);
                    let replace = best_by_partner
                        .get(p_disp)
                        .map(|(cur_b, _)| fam.bonus > *cur_b)
                        .unwrap_or(true);
                    if replace {
                        best_by_partner.insert(p_disp.clone(), (fam.bonus, label));
                    }
                }
            }
        }

        let mut partner_list: Vec<(String, i32, String)> = best_by_partner
            .into_iter()
            .map(|(partner, (b, label))| (partner, b, label))
            .collect();
        partner_list.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));

        for (partner, b, label) in partner_list {
            total_bonus += b;
            active.push(ActiveSynergy {
                kind: "card".to_string(),
                label,
                partner_name: Some(partner),
                bonus: b,
            });
        }
    }

    // 2. Champion passive synergy (strict real kit interaction)
    if let Some(p_syn) = evaluate_passive_synergy(aug, champ) {
        total_bonus += p_syn.bonus;
        active.push(p_syn);
    }

    // Concrete 1-sentence Polish reason (card combo takes priority over passive)
    let short_reason_pl = active
        .iter()
        .find(|s| s.kind == "card")
        .map(|s| s.label.clone())
        .or_else(|| {
            active
                .iter()
                .find(|s| s.kind == "passive")
                .map(|s| s.label.clone())
        });

    SynergyEval {
        total_bonus: total_bonus.min(32),
        active_synergies: active,
        short_reason_pl,
    }
}
