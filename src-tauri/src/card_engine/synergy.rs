//! Strict Synergy Engine (`v0.60.0`).
//! RULE: Synergies are computed and shown EXCLUSIVELY for:
//!   1. Real champion passive interactions (`passive_synergy`)
//!   2. Real card-to-card combos with already picked augments (`card_combo`)
//!
//! Never fabricates artificial synergies from items or generic build tags.

use super::dataset::{AugmentDef, ChampionDef, StaticDataset};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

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

/// Checks if `aug` has a real, mechanical interaction with `champ`'s passive ability.
fn evaluate_passive_synergy(aug: &AugmentDef, champ: &ChampionDef) -> Option<ActiveSynergy> {
    let kit = &champ.kit;
    let prof = &aug.profile;
    let id = champ.id.as_str();
    let aug_name_l = aug.name.to_ascii_lowercase();

    // 1. Explicit passive on-hit interaction from champions.json (e.g. Kayle, Kog'Maw, Vayne, Varus, Kai'Sa, Aatrox, Kennen, Braum, Diana, Ekko, Tahm Kench, Teemo, Twisted Fate, Vi, Jax, Master Yi)
    if kit.passive_on_hit && (prof.is_on_hit_payload || prof.ability_applies_on_hit || has_any_tag(aug, &["onhit", "twice_thrice"])) {
        let label = kit
            .passive_on_hit_pl
            .clone()
            .unwrap_or_else(|| format!("Synergia z pasywką {}", champ.name));
        return Some(ActiveSynergy {
            kind: "passive".to_string(),
            label,
            partner_name: Some(format!("Pasywka {}", champ.name)),
            bonus: 11,
        });
    }

    // 2. Passive DoT / Burn champions (Brand, Darius, Lillia, Mordekaiser, Teemo, Twitch, Cassiopeia, Malzahar, Zyra, Singed)
    if kit.has_passive_dot
        && (has_any_tag(aug, &["dot", "burn", "infernal_conduit"])
            || aug_name_l.contains("infernal conduit")
            || aug_name_l.contains("vulnerability")
            || aug_name_l.contains("phenomenal evil"))
    {
        return Some(ActiveSynergy {
            kind: "passive".to_string(),
            label: format!("Synergia z pasywką {} (DoT)", champ.name),
            partner_name: Some(format!("Pasywka {}", champ.name)),
            bonus: 12,
        });
    }

    // 3. Infinite-stacking passive champions (Veigar, Nasus, Senna, AurelionSol, Smolder, Swain, Sion, Chogath, Thresh, Kindred, Belveth, Shyvana)
    if kit.has_permanent_stacks
        && (aug_name_l.contains("phenomenal evil")
            || aug_name_l.contains("stack")
            || aug_name_l.contains("slap around")
            || aug_name_l.contains("master of duality")
            || has_any_tag(aug, &["hp_stack", "ap_amp"]))
    {
        return Some(ActiveSynergy {
            kind: "passive".to_string(),
            label: format!("Synergia z pasywką {} (stacki)", champ.name),
            partner_name: Some(format!("Pasywka {}", champ.name)),
            bonus: 10,
        });
    }

    // 4. Champion-specific iconic passive synergies
    match id {
        "Yasuo" | "Yone" if prof.scales_crit || has_any_tag(aug, &["crit"]) => Some(ActiveSynergy {
            kind: "passive".to_string(),
            label: "Synergia z pasywką (x2 Crit)".to_string(),
            partner_name: Some(format!("Pasywka {}", champ.name)),
            bonus: 12,
        }),
        "Jhin" if prof.scales_crit || prof.grants_ms || has_any_tag(aug, &["crit", "ms", "move_speed"]) => Some(ActiveSynergy {
            kind: "passive".to_string(),
            label: "Synergia z pasywką Jhina (Crit/MS → AD)".to_string(),
            partner_name: Some("Pasywka Jhin".to_string()),
            bonus: 11,
        }),
        "Lucian" | "Riven" | "Sylas" | "Ezreal" | "Sona" if prof.is_spell_weave || has_any_tag(aug, &["spell_weave"]) => Some(ActiveSynergy {
            kind: "passive".to_string(),
            label: format!("Synergia z pasywką {} (Spellweave)", champ.name),
            partner_name: Some(format!("Pasywka {}", champ.name)),
            bonus: 10,
        }),
        "Vladimir" if prof.scales_self_hp || prof.scales_ap || has_any_tag(aug, &["hp_stack", "ap_amp"]) => Some(ActiveSynergy {
            kind: "passive".to_string(),
            label: "Synergia z pasywką Vladimira (HP ↔ AP)".to_string(),
            partner_name: Some("Pasywka Vladimir".to_string()),
            bonus: 11,
        }),
        "Ryze" if prof.scales_mana || has_any_tag(aug, &["mana", "mana_scaling"]) => Some(ActiveSynergy {
            kind: "passive".to_string(),
            label: "Synergia z pasywką Ryze (Mana → AP)".to_string(),
            partner_name: Some("Pasywka Ryze".to_string()),
            bonus: 12,
        }),
        "Malphite" | "Rammus" | "Ornn" | "KSante" if prof.scales_armor_mr || has_any_tag(aug, &["armor", "defense"]) => Some(ActiveSynergy {
            kind: "passive".to_string(),
            label: format!("Synergia z pasywką {} (Pancerz/MR)", champ.name),
            partner_name: Some(format!("Pasywka {}", champ.name)),
            bonus: 10,
        }),
        "Katarina" | "Jinx" | "MasterYi" | "Samira" | "Viego" | "Tristana"
            if aug_name_l.contains("executioner") || aug_name_l.contains("reset") || has_any_tag(aug, &["takedown", "execute"]) =>
        {
            Some(ActiveSynergy {
                kind: "passive".to_string(),
                label: format!("Synergia z pasywką {} (resety)", champ.name),
                partner_name: Some(format!("Pasywka {}", champ.name)),
                bonus: 10,
            })
        }
        "Evelynn" | "Shaco" | "Twitch" | "Pyke" | "KhaZix" | "Rengar"
            if aug_name_l.contains("vanish") || aug_name_l.contains("shadow") || has_any_tag(aug, &["stealth"]) =>
        {
            Some(ActiveSynergy {
                kind: "passive".to_string(),
                label: format!("Synergia z pasywką {} (niewidzialność)", champ.name),
                partner_name: Some(format!("Pasywka {}", champ.name)),
                bonus: 10,
            })
        }
        _ => None,
    }
}

/// Evaluates ONLY passive synergies and card-to-card combos with `picked_ids`.
pub fn evaluate_synergies(
    aug: &AugmentDef,
    champ: &ChampionDef,
    picked_ids: &HashSet<String>,
    ds: &StaticDataset,
) -> SynergyEval {
    let mut active: Vec<ActiveSynergy> = Vec::new();
    let mut total_bonus = 0i32;

    // 1. Card-to-card combos from combos.json with ALREADY PICKED augments
    if !picked_ids.is_empty() {
        let aug_name_l = aug.name.to_ascii_lowercase();
        let mut picked_names_l: Vec<(String, String)> = Vec::new();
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
                picked_names_l.push((p.name.to_ascii_lowercase(), disp));
            }
        }

        let mut seen_partners: HashSet<String> = HashSet::new();
        for combo in &ds.combos {
            let in_a = combo.a.iter().any(|x| x.eq_ignore_ascii_case(&aug_name_l));
            let in_b = combo.b.iter().any(|x| x.eq_ignore_ascii_case(&aug_name_l));
            if !in_a && !in_b {
                continue;
            }
            let target_side = if in_a { &combo.b } else { &combo.a };
            for (p_en_l, p_disp) in &picked_names_l {
                if target_side.iter().any(|x| x.eq_ignore_ascii_case(p_en_l))
                    && seen_partners.insert(p_disp.clone())
                {
                    let b = combo.bonus.clamp(10, 26);
                    total_bonus += b;
                    let label = match combo.why_pl.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
                        Some(why) => format!("Combo z {} — {}", p_disp, why),
                        None => format!("Combo z {}", p_disp),
                    };
                    active.push(ActiveSynergy {
                        kind: "card".to_string(),
                        label,
                        partner_name: Some(p_disp.clone()),
                        bonus: b,
                    });
                }
            }
        }

        // Shared explicit synergyGroups between picked card and candidate card (only if no direct combo already added)
        if active.is_empty() && !aug.synergy_groups.is_empty() {
            for pid in picked_ids {
                if pid == &aug.id {
                    continue;
                }
                if let Some(&idx) = ds.augment_by_id.get(pid) {
                    let p = &ds.augments[idx];
                    let shared = aug
                        .synergy_groups
                        .iter()
                        .any(|g| p.synergy_groups.iter().any(|pg| pg == g));
                    if shared {
                        let p_disp = if !p.name_pl.is_empty() {
                            p.name_pl.clone()
                        } else {
                            p.name.clone()
                        };
                        if seen_partners.insert(p_disp.clone()) {
                            total_bonus += 9;
                            active.push(ActiveSynergy {
                                kind: "card".to_string(),
                                label: format!("Combo z {}", p_disp),
                                partner_name: Some(p_disp),
                                bonus: 9,
                            });
                            break;
                        }
                    }
                }
            }
        }
    }

    // 2. Champion passive synergy (real kit passive interaction)
    if let Some(p_syn) = evaluate_passive_synergy(aug, champ) {
        total_bonus += p_syn.bonus;
        active.push(p_syn);
    }

    // Pick at most 1 concise Polish reason from synergy (card combo takes priority over passive)
    let short_reason_pl = active
        .iter()
        .find(|s| s.kind == "card")
        .map(|s| s.label.clone())
        .or_else(|| {
            active
                .iter()
                .find(|s| s.kind == "passive")
                .map(|_| "Synergia z pasywką".to_string())
        });

    SynergyEval {
        total_bonus: total_bonus.min(32),
        active_synergies: active,
        short_reason_pl,
    }
}
