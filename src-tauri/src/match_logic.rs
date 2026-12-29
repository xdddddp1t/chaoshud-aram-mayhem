//! Native Rust Live Match Analysis, Enemy Comp Threat Detection & Counter Engine (`v0.55.0`).

use serde::{Deserialize, Serialize};
use std::collections::HashSet;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnemyRosterUnit {
    pub champion_name: String,
    #[serde(default)]
    pub items: Vec<u32>,
    #[serde(default)]
    pub threats: Vec<String>,
    #[serde(default)]
    pub is_ranged: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EnemyCompProfileRs {
    pub hp_tank_count: u32,
    pub ranged_count: u32,
    pub tank_names: Vec<String>,
    pub heal_drain_count: u32,
    pub shield_count: u32,
    pub armor_stack_count: u32,
    pub mr_stack_count: u32,
    pub ap_burst_count: u32,
    pub ad_crit_count: u32,
    pub squishy_count: u32,
    pub urgent_counters: Vec<String>,
    pub summary_pl: String,
}

const HEAL_ITEMS: &[u32] = &[6610, 3072, 3153, 4633, 3065, 6617, 3074, 6630];
const TANK_HP_ITEMS: &[u32] = &[3084, 3083, 6665, 2502, 3068, 6664, 3119, 3121];
const SHIELD_ITEMS: &[u32] = &[3053, 6692, 3040, 6673, 2504, 3121, 3190, 3222];
const ARMOR_ITEMS: &[u32] = &[3075, 3143, 3110, 3068, 3026, 3047, 2502, 3742, 6665];
const MR_ITEMS: &[u32] = &[2504, 3065, 4401, 3111, 3091, 3156, 3102, 6665];
const AP_ITEMS: &[u32] = &[3089, 6653, 4645, 3115, 3157, 3135, 6655, 2503];
const AD_CRIT_ITEMS: &[u32] = &[3031, 3094, 3046, 3036, 3033, 6676, 3085];

/// Analyzes the live enemy team composition + bought items to detect real-time threats & urgent counters.
pub fn analyze_enemy_comp_rs(enemies: &[EnemyRosterUnit], our_damage_type: &str) -> EnemyCompProfileRs {
    let mut hp_tank_count = 0u32;
    let mut ranged_count = 0u32;
    let mut tank_names: Vec<String> = Vec::new();
    let mut heal_drain_count = 0u32;
    let mut shield_count = 0u32;
    let mut armor_stack_count = 0u32;
    let mut mr_stack_count = 0u32;
    let mut ap_burst_count = 0u32;
    let mut ad_crit_count = 0u32;
    let mut squishy_count = 0u32;

    for e in enemies {
        let item_set: HashSet<u32> = e.items.iter().copied().collect();
        let has_any = |arr: &[u32]| arr.iter().any(|id| item_set.contains(id));
        let count_of = |arr: &[u32]| arr.iter().filter(|id| item_set.contains(id)).count();

        if e.is_ranged {
            ranged_count += 1;
        }
        let is_tank = e.threats.iter().any(|t| t == "tanky") || count_of(TANK_HP_ITEMS) >= 1;
        if is_tank {
            hp_tank_count += 1;
            if !e.champion_name.trim().is_empty() {
                tank_names.push(e.champion_name.trim().to_string());
            }
        } else {
            squishy_count += 1;
        }
        if e.threats.iter().any(|t| t == "healing") || has_any(HEAL_ITEMS) {
            heal_drain_count += 1;
        }
        if e.threats.iter().any(|t| t == "shields") || has_any(SHIELD_ITEMS) {
            shield_count += 1;
        }
        if count_of(ARMOR_ITEMS) >= 1 {
            armor_stack_count += 1;
        }
        if count_of(MR_ITEMS) >= 1 {
            mr_stack_count += 1;
        }
        if has_any(AP_ITEMS) {
            ap_burst_count += 1;
        }
        if has_any(AD_CRIT_ITEMS) {
            ad_crit_count += 1;
        }
    }

    let mut urgent_counters = Vec::new();
    if heal_drain_count >= 2 {
        urgent_counters.push("anti_heal".to_string());
    }
    if hp_tank_count >= 2
        || (our_damage_type.eq_ignore_ascii_case("AD") && armor_stack_count >= 2)
        || (our_damage_type.eq_ignore_ascii_case("AP") && mr_stack_count >= 2)
    {
        urgent_counters.push("anti_tank".to_string());
    }
    if shield_count >= 2 {
        urgent_counters.push("anti_shield".to_string());
    }

    let summary_pl = if hp_tank_count >= 2 && heal_drain_count >= 2 {
        format!("Ciężka przednia linia ({} tanków) + silne leczenie ({}) — priorytet: %HP + Głębokie Rany.", hp_tank_count, heal_drain_count)
    } else if hp_tank_count >= 2 {
        format!("Wrogowie mają {} tanków — priorytet przebicia i obrażeń %HP.", hp_tank_count)
    } else if heal_drain_count >= 2 {
        format!("Duże leczenie u wroga ({} postacie) — złóż wcześnie Głębokie Rany.", heal_drain_count)
    } else if squishy_count >= 4 {
        "Miękki skład wroga (4–5 kruchych celów) — wysoka wartość burstu i penetracji płaskiej.".to_string()
    } else {
        "Zbalansowany skład przeciwnika — buduj optymalny Core.".to_string()
    };

    EnemyCompProfileRs {
        hp_tank_count,
        ranged_count,
        tank_names,
        heal_drain_count,
        shield_count,
        armor_stack_count,
        mr_stack_count,
        ap_burst_count,
        ad_crit_count,
        squishy_count,
        urgent_counters,
        summary_pl,
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AugmentMilestoneRs {
    pub current_level: u8,
    pub unlocked_slots: u8,
    pub max_slots: u8,
    pub next_level: Option<u8>,
    pub remaining_to_pick: u8,
    pub label_pl: String,
}

/// Computes ARAM: Mayhem augment milestone state (levels 3 / 7 / 11 / 15, max 4 slots).
pub fn get_augment_milestone_rs(level: u8, picked_count: u8) -> AugmentMilestoneRs {
    const MILESTONES: [u8; 4] = [3, 7, 11, 15];
    let unlocked = MILESTONES.iter().filter(|&&m| level >= m).count() as u8;
    let next_level = MILESTONES.iter().copied().find(|&m| m > level);
    let remaining = unlocked.saturating_sub(picked_count);
    let label_pl = if remaining > 0 {
        format!("Gotowe losowanie karty (poz. {})", level)
    } else if let Some(nxt) = next_level {
        format!("Następna karta na poz. {}", nxt)
    } else {
        "Wszystkie 4 karty odblokowane".to_string()
    };
    AugmentMilestoneRs {
        current_level: level,
        unlocked_slots: unlocked,
        max_slots: 4,
        next_level,
        remaining_to_pick: remaining,
        label_pl,
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AllyCompUnit {
    #[serde(default)]
    pub damage_type: String, // "AP" | "AD" | "Tank" | "Enchanter" | "Hybrid"
    #[serde(default)]
    pub is_ranged: bool,
    #[serde(default)]
    pub has_hard_cc: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TeamCompSummaryRs {
    pub ap_count: u32,
    pub ad_count: u32,
    pub tank_count: u32,
    pub enchanter_count: u32,
    pub ranged_count: u32,
    pub cc_count: u32,
    pub missing_role: Option<String>,
    pub advice_pl: String,
}

/// Analyzes ally team composition in Champ Select / In-Game to highlight missing damage or frontline.
pub fn analyze_team_comp_rs(allies: &[AllyCompUnit]) -> TeamCompSummaryRs {
    let mut ap_count = 0u32;
    let mut ad_count = 0u32;
    let mut tank_count = 0u32;
    let mut enchanter_count = 0u32;
    let mut ranged_count = 0u32;
    let mut cc_count = 0u32;

    for a in allies {
        if a.is_ranged {
            ranged_count += 1;
        }
        if a.has_hard_cc {
            cc_count += 1;
        }
        match a.damage_type.as_str() {
            "AP" => ap_count += 1,
            "AD" => ad_count += 1,
            "Tank" => tank_count += 1,
            "Enchanter" => enchanter_count += 1,
            _ => {
                ap_count += 1;
                ad_count += 1;
            }
        }
    }

    let (missing_role, advice_pl) = if allies.len() >= 3 && tank_count == 0 {
        (
            Some("Tank".to_string()),
            "Brak frontu — rozważ build Tank / Bruiser lub defensywne karty.".to_string(),
        )
    } else if allies.len() >= 3 && ap_count == 0 {
        (
            Some("AP".to_string()),
            "Pełny skład AD — wrogowie złożą pancerz, build AP lub przebicie ma ogromną wartość.".to_string(),
        )
    } else if allies.len() >= 3 && ad_count == 0 {
        (
            Some("AD".to_string()),
            "Pełny skład AP — wrogowie złożą MR, rozważ build AD lub wczesne przebicie magii.".to_string(),
        )
    } else {
        (
            None,
            "Zbalansowana drużyna — graj swój najsilniejszy build.".to_string(),
        )
    };

    TeamCompSummaryRs {
        ap_count,
        ad_count,
        tank_count,
        enchanter_count,
        ranged_count,
        cc_count,
        missing_role,
        advice_pl,
    }
}

#[cfg(test)]
pub fn xp_for_next_level_rs(level: u8) -> u32 {
    if level >= 18 {
        return 0;
    }
    let lv = level.max(1) as u32;
    180 + lv * 100
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AdaptiveBuildMatchRs {
    pub build_id: String,
    pub matched_items: u32,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildCandidateInput {
    pub build_id: String,
    #[serde(default)]
    pub core_item_ids: Vec<u32>,
}

/// Detects if the player pivoted into another preferred build based on bought completed items.
pub fn detect_adaptive_build_rs(
    candidates: &[BuildCandidateInput],
    current_build_id: &str,
    player_item_ids: &[u32],
) -> Option<AdaptiveBuildMatchRs> {
    if player_item_ids.is_empty() || candidates.len() < 2 {
        return None;
    }
    let owned: HashSet<u32> = player_item_ids.iter().copied().collect();
    let current_hits = candidates
        .iter()
        .find(|c| c.build_id == current_build_id)
        .map(|c| c.core_item_ids.iter().filter(|id| owned.contains(id)).count() as u32)
        .unwrap_or(0);

    let mut best: Option<AdaptiveBuildMatchRs> = None;
    for cand in candidates {
        if cand.build_id == current_build_id {
            continue;
        }
        let hits = cand
            .core_item_ids
            .iter()
            .filter(|id| owned.contains(id))
            .count() as u32;
        if hits >= 2
            && hits >= current_hits + 2
            && best.as_ref().map(|b| hits > b.matched_items).unwrap_or(true)
        {
            best = Some(AdaptiveBuildMatchRs {
                build_id: cand.build_id.clone(),
                matched_items: hits,
            });
        }
    }
    best
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_rust_enemy_comp_threat_and_counter_detection() {
        let enemies = vec![
            EnemyRosterUnit {
                champion_name: "DrMundo".into(),
                items: vec![3084, 3065],
                threats: vec!["tanky".into(), "healing".into()],
                is_ranged: false,
            },
            EnemyRosterUnit {
                champion_name: "Ornn".into(),
                items: vec![3068, 3075],
                threats: vec!["tanky".into()],
                is_ranged: false,
            },
            EnemyRosterUnit {
                champion_name: "Soraka".into(),
                items: vec![6617],
                threats: vec!["healing".into()],
                is_ranged: true,
            },
        ];
        let prof = analyze_enemy_comp_rs(&enemies, "AP");
        assert_eq!(prof.hp_tank_count, 2);
        assert_eq!(prof.heal_drain_count, 2);
        assert!(prof.urgent_counters.contains(&"anti_heal".to_string()));
        assert!(prof.urgent_counters.contains(&"anti_tank".to_string()));
        assert!(prof.summary_pl.contains("Głębokie Rany"));
    }

    #[test]
    fn test_augment_milestone_and_team_comp() {
        let m7 = get_augment_milestone_rs(7, 1);
        assert_eq!(m7.unlocked_slots, 2);
        assert_eq!(m7.remaining_to_pick, 1);
        assert_eq!(m7.next_level, Some(11));
        assert_eq!(xp_for_next_level_rs(3), 480);

        let allies = vec![
            AllyCompUnit { damage_type: "AD".into(), is_ranged: true, has_hard_cc: false },
            AllyCompUnit { damage_type: "AD".into(), is_ranged: false, has_hard_cc: false },
            AllyCompUnit { damage_type: "AD".into(), is_ranged: true, has_hard_cc: false },
        ];
        let tc = analyze_team_comp_rs(&allies);
        assert_eq!(tc.missing_role.as_deref(), Some("Tank"));
    }
}
