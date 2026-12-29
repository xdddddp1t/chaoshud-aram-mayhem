//! Native Rust Live Match Telemetry Analysis (`v0.60.0`):
//! - Enemy live build classification (AP / AD / Crit / Lethality / Tank / Support)
//! - Enemy item power-spike alerts (Heartsteel, Deathcap, Infinity Edge, Liandry, Jak'Sho, etc.)
//! - Enemy weakness profile & counter tips
//! - Team wipe / respawn advantage timer
//! - Live XP & level progression estimator for ARAM

use serde::{Deserialize, Serialize};
use std::collections::HashSet;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveUnitInput {
    pub champion_id: String,
    #[serde(default)]
    pub is_ally: bool,
    #[serde(default)]
    pub is_dead: bool,
    #[serde(default)]
    pub respawn_timer: f64,
    #[serde(default)]
    pub items: Vec<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EnemyBuildClassRs {
    pub archetype: String, // "AP" | "AD" | "Crit" | "Lethality" | "Tank" | "Enchanter" | "Hybrid"
    pub label_pl: String,
    pub threat_level: u8, // 1..=3
    pub weakness_pl: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PowerSpikeAlertRs {
    pub key: String,
    pub champion_id: String,
    pub item_id: u32,
    pub title_pl: String,
    pub tip_pl: String,
    pub severity: String, // "high" | "medium"
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TeamWipeAdvantageRs {
    pub allies_alive: u32,
    pub enemies_alive: u32,
    pub advantage: i32,
    pub next_enemy_respawn_sec: u32,
    pub callout_pl: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LevelProgressRs {
    pub level: u8,
    pub xp_pct: u8,
    pub next_augment_level: Option<u8>,
    pub levels_to_next_augment: u8,
    pub est_seconds_to_next_level: Option<u32>,
}

const AP_CORE_IDS: &[u32] = &[3089, 6653, 6655, 4645, 3135, 3157, 3115, 2503, 4633, 3040];
const CRIT_CORE_IDS: &[u32] = &[3031, 3094, 3046, 3036, 3033, 6676, 3085, 3032, 3508];
const LETHALITY_CORE_IDS: &[u32] = &[3142, 6697, 6701, 6696, 6698, 6695, 3814, 6699];
const TANK_CORE_IDS: &[u32] = &[3084, 3083, 6665, 2502, 3068, 6664, 3075, 3143, 2504, 3065, 4401];
const ENCHANTER_CORE_IDS: &[u32] = &[6617, 6620, 6621, 3107, 3504, 6616, 3222, 3190];

const SPIKE_ITEMS: &[(u32, &str, &str, &str)] = &[
    (3084, "Stalowe Serce", "Nie dawaj darmowych stacków — kup %HP (Liandry / BotRK).", "high"),
    (3089, "Kapelusz Rabadona", "Ogromny spike AP — rozważ MR (Kaenic / Maw / Banshee).", "high"),
    (3031, "Ostrze Nieskończoności", "Krytyki biją x2 — priorytet Randuin / Frozen Heart / focus.", "high"),
    (6653, "Udręka Liandry'ego", "Ciężki burn %HP — uważaj na długie obijanie przed walką.", "medium"),
    (6665, "Jak'Sho", "Wysokie odporności w długich walkach — przebicie (Void / Dominik).", "medium"),
    (6697, "Pycha (Hubris)", "Snowballuje AD po zabójstwach — nie oddawaj darmowych fragów.", "medium"),
    (3157, "Klepsydra Zhonyi", "Wróg ma Stasis — nie marnuj całego combo przed Zhonya.", "medium"),
    (3083, "Plemienna Zbroja", "Pełna regeneracja poza walką — inicjuj twardo zamiast poke'ować.", "medium"),
];

/// Classifies an enemy's actual live build archetype from their owned item IDs.
pub fn classify_enemy_live_build_rs(items: &[u32]) -> EnemyBuildClassRs {
    let set: HashSet<u32> = items.iter().copied().collect();
    let count = |arr: &[u32]| arr.iter().filter(|id| set.contains(id)).count();

    let ap = count(AP_CORE_IDS);
    let crit = count(CRIT_CORE_IDS);
    let leth = count(LETHALITY_CORE_IDS);
    let tank = count(TANK_CORE_IDS);
    let ench = count(ENCHANTER_CORE_IDS);

    if tank >= 2 && tank >= ap && tank >= crit {
        EnemyBuildClassRs {
            archetype: "Tank".into(),
            label_pl: "Tank / HP".into(),
            threat_level: if tank >= 3 { 3 } else { 2 },
            weakness_pl: "Przebicie (%HP / Dominik / Void Staff / Liandry)".into(),
        }
    } else if ap >= 2 && ap >= crit && ap >= leth {
        EnemyBuildClassRs {
            archetype: "AP".into(),
            label_pl: "AP Burst / Mag".into(),
            threat_level: if set.contains(&3089) { 3 } else { 2 },
            weakness_pl: "Odporność na magię (Kaenic / Banshee / Maw)".into(),
        }
    } else if crit >= 2 {
        EnemyBuildClassRs {
            archetype: "Crit".into(),
            label_pl: "ADC Krytyk".into(),
            threat_level: if set.contains(&3031) { 3 } else { 2 },
            weakness_pl: "Omen Randuina / Mroźne Serce / twardy engage".into(),
        }
    } else if leth >= 2 {
        EnemyBuildClassRs {
            archetype: "Lethality".into(),
            label_pl: "Zabójca Lethality".into(),
            threat_level: if leth >= 3 { 3 } else { 2 },
            weakness_pl: "Pancerz (Zhonya / Plated Steelcaps / Death's Dance)".into(),
        }
    } else if ench >= 2 {
        EnemyBuildClassRs {
            archetype: "Enchanter".into(),
            label_pl: "Enchanter / Leczenie".into(),
            threat_level: 2,
            weakness_pl: "Głębokie Rany + Serpent's Fang / focus w walce".into(),
        }
    } else {
        EnemyBuildClassRs {
            archetype: "Hybrid".into(),
            label_pl: "Wczesny / Mieszany".into(),
            threat_level: 1,
            weakness_pl: "Standardowy Core Build".into(),
        }
    }
}

/// Detects high-impact completed enemy items to emit live tactical spike callouts.
pub fn detect_enemy_power_spikes_rs(
    enemies: &[LiveUnitInput],
    already_seen_keys: &[String],
) -> Vec<PowerSpikeAlertRs> {
    let seen: HashSet<&str> = already_seen_keys.iter().map(String::as_str).collect();
    let mut alerts = Vec::new();
    for e in enemies {
        if e.is_ally {
            continue;
        }
        for &(item_id, item_pl, tip_pl, severity) in SPIKE_ITEMS {
            if e.items.contains(&item_id) {
                let key = format!("{}_{}", e.champion_id, item_id);
                if !seen.contains(key.as_str()) {
                    alerts.push(PowerSpikeAlertRs {
                        key,
                        champion_id: e.champion_id.clone(),
                        item_id,
                        title_pl: format!("{} ukończył(a) {}", e.champion_id, item_pl),
                        tip_pl: tip_pl.to_string(),
                        severity: severity.to_string(),
                    });
                }
            }
        }
    }
    alerts
}

/// Computes live numerical push/defend advantage from alive/dead players and respawn timers.
pub fn get_team_wipe_advantage_rs(roster: &[LiveUnitInput]) -> TeamWipeAdvantageRs {
    let mut allies_alive = 0u32;
    let mut enemies_alive = 0u32;
    let mut min_enemy_respawn: Option<f64> = None;

    for u in roster {
        if u.is_ally {
            if !u.is_dead {
                allies_alive += 1;
            }
        } else if !u.is_dead {
            enemies_alive += 1;
        } else if u.respawn_timer > 0.5 {
            min_enemy_respawn = Some(match min_enemy_respawn {
                Some(cur) => cur.min(u.respawn_timer),
                None => u.respawn_timer,
            });
        }
    }

    let advantage = allies_alive as i32 - enemies_alive as i32;
    let next_enemy_respawn_sec = min_enemy_respawn.unwrap_or(0.0).round() as u32;
    let callout_pl = if enemies_alive == 0 && allies_alive >= 2 {
        Some(format!(
            "ACE! Pushuj wieżę / Nexus ({}s do odrodzenia wroga)",
            next_enemy_respawn_sec
        ))
    } else if advantage >= 2 && allies_alive >= 3 {
        Some(format!(
            "Przewaga {}v{} — wymuś wieżę lub walkę!",
            allies_alive, enemies_alive
        ))
    } else if advantage <= -2 && enemies_alive >= 3 {
        Some(format!(
            "Osłabienie {}v{} — broń pod wieżą do odrodzenia drużyny!",
            allies_alive, enemies_alive
        ))
    } else {
        None
    };

    TeamWipeAdvantageRs {
        allies_alive,
        enemies_alive,
        advantage,
        next_enemy_respawn_sec,
        callout_pl,
    }
}

/// Estimates live ARAM level progress & ETA to next level / next augment milestone.
pub fn compute_level_progress_rs(
    level: u8,
    xp_pct: u8,
    game_time_sec: f64,
) -> LevelProgressRs {
    const MILESTONES: [u8; 4] = [3, 7, 11, 15];
    let lv = level.clamp(1, 18);
    let pct = if lv >= 18 { 100 } else { xp_pct.min(99) };
    let next_aug = MILESTONES.iter().copied().find(|&m| m > lv);
    let levels_to_next = next_aug.map(|m| m.saturating_sub(lv)).unwrap_or(0);

    let est_sec = if lv >= 18 {
        None
    } else {
        // Empirical ARAM average time per level grows smoothly with game time & level
        let base_sec_per_lv = (38.0 + (lv as f64) * 5.2 + (game_time_sec / 600.0) * 6.0).clamp(35.0, 125.0);
        let rem_frac = (100 - pct) as f64 / 100.0;
        Some((base_sec_per_lv * rem_frac).round().max(1.0) as u32)
    };

    LevelProgressRs {
        level: lv,
        xp_pct: pct,
        next_augment_level: next_aug,
        levels_to_next_augment: levels_to_next,
        est_seconds_to_next_level: est_sec,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_classify_enemy_build_and_spikes() {
        let cls = classify_enemy_live_build_rs(&[3084, 3068, 3075]);
        assert_eq!(cls.archetype, "Tank");
        assert_eq!(cls.threat_level, 3);

        let enemies = vec![LiveUnitInput {
            champion_id: "DrMundo".into(),
            is_ally: false,
            is_dead: false,
            respawn_timer: 0.0,
            items: vec![3084, 3083],
        }];
        let spikes = detect_enemy_power_spikes_rs(&enemies, &[]);
        assert_eq!(spikes.len(), 2);
        assert!(spikes.iter().any(|s| s.item_id == 3084));
    }

    #[test]
    fn test_team_wipe_advantage_and_level_progress() {
        let roster = vec![
            LiveUnitInput { champion_id: "Lux".into(), is_ally: true, is_dead: false, respawn_timer: 0.0, items: vec![] },
            LiveUnitInput { champion_id: "Jinx".into(), is_ally: true, is_dead: false, respawn_timer: 0.0, items: vec![] },
            LiveUnitInput { champion_id: "Ornn".into(), is_ally: true, is_dead: false, respawn_timer: 0.0, items: vec![] },
            LiveUnitInput { champion_id: "Zed".into(), is_ally: false, is_dead: true, respawn_timer: 24.0, items: vec![] },
        ];
        let adv = get_team_wipe_advantage_rs(&roster);
        assert_eq!(adv.advantage, 3);
        assert!(adv.callout_pl.unwrap().contains("ACE"));

        let lp = compute_level_progress_rs(6, 50, 240.0);
        assert_eq!(lp.next_augment_level, Some(7));
        assert_eq!(lp.levels_to_next_augment, 1);
        assert!(lp.est_seconds_to_next_level.unwrap() > 10);
    }
}
