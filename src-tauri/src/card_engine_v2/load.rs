//! One-time `OnceLock` loader for `src-tauri/data_v2/*.json` with Polish-diacritic-preserving OCR aliases.

use super::types::{AugmentV2, AugmentsV2File, ChampionsV2File, EngineDataV2, ItemsV2File};
use std::collections::HashMap;
use std::sync::OnceLock;

const ITEMS_V2_JSON: &str = include_str!("../../data_v2/items_v2.json");
const CHAMPIONS_V2_JSON: &str = include_str!("../../data_v2/champions_v2.json");
const AUGMENTS_V2_JSON: &str = include_str!("../../data_v2/augments_v2.json");

static ENGINE_DATA_V2: OnceLock<EngineDataV2> = OnceLock::new();

/// ASCII-folds Polish diacritics (`ą ć ę ł ń ó ś ź ż`) so OCR outputs that drop diacritics
/// (e.g. `"Bulka z Serem"`, `"Brylantowa Rekawica"`) still resolve cleanly via `resolve_augment_id_v2`.
pub fn fold_pl_ascii(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut prev_space = true;
    for ch in raw.chars() {
        let mapped = match ch {
            'ą' | 'Ą' => 'a',
            'ć' | 'Ć' => 'c',
            'ę' | 'Ę' => 'e',
            'ł' | 'Ł' => 'l',
            'ń' | 'Ń' => 'n',
            'ó' | 'Ó' => 'o',
            'ś' | 'Ś' => 's',
            'ź' | 'Ź' | 'ż' | 'Ż' => 'z',
            c => c.to_ascii_lowercase(),
        };
        if mapped.is_ascii_alphanumeric() {
            out.push(mapped);
            prev_space = false;
        } else if !prev_space {
            out.push(' ');
            prev_space = true;
        }
    }
    out.trim().to_string()
}

/// Normalizes a card name or OCR alias while **preserving** Polish diacritics
/// (`ą ć ę ł ń ó ś ź ż`): lowercases UTF-8, replaces punctuation with spaces, collapses whitespace.
pub fn normalize_pl_key(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut prev_space = true;
    for ch in raw.chars() {
        if ch.is_alphanumeric() {
            for lc in ch.to_lowercase() {
                out.push(lc);
            }
            prev_space = false;
        } else if !prev_space {
            out.push(' ');
            prev_space = true;
        }
    }
    out.trim().to_string()
}

const ALLOWED_GRANTS_KEYS: &[&str] = &[
    "abilityDmgAmpPct", "adAmpPct", "adaptiveAmpPct", "ahFlat", "allyHealShieldAmpPct",
    "apMax", "apMin", "apToAhPct", "armorFlat", "armorPenPct", "bonusArmorAmpPct",
    "bonusHpAmpPct", "bonusMrAmpPct", "castRefundOtherCooldownPct", "critDefendCapPct",
    "critDefendReductionPct", "critPct", "critPctPer100Ap", "dashBlinkAhFlat", "dmgDealtPct",
    "dotItemCritDmgPct", "flashCharges", "goldFlat", "healShieldAmpPct", "healShieldCritAmpPct",
    "healShieldPowerPct", "hpFlat", "magicPenPct", "maxBonusDmgPct", "mrFlat", "msFlat",
    "msPct", "permanentStackAmpPct", "petStatAmpPct", "recastBonusDmgPct", "sealsUltimate",
    "sizeAmpPct", "sizePct", "slotAbilityHaste", "slowResistPct", "souls", "specialSpec",
    "spellCritDmgPct", "spinAhFlat", "spinDmgAmpPct", "spinUltDmgAmpPct", "tenacityPct",
    "ultCritDmgPct", "ultRecastCharges",
];

const ALLOWED_CONVERTER_BONUS_KEYS: &[&str] = &[
    "adAmpPct", "adFlat", "apAmpPct", "bonusAdPct", "critDmgPct", "lethalityFlatMax",
    "lethalityFlatMin", "onHitMagicMax", "onHitMagicMin", "totalCdrPct",
];

const ALLOWED_REQUIRE_TOKENS: &[&str] = &[
    "aaEmpower", "allyHealShield", "blink", "channel", "dash", "ground", "groupHugEligible",
    "immobilize", "knockback", "mana", "minion", "permanentStacks", "ranged", "selfHealShield",
    "shieldSkill", "slow", "spin", "stealth", "terrain",
];

const ALLOWED_SCALE_TOKENS: &[&str] = &[
    "ad", "adaptive", "ah", "ap", "armor", "as", "crit", "economy", "healShield", "hp",
    "lethality", "level", "mana", "moveSpeed", "mr", "permanentStacks",
];

/// Strictly validates dynamic JSON maps/tokens on an `AugmentV2` (`AUD-39`).
pub fn validate_augment_v2_fields(id: &str, aug: &AugmentV2) -> Result<(), String> {
    for k in aug.grants.keys() {
        if !ALLOWED_GRANTS_KEYS.contains(&k.as_str()) {
            return Err(format!("Augment '{id}' has unknown grants key '{k}'"));
        }
    }
    if let Some(conv) = &aug.converter {
        for k in conv.bonus.keys() {
            if !ALLOWED_CONVERTER_BONUS_KEYS.contains(&k.as_str()) {
                return Err(format!("Augment '{id}' has unknown converter.bonus key '{k}'"));
            }
        }
    }
    for tok in aug.requires.all_of.iter().chain(aug.requires.any_of.iter()) {
        if !ALLOWED_REQUIRE_TOKENS.contains(&tok.as_str()) {
            return Err(format!("Augment '{id}' has unknown requires token '{tok}'"));
        }
    }
    if let Some(ep) = &aug.eval_profile {
        for tok in &ep.scales_with {
            if !ALLOWED_SCALE_TOKENS.contains(&tok.as_str()) {
                return Err(format!("Augment '{id}' has unknown evalProfile.scalesWith token '{tok}'"));
            }
        }
    }
    Ok(())
}

/// Parses and validates all 3 `data_v2/*.json` catalogs into an `EngineDataV2`.
pub fn load_engine_data_v2() -> Result<EngineDataV2, String> {
    let items_file: ItemsV2File =
        serde_json::from_str(ITEMS_V2_JSON).map_err(|e| format!("items_v2.json: {e}"))?;
    let champs_file: ChampionsV2File =
        serde_json::from_str(CHAMPIONS_V2_JSON).map_err(|e| format!("champions_v2.json: {e}"))?;
    let augs_file: AugmentsV2File =
        serde_json::from_str(AUGMENTS_V2_JSON).map_err(|e| format!("augments_v2.json: {e}"))?;

    let mut name_pl_to_id = HashMap::with_capacity(augs_file.augments.len());
    let mut augment_alias_to_id = HashMap::with_capacity(augs_file.augments.len() * 3);

    for (id, aug) in &augs_file.augments {
        validate_augment_v2_fields(id, aug)?;
        let norm_pl = normalize_pl_key(&aug.name_pl);
        if norm_pl.is_empty() {
            return Err(format!("Empty normalized namePl for augment '{id}'"));
        }
        if let Some(prev) = name_pl_to_id.insert(norm_pl.clone(), id.clone()) {
            return Err(format!(
                "Duplicate normalized Polish name '{norm_pl}' shared by '{prev}' and '{id}'"
            ));
        }

        augment_alias_to_id.insert(normalize_pl_key(id), id.clone());
        augment_alias_to_id.insert(normalize_pl_key(&aug.name_en), id.clone());
        augment_alias_to_id.insert(norm_pl, id.clone());
        let ascii_pl = fold_pl_ascii(&aug.name_pl);
        if !ascii_pl.is_empty() {
            augment_alias_to_id
                .entry(ascii_pl)
                .or_insert_with(|| id.clone());
        }
        for alias in &aug.ocr_aliases {
            let norm = normalize_pl_key(alias);
            if !norm.is_empty() {
                augment_alias_to_id.entry(norm).or_insert_with(|| id.clone());
            }
            let ascii_alias = fold_pl_ascii(alias);
            if !ascii_alias.is_empty() {
                augment_alias_to_id
                    .entry(ascii_alias)
                    .or_insert_with(|| id.clone());
            }
        }
    }

    Ok(EngineDataV2 {
        ddragon_version: augs_file.ddragon_version,
        items: items_file.items,
        champions: champs_file.champions,
        augments: augs_file.augments,
        name_pl_to_id,
        augment_alias_to_id,
    })
}

/// Returns the process-wide cached `EngineDataV2` loaded once via `OnceLock`.
pub fn engine_data_v2() -> &'static EngineDataV2 {
    ENGINE_DATA_V2.get_or_init(|| {
        load_engine_data_v2().expect("data_v2/*.json must satisfy strict EngineDataV2 schema")
    })
}

/// Resolves an augment ID, English name, Polish name (with or without diacritics), or OCR alias.
pub fn resolve_augment_id_v2(raw: &str) -> Option<&'static str> {
    let data = engine_data_v2();
    let key = normalize_pl_key(raw);
    if !key.is_empty() {
        if let Some(id) = data.augment_alias_to_id.get(&key) {
            return Some(id.as_str());
        }
    }
    let ascii = fold_pl_ascii(raw);
    if !ascii.is_empty() {
        if let Some(id) = data.augment_alias_to_id.get(&ascii) {
            return Some(id.as_str());
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::super::types::{PickStatus, PublicPick, Tier};
    use super::*;

    #[test]
    fn loads_all_three_data_v2_catalogs_strictly() {
        let data = engine_data_v2();
        assert_eq!(data.ddragon_version, "16.24.1");
        assert_eq!(data.items.len(), 292);
        assert_eq!(data.champions.len(), 173);
        assert_eq!(data.augments.len(), 244);

        let active = data.augments.values().filter(|a| !a.retired).count();
        let retired = data.augments.values().filter(|a| a.retired).count();
        assert_eq!(active, 238);
        assert_eq!(retired, 6);
    }

    #[test]
    fn verifies_item_components_and_upgrade_targets_exist() {
        let data = engine_data_v2();
        for (item_id, item) in &data.items {
            for comp in &item.components {
                assert!(
                    data.items.contains_key(comp),
                    "Item '{item_id}' references missing component '{comp}'"
                );
            }
        }
        for (aug_id, aug) in &data.augments {
            for target in &aug.upgrade_target_item_ids {
                assert!(
                    data.items.contains_key(target),
                    "Augment '{aug_id}' upgrade target '{target}' missing from items_v2.json"
                );
            }
        }
    }

    #[test]
    fn polish_diacritics_map_uniquely_for_all_244_augments() {
        let data = engine_data_v2();
        assert_eq!(data.name_pl_to_id.len(), 244);

        assert_eq!(resolve_augment_id_v2("Mistyczny Strażnik"), Some("mystic_guard"));
        assert_eq!(resolve_augment_id_v2("Ładunkozaurus Rex"), Some("stackosaurus_rex"));
        assert_eq!(resolve_augment_id_v2("AD-AP-tacja"), Some("adapt"));
        assert_eq!(resolve_augment_id_v2("Eskapada"), Some("escapade"));
        assert_eq!(normalize_pl_key("Mistyczny Strażnik!"), "mistyczny strażnik");

        for (id, aug) in &data.augments {
            let norm = normalize_pl_key(&aug.name_pl);
            assert_eq!(
                data.name_pl_to_id.get(&norm).map(String::as_str),
                Some(id.as_str()),
                "Polish name '{}' did not resolve back to '{id}'",
                aug.name_pl
            );
        }
    }

    #[test]
    fn verifies_key_typed_fields_and_riot_clean_public_pick() {
        let data = engine_data_v2();
        let thresh = &data.champions["Thresh"];
        assert!(thresh.kit.passive_gives_armor);
        assert!(!thresh.kit.passive_gives_mr);
        assert!(data.champions["Ezreal"].base_stats.ad_per_level > 0.0);
        assert_eq!(data.champions["Senna"].base_stats.ad_per_level, 0.0);
        assert_eq!(data.items["443060"].stats.adaptive_force, 110.0);
        assert!(data.items["220008"].is_voucher_or_arena_only);

        let pick = PublicPick {
            card_id: "mystic_guard".to_string(),
            status: PickStatus::Scored,
            tier: Some(Tier::SPlus),
            score: Some(87),
            highlight: true,
        };
        let json = serde_json::to_string(&pick).unwrap();
        let lower = json.to_lowercase();
        for forbidden in ["winrate", "pickrate", "aramkit", "blitz"] {
            assert!(!lower.contains(forbidden), "Forbidden field leaked: {forbidden}");
        }
        assert!(json.contains("\"S+\""));
        assert!(json.contains("\"score\":87"));
    }

    #[test]
    fn strict_validator_rejects_unknown_grants_key_and_requires_token() {
        let data = engine_data_v2();
        let mut bad_grants = data.augments["mystic_guard"].clone();
        bad_grants
            .grants
            .insert("winRate".to_string(), serde_json::json!(55));
        assert!(validate_augment_v2_fields("mystic_guard", &bad_grants).is_err());

        let mut bad_req = data.augments["overflow"].clone();
        bad_req.requires.all_of = vec!["manna".to_string()];
        assert!(validate_augment_v2_fields("overflow", &bad_req).is_err());
    }
}
