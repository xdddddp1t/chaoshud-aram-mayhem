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
    #[serde(default)]
    pub discord_id: Option<String>,
    #[serde(default = "default_free_rank")]
    pub rank: String,
    #[serde(default)]
    pub is_dev: bool,
    #[serde(default)]
    pub last_seen: Option<String>,
}

fn default_free_rank() -> String {
    "free".to_string()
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
    #[serde(default = "default_free_rank")]
    pub my_rank: String,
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
                Ok(mut snap) => {
                    snap.members = dedupe_party_members(snap.members);
                    PartyRoomResult {
                        ok: true,
                        denied: false,
                        message: "OK".to_string(),
                        room: Some(snap),
                    }
                }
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

pub fn sanitize_discord_id(raw: Option<String>) -> Option<String> {
    let s = raw?.trim().to_string();
    if (15..=22).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_digit()) {
        Some(s)
    } else {
        None
    }
}

fn norm_member_key(raw: Option<&str>) -> Option<String> {
    let cleaned: String = raw?
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_lowercase())
        .collect();
    if cleaned.is_empty() {
        None
    } else {
        Some(cleaned)
    }
}

fn member_priority_beats(candidate: &PartyRoomMember, existing: &PartyRoomMember) -> bool {
    if candidate.is_self != existing.is_self {
        return candidate.is_self;
    }
    match (&candidate.last_seen, &existing.last_seen) {
        (Some(a), Some(b)) if a != b => a > b,
        (Some(_), None) => true,
        (None, Some(_)) => false,
        _ => candidate.slot > existing.slot,
    }
}

/// Hard deduplication of shared room members at the source:
/// Priority: discord_id -> normalized riot_name -> normalized label (excluding generic fallbacks).
/// Security: NEVER grants `is_dev` locally from `discord_id` — trusts ONLY server-verified `is_dev` / `rank == "dev"`.
pub fn dedupe_party_members(members: Vec<PartyRoomMember>) -> Vec<PartyRoomMember> {
    let mut out: Vec<PartyRoomMember> = Vec::with_capacity(members.len());
    for mut m in members {
        m.discord_id = sanitize_discord_id(m.discord_id);
        m.is_dev = m.is_dev || m.rank.eq_ignore_ascii_case("dev");

        let m_did = m.discord_id.as_deref();
        let m_riot = norm_member_key(m.riot_name.as_deref());
        let m_lbl = norm_member_key(Some(m.label.as_str()))
            .filter(|k| k != "gracz" && k != "lider");

        let dup_idx = out.iter().position(|e| {
            let e_did = e.discord_id.as_deref();
            if let (Some(a), Some(b)) = (m_did, e_did) {
                if a == b {
                    return true;
                }
            }
            let e_riot = norm_member_key(e.riot_name.as_deref());
            if let (Some(a), Some(b)) = (m_riot.as_deref(), e_riot.as_deref()) {
                if a == b {
                    return true;
                }
            }
            let e_lbl = norm_member_key(Some(e.label.as_str()))
                .filter(|k| k != "gracz" && k != "lider");
            if let (Some(a), Some(b)) = (m_lbl.as_deref(), e_lbl.as_deref()) {
                if a == b {
                    return true;
                }
            }
            false
        });

        if let Some(idx) = dup_idx {
            let existing = &out[idx];
            if member_priority_beats(&m, existing) {
                m.is_leader = m.is_leader || existing.is_leader;
                m.is_dev = m.is_dev || existing.is_dev;
                if m.discord_id.is_none() {
                    m.discord_id = existing.discord_id.clone();
                }
                if m.avatar_url.is_none() {
                    m.avatar_url = existing.avatar_url.clone();
                }
                if m.bg_skin_id.is_none() {
                    m.bg_skin_id = existing.bg_skin_id;
                }
                out[idx] = m;
            } else {
                out[idx].is_leader = out[idx].is_leader || m.is_leader;
                out[idx].is_dev = out[idx].is_dev || m.is_dev;
                if out[idx].discord_id.is_none() {
                    out[idx].discord_id = m.discord_id;
                }
                if out[idx].avatar_url.is_none() {
                    out[idx].avatar_url = m.avatar_url;
                }
                if out[idx].bg_skin_id.is_none() {
                    out[idx].bg_skin_id = m.bg_skin_id;
                }
            }
        } else {
            out.push(m);
        }
    }
    out.sort_by_key(|m| m.slot);
    out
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
    discord_id: Option<String>,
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
    let _ = discord_id;
    let session_token = crate::rank_session::load_rank_session();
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
            "p_bg_skin_id": clean_bg,
            "p_discord_id": Value::Null,
            "p_session_token": session_token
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
    discord_id: Option<String>,
) -> PartyRoomResult {
    let clean_label = sanitize_room_label(label, "Lider");
    let clean_avatar = sanitize_avatar_url(avatar_url);
    let clean_riot = riot_name
        .map(|r| sanitize_room_label(&r, ""))
        .filter(|s| !s.is_empty());
    let clean_bg = sanitize_bg_skin_id(bg_skin_id);
    let _ = discord_id;
    let session_token = crate::rank_session::load_rank_session();
    let slots = max_slots.clamp(2, 5);
    call_party_rpc(
        "party_create",
        json!({
            "p_label": clean_label,
            "p_max_slots": slots,
            "p_everyone_can_start": everyone_can_start,
            "p_avatar_url": clean_avatar,
            "p_riot_name": clean_riot,
            "p_bg_skin_id": clean_bg,
            "p_discord_id": Value::Null,
            "p_session_token": session_token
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
    discord_id: Option<String>,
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
    let _ = discord_id;
    let session_token = crate::rank_session::load_rank_session();
    call_party_rpc(
        "party_join",
        json!({
            "p_code": clean_code,
            "p_label": clean_label,
            "p_avatar_url": clean_avatar,
            "p_riot_name": clean_riot,
            "p_bg_skin_id": clean_bg,
            "p_discord_id": Value::Null,
            "p_session_token": session_token
        }),
    )
    .await
}

#[allow(clippy::too_many_arguments)]
pub async fn party_room_poll(
    code: &str,
    token: &str,
    ready: Option<bool>,
    label: Option<String>,
    avatar_url: Option<String>,
    riot_name: Option<String>,
    bg_skin_id: Option<i64>,
    discord_id: Option<String>,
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
    let _ = discord_id;
    let session_token = crate::rank_session::load_rank_session();
    call_party_rpc(
        "party_poll",
        json!({
            "p_code": clean_code,
            "p_token": token.trim(),
            "p_ready": ready,
            "p_label": clean_label,
            "p_avatar_url": clean_avatar,
            "p_riot_name": clean_riot,
            "p_bg_skin_id": clean_bg,
            "p_discord_id": Value::Null,
            "p_session_token": session_token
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

    const TEST_DEV_DISCORD_ID: &str = "852669917454139482";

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

    #[test]
    fn test_sanitize_discord_id() {
        assert_eq!(
            sanitize_discord_id(Some(" 852669917454139482 ".to_string())),
            Some("852669917454139482".to_string())
        );
        assert_eq!(sanitize_discord_id(Some("abc123".to_string())), None);
        assert_eq!(sanitize_discord_id(Some("12345".to_string())), None);
    }

    #[test]
    fn test_dedupe_party_members_does_not_spoof_dev_from_discord_id() {
        let members = vec![
            PartyRoomMember {
                slot: 1,
                label: "Zbychu".to_string(),
                ready: true,
                is_leader: true,
                is_self: false,
                can_start: true,
                avatar_url: None,
                riot_name: Some("Zbychu".to_string()),
                bg_skin_id: None,
                discord_id: Some("111111111111111111".to_string()),
                rank: "free".to_string(),
                is_dev: false,
                last_seen: Some("2026-12-28T23:30:00Z".to_string()),
            },
            PartyRoomMember {
                slot: 2,
                label: "Spoofer".to_string(),
                ready: false,
                is_leader: false,
                is_self: false,
                can_start: true,
                avatar_url: None,
                riot_name: Some("Spoofer".to_string()),
                bg_skin_id: None,
                discord_id: Some(TEST_DEV_DISCORD_ID.to_string()),
                rank: "free".to_string(),
                is_dev: false,
                last_seen: Some("2026-12-28T23:28:00Z".to_string()),
            },
            PartyRoomMember {
                slot: 3,
                label: "VerifiedDev".to_string(),
                ready: true,
                is_leader: false,
                is_self: true,
                can_start: true,
                avatar_url: Some("https://cdn.discordapp.com/avatars/1/a.png".to_string()),
                riot_name: Some("VerifiedDev".to_string()),
                bg_skin_id: None,
                discord_id: Some(TEST_DEV_DISCORD_ID.to_string()),
                rank: "dev".to_string(),
                is_dev: true,
                last_seen: Some("2026-12-28T23:35:00Z".to_string()),
            },
        ];
        // Test unverified Spoofer alone first: MUST NOT become is_dev!
        let spoof_only = dedupe_party_members(vec![members[1].clone()]);
        assert!(!spoof_only[0].is_dev);

        let deduped = dedupe_party_members(members);
        assert_eq!(deduped.len(), 2);
        let dev = deduped.iter().find(|m| m.label == "VerifiedDev").unwrap();
        assert!(dev.is_self);
        assert!(dev.is_dev);
        assert_eq!(dev.slot, 3);
        let zbychu = deduped.iter().find(|m| m.label == "Zbychu").unwrap();
        assert!(!zbychu.is_dev);
    }
}
