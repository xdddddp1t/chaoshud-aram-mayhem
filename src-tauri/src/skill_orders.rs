//! Native Rust ARAM Skill Order & Live Level-Up Recommendation Engine (`v0.60.0`).
//! Loads `skillOrders.json` once via `OnceLock` (`include_str!`).

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::OnceLock;

const SKILL_ORDERS_JSON: &str = include_str!("../../src/data/skillOrders.json");

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct SkillOrdersData {
    #[serde(default)]
    default_priority: HashMap<String, Vec<String>>,
    #[serde(default)]
    build_overrides: HashMap<String, HashMap<String, Vec<String>>>,
}

static SKILL_DATA: OnceLock<SkillOrdersData> = OnceLock::new();

fn get_skill_data() -> &'static SkillOrdersData {
    SKILL_DATA.get_or_init(|| serde_json::from_str(SKILL_ORDERS_JSON).unwrap_or_default())
}

const FREE_R_AT_LV1: &[&str] = &["Elise", "Nidalee", "Karma", "Jayce", "Udyr"];
const SIX_RANK_BASICS: &[&str] = &["Jayce", "Udyr"];

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct LiveAbilitiesInput {
    #[serde(default)]
    pub level: u8,
    #[serde(default)]
    pub q: u8,
    #[serde(default)]
    pub w: u8,
    #[serde(default)]
    pub e: u8,
    #[serde(default)]
    pub r: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SkillRecommendationRs {
    pub priority: Vec<String>,
    pub basic_priority: Vec<String>,
    pub schedule: Vec<String>,
    pub next_skill: Option<String>,
    pub unspent_points: u8,
    pub level: u8,
}

pub fn resolve_basic_priority(champion_id: &str, build_id: &str) -> Vec<String> {
    let data = get_skill_data();
    if !build_id.is_empty() {
        if let Some(ov_map) = data.build_overrides.get(champion_id) {
            if let Some(ov) = ov_map.get(build_id) {
                if !ov.is_empty() {
                    return ov.clone();
                }
            }
        }
    }
    data.default_priority
        .get(champion_id)
        .cloned()
        .unwrap_or_else(|| vec!["Q".into(), "W".into(), "E".into()])
}

pub fn build_skill_schedule_rs(champion_id: &str, build_id: &str) -> (Vec<String>, Vec<String>, Vec<String>) {
    let prio = resolve_basic_priority(champion_id, build_id);
    let is_udyr = champion_id == "Udyr";
    let is_jayce = champion_id == "Jayce";
    let free_r = FREE_R_AT_LV1.contains(&champion_id);
    let max_basic: u8 = if SIX_RANK_BASICS.contains(&champion_id) { 6 } else { 5 };

    let mut ranks = HashMap::from([
        ("Q".to_string(), 0u8),
        ("W".to_string(), 0u8),
        ("E".to_string(), 0u8),
        ("R".to_string(), if free_r && !is_udyr { 1u8 } else { 0u8 }),
    ]);

    let mut schedule = Vec::with_capacity(18);
    let udyr_order: Vec<String> = if prio.iter().any(|s| s == "R") {
        vec!["R".into(), "W".into(), "E".into(), "Q".into()]
    } else {
        vec!["Q".into(), "W".into(), "E".into(), "R".into()]
    };

    for lv in 1u8..=18 {
        let mut pick: Option<String> = None;
        if is_udyr {
            if lv <= 3 {
                pick = Some(udyr_order[(lv - 1) as usize].clone());
            } else {
                for s in &udyr_order {
                    let r = *ranks.get(s).unwrap_or(&0);
                    if r < max_basic && lv > r * 2 {
                        pick = Some(s.clone());
                        break;
                    }
                }
            }
        } else if is_jayce {
            if lv <= 3 {
                pick = Some(prio[(lv - 1) as usize].clone());
            } else {
                for s in &prio {
                    if *ranks.get(s).unwrap_or(&0) < 6 {
                        pick = Some(s.clone());
                        break;
                    }
                }
            }
        } else {
            let r_rank = *ranks.get("R").unwrap_or(&0);
            let max_r: u8 = if free_r { 4 } else { 3 };
            let r_unlock = if free_r {
                match r_rank { 1 => 6, 2 => 11, 3 => 16, _ => 99 }
            } else {
                match r_rank { 0 => 6, 1 => 11, 2 => 16, _ => 99 }
            };
            if lv >= r_unlock && r_rank < max_r {
                pick = Some("R".to_string());
            } else if lv <= 3 {
                pick = prio
                    .iter()
                    .find(|s| *ranks.get(*s).unwrap_or(&0) == 0)
                    .cloned()
                    .or_else(|| prio.first().cloned());
            } else {
                let max_for_lv = max_basic.min(lv.div_ceil(2));
                for s in &prio {
                    if *ranks.get(s).unwrap_or(&0) < max_for_lv {
                        pick = Some(s.clone());
                        break;
                    }
                }
            }
        }

        let chosen = pick
            .or_else(|| prio.iter().find(|s| *ranks.get(*s).unwrap_or(&0) < max_basic).cloned())
            .unwrap_or_else(|| "Q".to_string());
        *ranks.entry(chosen.clone()).or_insert(0) += 1;
        schedule.push(chosen);
    }

    let priority = if is_udyr {
        udyr_order
    } else if is_jayce {
        prio.clone()
    } else {
        let mut p = vec!["R".to_string()];
        p.extend(prio.clone());
        p
    };

    (priority, prio, schedule)
}

pub fn get_next_skill_recommendation_rs(
    champion_id: &str,
    build_id: &str,
    live: Option<&LiveAbilitiesInput>,
) -> SkillRecommendationRs {
    let (priority, basic_priority, schedule) = build_skill_schedule_rs(champion_id, build_id);
    let Some(la) = live.filter(|a| a.level > 0) else {
        return SkillRecommendationRs {
            next_skill: basic_priority.first().cloned(),
            priority,
            basic_priority,
            schedule,
            unspent_points: 0,
            level: 0,
        };
    };

    let lv = la.level;
    let is_udyr = champion_id == "Udyr";
    let is_jayce = champion_id == "Jayce";
    let free_r = FREE_R_AT_LV1.contains(&champion_id);
    let max_basic: u8 = if SIX_RANK_BASICS.contains(&champion_id) { 6 } else { 5 };
    let max_r: u8 = if is_udyr { 6 } else if free_r { 4 } else { 3 };

    let spent = la.q + la.w + la.e + if free_r { la.r.saturating_sub(1) } else { la.r };
    let unspent_points = lv.min(18).saturating_sub(spent);
    if unspent_points == 0 {
        return SkillRecommendationRs {
            priority,
            basic_priority,
            schedule,
            next_skill: None,
            unspent_points: 0,
            level: lv,
        };
    }

    let rank_of = |s: &str| match s {
        "Q" => la.q,
        "W" => la.w,
        "E" => la.e,
        "R" => la.r,
        _ => 0,
    };

    let mut next_skill: Option<String> = None;
    if is_udyr {
        for s in &priority {
            let r = rank_of(s);
            if r < max_basic && lv > r * 2 {
                next_skill = Some(s.clone());
                break;
            }
        }
    } else if is_jayce {
        next_skill = basic_priority
            .iter()
            .find(|s| rank_of(s) == 0)
            .or_else(|| basic_priority.iter().find(|s| rank_of(s) < 6))
            .cloned();
    } else {
        let allowed_r = if free_r {
            if lv >= 16 { 4 } else if lv >= 11 { 3 } else if lv >= 6 { 2 } else { 1 }
        } else if lv >= 16 { 3 } else if lv >= 11 { 2 } else if lv >= 6 { 1 } else { 0 };

        if la.r < allowed_r && la.r < max_r {
            next_skill = Some("R".to_string());
        } else if let Some(u) = basic_priority.iter().find(|s| rank_of(s) == 0) {
            next_skill = Some(u.clone());
        } else {
            let max_for_lv = max_basic.min(lv.div_ceil(2));
            next_skill = basic_priority
                .iter()
                .find(|s| rank_of(s) < max_for_lv)
                .cloned();
        }
    }

    if next_skill.is_none() {
        next_skill = basic_priority.iter().find(|s| rank_of(s) < max_basic).cloned();
    }

    SkillRecommendationRs {
        priority,
        basic_priority,
        schedule,
        next_skill,
        unspent_points,
        level: lv,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_skill_schedule_and_live_next_skill() {
        let rec = get_next_skill_recommendation_rs(
            "Ahri",
            "ap_burst",
            Some(&LiveAbilitiesInput { level: 6, q: 3, w: 1, e: 1, r: 0 }),
        );
        assert_eq!(rec.schedule.len(), 18);
        assert_eq!(rec.unspent_points, 1);
        assert_eq!(rec.next_skill.as_deref(), Some("R"));

        let lv4 = get_next_skill_recommendation_rs(
            "Lux",
            "ap_burst",
            Some(&LiveAbilitiesInput { level: 4, q: 1, w: 1, e: 1, r: 0 }),
        );
        assert_eq!(lv4.next_skill.as_deref(), Some("E"));
    }
}
