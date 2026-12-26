use crate::league::find_league_install_dir;
use serde::{Deserialize, Serialize};
use std::fs;
use std::sync::atomic::{AtomicBool, Ordering};

static CLEANED_LEGACY_GLOBAL: AtomicBool = AtomicBool::new(false);

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RiotItemEntry {
    pub id: String,
    pub count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RiotItemBlock {
    #[serde(rename = "type")]
    pub block_type: String,
    #[serde(default)]
    pub hide_if_summoner_spell: String,
    #[serde(default)]
    pub show_if_summoner_spell: String,
    pub items: Vec<RiotItemEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NamedRiotItemSet {
    pub title: String,
    pub blocks: Vec<RiotItemBlock>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RiotItemSetFile {
    title: String,
    #[serde(rename = "type")]
    set_type: String,
    map: String,
    mode: String,
    priority: bool,
    sortrank: i32,
    blocks: Vec<RiotItemBlock>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportItemSetResult {
    pub ok: bool,
    pub path: Option<String>,
    pub count: usize,
    pub error: Option<String>,
}

fn sanitize_champion_folder(champion_id: &str) -> String {
    champion_id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect()
}

/// Remove any legacy `!mayhem-N.json` sets from `Config/Global/Recommended` left by <= v3.7
/// so old global builds stop leaking into every champion. Never touches user's own sets!
fn cleanup_legacy_global_sets(install_dir: &std::path::Path) {
    if CLEANED_LEGACY_GLOBAL.swap(true, Ordering::SeqCst) {
        return;
    }
    let global_rec = install_dir
        .join("Config")
        .join("Global")
        .join("Recommended");
    if global_rec.exists() {
        for idx in 0..8 {
            let legacy = global_rec.join(format!("!mayhem-{}.json", idx));
            if legacy.exists() {
                let _ = fs::remove_file(legacy);
            }
        }
    }
}

/// Writes ALL popular builds for a specific champion into Riot's per-champion directory:
/// `Config/Champions/<ChampionId>/Recommended/!mayhem-{idx}.json` (without `priority: true`,
/// never overwriting user-created sets or leaking onto other champions!).
pub fn export_item_sets_to_lol(
    champion_id: String,
    sets: Vec<NamedRiotItemSet>,
) -> ExportItemSetResult {
    let clean_champ = sanitize_champion_folder(&champion_id);
    if clean_champ.is_empty() {
        return ExportItemSetResult {
            ok: false,
            path: None,
            count: 0,
            error: Some("Brak prawidłowego ID bohatera do eksportu zestawów".to_string()),
        };
    }

    let install_dir = match find_league_install_dir() {
        Some(d) => d,
        None => {
            return ExportItemSetResult {
                ok: false,
                path: None,
                count: 0,
                error: Some(
                    "Nie znaleziono folderu League of Legends (możesz podać ścieżkę w Opcjach)"
                        .to_string(),
                ),
            };
        }
    };

    cleanup_legacy_global_sets(&install_dir);

    let rec_dir = install_dir
        .join("Config")
        .join("Champions")
        .join(&clean_champ)
        .join("Recommended");

    if let Err(e) = fs::create_dir_all(&rec_dir) {
        return ExportItemSetResult {
            ok: false,
            path: None,
            count: 0,
            error: Some(format!("Nie udało się utworzyć folderu Recommended: {}", e)),
        };
    }

    let mut written = 0usize;
    let mut first_path: Option<String> = None;

    for (idx, s) in sets.iter().take(6).enumerate() {
        let payload = RiotItemSetFile {
            title: s.title.clone(),
            set_type: "custom".to_string(),
            map: "any".to_string(),
            mode: "any".to_string(),
            priority: false,
            sortrank: idx as i32,
            blocks: s.blocks.clone(),
        };
        let file_path = rec_dir.join(format!("!mayhem-{}.json", idx));
        if let Ok(json_str) = serde_json::to_string(&payload) {
            if fs::write(&file_path, json_str).is_ok() {
                if first_path.is_none() {
                    first_path = Some(file_path.to_string_lossy().to_string());
                }
                written += 1;
            }
        }
    }

    // Clean up only our own stale `!mayhem-N.json` files inside this champion's folder
    for stale_idx in written..8 {
        let stale_path = rec_dir.join(format!("!mayhem-{}.json", stale_idx));
        if stale_path.exists() {
            let _ = fs::remove_file(stale_path);
        }
    }

    if written > 0 {
        ExportItemSetResult {
            ok: true,
            path: first_path,
            count: written,
            error: None,
        }
    } else {
        ExportItemSetResult {
            ok: false,
            path: None,
            count: 0,
            error: Some("Nie udało się zapisać zestawów przedmiotów".to_string()),
        }
    }
}

pub fn export_item_set_to_lol(
    champion_id: String,
    title: String,
    blocks: Vec<RiotItemBlock>,
) -> ExportItemSetResult {
    export_item_sets_to_lol(champion_id, vec![NamedRiotItemSet { title, blocks }])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_sanitize_champion_folder() {
        assert_eq!(sanitize_champion_folder("MonkeyKing"), "MonkeyKing");
        assert_eq!(sanitize_champion_folder("../Evil/AurelionSol"), "EvilAurelionSol");
        assert_eq!(sanitize_champion_folder("KSante"), "KSante");
    }
}
