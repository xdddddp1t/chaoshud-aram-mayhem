#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod card_engine;
mod discord_rpc;
mod favorites;
mod item_catalog;
mod itemsets;
mod league;
mod live_match;
mod match_logic;
mod party_room;
mod player_learner;
mod rank_session;
mod rso;
mod scanner;
mod skill_orders;
mod stats_engine;
mod telemetry;
mod updater;

use discord_rpc::{
    build_activity_payload, discord_oauth_pkce_login_with_token, now_unix_secs,
    with_logo_fallback_assets, DiscordActivitySnapshot, DiscordOAuthResult, DiscordRpcConfig,
    DiscordRpcStatus, LocalDiscordPipe, DEFAULT_DISCORD_APP_ID,
};
use rank_session::{
    exchange_discord_token_for_rank_session, fetch_verified_rank, logout_rank_session,
    VerifiedRankInfo,
};
use party_room::{
    party_room_action as rpc_party_action, party_room_configure as rpc_party_configure,
    party_room_create as rpc_party_create, party_room_join as rpc_party_join,
    party_room_leave as rpc_party_leave, party_room_poll as rpc_party_poll,
    party_room_share_build as rpc_party_share_build,
    party_room_sync_lobby as rpc_party_sync_lobby, PartyRoomResult,
};
use telemetry::{
    fetch_community_meta, submit_anonymous_match, CommunityMetaSnapshot, MatchStatsSubmission,
    TelemetrySubmitResult,
};

use favorites::{
    import_favorites_to_disk, read_config_from_disk, read_favorites_from_disk,
    read_match_history_from_disk, read_match_session_from_disk, save_config_to_disk,
    save_match_history_to_disk, save_match_session_to_disk, toggle_favorite_on_disk, ConfigPayload,
    FavoritesMap, FavoritesPayload,
};
use itemsets::{export_item_sets_to_lol, ExportItemSetResult, NamedRiotItemSet};
use league::{
    build_local_lcu_client, execute_auto_pick_plan, lcu_auto_honor_ballot,
    lcu_create_mayhem_lobby, lcu_fetch_match_detail, lcu_fetch_match_history,
    lcu_fetch_match_scouting,
    lcu_get_champ_select_chat, lcu_get_champion_bg_skins, lcu_get_friend_preview,
    lcu_get_online_friends, lcu_get_owned_icons, lcu_get_pending_invites,
    lcu_get_riot_account_details, lcu_honor_player, lcu_invite_friend, lcu_kick_lobby_member, lcu_pick_champion,
    lcu_play_again, lcu_reroll, lcu_respond_friend_request, lcu_respond_party_invite,
    lcu_respond_ready_check, lcu_restart_client_ux, lcu_select_skin, lcu_send_lobby_chat,
    lcu_set_profile_background, lcu_set_profile_icon, lcu_set_spells, lcu_skip_honor,
    lcu_swap_bench, lcu_toggle_queue, lcu_trade_action, lcu_update_presence_studio,
    lcu_update_regalia, poll_league_once, poll_league_once_ex, read_lol_hud_config,
    set_custom_league_install_dir, ChampSelectCache, ChampSelectChatMessage, ChampionBgSkin,
    FriendPreview, LcuMatchDetailPayload, LcuMatchHistoryPayload, LeagueStatus, LobbyActionResult,
    LolHudConfig,
    MatchScoutingPayload, OnlineFriend, OwnedIconItem, PendingInvite, RiotAccountDetails,
};
use updater::{
    check_for_github_update, download_and_apply_update, install_specific_github_release,
    list_github_releases, ReleaseHistoryResult, UpdateCheckResult, UpdateInstallResult,
    UpdaterState,
};
use rso::open_allowed_external_url;
use scanner::{
    create_cached_ocr_engine, find_lol_game_window, get_cursor_normalized, get_primary_screen_rect,
    is_left_alt_down, is_left_mouse_down, is_lol_or_overlay_foreground, is_right_mouse_down,
    poll_left_alt_hotkeys_mask, scan_cards_fast, scan_skill_bar, scan_tooltip_near_cursor,
    scan_xp_arc_pct, DetectedSkillBar, ScanResult, ScannedTextCluster,
    WindowRect,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::window::Color;
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, PhysicalSize, State, WebviewUrl,
    WebviewWindowBuilder,
};

const OVERLAY_BROWSER_ARGS: &str =
    "--disable-features=msWebOOUI,msPdfOOUI,CalculateNativeWinOcclusion";

fn create_overlay_window(app: &AppHandle, target_rect: WindowRect) -> Result<tauri::WebviewWindow, String> {
    let builder = WebviewWindowBuilder::new(
        app,
        "overlay",
        WebviewUrl::App("index.html#overlay".into()),
    )
    .title("ChaosHub In-Game HUD")
    .visible(false)
    .decorations(false)
    .transparent(true)
    .always_on_top(true)
    .skip_taskbar(true)
    .resizable(false)
    .focused(false)
    .shadow(false)
    .additional_browser_args(OVERLAY_BROWSER_ARGS);

    let win = builder.build().map_err(|e| format!("{}", e))?;
    let _ = win.set_background_color(Some(Color(0, 0, 0, 0)));
    let _ = win.set_ignore_cursor_events(true);
    let _ = win.set_position(PhysicalPosition::new(target_rect.left, target_rect.top));
    let _ = win.set_size(PhysicalSize::new(
        target_rect.width.max(320) as u32,
        target_rect.height.max(200) as u32,
    ));
    Ok(win)
}

/// Safely creates or returns the dynamic transparent in-game overlay window on the main UI thread
/// with WebView2 browser args strictly matching `tauri.conf.json` (prevents HRESULT 0x8007139F!).
fn ensure_overlay_window(app: &AppHandle, target_rect: WindowRect) -> Option<tauri::WebviewWindow> {
    if let Some(existing) = app.get_webview_window("overlay") {
        return Some(existing);
    }
    let (tx, rx) = std::sync::mpsc::sync_channel::<Result<tauri::WebviewWindow, String>>(1);
    let app_clone = app.clone();
    if let Err(e) = app.run_on_main_thread(move || {
        let res = create_overlay_window(&app_clone, target_rect);
        let _ = tx.send(res);
    }) {
        eprintln!("[ChaosHub] run_on_main_thread overlay create failed: {}", e);
        return None;
    }
    match rx.recv_timeout(Duration::from_secs(3)) {
        Ok(Ok(win)) => Some(win),
        Ok(Err(e)) => {
            eprintln!("[ChaosHub] overlay WebView create failed: {}", e);
            None
        }
        Err(e) => {
            eprintln!("[ChaosHub] overlay WebView create timed out: {}", e);
            None
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HitRect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct HoverSyncStatus {
    active: bool,
    remaining_sec: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct OverlayState {
    enabled: bool,
    preview_mode: bool,
    lol_active: bool,
    visible: bool,
}

impl Default for OverlayState {
    fn default() -> Self {
        Self {
            enabled: true,
            preview_mode: false,
            lol_active: false,
            visible: false,
        }
    }
}

struct SharedState {
    overlay: Mutex<OverlayState>,
    league: Mutex<LeagueStatus>,
    app_state: Mutex<Option<Value>>,
    hit_rects: Mutex<Vec<HitRect>>,
    active_rect: Mutex<WindowRect>,
    last_lol_rect: Mutex<Option<WindowRect>>,
    visible_clusters: Mutex<Vec<ScannedTextCluster>>,
    pending_auto_pick: Mutex<Option<(String, Instant)>>,
    post_click_verify_until: Mutex<Option<Instant>>,
    card_hover_active: AtomicBool,
    card_hover_hold_until: Mutex<Option<Instant>>,
    hover_sync_until: Mutex<Option<Instant>>,
    force_rescan: AtomicBool,
    skill_bar_vision_lock: Mutex<Option<DetectedSkillBar>>,
    skill_bar_lock_reset: AtomicBool,
    auto_accept_match: Mutex<bool>,
    auto_pick_favorites: Mutex<bool>,
    auto_pick_done_in_lobby: Mutex<bool>,
    favorite_champion_keys: Mutex<Vec<i64>>,
    block_right_click: Mutex<bool>,
    scan_speed: Mutex<String>,
    discord_cfg: Mutex<DiscordRpcConfig>,
    discord_status: Mutex<DiscordRpcStatus>,
    http_client: reqwest::Client,
    updater: UpdaterState,
}

fn broadcast_overlay_status(app: &AppHandle, st: &OverlayState) {
    let _ = app.emit("overlay:status", st.clone());
}

fn broadcast_hover_sync_status(app: &AppHandle, active: bool, remaining_sec: u64) {
    let _ = app.emit(
        "hover_sync:status",
        HoverSyncStatus {
            active,
            remaining_sec,
        },
    );
}

#[tauri::command]
fn set_hover_sync_mode(
    app: AppHandle,
    state: State<SharedState>,
    enabled: bool,
    duration_secs: Option<u64>,
) -> HoverSyncStatus {
    let secs = duration_secs.unwrap_or(15).clamp(5, 30);
    let mut guard = state.hover_sync_until.lock().unwrap();
    if enabled {
        *guard = Some(Instant::now() + Duration::from_secs(secs));
        drop(guard);
        broadcast_hover_sync_status(&app, true, secs);
        HoverSyncStatus {
            active: true,
            remaining_sec: secs,
        }
    } else {
        *guard = None;
        drop(guard);
        broadcast_hover_sync_status(&app, false, 0);
        HoverSyncStatus {
            active: false,
            remaining_sec: 0,
        }
    }
}

fn extract_poll_flags(state: &SharedState) -> (bool, bool, Vec<i64>) {
    let auto_acc = *state.auto_accept_match.lock().unwrap();
    let auto_pick = *state.auto_pick_favorites.lock().unwrap()
        && !*state.auto_pick_done_in_lobby.lock().unwrap();
    let fav_keys = state.favorite_champion_keys.lock().unwrap().clone();
    (auto_acc, auto_pick, fav_keys)
}

#[tauri::command]
fn set_card_hover_active(state: State<SharedState>, active: bool) {
    state.card_hover_active.store(active, Ordering::SeqCst);
    let mut hold = state.card_hover_hold_until.lock().unwrap();
    if active {
        *hold = Some(Instant::now() + Duration::from_secs(30));
    } else {
        // 360ms grace after hover closes so WebView2 fully hides the hover panel before OCR scans the title strip!
        *hold = Some(Instant::now() + Duration::from_millis(360));
    }
}

#[tauri::command]
fn toggle_overlay(app: AppHandle, state: State<SharedState>) -> OverlayState {
    let mut ov = state.overlay.lock().unwrap();
    ov.enabled = !ov.enabled;
    if !ov.enabled {
        if let Some(win) = app.get_webview_window("overlay") {
            let _ = win.hide();
        }
        ov.visible = false;
    }
    let snapshot = ov.clone();
    drop(ov);
    broadcast_overlay_status(&app, &snapshot);
    snapshot
}

#[tauri::command]
fn set_preview_mode(state: State<SharedState>, app: AppHandle, preview: bool) -> OverlayState {
    let mut ov = state.overlay.lock().unwrap();
    ov.preview_mode = preview;
    let snapshot = ov.clone();
    drop(ov);
    if let Some(overlay) = app.get_webview_window("overlay") {
        if preview {
            let _ = overlay.show();
            let _ = overlay.set_always_on_top(true);
            let _ = overlay.set_ignore_cursor_events(false);
            let _ = overlay.set_focus();
        } else {
            let _ = overlay.set_ignore_cursor_events(true);
        }
    }
    broadcast_overlay_status(&app, &snapshot);
    snapshot
}

#[tauri::command]
fn update_hit_rects(state: State<SharedState>, rects: Vec<HitRect>) {
    *state.hit_rects.lock().unwrap() = rects;
}

#[tauri::command]
async fn scan_screen_cards(
    app: AppHandle,
    state: State<'_, SharedState>,
) -> Result<ScanResult, String> {
    // Wipe cached scanner state first so TASK 2 heartbeat NEVER resurrects old cards!
    state.force_rescan.store(true, Ordering::SeqCst);
    state.visible_clusters.lock().unwrap().clear();
    *state.pending_auto_pick.lock().unwrap() = None;

    let rect = *state.active_rect.lock().unwrap();
    let app_clone = app.clone();
    let res = tauri::async_runtime::spawn_blocking(move || {
        let mut dummy_sig = 0u64;
        let mut buf = Vec::new();
        let mut ocr_buf = Vec::new();
        let engine = create_cached_ocr_engine();
        scan_cards_fast(&rect, &mut dummy_sig, engine.as_ref(), &mut buf, &mut ocr_buf, true)
            .unwrap_or_else(|| ScanResult::empty(rect.width, rect.height, true, None))
    })
    .await
    .map_err(|e| e.to_string())?;
    let _ = app_clone.emit("cards:scanned", res.clone());
    Ok(res)
}

fn dispatch_left_alt_hotkey(app: &AppHandle, bit_idx: usize) {
    let state = app.state::<SharedState>();
    match bit_idx {
        0 => {
            // Left Alt + M: Toggle HUD
            let mut ov = state.overlay.lock().unwrap();
            ov.enabled = !ov.enabled;
            if !ov.enabled {
                if let Some(win) = app.get_webview_window("overlay") {
                    let _ = win.hide();
                }
                ov.visible = false;
            }
            let snap = ov.clone();
            drop(ov);
            broadcast_overlay_status(app, &snap);
        }
        1 => {
            // Left Alt + S: Clean forced card rescan (never leaves old cards!)
            state.force_rescan.store(true, Ordering::SeqCst);
            state.visible_clusters.lock().unwrap().clear();
            *state.pending_auto_pick.lock().unwrap() = None;
            let rect = *state.active_rect.lock().unwrap();
            let app_handle = app.clone();
            tauri::async_runtime::spawn_blocking(move || {
                let mut sig = 0u64;
                let mut buf = Vec::new();
                let mut ocr_buf = Vec::new();
                let engine = create_cached_ocr_engine();
                let res = scan_cards_fast(
                    &rect,
                    &mut sig,
                    engine.as_ref(),
                    &mut buf,
                    &mut ocr_buf,
                    true,
                )
                .unwrap_or_else(|| ScanResult::empty(rect.width, rect.height, true, None));
                let _ = app_handle.emit("cards:scanned", res);
            });
        }
        2 => {
            // Left Alt + A: Toggle Hover-Sync mid-game card capture (15s)
            let mut guard = state.hover_sync_until.lock().unwrap();
            let now_active = guard.map(|until| Instant::now() < until).unwrap_or(false);
            if now_active {
                *guard = None;
                drop(guard);
                broadcast_hover_sync_status(app, false, 0);
            } else {
                let secs = 15u64;
                *guard = Some(Instant::now() + Duration::from_secs(secs));
                drop(guard);
                broadcast_hover_sync_status(app, true, secs);
            }
        }
        3 => {
            // Left Alt + B: Cycle Build
            let _ = app.emit_to("main", "hotkey:cycle_build", true);
        }
        4 => {
            // Left Alt + H: Toggle QWER Skill Highlight
            let _ = app.emit_to("main", "hotkey:toggle_skill_hud", true);
        }
        5 => {
            // Left Alt + T: Toggle Tactical Enemy Weakness Table
            let _ = app.emit_to("overlay", "hotkey:toggle_tactical", true);
        }
        _ => {}
    }
}

#[tauri::command]
async fn lobby_trade_action(
    app: AppHandle,
    state: State<'_, SharedState>,
    trade_id: i64,
    action: String,
) -> Result<LobbyActionResult, String> {
    let client = state.http_client.clone();
    let (auto_acc, auto_pick, fav_keys) = extract_poll_flags(&state);
    let res = lcu_trade_action(&client, trade_id, &action).await;
    if res.ok {
        let next = poll_league_once(&client, auto_acc, auto_pick, &fav_keys).await;
        *state.league.lock().unwrap() = next.clone();
        let _ = app.emit("league:update", next);
    }
    Ok(res)
}

#[tauri::command]
async fn lobby_swap_bench(
    app: AppHandle,
    state: State<'_, SharedState>,
    champion_key: i64,
) -> Result<LobbyActionResult, String> {
    let client = state.http_client.clone();
    *state.auto_pick_done_in_lobby.lock().unwrap() = true;
    let (auto_acc, auto_pick, fav_keys) = extract_poll_flags(&state);
    let res = lcu_swap_bench(&client, champion_key).await;
    if res.ok {
        let next = poll_league_once(&client, auto_acc, auto_pick, &fav_keys).await;
        *state.league.lock().unwrap() = next.clone();
        let _ = app.emit("league:update", next);
    }
    Ok(res)
}

#[tauri::command]
async fn lobby_reroll(
    app: AppHandle,
    state: State<'_, SharedState>,
) -> Result<LobbyActionResult, String> {
    let client = state.http_client.clone();
    let (auto_acc, auto_pick, fav_keys) = extract_poll_flags(&state);
    let res = lcu_reroll(&client).await;
    if res.ok {
        let next = poll_league_once(&client, auto_acc, auto_pick, &fav_keys).await;
        *state.league.lock().unwrap() = next.clone();
        let _ = app.emit("league:update", next);
    }
    Ok(res)
}

#[tauri::command]
async fn lobby_pick_champion(
    app: AppHandle,
    state: State<'_, SharedState>,
    champion_key: i64,
    lock_in: bool,
) -> Result<LobbyActionResult, String> {
    let client = state.http_client.clone();
    *state.auto_pick_done_in_lobby.lock().unwrap() = true;
    let (auto_acc, auto_pick, fav_keys) = extract_poll_flags(&state);
    let res = lcu_pick_champion(&client, champion_key, lock_in).await;
    if res.ok {
        let next = poll_league_once(&client, auto_acc, auto_pick, &fav_keys).await;
        *state.league.lock().unwrap() = next.clone();
        let _ = app.emit("league:update", next);
    }
    Ok(res)
}

#[tauri::command]
async fn lobby_respond_ready_check(
    app: AppHandle,
    state: State<'_, SharedState>,
    accept: bool,
) -> Result<LobbyActionResult, String> {
    let client = state.http_client.clone();
    let (auto_acc, auto_pick, fav_keys) = extract_poll_flags(&state);
    let res = lcu_respond_ready_check(&client, accept).await;
    let next = poll_league_once(&client, auto_acc, auto_pick, &fav_keys).await;
    *state.league.lock().unwrap() = next.clone();
    let _ = app.emit("league:update", next);
    Ok(res)
}

#[tauri::command]
fn set_auto_accept_match(state: State<SharedState>, enabled: bool) -> bool {
    *state.auto_accept_match.lock().unwrap() = enabled;
    enabled
}

#[tauri::command]
fn set_auto_pick_config(
    state: State<SharedState>,
    enabled: bool,
    favorite_champion_keys: Vec<i64>,
) -> bool {
    *state.auto_pick_favorites.lock().unwrap() = enabled;
    *state.favorite_champion_keys.lock().unwrap() = favorite_champion_keys;
    enabled
}

#[tauri::command]
async fn lobby_toggle_queue(
    app: AppHandle,
    state: State<'_, SharedState>,
    start: bool,
) -> Result<LobbyActionResult, String> {
    let client = state.http_client.clone();
    let (auto_acc, auto_pick, fav_keys) = extract_poll_flags(&state);
    let res = lcu_toggle_queue(&client, start).await;
    let next = poll_league_once(&client, auto_acc, auto_pick, &fav_keys).await;
    *state.league.lock().unwrap() = next.clone();
    let _ = app.emit("league:update", next);
    Ok(res)
}

#[tauri::command]
async fn lobby_play_again(
    app: AppHandle,
    state: State<'_, SharedState>,
    auto_start_queue: Option<bool>,
) -> Result<LobbyActionResult, String> {
    let client = state.http_client.clone();
    let (auto_acc, auto_pick, fav_keys) = extract_poll_flags(&state);
    let res = lcu_play_again(&client, auto_start_queue.unwrap_or(false)).await;
    let next = poll_league_once(&client, auto_acc, auto_pick, &fav_keys).await;
    *state.league.lock().unwrap() = next.clone();
    let _ = app.emit("league:update", next);
    Ok(res)
}

#[tauri::command]
fn get_lol_hud_config() -> LolHudConfig {
    read_lol_hud_config()
}

#[tauri::command]
async fn fetch_lcu_match_detail(
    state: State<'_, SharedState>,
    game_id: i64,
) -> Result<LcuMatchDetailPayload, String> {
    let client = state.http_client.clone();
    Ok(lcu_fetch_match_detail(&client, game_id).await)
}

#[tauri::command]
async fn fetch_lcu_match_history(
    state: State<'_, SharedState>,
) -> Result<LcuMatchHistoryPayload, String> {
    let client = state.http_client.clone();
    Ok(lcu_fetch_match_history(&client).await)
}

#[tauri::command]
async fn lobby_select_skin(
    app: AppHandle,
    state: State<'_, SharedState>,
    skin_id: i64,
) -> Result<LobbyActionResult, String> {
    let client = state.http_client.clone();
    let (auto_acc, auto_pick, fav_keys) = extract_poll_flags(&state);
    let res = lcu_select_skin(&client, skin_id).await;
    if res.ok {
        let next = poll_league_once(&client, auto_acc, auto_pick, &fav_keys).await;
        *state.league.lock().unwrap() = next.clone();
        let _ = app.emit("league:update", next);
    }
    Ok(res)
}

#[tauri::command]
async fn lobby_set_spells(
    app: AppHandle,
    state: State<'_, SharedState>,
    spell1_id: i64,
    spell2_id: i64,
) -> Result<LobbyActionResult, String> {
    let client = state.http_client.clone();
    let (auto_acc, auto_pick, fav_keys) = extract_poll_flags(&state);
    let res = lcu_set_spells(&client, spell1_id, spell2_id).await;
    if res.ok {
        let next = poll_league_once(&client, auto_acc, auto_pick, &fav_keys).await;
        *state.league.lock().unwrap() = next.clone();
        let _ = app.emit("league:update", next);
    }
    Ok(res)
}

#[tauri::command]
fn get_overlay_state(state: State<SharedState>) -> OverlayState {
    state.overlay.lock().unwrap().clone()
}

#[tauri::command]
fn get_league_status(state: State<SharedState>) -> LeagueStatus {
    state.league.lock().unwrap().clone()
}

#[tauri::command]
fn sync_app_state(app: AppHandle, state: State<SharedState>, payload: Value) {
    if app.get_webview_window("overlay").is_some() {
        *state.app_state.lock().unwrap() = Some(payload.clone());
        let _ = app.emit_to("overlay", "state:sync", payload);
    } else {
        *state.app_state.lock().unwrap() = Some(payload);
    }
}

#[tauri::command]
fn get_synced_app_state(state: State<SharedState>) -> Option<Value> {
    state.app_state.lock().unwrap().clone()
}

#[tauri::command]
fn export_item_sets(champion_id: String, sets: Vec<NamedRiotItemSet>) -> ExportItemSetResult {
    export_item_sets_to_lol(champion_id, sets)
}

#[tauri::command]
fn load_favorites() -> FavoritesPayload {
    read_favorites_from_disk()
}

#[tauri::command]
fn toggle_favorite_augment(
    app: AppHandle,
    champion_id: String,
    augment_id: String,
) -> FavoritesPayload {
    let payload = toggle_favorite_on_disk(&champion_id, &augment_id);
    let _ = app.emit("favorites:updated", payload.clone());
    payload
}

#[tauri::command]
fn load_app_config() -> ConfigPayload {
    read_config_from_disk()
}

#[tauri::command]
fn save_app_config(state: State<SharedState>, config: Value) -> ConfigPayload {
    if let Some(auto_acc) = config.get("autoAcceptMatch").and_then(|v| v.as_bool()) {
        *state.auto_accept_match.lock().unwrap() = auto_acc;
    }
    if let Some(auto_pick) = config.get("autoPickFavorites").and_then(|v| v.as_bool()) {
        *state.auto_pick_favorites.lock().unwrap() = auto_pick;
    }
    if let Some(arr) = config.get("favoriteChampionKeys").and_then(|v| v.as_array()) {
        let keys: Vec<i64> = arr.iter().filter_map(|v| v.as_i64()).collect();
        *state.favorite_champion_keys.lock().unwrap() = keys;
    }
    if let Some(brc) = config.get("blockRightClick").and_then(|v| v.as_bool()) {
        *state.block_right_click.lock().unwrap() = brc;
    }
    if let Some(spd) = config.get("scanSpeed").and_then(|v| v.as_str()) {
        *state.scan_speed.lock().unwrap() = spd.to_string();
    }
    let custom_lol_path = config
        .get("lolInstallPath")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    set_custom_league_install_dir(custom_lol_path);
    {
        let mut dcfg = state.discord_cfg.lock().unwrap();
        if let Some(en) = config.get("discordRpcEnabled").and_then(|v| v.as_bool()) {
            dcfg.enabled = en;
        }
        if let Some(cid) = config.get("discordAppId").and_then(|v| v.as_str()) {
            let trimmed = cid.trim();
            dcfg.client_id = if trimmed.is_empty() {
                DEFAULT_DISCORD_APP_ID.to_string()
            } else {
                trimmed.to_string()
            };
        }
        if let Some(sk) = config.get("discordShowKda").and_then(|v| v.as_bool()) {
            dcfg.show_kda = sk;
        }
        if let Some(sc) = config.get("discordShowChampion").and_then(|v| v.as_bool()) {
            dcfg.show_champion = sc;
        }
    }
    save_config_to_disk(config)
}

#[tauri::command]
fn load_match_session() -> Value {
    read_match_session_from_disk()
}

#[tauri::command]
fn save_match_session(session: Value) -> bool {
    save_match_session_to_disk(session)
}

#[tauri::command]
fn load_match_history() -> Value {
    read_match_history_from_disk()
}

#[tauri::command]
fn save_match_history(history: Value) -> bool {
    save_match_history_to_disk(history)
}

#[tauri::command]
fn import_favorites(app: AppHandle, favorites: FavoritesMap) -> FavoritesPayload {
    let payload = import_favorites_to_disk(favorites);
    let _ = app.emit("favorites:updated", payload.clone());
    payload
}

#[tauri::command]
fn notify_overlay_ready(app: AppHandle, state: State<SharedState>) {
    if let Some(payload) = state.app_state.lock().unwrap().clone() {
        let _ = app.emit_to("overlay", "state:sync", payload);
    }
    let lg = state.league.lock().unwrap().clone();
    let _ = app.emit_to("overlay", "league:update", lg);
    let ov = state.overlay.lock().unwrap().clone();
    let _ = app.emit_to("overlay", "overlay:status", ov);
    if let Some(lock) = state.skill_bar_vision_lock.lock().unwrap().clone() {
        let _ = app.emit_to("overlay", "hud:skill_bar_lock", lock);
    }
}

#[tauri::command]
fn reset_skill_bar_lock(app: AppHandle, state: State<SharedState>) {
    *state.skill_bar_vision_lock.lock().unwrap() = None;
    state.skill_bar_lock_reset.store(true, Ordering::SeqCst);
    let _ = app.emit("hud:skill_bar_lock", Option::<DetectedSkillBar>::None);
}

#[tauri::command]
fn overlay_update_settings(app: AppHandle, partial: Value) {
    let _ = app.emit_to("main", "hud:settings_patch", partial);
}

#[tauri::command]
fn focus_main_window(app: AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

#[tauri::command]
async fn get_online_friends(state: State<'_, SharedState>) -> Result<Vec<OnlineFriend>, String> {
    let client = state.http_client.clone();
    Ok(lcu_get_online_friends(&client).await)
}

#[tauri::command]
async fn create_mayhem_lobby(
    app: AppHandle,
    state: State<'_, SharedState>,
) -> Result<LobbyActionResult, String> {
    let client = state.http_client.clone();
    let (auto_acc, auto_pick, fav_keys) = extract_poll_flags(&state);
    let res = lcu_create_mayhem_lobby(&client).await;
    if res.ok {
        let next = poll_league_once(&client, auto_acc, auto_pick, &fav_keys).await;
        *state.league.lock().unwrap() = next.clone();
        let _ = app.emit("league:update", next);
    }
    Ok(res)
}

#[tauri::command]
async fn invite_friend(
    app: AppHandle,
    state: State<'_, SharedState>,
    summoner_id: i64,
) -> Result<LobbyActionResult, String> {
    let client = state.http_client.clone();
    let (auto_acc, auto_pick, fav_keys) = extract_poll_flags(&state);
    let res = lcu_invite_friend(&client, summoner_id).await;
    if res.ok {
        let next = poll_league_once(&client, auto_acc, auto_pick, &fav_keys).await;
        *state.league.lock().unwrap() = next.clone();
        let _ = app.emit("league:update", next);
    }
    Ok(res)
}

#[tauri::command]
async fn kick_lobby_member(
    app: AppHandle,
    state: State<'_, SharedState>,
    summoner_id: i64,
) -> Result<LobbyActionResult, String> {
    let client = state.http_client.clone();
    let (auto_acc, auto_pick, fav_keys) = extract_poll_flags(&state);
    let res = lcu_kick_lobby_member(&client, summoner_id).await;
    if res.ok {
        let next = poll_league_once(&client, auto_acc, auto_pick, &fav_keys).await;
        *state.league.lock().unwrap() = next.clone();
        let _ = app.emit("league:update", next);
    }
    Ok(res)
}

#[tauri::command]
async fn send_lobby_chat(
    state: State<'_, SharedState>,
    message: String,
) -> Result<LobbyActionResult, String> {
    let client = state.http_client.clone();
    Ok(lcu_send_lobby_chat(&client, &message).await)
}

#[tauri::command]
async fn get_pending_invites(state: State<'_, SharedState>) -> Result<Vec<PendingInvite>, String> {
    let client = state.http_client.clone();
    Ok(lcu_get_pending_invites(&client).await)
}

#[tauri::command]
async fn respond_party_invite(
    state: State<'_, SharedState>,
    invitation_id: String,
    accept: bool,
) -> Result<LobbyActionResult, String> {
    let client = state.http_client.clone();
    Ok(lcu_respond_party_invite(&client, &invitation_id, accept).await)
}

#[tauri::command]
async fn respond_friend_request(
    state: State<'_, SharedState>,
    request_id: String,
    accept: bool,
) -> Result<LobbyActionResult, String> {
    let client = state.http_client.clone();
    Ok(lcu_respond_friend_request(&client, &request_id, accept).await)
}

#[tauri::command]
async fn get_champ_select_chat(
    state: State<'_, SharedState>,
) -> Result<Vec<ChampSelectChatMessage>, String> {
    let client = state.http_client.clone();
    Ok(lcu_get_champ_select_chat(&client).await)
}

#[tauri::command]
async fn get_friend_preview(
    state: State<'_, SharedState>,
    summoner_id: i64,
    puuid: String,
) -> Result<FriendPreview, String> {
    let client = state.http_client.clone();
    Ok(lcu_get_friend_preview(&client, summoner_id, &puuid).await)
}

#[tauri::command]
async fn honor_player(
    app: AppHandle,
    state: State<'_, SharedState>,
    game_id: i64,
    puuid: String,
    summoner_id: i64,
    honor_type: String,
) -> Result<LobbyActionResult, String> {
    let client = state.http_client.clone();
    let (auto_acc, auto_pick, fav_keys) = extract_poll_flags(&state);
    let res = lcu_honor_player(&client, game_id, &puuid, summoner_id, &honor_type).await;
    if res.ok {
        let next = poll_league_once(&client, auto_acc, auto_pick, &fav_keys).await;
        *state.league.lock().unwrap() = next.clone();
        let _ = app.emit("league:update", next);
    }
    Ok(res)
}

#[tauri::command]
async fn skip_honor(
    app: AppHandle,
    state: State<'_, SharedState>,
    game_id: i64,
) -> Result<LobbyActionResult, String> {
    let client = state.http_client.clone();
    let (auto_acc, auto_pick, fav_keys) = extract_poll_flags(&state);
    let res = lcu_skip_honor(&client, game_id).await;
    let next = poll_league_once(&client, auto_acc, auto_pick, &fav_keys).await;
    *state.league.lock().unwrap() = next.clone();
    let _ = app.emit("league:update", next);
    Ok(res)
}

#[tauri::command]
async fn get_riot_account_details(
    state: State<'_, SharedState>,
) -> Result<RiotAccountDetails, String> {
    let client = state.http_client.clone();
    Ok(lcu_get_riot_account_details(&client).await)
}

#[tauri::command]
async fn set_profile_background(
    state: State<'_, SharedState>,
    skin_id: i64,
) -> Result<LobbyActionResult, String> {
    let client = state.http_client.clone();
    Ok(lcu_set_profile_background(&client, skin_id).await)
}

#[tauri::command]
async fn set_profile_icon(
    state: State<'_, SharedState>,
    icon_id: i64,
) -> Result<LobbyActionResult, String> {
    let client = state.http_client.clone();
    Ok(lcu_set_profile_icon(&client, icon_id).await)
}

#[tauri::command]
async fn get_champion_bg_skins(
    state: State<'_, SharedState>,
    champion_key: i64,
) -> Result<Vec<ChampionBgSkin>, String> {
    let client = state.http_client.clone();
    Ok(lcu_get_champion_bg_skins(&client, champion_key).await)
}

#[tauri::command]
async fn get_owned_icons(state: State<'_, SharedState>) -> Result<Vec<OwnedIconItem>, String> {
    let client = state.http_client.clone();
    Ok(lcu_get_owned_icons(&client).await)
}

#[tauri::command]
async fn update_presence_studio(
    state: State<'_, SharedState>,
    availability: String,
    status_message: String,
    ranked_tier: String,
    ranked_division: String,
    ranked_queue: String,
) -> Result<LobbyActionResult, String> {
    let client = state.http_client.clone();
    Ok(lcu_update_presence_studio(
        &client,
        &availability,
        &status_message,
        &ranked_tier,
        &ranked_division,
        &ranked_queue,
    )
    .await)
}

#[tauri::command]
async fn update_regalia(
    state: State<'_, SharedState>,
    crest_type: String,
    prestige_crest: i64,
) -> Result<LobbyActionResult, String> {
    let client = state.http_client.clone();
    Ok(lcu_update_regalia(&client, &crest_type, prestige_crest).await)
}

#[tauri::command]
async fn fetch_match_scouting(
    state: State<'_, SharedState>,
) -> Result<MatchScoutingPayload, String> {
    let client = state.http_client.clone();
    Ok(lcu_fetch_match_scouting(&client).await)
}

#[tauri::command]
fn get_discord_rpc_status(state: State<SharedState>) -> DiscordRpcStatus {
    state.discord_status.lock().unwrap().clone()
}

#[tauri::command]
async fn auto_honor_ballot(
    app: AppHandle,
    state: State<'_, SharedState>,
    mode: String,
) -> Result<LobbyActionResult, String> {
    let client = state.http_client.clone();
    let (party_members, roster) = {
        let lg = state.league.lock().unwrap();
        let party: Vec<(i64, String)> = lg
            .party_lobby
            .as_ref()
            .map(|p| {
                p.members
                    .iter()
                    .filter(|m| !m.is_me)
                    .map(|m| (m.summoner_id, m.puuid.clone()))
                    .collect()
            })
            .unwrap_or_default();
        (party, lg.live_roster.clone())
    };
    let res = lcu_auto_honor_ballot(&client, &mode, &party_members, &roster).await;
    let (auto_acc, auto_pick, fav_keys) = extract_poll_flags(&state);
    let next = poll_league_once(&client, auto_acc, auto_pick, &fav_keys).await;
    *state.league.lock().unwrap() = next.clone();
    let _ = app.emit("league:update", next);
    Ok(res)
}

#[tauri::command]
async fn submit_community_match_stats(
    submission: MatchStatsSubmission,
) -> Result<TelemetrySubmitResult, String> {
    Ok(submit_anonymous_match(submission).await)
}

#[tauri::command]
async fn fetch_community_meta_stats(patch: String) -> Result<CommunityMetaSnapshot, String> {
    Ok(fetch_community_meta(&patch).await)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn party_room_sync_lobby(
    lobby_hash: String,
    label: String,
    max_slots: i32,
    everyone_can_start: bool,
    avatar_url: Option<String>,
    riot_name: Option<String>,
    token: Option<String>,
    bg_skin_id: Option<i64>,
    discord_id: Option<String>,
) -> Result<PartyRoomResult, String> {
    Ok(rpc_party_sync_lobby(
        &lobby_hash,
        &label,
        max_slots,
        everyone_can_start,
        avatar_url,
        riot_name,
        token,
        bg_skin_id,
        discord_id,
    )
    .await)
}

#[tauri::command]
async fn party_room_create(
    label: String,
    max_slots: i32,
    everyone_can_start: bool,
    avatar_url: Option<String>,
    riot_name: Option<String>,
    bg_skin_id: Option<i64>,
    discord_id: Option<String>,
) -> Result<PartyRoomResult, String> {
    Ok(rpc_party_create(
        &label,
        max_slots,
        everyone_can_start,
        avatar_url,
        riot_name,
        bg_skin_id,
        discord_id,
    )
    .await)
}

#[tauri::command]
async fn party_room_join(
    code: String,
    label: String,
    avatar_url: Option<String>,
    riot_name: Option<String>,
    bg_skin_id: Option<i64>,
    discord_id: Option<String>,
) -> Result<PartyRoomResult, String> {
    Ok(rpc_party_join(&code, &label, avatar_url, riot_name, bg_skin_id, discord_id).await)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn party_room_poll(
    code: String,
    token: String,
    ready: Option<bool>,
    label: Option<String>,
    avatar_url: Option<String>,
    riot_name: Option<String>,
    bg_skin_id: Option<i64>,
    discord_id: Option<String>,
) -> Result<PartyRoomResult, String> {
    Ok(
        rpc_party_poll(&code, &token, ready, label, avatar_url, riot_name, bg_skin_id, discord_id)
            .await,
    )
}

#[tauri::command]
async fn party_room_action(
    code: String,
    token: String,
    action: String,
) -> Result<PartyRoomResult, String> {
    Ok(rpc_party_action(&code, &token, &action).await)
}

#[tauri::command]
async fn party_room_configure(
    code: String,
    token: String,
    max_slots: Option<i32>,
    locked: Option<bool>,
    everyone_can_start: Option<bool>,
    leader_whitelist: Option<Vec<String>>,
) -> Result<PartyRoomResult, String> {
    Ok(rpc_party_configure(
        &code,
        &token,
        max_slots,
        locked,
        everyone_can_start,
        leader_whitelist,
    )
    .await)
}

#[tauri::command]
async fn party_room_share_build(
    code: String,
    token: String,
    build: Value,
) -> Result<PartyRoomResult, String> {
    Ok(rpc_party_share_build(&code, &token, build).await)
}

#[tauri::command]
async fn party_room_leave(code: String, token: String) -> Result<PartyRoomResult, String> {
    Ok(rpc_party_leave(&code, &token).await)
}

#[tauri::command]
async fn discord_oauth_login(app: AppHandle) -> Result<DiscordOAuthResult, String> {
    let (mut res, raw_access_token) = discord_oauth_pkce_login_with_token().await;
    if res.ok {
        if let Some(tok) = raw_access_token {
            let rank_info = exchange_discord_token_for_rank_session(&tok).await;
            if rank_info.ok {
                res.rank = rank_info.rank;
            }
        }
        focus_main_window(app);
    }
    Ok(res)
}

#[tauri::command]
async fn rank_get_me() -> Result<VerifiedRankInfo, String> {
    Ok(fetch_verified_rank().await)
}

#[tauri::command]
async fn rank_logout() -> Result<VerifiedRankInfo, String> {
    Ok(logout_rank_session().await)
}

#[tauri::command]
fn set_discord_rpc_config(
    state: State<SharedState>,
    enabled: bool,
    client_id: Option<String>,
    show_kda: Option<bool>,
    show_champion: Option<bool>,
) -> DiscordRpcStatus {
    let mut cfg = state.discord_cfg.lock().unwrap();
    cfg.enabled = enabled;
    if let Some(cid) = client_id {
        let t = cid.trim();
        cfg.client_id = if t.is_empty() {
            DEFAULT_DISCORD_APP_ID.to_string()
        } else {
            t.to_string()
        };
    }
    if let Some(k) = show_kda {
        cfg.show_kda = k;
    }
    if let Some(c) = show_champion {
        cfg.show_champion = c;
    }
    let cid_snap = cfg.client_id.clone();
    drop(cfg);
    let mut st = state.discord_status.lock().unwrap();
    st.enabled = enabled;
    st.client_id = cid_snap;
    if !enabled {
        st.connected = false;
        st.last_summary.clear();
    }
    st.clone()
}

#[tauri::command]
async fn restart_client_ux(state: State<'_, SharedState>) -> Result<LobbyActionResult, String> {
    let client = state.http_client.clone();
    Ok(lcu_restart_client_ux(&client).await)
}

#[tauri::command]
fn window_minimize(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.minimize();
    }
}

#[tauri::command]
fn window_toggle_maximize(app: AppHandle) -> bool {
    // v0.42: Strictly allow ONLY 2 resolutions: HD (1280x720) and Klasyczny (1152x648)
    if let Some(w) = app.get_webview_window("main") {
        if w.is_maximized().unwrap_or(false) {
            let _ = w.unmaximize();
        }
        let cur_w = w
            .inner_size()
            .ok()
            .map(|sz| {
                let sf = w.scale_factor().unwrap_or(1.0);
                (sz.width as f64 / sf).round() as u32
            })
            .unwrap_or(1280);
        let (target_w, target_h, is_hd) = if cur_w >= 1220 {
            (1152.0, 648.0, false)
        } else {
            (1280.0, 720.0, true)
        };
        let _ = w.set_size(LogicalSize::new(target_w, target_h));
        let _ = w.center();
        return is_hd;
    }
    false
}

#[tauri::command]
fn window_close(app: AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn window_set_size(app: AppHandle, width: u32, _height: u32) -> Result<bool, String> {
    // v0.42: Strictly lock window to ONLY 1280x720 (HD) or 1152x648 (Klasyczny)
    let (w, h) = if width <= 1200 {
        (1152.0, 648.0)
    } else {
        (1280.0, 720.0)
    };
    if let Some(win) = app.get_webview_window("main") {
        if win.is_maximized().unwrap_or(false) {
            let _ = win.unmaximize();
        }
        win.set_size(LogicalSize::new(w, h))
            .map_err(|e| format!("Nie udało się zmienić rozmiaru okna: {}", e))?;
        let _ = win.center();
        return Ok(true);
    }
    Ok(false)
}

#[tauri::command]
fn compute_session_summary_cmd(
    matches: Vec<stats_engine::MatchRecordInput>,
    window_secs: Option<u64>,
) -> stats_engine::SessionSummary {
    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    stats_engine::compute_session_summary(&matches, now_ms, window_secs.unwrap_or(12 * 3600))
}

#[tauri::command]
fn compute_player_analytics_cmd(
    matches: Vec<stats_engine::MatchRecordInput>,
) -> stats_engine::PlayerAnalyticsSummary {
    stats_engine::compute_player_analytics(&matches)
}

#[tauri::command]
fn normalize_augment_baseline_cmd(
    raw_wr: f64,
    sample_n: f64,
    prior_m: f64,
    sorted_rarity_wrs: Vec<f64>,
) -> card_engine::NormalizedBaselineRs {
    card_engine::normalize_augment_baseline_rs(raw_wr, sample_n, prior_m, &sorted_rarity_wrs)
}

#[tauri::command]
fn rank_augments_cmd(
    req: card_engine::RankAugmentsRequest,
) -> Vec<card_engine::RankedAugmentScore> {
    card_engine::rank_augments_rs(&req)
}

#[tauri::command]
fn evaluate_reroll_decision_cmd(
    req: card_engine::RerollEvalRequest,
) -> card_engine::RerollVerdict {
    card_engine::evaluate_reroll_decision_rs(&req)
}

#[tauri::command]
fn match_augment_from_text_cmd(
    raw_text: String,
    detected_rarity: Option<String>,
) -> Option<card_engine::OcrMatchResult> {
    card_engine::match_augment_from_text_rs(&raw_text, detected_rarity.as_deref())
}

#[tauri::command]
fn match_augment_from_tooltip_cmd(lines: Vec<String>) -> Option<card_engine::OcrMatchResult> {
    card_engine::match_augment_from_tooltip_lines_rs(&lines)
}

#[tauri::command]
fn update_live_mayhem_meta_cmd(meta: card_engine::LiveMayhemMeta) -> bool {
    card_engine::update_live_meta(meta);
    true
}

#[tauri::command]
fn get_augment_milestone_cmd(level: u8, picked_count: u8) -> match_logic::AugmentMilestoneRs {
    match_logic::get_augment_milestone_rs(level, picked_count)
}

#[tauri::command]
fn analyze_team_comp_cmd(allies: Vec<match_logic::AllyCompUnit>) -> match_logic::TeamCompSummaryRs {
    match_logic::analyze_team_comp_rs(&allies)
}

#[tauri::command]
fn detect_adaptive_build_cmd(
    candidates: Vec<match_logic::BuildCandidateInput>,
    current_build_id: String,
    player_item_ids: Vec<u32>,
) -> Option<match_logic::AdaptiveBuildMatchRs> {
    match_logic::detect_adaptive_build_rs(&candidates, &current_build_id, &player_item_ids)
}

#[tauri::command]
fn get_next_skill_recommendation_cmd(
    champion_id: String,
    build_id: String,
    live_abilities: Option<skill_orders::LiveAbilitiesInput>,
) -> skill_orders::SkillRecommendationRs {
    skill_orders::get_next_skill_recommendation_rs(&champion_id, &build_id, live_abilities.as_ref())
}

#[tauri::command]
fn classify_item_cmd(item: item_catalog::ItemClassifyInput) -> Vec<String> {
    item_catalog::classify_item_rs(&item)
}

#[tauri::command]
fn get_combo_hunt_targets_cmd(
    picked_ids: Vec<String>,
    rarity_filter: Option<String>,
) -> Vec<card_engine::ComboHuntTargetRs> {
    card_engine::get_combo_hunt_targets_rs(&picked_ids, rarity_filter.as_deref())
}

#[tauri::command]
fn get_augment_adapted_items_cmd(
    picked_augment_ids: Vec<String>,
    damage_type: String,
) -> Vec<card_engine::AdaptedItemRecRs> {
    card_engine::get_augment_adapted_items_rs(&picked_augment_ids, &damage_type)
}

#[tauri::command]
fn get_counter_recommendations_cmd(
    enemy_ids: Vec<String>,
    damage_type: String,
    enemy_item_ids: Vec<u32>,
) -> Vec<card_engine::CounterRecRs> {
    card_engine::get_counter_recommendations_rs(&enemy_ids, &damage_type, &enemy_item_ids)
}

#[tauri::command]
fn build_riot_item_set_cmd(
    champion_name: String,
    build_name: String,
    starter_ids: Vec<String>,
    core_ids: Vec<String>,
    boots_ids: Vec<String>,
    situational_ids: Vec<String>,
    adapted_ids: Vec<String>,
) -> card_engine::RiotItemSetRs {
    card_engine::build_riot_item_set_rs(
        &champion_name,
        &build_name,
        &starter_ids,
        &core_ids,
        &boots_ids,
        &situational_ids,
        &adapted_ids,
    )
}

#[tauri::command]
fn classify_enemy_live_build_cmd(items: Vec<u32>) -> live_match::EnemyBuildClassRs {
    live_match::classify_enemy_live_build_rs(&items)
}

#[tauri::command]
fn detect_enemy_power_spikes_cmd(
    enemies: Vec<live_match::LiveUnitInput>,
    already_seen_keys: Vec<String>,
) -> Vec<live_match::PowerSpikeAlertRs> {
    live_match::detect_enemy_power_spikes_rs(&enemies, &already_seen_keys)
}

#[tauri::command]
fn get_team_wipe_advantage_cmd(roster: Vec<live_match::LiveUnitInput>) -> live_match::TeamWipeAdvantageRs {
    live_match::get_team_wipe_advantage_rs(&roster)
}

#[tauri::command]
fn compute_level_progress_cmd(
    level: u8,
    xp_pct: u8,
    game_time_sec: f64,
) -> live_match::LevelProgressRs {
    live_match::compute_level_progress_rs(level, xp_pct, game_time_sec)
}

#[tauri::command]
fn build_player_learning_profile_cmd(
    matches: Vec<player_learner::LearnerMatchInput>,
) -> player_learner::PlayerLearningProfileRs {
    player_learner::build_player_learning_profile_rs(&matches)
}

#[tauri::command]
fn analyze_enemy_comp_cmd(
    enemies: Vec<match_logic::EnemyRosterUnit>,
    our_damage_type: String,
) -> match_logic::EnemyCompProfileRs {
    match_logic::analyze_enemy_comp_rs(&enemies, &our_damage_type)
}

#[tauri::command]
fn open_external_url(url: String) -> Result<bool, String> {
    open_allowed_external_url(&url)
}

#[tauri::command]
async fn check_for_update(
    state: State<'_, SharedState>,
    include_prereleases: Option<bool>,
) -> Result<UpdateCheckResult, String> {
    Ok(check_for_github_update(&state.updater, include_prereleases.unwrap_or(false)).await)
}

#[tauri::command]
async fn list_release_history(
    include_prereleases: Option<bool>,
) -> Result<ReleaseHistoryResult, String> {
    Ok(list_github_releases(include_prereleases.unwrap_or(false)).await)
}

#[tauri::command]
async fn install_specific_release(
    app: AppHandle,
    state: State<'_, SharedState>,
    tag: String,
    allow_in_match: Option<bool>,
    include_prereleases: Option<bool>,
) -> Result<UpdateInstallResult, String> {
    let phase = state.league.lock().unwrap().phase.clone();
    let res = install_specific_github_release(
        &app,
        &state.updater,
        &tag,
        &phase,
        allow_in_match.unwrap_or(false),
        include_prereleases.unwrap_or(false),
    )
    .await;
    if res.restarting {
        let app_clone = app.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(Duration::from_millis(350)).await;
            app_clone.exit(0);
        });
    }
    Ok(res)
}

#[tauri::command]
async fn install_update(
    app: AppHandle,
    state: State<'_, SharedState>,
    allow_in_match: Option<bool>,
) -> Result<UpdateInstallResult, String> {
    let phase = state.league.lock().unwrap().phase.clone();
    let res =
        download_and_apply_update(&app, &state.updater, &phase, allow_in_match.unwrap_or(false))
            .await;
    if res.restarting {
        let app_clone = app.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(Duration::from_millis(350)).await;
            app_clone.exit(0);
        });
    }
    Ok(res)
}

fn main() {
    let initial_rect = get_primary_screen_rect();
    let shared_http = build_local_lcu_client();

    let boot_cfg = read_config_from_disk().config;
    set_custom_league_install_dir(
        boot_cfg
            .get("lolInstallPath")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string()),
    );
    let boot_auto_accept = boot_cfg
        .get("autoAcceptMatch")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let boot_auto_pick = boot_cfg
        .get("autoPickFavorites")
        .and_then(|v| v.as_bool())
        .unwrap_or(true);
    let boot_fav_champs: Vec<i64> = boot_cfg
        .get("favoriteChampionKeys")
        .and_then(|v| v.as_array())
        .map(|arr| arr.iter().filter_map(|v| v.as_i64()).collect())
        .unwrap_or_default();
    let boot_block_rc = boot_cfg
        .get("blockRightClick")
        .and_then(|v| v.as_bool())
        .unwrap_or(true);
    let boot_scan_speed = boot_cfg
        .get("scanSpeed")
        .and_then(|v| v.as_str())
        .unwrap_or("balanced")
        .to_string();
    let boot_discord_enabled = boot_cfg
        .get("discordRpcEnabled")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let boot_discord_client_id = boot_cfg
        .get("discordAppId")
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| DEFAULT_DISCORD_APP_ID.to_string());
    let boot_discord_show_kda = boot_cfg
        .get("discordShowKda")
        .and_then(|v| v.as_bool())
        .unwrap_or(true);
    let boot_discord_show_champ = boot_cfg
        .get("discordShowChampion")
        .and_then(|v| v.as_bool())
        .unwrap_or(true);

    tauri::Builder::default()
        .manage(SharedState {
            overlay: Mutex::new(OverlayState::default()),
            league: Mutex::new(LeagueStatus::default()),
            app_state: Mutex::new(None),
            hit_rects: Mutex::new(Vec::new()),
            active_rect: Mutex::new(initial_rect),
            last_lol_rect: Mutex::new(None),
            visible_clusters: Mutex::new(Vec::new()),
            pending_auto_pick: Mutex::new(None),
            post_click_verify_until: Mutex::new(None),
            card_hover_active: AtomicBool::new(false),
            card_hover_hold_until: Mutex::new(None),
            hover_sync_until: Mutex::new(None),
            force_rescan: AtomicBool::new(false),
            skill_bar_vision_lock: Mutex::new(None),
            skill_bar_lock_reset: AtomicBool::new(false),
            auto_accept_match: Mutex::new(boot_auto_accept),
            auto_pick_favorites: Mutex::new(boot_auto_pick),
            auto_pick_done_in_lobby: Mutex::new(false),
            favorite_champion_keys: Mutex::new(boot_fav_champs),
            block_right_click: Mutex::new(boot_block_rc),
            scan_speed: Mutex::new(boot_scan_speed),
            discord_cfg: Mutex::new(DiscordRpcConfig {
                enabled: boot_discord_enabled,
                client_id: boot_discord_client_id.clone(),
                show_kda: boot_discord_show_kda,
                show_champion: boot_discord_show_champ,
            }),
            discord_status: Mutex::new(DiscordRpcStatus {
                enabled: boot_discord_enabled,
                connected: false,
                client_id: boot_discord_client_id,
                last_summary: String::new(),
            }),
            http_client: shared_http,
            updater: UpdaterState::default(),
        })
        .setup(|app| {
            let app_handle_close = app.handle().clone();
            if let Some(main_win) = app.get_webview_window("main") {
                let _ = main_win.center();
                main_win.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { .. } = event {
                        if let Some(ov) = app_handle_close.get_webview_window("overlay") {
                            let _ = ov.close();
                        }
                    }
                });
            }

            // TASK 1: Adaptive Win32 League-Only Window Tracker + On-Demand Overlay Lifecycle + Dynamic Click-Through
            let app_tracker = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let mut overlay_hwnd_val: Option<isize> = None;
                let mut overlay_idle_since: Option<Instant> = None;
                let mut last_rect: Option<WindowRect> = None;
                let mut last_ignoring = true;
                let mut was_lmb_down = false;
                let mut preview_dragging = false;
                let mut prev_hotkey_mask: u8 = 0;
                let mut hotkey_cooldowns: [Option<Instant>; 6] = [None; 6];

                loop {
                    // Win32 Left-Alt global hotkey polling (works inside LoL fullscreen/borderless, NEVER conflicts with Polish AltGr ą/ś!)
                    let hk_mask = poll_left_alt_hotkeys_mask();
                    let hk_rising = hk_mask & !prev_hotkey_mask;
                    prev_hotkey_mask = hk_mask;
                    if hk_rising != 0 {
                        let now = Instant::now();
                        for (bit_idx, cd) in hotkey_cooldowns.iter_mut().enumerate() {
                            if (hk_rising & (1 << bit_idx)) != 0 {
                                let ready = cd
                                    .map(|t| now.duration_since(t) >= Duration::from_millis(350))
                                    .unwrap_or(true);
                                if ready {
                                    *cd = Some(now);
                                    dispatch_left_alt_hotkey(&app_tracker, bit_idx);
                                }
                            }
                        }
                    }

                    let state = app_tracker.state::<SharedState>();
                    let (enabled, preview_mode, was_visible, was_lol_active) = {
                        let ov = state.overlay.lock().unwrap();
                        (ov.enabled, ov.preview_mode, ov.visible, ov.lol_active)
                    };

                    let lol_win = find_lol_game_window();
                    let lol_focused = match lol_win {
                        Some((lol_hwnd, _)) => {
                            is_lol_or_overlay_foreground(lol_hwnd, overlay_hwnd_val)
                        }
                        None => false,
                    };

                    // Remember the exact monitor LoL runs on so Preview Mode opens on your LoL monitor!
                    let target_rect = match lol_win {
                        Some((_, r)) => {
                            *state.last_lol_rect.lock().unwrap() = Some(r);
                            r
                        }
                        None => state
                            .last_lol_rect
                            .lock()
                            .unwrap()
                            .unwrap_or_else(get_primary_screen_rect),
                    };

                    *state.active_rect.lock().unwrap() = target_rect;

                    let should_show = enabled && (lol_focused || preview_mode);
                    let want_overlay_alive = enabled && (lol_win.is_some() || preview_mode);

                    let lmb_down = if should_show || is_left_alt_down() {
                        is_left_mouse_down()
                    } else {
                        false
                    };
                    let lmb_just_pressed = lmb_down && !was_lmb_down;
                    if lol_focused && lmb_just_pressed {
                        if let Some((nx, ny)) = get_cursor_normalized(&target_rect) {
                            let clusters = state.visible_clusters.lock().unwrap();
                            if clusters.len() >= 2 && clusters.len() <= 4 {
                                // Strictly ONLY the card body (ny 0.18..=0.65) counts as picking a card!
                                // Clicking the Reroll button (ny ~0.68..0.74), Hide button (ny ~0.78), or outside a card CLEARS pending_auto_pick!
                                if (0.18..=0.65).contains(&ny) {
                                    *state.post_click_verify_until.lock().unwrap() =
                                        Some(Instant::now() + Duration::from_millis(950));
                                    let click_x_pct = nx * 100.0;
                                    if let Some(best) = clusters
                                        .iter()
                                        .filter(|c| (c.center_x_pct - click_x_pct).abs() <= 9.0)
                                        .min_by(|a, b| {
                                            (a.center_x_pct - click_x_pct)
                                                .abs()
                                                .partial_cmp(&(b.center_x_pct - click_x_pct).abs())
                                                .unwrap_or(std::cmp::Ordering::Equal)
                                        })
                                    {
                                        *state.pending_auto_pick.lock().unwrap() =
                                            Some((best.text.clone(), Instant::now()));
                                    } else {
                                        *state.pending_auto_pick.lock().unwrap() = None;
                                    }
                                } else {
                                    // User clicked Reroll, Hide button, or outside the card frame — NEVER record a rerolled card!
                                    *state.pending_auto_pick.lock().unwrap() = None;
                                }
                            }
                        }
                    }
                    was_lmb_down = lmb_down;

                    // Create overlay WebView2 ONLY when LoL game is active or user opens HUD Preview — saves 3-4 WebView2 processes & ~50MB RAM in menu/lobby!
                    let overlay_opt = if want_overlay_alive {
                        overlay_idle_since = None;
                        let win = ensure_overlay_window(&app_tracker, target_rect);
                        if overlay_hwnd_val.is_none() {
                            if let Some(ref w) = win {
                                if let Ok(h) = w.hwnd() {
                                    overlay_hwnd_val = Some(h.0 as isize);
                                }
                            }
                        }
                        win
                    } else {
                        app_tracker.get_webview_window("overlay")
                    };

                    if let Some(overlay) = overlay_opt {
                        if should_show {
                            if target_rect.width >= 320 && target_rect.height >= 200 && last_rect != Some(target_rect) {
                                let _ = overlay.set_position(PhysicalPosition::new(
                                    target_rect.left,
                                    target_rect.top,
                                ));
                                let _ = overlay.set_size(PhysicalSize::new(
                                    target_rect.width.max(320) as u32,
                                    target_rect.height.max(200) as u32,
                                ));
                                last_rect = Some(target_rect);
                            }

                            if !was_visible {
                                let _ = overlay.show();
                                let _ = overlay.set_always_on_top(true);
                            }

                            let over_ui =
                                if let Some((nx, ny)) = get_cursor_normalized(&target_rect) {
                                    let rects = state.hit_rects.lock().unwrap();
                                    rects.iter().any(|r| {
                                        nx >= r.x
                                            && nx <= r.x + r.w
                                            && ny >= r.y
                                            && ny <= r.y + r.h
                                    })
                                } else {
                                    false
                                };

                            let rmb_down = is_right_mouse_down();
                            let block_rc = *state.block_right_click.lock().unwrap();

                            // OS-level OCR occlusion shield: while cursor is over our overlay UI with cards visible,
                            // hold OCR steady so the downward hover description panel NEVER tricks OCR into clearing cards!
                            if over_ui && !state.visible_clusters.lock().unwrap().is_empty() {
                                *state.card_hover_hold_until.lock().unwrap() =
                                    Some(Instant::now() + Duration::from_millis(360));
                            }

                            // Keep cursor events captured during mouse drag in Preview Mode so fast drags NEVER drop!
                            if preview_mode && lmb_just_pressed && over_ui {
                                preview_dragging = true;
                            }
                            if !lmb_down || !preview_mode {
                                preview_dragging = false;
                            }

                            // In Preview/Edit Mode, ALWAYS disable click-through so every toolbar button, drag handle, and Escape works reliably!
                            // In normal gameplay, force click-through during right-click so overlay NEVER eats LoL move/attack commands.
                            let want_ignore = if preview_mode || preview_dragging {
                                false
                            } else if block_rc && rmb_down {
                                true
                            } else {
                                !over_ui
                            };
                            if want_ignore != last_ignoring {
                                let _ = overlay.set_ignore_cursor_events(want_ignore);
                                // When cursor leaves hit rects, WebView2 misses `mouseleave` — notify overlay to clear hover tooltip!
                                if want_ignore && !(block_rc && rmb_down) {
                                    let _ = app_tracker.emit_to("overlay", "overlay:cursor_left", true);
                                }
                                last_ignoring = want_ignore;
                            }
                        } else {
                            if was_visible {
                                let _ = overlay.hide();
                                let _ = overlay.set_ignore_cursor_events(true);
                                if !last_ignoring {
                                    let _ = app_tracker.emit_to("overlay", "overlay:cursor_left", true);
                                }
                                last_ignoring = true;
                            }
                            // Destroy unused overlay WebView2 12s after match/preview ends to free RAM & WebView2 processes!
                            if !want_overlay_alive {
                                let idle_at = *overlay_idle_since.get_or_insert_with(Instant::now);
                                if idle_at.elapsed() >= Duration::from_secs(12) {
                                    let _ = overlay.close();
                                    overlay_hwnd_val = None;
                                    overlay_idle_since = None;
                                    last_rect = None;
                                    last_ignoring = true;
                                }
                            }
                        }
                    }

                    if should_show != was_visible || lol_focused != was_lol_active {
                        let snap = {
                            let mut ov = state.overlay.lock().unwrap();
                            ov.visible = should_show;
                            ov.lol_active = lol_focused;
                            ov.clone()
                        };
                        broadcast_overlay_status(&app_tracker, &snap);
                    }

                    // Ultra-low-CPU adaptive sleep:
                    // 45ms ONLY when overlay is visibly shown over LoL/Preview; 180ms when LoL runs in background; 1200ms idle on desktop!
                    let sleep_ms = if should_show {
                        45
                    } else if lol_win.is_some() {
                        180
                    } else if preview_mode {
                        420
                    } else {
                        1_200
                    };
                    tokio::time::sleep(Duration::from_millis(sleep_ms)).await;
                }
            });

            // TASK 2: Lazy-Init Zero-Allocation OS Thread for 2x High-Contrast Card OCR + Instant Post-Click Clear
            let app_scanner = app.handle().clone();
            std::thread::spawn(move || {
                let mut cached_engine = None;
                let mut reusable_buf: Vec<u8> = Vec::new();
                let mut ocr_buf: Vec<u8> = Vec::new();
                let mut prev_sig = 0u64;
                let mut last_had_clusters = false;
                let mut frontend_cleared = true;
                let mut last_valid_scan: Option<ScanResult> = None;
                let mut heartbeat_ticks = 0u32;
                let mut empty_sync_ticks = 0u32;
                let mut consecutive_empty_after_cards = 0u32;
                let mut last_auto_pick_at: Option<Instant> = None;
                let mut tooltip_buf: Vec<u8> = Vec::new();
                let mut tooltip_ocr_buf: Vec<u8> = Vec::new();
                let mut tooltip_prev_sig: u64 = 0;
                let mut last_hover_rem_sec: u64 = 0;
                let mut xp_buf: Vec<u8> = Vec::new();
                let mut last_xp_scan_at = Instant::now() - Duration::from_secs(5);
                let mut last_xp_emitted: Option<u8> = None;
                let mut skill_buf: Vec<u8> = Vec::new();
                let mut last_skill_scan_at = Instant::now() - Duration::from_secs(5);
                let mut skill_lock_rect: Option<WindowRect> = None;
                let mut skill_lock_pending: Option<DetectedSkillBar> = None;
                let mut skill_lock_locked: Option<DetectedSkillBar> = None;
                let mut cached_hud_cfg = read_lol_hud_config();
                let mut last_scale_refresh_at = Instant::now();

                loop {
                    let state = app_scanner.state::<SharedState>();
                    let spd = state.scan_speed.lock().unwrap().clone();
                    let (hover_sync_active, hover_rem_sec, hover_just_expired) = {
                        let mut guard = state.hover_sync_until.lock().unwrap();
                        match *guard {
                            Some(until) => {
                                let now = Instant::now();
                                if now < until {
                                    (true, (until - now).as_secs() + 1, false)
                                } else {
                                    *guard = None;
                                    (false, 0, true)
                                }
                            }
                            None => (false, 0, false),
                        }
                    };
                    if hover_just_expired {
                        tooltip_prev_sig = 0;
                        tooltip_buf = Vec::new();
                        tooltip_ocr_buf = Vec::new();
                        last_hover_rem_sec = 0;
                        broadcast_hover_sync_status(&app_scanner, false, 0);
                    } else if hover_sync_active && hover_rem_sec != last_hover_rem_sec {
                        last_hover_rem_sec = hover_rem_sec;
                        broadcast_hover_sync_status(&app_scanner, true, hover_rem_sec);
                    } else if !hover_sync_active && !tooltip_buf.is_empty() {
                        tooltip_prev_sig = 0;
                        tooltip_buf = Vec::new();
                        tooltip_ocr_buf = Vec::new();
                        last_hover_rem_sec = 0;
                    }

                    let (ov_visible, ov_preview) = {
                        let ov = state.overlay.lock().unwrap();
                        (ov.visible, ov.preview_mode)
                    };
                    let scan_requested = state.force_rescan.load(Ordering::SeqCst);
                    let ocr_needed = ov_visible || ov_preview || hover_sync_active || scan_requested;
                    if !ocr_needed {
                        std::thread::sleep(Duration::from_millis(3_000));
                        continue;
                    }
                    if cached_engine.is_none() {
                        cached_engine = create_cached_ocr_engine();
                        reusable_buf.reserve(1920 * 140 * 4);
                        ocr_buf.reserve(3840 * 240 * 4);
                    }

                    let (idle_ms, burst_ms) = match spd.as_str() {
                        "eco" => (420u64, 55u64),
                        "fast" => (180u64, 35u64),
                        _ => (280u64, 42u64), // "balanced" — DXGI + pHash burst < 50ms when cards visible!
                    };
                    let in_post_click_burst = state
                        .post_click_verify_until
                        .lock()
                        .unwrap()
                        .map(|u| Instant::now() <= u)
                        .unwrap_or(false);
                    let sleep_ms = if hover_sync_active {
                        160
                    } else if last_had_clusters || in_post_click_burst {
                        burst_ms
                    } else {
                        idle_ms
                    };
                    std::thread::sleep(Duration::from_millis(sleep_ms));

                    let is_vis = state.overlay.lock().unwrap().visible;
                    let rect = *state.active_rect.lock().unwrap();

                    if hover_sync_active && is_vis {
                        if let Some(lines) = scan_tooltip_near_cursor(
                            &rect,
                            &mut tooltip_prev_sig,
                            cached_engine.as_ref(),
                            &mut tooltip_buf,
                            &mut tooltip_ocr_buf,
                        ) {
                            let _ = app_scanner.emit("hover_sync:lines", lines);
                        }
                    }

                    // Pixel-exact LoL purple XP arc reader (0.04ms once every 1.1s ONLY while visible & in-game < Lv18!)
                    if is_vis && last_xp_scan_at.elapsed() >= Duration::from_millis(1100) {
                        last_xp_scan_at = Instant::now();
                        let (in_game_now, cur_lvl) = {
                            let lg = state.league.lock().unwrap();
                            (lg.phase == "in_game", lg.live_abilities.level)
                        };
                        if in_game_now && (1..18).contains(&cur_lvl) {
                            if last_scale_refresh_at.elapsed() >= Duration::from_secs(45) {
                                last_scale_refresh_at = Instant::now();
                                cached_hud_cfg = read_lol_hud_config();
                            }
                            if let Some(xp_pct) =
                                scan_xp_arc_pct(&rect, cached_hud_cfg.global_scale, &mut xp_buf)
                            {
                                if last_xp_emitted != Some(xp_pct) {
                                    last_xp_emitted = Some(xp_pct);
                                    let _ = app_scanner.emit("hud:xp_pct", xp_pct);
                                }
                            }
                        } else if last_xp_emitted.is_some() {
                            last_xp_emitted = None;
                            xp_buf = Vec::new();
                            let _ = app_scanner.emit("hud:xp_pct", Option::<u8>::None);
                        }
                    }

                    // Auto Vision-Lock QWER: runs at most every 450ms ONLY while in-game, unspent > 0, and unlocked!
                    // Requires 2 consecutive matching frames (<= 2px tolerance), then locks for the whole match (0.00% CPU!).
                    if state.skill_bar_lock_reset.swap(false, Ordering::SeqCst) {
                        skill_lock_rect = None;
                        skill_lock_pending = None;
                        skill_lock_locked = None;
                    }
                    if skill_lock_rect.is_some() && skill_lock_rect != Some(rect) {
                        skill_lock_rect = Some(rect);
                        skill_lock_pending = None;
                        skill_lock_locked = None;
                        *state.skill_bar_vision_lock.lock().unwrap() = None;
                        let _ = app_scanner.emit("hud:skill_bar_lock", Option::<DetectedSkillBar>::None);
                    }
                    if last_skill_scan_at.elapsed() >= Duration::from_millis(450) {
                        last_skill_scan_at = Instant::now();
                        let (in_game_now, unspent_pts) = {
                            let lg = state.league.lock().unwrap();
                            let spent = lg.live_abilities.q
                                + lg.live_abilities.w
                                + lg.live_abilities.e
                                + lg.live_abilities.r;
                            (
                                lg.phase == "in_game",
                                lg.live_abilities.level.saturating_sub(spent),
                            )
                        };
                        if !in_game_now {
                            if skill_lock_locked.is_some() || skill_lock_pending.is_some() {
                                skill_lock_rect = None;
                                skill_lock_pending = None;
                                skill_lock_locked = None;
                                skill_buf = Vec::new();
                                *state.skill_bar_vision_lock.lock().unwrap() = None;
                                let _ = app_scanner
                                    .emit("hud:skill_bar_lock", Option::<DetectedSkillBar>::None);
                            }
                        } else if is_vis && unspent_pts > 0 && skill_lock_locked.is_none() {
                            skill_lock_rect = Some(rect);
                            if let Some(mut det) = scan_skill_bar(&rect, &mut skill_buf) {
                                let gs_pct = (cached_hud_cfg.global_scale * 100.0)
                                    .round()
                                    .clamp(0.0, 100.0) as u8;
                                det.global_scale_pct = Some(gs_pct);
                                if let Some(ref prev) = skill_lock_pending {
                                    if prev.matches_close(&det, 2.0) {
                                        skill_lock_locked = Some(det.clone());
                                        skill_lock_pending = None;
                                        skill_buf = Vec::new();
                                        *state.skill_bar_vision_lock.lock().unwrap() =
                                            Some(det.clone());
                                        let _ = app_scanner.emit("hud:skill_bar_lock", det);
                                    } else {
                                        skill_lock_pending = Some(det);
                                    }
                                } else {
                                    skill_lock_pending = Some(det);
                                }
                            } else {
                                skill_lock_pending = None;
                            }
                        }
                    }

                    if !is_vis {
                        prev_sig = 0;
                        last_had_clusters = false;
                        last_valid_scan = None;
                        state.visible_clusters.lock().unwrap().clear();
                        if !frontend_cleared {
                            let _ = app_scanner.emit(
                                "cards:scanned",
                                ScanResult::empty(rect.width, rect.height, false, None),
                            );
                            frontend_cleared = true;
                        }
                        continue;
                    }

                    // If user triggered manual scan (Alt+S / Scan button), flush cached state so old cards NEVER ghost back!
                    if state.force_rescan.swap(false, Ordering::SeqCst) {
                        prev_sig = 0;
                        last_valid_scan = None;
                        last_had_clusters = false;
                        consecutive_empty_after_cards = 0;
                        heartbeat_ticks = 0;
                    }

                    // Immediately after user clicks a card, bypass signature cache to confirm card dismissal fast!
                    let post_click_verify = {
                        let mut guard = state.post_click_verify_until.lock().unwrap();
                        match *guard {
                            Some(until) if Instant::now() <= until => true,
                            Some(_) => {
                                *guard = None;
                                false
                            }
                            None => false,
                        }
                    };
                    if post_click_verify {
                        prev_sig = 0;
                    }

                    // While user is reading an expanded hover description over the cards, NEVER run OCR on the occluded title strip!
                    let hover_shield_active = last_had_clusters
                        && !post_click_verify
                        && (state.card_hover_active.load(Ordering::SeqCst)
                            || state
                                .card_hover_hold_until
                                .lock()
                                .unwrap()
                                .map(|u| Instant::now() < u)
                                .unwrap_or(false));
                    if hover_shield_active {
                        if let Some(ref cached_res) = last_valid_scan {
                            heartbeat_ticks += 1;
                            if heartbeat_ticks >= 3 {
                                heartbeat_ticks = 0;
                                let _ = app_scanner
                                    .emit_to("overlay", "cards:scanned", cached_res.clone());
                            }
                        }
                        continue;
                    }

                    match scan_cards_fast(
                        &rect,
                        &mut prev_sig,
                        cached_engine.as_ref(),
                        &mut reusable_buf,
                        &mut ocr_buf,
                        false,
                    ) {
                        Some(res) => {
                            let has_now = res.clusters.len() >= 2 && res.clusters.len() <= 4;
                            if has_now {
                                heartbeat_ticks = 0;
                                empty_sync_ticks = 0;
                                consecutive_empty_after_cards = 0;
                                frontend_cleared = false;
                                last_had_clusters = true;
                                *state.visible_clusters.lock().unwrap() = res.clusters.clone();
                                last_valid_scan = Some(res.clone());

                                // If cards are still open and the pending card text vanished (because it was rerolled!), cancel pending_auto_pick!
                                {
                                    let mut pend = state.pending_auto_pick.lock().unwrap();
                                    if let Some((ref pending_txt, clicked_at)) = *pend {
                                        let still_on_screen = res.clusters.iter().any(|c| c.text == *pending_txt);
                                        if !still_on_screen || clicked_at.elapsed() > Duration::from_millis(2500) {
                                            *pend = None;
                                        }
                                    }
                                }

                                // Broadcast to BOTH overlay and main window (so 2-monitor GRA tab shows live cards on screen!)
                                let _ = app_scanner.emit("cards:scanned", res);
                            } else {
                                last_valid_scan = None;
                                state.visible_clusters.lock().unwrap().clear();

                                // Reroll-flip immunity: require ALL cards gone (clusters.is_empty()) for 3 consecutive scans (~420ms+)
                                // before committing an auto-pick! During a single-card reroll, the other 2 cards stay visible.
                                if last_had_clusters {
                                    if res.clusters.is_empty() {
                                        consecutive_empty_after_cards += 1;
                                    } else {
                                        consecutive_empty_after_cards = 0;
                                    }
                                    if consecutive_empty_after_cards >= 3 {
                                        *state.post_click_verify_until.lock().unwrap() = None;
                                        let picked_opt = state.pending_auto_pick.lock().unwrap().take();
                                        if let Some((picked_text, clicked_at)) = picked_opt {
                                            let cooldown_ok = last_auto_pick_at
                                                .map(|t| t.elapsed() >= Duration::from_secs(4))
                                                .unwrap_or(true);
                                            if cooldown_ok && clicked_at.elapsed() <= Duration::from_millis(3200) {
                                                last_auto_pick_at = Some(Instant::now());
                                                let _ = app_scanner.emit("card:auto_picked", picked_text);
                                            }
                                        }
                                        last_had_clusters = false;
                                        consecutive_empty_after_cards = 0;
                                    }
                                }

                                empty_sync_ticks += 1;
                                if !frontend_cleared || empty_sync_ticks >= 4 {
                                    empty_sync_ticks = 0;
                                    frontend_cleared = true;
                                    let _ = app_scanner.emit("cards:scanned", res);
                                }
                            }
                        }
                        None => {
                            if let Some(ref cached_res) = last_valid_scan {
                                heartbeat_ticks += 1;
                                if heartbeat_ticks >= 2 {
                                    heartbeat_ticks = 0;
                                    let _ = app_scanner
                                        .emit_to("overlay", "cards:scanned", cached_res.clone());
                                }
                            }
                        }
                    }
                }
            });

            // TASK 3: Ultra-Fast LCU & Live Client Poller (lightweight cached 150ms poll + decoupled non-blocking Auto-Pick + 4-strike :2999 flicker guard!)
            let app_league = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let client = build_local_lcu_client();
                let mut cache = ChampSelectCache::default();
                let mut in_game_miss_count: u8 = 0;
                let last_auto_picked_shared: Arc<Mutex<Option<i64>>> = Arc::new(Mutex::new(None));
                let pending_auto_pick_event: Arc<Mutex<Option<i64>>> = Arc::new(Mutex::new(None));
                let failed_bench_cooldowns: Arc<Mutex<HashMap<i64, Instant>>> =
                    Arc::new(Mutex::new(HashMap::new()));
                let auto_pick_in_flight = Arc::new(AtomicBool::new(false));
                let mut manual_override_strikes: u8 = 0;

                loop {
                    let state = app_league.state::<SharedState>();
                    let (auto_acc, auto_pick, fav_keys) = extract_poll_flags(&state);
                    let skip_set: HashSet<i64> = {
                        let now = Instant::now();
                        let mut guard = failed_bench_cooldowns.lock().unwrap();
                        guard.retain(|_, until| now < *until);
                        guard.keys().copied().collect()
                    };

                    let (mut next, auto_pick_plan) = poll_league_once_ex(
                        &client,
                        auto_acc,
                        auto_pick,
                        &fav_keys,
                        &skip_set,
                        &mut cache,
                    )
                    .await;

                    // Attach any newly confirmed auto-pick key from the decoupled background runner
                    if let Some(picked_key) = pending_auto_pick_event.lock().unwrap().take() {
                        next.auto_picked_champ_key = Some(picked_key);
                        if next.phase == "champ_select" && next.champion_key.is_none() {
                            next.champion_key = Some(picked_key);
                        }
                    }

                    // Spawn decoupled non-blocking Auto-Pick runner so the 150ms state poll NEVER stalls on PATCH/verify sleeps!
                    if let Some(plan) = auto_pick_plan {
                        if !auto_pick_in_flight.swap(true, Ordering::SeqCst) {
                            let app_pick = app_league.clone();
                            let client_clone = client.clone();
                            let in_flight_clone = Arc::clone(&auto_pick_in_flight);
                            let failed_clone = Arc::clone(&failed_bench_cooldowns);
                            let last_picked_clone = Arc::clone(&last_auto_picked_shared);
                            let pending_ev_clone = Arc::clone(&pending_auto_pick_event);
                            tauri::async_runtime::spawn(async move {
                                let (picked, newly_failed) =
                                    execute_auto_pick_plan(&client_clone, plan).await;
                                if !newly_failed.is_empty() {
                                    let until = Instant::now() + Duration::from_millis(750);
                                    let mut guard = failed_clone.lock().unwrap();
                                    for fk in newly_failed {
                                        guard.insert(fk, until);
                                    }
                                }
                                if let Some(pk) = picked {
                                    *app_pick
                                        .state::<SharedState>()
                                        .auto_pick_done_in_lobby
                                        .lock()
                                        .unwrap() = true;
                                    *last_picked_clone.lock().unwrap() = Some(pk);
                                    *pending_ev_clone.lock().unwrap() = Some(pk);
                                }
                                in_flight_clone.store(false, Ordering::SeqCst);
                            });
                        }
                    }

                    // 4-strike flicker guard: a single :2999 timeout during heavy combat/death MUST NEVER exit `in_game`!
                    let prev_was_in_game = state.league.lock().unwrap().phase == "in_game";
                    if next.phase == "in_game" {
                        in_game_miss_count = 0;
                    } else if prev_was_in_game {
                        let explicit_match_ended = next.last_eog_result.is_some()
                            || matches!(
                                next.phase.as_str(),
                                "end_of_game" | "champ_select" | "ready_check" | "matchmaking"
                            );
                        if !explicit_match_ended && in_game_miss_count < 4 {
                            in_game_miss_count += 1;
                            tokio::time::sleep(Duration::from_millis(850)).await;
                            continue;
                        }
                        in_game_miss_count = 0;
                    }

                    if next.phase != "champ_select" {
                        *state.auto_pick_done_in_lobby.lock().unwrap() = false;
                        *last_auto_picked_shared.lock().unwrap() = None;
                        *pending_auto_pick_event.lock().unwrap() = None;
                        manual_override_strikes = 0;
                        failed_bench_cooldowns.lock().unwrap().clear();
                    } else if let Some(picked) = next.auto_picked_champ_key {
                        *last_auto_picked_shared.lock().unwrap() = Some(picked);
                        manual_override_strikes = 0;
                    } else {
                        let expected_opt = *last_auto_picked_shared.lock().unwrap();
                        if let (Some(expected), Some(cur)) = (expected_opt, next.champion_key) {
                            if cur != expected {
                                manual_override_strikes += 1;
                                if manual_override_strikes >= 3 {
                                    *state.auto_pick_done_in_lobby.lock().unwrap() = true;
                                }
                            } else {
                                manual_override_strikes = 0;
                            }
                        }
                    }

                    let poll_ms = match next.phase.as_str() {
                        "champ_select" => 65,
                        "ready_check" | "matchmaking" | "game_start" | "loading" | "end_of_game" => 550,
                        "in_game" => 950,
                        "offline" => 8000,
                        "lobby" => 2500,
                        _ => 2200,
                    };

                    let changed = {
                        let mut guard = state.league.lock().unwrap();
                        let same = guard.semantically_eq(&next);
                        *guard = next.clone();
                        !same
                    };
                    if changed {
                        let _ = app_league.emit("league:update", next);
                    }
                    tokio::time::sleep(Duration::from_millis(poll_ms)).await;
                }
            });

            // TASK 4: Ultra-Lightweight Optional Local Discord Rich Presence (`\\.\pipe\discord-ipc-0..9`)
            // Zero outbound network calls, zero telemetry, sleeps 5s when disabled (~0.00% CPU!).
            let app_discord = app.handle().clone();
            std::thread::spawn(move || {
                let mut pipe: Option<LocalDiscordPipe> = None;
                let mut last_summary: Option<String> = None;
                let mut last_sent_at = Instant::now() - Duration::from_secs(60);

                loop {
                    let state = app_discord.state::<SharedState>();
                    let cfg = state.discord_cfg.lock().unwrap().clone();

                    if !cfg.enabled {
                        if let Some(mut p) = pipe.take() {
                            let _ = p.set_activity(None);
                        }
                        last_summary = None;
                        {
                            let mut st = state.discord_status.lock().unwrap();
                            st.enabled = false;
                            st.connected = false;
                            st.last_summary.clear();
                        }
                        std::thread::sleep(Duration::from_secs(5));
                        continue;
                    }

                    // Reconnect if Discord App ID changed
                    if let Some(ref mut p) = pipe {
                        if p.client_id() != cfg.client_id {
                            let _ = p.set_activity(None);
                            pipe = None;
                            last_summary = None;
                        }
                    }

                    if pipe.is_none() {
                        pipe = LocalDiscordPipe::connect(&cfg.client_id);
                        if pipe.is_none() {
                            {
                                let mut st = state.discord_status.lock().unwrap();
                                st.enabled = true;
                                st.connected = false;
                                st.client_id = cfg.client_id.clone();
                                st.last_summary = "Oczekiwanie na uruchomiony Discord...".to_string();
                            }
                            std::thread::sleep(Duration::from_secs(45));
                            continue;
                        }
                    }

                    let snap = {
                        let lg = state.league.lock().unwrap();
                        DiscordActivitySnapshot {
                            phase: lg.phase.clone(),
                            in_queue: lg.in_queue,
                            champion_name: lg.champion_name.clone(),
                            client_patch: lg.client_patch.clone(),
                            kills: lg.live_stats.kills,
                            deaths: lg.live_stats.deaths,
                            assists: lg.live_stats.assists,
                            game_time_sec: lg.game_time,
                            queue_name: lg.game_mode.clone(),
                        }
                    };

                    let built = build_activity_payload(&snap, &cfg, now_unix_secs());
                    let next_summary = built.as_ref().map(|(_, s)| s.clone());
                    let summary_changed = next_summary != last_summary;

                    let idle_menu = matches!(
                        snap.phase.as_str(),
                        "menu" | "offline" | "end_of_game" | "error" | "reconnect"
                    );
                    if summary_changed
                        || (!idle_menu && last_sent_at.elapsed() >= Duration::from_secs(20))
                    {
                        if let Some(ref mut p) = pipe {
                            let activity_opt = built.map(|(v, _)| v);
                            let mut ok = p.set_activity(activity_opt.clone());
                            // If Discord IPC rejects an external Champion HTTPS URL, retry once with the local `chaoshub_logo` asset!
                            if !ok {
                                if let Some(ref act) = activity_opt {
                                    ok = p.set_activity(Some(with_logo_fallback_assets(act)));
                                }
                            }
                            if ok {
                                last_summary = next_summary.clone();
                                last_sent_at = Instant::now();
                                let mut st = state.discord_status.lock().unwrap();
                                st.enabled = true;
                                st.connected = true;
                                st.client_id = cfg.client_id.clone();
                                st.last_summary = next_summary
                                    .unwrap_or_else(|| "Połączono (bezczynny w menu)".to_string());
                            } else {
                                pipe = None;
                                last_summary = None;
                                let mut st = state.discord_status.lock().unwrap();
                                st.connected = false;
                                st.last_summary = "Rozłączono z Discord IPC".to_string();
                            }
                        }
                    }

                    std::thread::sleep(Duration::from_secs(4));
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            toggle_overlay,
            set_preview_mode,
            update_hit_rects,
            set_card_hover_active,
            scan_screen_cards,
            set_hover_sync_mode,
            lobby_trade_action,
            lobby_swap_bench,
            lobby_reroll,
            lobby_pick_champion,
            lobby_respond_ready_check,
            set_auto_accept_match,
            set_auto_pick_config,
            lobby_toggle_queue,
            lobby_play_again,
            get_lol_hud_config,
            fetch_lcu_match_detail,
            fetch_lcu_match_history,
            lobby_select_skin,
            lobby_set_spells,
            get_overlay_state,
            get_league_status,
            sync_app_state,
            get_synced_app_state,
            export_item_sets,
            load_favorites,
            toggle_favorite_augment,
            load_app_config,
            save_app_config,
            load_match_session,
            save_match_session,
            load_match_history,
            save_match_history,
            import_favorites,
            overlay_update_settings,
            notify_overlay_ready,
            reset_skill_bar_lock,
            focus_main_window,
            get_online_friends,
            create_mayhem_lobby,
            invite_friend,
            kick_lobby_member,
            send_lobby_chat,
            get_pending_invites,
            respond_party_invite,
            respond_friend_request,
            get_champ_select_chat,
            get_friend_preview,
            compute_session_summary_cmd,
            compute_player_analytics_cmd,
            normalize_augment_baseline_cmd,
            rank_augments_cmd,
            evaluate_reroll_decision_cmd,
            match_augment_from_text_cmd,
            match_augment_from_tooltip_cmd,
            update_live_mayhem_meta_cmd,
            get_augment_milestone_cmd,
            analyze_team_comp_cmd,
            detect_adaptive_build_cmd,
            get_next_skill_recommendation_cmd,
            classify_item_cmd,
            get_combo_hunt_targets_cmd,
            get_augment_adapted_items_cmd,
            get_counter_recommendations_cmd,
            build_riot_item_set_cmd,
            classify_enemy_live_build_cmd,
            detect_enemy_power_spikes_cmd,
            get_team_wipe_advantage_cmd,
            compute_level_progress_cmd,
            build_player_learning_profile_cmd,
            analyze_enemy_comp_cmd,
            honor_player,
            skip_honor,
            get_riot_account_details,
            set_profile_background,
            set_profile_icon,
            get_champion_bg_skins,
            get_owned_icons,
            update_presence_studio,
            update_regalia,
            fetch_match_scouting,
            get_discord_rpc_status,
            set_discord_rpc_config,
            discord_oauth_login,
            rank_get_me,
            rank_logout,
            auto_honor_ballot,
            submit_community_match_stats,
            fetch_community_meta_stats,
            party_room_sync_lobby,
            party_room_create,
            party_room_join,
            party_room_poll,
            party_room_action,
            party_room_configure,
            party_room_share_build,
            party_room_leave,
            restart_client_ux,
            window_minimize,
            window_toggle_maximize,
            window_set_size,
            window_close,
            open_external_url,
            check_for_update,
            list_release_history,
            install_specific_release,
            install_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running Mayhem Overlay");
}
