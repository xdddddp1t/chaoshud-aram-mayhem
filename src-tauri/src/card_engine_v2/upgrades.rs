//! All 10 item-upgrade augment evaluators for `card_engine_v2` (Step 3/5).
//! Zero filtering by `is_mayhem` — works identically for standard (`3031`, `3157`, `3068`, ...)
//! and Mayhem/Arena (`4011`, `223069`, `226632`, `446632`, `228002`, ...) target items,
//! counting recipe `components` with exact multiplicity.

use super::load::engine_data_v2;
use super::types::{AugmentV2, ChampionV2, DamageStyle, EngineDataV2};
use std::collections::HashMap;

#[derive(Debug, Clone, PartialEq)]
pub struct UpgradeEval {
    pub has_target: bool,
    pub matched_target_id: Option<String>,
    pub matched_components: usize,
    pub total_components: usize,
    pub archetype_fit: f64,
    pub delta: i32,
}

fn owned_counts(owned_item_ids: &[String]) -> HashMap<&str, usize> {
    let mut map = HashMap::with_capacity(owned_item_ids.len());
    for id in owned_item_ids {
        *map.entry(id.as_str()).or_insert(0) += 1;
    }
    map
}

/// Computes `(matched, total)` recipe component multiplicity for `target_id` against `counts`,
/// supporting one sub-component level (e.g. Bami's Cinder / Seeker's Armguard).
fn best_component_match(
    data: &EngineDataV2,
    target_id: &str,
    counts: &HashMap<&str, usize>,
) -> (usize, usize) {
    let Some(target) = data.items.get(target_id) else {
        return (0, 0);
    };
    if target.components.is_empty() {
        return (0, 0);
    }
    let mut remaining = counts.clone();
    let mut matched = 0usize;
    for comp_id in &target.components {
        if let Some(c) = remaining.get_mut(comp_id.as_str()) {
            if *c > 0 {
                *c -= 1;
                matched += 1;
                continue;
            }
        }
        // Check direct sub-components if player holds a partial piece of this component
        if let Some(sub) = data.items.get(comp_id) {
            if sub.components.iter().any(|sc| {
                remaining
                    .get(sc.as_str())
                    .map(|&n| n > 0)
                    .unwrap_or(false)
            }) {
                // Consume one sub-component to avoid double-counting
                for sc in &sub.components {
                    if let Some(c) = remaining.get_mut(sc.as_str()) {
                        if *c > 0 {
                            *c -= 1;
                            matched += 1;
                            break;
                        }
                    }
                }
            }
        }
    }
    (matched, target.components.len())
}

fn compute_archetype_fit(aug: &AugmentV2, champ: &ChampionV2) -> f64 {
    let w = &champ.weights;
    let arch_overlap = aug
        .eval_profile
        .as_ref()
        .map(|ep| {
            champ
                .planned_build_archetypes
                .iter()
                .position(|a| ep.archetype_fit.iter().any(|f| f == a))
        })
        .unwrap_or(None);

    let arch_bonus = match arch_overlap {
        Some(0) => 1.0,
        Some(1) => 0.72,
        Some(_) => 0.45,
        None => 0.0,
    };

    let stat_fit = match aug.id.as_str() {
        "upgrade_infinity_edge" => (w.crit as f64 * 0.65 + w.ad as f64 * 0.35) / 10.0,
        "upgrade_collector" => (w.lethality as f64 * 0.45 + w.crit as f64 * 0.3 + w.ad as f64 * 0.25) / 10.0,
        "upgrade_death_s_dance" => (w.ad as f64 * 0.55 + w.armor as f64 * 0.25 + w.hp as f64 * 0.2) / 10.0,
        "upgrade_ravenous_hydra" => (w.ad as f64 * 0.6 + w.on_hit as f64 * 0.2 + w.ah as f64 * 0.2) / 10.0,
        "upgrade_stormsurge" => (w.ap as f64 * 0.8 + w.move_speed as f64 * 0.2) / 10.0,
        "upgrade_sundered_sky" => (w.ad as f64 * 0.5 + w.hp as f64 * 0.35 + w.ah as f64 * 0.15) / 10.0,
        "upgrade_zhonya_s" => (w.ap as f64 * 0.75 + w.armor as f64 * 0.25) / 10.0,
        "upgrade_immolate" => (w.hp as f64 * 0.5 + w.armor as f64 * 0.25 + w.mr as f64 * 0.25) / 10.0,
        "upgrade_sheen" => (w.on_hit as f64 * 0.45 + w.ah as f64 * 0.35 + (w.ad.max(w.ap) as f64) * 0.2) / 10.0,
        "upgrade_sword_of_blossoming_dawn" => {
            if champ.damage_style == DamageStyle::Support {
                1.0
            } else {
                (w.heal_shield as f64 * 0.8 + w.ap as f64 * 0.2) / 10.0
            }
        }
        _ => 0.5,
    };

    (arch_bonus * 0.55 + stat_fit * 0.45).clamp(0.0, 1.0)
}

/// Evaluates any of the 10 item-upgrade augments strictly from `upgrade_target_item_ids`.
pub fn evaluate_upgrade(
    data: &EngineDataV2,
    aug: &AugmentV2,
    champ: &ChampionV2,
    owned_item_ids: &[String],
) -> Option<UpgradeEval> {
    if aug.upgrade_target_item_ids.is_empty() {
        return None;
    }
    let counts = owned_counts(owned_item_ids);
    let fit = compute_archetype_fit(aug, champ);

    // 1. Finished target item check (zero filtering by `is_mayhem`!)
    let owned_target = aug
        .upgrade_target_item_ids
        .iter()
        .find(|tid| counts.get(tid.as_str()).copied().unwrap_or(0) > 0)
        .cloned();

    if let Some(target_id) = owned_target {
        let delta = (17.0 + fit * 13.0).round() as i32; // +17 even off-build, up to +30 on core fit
        return Some(UpgradeEval {
            has_target: true,
            matched_target_id: Some(target_id),
            matched_components: 0,
            total_components: 0,
            archetype_fit: fit,
            delta,
        });
    }

    // 2. Partial recipe component check with exact multiplicity
    let mut best_matched = 0usize;
    let mut best_total = 0usize;
    let mut best_ratio = 0.0_f64;
    for tid in &aug.upgrade_target_item_ids {
        let (m, t) = best_component_match(data, tid, &counts);
        if t > 0 {
            let ratio = m as f64 / t as f64;
            if ratio > best_ratio || (ratio == best_ratio && m > best_matched) {
                best_ratio = ratio;
                best_matched = m;
                best_total = t;
            }
        }
    }

    let base_delta = if fit >= 0.65 {
        6.0 + fit * 10.0
    } else if fit >= 0.35 {
        fit * 6.0
    } else {
        -10.0 + fit * 10.0
    };
    let comp_bonus = if best_matched > 0 {
        2.0 + best_ratio * 10.0
    } else {
        0.0
    };
    let delta = (base_delta + comp_bonus).round() as i32;

    Some(UpgradeEval {
        has_target: false,
        matched_target_id: None,
        matched_components: best_matched,
        total_components: best_total,
        archetype_fit: fit,
        delta,
    })
}

pub fn evaluate_upgrade_global(
    card_id: &str,
    champion_id: &str,
    owned_item_ids: &[String],
) -> Option<UpgradeEval> {
    let data = engine_data_v2();
    let aug = data.augments.get(card_id)?;
    let champ = data.champions.get(champion_id)?;
    evaluate_upgrade(data, aug, champ, owned_item_ids)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn upgrade_zhonya_owned_on_syndra_heavily_beats_unowned_on_garen() {
        let data = engine_data_v2();
        let zh = &data.augments["upgrade_zhonya_s"];
        let syndra_owned = evaluate_upgrade(data, zh, &data.champions["Syndra"], &["3157".into()]).unwrap();
        let garen_none = evaluate_upgrade(data, zh, &data.champions["Garen"], &[]).unwrap();
        assert!(syndra_owned.has_target);
        assert_eq!(syndra_owned.matched_target_id.as_deref(), Some("3157"));
        assert!(
            syndra_owned.delta > garen_none.delta + 20,
            "Syndra w/ Zhonya ({}) must crush Garen w/o Zhonya ({})",
            syndra_owned.delta,
            garen_none.delta
        );
    }

    #[test]
    fn upgrade_sheen_recognizes_all_sheen_item_ids() {
        let data = engine_data_v2();
        let sheen = &data.augments["upgrade_sheen"];
        for id in ["3078", "3100", "6662", "3508", "2510", "226632", "446632"] {
            let res = evaluate_upgrade(data, sheen, &data.champions["Ezreal"], &[id.into()]).unwrap();
            assert!(
                res.has_target && res.matched_target_id.as_deref() == Some(id),
                "upgrade_sheen must recognize owned item ID {id}, got {res:?}"
            );
        }
    }

    #[test]
    fn upgrade_infinity_edge_recognizes_standard_3031_and_recipe_multiplicity() {
        let data = engine_data_v2();
        let ie = &data.augments["upgrade_infinity_edge"];
        assert!(!data.items["3031"].is_mayhem);
        let owned = evaluate_upgrade(data, ie, &data.champions["Jinx"], &["3031".into()]).unwrap();
        assert!(owned.has_target);
        assert_eq!(owned.matched_target_id.as_deref(), Some("3031"));

        // Component multiplicity: holding 2x 1037 (Pickaxe) only matches 1 slot of IE (1038, 1037, 1018)
        let two_pickaxes =
            evaluate_upgrade(data, ie, &data.champions["Jinx"], &["1037".into(), "1037".into()])
                .unwrap();
        assert!(!two_pickaxes.has_target);
        assert_eq!(two_pickaxes.matched_components, 1);
        assert_eq!(two_pickaxes.total_components, 3);
    }

    #[test]
    fn upgrade_sheen_component_is_monotonic_across_all_173_champions() {
        let data = engine_data_v2();
        let sheen = &data.augments["upgrade_sheen"];
        let mut comp_ids: Vec<String> = sheen
            .upgrade_target_item_ids
            .iter()
            .filter_map(|tid| data.items.get(tid))
            .flat_map(|it| it.components.iter().cloned())
            .collect();
        comp_ids.sort();
        comp_ids.dedup();
        assert!(!comp_ids.is_empty());

        for (cid, champ) in &data.champions {
            let base = evaluate_upgrade(data, sheen, champ, &[]).unwrap().delta;
            for comp_id in &comp_ids {
                let with_comp = evaluate_upgrade(data, sheen, champ, std::slice::from_ref(comp_id))
                    .unwrap()
                    .delta;
                assert!(
                    with_comp >= base,
                    "Monotonicity violated on {cid} + component {comp_id}: {with_comp} < {base}"
                );
            }
        }
    }
}
