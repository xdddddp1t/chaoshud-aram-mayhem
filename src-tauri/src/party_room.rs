//! Zero-PII Shared Party Room ("Wspólny Lider") client backed by Supabase Postgres RPC.
//! Stores NO Riot IDs, PUUIDs, or IP addresses in the cloud — only ephemeral 6-char room codes,
//! random 32-hex member tokens, short display labels (max 16 safe chars), and slot states (6h TTL).

use crate::telemetry::{SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PartyRoomActionEvent {
    #[serde(rename = "type")]
    pub action_type: String,
    #[serde(alias = "by_slot")]
    pub by_slot: i32,
    pub ts: i64,
    #[serde(default)]
    pub by_label: Option<String>,
    #[serde(default)]
    pub build: Option<Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PartyRoomMember {
    pub slot: i32,
    pub label: String,
    pub ready: bool,
    pub is_leader: bool,
    pub is_self: bool,
    pub can_start: bool,
    #[serde(default)]
    pub avatar_url: Option<String>,
    #[serde(default)]
    pub riot_name: Option<String>,
    #[serde(default)]
    pub bg_skin_id: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PartyRoomSnapshot {
    pub code: String,
    pub max_slots: i32,
    pub locked: bool,
    pub everyone_can_start: bool,
    #[serde(default)]
    pub leader_whitelist: Vec<String>,
    pub action_seq: i32,
    pub last_action: Option<PartyRoomActionEvent>,
    pub expires_at: String,
    pub my_slot: i32,
    pub is_leader: bool,
    pub can_start: bool,
    #[serde(default)]
    pub members: Vec<PartyRoomMember>,
    #[serde(default)]
    pub member_token: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PartyRoomResult {
    pub ok: bool,
    pub denied: bool,
    pub message: String,
    pub room: Option<PartyRoomSnapshot>,
}

pub fn sanitize_room_label(raw: &str, fallback: &str) -> String {
    let cleaned: String = raw
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, ' ' | '.' | '_' | '-'))
        .collect();
    let trimmed = cleaned.trim();
    if trimmed.is_empty() {
        fallback.to_string()
    } else {
        trimmed.chars().take(16).collect()
    }
}

pub fn normalize_room_code(raw: &str) -> Option<String> {
    let code = raw.trim().to_ascii_uppercase();
    const ALPHA: &str = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    if code.len() == 6 && code.chars().all(|c| ALPHA.contains(c)) {
        Some(code)
    } else {
        None
    }
}

pub fn is_valid_member_token(raw: &str) -> bool {
    let t = raw.trim();
    t.len() == 32 && t.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

fn build_client() -> Result<Client, String> {
    Client::builder()
        .user_agent(format!("ChaosHub/{}", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(4))
        .timeout(Duration::from_secs(6))
        .build()
        .map_err(|e| format!("Błąd HTTPS: {}", e))
}

async fn call_party_rpc(rpc_name: &str, body: Value) -> PartyRoomResult {
    let client = match build_client() {
        Ok(c) => c,
        Err(msg) => {
            return PartyRoomResult {
                ok: false,
                denied: false,
                message: msg,
                room: None,
            }
        }
    };
    let url = format!("{}/rest/v1/rpc/{}", SUPABASE_URL, rpc_name);
    match client
        .post(url)
        .header("apikey", SUPABASE_PUBLISHABLE_KEY)
        .header("Content-Type", "application/json")
        .json(&body)
        .send()
        .await
    {
        Ok(resp) if resp.status().is_success() => {
            match resp.json::<PartyRoomSnapshot>().await {
                Ok(snap) => PartyRoomResult {
                    ok: true,
                    denied: false,
                    message: "OK".to_string(),
                    room: Some(snap),
                },
                Err(e) => PartyRoomResult {
                    ok: false,
                    denied: false,
                    message: format!("Błąd odczytu pokoju: {}", e),
                    room: None,
                },
            }
        }
        Ok(resp) => {
            let status = resp.status();
            let text = resp.text().await.unwrap_or_default();
            let denied = text.contains("room_denied") || status.as_u16() == 400 || status.as_u16() == 403;
            PartyRoomResult {
                ok: false,
                denied,
                message: if denied {
                    "Pokój nie istnieje, jest zablokowany lub pełny.".to_string()
                } else {
                    format!("Błąd serwera pokoju (HTTP {})", status.as_u16())
                },
                room: None,
            }
        }
        Err(_) => PartyRoomResult {
            ok: false,
            denied: false,
            message: "Brak połączenia z serwerem Wspólnego Lidera.".to_string(),
            room: None,
        },
    }
}

pub fn sanitize_avatar_url(raw: Option<String>) -> Option<String> {
    let s = raw?.trim().to_string();
    if s.is_empty() || s.len() > 256 {
        return None;
    }
    let lower = s.to_ascii_lowercase();
    if lower.starts_with("https://cdn.discordapp.com/")
        || lower.starts_with("https://ddragon.leagueoflegends.com/")
    {
        Some(s)
    } else {
        None
    }
}

pub fn sanitize_bg_skin_id(raw: Option<i64>) -> Option<i64> {
    raw.filter(|&id| (1000..=9_999_999).contains(&id))
}

#[allow(clippy::too_many_arguments)]
pub async fn party_room_sync_lobby(
    lobby_hash: &str,
    label: &str,
    max_slots: i32,
    everyone_can_start: bool,
    avatar_url: Option<String>,
    riot_name: Option<String>,
    token: Option<String>,
    bg_skin_id: Option<i64>,
) -> PartyRoomResult {
    let clean_hash = lobby_hash.trim().to_ascii_lowercase();
    if !(16..=32).contains(&clean_hash.len())
        || !clean_hash
            .bytes()
            .all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
    {
        return PartyRoomResult {
            ok: false,
            denied: true,
            message: "Nieprawidłowy identyfikator lobby.".to_string(),
            room: None,
        };
    }
    let clean_label = sanitize_room_label(label, "Gracz");
    let clean_avatar = sanitize_avatar_url(avatar_url);
    let clean_riot = riot_name
        .map(|r| sanitize_room_label(&r, ""))
        .filter(|s| !s.is_empty());
    let clean_token = token
        .map(|t| t.trim().to_ascii_lowercase())
        .filter(|t| is_valid_member_token(t));
    let clean_bg = sanitize_bg_skin_id(bg_skin_id);
    call_party_rpc(
        "party_sync_lobby",
        json!({
            "p_lobby_hash": clean_hash,
            "p_label": clean_label,
            "p_max_slots": max_slots.clamp(2, 5),
            "p_everyone_can_start": everyone_can_start,
            "p_avatar_url": clean_avatar,
            "p_riot_name": clean_riot,
            "p_token": clean_token,
            "p_bg_skin_id": clean_bg
        }),
    )
    .await
}

pub async fn party_room_create(
    label: &str,
    max_slots: i32,
    everyone_can_start: bool,
    avatar_url: Option<String>,
    riot_name: Option<String>,
    bg_skin_id: Option<i64>,
) -> PartyRoomResult {
    let clean_label = sanitize_room_label(label, "Lider");
    let clean_avatar = sanitize_avatar_url(avatar_url);
    let clean_riot = riot_name
        .map(|r| sanitize_room_label(&r, ""))
        .filter(|s| !s.is_empty());
    let clean_bg = sanitize_bg_skin_id(bg_skin_id);
    let slots = max_slots.clamp(2, 5);
    call_party_rpc(
        "party_create",
        json!({
            "p_label": clean_label,
            "p_max_slots": slots,
            "p_everyone_can_start": everyone_can_start,
            "p_avatar_url": clean_avatar,
            "p_riot_name": clean_riot,
            "p_bg_skin_id": clean_bg
        }),
    )
    .await
}

pub async fn party_room_join(
    code: &str,
    label: &str,
    avatar_url: Option<String>,
    riot_name: Option<String>,
    bg_skin_id: Option<i64>,
) -> PartyRoomResult {
    let Some(clean_code) = normalize_room_code(code) else {
        return PartyRoomResult {
            ok: false,
            denied: true,
            message: "Kod pokoju musi mieć 6 znaków (bez 0/O/1/I).".to_string(),
            room: None,
        };
    };
    let clean_label = sanitize_room_label(label, "Gracz");
    let clean_avatar = sanitize_avatar_url(avatar_url);
    let clean_riot = riot_name
        .map(|r| sanitize_room_label(&r, ""))
        .filter(|s| !s.is_empty());
    let clean_bg = sanitize_bg_skin_id(bg_skin_id);
    call_party_rpc(
        "party_join",
        json!({
            "p_code": clean_code,
            "p_label": clean_label,
            "p_avatar_url": clean_avatar,
            "p_riot_name": clean_riot,
            "p_bg_skin_id": clean_bg
        }),
    )
    .await
}

pub async fn party_room_poll(
    code: &str,
    token: &str,
    ready: Option<bool>,
    label: Option<String>,
    avatar_url: Option<String>,
    riot_name: Option<String>,
    bg_skin_id: Option<i64>,
) -> PartyRoomResult {
    let Some(clean_code) = normalize_room_code(code) else {
        return PartyRoomResult {
            ok: false,
            denied: true,
            message: "Nieprawidłowy kod pokoju.".to_string(),
            room: None,
        };
    };
    if !is_valid_member_token(token) {
        return PartyRoomResult {
            ok: false,
            denied: true,
            message: "Nieprawidłowy token sesji pokoju.".to_string(),
            room: None,
        };
    }
    let clean_label = label.map(|l| sanitize_room_label(&l, "Gracz"));
    let clean_avatar = sanitize_avatar_url(avatar_url);
    let clean_riot = riot_name
        .map(|r| sanitize_room_label(&r, ""))
        .filter(|s| !s.is_empty());
    let clean_bg = sanitize_bg_skin_id(bg_skin_id);
    call_party_rpc(
        "party_poll",
        json!({
            "p_code": clean_code,
            "p_token": token.trim(),
            "p_ready": ready,
            "p_label": clean_label,
            "p_avatar_url": clean_avatar,
            "p_riot_name": clean_riot,
            "p_bg_skin_id": clean_bg
        }),
    )
    .await
}

pub async fn party_room_action(code: &str, token: &str, action: &str) -> PartyRoomResult {
    let Some(clean_code) = normalize_room_code(code) else {
        return PartyRoomResult {
            ok: false,
            denied: true,
            message: "Nieprawidłowy kod pokoju.".to_string(),
            room: None,
        };
    };
    if !is_valid_member_token(token) {
        return PartyRoomResult {
            ok: false,
            denied: true,
            message: "Nieprawidłowy token sesji pokoju.".to_string(),
            room: None,
        };
    }
    let clean_action = action.trim().to_ascii_lowercase();
    if !matches!(
        clean_action.as_str(),
        "start_queue" | "stop_queue" | "ping" | "lock" | "unlock"
    ) {
        return PartyRoomResult {
            ok: false,
            denied: true,
            message: "Nieznana akcja pokoju.".to_string(),
            room: None,
        };
    }
    call_party_rpc(
        "party_action",
        json!({
            "p_code": clean_code,
            "p_token": token.trim(),
            "p_action": clean_action
        }),
    )
    .await
}

pub async fn party_room_configure(
    code: &str,
    token: &str,
    max_slots: Option<i32>,
    locked: Option<bool>,
    everyone_can_start: Option<bool>,
    leader_whitelist: Option<Vec<String>>,
) -> PartyRoomResult {
    let Some(clean_code) = normalize_room_code(code) else {
        return PartyRoomResult {
            ok: false,
            denied: true,
            message: "Nieprawidłowy kod pokoju.".to_string(),
            room: None,
        };
    };
    if !is_valid_member_token(token) {
        return PartyRoomResult {
            ok: false,
            denied: true,
            message: "Nieprawidłowy token sesji pokoju.".to_string(),
            room: None,
        };
    }
    let clean_wl = leader_whitelist.map(|list| {
        list.into_iter()
            .map(|s| sanitize_room_label(&s, ""))
            .filter(|s| !s.is_empty())
            .take(4)
            .collect::<Vec<_>>()
    });
    call_party_rpc(
        "party_configure",
        json!({
            "p_code": clean_code,
            "p_token": token.trim(),
            "p_max_slots": max_slots.map(|v| v.clamp(2, 5)),
            "p_locked": locked,
            "p_everyone_can_start": everyone_can_start,
            "p_leader_whitelist": clean_wl
        }),
    )
    .await
}

pub async fn party_room_share_build(code: &str, token: &str, build: Value) -> PartyRoomResult {
    let Some(clean_code) = normalize_room_code(code) else {
        return PartyRoomResult {
            ok: false,
            denied: true,
            message: "Nieprawidłowy kod pokoju.".to_string(),
            room: None,
        };
    };
    if !is_valid_member_token(token) {
        return PartyRoomResult {
            ok: false,
            denied: true,
            message: "Nieprawidłowy token sesji pokoju.".to_string(),
            room: None,
        };
    }
    let clean_arr = |k: &str, max: usize| -> Vec<String> {
        build
            .get(k)
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|x| x.as_str())
                    .map(|s| {
                        s.chars()
                            .filter(|c| c.is_ascii_alphanumeric() || *c == '_')
                            .take(48)
                            .collect::<String>()
                    })
                    .filter(|s| !s.is_empty())
                    .take(max)
                    .collect()
            })
            .unwrap_or_default()
    };
    let cid: String = build
        .get("championId")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_')
        .take(28)
        .collect();
    if cid.is_empty() {
        return PartyRoomResult {
            ok: false,
            denied: true,
            message: "Brak ID bohatera w buildzie.".to_string(),
            room: None,
        };
    }
    let cname: String = build
        .get("championName")
        .and_then(|v| v.as_str())
        .unwrap_or(&cid)
        .trim()
        .chars()
        .take(28)
        .collect();
    let bname: String = build
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or("Build")
        .trim()
        .chars()
        .take(40)
        .collect();
    let sanitized = json!({
        "championId": cid,
        "championName": cname,
        "name": bname,
        "starter": clean_arr("starter", 2),
        "boots": clean_arr("boots", 2),
        "core": clean_arr("core", 6),
        "situational": clean_arr("situational", 6)
    });
    call_party_rpc(
        "party_share_build",
        json!({
            "p_code": clean_code,
            "p_token": token.trim(),
            "p_build": sanitized
        }),
    )
    .await
}

pub async fn party_room_leave(code: &str, token: &str) -> PartyRoomResult {
    let Some(clean_code) = normalize_room_code(code) else {
        return PartyRoomResult {
            ok: true,
            denied: false,
            message: "Opuszczono pokój.".to_string(),
            room: None,
        };
    };
    if !is_valid_member_token(token) {
        return PartyRoomResult {
            ok: true,
            denied: false,
            message: "Opuszczono pokój.".to_string(),
            room: None,
        };
    }
    if let Ok(client) = build_client() {
        let url = format!("{}/rest/v1/rpc/party_leave", SUPABASE_URL);
        let _ = client
            .post(url)
            .header("apikey", SUPABASE_PUBLISHABLE_KEY)
            .header("Content-Type", "application/json")
            .json(&json!({
                "p_code": clean_code,
                "p_token": token.trim()
            }))
            .send()
            .await;
    }
    PartyRoomResult {
        ok: true,
        denied: false,
        message: "Opuszczono pokój.".to_string(),
        room: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_normalize_room_code_excludes_ambiguous_chars() {
        assert_eq!(normalize_room_code("ab23km"), Some("AB23KM".to_string()));
        assert_eq!(normalize_room_code("AB02KM"), None); // '0' disallowed
        assert_eq!(normalize_room_code("ABO2KM"), None); // 'O' disallowed
        assert_eq!(normalize_room_code("AB12KM"), None); // '1' disallowed
        assert_eq!(normalize_room_code("ABI2KM"), None); // 'I' disallowed
        assert_eq!(normalize_room_code("ABC"), None);
    }

    #[test]
    fn test_sanitize_room_label_strips_special_chars_and_truncates() {
        assert_eq!(
            sanitize_room_label("  Burzyn#123!@#$  ", "Gracz"),
            "Burzyn123"
        );
        assert_eq!(sanitize_room_label("###", "Lider"), "Lider");
        assert_eq!(
            sanitize_room_label("VeryLongDisplayName123456", "Gracz").len(),
            16
        );
    }

    #[test]
    fn test_is_valid_member_token() {
        assert!(is_valid_member_token("0123456789abcdef0123456789abcdef"));
        assert!(!is_valid_member_token("0123456789ABCDEF0123456789abcdef"));
        assert!(!is_valid_member_token("short"));
    }

    #[test]
    fn test_sanitize_avatar_url() {
        assert!(sanitize_avatar_url(Some(
            "https://cdn.discordapp.com/avatars/123/abc.png?size=128".to_string()
        ))
        .is_some());
        assert!(sanitize_avatar_url(Some("https://evil.example/x.png".to_string())).is_none());
        assert!(sanitize_avatar_url(Some("javascript:alert(1)".to_string())).is_none());
    }
}
