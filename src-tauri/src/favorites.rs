use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;

pub type FavoritesMap = HashMap<String, Vec<String>>;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FavoritesPayload {
    pub path: String,
    pub favorites: FavoritesMap,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigPayload {
    pub path: String,
    pub config: Value,
}

pub fn get_app_data_dir() -> PathBuf {
    let base = std::env::var("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from("."));
    let dir = base.join("MayhemOverlay");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn get_favorites_file_path() -> PathBuf {
    get_app_data_dir().join("champion_favorites.json")
}

pub fn get_config_file_path() -> PathBuf {
    get_app_data_dir().join("config.json")
}

pub fn get_match_session_file_path() -> PathBuf {
    get_app_data_dir().join("match_session.json")
}

pub fn read_match_session_from_disk() -> Value {
    let path = get_match_session_file_path();
    fs::read_to_string(&path)
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or(Value::Null)
}

pub fn save_match_session_to_disk(session: Value) -> bool {
    let path = get_match_session_file_path();
    if let Ok(pretty) = serde_json::to_string_pretty(&session) {
        return fs::write(&path, pretty).is_ok();
    }
    false
}

pub fn read_favorites_from_disk() -> FavoritesPayload {
    let path = get_favorites_file_path();
    let favorites: FavoritesMap = fs::read_to_string(&path)
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default();

    FavoritesPayload {
        path: path.to_string_lossy().to_string(),
        favorites,
    }
}

pub fn toggle_favorite_on_disk(champion_id: &str, augment_id: &str) -> FavoritesPayload {
    let path = get_favorites_file_path();
    let mut map = read_favorites_from_disk().favorites;

    let entry = map.entry(champion_id.to_string()).or_default();
    if let Some(pos) = entry.iter().position(|x| x == augment_id) {
        entry.remove(pos);
    } else {
        entry.push(augment_id.to_string());
    }
    if entry.is_empty() {
        map.remove(champion_id);
    }

    if let Ok(pretty) = serde_json::to_string_pretty(&map) {
        let _ = fs::write(&path, pretty);
    }

    FavoritesPayload {
        path: path.to_string_lossy().to_string(),
        favorites: map,
    }
}

pub fn read_config_from_disk() -> ConfigPayload {
    let path = get_config_file_path();
    let config: Value = fs::read_to_string(&path)
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_else(|| serde_json::json!({}));

    ConfigPayload {
        path: path.to_string_lossy().to_string(),
        config,
    }
}

pub fn save_config_to_disk(config: Value) -> ConfigPayload {
    let path = get_config_file_path();
    if let Ok(pretty) = serde_json::to_string_pretty(&config) {
        let _ = fs::write(&path, pretty);
    }
    ConfigPayload {
        path: path.to_string_lossy().to_string(),
        config,
    }
}

pub fn get_match_history_file_path() -> PathBuf {
    get_app_data_dir().join("match_history.json")
}

pub fn read_match_history_from_disk() -> Value {
    let path = get_match_history_file_path();
    fs::read_to_string(&path)
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_else(|| serde_json::json!([]))
}

pub fn save_match_history_to_disk(history: Value) -> bool {
    let path = get_match_history_file_path();
    if let Ok(pretty) = serde_json::to_string_pretty(&history) {
        return fs::write(&path, pretty).is_ok();
    }
    false
}

pub fn import_favorites_to_disk(favorites: FavoritesMap) -> FavoritesPayload {
    let path = get_favorites_file_path();
    if let Ok(pretty) = serde_json::to_string_pretty(&favorites) {
        let _ = fs::write(&path, pretty);
    }
    FavoritesPayload {
        path: path.to_string_lossy().to_string(),
        favorites,
    }
}
