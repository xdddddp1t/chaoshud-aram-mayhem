//! Live Match Context, Owned-Item & Enemy-Build Analyzer (`v0.70.0`).
//! Evaluates real-time stat conversion chains (e.g. Heal/Shield Power -> Sword of Blossoming Dawn
//! -> Attack Speed -> Purist - Caster -> Ability Haste), owned item synergies (without ever
//! penalizing full 6/6 slots, since players can sell items), and enemy live builds.

use super::dataset::{
    resolve_item_key_by_id, AugmentDef, BuildTemplateDef, ChampionDef, StaticDataset,
};
use serde::Deserialize;
use std::collections::HashSet;

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
#[allow(dead_code)]
pub struct LivePlayerStatsInput {
    #[serde(default)]
    pub current_gold: i64,
    #[serde(default)]
    pub ability_haste: i32,
    #[serde(default)]
    pub crit_chance: i32,
    #[serde(default)]
    pub attack_speed_x100: i32,
    #[serde(default)]
    pub ability_power: i32,
    #[serde(default)]
    pub attack_damage: i32,
    #[serde(default)]
    pub armor: i32,
    #[serde(default)]
    pub magic_resist: i32,
    #[serde(default)]
    pub max_health: i32,
    #[serde(default)]
    pub heal_shield_power: i32,
    #[serde(default)]
    pub move_speed: i32,
    #[serde(default)]
    pub level: u8,
}

#[derive(Debug, Clone, Default)]
pub struct EnemyBuildSummary {
    pub hp_tank_items: u32,
    pub armor_items: u32,
    pub mr_items: u32,
    pub heal_items: u32,
    pub shield_items: u32,
    pub ap_items: u32,
    pub ad_items: u32,
}

#[derive(Debug, Clone, Default)]
pub struct LiveContextEval {
    pub delta: i32,
    pub reason_pl: Option<String>,
}

const APEX_CD_ITEMS: &[&str] = &[
    "heartsteel",
    "unending_despair",
    "winter_s_approach",
    "fimbulwinter",
    "zhonya_s_hourglass",
    "archangel_s_staff",
    "seraph_s_embrace",
    "banshee_s_veil",
    "luden_s_echo",
    "stormsurge",
    "lich_bane",
    "trinity_force",
    "iceborn_gauntlet",
    "sundered_sky",
    "eclipse",
    "sterak_s_gage",
    "maw_of_malmortius",
    "immortal_shieldbow",
    "redemption",
    "locket_of_the_iron_solari",
    "mikael_s_blessing",
    "moonstone_renewer",
    "guardian_angel",
    "edge_of_night",
    "hextech_rocketbelt",
    "voltaic_cyclosword",
    "profane_hydra",
    "ravenous_hydra",
    "stridebreaker",
    "titanic_hydra",
];

const ITEM_PROC_DOT_KEYS: &[&str] = &[
    "liandry_s_torment",
    "blackfire_torch",
    "malignance",
    "sunfire_aegis",
    "hollow_radiance",
    "unending_despair",
    "blade_of_the_ruined_king",
    "kraken_slayer",
    "lich_bane",
    "trinity_force",
    "stormsurge",
    "luden_s_echo",
    "heartsteel",
    "eclipse",
    "sundered_sky",
    "titanic_hydra",
    "ravenous_hydra",
    "profane_hydra",
];

const MANA_ITEM_KEYS: &[&str] = &[
    "archangel_s_staff",
    "seraph_s_embrace",
    "rod_of_ages",
    "luden_s_echo",
    "blackfire_torch",
    "malignance",
    "winter_s_approach",
    "fimbulwinter",
    "frozen_heart",
    "manamune",
    "muramana",
    "essence_reaver",
];

const HEAL_SHIELD_ITEM_KEYS: &[&str] = &[
    "moonstone_renewer",
    "redemption",
    "dawncore",
    "ardent_censer",
    "staff_of_flowing_water",
    "mikael_s_blessing",
    "echoes_of_helia",
    "sword_of_blossoming_dawn",
];

const ENEMY_HP_TANK_KEYS: &[&str] = &[
    "heartsteel",
    "warmog_s_armor",
    "sunfire_aegis",
    "hollow_radiance",
    "unending_despair",
    "jak_sho_the_protean",
    "fimbulwinter",
    "winter_s_approach",
    "overlord_s_bloodmail",
    "atma_s_reckoning",
];

const ENEMY_ARMOR_KEYS: &[&str] = &[
    "thornmail",
    "frozen_heart",
    "randuin_s_omen",
    "sunfire_aegis",
    "unending_despair",
    "dead_man_s_plate",
    "iceborn_gauntlet",
    "jak_sho_the_protean",
    "plated_steelcaps",
    "zhonya_s_hourglass",
    "death_s_dance",
    "guardian_angel",
];

const ENEMY_MR_KEYS: &[&str] = &[
    "kaenic_rookern",
    "force_of_nature",
    "spirit_visage",
    "abyssal_mask",
    "hollow_radiance",
    "jak_sho_the_protean",
    "banshee_s_veil",
    "maw_of_malmortius",
    "wit_s_end",
    "mercury_s_treads",
];

const ENEMY_HEAL_KEYS: &[&str] = &[
    "sundered_sky",
    "bloodthirster",
    "blade_of_the_ruined_king",
    "ravenous_hydra",
    "riftmaker",
    "spirit_visage",
    "unending_despair",
    "moonstone_renewer",
    "redemption",
    "dawncore",
    "sword_of_blossoming_dawn",
    "death_s_dance",
];

const ENEMY_SHIELD_KEYS: &[&str] = &[
    "sterak_s_gage",
    "eclipse",
    "archangel_s_staff",
    "seraph_s_embrace",
    "immortal_shieldbow",
    "kaenic_rookern",
    "fimbulwinter",
    "winter_s_approach",
    "locket_of_the_iron_solari",
    "mikael_s_blessing",
    "maw_of_malmortius",
];

const ENEMY_AP_DMG_KEYS: &[&str] = &[
    "rabadon_s_deathcap",
    "luden_s_echo",
    "blackfire_torch",
    "malignance",
    "liandry_s_torment",
    "stormsurge",
    "shadowflame",
    "void_staff",
    "cryptbloom",
    "lich_bane",
    "nashor_s_tooth",
    "riftmaker",
    "cosmic_drive",
    "horizon_focus",
    "rod_of_ages",
    "zhonya_s_hourglass",
    "banshee_s_veil",
    "archangel_s_staff",
];

const ENEMY_AD_DMG_KEYS: &[&str] = &[
    "infinity_edge",
    "the_collector",
    "yun_tal_wildarrows",
    "lord_dominik_s_regards",
    "mortal_reminder",
    "blade_of_the_ruined_king",
    "kraken_slayer",
    "bloodthirster",
    "hubris",
    "youmuu_s_ghostblade",
    "opportunity",
    "axiom_arc",
    "serylda_s_grudge",
    "profane_hydra",
    "ravenous_hydra",
    "sundered_sky",
    "eclipse",
    "black_cleaver",
    "trinity_force",
    "spear_of_shojin",
    "death_s_dance",
];

/// Resolves player owned numeric item IDs into normalized `items.json` keys.
pub fn resolve_owned_item_keys<'a>(
    player_item_ids: &[u32],
    ds: &'a StaticDataset,
) -> HashSet<&'a str> {
    let mut keys = HashSet::with_capacity(player_item_ids.len());
    for &id in player_item_ids {
        if id == 0 || id == 2052 {
            continue;
        }
        if let Some(k) = resolve_item_key_by_id(ds, id) {
            keys.insert(k);
        }
    }
    keys
}

/// Summarizes what the enemy team is ACTUALLY building in the live match.
pub fn summarize_enemy_builds(enemy_item_ids: &[u32], ds: &StaticDataset) -> EnemyBuildSummary {
    let mut s = EnemyBuildSummary::default();
    for &id in enemy_item_ids {
        if id == 0 || id == 2052 {
            continue;
        }
        if let Some(k) = resolve_item_key_by_id(ds, id) {
            if ENEMY_HP_TANK_KEYS.contains(&k) {
                s.hp_tank_items += 1;
            }
            if ENEMY_ARMOR_KEYS.contains(&k) {
                s.armor_items += 1;
            }
            if ENEMY_MR_KEYS.contains(&k) {
                s.mr_items += 1;
            }
            if ENEMY_HEAL_KEYS.contains(&k) {
                s.heal_items += 1;
            }
            if ENEMY_SHIELD_KEYS.contains(&k) {
                s.shield_items += 1;
            }
            if ENEMY_AP_DMG_KEYS.contains(&k) {
                s.ap_items += 1;
            }
            if ENEMY_AD_DMG_KEYS.contains(&k) {
                s.ad_items += 1;
            }
        }
    }
    s
}

/// Exposes every item key referenced in `live_context.rs` lists so catalog integrity tests can verify
/// that 100% of them exist in the combined `items.json` + `mayhemItems22.json` catalog!
#[cfg(test)]
pub fn all_tracked_item_keys() -> Vec<&'static str> {
    let mut keys = Vec::new();
    for list in [
        APEX_CD_ITEMS,
        ITEM_PROC_DOT_KEYS,
        MANA_ITEM_KEYS,
        HEAL_SHIELD_ITEM_KEYS,
        ENEMY_HP_TANK_KEYS,
        ENEMY_ARMOR_KEYS,
        ENEMY_MR_KEYS,
        ENEMY_HEAL_KEYS,
        ENEMY_SHIELD_KEYS,
        ENEMY_AP_DMG_KEYS,
        ENEMY_AD_DMG_KEYS,
    ] {
        keys.extend_from_slice(list);
    }
    keys
}

/// Conservative minimum Heal & Shield Power floor contributed by owned items/cards,
/// guaranteeing strict monotonicity of `live_hs.max(floor_hs)` across `live_hs` in `0..=100`.
fn conservative_hs_floor(owned_keys: &HashSet<&str>, picked_ids: &HashSet<String>) -> i32 {
    let mut floor = 0i32;
    if owned_keys.contains("sword_of_blossoming_dawn") {
        floor += 12;
    }
    for key in [
        "redemption",
        "dawncore",
        "mikael_s_blessing",
        "ardent_censer",
        "staff_of_flowing_water",
    ] {
        if owned_keys.contains(key) {
            floor += 6;
        }
    }
    if picked_ids.contains("all_for_you") {
        floor += 30;
    }
    if picked_ids.contains("first_aid_kit") {
        floor += 20;
    }
    if picked_ids.contains("empyrean_promise") {
        floor += 15;
    }
    if picked_ids.contains("protein_shake") {
        floor += 25;
    }
    floor
}

/// Evaluates live stats, owned items, and shop bridge-item stat chains for `aug`.
/// NOTE: Owned item bonuses for `upgrade_*` cards are computed in ONE place (`scoring::compute_upgrade_fit`)
/// so owned upgrades are never double-counted, and full 6/6 slots are never penalized.
pub fn evaluate_live_context(
    aug: &AugmentDef,
    _champ: &ChampionDef,
    build: &BuildTemplateDef,
    picked_ids: &HashSet<String>,
    owned_keys: &HashSet<&str>,
    live_stats: Option<&LivePlayerStatsInput>,
    stage: u8,
) -> LiveContextEval {
    let id = aug.id.as_str();
    let mut delta = 0i32;
    let mut reason: Option<String> = None;

    let is_enchanter = build.damage_type.eq_ignore_ascii_case("Enchanter")
        || build.id.contains("enchanter");

    // 1. Purist - Caster (`AS -> 0.65 AH + 10% CDR cap break`) + Sword of Blossoming Dawn bridge!
    // Sword of Blossoming Dawn (4011): +1.2% AS per 1% Heal & Shield Power (+12% H&S + 15 AH on item).
    // Strictly monotonic in `live_stats.heal_shield_power` (0..=100) via `live_hs.max(floor_hs)`.
    if id == "purist_caster" {
        let owns_sword = owned_keys.contains("sword_of_blossoming_dawn");
        let hs_items_count = owned_keys
            .iter()
            .filter(|k| HEAL_SHIELD_ITEM_KEYS.contains(k))
            .count();
        let floor_hs = conservative_hs_floor(owned_keys, picked_ids);
        let live_hs = live_stats.map(|s| s.heal_shield_power.max(0)).unwrap_or(0);
        let est_hs = live_hs.max(floor_hs);

        if owns_sword {
            // Sword itself guarantees at least 12% H&S (`floor_hs >= 12`), so this branch is always monotonic!
            let bonus_as_pct = est_hs as f64 * 1.2;
            let gained_ah = (bonus_as_pct * 0.65).round() as i32;
            let boost = (gained_ah / 2).clamp(10, 20);
            delta += boost;
            reason = Some(format!(
                "Miecz Świtu ({}% lecz.) → ~+{} AH z Purysty!",
                est_hs, gained_ah
            ));
        } else if est_hs >= 15 || (is_enchanter && hs_items_count >= 1) {
            // Bridge item math: buying Sword of Blossoming Dawn adds +12% H&S itself!
            let total_hs = est_hs + 12;
            let bonus_as_pct = total_hs as f64 * 1.2;
            let gained_ah = (bonus_as_pct * 0.65).round() as i32;
            let boost = (gained_ah / 2).clamp(8, 17);
            delta += boost;
            reason = Some(format!(
                "Kup Miecz Świtu → ~+{} AH z Purysty (+10% cap CDR)!",
                gained_ah
            ));
        }

        if let Some(st) = live_stats {
            // High Ability Haste makes Purist's +10% CDR cap-break even stronger
            if st.ability_haste >= 110 {
                delta += 4;
            }
            // Note: `attack_speed_x100` from Riot Live Client Data API is TOTAL attacks/sec * 100
            // (mage/enchanter base AS at lvl 15 is ~85-95, so >= 135 means significant bonus AS!)
            if !owns_sword && st.attack_speed_x100 >= 135 && delta < 12 {
                delta += 6;
                if reason.is_none() {
                    reason = Some("Zamienia Twoją wysoką prędkość ataku w Haste".to_string());
                }
            }
        }
    }

    // 3. Owned cooldown items for Apex Inventor
    if id == "apex_inventor" {
        let cd_count = owned_keys
            .iter()
            .filter(|k| APEX_CD_ITEMS.contains(k))
            .count();
        if cd_count >= 3 {
            delta += 18;
            reason = Some(format!("Skraca CD {} posiadanych przedmiotów!", cd_count));
        } else if cd_count == 2 {
            delta += 13;
            reason = Some("Skraca CD 2 posiadanych przedmiotów!".to_string());
        } else if cd_count == 1 {
            delta += 7;
            reason = Some("Skraca CD posiadanego przedmiotu".to_string());
        }
    }

    // 4. Owned DoT / item-proc items for Vulnerability & Forged By The Master
    if id == "vulnerability" || id == "forged_by_the_master" {
        let proc_count = owned_keys
            .iter()
            .filter(|k| ITEM_PROC_DOT_KEYS.contains(k))
            .count();
        if proc_count >= 2 {
            delta += 12;
            reason = Some(format!(
                "Wzmacnia {} posiadane przedmioty DoT/proc!",
                proc_count
            ));
        } else if proc_count == 1 {
            delta += 6;
        }
    }

    // 5. Owned mana items for Mana-scaling cards
    if matches!(
        id,
        "mind_to_matter" | "overflow" | "no_mana_no_problem" | "blue_barrier"
    ) {
        let mana_count = owned_keys
            .iter()
            .filter(|k| MANA_ITEM_KEYS.contains(k))
            .count();
        if mana_count >= 2 {
            delta += 12;
            reason = Some("Skaluje się z Twoimi przedmiotami z maną".to_string());
        } else if mana_count == 1 {
            delta += 6;
        }
    }

    // 6. Quest items owned vs late stage
    if id == "quest_steel_your_heart" {
        if owned_keys.contains("heartsteel") {
            delta += 14;
            reason = Some("Masz już Stalowe Serce — potroi stacki!".to_string());
        } else if stage >= 4 {
            delta -= 10;
        }
    } else if id == "quest_wooglet_s_witchcap" {
        let has_rab = owned_keys.contains("rabadon_s_deathcap");
        let has_zh = owned_keys.contains("zhonya_s_hourglass");
        if has_rab && has_zh {
            delta += 18;
            reason = Some("Masz już Rabadona i Zhonyę — gotowy Wooglet!".to_string());
        } else if has_rab || has_zh {
            delta += 9;
            reason = Some("Masz już składnik do Kapelusza Woogleta".to_string());
        }
    } else if id == "quest_icathia_s_fall"
        && (owned_keys.contains("sunfire_aegis") || owned_keys.contains("hollow_radiance"))
    {
        delta += 10;
        reason = Some("Masz już składnik Upadku Icathii".to_string());
    }

    // 7. Live stat-driven multipliers & converters
    if let Some(st) = live_stats {
        if id == "eureka" && st.ability_power >= 180 {
            let b = ((st.ability_power - 120) / 45).clamp(5, 14);
            delta += b;
            if reason.is_none() {
                reason = Some(format!(
                    "Twoje {} AP daje ogromne Ability Haste!",
                    st.ability_power
                ));
            }
        }
        if matches!(
            id,
            "adapt" | "no_mana_no_problem" | "hand_of_baron" | "mad_scientist"
        ) && st.ability_power >= 200
        {
            let b = ((st.ability_power - 150) / 60).clamp(4, 11);
            delta += b;
            if reason.is_none() {
                reason = Some(format!("Mnoży Twoje aktualne {} AP!", st.ability_power));
            }
        }
        if matches!(id, "escapade" | "draw_your_sword" | "blunt_force")
            && st.attack_damage >= 200
        {
            let b = ((st.attack_damage - 160) / 40).clamp(4, 10);
            delta += b;
        }
        if id == "protein_shake" && (st.armor + st.magic_resist) >= 220 {
            let b = (((st.armor + st.magic_resist) - 180) / 35).clamp(5, 14);
            delta += b;
            if reason.is_none() {
                reason = Some("Wysoki pancerz/MR → ogromna siła leczenia!".to_string());
            }
        }
        if matches!(
            id,
            "goliath" | "heavy_hitter" | "dawnbringer_s_resolve" | "final_form" | "escape_plan"
        ) && st.max_health >= 3200
        {
            let b = ((st.max_health - 2800) / 350).clamp(4, 11);
            delta += b;
            if reason.is_none() {
                reason = Some(format!("Skaluje się z Twoim {} HP!", st.max_health));
            }
        }
        if id == "tap_dancer" && st.move_speed >= 420 {
            delta += 6;
        }
        if id == "critical_healing" && st.crit_chance >= 40 {
            delta += 7;
            if reason.is_none() {
                reason = Some(format!("{}% kryta wzmacnia leczenie o +40%!", st.crit_chance));
            }
        }
    }

    LiveContextEval {
        delta: delta.clamp(-10, 22),
        reason_pl: reason,
    }
}
