//! Native Rust Combo Explorer & Combo-Hunt Target Finder (`v0.60.0`).
//! Computes real card-to-card combo hunt targets when the player holds 1 half of a combo.

use super::dataset::get_dataset;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ComboHuntTargetRs {
    pub augment_id: String,
    pub augment_name_pl: String,
    pub tier: String,
    pub partner_name_pl: String,
    pub bonus: i32,
}

/// Finds unpicked partner cards that complete a real card-to-card combo from `combos.json`
/// with one of the player's already-picked augments (`picked_ids`).
pub fn get_combo_hunt_targets_rs(
    picked_ids: &[String],
    rarity_filter: Option<&str>,
) -> Vec<ComboHuntTargetRs> {
    if picked_ids.is_empty() {
        return vec![];
    }
    let ds = get_dataset();
    let picked_set: HashSet<&str> = picked_ids.iter().map(String::as_str).collect();
    let mut picked_en_names: Vec<(String, String)> = Vec::new();
    for pid in picked_ids {
        if let Some(&idx) = ds.augment_by_id.get(pid) {
            let a = &ds.augments[idx];
            let disp = if !a.name_pl.is_empty() { a.name_pl.clone() } else { a.name.clone() };
            picked_en_names.push((a.name.to_ascii_lowercase(), disp));
        }
    }

    let mut seen_targets: HashSet<String> = HashSet::new();
    let mut out: Vec<ComboHuntTargetRs> = Vec::new();

    for combo in &ds.combos {
        for (p_en, p_disp) in &picked_en_names {
            let in_a = combo.a.iter().any(|x| x.eq_ignore_ascii_case(p_en));
            let in_b = combo.b.iter().any(|x| x.eq_ignore_ascii_case(p_en));
            if !in_a && !in_b {
                continue;
            }
            let partners = if in_a { &combo.b } else { &combo.a };
            for target_en in partners {
                if let Some(target_aug) = ds
                    .augments
                    .iter()
                    .find(|a| a.name.eq_ignore_ascii_case(target_en))
                {
                    if picked_set.contains(target_aug.id.as_str()) {
                        continue;
                    }
                    if let Some(rf) = rarity_filter {
                        if !rf.is_empty() && !target_aug.tier.eq_ignore_ascii_case(rf) {
                            continue;
                        }
                    }
                    if seen_targets.insert(target_aug.id.clone()) {
                        out.push(ComboHuntTargetRs {
                            augment_id: target_aug.id.clone(),
                            augment_name_pl: if !target_aug.name_pl.is_empty() {
                                target_aug.name_pl.clone()
                            } else {
                                target_aug.name.clone()
                            },
                            tier: target_aug.tier.clone(),
                            partner_name_pl: p_disp.clone(),
                            bonus: combo.bonus,
                        });
                    }
                }
            }
        }
    }

    out.sort_by(|a, b| b.bonus.cmp(&a.bonus).then_with(|| a.augment_id.cmp(&b.augment_id)));
    out.truncate(6);
    out
}
