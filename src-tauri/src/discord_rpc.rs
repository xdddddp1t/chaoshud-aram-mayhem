//! Pure-Rust local Discord Rich Presence (`\\.\pipe\discord-ipc-0..9`)
//! and optional Discord OAuth2 PKCE (`identify`) login for ChaosHub.

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::fs::OpenOptions;
use std::io::{Read, Write};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use windows::Win32::Security::Cryptography::{BCryptGenRandom, BCRYPT_USE_SYSTEM_PREFERRED_RNG};

use crate::rso::open_allowed_external_url;

/// Official ChaosHub Discord Application ID (configured in Discord Developer Portal).
pub const DEFAULT_DISCORD_APP_ID: &str = "1586616994428493898";
pub const DISCORD_OAUTH_REDIRECT_URI: &str = "http://127.0.0.1:47291/callback";
pub const DISCORD_LARGE_IMAGE_KEY: &str = "chaoshub_logo";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct DiscordRpcConfig {
    pub enabled: bool,
    pub client_id: String,
    pub show_kda: bool,
    pub show_champion: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct DiscordActivitySnapshot {
    pub phase: String,
    pub in_queue: bool,
    pub champion_name: Option<String>,
    pub client_patch: Option<String>,
    pub kills: u32,
    pub deaths: u32,
    pub assists: u32,
    pub game_time_sec: u64,
    pub queue_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscordRpcStatus {
    pub enabled: bool,
    pub connected: bool,
    pub client_id: String,
    pub last_summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscordUserProfile {
    pub id: String,
    pub username: String,
    pub global_name: String,
    pub avatar_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscordOAuthResult {
    pub ok: bool,
    pub user: Option<DiscordUserProfile>,
    pub message: String,
}

fn crypto_random_base64url(num_bytes: usize) -> Result<String, String> {
    let mut buf = vec![0u8; num_bytes];
    let status = unsafe {
        BCryptGenRandom(
            None,
            buf.as_mut_slice(),
            BCRYPT_USE_SYSTEM_PREFERRED_RNG,
        )
    };
    if status.is_err() {
        return Err("Nie udało się wygenerować bezpiecznego klucza PKCE.".to_string());
    }
    Ok(URL_SAFE_NO_PAD.encode(buf))
}

pub fn pkce_s256_challenge(verifier: &str) -> String {
    let digest = Sha256::digest(verifier.as_bytes());
    URL_SAFE_NO_PAD.encode(digest)
}

pub fn parse_oauth_callback_query(http_req: &str) -> (Option<String>, Option<String>, Option<String>) {
    let first_line = http_req.lines().next().unwrap_or("");
    let path = first_line.split_whitespace().nth(1).unwrap_or("");
    let query = match path.split_once('?') {
        Some((_, q)) => q,
        None => return (None, None, None),
    };
    let mut code = None;
    let mut state = None;
    let mut err = None;
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            match k {
                "code" => code = Some(v.to_string()),
                "state" => state = Some(v.to_string()),
                "error" => err = Some(v.to_string()),
                _ => {}
            }
        }
    }
    (code, state, err)
}

fn build_callback_html(success: bool, headline: &str, detail: &str) -> String {
    let accent = if success { "#3ddc97" } else { "#ff8b8b" };
    let close_script = if success {
        "<script>(function(){var c=function(){try{window.open('','_self');window.close();}catch(e){}};c();setTimeout(c,120);setTimeout(c,400);})();</script>"
    } else {
        ""
    };
    let close_btn = "<button onclick=\"try{window.open('','_self');window.close();}catch(e){}\" style=\"margin-top:16px;padding:8px 18px;border-radius:10px;border:1px solid #3a445c;background:#1e2433;color:#f4f7fb;font-size:12.5px;font-weight:700;cursor:pointer;\">Zamknij kartę</button>";
    let body = format!(
        "<!DOCTYPE html><html lang=\"pl\"><head><meta charset=\"utf-8\"/><title>ChaosHub — Discord</title>\
         <style>body{{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;\
         background:#0e1118;color:#f4f7fb;font-family:-apple-system,Segoe UI,sans-serif;}}\
         .box{{max-width:420px;padding:28px 30px;border-radius:16px;background:#161a24;\
         border:1px solid {accent};text-align:center;box-shadow:0 20px 50px rgba(0,0,0,.55);}}\
         h1{{margin:0 0 8px;font-size:20px;color:{accent};}}p{{margin:0;font-size:13.5px;color:#c5cedb;line-height:1.5;}}</style>\
         </head><body><div class=\"box\"><h1>{headline}</h1><p>{detail}</p>{close_btn}</div>{close_script}</body></html>"
    );
    format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        body.len(),
        body
    )
}

/// Runs a 1-click Discord OAuth2 PKCE login using the local loopback redirect `http://127.0.0.1:47291/callback`
/// with minimal `identify` scope (username + avatar only).
pub async fn discord_oauth_pkce_login() -> DiscordOAuthResult {
    let verifier = match crypto_random_base64url(32) {
        Ok(v) => v,
        Err(e) => {
            return DiscordOAuthResult {
                ok: false,
                user: None,
                message: e,
            }
        }
    };
    let expected_state = match crypto_random_base64url(16) {
        Ok(s) => s,
        Err(e) => {
            return DiscordOAuthResult {
                ok: false,
                user: None,
                message: e,
            }
        }
    };
    let challenge = pkce_s256_challenge(&verifier);

    let listener = match TcpListener::bind("127.0.0.1:47291").await {
        Ok(l) => l,
        Err(e) => {
            return DiscordOAuthResult {
                ok: false,
                user: None,
                message: format!("Port 47291 jest zajęty ({}). Spróbuj ponownie za chwilę.", e),
            }
        }
    };

    let auth_url = format!(
        "https://discord.com/oauth2/authorize?client_id={}&response_type=code&redirect_uri=http%3A%2F%2F127.0.0.1%3A47291%2Fcallback&scope=identify&code_challenge={}&code_challenge_method=S256&state={}",
        DEFAULT_DISCORD_APP_ID, challenge, expected_state
    );

    if let Err(e) = open_allowed_external_url(&auth_url) {
        return DiscordOAuthResult {
            ok: false,
            user: None,
            message: format!("Nie udało się otworzyć strony logowania Discord: {}", e),
        };
    }

    let deadline = tokio::time::Instant::now() + Duration::from_secs(120);
    let mut callback_result: Option<(Option<String>, Option<String>, Option<String>)> = None;

    for _ in 0..64 {
        let now = tokio::time::Instant::now();
        if now >= deadline {
            break;
        }
        let accepted = tokio::time::timeout(deadline - now, listener.accept()).await;
        let (mut stream, _) = match accepted {
            Ok(Ok(conn)) => conn,
            Ok(Err(e)) => {
                return DiscordOAuthResult {
                    ok: false,
                    user: None,
                    message: format!("Błąd lokalnego odbioru logowania: {}", e),
                }
            }
            Err(_) => break,
        };

        let mut req_buf = vec![0u8; 4096];
        let n = stream.read(&mut req_buf).await.unwrap_or(0);
        let req_str = String::from_utf8_lossy(&req_buf[..n]);
        let req_path = req_str
            .lines()
            .next()
            .and_then(|l| l.split_whitespace().nth(1))
            .unwrap_or("");

        // Ignore browser preconnects / favicon.ico probes so only /callback resolves the login!
        if !req_path.starts_with("/callback") {
            let _ = stream
                .write_all(b"HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n")
                .await;
            let _ = stream.shutdown().await;
            continue;
        }

        let parsed = parse_oauth_callback_query(&req_str);
        let state_ok = parsed.1.as_deref() == Some(&expected_state);
        // Reject stray or hostile /callback requests with wrong state WITHOUT aborting the real login!
        if !state_ok {
            let _ = stream
                .write_all(b"HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\nInvalid OAuth state")
                .await;
            let _ = stream.shutdown().await;
            continue;
        }

        let valid = parsed.2.is_none() && parsed.0.is_some();
        let html = if valid {
            build_callback_html(
                true,
                "Połączono z ChaosHub!",
                "Autoryzacja Discord zakończona pomyślnie. Możesz zamknąć tę kartę i wrócić do aplikacji.",
            )
        } else {
            build_callback_html(
                false,
                "Anulowano logowanie",
                "Logowanie przez Discord zostało anulowane lub nie powiodło się. Możesz zamknąć tę kartę.",
            )
        };
        let _ = stream.write_all(html.as_bytes()).await;
        let _ = stream.shutdown().await;
        callback_result = Some(parsed);
        break;
    }

    drop(listener);

    let Some((code_opt, state_opt, err_opt)) = callback_result else {
        return DiscordOAuthResult {
            ok: false,
            user: None,
            message: "Przekroczono czas logowania Discord (120 s).".to_string(),
        };
    };

    if err_opt.is_some() || code_opt.is_none() || state_opt.as_deref() != Some(&expected_state) {
        return DiscordOAuthResult {
            ok: false,
            user: None,
            message: "Logowanie przez Discord zostało anulowane.".to_string(),
        };
    }

    let code = code_opt.unwrap_or_default();
    let http = match reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return DiscordOAuthResult {
                ok: false,
                user: None,
                message: format!("Błąd klienta HTTP: {}", e),
            }
        }
    };

    let token_res = http
        .post("https://discord.com/api/oauth2/token")
        .form(&[
            ("client_id", DEFAULT_DISCORD_APP_ID),
            ("grant_type", "authorization_code"),
            ("code", code.as_str()),
            ("redirect_uri", DISCORD_OAUTH_REDIRECT_URI),
            ("code_verifier", verifier.as_str()),
        ])
        .send()
        .await;

    let access_token = match token_res {
        Ok(r) if r.status().is_success() => match r.json::<Value>().await {
            Ok(v) => v
                .get("access_token")
                .and_then(|t| t.as_str())
                .unwrap_or("")
                .to_string(),
            Err(_) => String::new(),
        },
        Ok(r) => {
            return DiscordOAuthResult {
                ok: false,
                user: None,
                message: format!("Discord odrzucił wymianę tokena (HTTP {}).", r.status().as_u16()),
            }
        }
        Err(e) => {
            return DiscordOAuthResult {
                ok: false,
                user: None,
                message: format!("Błąd połączenia z Discord API: {}", e),
            }
        }
    };

    if access_token.is_empty() {
        return DiscordOAuthResult {
            ok: false,
            user: None,
            message: "Brak tokena dostępu w odpowiedzi Discord.".to_string(),
        };
    }

    let me_res = http
        .get("https://discord.com/api/users/@me")
        .bearer_auth(&access_token)
        .send()
        .await;

    match me_res {
        Ok(r) if r.status().is_success() => match r.json::<Value>().await {
            Ok(v) => {
                let id = v.get("id").and_then(|x| x.as_str()).unwrap_or("").to_string();
                let username = v
                    .get("username")
                    .and_then(|x| x.as_str())
                    .unwrap_or("Gracz")
                    .to_string();
                let global_name = v
                    .get("global_name")
                    .and_then(|x| x.as_str())
                    .filter(|s| !s.trim().is_empty())
                    .unwrap_or(&username)
                    .to_string();
                let avatar_hash = v.get("avatar").and_then(|x| x.as_str()).unwrap_or("");
                let avatar_url = if !id.is_empty() && !avatar_hash.is_empty() {
                    format!(
                        "https://cdn.discordapp.com/avatars/{}/{}.png?size=128",
                        id, avatar_hash
                    )
                } else {
                    let default_idx = id
                        .parse::<u64>()
                        .map(|n| (n >> 22) % 6)
                        .unwrap_or(0);
                    format!("https://cdn.discordapp.com/embed/avatars/{}.png", default_idx)
                };
                DiscordOAuthResult {
                    ok: true,
                    user: Some(DiscordUserProfile {
                        id,
                        username: username.clone(),
                        global_name: global_name.clone(),
                        avatar_url,
                    }),
                    message: format!("Połączono z Discordem jako {}", global_name),
                }
            }
            Err(e) => DiscordOAuthResult {
                ok: false,
                user: None,
                message: format!("Błąd odczytu profilu Discord: {}", e),
            },
        },
        Ok(r) => DiscordOAuthResult {
            ok: false,
            user: None,
            message: format!("Nie udało się pobrać profilu Discord (HTTP {}).", r.status().as_u16()),
        },
        Err(e) => DiscordOAuthResult {
            ok: false,
            user: None,
            message: format!("Błąd sieci Discord: {}", e),
        },
    }
}

/// Encode a Discord IPC frame: `[opcode: u32 LE][payload_len: u32 LE][utf8 JSON bytes]`.
pub fn encode_ipc_frame(opcode: u32, payload: &Value) -> Vec<u8> {
    let bytes = serde_json::to_vec(payload).unwrap_or_else(|_| b"{}".to_vec());
    let mut out = Vec::with_capacity(8 + bytes.len());
    out.extend_from_slice(&opcode.to_le_bytes());
    out.extend_from_slice(&(bytes.len() as u32).to_le_bytes());
    out.extend_from_slice(&bytes);
    out
}

/// Resolve a League champion display name or Data Dragon ID to the exact DDragon square-portrait ID.
pub fn champion_to_ddragon_id(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let low = trimmed.to_ascii_lowercase();
    let mapped = match low.as_str() {
        "wukong" | "monkeyking" => "MonkeyKing",
        "fiddlesticks" => "FiddleSticks",
        "renata glasc" | "renata" => "Renata",
        "nunu & willump" | "nunu i willump" | "nunu" => "Nunu",
        "cho'gath" | "chogath" => "Chogath",
        "kai'sa" | "kaisa" => "Kaisa",
        "kha'zix" | "khazix" => "Khazix",
        "leblanc" => "Leblanc",
        "vel'koz" | "velkoz" => "Velkoz",
        "rek'sai" | "reksai" => "RekSai",
        "bel'veth" | "belveth" => "Belveth",
        "k'sante" | "ksante" => "KSante",
        "kog'maw" | "kogmaw" => "KogMaw",
        "dr. mundo" | "dr mundo" | "drmundo" => "DrMundo",
        "aurelion sol" | "aurelionsol" => "AurelionSol",
        "jarvan iv" | "jarvaniv" => "JarvanIV",
        "lee sin" | "leesin" => "LeeSin",
        "master yi" | "mistrz yi" | "masteryi" => "MasterYi",
        "miss fortune" | "missfortune" => "MissFortune",
        "tahm kench" | "tahmkench" => "TahmKench",
        "twisted fate" | "twistedfate" => "TwistedFate",
        "xin zhao" | "xinzhao" => "XinZhao",
        _ => "",
    };
    if !mapped.is_empty() {
        return Some(mapped.to_string());
    }
    // Preserve already-clean Data Dragon IDs (e.g. "MissFortune", "Malphite") or strip punctuation/spaces.
    let clean: String = trimmed
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect();
    if clean.is_empty() || clean.len() > 32 {
        None
    } else {
        Some(clean)
    }
}

/// Normalize raw Riot Live Client / LCU mode codes (e.g. `KIWI` -> `ARAM: Mayhem`, `CHERRY` -> `Arena`).
pub fn normalize_rpc_mode_label(raw: Option<&str>) -> String {
    let Some(trimmed) = raw.map(str::trim).filter(|s| !s.is_empty()) else {
        return "ARAM: Mayhem".to_string();
    };
    match trimmed.to_ascii_uppercase().as_str() {
        "KIWI" | "ARAM_MAYHEM" | "ARAMMAYHEM" | "MAYHEM" => "ARAM: Mayhem".to_string(),
        "CHERRY" | "ARENA" => "Arena".to_string(),
        "ARAM" => "ARAM".to_string(),
        "SWIFTPLAY" | "QUICKPLAY" => "Swiftplay".to_string(),
        "ULTBOOK" => "Ultimate Spellbook".to_string(),
        "URF" | "ARURF" => "URF".to_string(),
        "STRAWBERRY" => "Swarm".to_string(),
        "CLASSIC" => "Summoner's Rift".to_string(),
        "PRACTICETOOL" => "Tryb Treningowy".to_string(),
        _ => trimmed.to_string(),
    }
}

/// Build Rich Presence activity payload:
/// - In game / champ select with a champion: Champion square portrait (Data Dragon HTTPS URL) as `large_image`
///   + small `chaoshub_logo` (CH badge) in bottom-right as `small_image`!
/// - Lobby / queue / no champion: `chaoshub_logo` as `large_image`.
pub fn build_activity_payload(
    snap: &DiscordActivitySnapshot,
    cfg: &DiscordRpcConfig,
    now_unix_sec: u64,
) -> Option<(Value, String)> {
    let mode_label = normalize_rpc_mode_label(snap.queue_name.as_deref());

    let active_champ = if cfg.show_champion {
        snap.champion_name
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
    } else {
        None
    };

    let (details, state, start_ts) = match snap.phase.as_str() {
        "in_game" => {
            let champ = active_champ.unwrap_or("W meczu");
            let details = format!("{} · {}", mode_label, champ);
            let state = if cfg.show_kda {
                format!("KDA {}/{}/{}", snap.kills, snap.deaths, snap.assists)
            } else {
                "W trakcie rozgrywki".to_string()
            };
            let start = now_unix_sec.saturating_sub(snap.game_time_sec);
            (details, state, Some(start))
        }
        "champ_select" => {
            let details = format!("{} · Wybór bohatera", mode_label);
            let state = active_champ
                .map(|c| format!("Wybrano: {}", c))
                .unwrap_or_else(|| "Przygotowanie do meczu".to_string());
            (details, state, None)
        }
        "ready_check" | "matchmaking" => (
            format!("{} · Szukanie meczu", mode_label),
            "W kolejce".to_string(),
            None,
        ),
        "lobby" => (
            format!("{} · Poczekalnia", mode_label),
            "Zbieranie drużyny".to_string(),
            None,
        ),
        "game_start" | "loading" => (
            format!("{} · Ekran ładowania", mode_label),
            "Wchodzenie na Howling Abyss".to_string(),
            None,
        ),
        _ => return None,
    };

    let patch = snap
        .client_patch
        .as_deref()
        .map(str::trim)
        .filter(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit() || b == b'.'))
        .unwrap_or("16.24.1");

    let assets = if matches!(snap.phase.as_str(), "in_game" | "champ_select") {
        if let Some(champ_raw) = active_champ {
            if let Some(dd_id) = champion_to_ddragon_id(champ_raw) {
                let url = format!(
                    "https://ddragon.leagueoflegends.com/cdn/{}/img/champion/{}.png",
                    patch, dd_id
                );
                json!({
                    "large_image": url,
                    "large_text": champ_raw,
                    "small_image": DISCORD_LARGE_IMAGE_KEY,
                    "small_text": "ChaosHub — ARAM: Mayhem"
                })
            } else {
                json!({
                    "large_image": DISCORD_LARGE_IMAGE_KEY,
                    "large_text": "ChaosHub — ARAM: Mayhem"
                })
            }
        } else {
            json!({
                "large_image": DISCORD_LARGE_IMAGE_KEY,
                "large_text": "ChaosHub — ARAM: Mayhem"
            })
        }
    } else {
        json!({
            "large_image": DISCORD_LARGE_IMAGE_KEY,
            "large_text": "ChaosHub — ARAM: Mayhem"
        })
    };

    let mut activity = json!({
        "details": details,
        "state": state,
        "assets": assets,
        "instance": false
    });
    if let Some(ts) = start_ts {
        activity["timestamps"] = json!({ "start": ts });
    }
    let summary = format!("{} — {}", details, state);
    Some((activity, summary))
}

/// Convert a champion-URL activity into a pure `chaoshub_logo` fallback if Discord IPC rejects the external image URL.
pub fn with_logo_fallback_assets(activity: &Value) -> Value {
    let mut cloned = activity.clone();
    cloned["assets"] = json!({
        "large_image": DISCORD_LARGE_IMAGE_KEY,
        "large_text": "ChaosHub — ARAM: Mayhem"
    });
    cloned
}

pub fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub struct LocalDiscordPipe {
    file: std::fs::File,
    client_id: String,
    nonce: u64,
}

impl LocalDiscordPipe {
    pub fn connect(client_id: &str) -> Option<Self> {
        let cid = client_id.trim();
        if cid.is_empty() || !cid.chars().all(|c| c.is_ascii_digit()) {
            return None;
        }
        for i in 0..10 {
            let path = format!(r"\\.\pipe\discord-ipc-{}", i);
            if let Ok(mut file) = OpenOptions::new().read(true).write(true).open(&path) {
                let hs = encode_ipc_frame(0, &json!({ "v": 1, "client_id": cid }));
                if file.write_all(&hs).is_ok() && file.flush().is_ok() {
                    let mut hdr = [0u8; 8];
                    if file.read_exact(&mut hdr).is_ok() {
                        let len = u32::from_le_bytes([hdr[4], hdr[5], hdr[6], hdr[7]]) as usize;
                        if len <= 65536 {
                            let mut sink = vec![0u8; len];
                            if file.read_exact(&mut sink).is_ok() {
                                return Some(Self {
                                    file,
                                    client_id: cid.to_string(),
                                    nonce: 1,
                                });
                            }
                        }
                    }
                }
            }
        }
        None
    }

    pub fn client_id(&self) -> &str {
        &self.client_id
    }

    pub fn set_activity(&mut self, activity: Option<Value>) -> bool {
        self.nonce = self.nonce.wrapping_add(1);
        let pid = std::process::id();
        let args = match activity {
            Some(act) => json!({ "pid": pid, "activity": act }),
            None => json!({ "pid": pid }),
        };
        let payload = json!({
            "cmd": "SET_ACTIVITY",
            "args": args,
            "nonce": format!("chaoshub-{}", self.nonce)
        });
        let frame = encode_ipc_frame(1, &payload);
        if self.file.write_all(&frame).is_err() || self.file.flush().is_err() {
            return false;
        }
        let mut hdr = [0u8; 8];
        if self.file.read_exact(&mut hdr).is_err() {
            return false;
        }
        let len = u32::from_le_bytes([hdr[4], hdr[5], hdr[6], hdr[7]]) as usize;
        if len > 65536 {
            return false;
        }
        let mut sink = vec![0u8; len];
        if self.file.read_exact(&mut sink).is_err() {
            return false;
        }
        if let Ok(reply) = serde_json::from_slice::<Value>(&sink) {
            if reply.get("evt").and_then(|e| e.as_str()) == Some("ERROR") {
                return false;
            }
        }
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_encode_ipc_frame_header_and_json() {
        let frame = encode_ipc_frame(0, &json!({"v": 1, "client_id": "1586616994428493898"}));
        assert!(frame.len() > 8);
        let op = u32::from_le_bytes([frame[0], frame[1], frame[2], frame[3]]);
        let len = u32::from_le_bytes([frame[4], frame[5], frame[6], frame[7]]) as usize;
        assert_eq!(op, 0);
        assert_eq!(len, frame.len() - 8);
    }

    #[test]
    fn test_pkce_s256_and_callback_parser() {
        let challenge = pkce_s256_challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk");
        assert_eq!(challenge, "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");

        let (code, state, err) = parse_oauth_callback_query(
            "GET /callback?code=abc123&state=xyz789 HTTP/1.1\r\nHost: 127.0.0.1:47291\r\n\r\n",
        );
        assert_eq!(code.as_deref(), Some("abc123"));
        assert_eq!(state.as_deref(), Some("xyz789"));
        assert!(err.is_none());
    }

    #[test]
    fn test_build_activity_in_game_and_idle() {
        let cfg = DiscordRpcConfig {
            enabled: true,
            client_id: DEFAULT_DISCORD_APP_ID.to_string(),
            show_kda: true,
            show_champion: true,
        };
        let snap = DiscordActivitySnapshot {
            phase: "in_game".to_string(),
            in_queue: false,
            champion_name: Some("Wukong".to_string()),
            client_patch: Some("16.24.1".to_string()),
            kills: 5,
            deaths: 2,
            assists: 14,
            game_time_sec: 720,
            queue_name: Some("ARAM: Mayhem".to_string()),
        };
        let (act, summary) = build_activity_payload(&snap, &cfg, 10_000).expect("in-game activity");
        assert!(summary.contains("Wukong"));
        assert!(summary.contains("5/2/14"));
        assert_eq!(
            act["assets"]["large_image"].as_str(),
            Some("https://ddragon.leagueoflegends.com/cdn/16.24.1/img/champion/MonkeyKing.png")
        );
        assert_eq!(act["assets"]["small_image"].as_str(), Some("chaoshub_logo"));
        assert_eq!(act["timestamps"]["start"].as_u64(), Some(9_280));

        let idle_snap = DiscordActivitySnapshot {
            phase: "menu".to_string(),
            ..Default::default()
        };
        assert!(build_activity_payload(&idle_snap, &cfg, 10_000).is_none());

        // Raw Riot codenames (KIWI -> ARAM: Mayhem, CHERRY -> Arena) must NEVER leak to Discord RPC!
        let kiwi_snap = DiscordActivitySnapshot {
            phase: "in_game".to_string(),
            champion_name: Some("Vel'Koz".to_string()),
            queue_name: Some("KIWI".to_string()),
            ..Default::default()
        };
        let (k_act, k_sum) = build_activity_payload(&kiwi_snap, &cfg, 5000).expect("kiwi activity");
        assert_eq!(k_act["details"].as_str(), Some("ARAM: Mayhem · Vel'Koz"));
        assert!(!k_sum.contains("KIWI"));
        assert_eq!(normalize_rpc_mode_label(Some("CHERRY")), "Arena");
        assert_eq!(normalize_rpc_mode_label(Some("ARAM")), "ARAM");
    }
}
