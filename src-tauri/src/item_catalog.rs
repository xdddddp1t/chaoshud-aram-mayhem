//! Native Rust Item Catalog & Multi-Category Classifier (`v0.60.0`).

use serde::Deserialize;
use std::collections::HashSet;

pub const TIER2_BOOTS_IDS: &[u32] = &[3006, 3009, 3020, 3047, 3111, 3158, 3010, 3013];

const ARMOR_KEYS: &[&str] = &[
    "thornmail", "randuin_s_omen", "frozen_heart", "sunfire_aegis", "unending_despair",
    "dead_man_s_plate", "iceborn_gauntlet", "jak_sho_the_protean", "zhonya_s_hourglass",
    "guardian_angel", "death_s_dance", "plated_steelcaps", "armored_advance",
    "locket_of_the_iron_solari", "knight_s_vow", "zeke_s_convergence", "trailblazer",
    "warden_s_mail", "bramble_vest", "chain_vest", "cloth_armor", "seeker_s_armguard", "glacial_buckler",
];

const MR_KEYS: &[&str] = &[
    "force_of_nature", "kaenic_rookern", "spirit_visage", "abyssal_mask", "hollow_radiance",
    "jak_sho_the_protean", "banshee_s_veil", "maw_of_malmortius", "wit_s_end", "mercurial_scimitar",
    "mercury_s_treads", "chainlaced_crushers", "locket_of_the_iron_solari", "mikael_s_blessing",
    "verdant_barrier", "hexdrinker", "negatron_cloak", "spectre_s_cowl", "null_magic_mantle",
];

const CRIT_KEYS: &[&str] = &[
    "infinity_edge", "yun_tal_wildarrows", "the_collector", "lord_dominik_s_regards",
    "mortal_reminder", "phantom_dancer", "rapid_firecannon", "runaan_s_hurricane",
    "navori_flickerblade", "essence_reaver", "immortal_shieldbow", "shadowflame",
    "noonquiver", "zeal", "cloak_of_agility", "hexoptics_c44",
];

const PEN_LETHALITY_KEYS: &[&str] = &[
    "hubris", "youmuu_s_ghostblade", "opportunity", "axiom_arc", "profane_hydra",
    "edge_of_night", "serpent_s_fang", "serylda_s_grudge", "voltaic_cyclosword",
    "umbral_glaive", "the_collector", "void_staff", "cryptbloom", "bloodletter_s_curse",
    "shadowflame", "stormsurge", "lord_dominik_s_regards", "mortal_reminder",
    "black_cleaver", "terminus", "sorcerer_s_shoes", "serrated_dirk", "last_whisper",
    "blighting_jewel", "the_brutalizer",
];

const ANTI_HEAL_KEYS: &[&str] = &[
    "morellonomicon", "mortal_reminder", "chempunk_chainsword", "thornmail",
    "oblivion_orb", "executioner_s_calling", "bramble_vest",
];

const HEAL_VAMP_KEYS: &[&str] = &[
    "bloodthirster", "blade_of_the_ruined_king", "ravenous_hydra", "sundered_sky",
    "death_s_dance", "riftmaker", "hextech_gunblade", "immortal_shieldbow",
    "mercurial_scimitar", "spirit_visage", "warmog_s_armor", "unending_despair",
    "moonstone_renewer", "echoes_of_helia", "redemption", "dawncore", "mikael_s_blessing",
    "endless_hunger", "vampiric_scepter", "knight_s_vow",
];

const SHIELD_SUPP_KEYS: &[&str] = &[
    "moonstone_renewer", "echoes_of_helia", "dawncore", "ardent_censer",
    "staff_of_flowing_water", "redemption", "mikael_s_blessing", "locket_of_the_iron_solari",
    "shurelya_s_battlesong", "imperial_mandate", "knight_s_vow", "zeke_s_convergence",
    "sterak_s_gage", "eclipse", "archangel_s_staff", "seraph_s_embrace",
    "fimbulwinter", "winter_s_approach", "immortal_shieldbow", "kaenic_rookern",
    "maw_of_malmortius", "bandleglass_mirror", "forbidden_idol",
];

const AS_ONHIT_KEYS: &[&str] = &[
    "blade_of_the_ruined_king", "guinsoo_s_rageblade", "kraken_slayer", "terminus",
    "wit_s_end", "nashor_s_tooth", "runaan_s_hurricane", "phantom_dancer",
    "rapid_firecannon", "navori_flickerblade", "yun_tal_wildarrows", "trinity_force",
    "stridebreaker", "experimental_hexplate", "berserker_s_greaves", "recurve_bow",
    "hearthbound_axe", "zeal", "dagger",
];

const HP_TANK_KEYS: &[&str] = &[
    "heartsteel", "warmog_s_armor", "sunfire_aegis", "hollow_radiance", "unending_despair",
    "jak_sho_the_protean", "thornmail", "randuin_s_omen", "spirit_visage", "kaenic_rookern",
    "force_of_nature", "dead_man_s_plate", "abyssal_mask", "iceborn_gauntlet",
    "winter_s_approach", "fimbulwinter", "rod_of_ages", "liandry_s_torment",
    "rylai_s_crystal_scepter", "riftmaker", "cosmic_drive", "bloodletter_s_curse",
    "black_cleaver", "sundered_sky", "sterak_s_gage", "titanic_hydra", "stridebreaker",
    "trinity_force", "spear_of_shojin", "overlord_s_bloodmail", "experimental_hexplate",
    "hullbreaker", "chempunk_chainsword", "phage", "bami_s_cinder", "haunting_guise",
    "catalyst_of_aeons", "giant_s_belt", "kindlegem", "ruby_crystal",
];

const HASTE_KEYS: &[&str] = &[
    "blackfire_torch", "malignance", "luden_s_echo", "cosmic_drive", "horizon_focus",
    "cryptbloom", "archangel_s_staff", "zhonya_s_hourglass", "banshee_s_veil",
    "riftmaker", "morellonomicon", "bloodletter_s_curse", "black_cleaver", "spear_of_shojin",
    "sundered_sky", "death_s_dance", "trinity_force", "eclipse", "ravenous_hydra",
    "profane_hydra", "axiom_arc", "hubris", "serylda_s_grudge", "chempunk_chainsword",
    "maw_of_malmortius", "essence_reaver", "navori_flickerblade", "frozen_heart",
    "iceborn_gauntlet", "spirit_visage", "unending_despair", "abyssal_mask",
    "ionian_boots_of_lucidity", "moonstone_renewer", "echoes_of_helia", "redemption",
    "shurelya_s_battlesong", "imperial_mandate", "mikael_s_blessing", "lost_chapter",
    "fiendish_codex", "caulfield_s_warhammer", "kindlegem", "bandleglass_mirror",
];

const MANA_KEYS: &[&str] = &[
    "luden_s_echo", "blackfire_torch", "malignance", "archangel_s_staff", "seraph_s_embrace",
    "rod_of_ages", "muramana", "manamune", "fimbulwinter", "winter_s_approach",
    "frozen_heart", "essence_reaver", "lost_chapter", "tear_of_the_goddess",
    "catalyst_of_aeons", "sapphire_crystal", "glacial_buckler", "sheen",
];

const BURN_KEYS: &[&str] = &[
    "liandry_s_torment", "blackfire_torch", "malignance", "sunfire_aegis",
    "hollow_radiance", "bami_s_cinder", "fated_ashes",
];

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemClassifyInput {
    pub key: String,
    #[serde(default)]
    pub id: u32,
    #[serde(default)]
    pub gold: u32,
    #[serde(default)]
    pub mechanic_tags: Vec<String>,
}

/// Classifies an item into accurate multi-category tags for Items Catalog & Build Editor.
pub fn classify_item_rs(item: &ItemClassifyInput) -> Vec<String> {
    let k = item.key.as_str();
    let mtags: HashSet<String> = item
        .mechanic_tags
        .iter()
        .map(|t| t.to_ascii_lowercase())
        .collect();
    let mut cats: Vec<&'static str> = Vec::with_capacity(6);
    let mut add = |c: &'static str| {
        if !cats.contains(&c) {
            cats.push(c);
        }
    };

    let is_boot = TIER2_BOOTS_IDS.contains(&item.id)
        || item.id == 1001
        || k.contains("boots")
        || k.contains("greaves")
        || k.contains("shoes")
        || k.contains("treads")
        || k.contains("steelcaps");
    if is_boot {
        add("boots");
    }
    if !is_boot && item.gold > 0 && item.gold <= 1400 && !k.starts_with("guardian_s_") {
        add("components");
    }
    if mtags.contains("ap_amp") || mtags.contains("burn_dot") || mtags.contains("ad_to_ap") {
        add("ap");
    }
    if (mtags.contains("ad_amp") || mtags.contains("ad_to_ap") || CRIT_KEYS.contains(&k))
        && k != "shadowflame"
    {
        add("ad");
    }
    if CRIT_KEYS.contains(&k) || mtags.contains("crit_spell") {
        add("crit");
    }
    if AS_ONHIT_KEYS.contains(&k) || mtags.contains("on_hit") || mtags.contains("attack_speed_convert") {
        add("as_onhit");
    }
    if PEN_LETHALITY_KEYS.contains(&k) {
        add("pen_lethality");
    }
    if BURN_KEYS.contains(&k) || mtags.contains("burn_dot") || mtags.contains("tank_burn") {
        add("burn");
    }
    if HP_TANK_KEYS.contains(&k) || mtags.contains("hp_stack") || mtags.contains("tank_burn") {
        add("hp");
    }
    if ARMOR_KEYS.contains(&k) {
        add("armor");
    }
    if MR_KEYS.contains(&k) {
        add("mr");
    }
    if HASTE_KEYS.contains(&k) || mtags.contains("ability_haste") {
        add("haste");
    }
    if MANA_KEYS.contains(&k) || mtags.contains("mana_scaling") {
        add("mana");
    }
    if HEAL_VAMP_KEYS.contains(&k) || mtags.contains("shield_heal_amp") {
        add("heal_vamp");
    }
    if ANTI_HEAL_KEYS.contains(&k) {
        add("anti_heal");
    }
    if SHIELD_SUPP_KEYS.contains(&k) {
        add("shield_supp");
    }
    if mtags.contains("move_speed") || is_boot {
        add("ms");
    }

    cats.into_iter().map(String::from).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_item_classifier_categories() {
        let liandry = classify_item_rs(&ItemClassifyInput {
            key: "liandry_s_torment".into(),
            id: 6653,
            gold: 3000,
            mechanic_tags: vec!["ap_amp".into(), "burn_dot".into()],
        });
        assert!(liandry.contains(&"ap".to_string()));
        assert!(liandry.contains(&"burn".to_string()));
        assert!(liandry.contains(&"hp".to_string()));

        let boots = classify_item_rs(&ItemClassifyInput {
            key: "sorcerer_s_shoes".into(),
            id: 3020,
            gold: 1100,
            mechanic_tags: vec![],
        });
        assert!(boots.contains(&"boots".to_string()));
        assert!(boots.contains(&"pen_lethality".to_string()));
    }
}
