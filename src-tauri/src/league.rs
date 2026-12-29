use base64::Engine;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

/// ARAM: Mayhem official Riot Queue IDs (2400 = ARAM: Mayhem, 2450 = ARAM: Mayhem Classic).
pub const QUEUE_ID_ARAM_MAYHEM: i64 = 2400;
pub const QUEUE_ID_ARAM_MAYHEM_CLASSIC: i64 = 2450;

pub fn is_mayhem_queue(queue_id: Option<i64>) -> bool {
    matches!(
        queue_id,
        Some(QUEUE_ID_ARAM_MAYHEM) | Some(QUEUE_ID_ARAM_MAYHEM_CLASSIC)
    )
}

static CUSTOM_LOL_INSTALL_DIR: OnceLock<Mutex<Option<PathBuf>>> = OnceLock::new();

pub fn set_custom_league_install_dir(path: Option<String>) {
    let lock = CUSTOM_LOL_INSTALL_DIR.get_or_init(|| Mutex::new(None));
    let parsed = path
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .map(PathBuf::from);
    if let Ok(mut guard) = lock.lock() {
        *guard = parsed;
    }
    invalidate_lockfile_dir_cache();
}

fn get_custom_league_install_dir() -> Option<PathBuf> {
    CUSTOM_LOL_INSTALL_DIR
        .get()
        .and_then(|m| m.lock().ok())
        .and_then(|g| g.clone())
}

struct LockDirCache {
    dir: Option<PathBuf>,
    at: Instant,
}

static LOCK_DIR_CACHE: OnceLock<Mutex<LockDirCache>> = OnceLock::new();

fn lock_dir_cache() -> &'static Mutex<LockDirCache> {
    LOCK_DIR_CACHE.get_or_init(|| {
        Mutex::new(LockDirCache {
            dir: None,
            at: Instant::now() - Duration::from_secs(120),
        })
    })
}

fn invalidate_lockfile_dir_cache() {
    if let Some(c) = LOCK_DIR_CACHE.get() {
        if let Ok(mut g) = c.lock() {
            g.at = Instant::now() - Duration::from_secs(120);
        }
    }
}

fn cached_league_install_dir() -> Option<PathBuf> {
    let mut g = lock_dir_cache().lock().ok()?;
    let cached_valid = g
        .dir
        .as_ref()
        .map(|d| d.join("lockfile").is_file() || d.join("Config").is_dir())
        .unwrap_or(false);
    if cached_valid && g.at.elapsed() < Duration::from_secs(60) {
        return g.dir.clone();
    }
    let found = find_league_install_dir();
    g.dir = found.clone();
    g.at = Instant::now();
    found
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OwnedSkin {
    pub id: i64,
    pub skin_num: i64,
    pub name: String,
    pub is_chroma: bool,
    #[serde(default)]
    pub colors: Vec<String>,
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
    pub armor_pen_flat: i32,
    pub armor_pen_pct: i32,
    pub magic_pen_flat: i32,
    pub magic_pen_pct: i32,
    pub lifesteal: i32,
    pub omnivamp: i32,
    #[serde(default)]
    pub heal_shield_power: i32,
    pub tenacity: i32,
    pub move_speed: i32,
    pub attack_range: i32,
    pub hp_regen: i32,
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
            && self.armor_pen_flat == other.armor_pen_flat
            && self.armor_pen_pct == other.armor_pen_pct
            && self.magic_pen_flat == other.magic_pen_flat
            && self.magic_pen_pct == other.magic_pen_pct
            && self.lifesteal == other.lifesteal
            && self.omnivamp == other.omnivamp
            && self.heal_shield_power == other.heal_shield_power
            && self.tenacity == other.tenacity
            && (self.move_speed / 5) == (other.move_speed / 5)
            && self.attack_range == other.attack_range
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
    pub summoner_spell_1: String,
    pub summoner_spell_2: String,
    pub items: Vec<i64>,
    #[serde(default)]
    pub skin_id: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChampionBgSkin {
    pub id: i64,
    pub skin_num: i64,
    pub name: String,
    pub owned: bool,
    pub is_base: bool,
    pub rarity: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OwnedIconItem {
    pub id: i64,
    pub title: String,
    pub is_classic: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RiotAccountDetails {
    pub connected: bool,
    pub profile: Option<SummonerProfile>,
    pub rp: i64,
    pub blue_essence: i64,
    pub orange_essence: i64,
    pub honor_level: u32,
    pub honor_checkpoint: u32,
    pub availability: String,
    pub status_message: String,
    pub background_skin_id: i64,
    pub ranked_solo: String,
    pub ranked_flex: String,
    pub hovercard_tier: String,
    pub regalia_crest_type: String,
    pub regalia_prestige_crest: i64,
    pub challenge_title: String,
    pub selected_title_id: String,
    pub selected_challenge_ids: Vec<i64>,
    pub banner_accent: String,
    pub challenge_level: String,
    pub challenge_points: i64,
    pub owned_champions_count: u32,
    pub owned_skins_count: u32,
    pub owned_icons_count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LolHudConfig {
    pub found: bool,
    pub global_scale: f64,
    pub minimap_scale: f64,
    pub flip_minimap: bool,
    pub width: u32,
    pub height: u32,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SummonerProfile {
    pub summoner_id: i64,
    pub puuid: String,
    pub riot_id: String,
    pub game_name: String,
    pub tag_line: String,
    pub profile_icon_id: i64,
    pub summoner_level: u32,
    pub region: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PartyMember {
    pub summoner_id: i64,
    pub puuid: String,
    pub riot_id: String,
    pub game_name: String,
    pub profile_icon_id: i64,
    pub is_leader: bool,
    pub ready: bool,
    pub is_me: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PartyLobbyState {
    #[serde(default)]
    pub party_hash: String,
    pub queue_id: i64,
    pub queue_name: String,
    pub can_start_activity: bool,
    pub is_local_leader: bool,
    pub members: Vec<PartyMember>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OnlineFriend {
    pub summoner_id: i64,
    pub puuid: String,
    pub riot_id: String,
    pub game_name: String,
    pub icon: i64,
    pub availability: String,
    pub status_message: String,
    pub product: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FriendPreview {
    pub ok: bool,
    pub summoner_id: i64,
    pub top_champion_keys: Vec<i64>,
    pub mastery_points: Vec<i64>,
    #[serde(default)]
    pub background_skin_id: Option<i64>,
    #[serde(default)]
    pub summoner_level: Option<i64>,
    #[serde(default)]
    pub winrate: Option<i32>,
    #[serde(default)]
    pub avg_kda: Option<String>,
    #[serde(default)]
    pub games: i32,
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
    pub augment_ids: Vec<i64>,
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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LcuMatchDetailPayload {
    pub ok: bool,
    pub game_id: i64,
    pub duration: u64,
    pub queue_id: i64,
    pub local_team_id: i64,
    pub players: Vec<EogPlayerStats>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EogPlayerStats {
    pub summoner_name: String,
    pub riot_id: String,
    pub champion_key: i64,
    pub team_id: i64,
    pub is_local: bool,
    pub kills: u32,
    pub deaths: u32,
    pub assists: u32,
    pub damage_to_champs: i64,
    pub damage_taken: i64,
    pub total_heal: i64,
    pub total_shielded: i64,
    pub cc_time: i64,
    pub gold_earned: i64,
    pub cs: u32,
    pub largest_multi_kill: u32,
    pub items: Vec<i64>,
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
    pub local_team_id: i64,
    pub players: Vec<EogPlayerStats>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HonorPlayerCandidate {
    pub summoner_id: i64,
    pub puuid: String,
    pub summoner_name: String,
    pub champion_key: i64,
    pub champion_name: String,
    pub skin_num: i64,
    pub is_ally: bool,
    pub honored: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HonorBallot {
    pub game_id: i64,
    pub votes_remaining: u32,
    pub votes_total: u32,
    pub allies: Vec<HonorPlayerCandidate>,
    pub opponents: Vec<HonorPlayerCandidate>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ScoutedTag {
    pub label: String,
    pub tone: String, // "good" | "warn" | "bad" | "info"
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ScoutedPlayer {
    pub puuid: String,
    pub summoner_id: i64,
    pub riot_id: String,
    pub summoner_name: String,
    pub profile_icon_id: i64,
    pub summoner_level: u32,
    pub team_id: i64, // 100 = blue/ally-side, 200 = red/enemy-side
    pub is_ally: bool,
    pub is_me: bool,
    pub champion_key: i64,
    pub spell1_id: i64,
    pub spell2_id: i64,
    pub solo_tier: String,
    pub solo_division: String,
    pub solo_lp: i64,
    pub solo_wins: u32,
    pub solo_losses: u32,
    pub flex_tier: String,
    pub flex_division: String,
    pub mastery_level: u32,
    pub mastery_points: i64,
    pub top_mastery_keys: Vec<i64>,
    pub recent_games: u32,
    pub recent_wins: u32,
    pub recent_avg_kills: f32,
    pub recent_avg_deaths: f32,
    pub recent_avg_assists: f32,
    pub tags: Vec<ScoutedTag>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MatchScoutingPayload {
    pub ok: bool,
    pub game_id: i64,
    pub queue_id: Option<i64>,
    pub players: Vec<ScoutedPlayer>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LeagueStatus {
    pub connected: bool,
    /// Normalized UI phase: "offline" | "menu" | "lobby" | "matchmaking" | "ready_check" | "champ_select" | "game_start" | "loading" | "in_game" | "reconnect" | "end_of_game" | "error"
    pub phase: String,
    /// Exact raw string returned by LCU `/lol-gameflow/v1/gameflow-phase` (e.g. "None", "Lobby", "ChampSelect", "EndOfGame")
    pub raw_gameflow_phase: String,
    pub game_id: Option<i64>,
    pub queue_id: Option<i64>,
    pub client_patch: Option<String>,
    pub ready_check_active: bool,
    pub ready_check_response: String, // "None" | "Accepted" | "Declined"
    pub in_queue: bool,
    pub queue_time: u64,
    pub champion_key: Option<i64>,
    pub champion_name: Option<String>,
    pub selected_skin_id: Option<i64>,
    #[serde(default)]
    pub selected_skin_num: Option<i64>,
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
    pub summoner_profile: Option<SummonerProfile>,
    pub party_lobby: Option<PartyLobbyState>,
    pub honor_ballot: Option<HonorBallot>,
}

impl LeagueStatus {
    /// Semantic comparison ignoring volatile `game_time` so we don't re-render both React windows every second in-game!
    pub fn semantically_eq(&self, other: &Self) -> bool {
        self.connected == other.connected
            && self.phase == other.phase
            && self.raw_gameflow_phase == other.raw_gameflow_phase
            && self.game_id == other.game_id
            && self.queue_id == other.queue_id
            && self.client_patch == other.client_patch
            && self.ready_check_active == other.ready_check_active
            && self.ready_check_response == other.ready_check_response
            && self.in_queue == other.in_queue
            && (!self.in_queue || self.queue_time == other.queue_time)
            && self.champion_key == other.champion_key
            && self.champion_name == other.champion_name
            && self.selected_skin_id == other.selected_skin_id
            && self.selected_skin_num == other.selected_skin_num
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
            && self.summoner_profile == other.summoner_profile
            && self.party_lobby == other.party_lobby
            && self.honor_ballot == other.honor_ballot
    }
}

impl Default for LeagueStatus {
    fn default() -> Self {
        Self {
            connected: false,
            phase: "offline".to_string(),
            raw_gameflow_phase: "Offline".to_string(),
            game_id: None,
            queue_id: None,
            client_patch: None,
            ready_check_active: false,
            ready_check_response: "None".to_string(),
            in_queue: false,
            queue_time: 0,
            champion_key: None,
            champion_name: None,
            selected_skin_id: None,
            selected_skin_num: None,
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
            summoner_profile: None,
            party_lobby: None,
            honor_ballot: None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SelectSource {
    Action,
    Bench,
    OfferedCard,
}

#[derive(Debug, Clone)]
pub struct AutoPickPlan {
    pub candidates: Vec<(i64, SelectSource)>,
    pub local_action_id: Option<i64>,
}

/// Lightweight per-poller cache so the 150ms Champ Select tick ONLY fetches fast session/bench/actions
/// while slow metadata (summoner names, skins, swaps, queue id, pickable pool, patch, profile) refreshes lazily!
#[derive(Default)]
pub struct ChampSelectCache {
    pub summoner_cache: HashMap<i64, (String, String)>,
    pub skins_champ_id: Option<i64>,
    pub skins_fetched_at: Option<Instant>,
    pub cached_skins: Vec<OwnedSkin>,
    pub swaps_fetched_at: Option<Instant>,
    pub cached_swap_endpoint: String,
    pub cached_swaps: Vec<Value>,
    pub queue_fetched_at: Option<Instant>,
    pub cached_queue_id: Option<i64>,
    pub cached_queue_name: Option<String>,
    pub pickable_fetched_at: Option<Instant>,
    pub cached_pickable: Option<HashSet<i64>>,
    pub patch_fetched_at: Option<Instant>,
    pub cached_client_patch: Option<String>,
    pub profile_fetched_at: Option<Instant>,
    pub cached_profile: Option<SummonerProfile>,
    pub cached_game_id: Option<i64>,
    pub game_id_fetched_at: Option<Instant>,
    pub cached_selected_skin_id: Option<i64>,
    pub cached_selected_skin_num: Option<i64>,
    pub champ_names: HashMap<i64, String>,
    pub last_in_champ_select: bool,
    pub last_was_in_game: bool,
}

impl ChampSelectCache {
    pub fn reset_lobby_caches(&mut self) {
        self.skins_champ_id = None;
        self.skins_fetched_at = None;
        self.cached_skins.clear();
        self.swaps_fetched_at = None;
        self.cached_swaps.clear();
        self.queue_fetched_at = None;
        self.cached_queue_id = None;
        self.cached_queue_name = None;
        self.pickable_fetched_at = None;
        self.cached_pickable = None;
        self.last_in_champ_select = false;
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
    pub protocol: String,
}

impl LockfileInfo {
    pub fn base_url(&self) -> String {
        format!("{}://127.0.0.1:{}", self.protocol, self.port)
    }
    pub fn auth_header(&self) -> String {
        let token =
            base64::engine::general_purpose::STANDARD.encode(format!("riot:{}", self.password));
        format!("Basic {}", token)
    }
}

/// Parses Riot `lockfile` (`process:pid:port:password:protocol`) safely even if `password` contains `:`.
pub fn parse_lockfile_contents(raw: &str) -> Option<LockfileInfo> {
    let parts: Vec<&str> = raw.trim().split(':').collect();
    if parts.len() < 5 {
        return None;
    }
    let port = parts[2].trim();
    if port.is_empty() || !port.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let proto_raw = parts.last()?.trim().to_ascii_lowercase();
    let protocol = if proto_raw == "http" {
        "http".to_string()
    } else {
        "https".to_string()
    };
    let password = parts[3..parts.len() - 1].join(":");
    if password.is_empty() {
        return None;
    }
    Some(LockfileInfo {
        port: port.to_string(),
        password,
        protocol,
    })
}

fn collect_league_candidate_dirs() -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = Vec::new();
    let mut push_unique = |p: PathBuf| {
        if !dirs.iter().any(|existing| existing == &p) {
            dirs.push(p);
        }
    };

    // 1. User-configured manual install path from config.json
    if let Some(custom) = get_custom_league_install_dir() {
        push_unique(custom);
    }

    // 2. Official RiotClientInstalls.json
    let riot_installs = PathBuf::from(r"C:\ProgramData\Riot Games\RiotClientInstalls.json");
    if let Ok(raw) = fs::read_to_string(&riot_installs) {
        if let Ok(json) = serde_json::from_str::<Value>(&raw) {
            if let Some(assoc) = json.get("associated_client").and_then(|v| v.as_object()) {
                for (client_path, _) in assoc {
                    let lower = client_path.to_lowercase();
                    if lower.contains("league of legends") {
                        push_unique(PathBuf::from(client_path.replace('/', "\\")));
                    }
                }
            }
        }
    }

    // 3. Common environment paths
    for env_key in ["LOCALAPPDATA", "PROGRAMFILES", "PROGRAMFILES(X86)"] {
        if let Ok(base) = std::env::var(env_key) {
            push_unique(
                PathBuf::from(base)
                    .join("Riot Games")
                    .join("League of Legends"),
            );
        }
    }

    // 4. Scan all drive letters C:..=Z: (covers F:, G:, etc. even if RiotClientInstalls.json is stale)
    for letter in b'C'..=b'Z' {
        let drive = letter as char;
        push_unique(PathBuf::from(format!(r"{}:\Riot Games\League of Legends", drive)));
        push_unique(PathBuf::from(format!(
            r"{}:\Riot\Riot Games\League of Legends",
            drive
        )));
    }

    dirs
}

pub fn find_league_install_dir() -> Option<PathBuf> {
    let candidates = collect_league_candidate_dirs();
    // Prefer an existing folder that currently contains a live `lockfile`
    if let Some(live) = candidates.iter().find(|p| p.join("lockfile").exists()) {
        return Some(live.clone());
    }
    // Next prefer an existing folder that has a `Config` subdirectory (avoids stale moved folders)
    if let Some(with_cfg) = candidates.iter().find(|p| p.join("Config").exists()) {
        return Some(with_cfg.clone());
    }
    candidates.into_iter().find(|p| p.exists())
}

pub fn read_lockfile() -> Option<LockfileInfo> {
    let dir = cached_league_install_dir()?;
    let raw = fs::read_to_string(dir.join("lockfile")).ok()?;
    parse_lockfile_contents(&raw)
}

/// Builds a reqwest Client scoped STRICTLY to Riot's self-signed localhost (`127.0.0.1`) APIs
/// (LCU lockfile port & Live Client Data `:2999`). NEVER use this client for external HTTPS hosts!
pub fn build_local_lcu_client() -> Client {
    Client::builder()
        .danger_accept_invalid_certs(true)
        .pool_idle_timeout(Duration::from_secs(30))
        .connect_timeout(Duration::from_millis(800))
        .timeout(Duration::from_millis(1800))
        .build()
        .unwrap_or_else(|_| Client::new())
}

/// Normalize Riot `/lol-patch/v1/game-version` (e.g. `"\"16.24.640.1234\""`) -> `"16.24.1"`.
pub fn normalize_client_patch(raw: &str) -> Option<String> {
    let trimmed = raw.trim().trim_matches('"').trim();
    let mut parts = trimmed.split('.');
    let major: u32 = parts.next()?.parse().ok()?;
    let minor: u32 = parts.next()?.parse().ok()?;
    Some(format!("{}.{}.1", major, minor))
}

pub fn normalize_game_mode_label(raw: &str, queue_id: Option<i64>) -> Option<String> {
    if let Some(qid) = queue_id {
        if let Some(lbl) = queue_display_name(Some(qid), None) {
            return Some(lbl);
        }
    }
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let upper = trimmed.to_ascii_uppercase();
    let mapped = match upper.as_str() {
        "KIWI" | "ARAM_MAYHEM" | "ARAMMAYHEM" | "MAYHEM" => "ARAM: Mayhem",
        "CHERRY" | "ARENA" => "Arena",
        "ARAM" => "ARAM",
        "SWIFTPLAY" | "QUICKPLAY" => "Swiftplay",
        "ULTBOOK" => "Ultimate Spellbook",
        "URF" | "ARURF" => "URF",
        "STRAWBERRY" => "Swarm",
        "CLASSIC" => "Summoner's Rift",
        "PRACTICETOOL" => "Tryb Treningowy",
        "TUTORIAL" => "Samouczek",
        _ => return Some(trimmed.to_string()),
    };
    Some(mapped.to_string())
}

pub fn queue_display_name(queue_id: Option<i64>, raw_name: Option<&str>) -> Option<String> {
    match queue_id {
        Some(QUEUE_ID_ARAM_MAYHEM) => Some("ARAM: Mayhem".to_string()),
        Some(QUEUE_ID_ARAM_MAYHEM_CLASSIC) => Some("ARAM: Mayhem Classic".to_string()),
        Some(450) => Some("Klasyczny ARAM".to_string()),
        Some(420) => Some("Ranked Solo/Duo".to_string()),
        Some(440) => Some("Ranked Flex".to_string()),
        Some(400) => Some("Normal Draft".to_string()),
        Some(480) | Some(490) => Some("Swiftplay".to_string()),
        Some(1700) => Some("Arena".to_string()),
        Some(other) => {
            if let Some(name) = raw_name.map(str::trim).filter(|s| !s.is_empty()) {
                Some(name.to_string())
            } else {
                Some(format!("Kolejka #{}", other))
            }
        }
        None => raw_name
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string()),
    }
}

/// 1:1 mapping from Riot LCU `/lol-gameflow/v1/gameflow-phase` to normalized UI phase + clean raw string.
pub fn map_gameflow_phase(raw_response: &str) -> (&'static str, String) {
    let clean = raw_response.trim().trim_matches('"').trim();
    let normalized = match clean {
        "None" => "menu",
        "Lobby" | "CheckedIntoTournament" => "lobby",
        "Matchmaking" => "matchmaking",
        "ReadyCheck" => "ready_check",
        "ChampSelect" => "champ_select",
        "GameStart" => "game_start",
        "InProgress" => "loading",
        "Reconnect" => "reconnect",
        "PreEndOfGame" | "EndOfGame" | "WaitingForStats" => "end_of_game",
        "TerminatedInError" | "FailedToLaunch" => "error",
        _ => "menu",
    };
    (normalized, clean.to_string())
}

async fn format_lcu_http_error(resp: reqwest::Response) -> String {
    let status = resp.status();
    let body = resp.text().await.unwrap_or_default();
    if let Ok(json) = serde_json::from_str::<Value>(&body) {
        if let Some(msg) = json
            .get("message")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            return format!("HTTP {}: {}", status.as_u16(), msg);
        }
    }
    let clean = body.trim();
    if !clean.is_empty() && clean.len() <= 140 {
        format!("HTTP {}: {}", status.as_u16(), clean)
    } else {
        format!("HTTP {}", status.as_u16())
    }
}

async fn fetch_champ_select_session_json(
    client: &Client,
    base_url: &str,
    auth_header: &str,
) -> Option<Value> {
    for ep in [
        "/lol-champ-select/v1/session",
        "/lol-lobby-team-builder/champ-select/v1/session",
    ] {
        if let Ok(resp) = client
            .get(format!("{}{}", base_url, ep))
            .header("Authorization", auth_header)
            .send()
            .await
        {
            let status = resp.status();
            if status.is_success() {
                if let Ok(val) = resp.json::<Value>().await {
                    return Some(val);
                }
            }
            if status.as_u16() != 404 {
                break;
            }
        }
    }
    None
}

async fn fetch_gameflow_queue_info(
    client: &Client,
    base_url: &str,
    auth_header: &str,
) -> (Option<i64>, Option<String>) {
    if let Ok(resp) = client
        .get(format!("{}/lol-gameflow/v1/session", base_url))
        .header("Authorization", auth_header)
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(val) = resp.json::<Value>().await {
                let queue = val.get("gameData").and_then(|g| g.get("queue"));
                let qid = queue.and_then(|q| q.get("id")).and_then(|v| v.as_i64());
                let raw_name = queue
                    .and_then(|q| q.get("name").or_else(|| q.get("description")))
                    .and_then(|v| v.as_str());
                return (qid, queue_display_name(qid, raw_name));
            }
        }
    }
    (None, None)
}

async fn fetch_client_patch(
    client: &Client,
    base_url: &str,
    auth_header: &str,
) -> Option<String> {
    if let Ok(resp) = client
        .get(format!("{}/lol-patch/v1/game-version", base_url))
        .header("Authorization", auth_header)
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(raw) = resp.text().await {
                return normalize_client_patch(&raw);
            }
        }
    }
    None
}

pub fn parse_lol_hud_config_contents(
    persisted_raw: Option<&str>,
    game_cfg_raw: Option<&str>,
) -> LolHudConfig {
    let mut global_scale: Option<f64> = None;
    let mut minimap_scale_opt: Option<f64> = None;
    let mut flip_minimap_opt: Option<bool> = None;
    let mut width: u32 = 1920;
    let mut height: u32 = 1080;
    let mut source = String::new();

    if let Some(raw) = persisted_raw {
        if let Ok(json) = serde_json::from_str::<Value>(raw) {
            if let Some(files) = json.get("files").and_then(|v| v.as_array()) {
                for f in files {
                    if let Some(sections) = f.get("sections").and_then(|v| v.as_array()) {
                        for s in sections {
                            let sname = s.get("name").and_then(|v| v.as_str()).unwrap_or("");
                            if sname.eq_ignore_ascii_case("HUD") {
                                if let Some(settings) = s.get("settings").and_then(|v| v.as_array())
                                {
                                    for st in settings {
                                        let key =
                                            st.get("name").and_then(|v| v.as_str()).unwrap_or("");
                                        let val = st.get("value");
                                        let parse_num = || -> Option<f64> {
                                            val.and_then(|v| v.as_str())
                                                .and_then(|s| s.trim().parse::<f64>().ok())
                                                .or_else(|| val.and_then(|v| v.as_f64()))
                                        };
                                        let parse_bool = || -> Option<bool> {
                                            if let Some(b) = val.and_then(|v| v.as_bool()) {
                                                return Some(b);
                                            }
                                            if let Some(s) = val.and_then(|v| v.as_str()) {
                                                let t = s.trim().to_ascii_lowercase();
                                                if t == "true" {
                                                    return Some(true);
                                                }
                                                if t == "false" {
                                                    return Some(false);
                                                }
                                            }
                                            parse_num().map(|n| n >= 0.5)
                                        };
                                        if key == "GlobalScale" {
                                            if let Some(parsed) = parse_num() {
                                                global_scale = Some(parsed.clamp(0.0, 1.0));
                                                source = "PersistedSettings.json".to_string();
                                            }
                                        } else if key == "MinimapScale" {
                                            if let Some(parsed) = parse_num() {
                                                minimap_scale_opt = Some(parsed.clamp(0.0, 3.0));
                                            }
                                        } else if key == "FlipMiniMap" {
                                            if let Some(parsed) = parse_bool() {
                                                flip_minimap_opt = Some(parsed);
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

    if let Some(raw) = game_cfg_raw {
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
            } else if global_scale.is_none() && trimmed.starts_with("GlobalScale=") {
                if let Some(v) = trimmed.strip_prefix("GlobalScale=") {
                    if let Ok(n) = v.trim().parse::<f64>() {
                        global_scale = Some(n.clamp(0.0, 1.0));
                        source = "game.cfg".to_string();
                    }
                }
            } else if minimap_scale_opt.is_none() && trimmed.starts_with("MinimapScale=") {
                if let Some(v) = trimmed.strip_prefix("MinimapScale=") {
                    if let Ok(n) = v.trim().parse::<f64>() {
                        minimap_scale_opt = Some(n.clamp(0.0, 3.0));
                    }
                }
            } else if flip_minimap_opt.is_none() && trimmed.starts_with("FlipMiniMap=") {
                if let Some(v) = trimmed.strip_prefix("FlipMiniMap=") {
                    let t = v.trim().to_ascii_lowercase();
                    if t == "true" || t == "1" {
                        flip_minimap_opt = Some(true);
                    } else if t == "false" || t == "0" {
                        flip_minimap_opt = Some(false);
                    } else if let Ok(n) = t.parse::<f64>() {
                        flip_minimap_opt = Some(n >= 0.5);
                    }
                }
            }
        }
    }

    let minimap_scale = minimap_scale_opt.unwrap_or(1.0);
    let flip_minimap = flip_minimap_opt.unwrap_or(false);

    match global_scale {
        Some(gs) => LolHudConfig {
            found: true,
            global_scale: gs,
            minimap_scale,
            flip_minimap,
            width,
            height,
            source,
        },
        None => LolHudConfig {
            found: false,
            global_scale: 0.5,
            minimap_scale,
            flip_minimap,
            width,
            height,
            source: "default".to_string(),
        },
    }
}

/// Read user's real LoL HUD GlobalScale + Resolution from Config/PersistedSettings.json (with game.cfg fallback).
pub fn read_lol_hud_config() -> LolHudConfig {
    let (persisted_raw, game_cfg_raw) = match find_league_install_dir() {
        Some(dir) => (
            fs::read_to_string(dir.join("Config").join("PersistedSettings.json")).ok(),
            fs::read_to_string(dir.join("Config").join("game.cfg")).ok(),
        ),
        None => (None, None),
    };
    parse_lol_hud_config_contents(persisted_raw.as_deref(), game_cfg_raw.as_deref())
}

/// Fetch current summoner Riot ID, region, and recent official ARAM / ARAM: Mayhem matches directly from LCU!
/// Fetch full 10-player 5v5 match summary on demand from LCU `/lol-match-history/v1/games/{gameId}`!
pub async fn lcu_fetch_match_detail(client: &Client, game_id: i64) -> LcuMatchDetailPayload {
    let empty = |msg: &str| LcuMatchDetailPayload {
        ok: false,
        game_id,
        duration: 0,
        queue_id: 0,
        local_team_id: 100,
        players: Vec::new(),
        message: msg.to_string(),
    };
    if game_id <= 0 {
        return empty("Brak identyfikatora meczu LCU.");
    }
    let Some(lock) = read_lockfile() else {
        return empty("Klient LoL nie jest uruchomiony.");
    };
    let base = lock.base_url();
    let auth = lock.auth_header();

    let mut local_sid = 0i64;
    let mut local_puuid = String::new();
    if let Ok(r) = client
        .get(format!("{}/lol-summoner/v1/current-summoner", base))
        .header("Authorization", &auth)
        .send()
        .await
    {
        if r.status().is_success() {
            if let Ok(v) = r.json::<Value>().await {
                local_sid = v.get("summonerId").and_then(|x| x.as_i64()).unwrap_or(0);
                local_puuid = v
                    .get("puuid")
                    .and_then(|x| x.as_str())
                    .unwrap_or("")
                    .to_string();
            }
        }
    }

    let resp = match client
        .get(format!("{}/lol-match-history/v1/games/{}", base, game_id))
        .header("Authorization", &auth)
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => r,
        Ok(r) => return empty(&format!("Brak danych meczu w LCU (HTTP {}).", r.status().as_u16())),
        Err(_) => return empty("Nie udało się pobrać szczegółów meczu z LCU."),
    };
    let Ok(val) = resp.json::<Value>().await else {
        return empty("Nieprawidłowa odpowiedź LCU dla szczegółów meczu.");
    };

    let duration = val
        .get("gameDuration")
        .and_then(|v| v.as_u64())
        .unwrap_or(0);
    let queue_id = val.get("queueId").and_then(|v| v.as_i64()).unwrap_or(0);

    let mut idents: HashMap<i64, (String, String, i64, String)> = HashMap::new();
    if let Some(arr) = val.get("participantIdentities").and_then(|v| v.as_array()) {
        for pi in arr {
            let pid = pi.get("participantId").and_then(|v| v.as_i64()).unwrap_or(0);
            if let Some(pl) = pi.get("player") {
                let gname = pl
                    .get("gameName")
                    .and_then(|v| v.as_str())
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .or_else(|| {
                        pl.get("summonerName")
                            .and_then(|v| v.as_str())
                            .map(str::trim)
                            .filter(|s| !s.is_empty())
                    })
                    .unwrap_or("Gracz")
                    .to_string();
                let tag = pl
                    .get("tagLine")
                    .and_then(|v| v.as_str())
                    .map(str::trim)
                    .unwrap_or("");
                let rid = if !tag.is_empty() {
                    format!("{}#{}", gname, tag)
                } else {
                    gname.clone()
                };
                let sid = pl.get("summonerId").and_then(|v| v.as_i64()).unwrap_or(0);
                let puuid = pl
                    .get("puuid")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                idents.insert(pid, (gname, rid, sid, puuid));
            }
        }
    }

    let mut players = Vec::new();
    let mut local_team_id = 100i64;
    if let Some(arr) = val.get("participants").and_then(|v| v.as_array()) {
        for p in arr {
            let pid = p.get("participantId").and_then(|v| v.as_i64()).unwrap_or(0);
            let champion_key = p.get("championId").and_then(|v| v.as_i64()).unwrap_or(0);
            let team_id = p.get("teamId").and_then(|v| v.as_i64()).unwrap_or(100);
            let (summoner_name, riot_id, sid, puuid) = idents
                .get(&pid)
                .cloned()
                .unwrap_or_else(|| (format!("Gracz {}", pid), String::new(), 0, String::new()));
            let is_local = (!local_puuid.is_empty() && puuid == local_puuid)
                || (local_sid > 0 && sid == local_sid);
            if is_local {
                local_team_id = team_id;
            }
            let st = p.get("stats").unwrap_or(&Value::Null);
            let mut items = Vec::new();
            for slot in ["item0", "item1", "item2", "item3", "item4", "item5"] {
                let iid = st.get(slot).and_then(|v| v.as_i64()).unwrap_or(0);
                if iid > 0 && iid != 2052 && iid != 220013 {
                    items.push(iid);
                }
            }
            let cs = st
                .get("totalMinionsKilled")
                .and_then(|v| v.as_u64())
                .unwrap_or(0)
                + st.get("neutralMinionsKilled")
                    .and_then(|v| v.as_u64())
                    .unwrap_or(0);
            players.push(EogPlayerStats {
                summoner_name,
                riot_id,
                champion_key,
                team_id,
                is_local,
                kills: st.get("kills").and_then(|v| v.as_u64()).unwrap_or(0) as u32,
                deaths: st.get("deaths").and_then(|v| v.as_u64()).unwrap_or(0) as u32,
                assists: st.get("assists").and_then(|v| v.as_u64()).unwrap_or(0) as u32,
                damage_to_champs: st
                    .get("totalDamageDealtToChampions")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(0),
                damage_taken: st
                    .get("totalDamageTaken")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(0),
                total_heal: st.get("totalHeal").and_then(|v| v.as_i64()).unwrap_or(0),
                total_shielded: st
                    .get("totalDamageShieldedOnTeammates")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(0),
                cc_time: st
                    .get("timeCCingOthers")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(0),
                gold_earned: st.get("goldEarned").and_then(|v| v.as_i64()).unwrap_or(0),
                cs: cs as u32,
                largest_multi_kill: st
                    .get("largestMultiKill")
                    .and_then(|v| v.as_u64())
                    .unwrap_or(0) as u32,
                items,
            });
        }
    }

    LcuMatchDetailPayload {
        ok: !players.is_empty(),
        game_id,
        duration,
        queue_id,
        local_team_id,
        players,
        message: "OK".to_string(),
    }
}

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
    let mut seen_game_ids: HashSet<i64> = HashSet::new();
    let mut total_scanned = 0usize;
    let mut first_page_error: Option<String> = None;

    const PAGE_SIZE: usize = 20;
    const MAX_SCAN: usize = 100;
    let mut beg_index = 0usize;

    while beg_index < MAX_SCAN {
        let end_index = beg_index + PAGE_SIZE - 1;
        let mh_url = format!(
            "{}/lol-match-history/v1/products/lol/current-summoner/matches?begIndex={}&endIndex={}",
            base, beg_index, end_index
        );
        match client
            .get(&mh_url)
            .header("Authorization", &auth)
            .send()
            .await
        {
            Ok(resp) if resp.status().is_success() => {
                let val = match resp.json::<Value>().await {
                    Ok(v) => v,
                    Err(_) => break,
                };
                let games_arr = val
                    .get("games")
                    .and_then(|g| g.get("games"))
                    .and_then(|v| v.as_array())
                    .or_else(|| val.get("games").and_then(|v| v.as_array()));

                let Some(games) = games_arr else {
                    break;
                };
                if games.is_empty() {
                    break;
                }
                let page_len = games.len();
                total_scanned += page_len;

                for g in games {
                    let queue_id = g.get("queueId").and_then(|v| v.as_i64()).unwrap_or(0);
                    // Strictly ARAM: Mayhem (`2400` & `2450` Classic) — never mix regular ARAM (`450`) into Mayhem stats!
                    if !is_mayhem_queue(Some(queue_id)) {
                        continue;
                    }

                    let game_id = g.get("gameId").and_then(|v| v.as_i64()).unwrap_or(0);
                    if game_id <= 0 || !seen_game_ids.insert(game_id) {
                        continue;
                    }

                    let game_mode = g
                        .get("gameMode")
                        .and_then(|v| v.as_str())
                        .unwrap_or("ARAM")
                        .to_string();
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
                        let mut augment_ids = Vec::new();
                        for aslot in [
                            "playerAugment1",
                            "playerAugment2",
                            "playerAugment3",
                            "playerAugment4",
                            "playerAugment5",
                            "playerAugment6",
                        ] {
                            if let Some(aid) = stats
                                .and_then(|s| s.get(aslot))
                                .and_then(|v| v.as_i64())
                            {
                                if aid > 0 && !augment_ids.contains(&aid) {
                                    augment_ids.push(aid);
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
                            augment_ids,
                            queue_id,
                            game_mode,
                        });
                    }
                }

                if page_len < PAGE_SIZE {
                    break;
                }
                beg_index += PAGE_SIZE;
            }
            Ok(resp) => {
                if beg_index == 0 {
                    first_page_error = Some(format!(
                        "Brak dostępu do historii LCU ({})",
                        format_lcu_http_error(resp).await
                    ));
                }
                break;
            }
            Err(e) => {
                if beg_index == 0 {
                    first_page_error = Some(format!("Błąd odczytu historii LCU: {}", e));
                }
                break;
            }
        }
    }

    if let Some(err_msg) = first_page_error {
        return LcuMatchHistoryPayload {
            ok: false,
            riot_id,
            region,
            matches,
            message: err_msg,
        };
    }

    matches.sort_by_key(|a| std::cmp::Reverse(a.played_at));
    let count = matches.len();
    LcuMatchHistoryPayload {
        ok: true,
        riot_id,
        region,
        matches,
        message: if count > 0 {
            format!(
                "✓ Zsynchronizowano {} meczów ARAM: Mayhem (przeskanowano {} gier)!",
                count, total_scanned
            )
        } else {
            format!(
                "Brak meczów ARAM: Mayhem w ostatnich {} grach klienta LoL",
                total_scanned
            )
        },
    }
}

/// Fetch current summoner profile + region directly from LCU (cached every 30s).
async fn fetch_summoner_profile(
    client: &Client,
    base_url: &str,
    auth_header: &str,
) -> Option<SummonerProfile> {
    let resp = client
        .get(format!("{}/lol-summoner/v1/current-summoner", base_url))
        .header("Authorization", auth_header)
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let sum: Value = resp.json().await.ok()?;
    let summoner_id = sum.get("summonerId").and_then(|v| v.as_i64()).unwrap_or(0);
    let puuid = sum
        .get("puuid")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let game_name = sum
        .get("gameName")
        .or_else(|| sum.get("displayName"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let tag_line = sum
        .get("tagLine")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if game_name.is_empty() && summoner_id == 0 {
        return None;
    }
    let riot_id = if !tag_line.is_empty() {
        format!("{}#{}", game_name, tag_line)
    } else {
        game_name.clone()
    };
    let profile_icon_id = sum
        .get("profileIconId")
        .and_then(|v| v.as_i64())
        .unwrap_or(29);
    let summoner_level = sum
        .get("summonerLevel")
        .and_then(|v| v.as_u64())
        .unwrap_or(1) as u32;

    let mut region = "eune".to_string();
    if let Ok(r_resp) = client
        .get(format!("{}/riotclient/region-locale", base_url))
        .header("Authorization", auth_header)
        .send()
        .await
    {
        if r_resp.status().is_success() {
            if let Ok(rl) = r_resp.json::<Value>().await {
                if let Some(r) = rl
                    .get("webRegion")
                    .or_else(|| rl.get("region"))
                    .and_then(|v| v.as_str())
                {
                    let low = r.to_ascii_lowercase();
                    region = match low.as_str() {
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

    Some(SummonerProfile {
        summoner_id,
        puuid,
        riot_id,
        game_name,
        tag_line,
        profile_icon_id,
        summoner_level,
        region,
    })
}

/// Fetch active party lobby members & leader flag from LCU `/lol-lobby/v2/lobby`.
async fn fetch_party_lobby_state(
    client: &Client,
    base_url: &str,
    auth_header: &str,
    local_summoner_id: i64,
    summoner_cache: &mut HashMap<i64, (String, String)>,
) -> Option<PartyLobbyState> {
    let resp = client
        .get(format!("{}/lol-lobby/v2/lobby", base_url))
        .header("Authorization", auth_header)
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let val: Value = resp.json().await.ok()?;
    let pick_non_empty_id = |v: Option<&Value>| -> Option<String> {
        let s = v?.as_str()?.trim();
        if s.is_empty() || s == "00000000-0000-0000-0000-000000000000" {
            None
        } else {
            Some(s.to_string())
        }
    };
    let raw_party_id = pick_non_empty_id(val.get("partyId"))
        .or_else(|| pick_non_empty_id(val.get("multiUserChatId")))
        .or_else(|| pick_non_empty_id(val.pointer("/mucJwtDto/channelClaim")))
        .or_else(|| pick_non_empty_id(val.get("lobbyId")))
        .unwrap_or_default();
    let queue_id = val
        .get("gameConfig")
        .and_then(|g| g.get("queueId"))
        .and_then(|v| v.as_i64())
        .unwrap_or(0);
    let queue_name = queue_display_name(Some(queue_id), None)
        .unwrap_or_else(|| format!("Kolejka #{}", queue_id));
    let can_start_activity = val
        .get("canStartActivity")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let local_member = val.get("localMember");
    let is_local_leader = local_member
        .and_then(|m| m.get("isLeader"))
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let my_sid = local_member
        .and_then(|m| m.get("summonerId"))
        .and_then(|v| v.as_i64())
        .unwrap_or(local_summoner_id);

    let mut members = Vec::new();
    if let Some(arr) = val.get("members").and_then(|v| v.as_array()) {
        for m in arr {
            let sid = m.get("summonerId").and_then(|v| v.as_i64()).unwrap_or(0);
            let puuid = m
                .get("puuid")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let raw_game_name = m
                .get("gameName")
                .and_then(|v| v.as_str())
                .map(str::trim)
                .filter(|s| !s.is_empty());
            let raw_summ_name = m
                .get("summonerName")
                .or_else(|| m.get("displayName"))
                .and_then(|v| v.as_str())
                .map(str::trim)
                .filter(|s| !s.is_empty());
            let mut rname = raw_game_name
                .or(raw_summ_name)
                .unwrap_or("")
                .to_string();
            let mut rtag = m
                .get("tagLine")
                .or_else(|| m.get("gameTag"))
                .and_then(|v| v.as_str())
                .map(str::trim)
                .unwrap_or("")
                .to_string();

            // Modern LCU /lol-lobby/v2/lobby often omits gameName/summonerName for party teammates!
            // Resolve ONCE via cached /lol-summoner/v1/summoners/{sid} so we never show "Gracz #84277431".
            if rname.is_empty() && sid > 0 {
                if let Some((cached_name, cached_rid)) = summoner_cache.get(&sid) {
                    rname = cached_name.clone();
                    if let Some((_, t)) = cached_rid.split_once('#') {
                        rtag = t.to_string();
                    }
                } else if let Ok(sresp) = client
                    .get(format!("{}/lol-summoner/v1/summoners/{}", base_url, sid))
                    .header("Authorization", auth_header)
                    .send()
                    .await
                {
                    if sresp.status().is_success() {
                        if let Ok(sv) = sresp.json::<Value>().await {
                            let gn = sv
                                .get("gameName")
                                .and_then(|v| v.as_str())
                                .map(str::trim)
                                .filter(|s| !s.is_empty())
                                .or_else(|| {
                                    sv.get("displayName")
                                        .and_then(|v| v.as_str())
                                        .map(str::trim)
                                        .filter(|s| !s.is_empty())
                                })
                                .unwrap_or("")
                                .to_string();
                            let tl = sv
                                .get("tagLine")
                                .and_then(|v| v.as_str())
                                .map(str::trim)
                                .unwrap_or("")
                                .to_string();
                            if !gn.is_empty() {
                                let rid_cached = if !tl.is_empty() {
                                    format!("{}#{}", gn, tl)
                                } else {
                                    gn.clone()
                                };
                                summoner_cache.insert(sid, (gn.clone(), rid_cached));
                                rname = gn;
                                rtag = tl;
                            }
                        }
                    }
                }
            }

            let riot_id = if !rname.is_empty() && !rtag.is_empty() {
                format!("{}#{}", rname, rtag)
            } else {
                rname.clone()
            };
            let profile_icon_id = m
                .get("summonerIconId")
                .and_then(|v| v.as_i64())
                .unwrap_or(29);
            let is_leader = m.get("isLeader").and_then(|v| v.as_bool()).unwrap_or(false);
            let ready = m.get("ready").and_then(|v| v.as_bool()).unwrap_or(true);
            members.push(PartyMember {
                summoner_id: sid,
                puuid,
                riot_id,
                game_name: if !rname.is_empty() {
                    rname
                } else {
                    format!("Gracz #{}", sid)
                },
                profile_icon_id,
                is_leader,
                ready,
                is_me: sid > 0 && sid == my_sid,
            });
        }
    }

    let party_hash = if !raw_party_id.is_empty() {
        let digest = Sha256::digest(format!("chaoshub-lobby-v1:{}", raw_party_id).as_bytes());
        digest
            .iter()
            .take(12)
            .map(|b| format!("{:02x}", b))
            .collect::<String>()
    } else if members.len() >= 2 {
        let mut sids: Vec<i64> = members
            .iter()
            .map(|m| m.summoner_id)
            .filter(|&id| id > 0)
            .collect();
        sids.sort_unstable();
        if sids.len() >= 2 {
            let joined = sids
                .iter()
                .map(|id| id.to_string())
                .collect::<Vec<_>>()
                .join(",");
            let digest =
                Sha256::digest(format!("chaoshub-members-v1:{}:{}", queue_id, joined).as_bytes());
            digest
                .iter()
                .take(12)
                .map(|b| format!("{:02x}", b))
                .collect::<String>()
        } else {
            String::new()
        }
    } else {
        String::new()
    };

    Some(PartyLobbyState {
        party_hash,
        queue_id,
        queue_name,
        can_start_activity,
        is_local_leader,
        members,
    })
}

/// Fetch ONLY currently online friends from LCU `/lol-chat/v1/friends` (sorted: available LoL friends first!).
pub async fn lcu_get_online_friends(client: &Client) -> Vec<OnlineFriend> {
    let Some(lock) = read_lockfile() else {
        return Vec::new();
    };
    let resp = match client
        .get(format!("{}/lol-chat/v1/friends", lock.base_url()))
        .header("Authorization", lock.auth_header())
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => r,
        _ => return Vec::new(),
    };
    let arr: Vec<Value> = resp.json().await.unwrap_or_default();
    let mut out = Vec::new();
    for f in arr {
        let avail = f
            .get("availability")
            .and_then(|v| v.as_str())
            .unwrap_or("offline")
            .to_ascii_lowercase();
        if !matches!(avail.as_str(), "chat" | "dnd" | "away") {
            continue;
        }
        let sid = f.get("summonerId").and_then(|v| v.as_i64()).unwrap_or(0);
        if sid <= 0 {
            continue;
        }
        let puuid = f
            .get("puuid")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let gname = f
            .get("gameName")
            .or_else(|| f.get("name"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let gtag = f.get("gameTag").and_then(|v| v.as_str()).unwrap_or("");
        let riot_id = if !gname.is_empty() && !gtag.is_empty() {
            format!("{}#{}", gname, gtag)
        } else {
            gname.clone()
        };
        let icon = f.get("icon").and_then(|v| v.as_i64()).unwrap_or(29);
        let status_message = f
            .get("statusMessage")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let product = f
            .get("product")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        out.push(OnlineFriend {
            summoner_id: sid,
            puuid,
            riot_id,
            game_name: gname,
            icon,
            availability: avail,
            status_message,
            product,
        });
    }
    // Sort: League of Legends + available ("chat") first, then alphabetical
    out.sort_by(|a, b| {
        let rank = |f: &OnlineFriend| -> (u8, u8) {
            let prod = if f.product == "league_of_legends" { 0 } else { 1 };
            let av = match f.availability.as_str() {
                "chat" => 0,
                "dnd" => 1,
                _ => 2,
            };
            (prod, av)
        };
        rank(a)
            .cmp(&rank(b))
            .then_with(|| a.game_name.to_lowercase().cmp(&b.game_name.to_lowercase()))
    });
    out
}

/// Create an ARAM: Mayhem (queueId 2400) party lobby directly from ChaosHUD!
pub async fn lcu_create_mayhem_lobby(client: &Client) -> LobbyActionResult {
    let Some(lock) = read_lockfile() else {
        return LobbyActionResult {
            ok: false,
            message: "Klient LoL nie jest uruchomiony".to_string(),
        };
    };
    let url = format!("{}/lol-lobby/v2/lobby", lock.base_url());
    match client
        .post(url)
        .header("Authorization", lock.auth_header())
        .json(&json!({ "queueId": QUEUE_ID_ARAM_MAYHEM }))
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => LobbyActionResult {
            ok: true,
            message: "✓ Utworzono poczekalnię ARAM: Mayhem!".to_string(),
        },
        Ok(r) => LobbyActionResult {
            ok: false,
            message: format!("Nie można utworzyć pokoju ({})", format_lcu_http_error(r).await),
        },
        Err(e) => LobbyActionResult {
            ok: false,
            message: format!("Błąd LCU: {}", e),
        },
    }
}

/// Invite an online friend to the current lobby (auto-creates ARAM: Mayhem lobby if not in one yet!).
pub async fn lcu_invite_friend(client: &Client, summoner_id: i64) -> LobbyActionResult {
    let Some(lock) = read_lockfile() else {
        return LobbyActionResult {
            ok: false,
            message: "Klient LoL nie jest uruchomiony".to_string(),
        };
    };
    let base = lock.base_url();
    let auth = lock.auth_header();

    // If not already in a lobby, create ARAM: Mayhem (2400) lobby first
    let has_lobby = client
        .get(format!("{}/lol-lobby/v2/lobby", base))
        .header("Authorization", &auth)
        .send()
        .await
        .map(|r| r.status().is_success())
        .unwrap_or(false);
    if !has_lobby {
        let created = lcu_create_mayhem_lobby(client).await;
        if !created.ok {
            return created;
        }
        tokio::time::sleep(Duration::from_millis(250)).await;
    }

    let url = format!("{}/lol-lobby/v2/lobby/invitations", base);
    match client
        .post(url)
        .header("Authorization", &auth)
        .json(&json!([{ "toSummonerId": summoner_id }]))
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => LobbyActionResult {
            ok: true,
            message: "✓ Wysłano zaproszenie do poczekalni!".to_string(),
        },
        Ok(r) => LobbyActionResult {
            ok: false,
            message: format!(
                "Nie udało się zaprosić znajomego ({})",
                format_lcu_http_error(r).await
            ),
        },
        Err(e) => LobbyActionResult {
            ok: false,
            message: format!("Błąd LCU: {}", e),
        },
    }
}

/// Send ONE single fun message/callout to the active Lobby or Champ Select chat (Riot-safe: never in-game, never looped!).
pub async fn lcu_send_lobby_chat(client: &Client, message: &str) -> LobbyActionResult {
    let clean = message.trim();
    if clean.is_empty() {
        return LobbyActionResult {
            ok: false,
            message: "Wpisz wiadomość przed wysłaniem".to_string(),
        };
    }
    let body_text: String = clean.chars().take(160).collect();

    let Some(lock) = read_lockfile() else {
        return LobbyActionResult {
            ok: false,
            message: "Klient LoL nie jest uruchomiony".to_string(),
        };
    };
    let base = lock.base_url();
    let auth = lock.auth_header();

    let conv_resp = match client
        .get(format!("{}/lol-chat/v1/conversations", base))
        .header("Authorization", &auth)
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => r,
        Ok(r) => {
            return LobbyActionResult {
                ok: false,
                message: format!("Brak dostępu do czatu LCU ({})", format_lcu_http_error(r).await),
            };
        }
        Err(e) => {
            return LobbyActionResult {
                ok: false,
                message: format!("Błąd LCU: {}", e),
            };
        }
    };

    let convs: Vec<Value> = conv_resp.json().await.unwrap_or_default();
    // Prioritize championSelect, then customGame / lobby (strictly NEVER post-game or system chats unless lobby!)
    let preferred_types = ["championSelect", "customGame", "lobby"];
    let mut target_id: Option<String> = None;
    for ptype in preferred_types {
        if let Some(found) = convs.iter().find(|c| {
            c.get("type")
                .and_then(|v| v.as_str())
                .map(|t| t.eq_ignore_ascii_case(ptype))
                .unwrap_or(false)
        }) {
            if let Some(cid) = found.get("id").and_then(|v| v.as_str()) {
                if !cid.is_empty() {
                    target_id = Some(cid.to_string());
                    break;
                }
            }
        }
    }

    let Some(cid) = target_id else {
        return LobbyActionResult {
            ok: false,
            message: "Brak aktywnego czatu poczekalni lub Champ Select".to_string(),
        };
    };

    let post_url = format!("{}/lol-chat/v1/conversations/{}/messages", base, cid);
    match client
        .post(post_url)
        .header("Authorization", &auth)
        .json(&json!({ "body": body_text, "type": "chat" }))
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => LobbyActionResult {
            ok: true,
            message: format!("✓ Wysłano na czat: „{}”", body_text),
        },
        Ok(r) => LobbyActionResult {
            ok: false,
            message: format!("Nie można wysłać wiadomości ({})", format_lcu_http_error(r).await),
        },
        Err(e) => LobbyActionResult {
            ok: false,
            message: format!("Błąd LCU: {}", e),
        },
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PendingInvite {
    pub id: String,
    pub kind: String, // "party" | "friend"
    pub from_name: String,
    pub detail: String,
    #[serde(default)]
    pub from_summoner_id: i64,
    #[serde(default)]
    pub from_puuid: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChampSelectChatMessage {
    pub id: String,
    pub sender: String,
    pub body: String,
    pub is_system: bool,
}

/// Fetches active party invitations and incoming friend requests for ChaosHub notifications.
pub async fn lcu_get_pending_invites(client: &Client) -> Vec<PendingInvite> {
    let Some(lock) = read_lockfile() else {
        return Vec::new();
    };
    let base = lock.base_url();
    let auth = lock.auth_header();
    let mut out = Vec::new();

    // 1. Incoming party lobby invitations
    if let Ok(r) = client
        .get(format!("{}/lol-lobby/v2/received-invitations", base))
        .header("Authorization", &auth)
        .send()
        .await
    {
        if r.status().is_success() {
            if let Ok(arr) = r.json::<Vec<Value>>().await {
                for inv in arr {
                    let state = inv.get("state").and_then(|v| v.as_str()).unwrap_or("");
                    if !state.eq_ignore_ascii_case("Pending") {
                        continue;
                    }
                    let id = inv
                        .get("invitationId")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                    if id.is_empty() {
                        continue;
                    }
                    let from_name = inv
                        .get("fromSummonerName")
                        .and_then(|v| v.as_str())
                        .filter(|s| !s.trim().is_empty())
                        .map(|s| s.to_string())
                        .unwrap_or_else(|| "Znajomy".to_string());
                    let qid = inv
                        .get("gameConfig")
                        .and_then(|g| g.get("queueId"))
                        .and_then(|v| v.as_i64())
                        .unwrap_or(0);
                    let detail = match qid {
                        2400 => "Zaproszenie do ARAM: Mayhem".to_string(),
                        450 => "Zaproszenie do ARAM".to_string(),
                        _ => "Zaproszenie do poczekalni LoL".to_string(),
                    };
                    let from_summoner_id = inv
                        .get("fromSummonerId")
                        .and_then(|v| v.as_i64())
                        .unwrap_or(0);
                    let from_puuid = inv
                        .get("fromSummonerPuuid")
                        .or_else(|| inv.get("fromPuuid"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                    out.push(PendingInvite {
                        id,
                        kind: "party".to_string(),
                        from_name,
                        detail,
                        from_summoner_id,
                        from_puuid,
                    });
                }
            }
        }
    }

    // 2. Incoming friend requests
    if let Ok(r) = client
        .get(format!("{}/lol-chat/v1/friend-requests", base))
        .header("Authorization", &auth)
        .send()
        .await
    {
        if r.status().is_success() {
            if let Ok(arr) = r.json::<Vec<Value>>().await {
                for req in arr {
                    let dir = req.get("direction").and_then(|v| v.as_str()).unwrap_or("");
                    if !dir.eq_ignore_ascii_case("in") {
                        continue;
                    }
                    let id = req
                        .get("pid")
                        .or_else(|| req.get("id"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                    if id.is_empty() {
                        continue;
                    }
                    let gname = req.get("gameName").and_then(|v| v.as_str()).unwrap_or("");
                    let tag = req.get("gameTag").and_then(|v| v.as_str()).unwrap_or("");
                    let from_name = if !gname.is_empty() && !tag.is_empty() {
                        format!("{}#{}", gname, tag)
                    } else {
                        req.get("name")
                            .and_then(|v| v.as_str())
                            .unwrap_or("Gracz")
                            .to_string()
                    };
                    out.push(PendingInvite {
                        id,
                        kind: "friend".to_string(),
                        from_name,
                        detail: "Zaproszenie do znajomych".to_string(),
                        from_summoner_id: 0,
                        from_puuid: req
                            .get("puuid")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string(),
                    });
                }
            }
        }
    }

    out
}

pub async fn lcu_respond_party_invite(
    client: &Client,
    invitation_id: &str,
    accept: bool,
) -> LobbyActionResult {
    let clean_id = invitation_id.trim();
    if clean_id.is_empty()
        || clean_id.contains('/')
        || clean_id.contains('\\')
        || clean_id.contains('?')
        || clean_id.contains('#')
        || clean_id.contains("..")
    {
        return LobbyActionResult {
            ok: false,
            message: "Nieprawidłowy identyfikator zaproszenia.".to_string(),
        };
    }
    let Some(lock) = read_lockfile() else {
        return LobbyActionResult {
            ok: false,
            message: "Klient LoL nie jest uruchomiony".to_string(),
        };
    };
    let action = if accept { "accept" } else { "decline" };
    let url = format!(
        "{}/lol-lobby/v2/received-invitations/{}/{}",
        lock.base_url(),
        clean_id,
        action
    );
    match client
        .post(&url)
        .header("Authorization", lock.auth_header())
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => LobbyActionResult {
            ok: true,
            message: if accept {
                "Dołączono do poczekalni znajomego!".to_string()
            } else {
                "Odrzucono zaproszenie do gry.".to_string()
            },
        },
        Ok(r) => LobbyActionResult {
            ok: false,
            message: format!("Nie udało się odpowiedzieć na zaproszenie ({})", format_lcu_http_error(r).await),
        },
        Err(e) => LobbyActionResult {
            ok: false,
            message: format!("Błąd LCU: {}", e),
        },
    }
}

pub async fn lcu_respond_friend_request(
    client: &Client,
    request_id: &str,
    accept: bool,
) -> LobbyActionResult {
    let clean_id = request_id.trim();
    if clean_id.is_empty()
        || clean_id.contains('/')
        || clean_id.contains('\\')
        || clean_id.contains('?')
        || clean_id.contains('#')
        || clean_id.contains("..")
    {
        return LobbyActionResult {
            ok: false,
            message: "Nieprawidłowy identyfikator zaproszenia do znajomych.".to_string(),
        };
    }
    let Some(lock) = read_lockfile() else {
        return LobbyActionResult {
            ok: false,
            message: "Klient LoL nie jest uruchomiony".to_string(),
        };
    };
    let url = format!("{}/lol-chat/v1/friend-requests/{}", lock.base_url(), clean_id);
    let resp = if accept {
        client
            .put(&url)
            .header("Authorization", lock.auth_header())
            .json(&json!({ "direction": "both" }))
            .send()
            .await
    } else {
        client
            .delete(&url)
            .header("Authorization", lock.auth_header())
            .send()
            .await
    };
    match resp {
        Ok(r) if r.status().is_success() => LobbyActionResult {
            ok: true,
            message: if accept {
                "Zaakceptowano zaproszenie do znajomych!".to_string()
            } else {
                "Odrzucono zaproszenie do znajomych.".to_string()
            },
        },
        Ok(r) => LobbyActionResult {
            ok: false,
            message: format!("Nie udało się obsłużyć zaproszenia ({})", format_lcu_http_error(r).await),
        },
        Err(e) => LobbyActionResult {
            ok: false,
            message: format!("Błąd LCU: {}", e),
        },
    }
}

/// Reads recent messages from the active Champ Select team chat conversation.
pub async fn lcu_get_champ_select_chat(client: &Client) -> Vec<ChampSelectChatMessage> {
    let Some(lock) = read_lockfile() else {
        return Vec::new();
    };
    let base = lock.base_url();
    let auth = lock.auth_header();

    let convs: Vec<Value> = match client
        .get(format!("{}/lol-chat/v1/conversations", base))
        .header("Authorization", &auth)
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => r.json().await.unwrap_or_default(),
        _ => return Vec::new(),
    };

    let cid = convs
        .iter()
        .find(|c| {
            c.get("type")
                .and_then(|v| v.as_str())
                .map(|t| t.eq_ignore_ascii_case("championSelect"))
                .unwrap_or(false)
        })
        .and_then(|c| c.get("id").and_then(|v| v.as_str()))
        .unwrap_or("")
        .trim();
    if cid.is_empty()
        || cid.contains('/')
        || cid.contains('\\')
        || cid.contains('?')
        || cid.contains('#')
        || cid.contains("..")
    {
        return Vec::new();
    }

    let msgs: Vec<Value> = match client
        .get(format!("{}/lol-chat/v1/conversations/{}/messages", base, cid))
        .header("Authorization", &auth)
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => r.json().await.unwrap_or_default(),
        _ => return Vec::new(),
    };

    let mut out = Vec::new();
    let start = msgs.len().saturating_sub(24);
    for m in &msgs[start..] {
        let body = m
            .get("body")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if body.is_empty() {
            continue;
        }
        let mtype = m.get("type").and_then(|v| v.as_str()).unwrap_or("chat");
        let is_system = mtype.eq_ignore_ascii_case("system")
            || mtype.eq_ignore_ascii_case("celebration")
            || body == "joined_room";
        if body == "joined_room" {
            continue;
        }
        let id = m
            .get("id")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let sender = m
            .get("fromSummonerId")
            .and_then(|v| v.as_i64())
            .map(|sid| format!("#{}", sid))
            .unwrap_or_else(|| "Gracz".to_string());
        out.push(ChampSelectChatMessage {
            id,
            sender,
            body,
            is_system,
        });
    }
    out
}

/// On-demand cached lookup of a party member's top 3 mastery champions, LoL profile splash
/// (`backgroundSkinId`), and summoner level (graceful partial fallback on 403/404).
pub async fn lcu_get_friend_preview(
    client: &Client,
    summoner_id: i64,
    puuid: &str,
) -> FriendPreview {
    let empty = FriendPreview {
        ok: false,
        summoner_id,
        top_champion_keys: Vec::new(),
        mastery_points: Vec::new(),
        background_skin_id: None,
        summoner_level: None,
        winrate: None,
        avg_kda: None,
        games: 0,
    };
    let Some(lock) = read_lockfile() else {
        return empty;
    };
    let base = lock.base_url();
    let auth = lock.auth_header();
    let mut resolved_puuid = puuid.trim().to_string();

    // Fetch teammate's summonerLevel & fallback puuid via /lol-summoner/v1/summoners/{id}
    let mut summoner_level: Option<i64> = None;
    if summoner_id > 0 {
        let sum_url = format!("{}/lol-summoner/v1/summoners/{}", base, summoner_id);
        if let Ok(resp) = client
            .get(&sum_url)
            .header("Authorization", &auth)
            .send()
            .await
        {
            if resp.status().is_success() {
                if let Ok(v) = resp.json::<Value>().await {
                    let lvl = v.get("summonerLevel").and_then(|x| x.as_i64()).unwrap_or(0);
                    if lvl > 0 {
                        summoner_level = Some(lvl);
                    }
                    if resolved_puuid.is_empty() {
                        if let Some(p) = v.get("puuid").and_then(|x| x.as_str()) {
                            if !p.trim().is_empty() {
                                resolved_puuid = p.trim().to_string();
                            }
                        }
                    }
                }
            }
        }
    }
    let clean_puuid = resolved_puuid.as_str();

    let mut keys = Vec::new();
    let mut pts = Vec::new();
    let mut urls = Vec::new();
    if !clean_puuid.is_empty() {
        urls.push(format!(
            "{}/lol-champion-mastery/v1/{}/champion-mastery/top?count=3",
            base, clean_puuid
        ));
    }
    if summoner_id > 0 {
        urls.push(format!(
            "{}/lol-collections/v1/inventories/{}/champion-mastery/top?limit=3",
            base, summoner_id
        ));
    }

    for url in urls {
        if let Ok(resp) = client
            .get(&url)
            .header("Authorization", &auth)
            .send()
            .await
        {
            if resp.status().is_success() {
                if let Ok(val) = resp.json::<Value>().await {
                    let arr = val
                        .as_array()
                        .or_else(|| val.get("masteries").and_then(|v| v.as_array()));
                    if let Some(items) = arr {
                        for it in items.iter().take(3) {
                            let cid = it.get("championId").and_then(|v| v.as_i64()).unwrap_or(0);
                            let mp = it
                                .get("championPoints")
                                .and_then(|v| v.as_i64())
                                .unwrap_or(0);
                            if cid > 0 {
                                keys.push(cid);
                                pts.push(mp);
                            }
                        }
                        if !keys.is_empty() {
                            break;
                        }
                    }
                }
            }
        }
    }

    // Fetch teammate's LoL profile background skin directly via LCU summoner-profile endpoint
    let mut background_skin_id: Option<i64> = None;
    if !clean_puuid.is_empty() {
        let prof_url = format!(
            "{}/lol-summoner/v1/summoner-profile?puuid={}",
            base, clean_puuid
        );
        if let Ok(resp) = client
            .get(&prof_url)
            .header("Authorization", &auth)
            .send()
            .await
        {
            if resp.status().is_success() {
                if let Ok(v) = resp.json::<Value>().await {
                    let sid = v
                        .get("backgroundSkinId")
                        .and_then(|x| x.as_i64())
                        .unwrap_or(0);
                    if sid >= 1000 {
                        background_skin_id = Some(sid);
                    }
                }
            }
        }
    }

    // Fetch teammate's recent match history stats (Winrate, Avg KDA, Games, fallback top champions) via LCU!
    let mut winrate: Option<i32> = None;
    let mut avg_kda: Option<String> = None;
    let mut games: i32 = 0;
    if !clean_puuid.is_empty() {
        let mh_url = format!(
            "{}/lol-match-history/v1/products/lol/{}/matches?begIndex=0&endIndex=20",
            base, clean_puuid
        );
        if let Ok(resp) = client
            .get(&mh_url)
            .header("Authorization", &auth)
            .send()
            .await
        {
            if resp.status().is_success() {
                if let Ok(v) = resp.json::<Value>().await {
                    let game_list = v
                        .get("games")
                        .and_then(|g| g.get("games"))
                        .and_then(|a| a.as_array());
                    if let Some(arr) = game_list {
                        let mut wins = 0i32;
                        let mut kda_sum = 0.0f64;
                        let mut champ_counts: std::collections::HashMap<i64, i32> =
                            std::collections::HashMap::new();
                        for gm in arr {
                            let part = gm
                                .get("participants")
                                .and_then(|p| p.as_array())
                                .and_then(|p| p.first());
                            if let Some(p) = part {
                                let cid =
                                    p.get("championId").and_then(|x| x.as_i64()).unwrap_or(0);
                                if cid > 0 {
                                    *champ_counts.entry(cid).or_insert(0) += 1;
                                }
                                if let Some(st) = p.get("stats") {
                                    games += 1;
                                    if st.get("win").and_then(|x| x.as_bool()).unwrap_or(false) {
                                        wins += 1;
                                    }
                                    let k = st.get("kills").and_then(|x| x.as_f64()).unwrap_or(0.0);
                                    let d = st
                                        .get("deaths")
                                        .and_then(|x| x.as_f64())
                                        .unwrap_or(0.0)
                                        .max(1.0);
                                    let a =
                                        st.get("assists").and_then(|x| x.as_f64()).unwrap_or(0.0);
                                    kda_sum += (k + a) / d;
                                }
                            }
                        }
                        if games > 0 {
                            winrate = Some(((wins as f64 / games as f64) * 100.0).round() as i32);
                            avg_kda = Some(format!("{:.1}", kda_sum / games as f64));
                        }
                        if keys.is_empty() && !champ_counts.is_empty() {
                            let mut ranked: Vec<(i64, i32)> = champ_counts.into_iter().collect();
                            ranked.sort_by_key(|a| std::cmp::Reverse(a.1));
                            for (cid, _) in ranked.into_iter().take(3) {
                                keys.push(cid);
                                pts.push(0);
                            }
                        }
                    }
                }
            }
        }
    }

    FriendPreview {
        ok: !keys.is_empty()
            || background_skin_id.is_some()
            || summoner_level.is_some()
            || games > 0,
        summoner_id,
        top_champion_keys: keys,
        mastery_points: pts,
        background_skin_id,
        summoner_level,
        winrate,
        avg_kda,
        games,
    }
}

/// Kick a member from the current LoL party lobby (Host only, via LCU API).
pub async fn lcu_kick_lobby_member(client: &Client, summoner_id: i64) -> LobbyActionResult {
    if summoner_id <= 0 {
        return LobbyActionResult {
            ok: false,
            message: "Nieprawidłowe ID gracza".to_string(),
        };
    }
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
        "{}/lol-lobby/v2/lobby/members/{}/kick",
        lock.base_url(),
        summoner_id
    );
    match client
        .post(&url)
        .header("Authorization", lock.auth_header())
        .header("Content-Length", "0")
        .send()
        .await
    {
        Ok(resp) if resp.status().is_success() => LobbyActionResult {
            ok: true,
            message: "Wyrzucono gracza z poczekalni.".to_string(),
        },
        Ok(resp) => LobbyActionResult {
            ok: false,
            message: format_lcu_http_error(resp).await,
        },
        Err(e) => LobbyActionResult {
            ok: false,
            message: format!("Błąd połączenia z LCU: {}", e),
        },
    }
}

/// Return to party lobby from Post-Game screen.
/// ONLY starts matchmaking queue when `auto_start_queue` is explicitly `true` (default: `false`!).
pub async fn lcu_play_again(client: &Client, auto_start_queue: bool) -> LobbyActionResult {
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
    match client
        .post(play_url)
        .header("Authorization", lock.auth_header())
        .header("Content-Length", "0")
        .send()
        .await
    {
        Ok(resp) if resp.status().is_success() => {}
        Ok(resp) => {
            let reason = format_lcu_http_error(resp).await;
            return LobbyActionResult {
                ok: false,
                message: format!("Nie można wrócić do pokoju ({})", reason),
            };
        }
        Err(e) => {
            return LobbyActionResult {
                ok: false,
                message: format!("Błąd LCU podczas powrotu do pokoju: {}", e),
            };
        }
    }

    if auto_start_queue {
        tokio::time::sleep(Duration::from_millis(450)).await;
        let search_res = lcu_toggle_queue(client, true).await;
        if search_res.ok {
            return LobbyActionResult {
                ok: true,
                message: "✓ Uruchomiono nową kolejkę (Zagraj ponownie)!".to_string(),
            };
        }
    }

    LobbyActionResult {
        ok: true,
        message: "✓ Wrócono do poczekalni (bez uruchamiania kolejki)".to_string(),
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
                last_status = format_lcu_http_error(resp).await;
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
                last_err = format_lcu_http_error(resp).await;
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
    let base = lock.base_url();
    let auth = lock.auth_header();

    // Distinguish "not in champ select" / "0 rerolls remaining" from LCU HTTP rejection!
    match fetch_champ_select_session_json(client, &base, &auth).await {
        Some(session) => {
            let remaining = session
                .get("rerollsRemaining")
                .and_then(|v| v.as_u64())
                .unwrap_or(0);
            if remaining == 0 {
                return LobbyActionResult {
                    ok: false,
                    message: "Brak dostępnych kości (0 rerolli)".to_string(),
                };
            }
        }
        None => {
            return LobbyActionResult {
                ok: false,
                message: "Nie jesteś obecnie w Champ Select".to_string(),
            };
        }
    }

    let mut last_err = String::new();
    for ep in [
        "/lol-champ-select/v1/session/rerolls",
        "/lol-lobby-team-builder/champ-select/v1/session/rerolls",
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
                    message: "✓ Wylosowano nową postać (Reroll)!".to_string(),
                };
            }
            Ok(resp) => {
                let code = resp.status().as_u16();
                last_err = format_lcu_http_error(resp).await;
                if code != 404 {
                    break;
                }
            }
            Err(e) => {
                last_err = e.to_string();
            }
        }
    }

    LobbyActionResult {
        ok: false,
        message: format!("Nie można przelosować postaci ({})", last_err),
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

    let session: Value = match fetch_champ_select_session_json(client, &base, &auth).await {
        Some(v) => v,
        None => {
            return LobbyActionResult {
                ok: false,
                message: "Nie jesteś obecnie w Champ Select".to_string(),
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
                b.as_i64()
                    .or_else(|| b.get("championId").and_then(|v| v.as_i64()))
                    .unwrap_or(0)
                    == champion_key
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

    let source = if on_bench {
        SelectSource::Bench
    } else if action_id.is_some() {
        SelectSource::Action
    } else {
        SelectSource::OfferedCard
    };

    let ok = lcu_try_select_card_or_bench(
        client,
        &base,
        &auth,
        champion_key,
        action_id,
        source,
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
                    colors: Vec::new(),
                });
            }

            // Also include any owned Chromas under childSkins (with real LCU hex colors)!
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
                        let colors: Vec<String> = ch
                            .get("colors")
                            .and_then(|v| v.as_array())
                            .map(|arr| {
                                arr.iter()
                                    .filter_map(|c| c.as_str())
                                    .map(|s| s.trim().to_string())
                                    .filter(|s| {
                                        s.starts_with('#')
                                            && (s.len() == 7 || s.len() == 4)
                                            && s[1..].bytes().all(|b| b.is_ascii_hexdigit())
                                    })
                                    .take(2)
                                    .collect()
                            })
                            .unwrap_or_default();
                        out.push(OwnedSkin {
                            id: cid,
                            skin_num: sid % 1000, // use parent splash num for thumbnail
                            name: cname,
                            is_chroma: true,
                            colors,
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
    if let Some(session) = fetch_champ_select_session_json(client, base_url, auth_header).await {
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
    false
}

/// Attempts the exact Riot LCU endpoint matching `source` (`Action` vs `Bench` vs `OfferedCard`)
/// — zero wasted POSTs — then verifies that the local player actually owns `champion_key`!
async fn lcu_try_select_card_or_bench(
    client: &Client,
    base_url: &str,
    auth_header: &str,
    champion_key: i64,
    local_action_id: Option<i64>,
    source: SelectSource,
    lock_in: bool,
) -> bool {
    let try_action = matches!(source, SelectSource::Action | SelectSource::OfferedCard);
    let try_bench = matches!(source, SelectSource::Bench | SelectSource::OfferedCard);

    // A. Active pick/subset action in session.actions (PATCH + optional complete)
    if try_action {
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
                    if lcu_verify_current_champion(client, base_url, auth_header, champion_key).await
                    {
                        return true;
                    }
                    tokio::time::sleep(Duration::from_millis(65)).await;
                    if lcu_verify_current_champion(client, base_url, auth_header, champion_key).await
                    {
                        return true;
                    }
                }
            }
        }
    }

    // B. Bench swap (used for shared ARAM bench AND ARAM Champion Cards subset swaps when no action PATCH applied)
    if try_bench {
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
    }

    false
}

/// Decoupled non-blocking Auto-Pick runner executed outside the 150ms poll loop!
/// Returns `(picked_champion_key, failed_champion_keys)`.
pub async fn execute_auto_pick_plan(
    client: &Client,
    plan: AutoPickPlan,
) -> (Option<i64>, Vec<i64>) {
    let mut failed = Vec::new();
    let Some(lock) = read_lockfile() else {
        return (None, failed);
    };
    let base_url = lock.base_url();
    let auth_header = lock.auth_header();

    // Double-check live queue ID right before locking so Ranked/Draft/Swiftplay can NEVER be touched
    let (qid, _) = fetch_gameflow_queue_info(client, &base_url, &auth_header).await;
    if !is_mayhem_queue(qid) {
        return (None, failed);
    }

    for (fav_key, source) in plan.candidates {
        let ok = lcu_try_select_card_or_bench(
            client,
            &base_url,
            &auth_header,
            fav_key,
            plan.local_action_id,
            source,
            true,
        )
        .await;
        if ok {
            return (Some(fav_key), failed);
        } else {
            failed.push(fav_key);
        }
    }
    (None, failed)
}

pub fn is_champion_entry_pickable(item: &Value) -> bool {
    if item.get("unlocked").and_then(|v| v.as_bool()).unwrap_or(false) {
        return true;
    }
    if item
        .get("freeToPlay")
        .and_then(|v| v.as_bool())
        .unwrap_or(false)
    {
        return true;
    }
    if let Some(own) = item.get("ownership") {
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

/// Fetch pickable (owned + free rotation + Xbox Game Pass + loyalty + rentals) champion IDs in Champ Select.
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
                                if id > 0 && is_champion_entry_pickable(item) {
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

fn extract_skin_num_from_honor_entry(p: &Value) -> i64 {
    if let Some(sn) = p.get("skinIndex").or_else(|| p.get("skinNum")).and_then(|v| v.as_i64()) {
        if sn >= 0 {
            return sn;
        }
    }
    if let Some(sid) = p.get("skinId").and_then(|v| v.as_i64()) {
        if sid > 0 {
            return sid % 1000;
        }
    }
    if let Some(path) = p.get("skinSplashPath").and_then(|v| v.as_str()) {
        if let Some(file) = path.rsplit('/').next() {
            let digits: String = file.chars().take_while(|c| c.is_ascii_digit()).collect();
            if let Ok(num) = digits.parse::<i64>() {
                if num >= 1000 {
                    return num % 1000;
                }
            }
        }
    }
    0
}

pub fn parse_honor_ballot_json(val: &Value) -> Option<HonorBallot> {
    let game_id = val.get("gameId").and_then(|v| v.as_i64()).unwrap_or(0);
    if game_id <= 0 {
        return None;
    }

    let mut honored_keys: HashSet<String> = HashSet::new();
    for key in ["honoredPlayers", "honoredPlayerIds", "votedPuuids", "votedPlayers"] {
        if let Some(arr) = val.get(key).and_then(|v| v.as_array()) {
            for item in arr {
                if let Some(s) = item.as_str() {
                    if !s.is_empty() {
                        honored_keys.insert(s.to_string());
                    }
                } else if let Some(n) = item.as_i64() {
                    if n > 0 {
                        honored_keys.insert(n.to_string());
                    }
                } else if let Some(obj) = item.as_object() {
                    if let Some(p) = obj
                        .get("recipientPuuid")
                        .or_else(|| obj.get("puuid"))
                        .or_else(|| obj.get("honoredPlayerPuuid"))
                        .and_then(|v| v.as_str())
                    {
                        if !p.is_empty() {
                            honored_keys.insert(p.to_string());
                        }
                    }
                    if let Some(sid) = obj.get("summonerId").and_then(|v| v.as_i64()) {
                        if sid > 0 {
                            honored_keys.insert(sid.to_string());
                        }
                    }
                }
            }
        }
    }

    let parse_list = |arr: &[Value], is_ally: bool| -> Vec<HonorPlayerCandidate> {
        arr.iter()
            .filter_map(|p| {
                let summoner_id = p
                    .get("summonerId")
                    .or_else(|| p.get("playerId"))
                    .and_then(|v| v.as_i64())
                    .unwrap_or(0);
                let puuid = p
                    .get("puuid")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                if summoner_id == 0 && puuid.is_empty() {
                    return None;
                }
                let summoner_name = p
                    .get("gameName")
                    .or_else(|| p.get("riotIdGameName"))
                    .or_else(|| p.get("summonerName"))
                    .or_else(|| p.get("playerName"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("Gracz")
                    .to_string();
                let champion_key = p
                    .get("championId")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(0);
                let champion_name = p
                    .get("championName")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                let skin_num = extract_skin_num_from_honor_entry(p);
                let honored = p.get("honored").and_then(|v| v.as_bool()).unwrap_or(false)
                    || (!puuid.is_empty() && honored_keys.contains(&puuid))
                    || (summoner_id > 0 && honored_keys.contains(&summoner_id.to_string()));
                Some(HonorPlayerCandidate {
                    summoner_id,
                    puuid,
                    summoner_name,
                    champion_key,
                    champion_name,
                    skin_num,
                    is_ally,
                    honored,
                })
            })
            .collect()
    };

    let allies = val
        .get("eligibleAllies")
        .or_else(|| val.get("eligiblePlayers"))
        .and_then(|v| v.as_array())
        .map(|arr| parse_list(arr, true))
        .unwrap_or_default();

    let opponents = val
        .get("eligibleOpponents")
        .and_then(|v| v.as_array())
        .map(|arr| parse_list(arr, false))
        .unwrap_or_default();

    if allies.is_empty() && opponents.is_empty() {
        return None;
    }

    let honored_count = allies.iter().filter(|p| p.honored).count() as u32
        + opponents.iter().filter(|p| p.honored).count() as u32;

    // In Riot's modern Multi-Honor API, `votePool.votes` is the TOTAL votes granted for this match
    // (e.g. 1..4), and `honoredPlayers` lists everyone already voted for (`recipientPuuid`).
    let pool_votes = val
        .get("votePool")
        .and_then(|vp| vp.get("votes").and_then(|v| v.as_u64()))
        .map(|v| v as u32);

    let pool_sum = val
        .get("votePool")
        .map(|vp| {
            let from_game = vp.get("fromGamePlayed").and_then(|v| v.as_u64()).unwrap_or(0);
            let from_roll = vp.get("fromRollover").and_then(|v| v.as_u64()).unwrap_or(0);
            let from_level = vp
                .get("fromHighHonor")
                .or_else(|| vp.get("fromHonorLevel"))
                .and_then(|v| v.as_u64())
                .unwrap_or(0);
            let from_recent = vp.get("fromRecentHonors").and_then(|v| v.as_u64()).unwrap_or(0);
            (from_game + from_roll + from_level + from_recent) as u32
        })
        .unwrap_or(0);

    let explicit_remaining = val
        .get("votesRemaining")
        .or_else(|| val.get("numHonorsLeft"))
        .or_else(|| val.get("remainingVotes"))
        .and_then(|v| v.as_u64())
        .map(|v| v as u32);

    let votes_total = pool_votes
        .unwrap_or(pool_sum)
        .max(explicit_remaining.map(|r| r + honored_count).unwrap_or(0))
        .max(honored_count)
        .clamp(1, 4);

    let votes_remaining = match explicit_remaining {
        Some(rem) => rem.min(votes_total),
        None => votes_total.saturating_sub(honored_count),
    };

    Some(HonorBallot {
        game_id,
        votes_remaining,
        votes_total,
        allies,
        opponents,
    })
}

async fn resolve_missing_honor_names(
    client: &Client,
    base_url: &str,
    auth_header: &str,
    list: &mut [HonorPlayerCandidate],
) {
    for p in list.iter_mut() {
        let missing = p.summoner_name.trim().is_empty() || p.summoner_name == "Gracz";
        if !missing || p.puuid.is_empty() {
            continue;
        }
        if let Ok(r) = client
            .get(format!(
                "{}/lol-summoner/v2/summoners/puuid/{}",
                base_url, p.puuid
            ))
            .header("Authorization", auth_header)
            .send()
            .await
        {
            if r.status().is_success() {
                if let Ok(v) = r.json::<Value>().await {
                    if let Some(name) = v
                        .get("gameName")
                        .or_else(|| v.get("displayName"))
                        .or_else(|| v.get("internalName"))
                        .and_then(|x| x.as_str())
                        .filter(|s| !s.trim().is_empty())
                    {
                        p.summoner_name = name.to_string();
                    }
                }
            }
        }
    }
}

async fn fetch_honor_ballot(
    client: &Client,
    base_url: &str,
    auth_header: &str,
) -> Option<HonorBallot> {
    let resp = client
        .get(format!("{}/lol-honor-v2/v1/ballot", base_url))
        .header("Authorization", auth_header)
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let val: Value = resp.json().await.ok()?;
    let mut ballot = parse_honor_ballot_json(&val)?;
    resolve_missing_honor_names(client, base_url, auth_header, &mut ballot.allies).await;
    resolve_missing_honor_names(client, base_url, auth_header, &mut ballot.opponents).await;
    Some(ballot)
}

pub async fn lcu_honor_player(
    client: &Client,
    game_id: i64,
    puuid: &str,
    summoner_id: i64,
    honor_type: &str,
) -> LobbyActionResult {
    let Some(lock) = read_lockfile() else {
        return LobbyActionResult {
            ok: false,
            message: "Klient LoL nie jest uruchomiony".to_string(),
        };
    };
    let base_url = lock.base_url();
    let auth = lock.auth_header();
    let cat = if honor_type.trim().is_empty() {
        "HEART"
    } else {
        honor_type.trim()
    };

    let mut last_status = 0u16;
    let mut last_err_detail = String::new();

    // 1. Modern Riot Multi-Honor API (Patch 14.19+ / Season 16): POST /lol-honor/v1/honor
    if !puuid.trim().is_empty() {
        let modern_body = json!({
            "recipientPuuid": puuid.trim(),
            "honorType": cat
        });
        if let Ok(r) = client
            .post(format!("{}/lol-honor/v1/honor", base_url))
            .header("Authorization", &auth)
            .json(&modern_body)
            .send()
            .await
        {
            last_status = r.status().as_u16();
            if r.status().is_success() {
                return LobbyActionResult {
                    ok: true,
                    message: "Przyznano honor graczowi!".to_string(),
                };
            }
            if let Ok(txt) = r.text().await {
                if !txt.trim().is_empty() {
                    last_err_detail = txt.chars().take(120).collect();
                }
            }
        }
    }

    // 2. Fallback for legacy clients: POST /lol-honor-v2/v1/honor-player
    let legacy_payloads = [
        json!({
            "gameId": game_id,
            "honorCategory": cat,
            "summonerId": summoner_id,
            "puuid": puuid
        }),
        json!({
            "gameId": game_id,
            "honorCategory": "COOL",
            "summonerId": summoner_id,
            "puuid": puuid
        }),
    ];

    for body in &legacy_payloads {
        if let Ok(r) = client
            .post(format!("{}/lol-honor-v2/v1/honor-player", base_url))
            .header("Authorization", &auth)
            .json(body)
            .send()
            .await
        {
            last_status = r.status().as_u16();
            if r.status().is_success() {
                return LobbyActionResult {
                    ok: true,
                    message: "Przyznano honor graczowi!".to_string(),
                };
            }
        }
    }

    LobbyActionResult {
        ok: false,
        message: if last_err_detail.is_empty() {
            format!("Nie udało się przyznać honoru (HTTP {})", last_status)
        } else {
            format!("Nie udało się przyznać honoru (HTTP {}): {}", last_status, last_err_detail)
        },
    }
}

async fn post_empty_lcu(client: &Client, url: &str, auth: &str) -> bool {
    client
        .post(url)
        .header("Authorization", auth)
        .header("Content-Length", "0")
        .send()
        .await
        .map(|r| r.status().is_success())
        .unwrap_or(false)
}

pub async fn lcu_skip_honor(client: &Client, game_id: i64) -> LobbyActionResult {
    let Some(lock) = read_lockfile() else {
        return LobbyActionResult {
            ok: false,
            message: "Klient LoL nie jest uruchomiony".to_string(),
        };
    };
    let base_url = lock.base_url();
    let auth = lock.auth_header();

    // 1. Finalize Modern Multi-Honor ballot
    let _ = post_empty_lcu(client, &format!("{}/lol-honor/v1/ballot", base_url), &auth).await;

    // 2. Query active PreEndOfGame sequence event name dynamically (Riot changes event names across patches!)
    let mut completed = false;
    if let Ok(r) = client
        .get(format!("{}/lol-pre-end-of-game/v1/currentSequenceEvent", base_url))
        .header("Authorization", &auth)
        .send()
        .await
    {
        if r.status().is_success() {
            if let Ok(v) = r.json::<Value>().await {
                if let Some(name) = v.get("name").and_then(|x| x.as_str()).filter(|s| {
                    !s.is_empty()
                        && s.bytes()
                            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
                }) {
                    completed = post_empty_lcu(
                        client,
                        &format!("{}/lol-pre-end-of-game/v1/complete/{}", base_url, name),
                        &auth,
                    )
                    .await;
                }
            }
        }
    }

    if !completed {
        let _ = post_empty_lcu(
            client,
            &format!("{}/lol-pre-end-of-game/v1/complete/honor-vote", base_url),
            &auth,
        )
        .await;
    }

    // 3. Legacy client fallback
    if game_id > 0 {
        let body = json!({
            "gameId": game_id,
            "honorCategory": "OPT_OUT",
            "summonerId": 0,
            "puuid": ""
        });
        let _ = client
            .post(format!("{}/lol-honor-v2/v1/honor-player", base_url))
            .header("Authorization", &auth)
            .json(&body)
            .send()
            .await;
    }

    LobbyActionResult {
        ok: true,
        message: "Zakończono ekran honoru".to_string(),
    }
}

/// Automatic post-game Honor helper (opt-in only).
/// Modes: "friends_then_mvp" | "friends_only" | "mvp_only".
pub async fn lcu_auto_honor_ballot(
    client: &Client,
    mode: &str,
    party: &[(i64, String)],
    roster: &[LiveRosterPlayer],
) -> LobbyActionResult {
    let Some(lock) = read_lockfile() else {
        return LobbyActionResult {
            ok: false,
            message: "Klient LoL nie jest uruchomiony".to_string(),
        };
    };
    let base_url = lock.base_url();
    let auth = lock.auth_header();

    let Some(ballot) = fetch_honor_ballot(client, &base_url, &auth).await else {
        return lcu_skip_honor(client, 0).await;
    };

    if ballot.votes_remaining == 0 {
        return lcu_skip_honor(client, ballot.game_id).await;
    }

    let me_champ_low = roster
        .iter()
        .find(|r| r.is_me)
        .map(|r| r.champion_name.to_ascii_lowercase())
        .unwrap_or_default();

    let mut scored_friends: Vec<(f32, i32, i32, HonorPlayerCandidate)> = Vec::new();
    let mut scored_others: Vec<(f32, i32, i32, HonorPlayerCandidate)> = Vec::new();

    for cand in ballot.allies.iter().filter(|c| !c.honored) {
        if !me_champ_low.is_empty() && cand.champion_name.to_ascii_lowercase() == me_champ_low {
            continue;
        }
        let is_friend = party.iter().any(|(sid, puuid)| {
            (*sid > 0 && *sid == cand.summoner_id)
                || (!puuid.is_empty() && puuid == &cand.puuid)
        });
        let (kda, kills, neg_deaths) = roster
            .iter()
            .find(|r| {
                r.is_ally
                    && !r.is_me
                    && r.champion_name.eq_ignore_ascii_case(&cand.champion_name)
            })
            .map(|r| {
                let score = (r.kills + r.assists) as f32 / r.deaths.max(1) as f32;
                (score, r.kills as i32, -(r.deaths as i32))
            })
            .unwrap_or((0.0, 0, 0));

        if is_friend {
            scored_friends.push((kda, kills, neg_deaths, cand.clone()));
        } else {
            scored_others.push((kda, kills, neg_deaths, cand.clone()));
        }
    }

    let cmp_desc = |a: &(f32, i32, i32, HonorPlayerCandidate),
                    b: &(f32, i32, i32, HonorPlayerCandidate)| {
        b.0.partial_cmp(&a.0)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| b.1.cmp(&a.1))
            .then_with(|| b.2.cmp(&a.2))
    };
    scored_friends.sort_by(cmp_desc);
    scored_others.sort_by(cmp_desc);

    let max_votes = ballot.votes_remaining as usize;
    let mut picks: Vec<(HonorPlayerCandidate, &str)> = Vec::new();
    match mode {
        "friends_only" => {
            for (_, _, _, c) in scored_friends.into_iter().take(max_votes) {
                picks.push((c, "Znajomy"));
            }
        }
        "mvp_only" => {
            let mut all = scored_friends;
            all.extend(scored_others);
            all.sort_by(cmp_desc);
            if let Some((_, _, _, c)) = all.into_iter().next() {
                picks.push((c, "MVP"));
            }
        }
        _ => {
            // friends_then_mvp
            for (_, _, _, c) in scored_friends {
                if picks.len() >= max_votes {
                    break;
                }
                picks.push((c, "Znajomy"));
            }
            for (_, _, _, c) in scored_others {
                if picks.len() >= max_votes {
                    break;
                }
                picks.push((c, "MVP"));
            }
        }
    }

    let mut honored_labels: Vec<String> = Vec::new();
    for (cand, reason) in picks {
        let res = lcu_honor_player(
            client,
            ballot.game_id,
            &cand.puuid,
            cand.summoner_id,
            "HEART",
        )
        .await;
        if res.ok {
            honored_labels.push(format!("{} ({})", cand.champion_name, reason));
        }
    }

    let _ = lcu_skip_honor(client, ballot.game_id).await;

    if honored_labels.is_empty() {
        LobbyActionResult {
            ok: true,
            message: "Auto-Honor: brak pasujących graczy — zamknięto ekran honoru".to_string(),
        }
    } else {
        LobbyActionResult {
            ok: true,
            message: format!("Auto-Honor: uhonorowano {}", honored_labels.join(", ")),
        }
    }
}

fn has_spell_token(low: &str, token: &str) -> bool {
    low.split(|c: char| !c.is_alphanumeric())
        .any(|w| w == token || w.ends_with(token))
}

fn normalize_summoner_spell_label(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let low = trimmed.to_ascii_lowercase();
    if low.contains("bladewaltz") {
        return "Walc Ostrzy".to_string();
    }
    if low.contains("vanish") {
        return "Zniknięcie".to_string();
    }
    if low.contains("castle") {
        return "Roszada".to_string();
    }
    if low.contains("feeltheburn") {
        return "Poczuj Ogień".to_string();
    }
    if low.contains("dieanotherday") {
        return "Śmierć Innego Dnia".to_string();
    }
    if low.contains("nowyouseeme") {
        return "Teraz Mnie Widzisz".to_string();
    }
    if low.contains("flee") {
        return "Ucieczka".to_string();
    }
    // Check standard League Summoner Spells BEFORE stripping GeneratedTip_ keys
    // so `GeneratedTip_SummonerSpell_SummonerSnowball_DisplayName` resolves to `Śnieżka`!
    if has_spell_token(&low, "flash") || low.contains("błysk") || low.contains("blysk") {
        return "Błysk".to_string();
    }
    if has_spell_token(&low, "snowball")
        || has_spell_token(&low, "summonersnowball")
        || low.contains("naznaczenie")
        || low.contains("śnież")
        || low.contains("sniez")
    {
        return "Śnieżka".to_string();
    }
    if has_spell_token(&low, "clarity")
        || has_spell_token(&low, "summonermana")
        || low.contains("przejrzyst")
    {
        return "Mana".to_string();
    }
    if has_spell_token(&low, "barrier") || low.contains("barier") {
        return "Bariera".to_string();
    }
    if has_spell_token(&low, "cleanse")
        || has_spell_token(&low, "summonerboost")
        || low.contains("oczyszcz")
    {
        return "Oczyszcz.".to_string();
    }
    if has_spell_token(&low, "ghost")
        || has_spell_token(&low, "summonerhaste")
        || low.contains("duch")
    {
        return "Duch".to_string();
    }
    if has_spell_token(&low, "ignite")
        || has_spell_token(&low, "summonerdot")
        || low.contains("podpal")
    {
        return "Podpal.".to_string();
    }
    if has_spell_token(&low, "heal")
        || has_spell_token(&low, "summonerheal")
        || low.contains("uzdrow")
    {
        return "Uzdrow.".to_string();
    }
    if has_spell_token(&low, "exhaust") || low.contains("wyczerp") {
        return "Wyczerp.".to_string();
    }
    // Pretty-print any remaining Riot Augment / Mayhem localization keys
    if low.starts_with("generatedtip_") || low.contains("augment_") || low.ends_with("_displayname") {
        let core = trimmed
            .trim_start_matches("GeneratedTip_")
            .trim_start_matches("SummonerSpell_")
            .trim_start_matches("Spell_")
            .trim_start_matches("Augment_")
            .trim_start_matches("ARAM_")
            .trim_start_matches("Kiwi_")
            .trim_end_matches("_DisplayName")
            .trim_end_matches("_Name")
            .replace('_', " ");
        let mut spaced = String::new();
        for (i, ch) in core.chars().enumerate() {
            if i > 0 && ch.is_uppercase() && !spaced.ends_with(' ') {
                spaced.push(' ');
            }
            spaced.push(ch);
        }
        let clean = spaced.trim();
        if !clean.is_empty() {
            return clean.to_string();
        }
    }
    trimmed.to_string()
}

fn norm_live_pct(raw: f64) -> i32 {
    if raw <= 0.0 {
        0
    } else if raw <= 1.0 {
        (raw * 100.0).round() as i32
    } else {
        raw.round() as i32
    }
}

fn norm_pen_pct(raw: f64) -> i32 {
    if raw > 0.01 && raw <= 1.0 {
        ((1.0 - raw) * 100.0).round().max(0.0) as i32
    } else if raw > 1.0 && raw <= 100.0 {
        raw.round() as i32
    } else {
        0
    }
}

fn format_ranked_queue_line(q: &Value) -> String {
    let tier = q.get("tier").and_then(|x| x.as_str()).unwrap_or("");
    if tier.is_empty() || tier.eq_ignore_ascii_case("NONE") || tier.eq_ignore_ascii_case("NA") {
        return "Unranked".to_string();
    }
    let tier_pl = match tier.to_ascii_uppercase().as_str() {
        "IRON" => "Żelazo",
        "BRONZE" => "Brąz",
        "SILVER" => "Srebro",
        "GOLD" => "Złoto",
        "PLATINUM" => "Platyna",
        "EMERALD" => "Szmaragd",
        "DIAMOND" => "Diament",
        "MASTER" => "Mistrz",
        "GRANDMASTER" => "Arcymistrz",
        "CHALLENGER" => "Pretendent",
        _ => tier,
    };
    let div = q.get("division").and_then(|x| x.as_str()).unwrap_or("");
    let lp = q.get("leaguePoints").and_then(|x| x.as_i64()).unwrap_or(0);
    let wins = q.get("wins").and_then(|x| x.as_i64()).unwrap_or(0);
    let losses = q.get("losses").and_then(|x| x.as_i64()).unwrap_or(0);
    let div_part = if div.is_empty() || div.eq_ignore_ascii_case("NA") || matches!(tier.to_ascii_uppercase().as_str(), "MASTER" | "GRANDMASTER" | "CHALLENGER") {
        String::new()
    } else {
        format!(" {}", div)
    };
    if wins + losses > 0 {
        let wr = ((wins as f64 / (wins + losses) as f64) * 100.0).round() as i64;
        format!("{}{} · {} LP ({}% WR)", tier_pl, div_part, lp, wr)
    } else {
        format!("{}{} · {} LP", tier_pl, div_part, lp)
    }
}

pub async fn lcu_get_riot_account_details(client: &Client) -> RiotAccountDetails {
    let Some(lock) = read_lockfile() else {
        return RiotAccountDetails {
            connected: false,
            profile: None,
            rp: 0,
            blue_essence: 0,
            orange_essence: 0,
            honor_level: 0,
            honor_checkpoint: 0,
            availability: "offline".to_string(),
            status_message: String::new(),
            background_skin_id: 0,
            ranked_solo: String::new(),
            ranked_flex: String::new(),
            hovercard_tier: String::new(),
            regalia_crest_type: "prestige".to_string(),
            regalia_prestige_crest: 1,
            challenge_title: String::new(),
            selected_title_id: String::new(),
            selected_challenge_ids: Vec::new(),
            banner_accent: String::new(),
            challenge_level: String::new(),
            challenge_points: 0,
            owned_champions_count: 0,
            owned_skins_count: 0,
            owned_icons_count: 0,
        };
    };
    let base_url = lock.base_url();
    let auth = lock.auth_header();

    let profile = fetch_summoner_profile(client, &base_url, &auth).await;

    let mut rp = 0i64;
    let mut blue_essence = 0i64;
    let mut orange_essence = 0i64;
    if let Ok(r) = client
        .get(format!("{}/lol-store/v1/wallet", base_url))
        .header("Authorization", &auth)
        .send()
        .await
    {
        if r.status().is_success() {
            if let Ok(v) = r.json::<Value>().await {
                rp = v.get("rp").and_then(|x| x.as_i64()).unwrap_or(0);
                blue_essence = v.get("ip").and_then(|x| x.as_i64()).unwrap_or(0);
            }
        }
    }

    let mut honor_level = 0u32;
    let mut honor_checkpoint = 0u32;
    if let Ok(r) = client
        .get(format!("{}/lol-honor-v2/v1/profile", base_url))
        .header("Authorization", &auth)
        .send()
        .await
    {
        if r.status().is_success() {
            if let Ok(v) = r.json::<Value>().await {
                honor_level = v.get("honorLevel").and_then(|x| x.as_u64()).unwrap_or(0) as u32;
                honor_checkpoint = v.get("checkpoint").and_then(|x| x.as_u64()).unwrap_or(0) as u32;
            }
        }
    }

    let mut availability = "chat".to_string();
    let mut status_message = String::new();
    let mut hovercard_tier = String::new();
    if let Ok(r) = client
        .get(format!("{}/lol-chat/v1/me", base_url))
        .header("Authorization", &auth)
        .send()
        .await
    {
        if r.status().is_success() {
            if let Ok(v) = r.json::<Value>().await {
                availability = v
                    .get("availability")
                    .and_then(|x| x.as_str())
                    .unwrap_or("chat")
                    .to_string();
                status_message = v
                    .get("statusMessage")
                    .and_then(|x| x.as_str())
                    .unwrap_or("")
                    .to_string();
                if let Some(lol) = v.get("lol").and_then(|x| x.as_object()) {
                    hovercard_tier = lol
                        .get("rankedLeagueTier")
                        .and_then(|x| x.as_str())
                        .unwrap_or("")
                        .to_string();
                }
            }
        }
    }

    let mut background_skin_id = 0i64;
    if let Ok(r) = client
        .get(format!("{}/lol-summoner/v1/current-summoner/summoner-profile", base_url))
        .header("Authorization", &auth)
        .send()
        .await
    {
        if r.status().is_success() {
            if let Ok(v) = r.json::<Value>().await {
                background_skin_id = v.get("backgroundSkinId").and_then(|x| x.as_i64()).unwrap_or(0);
            }
        }
    }

    let mut ranked_solo = "Unranked".to_string();
    let mut ranked_flex = "Unranked".to_string();
    if let Ok(r) = client
        .get(format!("{}/lol-ranked/v1/current-ranked-stats", base_url))
        .header("Authorization", &auth)
        .send()
        .await
    {
        if r.status().is_success() {
            if let Ok(v) = r.json::<Value>().await {
                if let Some(qm) = v.get("queueMap") {
                    if let Some(s) = qm.get("RANKED_SOLO_5x5") {
                        ranked_solo = format_ranked_queue_line(s);
                    }
                    if let Some(f) = qm.get("RANKED_FLEX_SR") {
                        ranked_flex = format_ranked_queue_line(f);
                    }
                }
            }
        }
    }

    let mut regalia_crest_type = "prestige".to_string();
    let mut regalia_prestige_crest = 1i64;
    if let Ok(r) = client
        .get(format!("{}/lol-regalia/v2/current-summoner/regalia", base_url))
        .header("Authorization", &auth)
        .send()
        .await
    {
        if r.status().is_success() {
            if let Ok(v) = r.json::<Value>().await {
                if let Some(ct) = v.get("preferredCrestType").and_then(|x| x.as_str()) {
                    if !ct.is_empty() {
                        regalia_crest_type = ct.to_string();
                    }
                }
                if let Some(pc) = v.get("selectedPrestigeCrest").and_then(|x| x.as_i64()) {
                    if pc > 0 {
                        regalia_prestige_crest = pc;
                    }
                }
            }
        }
    }

    let mut challenge_title = String::new();
    let mut selected_title_id = String::new();
    let mut selected_challenge_ids = Vec::new();
    let mut banner_accent = String::new();
    let mut challenge_level = String::new();
    let mut challenge_points = 0i64;
    if let Ok(r) = client
        .get(format!("{}/lol-challenges/v1/summary-player-data/local-player", base_url))
        .header("Authorization", &auth)
        .send()
        .await
    {
        if r.status().is_success() {
            if let Ok(v) = r.json::<Value>().await {
                challenge_title = v
                    .get("title")
                    .and_then(|t| t.get("name"))
                    .and_then(|x| x.as_str())
                    .unwrap_or("")
                    .to_string();
                selected_title_id = v
                    .get("title")
                    .and_then(|t| t.get("itemId"))
                    .and_then(|x| x.as_str().map(String::from).or_else(|| x.as_i64().map(|n| n.to_string())))
                    .unwrap_or_default();
                if let Some(top) = v.get("topChallenges").and_then(|x| x.as_array()) {
                    for tc in top.iter().take(3) {
                        if let Some(cid) = tc.get("id").and_then(|x| x.as_i64()) {
                            if cid > 0 {
                                selected_challenge_ids.push(cid);
                            }
                        }
                    }
                }
                banner_accent = v
                    .get("bannerId")
                    .and_then(|x| x.as_str())
                    .unwrap_or("")
                    .to_string();
                challenge_level = v
                    .get("overallChallengeLevel")
                    .and_then(|x| x.as_str())
                    .unwrap_or("")
                    .to_string();
                challenge_points = v.get("totalChallengeScore").and_then(|x| x.as_i64()).unwrap_or(0);
            }
        }
    }

    let mut owned_champions_count = 0u32;
    let mut owned_skins_count = 0u32;
    let mut owned_icons_count = 0u32;
    if let Ok(r) = client
        .get(format!("{}/lol-inventory/v2/inventory/CHAMPION", base_url))
        .header("Authorization", &auth)
        .send()
        .await
    {
        if r.status().is_success() {
            if let Ok(arr) = r.json::<Vec<Value>>().await {
                owned_champions_count = arr.len() as u32;
            }
        }
    }
    if let Ok(r) = client
        .get(format!("{}/lol-inventory/v2/inventory/CHAMPION_SKIN", base_url))
        .header("Authorization", &auth)
        .send()
        .await
    {
        if r.status().is_success() {
            if let Ok(arr) = r.json::<Vec<Value>>().await {
                owned_skins_count = arr.len() as u32;
            }
        }
    }
    if let Ok(r) = client
        .get(format!("{}/lol-inventory/v2/inventory/SUMMONER_ICON", base_url))
        .header("Authorization", &auth)
        .send()
        .await
    {
        if r.status().is_success() {
            if let Ok(arr) = r.json::<Vec<Value>>().await {
                owned_icons_count = arr.len() as u32;
            }
        }
    }

    if let Ok(r) = client
        .get(format!("{}/lol-loot/v1/player-loot", base_url))
        .header("Authorization", &auth)
        .send()
        .await
    {
        if r.status().is_success() {
            if let Ok(arr) = r.json::<Vec<Value>>().await {
                for it in arr {
                    let lid = it.get("lootId").and_then(|x| x.as_str()).unwrap_or("");
                    let cnt = it.get("count").and_then(|x| x.as_u64()).unwrap_or(0) as i64;
                    if lid == "CURRENCY_cosmetic" {
                        orange_essence = cnt;
                    } else if lid == "CURRENCY_champion" && blue_essence == 0 {
                        blue_essence = cnt;
                    }
                }
            }
        }
    }

    RiotAccountDetails {
        connected: true,
        profile,
        rp,
        blue_essence,
        orange_essence,
        honor_level,
        honor_checkpoint,
        availability,
        status_message,
        background_skin_id,
        ranked_solo,
        ranked_flex,
        hovercard_tier,
        regalia_crest_type,
        regalia_prestige_crest,
        challenge_title,
        selected_title_id,
        selected_challenge_ids,
        banner_accent,
        challenge_level,
        challenge_points,
        owned_champions_count,
        owned_skins_count,
        owned_icons_count,
    }
}

pub async fn lcu_get_champion_bg_skins(client: &Client, champion_key: i64) -> Vec<ChampionBgSkin> {
    if champion_key <= 0 {
        return Vec::new();
    }
    let Some(lock) = read_lockfile() else {
        return Vec::new();
    };
    let base_url = lock.base_url();
    let auth = lock.auth_header();

    let mut owned_set: HashSet<i64> = HashSet::new();
    if let Some(prof) = fetch_summoner_profile(client, &base_url, &auth).await {
        let ep = format!(
            "{}/lol-champions/v1/inventories/{}/champions/{}/skins",
            base_url, prof.summoner_id, champion_key
        );
        if let Ok(r) = client.get(&ep).header("Authorization", &auth).send().await {
            if r.status().is_success() {
                if let Ok(arr) = r.json::<Vec<Value>>().await {
                    for s in arr {
                        let id = s.get("id").and_then(|x| x.as_i64()).unwrap_or(0);
                        let owned = s
                            .get("ownership")
                            .and_then(|o| o.get("owned"))
                            .and_then(|x| x.as_bool())
                            .unwrap_or(false);
                        if id > 0 && owned {
                            owned_set.insert(id);
                        }
                    }
                }
            }
        }
    }

    let mut skins = Vec::new();
    let data_ep = format!(
        "{}/lol-game-data/assets/v1/champions/{}.json",
        base_url, champion_key
    );
    if let Ok(r) = client.get(&data_ep).header("Authorization", &auth).send().await {
        if r.status().is_success() {
            if let Ok(v) = r.json::<Value>().await {
                if let Some(arr) = v.get("skins").and_then(|x| x.as_array()) {
                    for s in arr {
                        let id = s.get("id").and_then(|x| x.as_i64()).unwrap_or(0);
                        if id <= 0 {
                            continue;
                        }
                        let skin_num = id % 1000;
                        let name = s
                            .get("name")
                            .and_then(|x| x.as_str())
                            .unwrap_or("")
                            .to_string();
                        let is_base = s.get("isBase").and_then(|x| x.as_bool()).unwrap_or(skin_num == 0);
                        let rarity = s
                            .get("rarity")
                            .and_then(|x| x.as_str())
                            .unwrap_or("kNoRarity")
                            .trim_start_matches('k')
                            .to_string();
                        skins.push(ChampionBgSkin {
                            id,
                            skin_num,
                            name: if name.is_empty() {
                                format!("Skórka #{}", skin_num)
                            } else {
                                name
                            },
                            owned: is_base || owned_set.contains(&id),
                            is_base,
                            rarity,
                        });
                    }
                }
            }
        }
    }
    skins
}

pub async fn lcu_get_owned_icons(client: &Client) -> Vec<OwnedIconItem> {
    let Some(lock) = read_lockfile() else {
        return Vec::new();
    };
    let base_url = lock.base_url();
    let auth = lock.auth_header();

    let mut owned_ids: Vec<i64> = Vec::new();
    if let Ok(r) = client
        .get(format!("{}/lol-inventory/v2/inventory/SUMMONER_ICON", base_url))
        .header("Authorization", &auth)
        .send()
        .await
    {
        if r.status().is_success() {
            if let Ok(arr) = r.json::<Vec<Value>>().await {
                for item in arr {
                    if let Some(id) = item.as_i64() {
                        if id >= 0 {
                            owned_ids.push(id);
                        }
                    } else if let Some(id) = item.get("itemId").and_then(|x| x.as_i64()) {
                        if id >= 0 {
                            owned_ids.push(id);
                        }
                    }
                }
            }
        }
    }

    let mut titles: HashMap<i64, String> = HashMap::new();
    if let Ok(r) = client
        .get(format!("{}/lol-game-data/assets/v1/summoner-icons.json", base_url))
        .header("Authorization", &auth)
        .send()
        .await
    {
        if r.status().is_success() {
            if let Ok(arr) = r.json::<Vec<Value>>().await {
                for ic in arr {
                    let id = ic.get("id").and_then(|x| x.as_i64()).unwrap_or(-1);
                    if id >= 0 {
                        if let Some(t) = ic.get("title").and_then(|x| x.as_str()) {
                            if !t.trim().is_empty() {
                                titles.insert(id, t.trim().to_string());
                            }
                        }
                    }
                }
            }
        }
    }

    owned_ids.sort_unstable();
    owned_ids.dedup();
    owned_ids.reverse(); // Newest icons first

    let mut seen: HashSet<i64> = HashSet::new();
    let mut out: Vec<OwnedIconItem> = Vec::with_capacity(owned_ids.len() + 30);

    // Include ALL owned summoner icons (removed old 400-icon cap) + full classic free 0..=29 pool!
    for id in owned_ids {
        if seen.insert(id) {
            out.push(OwnedIconItem {
                id,
                title: titles
                    .get(&id)
                    .cloned()
                    .unwrap_or_else(|| format!("Ikona #{}", id)),
                is_classic: id <= 29,
            });
        }
    }
    for cid in 0..=29i64 {
        if seen.insert(cid) {
            out.push(OwnedIconItem {
                id: cid,
                title: titles
                    .get(&cid)
                    .cloned()
                    .unwrap_or_else(|| format!("Klasyczna #{}", cid)),
                is_classic: true,
            });
        }
    }
    out
}

pub fn max_unlocked_prestige_crest(summoner_level: u32) -> i64 {
    if summoner_level >= 500 {
        21
    } else if summoner_level >= 30 {
        // Level 30 -> 2, 50 -> 3, 75 -> 4, ..., 475 -> 20
        let extra = ((summoner_level.saturating_sub(25)) / 25) as i64;
        (2 + extra).clamp(2, 20)
    } else {
        1
    }
}

/// Riot ToS-compliant Presence update: updates ONLY real availability & status message
/// (NEVER spoofs ranked tier/division on the hovercard!).
pub async fn lcu_update_presence_studio(
    client: &Client,
    availability: &str,
    status_message: &str,
    _ranked_tier: &str,
    _ranked_division: &str,
    _ranked_queue: &str,
) -> LobbyActionResult {
    let Some(lock) = read_lockfile() else {
        return LobbyActionResult {
            ok: false,
            message: "Klient LoL nie jest uruchomiony".to_string(),
        };
    };
    let base_url = lock.base_url();
    let auth = lock.auth_header();

    let clean_avail = match availability {
        "chat" | "dnd" | "away" | "mobile" | "offline" => availability,
        _ => "chat",
    };

    let body = json!({
        "availability": clean_avail,
        "statusMessage": status_message.chars().take(120).collect::<String>()
    });

    match client
        .put(format!("{}/lol-chat/v1/me", base_url))
        .header("Authorization", &auth)
        .json(&body)
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => LobbyActionResult {
            ok: true,
            message: "Zaktualizowano status i opis obecności w kliencie LoL!".to_string(),
        },
        Ok(r) => LobbyActionResult {
            ok: false,
            message: format!("Nie udało się zaktualizować statusu (HTTP {})", r.status().as_u16()),
        },
        Err(e) => LobbyActionResult {
            ok: false,
            message: format!("Błąd połączenia z LCU: {}", e),
        },
    }
}

pub async fn lcu_update_regalia(
    client: &Client,
    crest_type: &str,
    prestige_crest: i64,
) -> LobbyActionResult {
    let Some(lock) = read_lockfile() else {
        return LobbyActionResult {
            ok: false,
            message: "Klient LoL nie jest uruchomiony".to_string(),
        };
    };
    let base_url = lock.base_url();
    let auth = lock.auth_header();

    let clean_crest = match crest_type.trim().to_ascii_lowercase().as_str() {
        "ranked" => "ranked",
        "none" => "none",
        _ => "prestige",
    };

    // Ownership/entitlement check: clamp prestige crest strictly to the summoner's unlocked level!
    let mut max_prestige = 1i64;
    if let Some(prof) = fetch_summoner_profile(client, &base_url, &auth).await {
        max_prestige = max_unlocked_prestige_crest(prof.summoner_level);
        if clean_crest == "prestige" && prestige_crest > max_prestige {
            return LobbyActionResult {
                ok: false,
                message: format!(
                    "Ta ramka wymaga wyższego poziomu konta (Twój poziom {} odblokowuje ramki 1–{}).",
                    prof.summoner_level, max_prestige
                ),
            };
        }
    } else if clean_crest == "prestige" {
        return LobbyActionResult {
            ok: false,
            message: "Nie udało się zweryfikować poziomu konta w kliencie LoL — spróbuj ponownie."
                .to_string(),
        };
    }

    // Preserve existing `preferredBannerType` (omitting it causes HTTP 400 on modern LCU!).
    let mut existing_banner = "lastSeasonHighestRank".to_string();
    let mut existing_prestige = 1i64;
    if let Ok(r) = client
        .get(format!("{}/lol-regalia/v2/current-summoner/regalia", base_url))
        .header("Authorization", &auth)
        .send()
        .await
    {
        if r.status().is_success() {
            if let Ok(v) = r.json::<Value>().await {
                if let Some(bt) = v.get("preferredBannerType").and_then(|x| x.as_str()) {
                    if !bt.trim().is_empty() {
                        existing_banner = bt.trim().to_string();
                    }
                }
                if let Some(pc) = v.get("selectedPrestigeCrest").and_then(|x| x.as_i64()) {
                    if pc >= 1 {
                        existing_prestige = pc;
                    }
                }
            }
        }
    }

    let safe_prestige = if clean_crest == "prestige" {
        prestige_crest.clamp(1, max_prestige)
    } else {
        existing_prestige.clamp(1, max_prestige)
    };

    let body = json!({
        "preferredBannerType": existing_banner,
        "preferredCrestType": clean_crest,
        "selectedPrestigeCrest": safe_prestige
    });
    match client
        .put(format!(
            "{}/lol-regalia/v2/current-summoner/regalia",
            base_url
        ))
        .header("Authorization", &auth)
        .json(&body)
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => LobbyActionResult {
            ok: true,
            message: "Zaktualizowano ramkę profilu w kliencie LoL!".to_string(),
        },
        Ok(r) => {
            let status = r.status().as_u16();
            let detail = r.text().await.unwrap_or_default();
            LobbyActionResult {
                ok: false,
                message: if detail.contains("RANKED") || clean_crest == "ranked" {
                    format!(
                        "Brak aktywnej rangi do wyświetlenia ramki rankingowej (HTTP {}).",
                        status
                    )
                } else {
                    format!(
                        "Nie udało się zmienić ramki (HTTP {} — sprawdź czy poziom jest odblokowany).",
                        status
                    )
                },
            }
        }
        Err(e) => LobbyActionResult {
            ok: false,
            message: format!("Błąd LCU: {}", e),
        },
    }
}

pub async fn lcu_restart_client_ux(client: &Client) -> LobbyActionResult {
    let Some(lock) = read_lockfile() else {
        return LobbyActionResult {
            ok: false,
            message: "Klient LoL nie jest uruchomiony".to_string(),
        };
    };
    match client
        .post(format!("{}/riotclient/kill-and-restart-ux", lock.base_url()))
        .header("Authorization", lock.auth_header())
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => LobbyActionResult {
            ok: true,
            message: "Zrestartowano interfejs klienta LoL (bez rozłączania z lobby/gry)!".to_string(),
        },
        Ok(r) => LobbyActionResult {
            ok: false,
            message: format!("Nie udało się zrestartować UX (HTTP {})", r.status().as_u16()),
        },
        Err(e) => LobbyActionResult {
            ok: false,
            message: format!("Błąd LCU: {}", e),
        },
    }
}

/// Riot ToS-compliant profile background setter: allows ONLY owned skins (or owned base champions)!
pub async fn lcu_set_profile_background(client: &Client, skin_id: i64) -> LobbyActionResult {
    let Some(lock) = read_lockfile() else {
        return LobbyActionResult {
            ok: false,
            message: "Klient LoL nie jest uruchomiony".to_string(),
        };
    };
    let base_url = lock.base_url();
    let auth = lock.auth_header();
    let champ_key = skin_id / 1000;
    if champ_key <= 0 {
        return LobbyActionResult {
            ok: false,
            message: "Nieprawidłowy identyfikator skórki".to_string(),
        };
    }

    // Verify ownership via LCU inventory so unowned cosmetics can NEVER be applied!
    let mut is_owned = false;
    if let Some(prof) = fetch_summoner_profile(client, &base_url, &auth).await {
        let ep = format!(
            "{}/lol-champions/v1/inventories/{}/champions/{}/skins",
            base_url, prof.summoner_id, champ_key
        );
        if let Ok(r) = client.get(&ep).header("Authorization", &auth).send().await {
            if r.status().is_success() {
                if let Ok(arr) = r.json::<Vec<Value>>().await {
                    for s in arr {
                        let id = s.get("id").and_then(|x| x.as_i64()).unwrap_or(0);
                        let owned = s
                            .get("ownership")
                            .and_then(|o| o.get("owned"))
                            .and_then(|x| x.as_bool())
                            .unwrap_or(false);
                        if id == skin_id && owned {
                            is_owned = true;
                            break;
                        }
                    }
                }
            }
        }
    }
    if !is_owned {
        return LobbyActionResult {
            ok: false,
            message: "Możesz ustawić jako tło profilu wyłącznie posiadane skórki (zgodnie z Riot ToS)."
                .to_string(),
        };
    }

    let body = json!({
        "key": "backgroundSkinId",
        "value": skin_id
    });
    match client
        .post(format!(
            "{}/lol-summoner/v1/current-summoner/summoner-profile",
            base_url
        ))
        .header("Authorization", &auth)
        .json(&body)
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => LobbyActionResult {
            ok: true,
            message: "Ustawiono nowe tło profilu w kliencie LoL!".to_string(),
        },
        Ok(r) => LobbyActionResult {
            ok: false,
            message: format!("Nie udało się ustawić tła profilu (HTTP {})", r.status().as_u16()),
        },
        Err(e) => LobbyActionResult {
            ok: false,
            message: format!("Błąd LCU: {}", e),
        },
    }
}

/// Riot ToS-compliant summoner icon setter: allows ONLY classic icons (0..=29) or owned icons!
pub async fn lcu_set_profile_icon(client: &Client, icon_id: i64) -> LobbyActionResult {
    let Some(lock) = read_lockfile() else {
        return LobbyActionResult {
            ok: false,
            message: "Klient LoL nie jest uruchomiony".to_string(),
        };
    };
    let base_url = lock.base_url();
    let auth = lock.auth_header();

    let mut is_owned = (0..=29).contains(&icon_id);
    if !is_owned {
        if let Ok(r) = client
            .get(format!("{}/lol-inventory/v2/inventory/SUMMONER_ICON", base_url))
            .header("Authorization", &auth)
            .send()
            .await
        {
            if r.status().is_success() {
                if let Ok(arr) = r.json::<Vec<Value>>().await {
                    for item in arr {
                        let id = item
                            .as_i64()
                            .or_else(|| item.get("itemId").and_then(|x| x.as_i64()))
                            .unwrap_or(-1);
                        if id == icon_id {
                            is_owned = true;
                            break;
                        }
                    }
                }
            }
        }
    }
    if !is_owned {
        return LobbyActionResult {
            ok: false,
            message: "Możesz wybrać wyłącznie posiadaną ikonę przywoływacza (zgodnie z Riot ToS)."
                .to_string(),
        };
    }

    let body = json!({ "profileIconId": icon_id });
    match client
        .put(format!(
            "{}/lol-summoner/v1/current-summoner/icon",
            base_url
        ))
        .header("Authorization", &auth)
        .json(&body)
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => LobbyActionResult {
            ok: true,
            message: format!("Zmieniono ikonę przywoływacza (#{})!", icon_id),
        },
        Ok(r) => LobbyActionResult {
            ok: false,
            message: format!(
                "Nie udało się zmienić ikony (upewnij się, że ją posiadasz — HTTP {})",
                r.status().as_u16()
            ),
        },
        Err(e) => LobbyActionResult {
            ok: false,
            message: format!("Błąd LCU: {}", e),
        },
    }
}

struct ScoutTagInput<'a> {
    solo_tier: &'a str,
    solo_wins: u32,
    solo_losses: u32,
    mastery_level: u32,
    mastery_points: i64,
    recent_games: u32,
    recent_wins: u32,
    avg_k: f32,
    avg_d: f32,
    avg_a: f32,
    summoner_level: u32,
}

fn build_aram_scouting_tags(inp: &ScoutTagInput<'_>) -> Vec<ScoutedTag> {
    let mut tags: Vec<ScoutedTag> = Vec::new();

    if inp.mastery_points >= 250_000 || inp.mastery_level >= 25 {
        tags.push(ScoutedTag {
            label: "OTP / Main".to_string(),
            tone: "good".to_string(),
        });
    } else if inp.mastery_points >= 80_000 || inp.mastery_level >= 10 {
        tags.push(ScoutedTag {
            label: "Weteran postaci".to_string(),
            tone: "good".to_string(),
        });
    } else if inp.mastery_points > 0 && inp.mastery_points < 2_500 && inp.mastery_level <= 2 {
        tags.push(ScoutedTag {
            label: "Nowy na postaci".to_string(),
            tone: "warn".to_string(),
        });
    }

    if matches!(
        inp.solo_tier,
        "CHALLENGER" | "GRANDMASTER" | "MASTER" | "DIAMOND"
    ) {
        tags.push(ScoutedTag {
            label: "Wysoka ranga".to_string(),
            tone: "info".to_string(),
        });
    }

    let solo_total = inp.solo_wins + inp.solo_losses;
    // Riot's LCU ranked-stats/{puuid} often returns `losses: 0` for other players — NEVER invent fake 100% WR!
    if inp.solo_losses > 0 && solo_total >= 20 {
        let wr = (inp.solo_wins as f32 / solo_total as f32) * 100.0;
        if wr >= 58.0 {
            tags.push(ScoutedTag {
                label: "Mocny Winrate".to_string(),
                tone: "good".to_string(),
            });
        } else if wr <= 43.0 {
            tags.push(ScoutedTag {
                label: "Słabsza forma".to_string(),
                tone: "bad".to_string(),
            });
        }
    }

    if inp.mastery_points >= 150_000 {
        tags.push(ScoutedTag {
            label: "OTP / Main".to_string(),
            tone: "good".to_string(),
        });
    } else if inp.mastery_points >= 50_000 {
        tags.push(ScoutedTag {
            label: "Doświadczony".to_string(),
            tone: "info".to_string(),
        });
    }

    if inp.recent_games >= 5 {
        let kda = (inp.avg_k + inp.avg_a) / inp.avg_d.max(1.0);
        let rwr = (inp.recent_wins as f32 / inp.recent_games as f32) * 100.0;
        if kda >= 5.2 {
            tags.push(ScoutedTag {
                label: "Snajper KDA".to_string(),
                tone: "good".to_string(),
            });
        }
        if inp.avg_k >= 14.5 {
            tags.push(ScoutedTag {
                label: "Strefa Zabójstw".to_string(),
                tone: "good".to_string(),
            });
        } else if inp.avg_a >= 24.5 {
            tags.push(ScoutedTag {
                label: "Mistrz TF".to_string(),
                tone: "info".to_string(),
            });
        }
        if inp.avg_d >= 13.8 {
            tags.push(ScoutedTag {
                label: "Wysokie ryzyko".to_string(),
                tone: "bad".to_string(),
            });
        }
        if inp.recent_games >= 6 && rwr >= 78.0 {
            tags.push(ScoutedTag {
                label: "Hot Streak".to_string(),
                tone: "good".to_string(),
            });
        } else if inp.recent_games >= 6 && rwr <= 22.0 {
            tags.push(ScoutedTag {
                label: "Cold Streak".to_string(),
                tone: "warn".to_string(),
            });
        }
    }

    if inp.summoner_level >= 550 && tags.len() < 3 {
        tags.push(ScoutedTag {
            label: "Weteran LoL".to_string(),
            tone: "info".to_string(),
        });
    } else if inp.summoner_level > 0 && inp.summoner_level < 45 && tags.len() < 3 {
        tags.push(ScoutedTag {
            label: "Nowe konto".to_string(),
            tone: "warn".to_string(),
        });
    }

    tags.truncate(3);
    tags
}

/// Per-game cache for local LCU scouting so re-opening `Drużyny` never spams `lol-ranked/v1/ranked-stats/{puuid}`.
struct MatchScoutingCache {
    game_id: i64,
    roster_len: usize,
    fetched_at: Instant,
    payload: MatchScoutingPayload,
}

static MATCH_SCOUTING_CACHE: OnceLock<Mutex<Option<MatchScoutingCache>>> = OnceLock::new();

fn read_cached_scouting(game_id: i64, roster_len: usize) -> Option<MatchScoutingPayload> {
    if game_id <= 0 {
        return None;
    }
    let guard = MATCH_SCOUTING_CACHE
        .get_or_init(|| Mutex::new(None))
        .lock()
        .ok()?;
    let entry = guard.as_ref()?;
    if entry.game_id != game_id || entry.roster_len != roster_len || !entry.payload.ok {
        return None;
    }
    let has_any_rank = entry
        .payload
        .players
        .iter()
        .any(|p| p.solo_tier != "UNRANKED" || p.flex_tier != "UNRANKED");
    let max_age = if has_any_rank {
        Duration::from_secs(1800)
    } else {
        Duration::from_secs(45)
    };
    if entry.fetched_at.elapsed() < max_age {
        Some(entry.payload.clone())
    } else {
        None
    }
}

fn store_cached_scouting(game_id: i64, roster_len: usize, payload: &MatchScoutingPayload) {
    if game_id <= 0 || !payload.ok || payload.players.is_empty() {
        return;
    }
    if let Ok(mut guard) = MATCH_SCOUTING_CACHE
        .get_or_init(|| Mutex::new(None))
        .lock()
    {
        *guard = Some(MatchScoutingCache {
            game_id,
            roster_len,
            fetched_at: Instant::now(),
            payload: payload.clone(),
        });
    }
}

/// Porofessor-style local 5v5 ARAM Scouting using strictly local LCU endpoints (ZERO external servers, ZERO telemetry!).
/// Cached per `game_id` + roster size so repeated requests are instant and never hammer the LCU client.
pub async fn lcu_fetch_match_scouting(client: &Client) -> MatchScoutingPayload {
    let Some(lock) = read_lockfile() else {
        return MatchScoutingPayload {
            ok: false,
            game_id: 0,
            queue_id: None,
            players: Vec::new(),
            message: "Klient LoL nie jest uruchomiony".to_string(),
        };
    };
    let base_url = lock.base_url();
    let auth = lock.auth_header();

    let local_profile = fetch_summoner_profile(client, &base_url, &auth).await;
    let local_puuid = local_profile
        .as_ref()
        .map(|p| p.puuid.clone())
        .unwrap_or_default();
    let local_sid = local_profile.as_ref().map(|p| p.summoner_id).unwrap_or(0);

    let mut game_id = 0i64;
    let mut queue_id: Option<i64> = None;
    let mut raw_entries: Vec<(i64, Value)> = Vec::new(); // (team_id, player_json)

    // 1. Primary source: `/lol-gameflow/v1/session` (works in Loading & InProgress for BOTH teams!)
    if let Ok(resp) = client
        .get(format!("{}/lol-gameflow/v1/session", base_url))
        .header("Authorization", &auth)
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(sess) = resp.json::<Value>().await {
                if let Some(gd) = sess.get("gameData") {
                    game_id = gd.get("gameId").and_then(|v| v.as_i64()).unwrap_or(0);
                    queue_id = gd
                        .get("queue")
                        .and_then(|q| q.get("id"))
                        .and_then(|v| v.as_i64());
                    if let Some(t1) = gd.get("teamOne").and_then(|v| v.as_array()) {
                        for p in t1 {
                            raw_entries.push((100, p.clone()));
                        }
                    }
                    if let Some(t2) = gd.get("teamTwo").and_then(|v| v.as_array()) {
                        for p in t2 {
                            raw_entries.push((200, p.clone()));
                        }
                    }
                }
            }
        }
    }

    // 2. Fallback in Champ Select: `/lol-champ-select/v1/session`
    if raw_entries.is_empty() {
        if let Some(cs) = fetch_champ_select_session_json(client, &base_url, &auth).await {
            if let Some(my_team) = cs.get("myTeam").and_then(|v| v.as_array()) {
                for p in my_team {
                    raw_entries.push((100, p.clone()));
                }
            }
            if let Some(their_team) = cs.get("theirTeam").and_then(|v| v.as_array()) {
                for p in their_team {
                    raw_entries.push((200, p.clone()));
                }
            }
        }
    }

    if raw_entries.is_empty() {
        return MatchScoutingPayload {
            ok: false,
            game_id,
            queue_id,
            players: Vec::new(),
            message: "Brak aktywnej drużyny do skautingu (wejdź do Wyboru Bohatera lub Meczu)."
                .to_string(),
        };
    }

    let roster_len = raw_entries.len().min(10);
    if let Some(cached) = read_cached_scouting(game_id, roster_len) {
        return cached;
    }

    // Determine which teamId (100 or 200) is the local player's team
    let mut local_team_id = 100i64;
    for (tid, p) in &raw_entries {
        let puuid = p.get("puuid").and_then(|v| v.as_str()).unwrap_or("");
        let sid = p.get("summonerId").and_then(|v| v.as_i64()).unwrap_or(0);
        if (!local_puuid.is_empty() && puuid == local_puuid) || (local_sid > 0 && sid == local_sid) {
            local_team_id = *tid;
            break;
        }
    }

    let mut players: Vec<ScoutedPlayer> = Vec::with_capacity(raw_entries.len());

    for (idx, (team_id, p)) in raw_entries.into_iter().take(10).enumerate() {
        if idx > 0 {
            tokio::time::sleep(Duration::from_millis(55)).await;
        }
        let mut puuid = p
            .get("puuid")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let mut summoner_id = p.get("summonerId").and_then(|v| v.as_i64()).unwrap_or(0);
        let champ_key = p.get("championId").and_then(|v| v.as_i64()).unwrap_or(0);
        let spell1_id = p
            .get("spell1Id")
            .or_else(|| p.get("selectedSpell1Id"))
            .and_then(|v| v.as_i64())
            .unwrap_or(0);
        let spell2_id = p
            .get("spell2Id")
            .or_else(|| p.get("selectedSpell2Id"))
            .and_then(|v| v.as_i64())
            .unwrap_or(0);
        let mut profile_icon_id = p
            .get("profileIconId")
            .or_else(|| p.get("profileIcon"))
            .and_then(|v| v.as_i64())
            .unwrap_or(29);
        let mut summoner_level = p
            .get("summonerLevel")
            .and_then(|v| v.as_u64())
            .unwrap_or(0) as u32;
        let mut summoner_name = p
            .get("gameName")
            .or_else(|| p.get("riotIdGameName"))
            .or_else(|| p.get("summonerName"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let mut tag_line = p
            .get("tagLine")
            .or_else(|| p.get("riotIdTagLine"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();

        // Fill missing summoner metadata (level, icon, Riot ID, puuid) from local LCU summoner endpoint
        let summ_ep = if !puuid.is_empty() {
            Some(format!("{}/lol-summoner/v2/summoners/puuid/{}", base_url, puuid))
        } else if summoner_id > 0 {
            Some(format!("{}/lol-summoner/v1/summoners/{}", base_url, summoner_id))
        } else {
            None
        };
        if let Some(ep) = summ_ep {
            if let Ok(sr) = client.get(&ep).header("Authorization", &auth).send().await {
                if sr.status().is_success() {
                    if let Ok(sj) = sr.json::<Value>().await {
                        if puuid.is_empty() {
                            puuid = sj
                                .get("puuid")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string();
                        }
                        if summoner_id == 0 {
                            summoner_id =
                                sj.get("summonerId").and_then(|v| v.as_i64()).unwrap_or(0);
                        }
                        if let Some(ic) = sj.get("profileIconId").and_then(|v| v.as_i64()) {
                            if ic >= 0 {
                                profile_icon_id = ic;
                            }
                        }
                        if let Some(lv) = sj.get("summonerLevel").and_then(|v| v.as_u64()) {
                            if lv > 0 {
                                summoner_level = lv as u32;
                            }
                        }
                        let gn = sj.get("gameName").and_then(|v| v.as_str()).unwrap_or("");
                        let tl = sj.get("tagLine").and_then(|v| v.as_str()).unwrap_or("");
                        if !gn.is_empty() {
                            summoner_name = gn.to_string();
                            if !tl.is_empty() {
                                tag_line = tl.to_string();
                            }
                        } else if summoner_name.is_empty() {
                            summoner_name = sj
                                .get("displayName")
                                .and_then(|v| v.as_str())
                                .unwrap_or("Gracz")
                                .to_string();
                        }
                    }
                }
            }
        }

        if summoner_name.trim().is_empty() {
            summoner_name = format!("Gracz #{}", idx + 1);
        }
        let riot_id = if !tag_line.is_empty() {
            format!("{}#{}", summoner_name, tag_line)
        } else {
            summoner_name.clone()
        };
        let is_me = (!local_puuid.is_empty() && puuid == local_puuid)
            || (local_sid > 0 && summoner_id == local_sid);
        let is_ally = team_id == local_team_id;

        // Fetch Ranked Solo/Flex stats via LCU `/lol-ranked/v1/ranked-stats/{puuid}`
        let mut solo_tier = "UNRANKED".to_string();
        let mut solo_division = String::new();
        let mut solo_lp = 0i64;
        let mut solo_wins = 0u32;
        let mut solo_losses = 0u32;
        let mut flex_tier = "UNRANKED".to_string();
        let mut flex_division = String::new();

        if !puuid.is_empty() {
            let rk_ep = if is_me {
                format!("{}/lol-ranked/v1/current-ranked-stats", base_url)
            } else {
                format!("{}/lol-ranked/v1/ranked-stats/{}", base_url, puuid)
            };
            if let Ok(rr) = client.get(&rk_ep).header("Authorization", &auth).send().await {
                if rr.status().is_success() {
                    if let Ok(rv) = rr.json::<Value>().await {
                        if let Some(qmap) = rv.get("queueMap") {
                            if let Some(solo) = qmap.get("RANKED_SOLO_5x5") {
                                let t = solo
                                    .get("tier")
                                    .and_then(|v| v.as_str())
                                    .unwrap_or("NONE")
                                    .to_ascii_uppercase();
                                if !t.is_empty() && t != "NONE" && t != "NA" {
                                    solo_tier = t;
                                    solo_division = solo
                                        .get("division")
                                        .and_then(|v| v.as_str())
                                        .filter(|d| *d != "NA")
                                        .unwrap_or("")
                                        .to_string();
                                    solo_lp = solo
                                        .get("leaguePoints")
                                        .and_then(|v| v.as_i64())
                                        .unwrap_or(0);
                                    solo_wins = solo
                                        .get("wins")
                                        .and_then(|v| v.as_u64())
                                        .unwrap_or(0) as u32;
                                    solo_losses = solo
                                        .get("losses")
                                        .and_then(|v| v.as_u64())
                                        .unwrap_or(0) as u32;
                                }
                            }
                            if let Some(flex) = qmap.get("RANKED_FLEX_SR") {
                                let t = flex
                                    .get("tier")
                                    .and_then(|v| v.as_str())
                                    .unwrap_or("NONE")
                                    .to_ascii_uppercase();
                                if !t.is_empty() && t != "NONE" && t != "NA" {
                                    flex_tier = t;
                                    flex_division = flex
                                        .get("division")
                                        .and_then(|v| v.as_str())
                                        .filter(|d| *d != "NA")
                                        .unwrap_or("")
                                        .to_string();
                                }
                            }
                        }
                    }
                }
            }
        }

        // Fetch Champion Mastery for current champ + top 3 champs via LCU mastery endpoints
        // Self: /lol-champion-mastery/v1/local-player/champion-mastery
        // Others: /lol-collections/v1/inventories/{summonerId}/champion-mastery (the puuid route 404s for non-local accounts!)
        let mut mastery_level = 0u32;
        let mut mastery_points = 0i64;
        let mut top_mastery_keys: Vec<i64> = Vec::new();
        let mut mastery_urls: Vec<String> = Vec::new();
        if is_me {
            mastery_urls.push(format!("{}/lol-champion-mastery/v1/local-player/champion-mastery", base_url));
        }
        if summoner_id > 0 {
            mastery_urls.push(format!(
                "{}/lol-collections/v1/inventories/{}/champion-mastery",
                base_url, summoner_id
            ));
        }
        if !puuid.is_empty() {
            mastery_urls.push(format!(
                "{}/lol-champion-mastery/v1/{}/champion-mastery",
                base_url, puuid
            ));
            mastery_urls.push(format!(
                "{}/lol-champion-mastery/v1/{}/champion-mastery/top?count=12",
                base_url, puuid
            ));
        }
        for ep in mastery_urls {
            if let Ok(mr) = client.get(&ep).header("Authorization", &auth).send().await {
                if mr.status().is_success() {
                    if let Ok(mv) = mr.json::<Value>().await {
                        let maybe_arr = mv
                            .as_array()
                            .or_else(|| mv.get("masteries").and_then(|v| v.as_array()));
                        if let Some(arr) = maybe_arr {
                            if !arr.is_empty() {
                                let mut entries: Vec<(i64, u32, i64)> = arr
                                    .iter()
                                    .filter_map(|item| {
                                        let ck = item.get("championId").and_then(|v| v.as_i64())?;
                                        let lv = item.get("championLevel").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                                        let pts = item.get("championPoints").and_then(|v| v.as_i64()).unwrap_or(0);
                                        if ck > 0 { Some((ck, lv, pts)) } else { None }
                                    })
                                    .collect();
                                entries.sort_by_key(|a| std::cmp::Reverse(a.2));
                                for &(ck, lv, pts) in &entries {
                                    if ck == champ_key && mastery_points == 0 {
                                        mastery_level = lv;
                                        mastery_points = pts;
                                    }
                                }
                                if top_mastery_keys.is_empty() {
                                    top_mastery_keys = entries.iter().take(3).map(|e| e.0).collect();
                                }
                                break;
                            }
                        }
                    }
                }
            }
        }

        // Best-effort recent ARAM/Mayhem games (gracefully skipped on 403/404!)
        let mut recent_games = 0u32;
        let mut recent_wins = 0u32;
        let mut sum_k = 0u32;
        let mut sum_d = 0u32;
        let mut sum_a = 0u32;
        if !puuid.is_empty() {
            let mh_ep = if is_me {
                format!(
                    "{}/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=9",
                    base_url
                )
            } else {
                format!(
                    "{}/lol-match-history/v1/products/lol/{}/matches?begIndex=0&endIndex=9",
                    base_url, puuid
                )
            };
            if let Ok(mhr) = client.get(&mh_ep).header("Authorization", &auth).send().await {
                if mhr.status().is_success() {
                    if let Ok(mhv) = mhr.json::<Value>().await {
                        if let Some(games) = mhv
                            .get("games")
                            .and_then(|g| g.get("games"))
                            .and_then(|v| v.as_array())
                        {
                            for g in games {
                                let qid = g.get("queueId").and_then(|v| v.as_i64()).unwrap_or(0);
                                let mode = g.get("gameMode").and_then(|v| v.as_str()).unwrap_or("");
                                if qid != 450 && qid != 2400 && qid != 2450 && !mode.contains("ARAM") {
                                    continue;
                                }
                                if let Some(part) = g
                                    .get("participants")
                                    .and_then(|v| v.as_array())
                                    .and_then(|arr| arr.first())
                                {
                                    if let Some(st) = part.get("stats") {
                                        recent_games += 1;
                                        if st.get("win").and_then(|v| v.as_bool()).unwrap_or(false) {
                                            recent_wins += 1;
                                        }
                                        sum_k += st.get("kills").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                                        sum_d += st.get("deaths").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                                        sum_a += st.get("assists").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        let recent_avg_kills = if recent_games > 0 {
            (sum_k as f32 / recent_games as f32 * 10.0).round() / 10.0
        } else {
            0.0
        };
        let recent_avg_deaths = if recent_games > 0 {
            (sum_d as f32 / recent_games as f32 * 10.0).round() / 10.0
        } else {
            0.0
        };
        let recent_avg_assists = if recent_games > 0 {
            (sum_a as f32 / recent_games as f32 * 10.0).round() / 10.0
        } else {
            0.0
        };

        let tags = build_aram_scouting_tags(&ScoutTagInput {
            solo_tier: &solo_tier,
            solo_wins,
            solo_losses,
            mastery_level,
            mastery_points,
            recent_games,
            recent_wins,
            avg_k: recent_avg_kills,
            avg_d: recent_avg_deaths,
            avg_a: recent_avg_assists,
            summoner_level,
        });

        players.push(ScoutedPlayer {
            puuid,
            summoner_id,
            riot_id,
            summoner_name,
            profile_icon_id,
            summoner_level,
            team_id,
            is_ally,
            is_me,
            champion_key: champ_key,
            spell1_id,
            spell2_id,
            solo_tier,
            solo_division,
            solo_lp,
            solo_wins,
            solo_losses,
            flex_tier,
            flex_division,
            mastery_level,
            mastery_points,
            top_mastery_keys,
            recent_games,
            recent_wins,
            recent_avg_kills,
            recent_avg_deaths,
            recent_avg_assists,
            tags,
        });
    }

    let payload = MatchScoutingPayload {
        ok: true,
        game_id,
        queue_id,
        players,
        message: "Załadowano dane skautingu lokalnego LCU".to_string(),
    };
    store_cached_scouting(game_id, roster_len, &payload);
    payload
}

pub async fn poll_league_once(
    client: &Client,
    auto_accept: bool,
    auto_pick_favs: bool,
    fav_champ_keys: &[i64],
) -> LeagueStatus {
    let empty_skip = HashSet::new();
    let mut cache = ChampSelectCache::default();
    let (status, _) = poll_league_once_ex(
        client,
        auto_accept,
        auto_pick_favs,
        fav_champ_keys,
        &empty_skip,
        &mut cache,
    )
    .await;
    status
}

pub async fn poll_league_once_ex(
    client: &Client,
    auto_accept: bool,
    auto_pick_favs: bool,
    fav_champ_keys: &[i64],
    skip_bench_keys: &HashSet<i64>,
    cache: &mut ChampSelectCache,
) -> (LeagueStatus, Option<AutoPickPlan>) {
    // Fast-path: read LCU gameflow-phase FIRST so Menu/Lobby/ChampSelect NEVER waste 800ms probing dead :2999!
    let lock_opt = read_lockfile();
    let mut prechecked_raw_phase: Option<String> = None;
    if let Some(ref lock) = lock_opt {
        if let Ok(resp) = client
            .get(format!("{}/lol-gameflow/v1/gameflow-phase", lock.base_url()))
            .header("Authorization", lock.auth_header())
            .send()
            .await
        {
            if resp.status().is_success() {
                if let Ok(raw_text) = resp.text().await {
                    let (_, clean_raw) = map_gameflow_phase(&raw_text);
                    prechecked_raw_phase = Some(clean_raw);
                }
            }
        }
    }

    if lock_opt.is_none() && !cache.last_was_in_game {
        return (LeagueStatus::default(), None);
    }

    let should_probe_live_2999 = match prechecked_raw_phase.as_deref() {
        Some("InProgress") | Some("GameStart") | Some("Reconnect") => true,
        Some(_) => false, // Menu, Lobby, Matchmaking, ReadyCheck, ChampSelect, EndOfGame -> skip :2999 completely!
        None => lock_opt.is_some() || cache.last_was_in_game,
    };

    // 1. Check Live Client Data API (in-game on 127.0.0.1:2999) ONLY when game is actually live!
    if should_probe_live_2999 {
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
                        if cache.last_in_champ_select {
                            cache.reset_lobby_caches();
                        }
                        // Lazily fetch canonical gameId once per match from LCU so Match History NEVER duplicates!
                        let need_game_id = cache.cached_game_id.is_none()
                            || cache
                                .game_id_fetched_at
                                .map(|t| t.elapsed() >= Duration::from_secs(45))
                                .unwrap_or(true);
                        if need_game_id {
                            if let Some(ref lock) = lock_opt {
                                if let Ok(sr) = client
                                    .get(format!("{}/lol-gameflow/v1/session", lock.base_url()))
                                    .header("Authorization", lock.auth_header())
                                    .send()
                                    .await
                                {
                                    if sr.status().is_success() {
                                        if let Ok(sv) = sr.json::<Value>().await {
                                            if let Some(gid) = sv
                                                .get("gameData")
                                                .and_then(|g| g.get("gameId"))
                                                .and_then(|v| v.as_i64())
                                                .filter(|&x| x > 0)
                                            {
                                                cache.cached_game_id = Some(gid);
                                            }
                                            if let Some(qid) = sv
                                                .get("gameData")
                                                .and_then(|g| g.get("queue"))
                                                .and_then(|q| q.get("id"))
                                                .and_then(|v| v.as_i64())
                                            {
                                                cache.cached_queue_id = Some(qid);
                                            }
                                        }
                                    }
                                }
                            }
                            cache.game_id_fetched_at = Some(Instant::now());
                        }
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
                            let sp_obj = p.get("summonerSpells");
                            let sp1_raw = sp_obj
                                .and_then(|s| s.get("summonerSpellOne"))
                                .and_then(|x| x.get("rawDisplayName").or_else(|| x.get("displayName")))
                                .and_then(|v| v.as_str())
                                .unwrap_or("");
                            let sp2_raw = sp_obj
                                .and_then(|s| s.get("summonerSpellTwo"))
                                .and_then(|x| x.get("rawDisplayName").or_else(|| x.get("displayName")))
                                .and_then(|v| v.as_str())
                                .unwrap_or("");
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
                                summoner_spell_1: normalize_summoner_spell_label(sp1_raw),
                                summoner_spell_2: normalize_summoner_spell_label(sp2_raw),
                                items: p_items,
                                skin_id: p.get("skinID").and_then(|v| v.as_i64()).unwrap_or(0),
                            });
                        }
                    }
                    enemy_items.sort();

                    // Consistent item filtering with live_roster (skip Poro-Snax 2052 & empty 0!)
                    let player_items = me
                        .and_then(|p| p.get("items"))
                        .and_then(|v| v.as_array())
                        .map(|arr| {
                            arr.iter()
                                .filter_map(|it| it.get("itemID").and_then(|v| v.as_i64()))
                                .filter(|&iid| iid > 0 && iid != 2052)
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
                        crit_chance: norm_live_pct(stat_f("critChance")),
                        attack_speed_x100: (stat_f("attackSpeed") * 100.0).round() as i32,
                        ability_power: stat_f("abilityPower").round() as i32,
                        attack_damage: stat_f("attackDamage").round() as i32,
                        armor: stat_f("armor").round() as i32,
                        magic_resist: stat_f("magicResist").round() as i32,
                        max_health: stat_f("maxHealth").round() as i32,
                        armor_pen_flat: stat_f("physicalLethality").round() as i32,
                        armor_pen_pct: norm_pen_pct(stat_f("armorPenetrationPercent")),
                        magic_pen_flat: stat_f("magicPenetrationFlat").round() as i32,
                        magic_pen_pct: norm_pen_pct(stat_f("magicPenetrationPercent")),
                        lifesteal: norm_live_pct(stat_f("lifeSteal")),
                        omnivamp: norm_live_pct(stat_f("omnivamp")),
                        heal_shield_power: norm_live_pct(stat_f("healShieldPower")),
                        tenacity: norm_live_pct(stat_f("tenacity")),
                        move_speed: stat_f("moveSpeed").round() as i32,
                        attack_range: stat_f("attackRange").round() as i32,
                        hp_regen: stat_f("healthRegenRate").round() as i32,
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

                    // Detect official GameEnd event only (removed unused live_events combat feed to cut polling CPU)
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

                    let raw_live_mode = live
                        .get("gameData")
                        .and_then(|g| g.get("gameMode"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("");
                    let game_mode = normalize_game_mode_label(raw_live_mode, cache.cached_queue_id)
                        .or_else(|| cache.cached_queue_name.clone());
                    let game_time = live
                        .get("gameData")
                        .and_then(|g| g.get("gameTime"))
                        .and_then(|v| v.as_f64())
                        .unwrap_or(0.0) as u64;

                    let live_skin_num = me
                        .and_then(|p| p.get("skinID"))
                        .and_then(|v| v.as_i64())
                        .filter(|&x| x >= 0);
                    let resolved_in_game_skin_num = cache.cached_selected_skin_num.or(live_skin_num);
                    if cache.cached_selected_skin_num.is_none() && live_skin_num.is_some() {
                        cache.cached_selected_skin_num = live_skin_num;
                    }

                        cache.last_was_in_game = true;
                        return (
                            LeagueStatus {
                                connected: true,
                                phase: "in_game".to_string(),
                                raw_gameflow_phase: "InProgress".to_string(),
                                game_id: cache.cached_game_id,
                                queue_id: cache.cached_queue_id,
                                client_patch: cache.cached_client_patch.clone(),
                                champion_name: me
                                    .and_then(|p| p.get("championName"))
                                    .and_then(|v| v.as_str())
                                    .map(|s| s.to_string()),
                                selected_skin_id: cache.cached_selected_skin_id,
                                selected_skin_num: resolved_in_game_skin_num,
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
                                summoner_profile: cache.cached_profile.clone(),
                                ..Default::default()
                            },
                            None,
                        );
                    }
                }
            }
        }
    }

    // Clear cached game_id & equipped skin once out of active game / champ select
    if !matches!(
        prechecked_raw_phase.as_deref(),
        Some("InProgress") | Some("GameStart") | Some("Reconnect")
    ) {
        cache.cached_game_id = None;
        if !matches!(prechecked_raw_phase.as_deref(), Some("ChampSelect")) {
            cache.cached_selected_skin_id = None;
            cache.cached_selected_skin_num = None;
        }
    }

    // 2. Check LCU API via lockfile
    if let Some(ref lock) = lock_opt {
        let auth_header = lock.auth_header();
        let base_url = lock.base_url();

        // Refresh live LoL client patch at most once every 120s
        let need_patch = cache
            .patch_fetched_at
            .map(|t| t.elapsed() >= Duration::from_secs(120))
            .unwrap_or(true);
        if need_patch {
            if let Some(p) = fetch_client_patch(client, &base_url, &auth_header).await {
                cache.cached_client_patch = Some(p);
            }
            cache.patch_fetched_at = Some(Instant::now());
        }

        // Refresh local summoner profile lazily (every 30s — never blocks 150ms champ select hot loop)
        let need_profile = !cache.last_in_champ_select
            && cache
                .profile_fetched_at
                .map(|t| t.elapsed() >= Duration::from_secs(30))
                .unwrap_or(true);
        if need_profile {
            if let Some(prof) = fetch_summoner_profile(client, &base_url, &auth_header).await {
                cache.cached_profile = Some(prof);
            }
            cache.profile_fetched_at = Some(Instant::now());
        }

        // Ultra-low-CPU short-circuit for idle Menu ("None") -> 1 single GET, ZERO fan-out!
        if prechecked_raw_phase.as_deref() == Some("None") {
            if cache.last_in_champ_select {
                cache.reset_lobby_caches();
            }
            return (
                LeagueStatus {
                    connected: true,
                    phase: "menu".to_string(),
                    raw_gameflow_phase: "None".to_string(),
                    client_patch: cache.cached_client_patch.clone(),
                    summoner_profile: cache.cached_profile.clone(),
                    ..Default::default()
                },
                None,
            );
        }

        // Ultra-low-CPU short-circuit for Party Lobby ("Lobby") -> ONLY fetch party lobby, skip champ-select/ready-check/search!
        if prechecked_raw_phase.as_deref() == Some("Lobby") {
            if cache.last_in_champ_select {
                cache.reset_lobby_caches();
            }
            let local_sid = cache
                .cached_profile
                .as_ref()
                .map(|p| p.summoner_id)
                .unwrap_or(0);
            let party_lobby = fetch_party_lobby_state(
                client,
                &base_url,
                &auth_header,
                local_sid,
                &mut cache.summoner_cache,
            )
            .await;
            return (
                LeagueStatus {
                    connected: true,
                    phase: "lobby".to_string(),
                    raw_gameflow_phase: "Lobby".to_string(),
                    queue_id: party_lobby.as_ref().map(|p| p.queue_id),
                    client_patch: cache.cached_client_patch.clone(),
                    summoner_profile: cache.cached_profile.clone(),
                    party_lobby,
                    ..Default::default()
                },
                None,
            );
        }

        // 2a. Check Champ Select Session (supports BOTH `/lol-champ-select/v1` and `/lol-lobby-team-builder/champ-select/v1`)
        if let Some(session) = fetch_champ_select_session_json(client, &base_url, &auth_header).await
        {
            if let Some(my_team) = session.get("myTeam").and_then(|v| v.as_array()) {
                cache.last_in_champ_select = true;

                // Cached queue ID / mode name (refreshed immediately on entering Champ Select, then every 2.5s)
                let need_queue = cache
                    .queue_fetched_at
                    .map(|t| t.elapsed() >= Duration::from_millis(2500))
                    .unwrap_or(true);
                if need_queue {
                    let (qid, qname) =
                        fetch_gameflow_queue_info(client, &base_url, &auth_header).await;
                    cache.cached_queue_id = qid;
                    cache.cached_queue_name = qname;
                    cache.queue_fetched_at = Some(Instant::now());
                }
                let queue_id = cache.cached_queue_id;
                let game_mode = cache.cached_queue_name.clone();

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
                if selected_skin_id.is_some() {
                    cache.cached_selected_skin_id = selected_skin_id;
                }
                let spell1_id = me
                    .and_then(|m| m.get("spell1Id"))
                    .and_then(|v| v.as_i64())
                    .filter(|&x| x > 0);
                let spell2_id = me
                    .and_then(|m| m.get("spell2Id"))
                    .and_then(|v| v.as_i64())
                    .filter(|&x| x > 0);

                // Cached owned skins: only re-fetch when active champion changes OR every 2.5s!
                let need_skins = champ_id.is_some()
                    && (cache.skins_champ_id != champ_id
                        || cache
                            .skins_fetched_at
                            .map(|t| t.elapsed() >= Duration::from_millis(2500))
                            .unwrap_or(true));
                if need_skins {
                    cache.cached_skins = fetch_owned_skins(client, &base_url, &auth_header).await;
                    cache.skins_champ_id = champ_id;
                    cache.skins_fetched_at = Some(Instant::now());
                } else if champ_id.is_none() {
                    cache.cached_skins.clear();
                    cache.skins_champ_id = None;
                }
                let owned_skins = cache.cached_skins.clone();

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

                // Cached champion swaps / trades (refreshed every 750ms instead of blocking the 150ms poll!)
                let need_swaps = cache
                    .swaps_fetched_at
                    .map(|t| t.elapsed() >= Duration::from_millis(750))
                    .unwrap_or(true);
                if need_swaps {
                    let mut swap_endpoint_used = "champion-swaps".to_string();
                    let mut swaps_arr: Vec<Value> = Vec::new();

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

                    cache.cached_swap_endpoint = swap_endpoint_used;
                    cache.cached_swaps = swaps_arr;
                    cache.swaps_fetched_at = Some(Instant::now());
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
                            if let Some((cached_name, cached_rid)) = cache.summoner_cache.get(&sid)
                            {
                                if !cached_name.is_empty() {
                                    sname = cached_name.clone();
                                }
                                if !cached_rid.is_empty() {
                                    riot_id = cached_rid.clone();
                                }
                            } else if let Ok(sr) = client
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
                                        cache
                                            .summoner_cache
                                            .insert(sid, (sname.clone(), riot_id.clone()));
                                    }
                                }
                            }
                        }
                    }

                    let trade_match = cache.cached_swaps.iter().find(|t| {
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
                        swap_endpoint: cache.cached_swap_endpoint.clone(),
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

                let mut offered_keys =
                    fetch_offered_cards(client, &base_url, &auth_header, &session).await;

                // v0.64.0: Never show champions already held by you or any teammate on the Bench or Offered bar!
                let mut taken_team_champs: HashSet<i64> = teammates
                    .iter()
                    .map(|t| t.champion_key)
                    .filter(|&k| k > 0)
                    .collect();
                if let Some(my_ck) = champ_id {
                    if my_ck > 0 {
                        taken_team_champs.insert(my_ck);
                    }
                }
                bench_keys.retain(|k| !taken_team_champs.contains(k));
                offered_keys.retain(|k| !taken_team_champs.contains(k));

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
                                    local_action_id = act.get("id").and_then(|v| v.as_i64());
                                }
                            }
                        }
                    }
                }

                // BUILD DECOUPLED AUTO-PICK PLAN STRICTLY FOR ARAM: MAYHEM (`queueId == 2400 | 2450`)!
                // Never locks in Ranked, Draft, Swiftplay, or Classic ARAM!
                let mut auto_pick_plan: Option<AutoPickPlan> = None;
                if auto_pick_favs && is_mayhem_queue(queue_id) && !fav_champ_keys.is_empty() {
                    let cur_rank =
                        champ_id.and_then(|cid| fav_champ_keys.iter().position(|&k| k == cid));
                    let mut raw_candidates: Vec<(i64, SelectSource)> = Vec::new();
                    for (rank, &fav_key) in fav_champ_keys.iter().enumerate() {
                        if let Some(cr) = cur_rank {
                            if rank >= cr {
                                break;
                            }
                        }
                        if Some(fav_key) == champ_id || skip_bench_keys.contains(&fav_key) {
                            continue;
                        }
                        let in_bench = bench_keys.contains(&fav_key);
                        let in_offered = offered_keys.contains(&fav_key);
                        if in_bench {
                            raw_candidates.push((fav_key, SelectSource::Bench));
                        } else if in_offered {
                            raw_candidates.push((fav_key, SelectSource::OfferedCard));
                        }
                    }

                    if !raw_candidates.is_empty() {
                        let need_pickable = cache
                            .pickable_fetched_at
                            .map(|t| t.elapsed() >= Duration::from_secs(10))
                            .unwrap_or(true);
                        if need_pickable {
                            cache.cached_pickable =
                                fetch_pickable_champion_set(client, &base_url, &auth_header).await;
                            cache.pickable_fetched_at = Some(Instant::now());
                        }
                        let filtered: Vec<(i64, SelectSource)> = raw_candidates
                            .into_iter()
                            .filter(|(fk, _)| {
                                cache
                                    .cached_pickable
                                    .as_ref()
                                    .map(|set| set.contains(fk))
                                    .unwrap_or(true)
                            })
                            .collect();

                        if !filtered.is_empty() {
                            auto_pick_plan = Some(AutoPickPlan {
                                candidates: filtered,
                                local_action_id,
                            });
                        }
                    }
                }

                if cache.champ_names.is_empty() {
                    if let Ok(resp) = client
                        .get(format!("{}/lol-game-data/assets/v1/champion-summary.json", base_url))
                        .header("Authorization", &auth_header)
                        .send()
                        .await
                    {
                        if resp.status().is_success() {
                            if let Ok(arr) = resp.json::<Vec<Value>>().await {
                                for item in arr {
                                    let cid = item.get("id").and_then(|v| v.as_i64()).unwrap_or(-1);
                                    let alias = item
                                        .get("alias")
                                        .or_else(|| item.get("name"))
                                        .and_then(|v| v.as_str())
                                        .unwrap_or("");
                                    if cid > 0 && !alias.is_empty() {
                                        cache.champ_names.insert(cid, alias.to_string());
                                    }
                                }
                            }
                        }
                    }
                }

                let has_offered = !offered_keys.is_empty();
                // Resolve true base skinNum (handles chromas whose `selectedSkinId % 1000` is NOT a valid DDragon splash!)
                let selected_skin_num = selected_skin_id.map(|sid| {
                    owned_skins
                        .iter()
                        .find(|sk| sk.id == sid)
                        .map(|sk| sk.skin_num)
                        .unwrap_or(sid % 1000)
                });
                if selected_skin_num.is_some() {
                    cache.cached_selected_skin_num = selected_skin_num;
                }

                return (
                    LeagueStatus {
                        connected: true,
                        phase: "champ_select".to_string(),
                        raw_gameflow_phase: "ChampSelect".to_string(),
                        queue_id,
                        client_patch: cache.cached_client_patch.clone(),
                        champion_key: champ_id,
                        champion_name: champ_id.and_then(|id| cache.champ_names.get(&id).cloned()),
                        selected_skin_id,
                        selected_skin_num,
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
                        game_mode,
                        summoner_profile: cache.cached_profile.clone(),
                        ..Default::default()
                    },
                    auto_pick_plan,
                );
            }
        }

        if cache.last_in_champ_select {
            cache.reset_lobby_caches();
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
        // Riot's lobby search-state leaves `timeInQueue` at 0 — read live queue seconds from `/lol-matchmaking/v1/search`!
        if in_queue && queue_time == 0 {
            if let Ok(m_res) = client
                .get(format!("{}/lol-matchmaking/v1/search", base_url))
                .header("Authorization", &auth_header)
                .send()
                .await
            {
                if m_res.status().is_success() {
                    if let Ok(mj) = m_res.json::<Value>().await {
                        let secs = mj
                            .get("timeInQueue")
                            .and_then(|v| v.as_f64())
                            .unwrap_or(0.0);
                        if secs >= 0.0 {
                            queue_time = secs.floor() as u64;
                        }
                    }
                }
            }
        }

        let local_sid = cache
            .cached_profile
            .as_ref()
            .map(|p| p.summoner_id)
            .unwrap_or(0);
        let party_lobby = fetch_party_lobby_state(
            client,
            &base_url,
            &auth_header,
            local_sid,
            &mut cache.summoner_cache,
        )
        .await;

        if ready_active {
            return (
                LeagueStatus {
                    connected: true,
                    phase: "ready_check".to_string(),
                    raw_gameflow_phase: "ReadyCheck".to_string(),
                    queue_id: party_lobby.as_ref().map(|p| p.queue_id),
                    client_patch: cache.cached_client_patch.clone(),
                    ready_check_active: true,
                    ready_check_response: ready_resp,
                    in_queue: true,
                    queue_time,
                    summoner_profile: cache.cached_profile.clone(),
                    party_lobby,
                    ..Default::default()
                },
                None,
            );
        }

        if in_queue {
            return (
                LeagueStatus {
                    connected: true,
                    phase: "matchmaking".to_string(),
                    raw_gameflow_phase: "Matchmaking".to_string(),
                    queue_id: party_lobby.as_ref().map(|p| p.queue_id),
                    client_patch: cache.cached_client_patch.clone(),
                    in_queue: true,
                    queue_time,
                    summoner_profile: cache.cached_profile.clone(),
                    party_lobby,
                    ..Default::default()
                },
                None,
            );
        }

        // 2c. Exact 1:1 LCU gameflow phase mapping + EOG fetch STRICTLY in post-game phases!
        if let Ok(resp) = client
            .get(format!("{}/lol-gameflow/v1/gameflow-phase", base_url))
            .header("Authorization", &auth_header)
            .send()
            .await
        {
            if resp.status().is_success() {
                let raw_text = resp.text().await.unwrap_or_default();
                let (normalized_phase, clean_raw) = map_gameflow_phase(&raw_text);
                let mut last_eog_result: Option<EogMatchResult> = None;

                // Fetch EOG stats & Honor Ballot ONLY in actual post-game phases (NEVER in ordinary Lobby/None!)
                let mut honor_ballot: Option<HonorBallot> = None;
                if matches!(
                    clean_raw.as_str(),
                    "PreEndOfGame" | "EndOfGame" | "WaitingForStats"
                ) {
                    if let Some(b) = fetch_honor_ballot(client, &base_url, &auth_header).await {
                        if clean_raw == "PreEndOfGame" || b.votes_remaining > 0 {
                            honor_ballot = Some(b);
                        }
                    }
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
                                        let local_team_id = lp.get("teamId").and_then(|v| v.as_i64()).unwrap_or(100);
                                        let local_sid_eog = lp.get("summonerId").and_then(|v| v.as_i64()).unwrap_or(0);
                                        let mut eog_players: Vec<EogPlayerStats> = Vec::new();
                                        if let Some(teams_arr) = eog.get("teams").and_then(|v| v.as_array()) {
                                            for team in teams_arr {
                                                let tid = team.get("teamId").and_then(|v| v.as_i64()).unwrap_or(100);
                                                if let Some(pl_arr) = team.get("players").and_then(|v| v.as_array()) {
                                                    for pl in pl_arr {
                                                        let ps = pl.get("stats");
                                                        let ps_i = |k: &str| -> i64 {
                                                            ps.and_then(|s| s.get(k)).and_then(|v| v.as_i64()).unwrap_or(0)
                                                        };
                                                        let mut p_items = Vec::new();
                                                        for slot in ["ITEM0", "ITEM1", "ITEM2", "ITEM3", "ITEM4", "ITEM5"] {
                                                            let iid = ps_i(slot);
                                                            if iid > 0 && iid != 2052 {
                                                                p_items.push(iid);
                                                            }
                                                        }
                                                        let psid = pl.get("summonerId").and_then(|v| v.as_i64()).unwrap_or(0);
                                                        let gname = pl
                                                            .get("riotIdGameName")
                                                            .or_else(|| pl.get("summonerName"))
                                                            .and_then(|v| v.as_str())
                                                            .unwrap_or("Gracz")
                                                            .to_string();
                                                        let gtag = pl
                                                            .get("riotIdTagLine")
                                                            .and_then(|v| v.as_str())
                                                            .unwrap_or("");
                                                        let rid = if !gtag.is_empty() {
                                                            format!("{}#{}", gname, gtag)
                                                        } else {
                                                            gname.clone()
                                                        };
                                                        eog_players.push(EogPlayerStats {
                                                            summoner_name: gname,
                                                            riot_id: rid,
                                                            champion_key: pl.get("championId").and_then(|v| v.as_i64()).unwrap_or(0),
                                                            team_id: tid,
                                                            is_local: pl.get("isLocalPlayer").and_then(|v| v.as_bool()).unwrap_or(false)
                                                                || (local_sid_eog > 0 && psid == local_sid_eog),
                                                            kills: ps_i("CHAMPIONS_KILLED").max(0) as u32,
                                                            deaths: ps_i("NUM_DEATHS").max(0) as u32,
                                                            assists: ps_i("ASSISTS").max(0) as u32,
                                                            damage_to_champs: ps_i("TOTAL_DAMAGE_DEALT_TO_CHAMPIONS").max(0),
                                                            damage_taken: ps_i("TOTAL_DAMAGE_TAKEN").max(0),
                                                            total_heal: ps_i("TOTAL_HEAL").max(0),
                                                            total_shielded: ps_i("TOTAL_DAMAGE_SHIELDED_ON_TEAMMATES").max(0),
                                                            cc_time: ps_i("TIME_CCING_OTHERS").max(0),
                                                            gold_earned: ps_i("GOLD_EARNED").max(0),
                                                            cs: (ps_i("MINIONS_KILLED") + ps_i("NEUTRAL_MINIONS_KILLED")).max(0) as u32,
                                                            largest_multi_kill: ps_i("LARGEST_MULTI_KILL").max(0) as u32,
                                                            items: p_items,
                                                        });
                                                    }
                                                }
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
                                            local_team_id,
                                            players: eog_players,
                                        });
                                    }
                                }
                            }
                        }
                    }
                }

                cache.last_was_in_game = false;
                return (
                    LeagueStatus {
                        connected: true,
                        phase: normalized_phase.to_string(),
                        raw_gameflow_phase: clean_raw,
                        queue_id: party_lobby.as_ref().map(|p| p.queue_id),
                        client_patch: cache.cached_client_patch.clone(),
                        last_eog_result,
                        summoner_profile: cache.cached_profile.clone(),
                        party_lobby,
                        honor_ballot,
                        ..Default::default()
                    },
                    None,
                );
            }
        }
    }

    if lock_opt.is_some() {
        cache.last_was_in_game = false;
    }
    (LeagueStatus::default(), None)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_live_player_stats_semantic_eq() {
        let mut a = LivePlayerStats {
            current_gold: 1005,
            ability_power: 120,
            heal_shield_power: 15,
            ..Default::default()
        };
        let b = LivePlayerStats {
            current_gold: 1018, // same 25g bucket -> no noisy re-render!
            ability_power: 120,
            heal_shield_power: 15,
            ..Default::default()
        };
        assert!(a.semantically_eq(&b));
        a.heal_shield_power = 25;
        assert!(!a.semantically_eq(&b));
        a.heal_shield_power = 15;
        a.current_gold = 1040;
        assert!(!a.semantically_eq(&b));
    }

    #[test]
    fn test_read_lol_hud_config_valid_bounds() {
        let cfg = read_lol_hud_config();
        assert!((0.0..=1.0).contains(&cfg.global_scale));
        assert!(cfg.width >= 800 && cfg.height >= 600);
    }

    #[test]
    fn test_parse_lol_hud_config_persisted_and_fallback() {
        let persisted = r#"{
            "files": [{
                "name": "Game.cfg",
                "sections": [{
                    "name": "HUD",
                    "settings": [
                        { "name": "GlobalScale", "value": "0.1000" },
                        { "name": "MinimapScale", "value": "2.1000" },
                        { "name": "FlipMiniMap", "value": "0" }
                    ]
                }]
            }]
        }"#;
        let game_cfg = "[General]\nWidth=1920\nHeight=1080\n[HUD]\nGlobalScale=0.5000\n";
        let cfg = parse_lol_hud_config_contents(Some(persisted), Some(game_cfg));
        assert!(cfg.found);
        assert!((cfg.global_scale - 0.1).abs() < 1e-6);
        assert!((cfg.minimap_scale - 2.1).abs() < 1e-6);
        assert!(!cfg.flip_minimap);
        assert_eq!(cfg.width, 1920);
        assert_eq!(cfg.height, 1080);
        assert_eq!(cfg.source, "PersistedSettings.json");

        // Numeric JSON value + lowercase section + clamping
        let persisted_num = r#"{"files":[{"sections":[{"name":"hud","settings":[{"name":"GlobalScale","value":1.7},{"name":"FlipMiniMap","value":true}]}]}]}"#;
        let cfg_num = parse_lol_hud_config_contents(Some(persisted_num), None);
        assert!(cfg_num.found);
        assert!((cfg_num.global_scale - 1.0).abs() < 1e-6);
        assert!(cfg_num.flip_minimap);

        // Fallback to game.cfg when PersistedSettings.json is absent or malformed
        let cfg_fb = parse_lol_hud_config_contents(
            Some("{bad json"),
            Some("[General]\nWidth=2560\nHeight=1080\n[HUD]\nGlobalScale=0.35\nFlipMiniMap=1\n"),
        );
        assert!(cfg_fb.found);
        assert!((cfg_fb.global_scale - 0.35).abs() < 1e-6);
        assert_eq!(cfg_fb.width, 2560);
        assert_eq!(cfg_fb.height, 1080);
        assert!(cfg_fb.flip_minimap);
        assert_eq!(cfg_fb.source, "game.cfg");

        // Default when neither file provides GlobalScale
        let cfg_def = parse_lol_hud_config_contents(None, None);
        assert!(!cfg_def.found);
        assert!((cfg_def.global_scale - 0.5).abs() < 1e-6);
        assert_eq!(cfg_def.source, "default");
    }

    #[test]
    fn test_parse_lockfile_contents_with_colons_and_protocol() {
        let parsed = parse_lockfile_contents("LeagueClient:1234:54321:abc:def:xyz:https\n")
            .expect("valid lockfile");
        assert_eq!(parsed.port, "54321");
        assert_eq!(parsed.password, "abc:def:xyz");
        assert_eq!(parsed.protocol, "https");
        assert_eq!(parsed.base_url(), "https://127.0.0.1:54321");

        let http_lock =
            parse_lockfile_contents("LeagueClient:1234:29999:secret:http").expect("http lock");
        assert_eq!(http_lock.base_url(), "http://127.0.0.1:29999");

        assert!(parse_lockfile_contents("bad:format").is_none());
    }

    #[test]
    fn test_map_gameflow_phase_all_states() {
        assert_eq!(map_gameflow_phase("\"None\""), ("menu", "None".to_string()));
        assert_eq!(
            map_gameflow_phase("\"Lobby\""),
            ("lobby", "Lobby".to_string())
        );
        assert_eq!(
            map_gameflow_phase("\"GameStart\""),
            ("game_start", "GameStart".to_string())
        );
        assert_eq!(
            map_gameflow_phase("\"InProgress\""),
            ("loading", "InProgress".to_string())
        );
        assert_eq!(
            map_gameflow_phase("\"Reconnect\""),
            ("reconnect", "Reconnect".to_string())
        );
        assert_eq!(
            map_gameflow_phase("\"EndOfGame\""),
            ("end_of_game", "EndOfGame".to_string())
        );
        assert_eq!(
            map_gameflow_phase("\"WaitingForStats\""),
            ("end_of_game", "WaitingForStats".to_string())
        );
    }

    #[test]
    fn test_normalize_client_patch() {
        assert_eq!(
            normalize_client_patch("\"16.24.640.1234\""),
            Some("16.24.1".to_string())
        );
        assert_eq!(
            normalize_client_patch("16.25.1"),
            Some("16.25.1".to_string())
        );
        assert_eq!(normalize_client_patch("invalid"), None);
    }

    #[test]
    fn test_is_champion_entry_pickable_flags() {
        assert!(is_champion_entry_pickable(&json!({"id": 1, "ownership": {"owned": true}})));
        assert!(is_champion_entry_pickable(&json!({"id": 2, "freeToPlay": true})));
        assert!(is_champion_entry_pickable(&json!({"id": 3, "unlocked": true})));
        assert!(is_champion_entry_pickable(
            &json!({"id": 4, "ownership": {"xboxGPReward": true}})
        ));
        assert!(is_champion_entry_pickable(
            &json!({"id": 5, "ownership": {"loyaltyReward": true}})
        ));
        assert!(is_champion_entry_pickable(
            &json!({"id": 6, "ownership": {"rental": {"rented": true}}})
        ));
        assert!(!is_champion_entry_pickable(
            &json!({"id": 7, "freeToPlay": false, "ownership": {"owned": false}})
        ));
    }

    #[test]
    fn test_queue_display_name() {
        assert_eq!(
            queue_display_name(Some(2400), None),
            Some("ARAM: Mayhem".to_string())
        );
        assert_eq!(
            queue_display_name(Some(450), None),
            Some("Klasyczny ARAM".to_string())
        );
        assert_eq!(
            queue_display_name(Some(420), None),
            Some("Ranked Solo/Duo".to_string())
        );
    }

    #[test]
    fn test_parse_honor_ballot_multi_honor() {
        let sample = json!({
            "gameId": 99887766,
            "votePool": { "votes": 4, "fromGamePlayed": 1, "fromRollover": 2, "fromHighHonor": 1 },
            "honoredPlayers": [{ "recipientPuuid": "puuid-ori", "honorType": "HEART" }],
            "eligibleAllies": [
                {
                    "summonerId": 101,
                    "puuid": "puuid-jhin",
                    "gameName": "FierceHobbit",
                    "championId": 202,
                    "championName": "Jhin",
                    "skinSplashPath": "/lol-game-data/assets/v1/champion-splashes/202/202004.jpg"
                },
                {
                    "summonerId": 102,
                    "puuid": "puuid-ori",
                    "gameName": "FoczkaObiboczka",
                    "championId": 61,
                    "championName": "Orianna",
                    "skinIndex": 2
                }
            ],
            "eligibleOpponents": [
                {
                    "summonerId": 201,
                    "puuid": "puuid-fid",
                    "gameName": "King Crimson",
                    "championId": 9,
                    "championName": "Fiddlesticks"
                }
            ]
        });
        let ballot = parse_honor_ballot_json(&sample).expect("valid multi-honor ballot");
        assert_eq!(ballot.game_id, 99887766);
        assert_eq!(ballot.votes_remaining, 3);
        assert_eq!(ballot.votes_total, 4);
        assert_eq!(ballot.allies.len(), 2);
        assert_eq!(ballot.allies[0].skin_num, 4);
        assert!(!ballot.allies[0].honored);
        assert!(ballot.allies[1].honored);
        assert_eq!(ballot.opponents.len(), 1);
        assert!(!ballot.opponents[0].is_ally);
    }

    #[test]
    fn test_normalize_augment_summoner_spell_keys() {
        assert_eq!(
            normalize_summoner_spell_label("GeneratedTip_Spell_Augment_ARAM_BladeWaltz_DisplayName"),
            "Walc Ostrzy"
        );
        assert_eq!(
            normalize_summoner_spell_label("GeneratedTip_SummonerSpell_SummonerSnowball_DisplayName"),
            "Śnieżka"
        );
        assert_eq!(
            normalize_summoner_spell_label("GeneratedTip_SummonerSpell_SummonerFlash_DisplayName"),
            "Błysk"
        );
        assert_eq!(
            normalize_summoner_spell_label("GeneratedTip_SummonerSpell_SummonerHaste_DisplayName"),
            "Duch"
        );
        assert_eq!(
            normalize_summoner_spell_label("GeneratedTip_Spell_Augment_ARAM_CustomBeam_DisplayName"),
            "Custom Beam"
        );
        assert_eq!(
            normalize_summoner_spell_label("GeneratedTip_Spell_Augment_ARAM_MarkOfTheReaper_DisplayName"),
            "Mark Of The Reaper"
        );
    }

    #[test]
    fn test_profile_studio_rank_and_challenge_helpers() {
        let solo = json!({
            "tier": "PLATINUM",
            "division": "II",
            "leaguePoints": 44,
            "wins": 26,
            "losses": 24
        });
        assert_eq!(format_ranked_queue_line(&solo), "Platyna II · 44 LP (52% WR)");
        let chall = json!({
            "tier": "CHALLENGER",
            "division": "I",
            "leaguePoints": 920,
            "wins": 100,
            "losses": 60
        });
        assert_eq!(format_ranked_queue_line(&chall), "Pretendent · 920 LP (63% WR)");
        assert_eq!(format_ranked_queue_line(&json!({ "tier": "NONE" })), "Unranked");
    }
}
