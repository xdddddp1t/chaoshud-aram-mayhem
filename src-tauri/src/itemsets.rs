use crate::league::find_league_install_dir;
use serde::{Deserialize, Serialize};
use std::fs;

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
    champion_key: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportItemSetResult {
    pub ok: bool,
    pub path: Option<String>,
    pub count: usize,
    pub error: Option<String>,
}

/// Writes ALL popular builds for the champion as separate selectable Riot Item Sets
/// (`!mayhem-0.json`, `!mayhem-1.json`, `!mayhem-2.json`...) into LoL Shop -> "ZESTAWY"!
pub fn export_item_sets_to_lol(sets: Vec<NamedRiotItemSet>) -> ExportItemSetResult {
    let install_dir = match find_league_install_dir() {
        Some(d) => d,
        None => {
            return ExportItemSetResult {
                ok: false,
                path: None,
                count: 0,
                error: Some("Nie znaleziono folderu League of Legends".to_string()),
            };
        }
    };

    let rec_dir = install_dir
        .join("Config")
        .join("Global")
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
            priority: idx == 0,
            sortrank: idx as i32,
            blocks: s.blocks.clone(),
            champion_key: String::new(),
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

    // Clean up any leftover !mayhem-N.json files from a previous champion that had more build tabs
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

pub fn export_item_set_to_lol(title: String, blocks: Vec<RiotItemBlock>) -> ExportItemSetResult {
    export_item_sets_to_lol(vec![NamedRiotItemSet { title, blocks }])
}
