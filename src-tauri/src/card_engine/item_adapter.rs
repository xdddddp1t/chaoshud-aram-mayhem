//! Native Rust Augment-to-Item Adapter & Riot Item Set Builder (`v0.70.0`).
//! Maps picked quest/upgrade/converter augments to mandatory core items per damage type
//! (zero dead rules, full coverage of all upgrades + Hollow Radiance + Apex Inventor AP/Enchanter/AD/Tank
//! + Purist -> Sword of Blossoming Dawn bridge!).

use super::dataset::get_dataset;
use super::live_context::summarize_enemy_builds;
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

/// Optional role filter for an item rule (`None` = applies to all damage types).
#[derive(Debug, Clone, Copy)]
struct QuestItemRule {
    augment_name: &'static str,
    item_key: &'static str,
    reason_pl: &'static str,
    priority: u8,
    allowed_roles: Option<&'static [&'static str]>,
}

const QUEST_ITEM_RULES: &[QuestItemRule] = &[
    // Quests
    QuestItemRule {
        augment_name: "Quest: Steel Your Heart",
        item_key: "heartsteel",
        reason_pl: "Zadanie wymaga Stalowego Serca — kup jako 1. przedmiot!",
        priority: 100,
        allowed_roles: None,
    },
    QuestItemRule {
        augment_name: "Quest: Wooglet's Witchcap",
        item_key: "rabadon_s_deathcap",
        reason_pl: "Składnik zadania na Wiedźmi Kapelusz Woogleta!",
        priority: 100,
        allowed_roles: None,
    },
    QuestItemRule {
        augment_name: "Quest: Wooglet's Witchcap",
        item_key: "zhonya_s_hourglass",
        reason_pl: "Składnik zadania na Wiedźmi Kapelusz Woogleta!",
        priority: 99,
        allowed_roles: None,
    },
    QuestItemRule {
        augment_name: "Quest: Icathia's Fall",
        item_key: "sunfire_aegis",
        reason_pl: "Składnik zadania Upadek Icathii!",
        priority: 100,
        allowed_roles: None,
    },
    QuestItemRule {
        augment_name: "Quest: Icathia's Fall",
        item_key: "hollow_radiance",
        reason_pl: "Składnik zadania Upadek Icathii!",
        priority: 99,
        allowed_roles: None,
    },
    // All 10 Upgrade augments (zero dead rules!)
    QuestItemRule {
        augment_name: "Upgrade Collector",
        item_key: "the_collector",
        reason_pl: "Karta potężnie ulepsza Kolekcjonera!",
        priority: 100,
        allowed_roles: None,
    },
    QuestItemRule {
        augment_name: "Upgrade Infinity Edge",
        item_key: "infinity_edge",
        reason_pl: "Karta bezpośrednio ulepsza Ostrze Nieskończoności!",
        priority: 100,
        allowed_roles: None,
    },
    QuestItemRule {
        augment_name: "Upgrade Death's Dance",
        item_key: "death_s_dance",
        reason_pl: "Karta ulepsza Taniec Śmierci (40% redukcji + natychmiastowe leczenie)!",
        priority: 100,
        allowed_roles: None,
    },
    QuestItemRule {
        augment_name: "Upgrade Ravenous Hydra",
        item_key: "ravenous_hydra",
        reason_pl: "Karta ulepsza Krwiożerczą Hydrę (20% lifesteal + Rozpłatanie ze skilli)!",
        priority: 100,
        allowed_roles: None,
    },
    QuestItemRule {
        augment_name: "Upgrade Sword of Blossoming Dawn",
        item_key: "sword_of_blossoming_dawn",
        reason_pl: "Karta zwiększa leczenie Miecza Kwitnącego Świtu o +250% i daje +100% AS!",
        priority: 100,
        allowed_roles: None,
    },
    QuestItemRule {
        augment_name: "Upgrade Zhonya's",
        item_key: "zhonya_s_hourglass",
        reason_pl: "Karta ulepsza Klepsydrę Zhonyi (ruch podczas Stazy + zdjęcie CC)!",
        priority: 100,
        allowed_roles: None,
    },
    QuestItemRule {
        augment_name: "Upgrade Stormsurge",
        item_key: "stormsurge",
        reason_pl: "Karta ulepsza Przepływ Burzy (obszarowa błyskawica Szkwału)!",
        priority: 100,
        allowed_roles: None,
    },
    QuestItemRule {
        augment_name: "Upgrade Sundered Sky",
        item_key: "sundered_sky",
        reason_pl: "Karta ulepsza Rozdarte Niebo (większe leczenie i 5 s CD)!",
        priority: 100,
        allowed_roles: None,
    },
    QuestItemRule {
        augment_name: "Upgrade Immolate",
        item_key: "sunfire_aegis",
        reason_pl: "Karta ulepsza aurę Pożogi na Słonecznej Egidzie (+złoto z tyknięć)!",
        priority: 97,
        allowed_roles: None,
    },
    QuestItemRule {
        augment_name: "Upgrade Immolate",
        item_key: "hollow_radiance",
        reason_pl: "Karta ulepsza aurę Pożogi na Głuchej Poświacie (+złoto z tyknięć)!",
        priority: 96,
        allowed_roles: None,
    },
    // Role-aware Upgrade Sheen
    QuestItemRule {
        augment_name: "Upgrade Sheen",
        item_key: "lich_bane",
        reason_pl: "Karta wzmacnia Blask na Zmorze Licza (+%HP obrażenia i leczenie)!",
        priority: 95,
        allowed_roles: Some(&["AP", "Hybrid"]),
    },
    QuestItemRule {
        augment_name: "Upgrade Sheen",
        item_key: "iceborn_gauntlet",
        reason_pl: "Karta wzmacnia Blask na Lodowej Rękawicy (+%HP obrażenia i leczenie)!",
        priority: 95,
        allowed_roles: Some(&["Tank"]),
    },
    QuestItemRule {
        augment_name: "Upgrade Sheen",
        item_key: "trinity_force",
        reason_pl: "Karta wzmacnia Blask na Mocy Trójcy (+%HP obrażenia i leczenie)!",
        priority: 95,
        allowed_roles: Some(&["AD", "Hybrid"]),
    },
    // Converter bridge item: Purist - Caster on Enchanter -> Sword of Blossoming Dawn!
    QuestItemRule {
        augment_name: "Purist - Caster",
        item_key: "sword_of_blossoming_dawn",
        reason_pl: "Ożywienie zamienia Twoją Siłę Leczenia w AS, a Purysta ten AS w Ability Haste!",
        priority: 98,
        allowed_roles: Some(&["Enchanter"]),
    },
    // Role-aware Apex Inventor (Item Haste!)
    QuestItemRule {
        augment_name: "Apex Inventor",
        item_key: "zhonya_s_hourglass",
        reason_pl: "Apex Inventor radykalnie skraca CD Stazy na Klepsydrze Zhonyi!",
        priority: 92,
        allowed_roles: Some(&["AP", "Hybrid"]),
    },
    QuestItemRule {
        augment_name: "Apex Inventor",
        item_key: "archangel_s_staff",
        reason_pl: "Apex Inventor skraca CD tarczy Serafina (Linia Życia)!",
        priority: 90,
        allowed_roles: Some(&["AP"]),
    },
    QuestItemRule {
        augment_name: "Apex Inventor",
        item_key: "banshee_s_veil",
        reason_pl: "Apex Inventor błyskawicznie odnawia tarczę magii Całunu Banshee!",
        priority: 88,
        allowed_roles: Some(&["AP"]),
    },
    QuestItemRule {
        augment_name: "Apex Inventor",
        item_key: "heartsteel",
        reason_pl: "Apex Inventor skraca CD Stalowego Serca — błyskawiczne stacki HP!",
        priority: 93,
        allowed_roles: Some(&["Tank"]),
    },
    QuestItemRule {
        augment_name: "Apex Inventor",
        item_key: "unending_despair",
        reason_pl: "Apex Inventor skraca CD Niekończącej się Rozpaczy!",
        priority: 91,
        allowed_roles: Some(&["Tank"]),
    },
    QuestItemRule {
        augment_name: "Apex Inventor",
        item_key: "winter_s_approach",
        reason_pl: "Apex Inventor daje niemal ciągłe tarcze z Wielkiej Zimy!",
        priority: 89,
        allowed_roles: Some(&["Tank"]),
    },
    QuestItemRule {
        augment_name: "Apex Inventor",
        item_key: "sundered_sky",
        reason_pl: "Apex Inventor błyskawicznie resetuje kryta i leczenie Rozdartego Nieba!",
        priority: 92,
        allowed_roles: Some(&["AD", "Hybrid"]),
    },
    QuestItemRule {
        augment_name: "Apex Inventor",
        item_key: "eclipse",
        reason_pl: "Apex Inventor skraca CD tarcz i obrażeń %HP z Zaćmienia!",
        priority: 90,
        allowed_roles: Some(&["AD", "Hybrid"]),
    },
    QuestItemRule {
        augment_name: "Apex Inventor",
        item_key: "sterak_s_gage",
        reason_pl: "Apex Inventor mocno skraca CD tarczy Linii Życia!",
        priority: 87,
        allowed_roles: Some(&["AD"]),
    },
    QuestItemRule {
        augment_name: "Apex Inventor",
        item_key: "redemption",
        reason_pl: "Apex Inventor drastycznie skraca CD obszarowego leczenia Odkupienia!",
        priority: 92,
        allowed_roles: Some(&["Enchanter"]),
    },
    QuestItemRule {
        augment_name: "Apex Inventor",
        item_key: "locket_of_the_iron_solari",
        reason_pl: "Apex Inventor skraca CD drużynowej tarczy Naszyjnika Solari!",
        priority: 90,
        allowed_roles: Some(&["Enchanter"]),
    },
    QuestItemRule {
        augment_name: "Apex Inventor",
        item_key: "mikael_s_blessing",
        reason_pl: "Apex Inventor skraca CD oczyszczenia i leczenia Błogosławieństwa Mikaela!",
        priority: 88,
        allowed_roles: Some(&["Enchanter"]),
    },
];

/// Exposes all configured `(augment_name, item_key)` pairs for catalog integrity regression tests.
#[cfg(test)]
pub fn quest_item_rule_pairs() -> Vec<(&'static str, &'static str)> {
    QUEST_ITEM_RULES
        .iter()
        .map(|r| (r.augment_name, r.item_key))
        .collect()
}

fn role_matches(allowed: Option<&[&str]>, damage_type: &str) -> bool {
    match allowed {
        None => true,
        Some(roles) => {
            if damage_type.is_empty() {
                return true;
            }
            roles.iter().any(|r| r.eq_ignore_ascii_case(damage_type))
        }
    }
}

/// Resolves mandatory or high-priority item adaptations based on picked augments and damage type.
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

        for rule in QUEST_ITEM_RULES {
            if aug.name.eq_ignore_ascii_case(rule.augment_name)
                && role_matches(rule.allowed_roles, damage_type)
                && seen_keys.insert(rule.item_key.to_string())
            {
                out.push(AdaptedItemRecRs {
                    item_key: rule.item_key.to_string(),
                    augment_id: aug.id.clone(),
                    augment_name_pl: aug_disp.clone(),
                    reason_pl: rule.reason_pl.to_string(),
                    priority: rule.priority,
                });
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

/// Computes counter-item recommendations against live enemy champions + items in native Rust.
/// Shares `summarize_enemy_builds` with `live_context.rs` so 22xxxx/44xxxx Mayhem IDs and
/// duplicate enemy items (e.g. 3x Bloodthirster) are counted accurately!
pub fn get_counter_recommendations_rs(
    enemy_ids: &[String],
    damage_type: &str,
    enemy_item_ids: &[u32],
) -> Vec<CounterRecRs> {
    let ds = get_dataset();
    let enemy_builds = summarize_enemy_builds(enemy_item_ids, ds);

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

    let live_heal = enemy_builds.heal_items as usize;
    let live_tank = enemy_builds.hp_tank_items as usize;
    let live_shield = enemy_builds.shield_items as usize;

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
            _ => vec![
                "lord_dominik_s_regards".into(),
                "blade_of_the_ruined_king".into(),
                "black_cleaver".into(),
            ],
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
