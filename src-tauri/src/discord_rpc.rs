//! Ultra-lightweight, zero-telemetry, pure-Rust local Discord Rich Presence client.
//!
//! Privacy guarantee:
//! - Talks ONLY to the local Windows named pipe `\\.\pipe\discord-ipc-0..9`.
//! - NEVER makes outbound HTTP requests, NEVER collects IP/location/PUUID/summoner name.
//! - Disabled by default; only runs when the user explicitly turns it on in Settings.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs::OpenOptions;
use std::io::{Read, Write};
use std::time::{SystemTime, UNIX_EPOCH};

/// Default ChaosHub Discord Application ID (can be overridden by the user in Settings).
pub const DEFAULT_DISCORD_APP_ID: &str = "1366471892420739154";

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

/// Encode a Discord IPC frame: `[opcode: u32 LE][payload_len: u32 LE][utf8 JSON bytes]`.
pub fn encode_ipc_frame(opcode: u32, payload: &Value) -> Vec<u8> {
    let bytes = serde_json::to_vec(payload).unwrap_or_else(|_| b"{}".to_vec());
    let mut out = Vec::with_capacity(8 + bytes.len());
    out.extend_from_slice(&opcode.to_le_bytes());
    out.extend_from_slice(&(bytes.len() as u32).to_le_bytes());
    out.extend_from_slice(&bytes);
    out
}

/// Build privacy-safe activity details/state (zero summoner name, zero PUUID, zero region).
pub fn build_activity_payload(
    snap: &DiscordActivitySnapshot,
    cfg: &DiscordRpcConfig,
    now_unix_sec: u64,
) -> Option<(Value, String)> {
    let mode_label = snap
        .queue_name
        .as_deref()
        .filter(|s| !s.is_empty())
        .unwrap_or("ARAM: Mayhem");

    let (details, state, start_ts) = match snap.phase.as_str() {
        "in_game" => {
            let champ = if cfg.show_champion {
                snap.champion_name
                    .as_deref()
                    .filter(|s| !s.trim().is_empty())
                    .unwrap_or("W meczu")
            } else {
                "W meczu"
            };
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
            let state = if cfg.show_champion {
                snap.champion_name
                    .as_deref()
                    .filter(|s| !s.trim().is_empty())
                    .map(|c| format!("Wybrano: {}", c))
                    .unwrap_or_else(|| "Przygotowanie do meczu".to_string())
            } else {
                "Przygotowanie do meczu".to_string()
            };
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
        _ => return None, // Clear presence when idle in menu or offline!
    };

    let mut activity = json!({
        "details": details,
        "state": state,
        "instance": false
    });
    if let Some(ts) = start_ts {
        activity["timestamps"] = json!({ "start": ts });
    }
    let summary = format!("{} — {}", details, state);
    Some((activity, summary))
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
                    // Drain handshake response header + body cleanly so pipe stays synchronized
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
        self.file.read_exact(&mut sink).is_ok()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_encode_ipc_frame_header_and_json() {
        let frame = encode_ipc_frame(0, &json!({"v": 1, "client_id": "12345"}));
        assert!(frame.len() > 8);
        let op = u32::from_le_bytes([frame[0], frame[1], frame[2], frame[3]]);
        let len = u32::from_le_bytes([frame[4], frame[5], frame[6], frame[7]]) as usize;
        assert_eq!(op, 0);
        assert_eq!(len, frame.len() - 8);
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
            champion_name: Some("Malphite".to_string()),
            kills: 5,
            deaths: 2,
            assists: 14,
            game_time_sec: 720,
            queue_name: Some("ARAM: Mayhem".to_string()),
        };
        let (act, summary) = build_activity_payload(&snap, &cfg, 10_000).expect("in-game activity");
        assert!(summary.contains("Malphite"));
        assert!(summary.contains("5/2/14"));
        assert_eq!(act["timestamps"]["start"].as_u64(), Some(9_280));

        let idle_snap = DiscordActivitySnapshot {
            phase: "menu".to_string(),
            ..Default::default()
        };
        assert!(build_activity_payload(&idle_snap, &cfg, 10_000).is_none());
    }
}
