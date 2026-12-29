//! Native Rust Augment-to-Item Adapter & Riot Item Set Builder (`v0.60.0`).
//! Maps picked quest/upgrade augments to mandatory core items and generates LoL Shop item sets.

use super::dataset::get_dataset;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AdaptedItemRecRs {
    pub item_key: String,
    pub augment_id: String,
    pub augment_name_pl: String,
    pub reason_pl: String,
    pub priority: u8,
}

const QUEST_ITEM_RULES: &[(&str, &str, &str, u8)] = &[
    ("Quest: Steel Your Heart", "heartsteel", "Zadanie wymaga Stalowego Serca — kup jako 1. przedmiot!", 100),
    ("Quest: Wooglet's Witchcap", "rabadon_s_deathcap", "Składnik zadania na Wiedźmi Kapelusz Woogleta!", 100),
    ("Quest: Wooglet's Witchcap", "zhonya_s_hourglass", "Składnik zadania na Wiedźmi Kapelusz Woogleta!", 99),
    ("Quest: Icathia's Fall", "sunfire_aegis", "Składnik zadania Upadek Icathii!", 100),
    ("Quest: Icathia's Fall", "hollow_radiance", "Składnik zadania Upadek Icathii!", 99),
    ("Upgrade Collector", "the_collector", "Karta potężnie ulepsza Kolekcjonera!", 100),
    ("Upgrade Infinity Edge", "infinity_edge", "Karta bezpośrednio ulepsza Ostrze Nieskończoności!", 100),
    ("Upgrade: Infinity Edge", "infinity_edge", "Karta bezpośrednio ulepsza Ostrze Nieskończoności!", 100),
    ("Upgrade Zhonya's", "zhonya_s_hourglass", "Karta ulepsza Klepsydrę Zhonyi!", 100),
    ("Upgrade Stormsurge", "stormsurge", "Karta ulepsza Przepływ Burzy!", 100),
    ("Upgrade Sundered Sky", "sundered_sky", "Karta ulepsza Rozdarte Niebo!", 100),
    ("Upgrade Immolate", "sunfire_aegis", "Karta wzmacnia aurę Immolate (Słoneczna Egida / Pustynny Blask)!", 96),
    ("Upgrade Mikael's", "mikael_s_blessing", "Karta bezpośrednio ulepsza Błogosławieństwo Mikaela!", 96),
    ("Upgrade Sheen", "trinity_force", "Karta wzmacnia efekty Blasku (Moc Trójcy / Zmora Licza)!", 94),
    ("Apex Inventor", "heartsteel", "Apex Inventor skraca CD przedmiotów 4-krotnie!", 92),
    ("Apex Inventor", "unending_despair", "Apex Inventor skraca CD Niekończącej się Rozpaczy!", 90),
    ("Apex Inventor", "sundered_sky", "Apex Inventor błyskawicznie resetuje Rozdarte Niebo!", 90),
];

/// Resolves mandatory or high-priority item adaptations based on picked augments.
pub fn get_augment_adapted_items_rs(
    picked_augment_ids: &[String],
    damage_type: &str,
) -> Vec<AdaptedItemRecRs> {
    if picked_augment_ids.is_empty() {
        return vec![];
    }
    let ds = get_dataset();
    let mut seen_keys: HashSet<String> = HashSet::new();
    let mut out: Vec<AdaptedItemRecRs> = Vec::new();

    for aug_id in picked_augment_ids {
        let Some(&idx) = ds.augment_by_id.get(aug_id) else {
            continue;
        };
        let aug = &ds.augments[idx];
        let aug_disp = if !aug.name_pl.is_empty() {
            aug.name_pl.clone()
        } else {
            aug.name.clone()
        };

        for &(rule_name, item_key, reason, prio) in QUEST_ITEM_RULES {
            if aug.name.eq_ignore_ascii_case(rule_name) {
                // Skip tank-only Apex Inventor items on pure AP/AD ranged carries
                if rule_name == "Apex Inventor"
                    && (item_key == "heartsteel" || item_key == "unending_despair")
                    && !damage_type.eq_ignore_ascii_case("Tank")
                {
                    continue;
                }
                if seen_keys.insert(item_key.to_string()) {
                    out.push(AdaptedItemRecRs {
                        item_key: item_key.to_string(),
                        augment_id: aug.id.clone(),
                        augment_name_pl: aug_disp.clone(),
                        reason_pl: reason.to_string(),
                        priority: prio,
                    });
                }
            }
        }
    }

    out.sort_by(|a, b| b.priority.cmp(&a.priority).then_with(|| a.item_key.cmp(&b.item_key)));
    out
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CounterRecRs {
    pub id: String,
    pub title_pl: String,
    pub reason_pl: String,
    pub priority: String, // "HIGH" | "MEDIUM"
    pub item_keys: Vec<String>,
    pub matched_enemies: Vec<String>,
}

const ENEMY_HEAL_ITEMS: &[u32] = &[6610, 3072, 3153, 4633, 3065, 6617, 3074, 6630];
const ENEMY_TANK_HP_ITEMS: &[u32] = &[3084, 3083, 6665, 2502, 3068, 6664, 3119, 3121];
const ENEMY_SHIELD_ITEMS: &[u32] = &[3053, 6692, 3040, 6673, 2504, 3121, 3190, 3222];

/// Computes counter-item recommendations against live enemy champions + items in native Rust.
pub fn get_counter_recommendations_rs(
    enemy_ids: &[String],
    damage_type: &str,
    enemy_item_ids: &[u32],
) -> Vec<CounterRecRs> {
    let ds = get_dataset();
    let item_set: HashSet<u32> = enemy_item_ids.iter().copied().collect();
    let count_items = |arr: &[u32]| arr.iter().filter(|id| item_set.contains(id)).count();

    let mut heal_enemies = Vec::new();
    let mut tank_enemies = Vec::new();
    let mut shield_enemies = Vec::new();

    for eid in enemy_ids {
        if let Some(&idx) = ds.champion_by_id.get(eid) {
            let e = &ds.champions[idx];
            if e.threats.iter().any(|t| t == "healing") {
                heal_enemies.push(e.name.clone());
            }
            if e.threats.iter().any(|t| t == "tanky") {
                tank_enemies.push(e.name.clone());
            }
            if e.threats.iter().any(|t| t == "shields") {
                shield_enemies.push(e.name.clone());
            }
        }
    }

    let live_heal = count_items(ENEMY_HEAL_ITEMS);
    let live_tank = count_items(ENEMY_TANK_HP_ITEMS);
    let live_shield = count_items(ENEMY_SHIELD_ITEMS);

    let mut out = Vec::new();

    if heal_enemies.len() >= 2 || live_heal >= 2 {
        let items = match damage_type {
            "AP" | "Enchanter" => vec!["morellonomicon".into(), "oblivion_orb".into()],
            "Tank" => vec!["thornmail".into(), "bramble_vest".into()],
            _ => vec!["mortal_reminder".into(), "chempunk_chainsword".into()],
        };
        out.push(CounterRecRs {
            id: "anti_heal".into(),
            title_pl: "Głębokie Rany (Anty-Heal)".into(),
            reason_pl: if live_heal >= 2 {
                "Wykryto przedmioty leczące u wroga na żywo!".into()
            } else {
                "Przeciwnicy mają silne leczenie — złóż wcześnie Anty-Heal.".into()
            },
            priority: "HIGH".into(),
            item_keys: items,
            matched_enemies: heal_enemies,
        });
    }

    if tank_enemies.len() >= 2 || live_tank >= 2 {
        let items = match damage_type {
            "AP" => vec!["liandry_s_torment".into(), "void_staff".into(), "cryptbloom".into()],
            "Tank" => vec!["sunfire_aegis".into(), "abyssal_mask".into()],
            _ => vec!["lord_dominik_s_regards".into(), "blade_of_the_ruined_king".into(), "black_cleaver".into()],
        };
        out.push(CounterRecRs {
            id: "anti_tank".into(),
            title_pl: "Przebicie / %HP (Anty-Tank)".into(),
            reason_pl: if live_tank >= 2 {
                "Wrogowie składają dużo HP / odporności w tym meczu!".into()
            } else {
                "Ciężka przednia linia wroga — priorytet przebicia i %HP.".into()
            },
            priority: "HIGH".into(),
            item_keys: items,
            matched_enemies: tank_enemies,
        });
    }

    if shield_enemies.len() >= 2 || live_shield >= 2 {
        let items = match damage_type {
            "AP" => vec!["shadowflame".into(), "void_staff".into()],
            _ => vec!["serpent_s_fang".into()],
        };
        out.push(CounterRecRs {
            id: "anti_shield".into(),
            title_pl: "Anty-Tarcze".into(),
            reason_pl: "Przeciwnicy generują duże tarcze w walkach drużynowych.".into(),
            priority: if live_shield >= 2 { "HIGH".into() } else { "MEDIUM".into() },
            item_keys: items,
            matched_enemies: shield_enemies,
        });
    }

    out
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RiotItemSetBlockRs {
    pub r#type: String,
    pub item_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RiotItemSetRs {
    pub title: String,
    pub blocks: Vec<RiotItemSetBlockRs>,
}

/// Builds a clean LoL Shop Item Set structure from build item IDs + adapted/counter item IDs.
pub fn build_riot_item_set_rs(
    champion_name: &str,
    build_name: &str,
    starter_ids: &[String],
    core_ids: &[String],
    boots_ids: &[String],
    situational_ids: &[String],
    adapted_ids: &[String],
) -> RiotItemSetRs {
    let mut blocks = Vec::new();
    let dedupe = |list: &[String]| -> Vec<String> {
        let mut seen = HashSet::new();
        list.iter()
            .filter(|id| !id.is_empty() && seen.insert((*id).clone()))
            .cloned()
            .collect()
    };

    let adapted = dedupe(adapted_ids);
    if !adapted.is_empty() {
        blocks.push(RiotItemSetBlockRs {
            r#type: "★ Pod Twoje Karty".into(),
            item_ids: adapted,
        });
    }
    let starter = dedupe(starter_ids);
    if !starter.is_empty() {
        blocks.push(RiotItemSetBlockRs {
            r#type: "Start (ARAM)".into(),
            item_ids: starter,
        });
    }
    let core = dedupe(core_ids);
    if !core.is_empty() {
        blocks.push(RiotItemSetBlockRs {
            r#type: format!("Core Build: {}", build_name),
            item_ids: core,
        });
    }
    let boots = dedupe(boots_ids);
    if !boots.is_empty() {
        blocks.push(RiotItemSetBlockRs {
            r#type: "Buty (po 1. przedmiocie)".into(),
            item_ids: boots,
        });
    }
    let sit = dedupe(situational_ids);
    if !sit.is_empty() {
        blocks.push(RiotItemSetBlockRs {
            r#type: "Sytuacyjne".into(),
            item_ids: sit,
        });
    }

    RiotItemSetRs {
        title: format!("Mayhem: {} — {}", champion_name, build_name),
        blocks,
    }
}
