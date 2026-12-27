//! Zero-PII opt-in community meta stats for ChaosHub ARAM: Mayhem backed by Supabase Postgres RPC.
//! Sends ONLY anonymous gameplay aggregates (patch, champion, win, K/D/A, up to 6 unique items & 6 unique augments).
//! NEVER sends IP, Riot ID, PUUID, Discord ID, or any machine identifier.

use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashSet;
use std::time::Duration;

pub const SUPABASE_URL: &str = "https://fucvcmjnzeytesuhbsqy.supabase.co";
pub const SUPABASE_PUBLISHABLE_KEY: &str = "sb_publishable_oB4-rX-cMis3zZJGt4XL0g_V8kdOqxH";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchStatsSubmission {
    pub patch: String,
    pub champion_id: String,
    pub win: bool,
    pub kills: i32,
    pub deaths: i32,
    pub assists: i32,
    pub items: Vec<i32>,
    pub augments: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommunityAugmentStat {
    pub augment_id: String,
    pub picks: i64,
    pub wins: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommunityChampionStat {
    pub champion_id: String,
    pub games: i64,
    pub wins: i64,
    pub sum_k: i64,
    pub sum_d: i64,
    pub sum_a: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommunityItemStat {
    pub item_id: i32,
    pub picks: i64,
    pub wins: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommunityMetaSnapshot {
    pub ok: bool,
    pub patch: String,
    pub total_games: i64,
    pub augments: Vec<CommunityAugmentStat>,
    pub champions: Vec<CommunityChampionStat>,
    pub items: Vec<CommunityItemStat>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TelemetrySubmitResult {
    pub ok: bool,
    pub message: String,
}

/// Normalize patch string (e.g. "16.24.1" or "26.24") into strict "major.minor" format.
pub fn normalize_patch_major_minor(raw: &str) -> Option<String> {
    let mut parts = raw
        .trim()
        .split('.')
        .filter_map(|p| p.parse::<u32>().ok());
    match (parts.next(), parts.next()) {
        (Some(maj), Some(min)) if maj > 0 && maj <= 99 && min <= 99 => {
            Some(format!("{}.{}", maj, min))
        }
        _ => None,
    }
}

fn sanitize_items(items: &[i32]) -> Vec<i32> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for &id in items {
        if (1000..=999_999).contains(&id) && id != 2052 && seen.insert(id) {
            out.push(id);
            if out.len() >= 6 {
                break;
            }
        }
    }
    out
}

fn sanitize_augments(augments: &[String]) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for raw in augments {
        let clean = raw.trim().to_ascii_lowercase();
        let valid = clean.len() >= 2
            && clean.len() <= 48
            && clean
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_');
        if valid && seen.insert(clean.clone()) {
            out.push(clean);
            if out.len() >= 6 {
                break;
            }
        }
    }
    out
}

fn sanitize_champion_id(raw: &str) -> Option<String> {
    let clean = raw.trim();
    if !clean.is_empty()
        && clean.len() <= 32
        && clean
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_')
    {
        Some(clean.to_string())
    } else {
        None
    }
}

fn build_supabase_client() -> Result<Client, String> {
    Client::builder()
        .user_agent(format!("ChaosHub/{}", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(4))
        .timeout(Duration::from_secs(6))
        .build()
        .map_err(|e| format!("Błąd klienta HTTPS Supabase: {}", e))
}

/// Submit one anonymous match record to Supabase via validated `public.submit_match_stats` RPC.
/// Never retries on 4xx validation errors. Uses ONLY the `apikey` header with the modern publishable key.
pub async fn submit_anonymous_match(sub: MatchStatsSubmission) -> TelemetrySubmitResult {
    let Some(champ_id) = sanitize_champion_id(&sub.champion_id) else {
        return TelemetrySubmitResult {
            ok: false,
            message: "Nieprawidłowe ID bohatera".to_string(),
        };
    };
    let Some(patch) = normalize_patch_major_minor(&sub.patch) else {
        return TelemetrySubmitResult {
            ok: false,
            message: "Nieprawidłowy numer patcha".to_string(),
        };
    };
    let items = sanitize_items(&sub.items);
    let augments = sanitize_augments(&sub.augments);

    let client = match build_supabase_client() {
        Ok(c) => c,
        Err(e) => return TelemetrySubmitResult { ok: false, message: e },
    };

    let payload = json!({
        "p_patch": patch,
        "p_champion_id": champ_id,
        "p_win": sub.win,
        "p_kills": sub.kills.clamp(0, 80),
        "p_deaths": sub.deaths.clamp(0, 80),
        "p_assists": sub.assists.clamp(0, 80),
        "p_items": items,
        "p_augments": augments
    });

    let url = format!("{}/rest/v1/rpc/submit_match_stats", SUPABASE_URL);
    match client
        .post(&url)
        .header("apikey", SUPABASE_PUBLISHABLE_KEY)
        .header("Content-Type", "application/json")
        .header("Prefer", "return=minimal")
        .json(&payload)
        .send()
        .await
    {
        Ok(resp) if resp.status().is_success() => TelemetrySubmitResult {
            ok: true,
            message: "Wysłano anonimowe statystyki meczu (Supabase)".to_string(),
        },
        Ok(resp) => TelemetrySubmitResult {
            ok: false,
            message: format!("Supabase zwrócił HTTP {}", resp.status().as_u16()),
        },
        Err(e) => TelemetrySubmitResult {
            ok: false,
            message: format!("Brak połączenia z Supabase: {}", e),
        },
    }
}

/// Fetch live aggregated community meta stats (augments, champions, items) for the current patch.
pub async fn fetch_community_meta(patch_raw: &str) -> CommunityMetaSnapshot {
    let patch = normalize_patch_major_minor(patch_raw).unwrap_or_else(|| "16.24".to_string());
    let client = match build_supabase_client() {
        Ok(c) => c,
        Err(e) => {
            return CommunityMetaSnapshot {
                ok: false,
                patch,
                total_games: 0,
                augments: Vec::new(),
                champions: Vec::new(),
                items: Vec::new(),
                message: e,
            };
        }
    };

    let aug_url = format!(
        "{}/rest/v1/augment_stats?patch=eq.{}&select=augment_id,picks,wins&order=picks.desc&limit=300",
        SUPABASE_URL, patch
    );
    let champ_url = format!(
        "{}/rest/v1/champion_stats?patch=eq.{}&select=champion_id,games,wins,sum_k,sum_d,sum_a&order=games.desc&limit=200",
        SUPABASE_URL, patch
    );
    let item_url = format!(
        "{}/rest/v1/item_stats?patch=eq.{}&select=item_id,picks,wins&order=picks.desc&limit=250",
        SUPABASE_URL, patch
    );

    let aug_res = client.get(&aug_url).header("apikey", SUPABASE_PUBLISHABLE_KEY).send().await;
    let champ_res = client.get(&champ_url).header("apikey", SUPABASE_PUBLISHABLE_KEY).send().await;
    let item_res = client.get(&item_url).header("apikey", SUPABASE_PUBLISHABLE_KEY).send().await;

    let mut augments: Vec<CommunityAugmentStat> = Vec::new();
    let mut champions: Vec<CommunityChampionStat> = Vec::new();
    let mut items: Vec<CommunityItemStat> = Vec::new();
    let mut ok_count = 0u8;

    if let Ok(r) = aug_res {
        if r.status().is_success() {
            if let Ok(rows) = r.json::<Vec<serde_json::Value>>().await {
                ok_count += 1;
                for row in rows {
                    if let Some(id) = row.get("augment_id").and_then(|v| v.as_str()) {
                        augments.push(CommunityAugmentStat {
                            augment_id: id.to_string(),
                            picks: row.get("picks").and_then(|v| v.as_i64()).unwrap_or(0),
                            wins: row.get("wins").and_then(|v| v.as_i64()).unwrap_or(0),
                        });
                    }
                }
            }
        }
    }

    if let Ok(r) = champ_res {
        if r.status().is_success() {
            if let Ok(rows) = r.json::<Vec<serde_json::Value>>().await {
                ok_count += 1;
                for row in rows {
                    if let Some(id) = row.get("champion_id").and_then(|v| v.as_str()) {
                        champions.push(CommunityChampionStat {
                            champion_id: id.to_string(),
                            games: row.get("games").and_then(|v| v.as_i64()).unwrap_or(0),
                            wins: row.get("wins").and_then(|v| v.as_i64()).unwrap_or(0),
                            sum_k: row.get("sum_k").and_then(|v| v.as_i64()).unwrap_or(0),
                            sum_d: row.get("sum_d").and_then(|v| v.as_i64()).unwrap_or(0),
                            sum_a: row.get("sum_a").and_then(|v| v.as_i64()).unwrap_or(0),
                        });
                    }
                }
            }
        }
    }

    if let Ok(r) = item_res {
        if r.status().is_success() {
            if let Ok(rows) = r.json::<Vec<serde_json::Value>>().await {
                ok_count += 1;
                for row in rows {
                    if let Some(id) = row.get("item_id").and_then(|v| v.as_i64()) {
                        items.push(CommunityItemStat {
                            item_id: id as i32,
                            picks: row.get("picks").and_then(|v| v.as_i64()).unwrap_or(0),
                            wins: row.get("wins").and_then(|v| v.as_i64()).unwrap_or(0),
                        });
                    }
                }
            }
        }
    }

    let all_ok = ok_count == 3;
    let total_games: i64 = champions.iter().map(|c| c.games).sum();

    CommunityMetaSnapshot {
        ok: all_ok,
        patch: patch.clone(),
        total_games,
        augments,
        champions,
        items,
        message: if all_ok {
            format!("Zsynchronizowano statystyki społeczności ChaosHub (patch {}, {} gier)", patch, total_games)
        } else {
            "Nie udało się w pełni pobrać danych meta z Supabase".to_string()
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_normalize_patch_and_sanitizers() {
        assert_eq!(normalize_patch_major_minor("16.24.1"), Some("16.24".to_string()));
        assert_eq!(normalize_patch_major_minor("26.24"), Some("26.24".to_string()));
        assert_eq!(normalize_patch_major_minor("invalid"), None);
        assert_eq!(sanitize_items(&[3031, 2052, 3031, 500, 3006]), vec![3031, 3006]);
        assert_eq!(
            sanitize_augments(&["Jeweled_Gauntlet".to_string(), "bad!id".to_string(), "jeweled_gauntlet".to_string()]),
            vec!["jeweled_gauntlet".to_string()]
        );
        assert_eq!(sanitize_champion_id("MissFortune"), Some("MissFortune".to_string()));
        assert_eq!(sanitize_champion_id("bad champ!"), None);
    }
}
