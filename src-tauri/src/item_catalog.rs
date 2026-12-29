//! Native Rust Item Catalog & Multi-Category Classifier (`v0.69.0`).
//! Strictly separates `lethality`, `armor_pen`, and `magic_pen`, and exposes
//! specialist categories including `ult_haste`, `lifesteal`, `omnivamp`,
//! `heal_shield`, `anti_shield`, `tenacity`, and `mayhem`.

use serde::Deserialize;
use std::collections::HashSet;

pub const TIER2_BOOTS_IDS: &[u32] = &[3006, 3009, 3020, 3047, 3111, 3158, 3010, 3013];

const AP_KEYS: &[&str] = &[
    "rabadon_s_deathcap", "shadowflame", "stormsurge", "luden_s_echo", "void_staff",
    "cryptbloom", "zhonya_s_hourglass", "banshee_s_veil", "lich_bane", "nashor_s_tooth",
    "horizon_focus", "cosmic_drive", "rylai_s_crystal_scepter", "riftmaker", "morellonomicon",
    "rod_of_ages", "archangel_s_staff", "hextech_rocketbelt", "hextech_gunblade",
    "blackfire_torch", "malignance", "liandry_s_torment", "bloodletter_s_curse",
    "perplexity", "rite_of_ruin", "sword_of_blossoming_dawn", "dusk_and_dawn", "actualizer",
    "lost_chapter", "fated_ashes", "haunting_guise", "needlessly_large_rod", "blasting_wand",
    "amplifying_tome", "fiendish_codex", "oblivion_orb",
];

const AD_KEYS: &[&str] = &[
    "hubris", "youmuu_s_ghostblade", "opportunity", "axiom_arc", "profane_hydra",
    "edge_of_night", "serpent_s_fang", "serylda_s_grudge", "voltaic_cyclosword",
    "umbral_glaive", "the_collector", "black_cleaver", "sundered_sky", "death_s_dance",
    "sterak_s_gage", "eclipse", "spear_of_shojin", "trinity_force", "ravenous_hydra",
    "titanic_hydra", "stridebreaker", "blade_of_the_ruined_king", "bloodthirster",
    "kraken_slayer", "terminus", "guardian_angel", "maw_of_malmortius", "mercurial_scimitar",
    "manamune", "muramana", "chempunk_chainsword", "hullbreaker", "experimental_hexplate",
    "overlord_s_bloodmail", "endless_hunger", "hextech_gunblade", "infinity_edge",
    "yun_tal_wildarrows", "lord_dominik_s_regards", "mortal_reminder", "essence_reaver",
    "immortal_shieldbow", "stormrazor", "serrated_dirk", "phage", "tiamat", "noonquiver",
    "b_f_sword", "pickaxe", "long_sword", "vampiric_scepter", "caulfield_s_warhammer",
    "lifeline", "spectral_cutlass", "the_brutalizer", "last_whisper", "executioner_s_calling",
];

const ARMOR_KEYS: &[&str] = &[
    "thornmail", "randuin_s_omen", "frozen_heart", "sunfire_aegis", "unending_despair",
    "dead_man_s_plate", "iceborn_gauntlet", "jak_sho_the_protean", "zhonya_s_hourglass",
    "guardian_angel", "death_s_dance", "plated_steelcaps", "armored_advance",
    "locket_of_the_iron_solari", "knight_s_vow", "zeke_s_convergence", "trailblazer",
    "warden_s_mail", "bramble_vest", "chain_vest", "cloth_armor", "seeker_s_armguard",
    "glacial_buckler", "bandlepipes",
];

const MR_KEYS: &[&str] = &[
    "force_of_nature", "kaenic_rookern", "spirit_visage", "abyssal_mask", "hollow_radiance",
    "jak_sho_the_protean", "banshee_s_veil", "maw_of_malmortius", "wit_s_end", "mercurial_scimitar",
    "mercury_s_treads", "chainlaced_crushers", "locket_of_the_iron_solari", "mikael_s_blessing",
    "verdant_barrier", "hexdrinker", "negatron_cloak", "spectre_s_cowl", "null_magic_mantle",
    "bandlepipes",
];

const CRIT_KEYS: &[&str] = &[
    "infinity_edge", "yun_tal_wildarrows", "the_collector", "lord_dominik_s_regards",
    "mortal_reminder", "phantom_dancer", "rapid_firecannon", "runaan_s_hurricane",
    "navori_flickerblade", "essence_reaver", "immortal_shieldbow", "shadowflame",
    "noonquiver", "zeal", "cloak_of_agility", "hexoptics_c44", "fiendhunter_bolts",
    "rite_of_ruin", "atma_s_reckoning", "stormrazor",
];

const LETHALITY_KEYS: &[&str] = &[
    "hubris", "youmuu_s_ghostblade", "opportunity", "axiom_arc", "profane_hydra",
    "edge_of_night", "serpent_s_fang", "voltaic_cyclosword", "umbral_glaive",
    "the_collector", "serrated_dirk", "the_brutalizer", "lifeline", "spectral_cutlass",
];

const ARMOR_PEN_KEYS: &[&str] = &[
    "lord_dominik_s_regards", "mortal_reminder", "serylda_s_grudge",
    "black_cleaver", "terminus", "last_whisper", "perplexity",
];

const MAGIC_PEN_KEYS: &[&str] = &[
    "stormsurge", "shadowflame", "void_staff", "cryptbloom", "bloodletter_s_curse",
    "sorcerer_s_shoes", "blighting_jewel", "terminus", "perplexity",
];

const ULT_HASTE_KEYS: &[&str] = &[
    "malignance", "experimental_hexplate", "fiendhunter_bolts", "axiom_arc",
];

const ANTI_HEAL_KEYS: &[&str] = &[
    "morellonomicon", "mortal_reminder", "chempunk_chainsword", "thornmail",
    "oblivion_orb", "executioner_s_calling", "bramble_vest",
];

const ANTI_SHIELD_KEYS: &[&str] = &["serpent_s_fang"];

const SHIELD_SUPP_KEYS: &[&str] = &[
    "moonstone_renewer", "echoes_of_helia", "dawncore", "ardent_censer",
    "staff_of_flowing_water", "redemption", "mikael_s_blessing", "locket_of_the_iron_solari",
    "shurelya_s_battlesong", "imperial_mandate", "knight_s_vow", "zeke_s_convergence",
    "sterak_s_gage", "eclipse", "archangel_s_staff", "seraph_s_embrace",
    "fimbulwinter", "winter_s_approach", "immortal_shieldbow", "kaenic_rookern",
    "maw_of_malmortius", "bandleglass_mirror", "forbidden_idol", "sword_of_blossoming_dawn",
    "whispering_circlet",
];

const AS_ONHIT_KEYS: &[&str] = &[
    "blade_of_the_ruined_king", "guinsoo_s_rageblade", "kraken_slayer", "terminus",
    "wit_s_end", "nashor_s_tooth", "runaan_s_hurricane", "phantom_dancer",
    "rapid_firecannon", "navori_flickerblade", "yun_tal_wildarrows", "trinity_force",
    "stridebreaker", "experimental_hexplate", "berserker_s_greaves", "recurve_bow",
    "hearthbound_axe", "zeal", "dagger", "fiendhunter_bolts", "dusk_and_dawn", "stormrazor",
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
    "sword_of_blossoming_dawn", "atma_s_reckoning", "dusk_and_dawn", "bandlepipes",
    "protoplasm_harness", "whispering_circlet",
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
    "sword_of_blossoming_dawn", "rite_of_ruin", "dusk_and_dawn", "bandlepipes",
    "protoplasm_harness", "actualizer",
];

const MANA_KEYS: &[&str] = &[
    "luden_s_echo", "blackfire_torch", "malignance", "archangel_s_staff", "seraph_s_embrace",
    "rod_of_ages", "muramana", "manamune", "fimbulwinter", "winter_s_approach",
    "frozen_heart", "essence_reaver", "lost_chapter", "tear_of_the_goddess",
    "catalyst_of_aeons", "sapphire_crystal", "glacial_buckler", "sheen",
    "whispering_circlet", "actualizer",
];

const BURN_KEYS: &[&str] = &[
    "liandry_s_torment", "blackfire_torch", "malignance", "sunfire_aegis",
    "hollow_radiance", "bami_s_cinder", "fated_ashes",
];

const MAYHEM_KEYS: &[&str] = &[
    "atma_s_reckoning", "rite_of_ruin", "sword_of_blossoming_dawn", "perplexity",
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
    let mut cats: Vec<&'static str> = Vec::with_capacity(8);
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

    let is_ap = AP_KEYS.contains(&k)
        || mtags.contains("ap_amp")
        || mtags.contains("burn_dot")
        || mtags.contains("ad_to_ap");
    let is_ad = (AD_KEYS.contains(&k) || mtags.contains("ad_amp") || mtags.contains("ad_to_ap"))
        && k != "shadowflame";

    if is_ap {
        add("ap");
    }
    if is_ad {
        add("ad");
    }
    if CRIT_KEYS.contains(&k) || mtags.contains("crit_spell") {
        add("crit");
    }
    if AS_ONHIT_KEYS.contains(&k)
        || mtags.contains("on_hit")
        || mtags.contains("attack_speed_convert")
    {
        add("as_onhit");
    }
    if (LETHALITY_KEYS.contains(&k) || mtags.contains("lethality")) && !(is_ap && !is_ad) {
        add("lethality");
    }
    if ARMOR_PEN_KEYS.contains(&k) {
        add("armor_pen");
    }
    if MAGIC_PEN_KEYS.contains(&k) || mtags.contains("magic_pen") {
        add("magic_pen");
    }
    if ULT_HASTE_KEYS.contains(&k) || mtags.contains("ult_haste") {
        add("ult_haste");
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
    if ANTI_HEAL_KEYS.contains(&k) || mtags.contains("anti_heal") {
        add("anti_heal");
    }
    if ANTI_SHIELD_KEYS.contains(&k) || mtags.contains("anti_shield") {
        add("anti_shield");
    }
    if SHIELD_SUPP_KEYS.contains(&k) || mtags.contains("shield_heal_amp") {
        add("shield_supp");
    }
    if MAYHEM_KEYS.contains(&k) {
        add("mayhem");
    }
    if mtags.contains("move_speed") || is_boot {
        add("ms");
    }

    cats.into_iter().map(String::from).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    #[derive(Deserialize)]
    struct ItemsFile {
        items: HashMap<String, ItemEntry>,
    }

    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct ItemEntry {
        id: String,
        key: String,
        #[serde(default)]
        gold: u32,
        #[serde(default)]
        mechanic_tags: Vec<String>,
        #[serde(default)]
        plain_desc: String,
    }

    #[test]
    fn test_item_classifier_splits_pen_and_lethality() {
        let stormsurge = classify_item_rs(&ItemClassifyInput {
            key: "stormsurge".into(),
            id: 4646,
            gold: 2800,
            mechanic_tags: vec!["ap_amp".into(), "magic_pen".into()],
        });
        assert!(stormsurge.contains(&"ap".to_string()));
        assert!(stormsurge.contains(&"magic_pen".to_string()));
        assert!(!stormsurge.contains(&"lethality".to_string()));
        assert!(!stormsurge.contains(&"armor_pen".to_string()));

        let boots = classify_item_rs(&ItemClassifyInput {
            key: "sorcerer_s_shoes".into(),
            id: 3020,
            gold: 1100,
            mechanic_tags: vec![],
        });
        assert!(boots.contains(&"boots".to_string()));
        assert!(boots.contains(&"magic_pen".to_string()));
        assert!(!boots.contains(&"lethality".to_string()));

        let ldr = classify_item_rs(&ItemClassifyInput {
            key: "lord_dominik_s_regards".into(),
            id: 3036,
            gold: 3000,
            mechanic_tags: vec!["ad_amp".into(), "crit_spell".into()],
        });
        assert!(ldr.contains(&"armor_pen".to_string()));
        assert!(!ldr.contains(&"lethality".to_string()));
        assert!(!ldr.contains(&"magic_pen".to_string()));

        for ult_key in ["malignance", "experimental_hexplate", "fiendhunter_bolts", "axiom_arc"] {
            let c = classify_item_rs(&ItemClassifyInput {
                key: ult_key.into(),
                id: 0,
                gold: 2800,
                mechanic_tags: vec![],
            });
            assert!(
                c.contains(&"ult_haste".to_string()),
                "{ult_key} must carry ult_haste"
            );
        }
    }

    #[test]
    fn test_items_json_integrity_zero_broken_descriptions_or_ap_lethality() {
        let raw = include_str!("../../src/data/items.json");
        let file: ItemsFile = serde_json::from_str(raw).expect("valid items.json");
        assert!(file.items.len() >= 170);

        for (k, it) in &file.items {
            let d = it.plain_desc.trim();
            assert!(d.len() >= 8, "item {k} description too short: {d:?}");
            assert!(!d.contains("zadaje pkt"), "item {k} missing damage number: {d}");
            assert!(!d.contains("o pkt."), "item {k} missing value: {d}");
            assert!(!d.contains('…'), "item {k} truncated: {d}");
            assert!(!d.contains('<') && !d.contains('>'), "item {k} has raw HTML: {d}");
            assert!(!d.contains("Biernie — Nawałnicę ·."), "stormsurge bug in {k}");
            assert!(!d.contains("(0 sek.)"), "zero cd bug in {k}");

            let cats = classify_item_rs(&ItemClassifyInput {
                key: it.key.clone(),
                id: it.id.parse().unwrap_or(0),
                gold: it.gold,
                mechanic_tags: it.mechanic_tags.clone(),
            });
            if cats.contains(&"ap".to_string()) && !cats.contains(&"ad".to_string()) {
                assert!(
                    !cats.contains(&"lethality".to_string()),
                    "pure AP item {k} must NEVER be classified as lethality"
                );
            }
        }
    }
}
