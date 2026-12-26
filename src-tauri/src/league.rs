use base64::Engine;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OwnedSkin {
    pub id: i64,
    pub skin_num: i64,
    pub name: String,
    pub is_chroma: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LobbyTeammate {
    pub cell_id: i64,
    pub champion_key: i64,
    pub summoner_name: String,
    pub riot_id: String,
    pub trade_id: Option<i64>,
    pub trade_state: String, // "AVAILABLE" | "SENT" | "RECEIVED" | "BUSY" | "INVALID" | "NONE"
    pub swap_endpoint: String, // "champion-swaps" | "trades"
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct LiveAbilities {
    pub level: u32,
    pub q: u32,
    pub w: u32,
    pub e: u32,
    pub r: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct LivePlayerStats {
    pub current_gold: i64,
    pub ability_haste: i32,
    pub crit_chance: i32,
    pub attack_speed_x100: i32,
    pub ability_power: i32,
    pub attack_damage: i32,
    pub armor: i32,
    pub magic_resist: i32,
    pub max_health: i32,
    pub kills: u32,
    pub deaths: u32,
    pub assists: u32,
    pub is_dead: bool,
    pub respawn_timer: u32,
}

impl LivePlayerStats {
    /// Coarse semantic comparison so passive +3g/s gold ticks never trigger React re-renders!
    pub fn semantically_eq(&self, other: &Self) -> bool {
        (self.current_gold / 25) == (other.current_gold / 25)
            && self.ability_haste == other.ability_haste
            && self.crit_chance == other.crit_chance
            && (self.attack_speed_x100 / 5) == (other.attack_speed_x100 / 5)
            && self.ability_power == other.ability_power
            && self.attack_damage == other.attack_damage
            && self.armor == other.armor
            && self.magic_resist == other.magic_resist
            && (self.max_health / 25) == (other.max_health / 25)
            && self.kills == other.kills
            && self.deaths == other.deaths
            && self.assists == other.assists
            && self.is_dead == other.is_dead
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LiveRosterPlayer {
    pub champion_name: String,
    pub summoner_name: String,
    pub riot_id: String,
    pub is_ally: bool,
    pub is_me: bool,
    pub level: u32,
    pub kills: u32,
    pub deaths: u32,
    pub assists: u32,
    pub creep_score: u32,
    pub is_dead: bool,
    pub respawn_timer: u32,
    pub items: Vec<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LolHudConfig {
    pub found: bool,
    pub global_scale: f64,
    pub width: u32,
    pub height: u32,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LcuHistoryMatch {
    pub game_id: i64,
    pub champion_key: i64,
    pub result: String, // "Win" | "Lose"
    pub kills: u32,
    pub deaths: u32,
    pub assists: u32,
    pub duration: u64,
    pub played_at: u64,
    pub items: Vec<i64>,
    pub queue_id: i64,
    pub game_mode: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LcuMatchHistoryPayload {
    pub ok: bool,
    pub riot_id: String,
    pub region: String,
    pub matches: Vec<LcuHistoryMatch>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EogMatchResult {
    pub game_id: i64,
    pub champion_key: i64,
    pub result: String, // "Win" | "Lose"
    pub kills: u32,
    pub deaths: u32,
    pub assists: u32,
    pub duration: u64,
    pub items: Vec<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LeagueStatus {
    pub connected: bool,
    pub phase: String, // "offline" | "lobby" | "matchmaking" | "ready_check" | "champ_select" | "in_game"
    pub ready_check_active: bool,
    pub ready_check_response: String, // "None" | "Accepted" | "Declined"
    pub in_queue: bool,
    pub queue_time: u64,
    pub champion_key: Option<i64>,
    pub champion_name: Option<String>,
    pub selected_skin_id: Option<i64>,
    pub owned_skins: Vec<OwnedSkin>,
    pub spell1_id: Option<i64>,
    pub spell2_id: Option<i64>,
    pub enemy_champions: Vec<String>,
    pub enemy_items: Vec<i64>,
    pub ally_champions: Vec<String>,
    pub ally_champion_keys: Vec<i64>,
    pub live_roster: Vec<LiveRosterPlayer>,
    pub teammates: Vec<LobbyTeammate>,
    pub bench_enabled: bool,
    pub bench_champion_keys: Vec<i64>,
    pub offered_champion_keys: Vec<i64>,
    pub rerolls_remaining: u32,
    pub can_pick_any: bool,
    pub local_pick_action_id: Option<i64>,
    pub game_mode: Option<String>,
    pub game_time: u64,
    pub game_result: Option<String>, // "Win" | "Lose"
    pub last_eog_result: Option<EogMatchResult>,
    pub player_items: Vec<i64>,
    pub live_abilities: LiveAbilities,
    pub live_stats: LivePlayerStats,
    pub live_augment_names: Vec<String>,
    pub auto_picked_champ_key: Option<i64>,
}

impl LeagueStatus {
    /// Semantic comparison ignoring volatile `game_time` so we don't re-render both React windows every second in-game!
    pub fn semantically_eq(&self, other: &Self) -> bool {
        self.connected == other.connected
            && self.phase == other.phase
            && self.ready_check_active == other.ready_check_active
            && self.ready_check_response == other.ready_check_response
            && self.in_queue == other.in_queue
            && (!self.in_queue || self.queue_time == other.queue_time)
            && self.champion_key == other.champion_key
            && self.champion_name == other.champion_name
            && self.selected_skin_id == other.selected_skin_id
            && self.owned_skins == other.owned_skins
            && self.spell1_id == other.spell1_id
            && self.spell2_id == other.spell2_id
            && self.enemy_champions == other.enemy_champions
            && self.enemy_items == other.enemy_items
            && self.ally_champions == other.ally_champions
            && self.ally_champion_keys == other.ally_champion_keys
            && self.live_roster == other.live_roster
            && self.teammates == other.teammates
            && self.bench_enabled == other.bench_enabled
            && self.bench_champion_keys == other.bench_champion_keys
            && self.offered_champion_keys == other.offered_champion_keys
            && self.rerolls_remaining == other.rerolls_remaining
            && self.can_pick_any == other.can_pick_any
            && self.local_pick_action_id == other.local_pick_action_id
            && self.game_mode == other.game_mode
            && self.game_result == other.game_result
            && self.last_eog_result == other.last_eog_result
            && self.player_items == other.player_items
            && self.live_abilities == other.live_abilities
            && self.live_stats.semantically_eq(&other.live_stats)
            && self.live_augment_names == other.live_augment_names
            && self.auto_picked_champ_key == other.auto_picked_champ_key
    }
}

impl Default for LeagueStatus {
    fn default() -> Self {
        Self {
            connected: false,
            phase: "offline".to_string(),
            ready_check_active: false,
            ready_check_response: "None".to_string(),
            in_queue: false,
            queue_time: 0,
            champion_key: None,
            champion_name: None,
            selected_skin_id: None,
            owned_skins: Vec::new(),
            spell1_id: None,
            spell2_id: None,
            enemy_champions: Vec::new(),
            enemy_items: Vec::new(),
            ally_champions: Vec::new(),
            ally_champion_keys: Vec::new(),
            live_roster: Vec::new(),
            teammates: Vec::new(),
            bench_enabled: false,
            bench_champion_keys: Vec::new(),
            offered_champion_keys: Vec::new(),
            rerolls_remaining: 0,
            can_pick_any: false,
            local_pick_action_id: None,
            game_mode: None,
            game_time: 0,
            game_result: None,
            last_eog_result: None,
            player_items: Vec::new(),
            live_abilities: LiveAbilities::default(),
            live_stats: LivePlayerStats::default(),
            live_augment_names: Vec::new(),
            auto_picked_champ_key: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LobbyActionResult {
    pub ok: bool,
    pub message: String,
}

pub struct LockfileInfo {
    pub port: String,
    pub password: String,
}

impl LockfileInfo {
    pub fn base_url(&self) -> String {
        format!("https://127.0.0.1:{}", self.port)
    }
    pub fn auth_header(&self) -> String {
        let token =
            base64::engine::general_purpose::STANDARD.encode(format!("riot:{}", self.password));
        format!("Basic {}", token)
    }
}

pub fn find_league_install_dir() -> Option<PathBuf> {
    let riot_installs = PathBuf::from(r"C:\ProgramData\Riot Games\RiotClientInstalls.json");
    if let Ok(raw) = fs::read_to_string(&riot_installs) {
        if let Ok(json) = serde_json::from_str::<Value>(&raw) {
            if let Some(assoc) = json.get("associated_client").and_then(|v| v.as_object()) {
                for (client_path, _) in assoc {
                    let lower = client_path.to_lowercase();
                    if lower.contains("league of legends") {
                        let p = PathBuf::from(client_path.replace('/', "\\"));
                        if p.exists() {
                            return Some(p);
                        }
                    }
                }
            }
        }
    }

    let fallbacks = [
        PathBuf::from(r"C:\Riot Games\League of Legends"),
        PathBuf::from(r"D:\Riot Games\League of Legends"),
        PathBuf::from(r"E:\Riot Games\League of Legends"),
        PathBuf::from(r"E:\Riot\Riot Games\League of Legends"),
        PathBuf::from(r"D:\Riot\Riot Games\League of Legends"),
    ];
    fallbacks.into_iter().find(|p| p.exists())
}

pub fn read_lockfile() -> Option<LockfileInfo> {
    let mut candidates = Vec::new();
    if let Some(dir) = find_league_install_dir() {
        candidates.push(dir.join("lockfile"));
    }
    candidates.extend([
        PathBuf::from(r"C:\Riot Games\League of Legends\lockfile"),
        PathBuf::from(r"D:\Riot Games\League of Legends\lockfile"),
        PathBuf::from(r"E:\Riot Games\League of Legends\lockfile"),
    ]);
    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        candidates.push(
            PathBuf::from(local_app_data)
                .join("Riot Games")
                .join("League of Legends")
                .join("lockfile"),
        );
    }

    for path in candidates {
        if let Ok(raw) = fs::read_to_string(&path) {
            let parts: Vec<&str> = raw.trim().split(':').collect();
            if parts.len() >= 5 {
                return Some(LockfileInfo {
                    port: parts[2].to_string(),
                    password: parts[3].to_string(),
                });
            }
        }
    }
    None
}

pub fn build_insecure_client() -> Client {
    Client::builder()
        .danger_accept_invalid_certs(true)
        .pool_idle_timeout(Duration::from_secs(30))
        .timeout(Duration::from_millis(2000))
        .build()
        .expect("Failed to build reqwest client")
}

/// Read user's real LoL HUD GlobalScale + Resolution from Config/PersistedSettings.json (with game.cfg fallback).
pub fn read_lol_hud_config() -> LolHudConfig {
    let mut global_scale: Option<f64> = None;
    let mut width: u32 = 1920;
    let mut height: u32 = 1080;
    let mut source = String::new();

    if let Some(dir) = find_league_install_dir() {
        let persisted = dir.join("Config").join("PersistedSettings.json");
        if let Ok(raw) = fs::read_to_string(&persisted) {
            if let Ok(json) = serde_json::from_str::<Value>(&raw) {
                if let Some(files) = json.get("files").and_then(|v| v.as_array()) {
                    for f in files {
                        if let Some(sections) = f.get("sections").and_then(|v| v.as_array()) {
                            for s in sections {
                                let sname = s.get("name").and_then(|v| v.as_str()).unwrap_or("");
                                if sname == "HUD" {
                                    if let Some(settings) = s.get("settings").and_then(|v| v.as_array()) {
                                        for st in settings {
                                            if st.get("name").and_then(|v| v.as_str()) == Some("GlobalScale") {
                                                if let Some(val_str) = st.get("value").and_then(|v| v.as_str()) {
                                                    if let Ok(parsed) = val_str.trim().parse::<f64>() {
                                                        global_scale = Some(parsed.clamp(0.0, 1.0));
                                                        source = "PersistedSettings.json".to_string();
                                                    }
                                                } else if let Some(val_num) = st.get("value").and_then(|v| v.as_f64()) {
                                                    global_scale = Some(val_num.clamp(0.0, 1.0));
                                                    source = "PersistedSettings.json".to_string();
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        let game_cfg = dir.join("Config").join("game.cfg");
        if let Ok(raw) = fs::read_to_string(&game_cfg) {
            for line in raw.lines() {
                let trimmed = line.trim();
                if let Some(v) = trimmed.strip_prefix("Width=") {
                    if let Ok(n) = v.trim().parse::<u32>() {
                        if n >= 800 {
                            width = n;
                        }
                    }
                } else if let Some(v) = trimmed.strip_prefix("Height=") {
                    if let Ok(n) = v.trim().parse::<u32>() {
                        if n >= 600 {
                            height = n;
                        }
                    }
                } else if global_scale.is_none() {
                    if let Some(v) = trimmed.strip_prefix("GlobalScale=") {
                        if let Ok(n) = v.trim().parse::<f64>() {
                            global_scale = Some(n.clamp(0.0, 1.0));
                            source = "game.cfg".to_string();
                        }
                    }
                }
            }
        }
    }

    match global_scale {
        Some(gs) => LolHudConfig {
            found: true,
            global_scale: gs,
            width,
            height,
            source,
        },
        None => LolHudConfig {
            found: false,
            global_scale: 0.5,
            width,
            height,
            source: "default".to_string(),
        },
    }
}

/// Fetch current summoner Riot ID, region, and recent official ARAM / ARAM: Mayhem matches directly from LCU!
pub async fn lcu_fetch_match_history(client: &Client) -> LcuMatchHistoryPayload {
    let lock = match read_lockfile() {
        Some(l) => l,
        None => {
            return LcuMatchHistoryPayload {
                ok: false,
                riot_id: String::new(),
                region: "eune".to_string(),
                matches: Vec::new(),
                message: "Klient LoL nie jest uruchomiony".to_string(),
            }
        }
    };
    let base = lock.base_url();
    let auth = lock.auth_header();

    let mut riot_id = String::new();
    if let Ok(resp) = client
        .get(format!("{}/lol-summoner/v1/current-summoner", base))
        .header("Authorization", &auth)
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(sum) = resp.json::<Value>().await {
                let gname = sum
                    .get("gameName")
                    .or_else(|| sum.get("displayName"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                let tag = sum.get("tagLine").and_then(|v| v.as_str()).unwrap_or("");
                if !gname.is_empty() {
                    riot_id = if !tag.is_empty() {
                        format!("{}#{}", gname, tag)
                    } else {
                        gname.to_string()
                    };
                }
            }
        }
    }

    let mut region = "eune".to_string();
    if let Ok(resp) = client
        .get(format!("{}/riotclient/region-locale", base))
        .header("Authorization", &auth)
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(rl) = resp.json::<Value>().await {
                if let Some(r) = rl.get("region").and_then(|v| v.as_str()) {
                    let rl_low = r.to_lowercase();
                    region = match rl_low.as_str() {
                        "eun1" | "eune" => "eune".to_string(),
                        "euw1" | "euw" => "euw".to_string(),
                        "na1" | "na" => "na".to_string(),
                        "kr" => "kr".to_string(),
                        other => other.to_string(),
                    };
                }
            }
        }
    }

    let mut matches: Vec<LcuHistoryMatch> = Vec::new();
    let mh_url = format!(
        "{}/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=20",
        base
    );
    match client
        .get(mh_url)
        .header("Authorization", &auth)
        .send()
        .await
    {
        Ok(resp) if resp.status().is_success() => {
            if let Ok(val) = resp.json::<Value>().await {
                let games_arr = val
                    .get("games")
                    .and_then(|g| g.get("games"))
                    .and_then(|v| v.as_array())
                    .or_else(|| val.get("games").and_then(|v| v.as_array()));

                if let Some(games) = games_arr {
                    for g in games {
                        let map_id = g.get("mapId").and_then(|v| v.as_i64()).unwrap_or(0);
                        let queue_id = g.get("queueId").and_then(|v| v.as_i64()).unwrap_or(0);
                        let game_mode = g
                            .get("gameMode")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string();
                        let is_aram_mode = map_id == 12
                            || queue_id == 450
                            || queue_id == 2400
                            || game_mode.to_uppercase().contains("ARAM")
                            || game_mode.eq_ignore_ascii_case("KIWI");
                        if !is_aram_mode {
                            continue;
                        }

                        let game_id = g.get("gameId").and_then(|v| v.as_i64()).unwrap_or(0);
                        let duration = g.get("gameDuration").and_then(|v| v.as_u64()).unwrap_or(0);
                        let played_at = g.get("gameCreation").and_then(|v| v.as_u64()).unwrap_or(0);

                        if let Some(p) = g
                            .get("participants")
                            .and_then(|v| v.as_array())
                            .and_then(|arr| arr.first())
                        {
                            let champ_key = p.get("championId").and_then(|v| v.as_i64()).unwrap_or(0);
                            if champ_key <= 0 {
                                continue;
                            }
                            let stats = p.get("stats");
                            let won = stats
                                .and_then(|s| s.get("win"))
                                .and_then(|v| v.as_bool())
                                .unwrap_or(false);
                            let kills = stats
                                .and_then(|s| s.get("kills"))
                                .and_then(|v| v.as_u64())
                                .unwrap_or(0) as u32;
                            let deaths = stats
                                .and_then(|s| s.get("deaths"))
                                .and_then(|v| v.as_u64())
                                .unwrap_or(0) as u32;
                            let assists = stats
                                .and_then(|s| s.get("assists"))
                                .and_then(|v| v.as_u64())
                                .unwrap_or(0) as u32;
                            let mut items = Vec::new();
                            for slot in ["item0", "item1", "item2", "item3", "item4", "item5"] {
                                if let Some(iid) = stats
                                    .and_then(|s| s.get(slot))
                                    .and_then(|v| v.as_i64())
                                {
                                    if iid > 0 && iid != 2052 {
                                        items.push(iid);
                                    }
                                }
                            }
                            matches.push(LcuHistoryMatch {
                                game_id,
                                champion_key: champ_key,
                                result: if won {
                                    "Win".to_string()
                                } else {
                                    "Lose".to_string()
                                },
                                kills,
                                deaths,
                                assists,
                                duration,
                                played_at,
                                items,
                                queue_id,
                                game_mode,
                            });
                        }
                    }
                }
            }
            let count = matches.len();
            LcuMatchHistoryPayload {
                ok: true,
                riot_id,
                region,
                matches,
                message: format!("✓ Zsynchronizowano {} meczów ARAM z klienta LoL!", count),
            }
        }
        Ok(resp) => LcuMatchHistoryPayload {
            ok: false,
            riot_id,
            region,
            matches,
            message: format!("Brak dostępu do historii LCU (HTTP {})", resp.status()),
        },
        Err(e) => LcuMatchHistoryPayload {
            ok: false,
            riot_id,
            region,
            matches,
            message: format!("Błąd odczytu historii LCU: {}", e),
        },
    }
}

/// 1-click Play Again from Post-Game screen + automatically start matchmaking queue!
pub async fn lcu_play_again(client: &Client) -> LobbyActionResult {
    let lock = match read_lockfile() {
        Some(l) => l,
        None => {
            return LobbyActionResult {
                ok: false,
                message: "Klient LoL nie jest uruchomiony".to_string(),
            }
        }
    };
    let play_url = format!("{}/lol-lobby/v2/play-again", lock.base_url());
    let _ = client
        .post(play_url)
        .header("Authorization", lock.auth_header())
        .send()
        .await;

    // Brief wait so lobby initializes, then try starting matchmaking search immediately!
    tokio::time::sleep(Duration::from_millis(450)).await;
    let search_res = lcu_toggle_queue(client, true).await;
    if search_res.ok {
        return LobbyActionResult {
            ok: true,
            message: "✓ Uruchomiono nową kolejkę (Zagraj ponownie)!".to_string(),
        };
    }
    LobbyActionResult {
        ok: true,
        message: "✓ Wrócono do pokoju — możesz rozpocząć szukanie meczu!".to_string(),
    }
}

/// Accept or Decline Matchmaking Ready-Check!
pub async fn lcu_respond_ready_check(client: &Client, accept: bool) -> LobbyActionResult {
    let lock = match read_lockfile() {
        Some(l) => l,
        None => {
            return LobbyActionResult {
                ok: false,
                message: "Klient LoL nie jest uruchomiony".to_string(),
            }
        }
    };
    let action = if accept { "accept" } else { "decline" };
    let url = format!("{}/lol-matchmaking/v1/ready-check/{}", lock.base_url(), action);
    match client
        .post(url)
        .header("Authorization", lock.auth_header())
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => LobbyActionResult {
            ok: true,
            message: if accept {
                "✓ Mecz zaakceptowany!".to_string()
            } else {
                "Odrzucono mecz".to_string()
            },
        },
        Ok(r) => LobbyActionResult {
            ok: false,
            message: format!("Brak aktywnego potwierdzenia meczu (HTTP {})", r.status()),
        },
        Err(e) => LobbyActionResult {
            ok: false,
            message: format!("Błąd LCU: {}", e),
        },
    }
}

/// Start or Cancel Matchmaking Queue from Lobby!
pub async fn lcu_toggle_queue(client: &Client, start: bool) -> LobbyActionResult {
    let lock = match read_lockfile() {
        Some(l) => l,
        None => {
            return LobbyActionResult {
                ok: false,
                message: "Klient LoL nie jest uruchomiony".to_string(),
            }
        }
    };
    let url = format!(
        "{}/lol-lobby/v2/lobby/matchmaking/search",
        lock.base_url()
    );
    let req = if start {
        client.post(url)
    } else {
        client.delete(url)
    };
    match req.header("Authorization", lock.auth_header()).send().await {
        Ok(r) if r.status().is_success() => LobbyActionResult {
            ok: true,
            message: if start {
                "✓ Rozpoczęto szukanie meczu!".to_string()
            } else {
                "Anulowano szukanie meczu".to_string()
            },
        },
        Ok(r) => LobbyActionResult {
            ok: false,
            message: format!("Musisz być w poczekalni trybu gry w LoL (HTTP {})", r.status()),
        },
        Err(e) => LobbyActionResult {
            ok: false,
            message: format!("Błąd LCU: {}", e),
        },
    }
}

/// Equip an OWNED skin (or chroma) in Champ Select!
pub async fn lcu_select_skin(client: &Client, skin_id: i64) -> LobbyActionResult {
    let lock = match read_lockfile() {
        Some(l) => l,
        None => {
            return LobbyActionResult {
                ok: false,
                message: "Klient LoL nie jest uruchomiony".to_string(),
            }
        }
    };
    let url = format!(
        "{}/lol-champ-select/v1/session/my-selection",
        lock.base_url()
    );
    let body = json!({ "selectedSkinId": skin_id });
    match client
        .patch(url)
        .header("Authorization", lock.auth_header())
        .json(&body)
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => LobbyActionResult {
            ok: true,
            message: "✓ Zmieniono skina w kliencie LoL!".to_string(),
        },
        Ok(r) => LobbyActionResult {
            ok: false,
            message: format!("Nie można zmienić skina (HTTP {})", r.status()),
        },
        Err(e) => LobbyActionResult {
            ok: false,
            message: format!("Błąd LCU: {}", e),
        },
    }
}

/// Change Summoner Spells (D & F) in Champ Select!
pub async fn lcu_set_spells(client: &Client, spell1_id: i64, spell2_id: i64) -> LobbyActionResult {
    let lock = match read_lockfile() {
        Some(l) => l,
        None => {
            return LobbyActionResult {
                ok: false,
                message: "Klient LoL nie jest uruchomiony".to_string(),
            }
        }
    };
    let url = format!(
        "{}/lol-champ-select/v1/session/my-selection",
        lock.base_url()
    );
    let body = json!({
        "spell1Id": spell1_id,
        "spell2Id": spell2_id
    });
    match client
        .patch(url)
        .header("Authorization", lock.auth_header())
        .json(&body)
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => LobbyActionResult {
            ok: true,
            message: "✓ Zaktualizowano czary przywoływacza!".to_string(),
        },
        Ok(r) => LobbyActionResult {
            ok: false,
            message: format!("Nie można zmienić czarów (HTTP {})", r.status()),
        },
        Err(e) => LobbyActionResult {
            ok: false,
            message: format!("Błąd LCU: {}", e),
        },
    }
}

/// Propose, accept, decline, or cancel a Champion Swap/Trade with a teammate in Champ Select!
/// Supports BOTH modern Riot LCU `/lol-champ-select/v1/session/champion-swaps/{id}/{action}` (Patch 25/26 ARAM: Mayhem!)
/// AND legacy `/lol-champ-select/v1/session/trades/{id}/{action}` (with automatic fallback!).
pub async fn lcu_trade_action(client: &Client, trade_id: i64, action: &str) -> LobbyActionResult {
    let lock = match read_lockfile() {
        Some(l) => l,
        None => {
            return LobbyActionResult {
                ok: false,
                message: "Klient LoL nie jest uruchomiony".to_string(),
            }
        }
    };
    let clean_action = match action {
        "request" | "accept" | "decline" | "cancel" => action,
        _ => {
            return LobbyActionResult {
                ok: false,
                message: "Nieznana akcja wymiany".to_string(),
            }
        }
    };

    let base = lock.base_url();
    let auth = lock.auth_header();

    let endpoints = [
        format!(
            "{}/lol-champ-select/v1/session/champion-swaps/{}/{}",
            base, trade_id, clean_action
        ),
        format!(
            "{}/lol-champ-select/v1/session/trades/{}/{}",
            base, trade_id, clean_action
        ),
        format!(
            "{}/lol-lobby-team-builder/champ-select/v1/session/champion-swaps/{}/{}",
            base, trade_id, clean_action
        ),
        format!(
            "{}/lol-lobby-team-builder/champ-select/v1/session/trades/{}/{}",
            base, trade_id, clean_action
        ),
    ];

    let mut last_status = String::new();
    for url in endpoints {
        match client
            .post(&url)
            .header("Authorization", &auth)
            .header("Content-Length", "0")
            .send()
            .await
        {
            Ok(resp) if resp.status().is_success() => {
                return LobbyActionResult {
                    ok: true,
                    message: match clean_action {
                        "request" => "✓ Wysłano propozycję wymiany postaci!".to_string(),
                        "accept" => "✓ Zaakceptowano wymianę postaci!".to_string(),
                        "decline" => "Odrzucono wymianę postaci".to_string(),
                        _ => "Anulowano propozycję wymiany".to_string(),
                    },
                };
            }
            Ok(resp) => {
                last_status = format!("HTTP {}", resp.status());
            }
            Err(e) => {
                last_status = e.to_string();
            }
        }
    }

    LobbyActionResult {
        ok: false,
        message: format!("Nie można wykonać wymiany ({})", last_status),
    }
}

pub async fn lcu_swap_bench(client: &Client, champion_key: i64) -> LobbyActionResult {
    let lock = match read_lockfile() {
        Some(l) => l,
        None => {
            return LobbyActionResult {
                ok: false,
                message: "Klient LoL nie jest uruchomiony".to_string(),
            }
        }
    };
    let base = lock.base_url();
    let auth = lock.auth_header();
    let mut last_err = String::new();
    for ep in [
        format!("/lol-champ-select/v1/session/bench/swap/{}", champion_key),
        format!(
            "/lol-lobby-team-builder/champ-select/v1/session/bench/swap/{}",
            champion_key
        ),
    ] {
        match client
            .post(format!("{}{}", base, ep))
            .header("Authorization", &auth)
            .header("Content-Length", "0")
            .send()
            .await
        {
            Ok(resp) if resp.status().is_success() => {
                return LobbyActionResult {
                    ok: true,
                    message: "✓ Zamieniono postać z ławki ARAM!".to_string(),
                };
            }
            Ok(resp) => {
                last_err = format!("HTTP {}", resp.status());
            }
            Err(e) => {
                last_err = e.to_string();
            }
        }
    }
    LobbyActionResult {
        ok: false,
        message: format!("Nie można zamienić z ławki ({})", last_err),
    }
}

pub async fn lcu_reroll(client: &Client) -> LobbyActionResult {
    let lock = match read_lockfile() {
        Some(l) => l,
        None => {
            return LobbyActionResult {
                ok: false,
                message: "Klient LoL nie jest uruchomiony".to_string(),
            }
        }
    };
    let url = format!("{}/lol-champ-select/v1/session/rerolls", lock.base_url());
    match client
        .post(url)
        .header("Authorization", lock.auth_header())
        .header("Content-Length", "0")
        .send()
        .await
    {
        Ok(resp) if resp.status().is_success() => LobbyActionResult {
            ok: true,
            message: "✓ Wylosowano nową postać (Reroll)!".to_string(),
        },
        Ok(resp) => LobbyActionResult {
            ok: false,
            message: format!("Brak kości lub nie można przelosować (HTTP {})", resp.status()),
        },
        Err(e) => LobbyActionResult {
            ok: false,
            message: format!("Błąd LCU: {}", e),
        },
    }
}

pub async fn lcu_pick_champion(
    client: &Client,
    champion_key: i64,
    lock_in: bool,
) -> LobbyActionResult {
    let lock = match read_lockfile() {
        Some(l) => l,
        None => {
            return LobbyActionResult {
                ok: false,
                message: "Klient LoL nie jest uruchomiony (wybrano w aplikacji)".to_string(),
            }
        }
    };
    let auth = lock.auth_header();
    let base = lock.base_url();

    let session_resp = match client
        .get(format!("{}/lol-champ-select/v1/session", base))
        .header("Authorization", &auth)
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => r,
        _ => {
            return LobbyActionResult {
                ok: false,
                message: "Nie jesteś obecnie w Champ Select".to_string(),
            }
        }
    };

    let session: Value = match session_resp.json().await {
        Ok(v) => v,
        Err(_) => {
            return LobbyActionResult {
                ok: false,
                message: "Błąd odczytu sesji lobby".to_string(),
            }
        }
    };

    let bench_enabled = session
        .get("benchEnabled")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let mut on_bench = false;
    if bench_enabled {
        if let Some(bench) = session.get("benchChampions").and_then(|v| v.as_array()) {
            on_bench = bench.iter().any(|b| {
                b.get("championId").and_then(|v| v.as_i64()).unwrap_or(0) == champion_key
            });
        }
        if !on_bench {
            if let Some(bench_ids) = session.get("benchChampionIds").and_then(|v| v.as_array()) {
                on_bench = bench_ids.iter().any(|b| b.as_i64().unwrap_or(0) == champion_key);
            }
        }
    }

    let local_cell = session
        .get("localPlayerCellId")
        .and_then(|v| v.as_i64())
        .unwrap_or(-1);

    let mut action_id: Option<i64> = None;
    if let Some(action_groups) = session.get("actions").and_then(|v| v.as_array()) {
        for group in action_groups {
            if let Some(arr) = group.as_array() {
                for act in arr {
                    let actor = act.get("actorCellId").and_then(|v| v.as_i64()).unwrap_or(-2);
                    let atype = act.get("type").and_then(|v| v.as_str()).unwrap_or("");
                    let completed = act
                        .get("completed")
                        .and_then(|v| v.as_bool())
                        .unwrap_or(false);
                    if actor == local_cell && atype != "ban" && !completed {
                        action_id = act.get("id").and_then(|v| v.as_i64());
                        if act
                            .get("isInProgress")
                            .and_then(|v| v.as_bool())
                            .unwrap_or(false)
                        {
                            break;
                        }
                    }
                }
            }
        }
    }

    let ok = lcu_try_select_card_or_bench(
        client,
        &base,
        &auth,
        champion_key,
        action_id,
        on_bench,
        lock_in,
    )
    .await;

    if ok {
        LobbyActionResult {
            ok: true,
            message: if on_bench {
                "Zamieniono postać z ławki!".to_string()
            } else {
                "Wybrano postać w lobby LoL!".to_string()
            },
        }
    } else {
        LobbyActionResult {
            ok: false,
            message: "Nie można wybrać tej postaci w obecnej fazie lobby".to_string(),
        }
    }
}

fn is_skin_unlocked(skin: &Value, skin_id: i64) -> bool {
    if skin_id % 1000 == 0 {
        return true; // Base skin is always owned
    }
    if skin.get("unlocked").and_then(|v| v.as_bool()).unwrap_or(false) {
        return true;
    }
    if let Some(own) = skin.get("ownership") {
        if own.get("owned").and_then(|v| v.as_bool()).unwrap_or(false) {
            return true;
        }
        if own
            .get("loyaltyReward")
            .and_then(|v| v.as_bool())
            .unwrap_or(false)
        {
            return true;
        }
        if own
            .get("xboxGPReward")
            .and_then(|v| v.as_bool())
            .unwrap_or(false)
        {
            return true;
        }
        if let Some(rental) = own.get("rental") {
            if rental
                .get("rented")
                .and_then(|v| v.as_bool())
                .unwrap_or(false)
            {
                return true;
            }
        }
    }
    false
}

/// Fetches only the skins (and owned chromas) that the player OWNS for the active Champ Select champion!
async fn fetch_owned_skins(client: &Client, base_url: &str, auth_header: &str) -> Vec<OwnedSkin> {
    let mut out = Vec::new();
    let resp = match client
        .get(format!("{}/lol-champ-select/v1/skin-carousel-skins", base_url))
        .header("Authorization", auth_header)
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => r,
        _ => return out,
    };

    if let Ok(arr) = resp.json::<Vec<Value>>().await {
        for s in arr {
            let sid = s.get("id").and_then(|v| v.as_i64()).unwrap_or(0);
            if sid <= 0 {
                continue;
            }
            let sname = s
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or("Klasyczny")
                .to_string();

            if is_skin_unlocked(&s, sid) {
                out.push(OwnedSkin {
                    id: sid,
                    skin_num: sid % 1000,
                    name: sname.clone(),
                    is_chroma: false,
                });
            }

            // Also include any owned Chromas under childSkins!
            if let Some(children) = s.get("childSkins").and_then(|v| v.as_array()) {
                for ch in children {
                    let cid = ch.get("id").and_then(|v| v.as_i64()).unwrap_or(0);
                    if cid > 0 && is_skin_unlocked(ch, cid) {
                        let cname = ch
                            .get("name")
                            .and_then(|v| v.as_str())
                            .filter(|n| !n.is_empty())
                            .map(|n| n.to_string())
                            .unwrap_or_else(|| format!("{} (Barwa #{})", sname, cid % 100));
                        out.push(OwnedSkin {
                            id: cid,
                            skin_num: sid % 1000, // use parent splash num for thumbnail
                            name: cname,
                            is_chroma: true,
                        });
                    }
                }
            }
        }
    }
    out
}



async fn fetch_offered_cards(client: &Client, base_url: &str, auth_header: &str, session: &Value) -> Vec<i64> {
    let mut offered = Vec::new();
    // 1. Check modern ARAM Champion Cards fields inside session
    for key in [
        "subsetChampionList",
        "pickableChampionIds",
        "myTeamChampionCards",
        "championCards",
    ] {
        if let Some(arr) = session.get(key).and_then(|v| v.as_array()) {
            for item in arr {
                let cid = item
                    .as_i64()
                    .or_else(|| item.get("championId").and_then(|v| v.as_i64()))
                    .unwrap_or(0);
                if cid > 0 && !offered.contains(&cid) {
                    offered.push(cid);
                }
            }
        }
    }

    // 2. Primary Riot Patch 25.13+ ARAM Champion Cards endpoint: subset-champion-list!
    if offered.is_empty() {
        for ep in [
            "/lol-lobby-team-builder/champ-select/v1/subset-champion-list",
            "/lol-champ-select/v1/subset-champion-list",
            "/lol-champ-select/v1/pickable-champion-ids",
        ] {
            if let Ok(resp) = client
                .get(format!("{}{}", base_url, ep))
                .header("Authorization", auth_header)
                .send()
                .await
            {
                if resp.status().is_success() {
                    if let Ok(arr) = resp.json::<Vec<i64>>().await {
                        if !arr.is_empty() && arr.len() <= 6 {
                            offered = arr;
                            break;
                        }
                    }
                }
            }
        }
    }
    offered
}

/// Helper: verify via fast localhost LCU session read whether local player's champion is now `champion_key`.
async fn lcu_verify_current_champion(
    client: &Client,
    base_url: &str,
    auth_header: &str,
    expected_key: i64,
) -> bool {
    if let Ok(resp) = client
        .get(format!("{}/lol-champ-select/v1/session", base_url))
        .header("Authorization", auth_header)
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(session) = resp.json::<Value>().await {
                let local_cell = session
                    .get("localPlayerCellId")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(-1);
                if let Some(my_team) = session.get("myTeam").and_then(|v| v.as_array()) {
                    if let Some(me) = my_team.iter().find(|m| {
                        m.get("cellId").and_then(|v| v.as_i64()).unwrap_or(-2) == local_cell
                    }) {
                        let cid = me.get("championId").and_then(|v| v.as_i64()).unwrap_or(0);
                        return cid == expected_key;
                    }
                }
            }
        }
    }
    false
}

/// Attempts all sanctioned Riot LCU endpoints to select/lock an ARAM initial champion card or swap from bench,
/// then VERIFIES that the local player actually owns `champion_key` (zero false-positive 204s!).
async fn lcu_try_select_card_or_bench(
    client: &Client,
    base_url: &str,
    auth_header: &str,
    champion_key: i64,
    local_action_id: Option<i64>,
    is_on_bench: bool,
    lock_in: bool,
) -> bool {
    // A. Active pick/subset action in session.actions (PATCH + complete)
    if let Some(aid) = local_action_id {
        for prefix in [
            "/lol-champ-select/v1/session/actions/",
            "/lol-lobby-team-builder/champ-select/v1/session/actions/",
        ] {
            let patch_url = format!("{}{}{}", base_url, prefix, aid);
            let ok = client
                .patch(&patch_url)
                .header("Authorization", auth_header)
                .json(&json!({ "championId": champion_key, "completed": lock_in }))
                .send()
                .await
                .map(|r| r.status().is_success())
                .unwrap_or(false);
            if ok {
                if lock_in {
                    let _ = client
                        .post(format!("{}/complete", patch_url))
                        .header("Authorization", auth_header)
                        .header("Content-Length", "0")
                        .send()
                        .await;
                }
                tokio::time::sleep(Duration::from_millis(65)).await;
                if lcu_verify_current_champion(client, base_url, auth_header, champion_key).await {
                    return true;
                }
                tokio::time::sleep(Duration::from_millis(65)).await;
                if lcu_verify_current_champion(client, base_url, auth_header, champion_key).await {
                    return true;
                }
            }
        }
    }

    // B. Bench swap (works for shared ARAM bench AND ARAM Champion Cards / Mayhem subset swaps!)
    // Always include explicit Content-Length: 0 for Riot LCU empty POSTs and allow 65ms async state settle before verifying!
    let _ = is_on_bench;
    for ep in [
        format!("/lol-champ-select/v1/session/bench/swap/{}", champion_key),
        format!(
            "/lol-lobby-team-builder/champ-select/v1/session/bench/swap/{}",
            champion_key
        ),
    ] {
        let ok = client
            .post(format!("{}{}", base_url, ep))
            .header("Authorization", auth_header)
            .header("Content-Length", "0")
            .send()
            .await
            .map(|r| r.status().is_success())
            .unwrap_or(false);
        if ok {
            tokio::time::sleep(Duration::from_millis(65)).await;
            if lcu_verify_current_champion(client, base_url, auth_header, champion_key).await {
                return true;
            }
            tokio::time::sleep(Duration::from_millis(65)).await;
            if lcu_verify_current_champion(client, base_url, auth_header, champion_key).await {
                return true;
            }
        }
    }

    false
}

/// Fetch pickable (owned + free rotation) champion IDs in Champ Select so Auto-Pick never stalls on unowned bench champs!
async fn fetch_pickable_champion_set(
    client: &Client,
    base_url: &str,
    auth_header: &str,
) -> Option<HashSet<i64>> {
    for ep in [
        "/lol-champ-select/v1/pickable-champion-ids",
        "/lol-champions/v1/owned-champions-minimal",
    ] {
        if let Ok(resp) = client
            .get(format!("{}{}", base_url, ep))
            .header("Authorization", auth_header)
            .send()
            .await
        {
            if resp.status().is_success() {
                if let Ok(val) = resp.json::<Value>().await {
                    if let Some(arr) = val.as_array() {
                        let mut set = HashSet::new();
                        for item in arr {
                            if let Some(id) = item.as_i64() {
                                if id > 0 {
                                    set.insert(id);
                                }
                            } else if let Some(id) = item.get("id").and_then(|v| v.as_i64()) {
                                let owned = item
                                    .get("ownership")
                                    .and_then(|o| o.get("owned"))
                                    .and_then(|v| v.as_bool())
                                    .unwrap_or(false);
                                let free = item
                                    .get("freeToPlay")
                                    .and_then(|v| v.as_bool())
                                    .unwrap_or(false);
                                if id > 0 && (owned || free) {
                                    set.insert(id);
                                }
                            }
                        }
                        if !set.is_empty() {
                            return Some(set);
                        }
                    }
                }
            }
        }
    }
    None
}

pub async fn poll_league_once(
    client: &Client,
    auto_accept: bool,
    auto_pick_favs: bool,
    fav_champ_keys: &[i64],
) -> LeagueStatus {
    let empty_skip = HashSet::new();
    let mut ignored_failed = Vec::new();
    poll_league_once_ex(
        client,
        auto_accept,
        auto_pick_favs,
        fav_champ_keys,
        &empty_skip,
        &mut ignored_failed,
    )
    .await
}

pub async fn poll_league_once_ex(
    client: &Client,
    auto_accept: bool,
    auto_pick_favs: bool,
    fav_champ_keys: &[i64],
    skip_bench_keys: &HashSet<i64>,
    failed_bench_out: &mut Vec<i64>,
) -> LeagueStatus {
    // 1. Check Live Client Data API (in-game on 127.0.0.1:2999)
    if let Ok(resp) = client
        .get("https://127.0.0.1:2999/liveclientdata/allgamedata")
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(live) = resp.json::<Value>().await {
                if let (Some(active), Some(players)) = (
                    live.get("activePlayer"),
                    live.get("allPlayers").and_then(|v| v.as_array()),
                ) {
                    let active_name = active
                        .get("summonerName")
                        .or_else(|| active.get("riotIdGameName"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("");
                    let active_riot_id = active
                        .get("riotId")
                        .and_then(|v| v.as_str())
                        .unwrap_or("");

                    let me = players
                        .iter()
                        .find(|p| {
                            let rid = p.get("riotId").and_then(|v| v.as_str()).unwrap_or("");
                            let sname = p.get("summonerName").and_then(|v| v.as_str()).unwrap_or("");
                            let rname =
                                p.get("riotIdGameName").and_then(|v| v.as_str()).unwrap_or("");
                            (!active_riot_id.is_empty() && rid == active_riot_id)
                                || (!active_name.is_empty()
                                    && (sname == active_name || rname == active_name))
                        })
                        .or_else(|| players.first());

                    let my_team = me
                        .and_then(|p| p.get("team"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("ORDER");

                    let mut allies = Vec::new();
                    let mut enemies = Vec::new();
                    let mut enemy_items: Vec<i64> = Vec::new();
                    let mut live_roster: Vec<LiveRosterPlayer> = Vec::new();
                    for p in players {
                        let team = p.get("team").and_then(|v| v.as_str()).unwrap_or("");
                        let is_ally = team == my_team;
                        let p_rid_raw = p.get("riotId").and_then(|v| v.as_str()).unwrap_or("");
                        let p_rname = p.get("riotIdGameName").and_then(|v| v.as_str()).unwrap_or("");
                        let p_rtag = p.get("riotIdTagLine").and_then(|v| v.as_str()).unwrap_or("");
                        let p_rid_full = if p_rid_raw.contains('#') {
                            p_rid_raw.to_string()
                        } else if !p_rname.is_empty() && !p_rtag.is_empty() {
                            format!("{}#{}", p_rname, p_rtag)
                        } else {
                            p_rid_raw.to_string()
                        };
                        let p_rid = p_rid_raw;
                        let p_sname = p
                            .get("riotIdGameName")
                            .or_else(|| p.get("summonerName"))
                            .and_then(|v| v.as_str())
                            .unwrap_or("");
                        let is_me = (!active_riot_id.is_empty() && p_rid == active_riot_id)
                            || (!active_name.is_empty()
                                && (p_sname == active_name
                                    || p.get("summonerName").and_then(|v| v.as_str()).unwrap_or("")
                                        == active_name));

                        let p_items: Vec<i64> = p
                            .get("items")
                            .and_then(|v| v.as_array())
                            .map(|arr| {
                                arr.iter()
                                    .filter_map(|it| it.get("itemID").and_then(|v| v.as_i64()))
                                    .filter(|&iid| iid > 0 && iid != 2052) // skip Poro-Snax
                                    .collect()
                            })
                            .unwrap_or_default();

                        if let Some(cname) = p.get("championName").and_then(|v| v.as_str()) {
                            if is_ally {
                                allies.push(cname.to_string());
                            } else {
                                enemies.push(cname.to_string());
                                for &iid in &p_items {
                                    if !enemy_items.contains(&iid) {
                                        enemy_items.push(iid);
                                    }
                                }
                            }
                            let p_sc = p.get("scores");
                            live_roster.push(LiveRosterPlayer {
                                champion_name: cname.to_string(),
                                summoner_name: p_sname.to_string(),
                                riot_id: p_rid_full,
                                is_ally,
                                is_me,
                                level: p.get("level").and_then(|v| v.as_u64()).unwrap_or(1) as u32,
                                kills: p_sc.and_then(|s| s.get("kills")).and_then(|v| v.as_u64()).unwrap_or(0) as u32,
                                deaths: p_sc.and_then(|s| s.get("deaths")).and_then(|v| v.as_u64()).unwrap_or(0) as u32,
                                assists: p_sc.and_then(|s| s.get("assists")).and_then(|v| v.as_u64()).unwrap_or(0) as u32,
                                creep_score: p_sc.and_then(|s| s.get("creepScore")).and_then(|v| v.as_u64()).unwrap_or(0) as u32,
                                is_dead: p.get("isDead").and_then(|v| v.as_bool()).unwrap_or(false),
                                respawn_timer: p
                                    .get("respawnTimer")
                                    .and_then(|v| v.as_f64())
                                    .unwrap_or(0.0)
                                    .ceil() as u32,
                                items: p_items,
                            });
                        }
                    }
                    enemy_items.sort();

                    let player_items = me
                        .and_then(|p| p.get("items"))
                        .and_then(|v| v.as_array())
                        .map(|arr| {
                            arr.iter()
                                .filter_map(|it| it.get("itemID").and_then(|v| v.as_i64()))
                                .collect()
                        })
                        .unwrap_or_default();

                    let ab = active.get("abilities");
                    let ab_lvl = |slot: &str| -> u32 {
                        ab.and_then(|a| a.get(slot))
                            .and_then(|s| s.get("abilityLevel"))
                            .and_then(|v| v.as_u64())
                            .unwrap_or(0) as u32
                    };
                    let live_abilities = LiveAbilities {
                        level: active.get("level").and_then(|v| v.as_u64()).unwrap_or(0) as u32,
                        q: ab_lvl("Q"),
                        w: ab_lvl("W"),
                        e: ab_lvl("E"),
                        r: ab_lvl("R"),
                    };

                    let cs = active.get("championStats");
                    let stat_f = |k: &str| -> f64 {
                        cs.and_then(|s| s.get(k))
                            .and_then(|v| v.as_f64())
                            .unwrap_or(0.0)
                    };
                    let scores = me.and_then(|p| p.get("scores"));
                    let live_stats = LivePlayerStats {
                        current_gold: active
                            .get("currentGold")
                            .and_then(|v| v.as_f64())
                            .unwrap_or(0.0) as i64,
                        ability_haste: stat_f("abilityHaste").round() as i32,
                        crit_chance: (stat_f("critChance") * 100.0).round() as i32,
                        attack_speed_x100: (stat_f("attackSpeed") * 100.0).round() as i32,
                        ability_power: stat_f("abilityPower").round() as i32,
                        attack_damage: stat_f("attackDamage").round() as i32,
                        armor: stat_f("armor").round() as i32,
                        magic_resist: stat_f("magicResist").round() as i32,
                        max_health: stat_f("maxHealth").round() as i32,
                        kills: scores
                            .and_then(|s| s.get("kills"))
                            .and_then(|v| v.as_u64())
                            .unwrap_or(0) as u32,
                        deaths: scores
                            .and_then(|s| s.get("deaths"))
                            .and_then(|v| v.as_u64())
                            .unwrap_or(0) as u32,
                        assists: scores
                            .and_then(|s| s.get("assists"))
                            .and_then(|v| v.as_u64())
                            .unwrap_or(0) as u32,
                        is_dead: me
                            .and_then(|p| p.get("isDead"))
                            .and_then(|v| v.as_bool())
                            .unwrap_or(false),
                        respawn_timer: me
                            .and_then(|p| p.get("respawnTimer"))
                            .and_then(|v| v.as_f64())
                            .unwrap_or(0.0)
                            .ceil() as u32,
                    };

                    // Detect official GameEnd event ("Win" / "Lose") for automatic match history logging!
                    let mut game_result: Option<String> = None;
                    if let Some(ev_arr) = live
                        .get("events")
                        .and_then(|e| e.get("Events"))
                        .and_then(|v| v.as_array())
                    {
                        for ev in ev_arr {
                            if ev.get("EventName").and_then(|v| v.as_str()) == Some("GameEnd") {
                                if let Some(res) = ev.get("Result").and_then(|v| v.as_str()) {
                                    game_result = Some(res.to_string());
                                }
                            }
                        }
                    }

                    // Extract any augments exposed in Live Client JSON (for mid-game launch recovery!)
                    let mut live_augment_names: Vec<String> = Vec::new();
                    for source in [
                        active.get("augments"),
                        me.and_then(|p| p.get("augments")),
                    ] {
                        if let Some(arr) = source.and_then(|v| v.as_array()) {
                            for item in arr {
                                let name = item
                                    .as_str()
                                    .or_else(|| item.get("displayName").and_then(|v| v.as_str()))
                                    .or_else(|| item.get("name").and_then(|v| v.as_str()))
                                    .unwrap_or("");
                                if !name.is_empty()
                                    && !live_augment_names.contains(&name.to_string())
                                {
                                    live_augment_names.push(name.to_string());
                                }
                            }
                        }
                    }

                    let game_mode = live
                        .get("gameData")
                        .and_then(|g| g.get("gameMode"))
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string());
                    let game_time = live
                        .get("gameData")
                        .and_then(|g| g.get("gameTime"))
                        .and_then(|v| v.as_f64())
                        .unwrap_or(0.0) as u64;

                    return LeagueStatus {
                        connected: true,
                        phase: "in_game".to_string(),
                        champion_name: me
                            .and_then(|p| p.get("championName"))
                            .and_then(|v| v.as_str())
                            .map(|s| s.to_string()),
                        enemy_champions: enemies,
                        enemy_items,
                        ally_champions: allies,
                        live_roster,
                        game_mode,
                        game_time,
                        game_result,
                        player_items,
                        live_abilities,
                        live_stats,
                        live_augment_names,
                        ..Default::default()
                    };
                }
            }
        }
    }

    // 2. Check LCU API via lockfile
    if let Some(lock) = read_lockfile() {
        let auth_header = lock.auth_header();
        let base_url = lock.base_url();

        // 2a. Check Champ Select Session
        if let Ok(resp) = client
            .get(format!("{}/lol-champ-select/v1/session", base_url))
            .header("Authorization", &auth_header)
            .send()
            .await
        {
            if resp.status().is_success() {
                if let Ok(session) = resp.json::<Value>().await {
                    if let Some(my_team) = session.get("myTeam").and_then(|v| v.as_array()) {
                        let local_cell = session
                            .get("localPlayerCellId")
                            .and_then(|v| v.as_i64())
                            .unwrap_or(-1);
                        let me = my_team.iter().find(|m| {
                            m.get("cellId").and_then(|v| v.as_i64()).unwrap_or(-2) == local_cell
                        });
                        let champ_id = me.and_then(|m| {
                            let cid = m.get("championId").and_then(|v| v.as_i64()).unwrap_or(0);
                            if cid > 0 {
                                Some(cid)
                            } else {
                                let intent = m
                                    .get("championPickIntent")
                                    .and_then(|v| v.as_i64())
                                    .unwrap_or(0);
                                if intent > 0 {
                                    Some(intent)
                                } else {
                                    None
                                }
                            }
                        });

                        let selected_skin_id = me
                            .and_then(|m| m.get("selectedSkinId"))
                            .and_then(|v| v.as_i64())
                            .filter(|&x| x > 0);
                        let spell1_id = me
                            .and_then(|m| m.get("spell1Id"))
                            .and_then(|v| v.as_i64())
                            .filter(|&x| x > 0);
                        let spell2_id = me
                            .and_then(|m| m.get("spell2Id"))
                            .and_then(|v| v.as_i64())
                            .filter(|&x| x > 0);

                        let owned_skins = if champ_id.is_some() {
                            fetch_owned_skins(client, &base_url, &auth_header).await
                        } else {
                            Vec::new()
                        };

                        let ally_keys: Vec<i64> = my_team
                            .iter()
                            .filter_map(|m| {
                                let c = m.get("championId").and_then(|v| v.as_i64()).unwrap_or(0);
                                if c > 0 {
                                    Some(c)
                                } else {
                                    None
                                }
                            })
                            .collect();

                        // Parse Teammates + Active Champion Swaps (modern Patch 25/26 `champion-swaps` + legacy `trades`!)
                        let mut swap_endpoint_used = "champion-swaps".to_string();
                        let mut swaps_arr: Vec<Value> = Vec::new();

                        // 1. Primary modern Riot LCU endpoint: GET /lol-champ-select/v1/session/champion-swaps
                        if let Ok(sw_resp) = client
                            .get(format!(
                                "{}/lol-champ-select/v1/session/champion-swaps",
                                base_url
                            ))
                            .header("Authorization", &auth_header)
                            .send()
                            .await
                        {
                            if sw_resp.status().is_success() {
                                if let Ok(arr) = sw_resp.json::<Vec<Value>>().await {
                                    if !arr.is_empty() {
                                        swaps_arr = arr;
                                    }
                                }
                            }
                        }

                        // 2. Fallback: session.championSwaps / session.trades / GET /session/trades
                        if swaps_arr.is_empty() {
                            if let Some(arr) = session
                                .get("championSwaps")
                                .or_else(|| session.get("swaps"))
                                .and_then(|v| v.as_array())
                            {
                                if !arr.is_empty() {
                                    swaps_arr = arr.clone();
                                }
                            }
                        }
                        if swaps_arr.is_empty() {
                            swap_endpoint_used = "trades".to_string();
                            if let Some(arr) = session.get("trades").and_then(|v| v.as_array()) {
                                if !arr.is_empty() {
                                    swaps_arr = arr.clone();
                                }
                            }
                        }
                        if swaps_arr.is_empty() {
                            if let Ok(tr_resp) = client
                                .get(format!("{}/lol-champ-select/v1/session/trades", base_url))
                                .header("Authorization", &auth_header)
                                .send()
                                .await
                            {
                                if tr_resp.status().is_success() {
                                    if let Ok(arr) = tr_resp.json::<Vec<Value>>().await {
                                        if !arr.is_empty() {
                                            swaps_arr = arr;
                                        }
                                    }
                                }
                            }
                        }

                        let mut teammates: Vec<LobbyTeammate> = Vec::new();
                        let mut ally_idx = 0usize;
                        for m in my_team {
                            let cell_id = m.get("cellId").and_then(|v| v.as_i64()).unwrap_or(-2);
                            if cell_id == local_cell {
                                continue;
                            }
                            ally_idx += 1;
                            let ckey = m.get("championId").and_then(|v| v.as_i64()).unwrap_or(0);
                            let gname = m
                                .get("gameName")
                                .or_else(|| m.get("riotIdGameName"))
                                .and_then(|v| v.as_str())
                                .unwrap_or("");
                            let gtag = m
                                .get("tagLine")
                                .or_else(|| m.get("riotIdTagLine"))
                                .and_then(|v| v.as_str())
                                .unwrap_or("");
                            let mut riot_id = if !gname.is_empty() && !gtag.is_empty() {
                                format!("{}#{}", gname, gtag)
                            } else {
                                String::new()
                            };
                            let mut sname = if !gname.is_empty() {
                                gname.to_string()
                            } else {
                                m.get("displayName")
                                    .and_then(|v| v.as_str())
                                    .filter(|s| !s.is_empty())
                                    .map(|s| s.to_string())
                                    .unwrap_or_else(|| format!("Sojusznik #{}", ally_idx))
                            };
                            if riot_id.is_empty() {
                                if let Some(sid) =
                                    m.get("summonerId").and_then(|v| v.as_i64()).filter(|&x| x > 0)
                                {
                                    if let Ok(sr) = client
                                        .get(format!(
                                            "{}/lol-summoner/v1/summoners/{}",
                                            base_url, sid
                                        ))
                                        .header("Authorization", &auth_header)
                                        .send()
                                        .await
                                    {
                                        if sr.status().is_success() {
                                            if let Ok(sj) = sr.json::<Value>().await {
                                                let gn = sj
                                                    .get("gameName")
                                                    .and_then(|v| v.as_str())
                                                    .unwrap_or("");
                                                let tl = sj
                                                    .get("tagLine")
                                                    .and_then(|v| v.as_str())
                                                    .unwrap_or("");
                                                if !gn.is_empty() {
                                                    sname = gn.to_string();
                                                    if !tl.is_empty() {
                                                        riot_id = format!("{}#{}", gn, tl);
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }

                            let trade_match = swaps_arr.iter().find(|t| {
                                t.get("cellId").and_then(|v| v.as_i64()).unwrap_or(-99) == cell_id
                            });
                            let trade_id = trade_match
                                .and_then(|t| t.get("id"))
                                .and_then(|v| v.as_i64());
                            let trade_state = trade_match
                                .and_then(|t| t.get("state"))
                                .and_then(|v| v.as_str())
                                .unwrap_or("NONE")
                                .to_string();

                            teammates.push(LobbyTeammate {
                                cell_id,
                                champion_key: ckey,
                                summoner_name: sname,
                                riot_id,
                                trade_id,
                                trade_state,
                                swap_endpoint: swap_endpoint_used.clone(),
                            });
                        }

                        let bench_enabled = session
                            .get("benchEnabled")
                            .and_then(|v| v.as_bool())
                            .unwrap_or(false);

                        let mut bench_keys: Vec<i64> = session
                            .get("benchChampions")
                            .and_then(|v| v.as_array())
                            .map(|arr| {
                                arr.iter()
                                    .filter_map(|b| {
                                        b.as_i64()
                                            .or_else(|| b.get("championId").and_then(|v| v.as_i64()))
                                    })
                                    .filter(|&id| id > 0)
                                    .collect()
                            })
                            .unwrap_or_default();

                        if bench_keys.is_empty() {
                            if let Some(arr) =
                                session.get("benchChampionIds").and_then(|v| v.as_array())
                            {
                                bench_keys = arr
                                    .iter()
                                    .filter_map(|v| v.as_i64())
                                    .filter(|&id| id > 0)
                                    .collect();
                            }
                        }

                        let offered_keys =
                            fetch_offered_cards(client, &base_url, &auth_header, &session).await;

                        let rerolls = session
                            .get("rerollsRemaining")
                            .and_then(|v| v.as_u64())
                            .unwrap_or(0) as u32;

                        let mut local_action_id: Option<i64> = None;
                        if let Some(groups) = session.get("actions").and_then(|v| v.as_array()) {
                            for g in groups {
                                if let Some(arr) = g.as_array() {
                                    for act in arr {
                                        let actor = act
                                            .get("actorCellId")
                                            .and_then(|v| v.as_i64())
                                            .unwrap_or(-2);
                                        let atype =
                                            act.get("type").and_then(|v| v.as_str()).unwrap_or("");
                                        let done = act
                                            .get("completed")
                                            .and_then(|v| v.as_bool())
                                            .unwrap_or(false);
                                        if actor == local_cell && atype != "ban" && !done {
                                            local_action_id =
                                                act.get("id").and_then(|v| v.as_i64());
                                        }
                                    }
                                }
                            }
                        }

                        // AUTO-PICK INITIAL FAVORITE CARD OR INSTANT BENCH SNIPE (multi-favorite safe!)
                        // Skips unowned/locked bench champions automatically and immediately tries the NEXT starred favorite!
                        let mut auto_picked_champ_key: Option<i64> = None;
                        if auto_pick_favs && !fav_champ_keys.is_empty() {
                            let cur_rank = champ_id
                                .and_then(|cid| fav_champ_keys.iter().position(|&k| k == cid));
                            let mut candidate_favs: Vec<(i64, bool)> = Vec::new();
                            for (rank, &fav_key) in fav_champ_keys.iter().enumerate() {
                                if let Some(cr) = cur_rank {
                                    if rank >= cr {
                                        break;
                                    }
                                }
                                if Some(fav_key) == champ_id || skip_bench_keys.contains(&fav_key) {
                                    continue;
                                }
                                let in_offered = offered_keys.contains(&fav_key);
                                let in_bench = bench_keys.contains(&fav_key);
                                if in_offered || in_bench {
                                    candidate_favs.push((fav_key, in_bench));
                                }
                            }

                            if !candidate_favs.is_empty() {
                                let pickable_set =
                                    fetch_pickable_champion_set(client, &base_url, &auth_header)
                                        .await;
                                for (fav_key, in_bench) in candidate_favs {
                                    if let Some(ref pickable) = pickable_set {
                                        if !pickable.contains(&fav_key) {
                                            failed_bench_out.push(fav_key);
                                            continue;
                                        }
                                    }
                                    let ok = lcu_try_select_card_or_bench(
                                        client,
                                        &base_url,
                                        &auth_header,
                                        fav_key,
                                        local_action_id,
                                        in_bench,
                                        true,
                                    )
                                    .await;
                                    if ok {
                                        auto_picked_champ_key = Some(fav_key);
                                        break;
                                    } else {
                                        failed_bench_out.push(fav_key);
                                    }
                                }
                            }
                        }

                        let has_offered = !offered_keys.is_empty();
                        return LeagueStatus {
                            connected: true,
                            phase: "champ_select".to_string(),
                            champion_key: auto_picked_champ_key.or(champ_id),
                            selected_skin_id,
                            owned_skins,
                            spell1_id,
                            spell2_id,
                            ally_champion_keys: ally_keys,
                            teammates,
                            bench_enabled,
                            bench_champion_keys: bench_keys,
                            offered_champion_keys: offered_keys,
                            rerolls_remaining: rerolls,
                            can_pick_any: local_action_id.is_some() || has_offered,
                            local_pick_action_id: local_action_id,
                            game_mode: Some("ARAM: Mayhem".to_string()),
                            auto_picked_champ_key,
                            ..Default::default()
                        };
                    }
                }
            }
        }

        // 2b. Check Ready-Check (Match Found popup!) & Queue Search State
        let mut ready_active = false;
        let mut ready_resp = "None".to_string();
        if let Ok(rc_res) = client
            .get(format!("{}/lol-matchmaking/v1/ready-check", base_url))
            .header("Authorization", &auth_header)
            .send()
            .await
        {
            if rc_res.status().is_success() {
                if let Ok(rc) = rc_res.json::<Value>().await {
                    let st = rc.get("state").and_then(|v| v.as_str()).unwrap_or("");
                    if st == "InProgress" {
                        ready_active = true;
                        ready_resp = rc
                            .get("playerResponse")
                            .and_then(|v| v.as_str())
                            .unwrap_or("None")
                            .to_string();

                        // Instant Auto-Accept if enabled!
                        if auto_accept && ready_resp == "None" {
                            let _ = client
                                .post(format!(
                                    "{}/lol-matchmaking/v1/ready-check/accept",
                                    base_url
                                ))
                                .header("Authorization", &auth_header)
                                .header("Content-Length", "0")
                                .send()
                                .await;
                            ready_resp = "Accepted".to_string();
                        }
                    }
                }
            }
        }

        let mut in_queue = false;
        let mut queue_time = 0u64;
        if let Ok(q_res) = client
            .get(format!(
                "{}/lol-lobby/v2/lobby/matchmaking/search-state",
                base_url
            ))
            .header("Authorization", &auth_header)
            .send()
            .await
        {
            if q_res.status().is_success() {
                if let Ok(qj) = q_res.json::<Value>().await {
                    let ss = qj
                        .get("searchState")
                        .and_then(|v| v.as_str())
                        .unwrap_or("");
                    if ss == "Searching" || ss == "Found" {
                        in_queue = true;
                        queue_time = qj
                            .get("timeInQueue")
                            .and_then(|v| v.as_f64())
                            .unwrap_or(0.0) as u64;
                    }
                }
            }
        }

        if ready_active {
            return LeagueStatus {
                connected: true,
                phase: "ready_check".to_string(),
                ready_check_active: true,
                ready_check_response: ready_resp,
                in_queue: true,
                queue_time,
                ..Default::default()
            };
        }

        if in_queue {
            return LeagueStatus {
                connected: true,
                phase: "matchmaking".to_string(),
                in_queue: true,
                queue_time,
                ..Default::default()
            };
        }

        // 2c. General LCU client connected check + reliable End-Of-Game Win/Loss stats!
        if let Ok(resp) = client
            .get(format!("{}/lol-gameflow/v1/gameflow-phase", base_url))
            .header("Authorization", &auth_header)
            .send()
            .await
        {
            if resp.status().is_success() {
                let gf_phase = resp.text().await.unwrap_or_default();
                let mut last_eog_result: Option<EogMatchResult> = None;

                if gf_phase.contains("EndOfGame")
                    || gf_phase.contains("WaitingForStats")
                    || gf_phase.contains("Lobby")
                {
                    if let Ok(eog_resp) = client
                        .get(format!(
                            "{}/lol-end-of-game/v1/eog-stats-block",
                            base_url
                        ))
                        .header("Authorization", &auth_header)
                        .send()
                        .await
                    {
                        if eog_resp.status().is_success() {
                            if let Ok(eog) = eog_resp.json::<Value>().await {
                                let game_id = eog
                                    .get("gameId")
                                    .and_then(|v| v.as_i64())
                                    .unwrap_or(0);
                                if game_id > 0 {
                                    if let Some(lp) = eog.get("localPlayer") {
                                        let stats = lp.get("stats");
                                        let stat_i = |k: &str| -> i64 {
                                            stats
                                                .and_then(|s| s.get(k))
                                                .and_then(|v| v.as_i64())
                                                .unwrap_or(0)
                                        };
                                        let won = stat_i("WIN") > 0;
                                        let mut items = Vec::new();
                                        for slot in ["ITEM0", "ITEM1", "ITEM2", "ITEM3", "ITEM4", "ITEM5"] {
                                            let iid = stat_i(slot);
                                            if iid > 0 && iid != 2052 {
                                                items.push(iid);
                                            }
                                        }
                                        last_eog_result = Some(EogMatchResult {
                                            game_id,
                                            champion_key: lp
                                                .get("championId")
                                                .and_then(|v| v.as_i64())
                                                .unwrap_or(0),
                                            result: if won {
                                                "Win".to_string()
                                            } else {
                                                "Lose".to_string()
                                            },
                                            kills: stat_i("CHAMPIONS_KILLED").max(0) as u32,
                                            deaths: stat_i("NUM_DEATHS").max(0) as u32,
                                            assists: stat_i("ASSISTS").max(0) as u32,
                                            duration: eog
                                                .get("gameLength")
                                                .and_then(|v| v.as_u64())
                                                .unwrap_or(0),
                                            items,
                                        });
                                    }
                                }
                            }
                        }
                    }
                }

                return LeagueStatus {
                    connected: true,
                    phase: "lobby".to_string(),
                    last_eog_result,
                    ..Default::default()
                };
            }
        }
    }

    LeagueStatus::default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_live_player_stats_semantic_eq() {
        let mut a = LivePlayerStats {
            current_gold: 1005,
            ability_power: 120,
            ..Default::default()
        };
        let b = LivePlayerStats {
            current_gold: 1018, // same 25g bucket -> no noisy re-render!
            ability_power: 120,
            ..Default::default()
        };
        assert!(a.semantically_eq(&b));
        a.current_gold = 1040;
        assert!(!a.semantically_eq(&b));
    }

    #[test]
    fn test_read_lol_hud_config_valid_bounds() {
        let cfg = read_lol_hud_config();
        assert!((0.0..=1.0).contains(&cfg.global_scale));
        assert!(cfg.width >= 800 && cfg.height >= 600);
    }
}
