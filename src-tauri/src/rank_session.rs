//! Server-verified Discord rank session storage using native Windows DPAPI.
//! The 256-bit `x-rank-session` token is NEVER stored in `localStorage` or plaintext `config.json`;
//! it lives encrypted at rest in `%APPDATA%\MayhemOverlay\rank_session.dpapi`.

use crate::favorites::get_app_data_dir;
use crate::telemetry::{SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::fs;
use std::path::PathBuf;
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifiedRankInfo {
    pub ok: bool,
    pub rank: String,
    pub discord_id: Option<String>,
    pub message: String,
}

pub fn get_rank_session_file_path() -> PathBuf {
    get_app_data_dir().join("rank_session.dpapi")
}

pub fn is_valid_rank_session_token(raw: &str) -> bool {
    let t = raw.trim();
    t.len() == 64 && t.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

#[cfg(windows)]
pub fn dpapi_protect(plaintext: &[u8]) -> Result<Vec<u8>, String> {
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{
        CryptProtectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    if plaintext.is_empty() {
        return Err("Puste dane do zaszyfrowania.".to_string());
    }
    let in_blob = CRYPT_INTEGER_BLOB {
        cbData: u32::try_from(plaintext.len()).map_err(|_| "Dane zbyt duże.".to_string())?,
        pbData: plaintext.as_ptr() as *mut u8,
    };
    let mut out_blob = CRYPT_INTEGER_BLOB::default();
    let res = unsafe {
        CryptProtectData(
            &in_blob,
            PCWSTR::null(),
            None,
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut out_blob,
        )
    };
    res.map_err(|e| format!("Błąd szyfrowania DPAPI: {}", e))?;
    let protected = unsafe {
        let slice = std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize);
        let vec = slice.to_vec();
        let _ = LocalFree(Some(HLOCAL(out_blob.pbData.cast())));
        vec
    };
    Ok(protected)
}

#[cfg(windows)]
pub fn dpapi_unprotect(ciphertext: &[u8]) -> Result<Vec<u8>, String> {
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{
        CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    if ciphertext.is_empty() {
        return Err("Puste dane zaszyfrowane.".to_string());
    }
    let in_blob = CRYPT_INTEGER_BLOB {
        cbData: u32::try_from(ciphertext.len()).map_err(|_| "Dane zbyt duże.".to_string())?,
        pbData: ciphertext.as_ptr() as *mut u8,
    };
    let mut out_blob = CRYPT_INTEGER_BLOB::default();
    let res = unsafe {
        CryptUnprotectData(
            &in_blob,
            None,
            None,
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut out_blob,
        )
    };
    res.map_err(|e| format!("Błąd odszyfrowania DPAPI: {}", e))?;
    let plain = unsafe {
        let slice = std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize);
        let vec = slice.to_vec();
        let _ = LocalFree(Some(HLOCAL(out_blob.pbData.cast())));
        vec
    };
    Ok(plain)
}

#[cfg(not(windows))]
pub fn dpapi_protect(_plaintext: &[u8]) -> Result<Vec<u8>, String> {
    Err("DPAPI wymaga systemu Windows.".to_string())
}

#[cfg(not(windows))]
pub fn dpapi_unprotect(_ciphertext: &[u8]) -> Result<Vec<u8>, String> {
    Err("DPAPI wymaga systemu Windows.".to_string())
}

pub fn save_rank_session(token: &str) -> Result<(), String> {
    let clean = token.trim().to_ascii_lowercase();
    if !is_valid_rank_session_token(&clean) {
        return Err("Nieprawidłowy format tokenu sesji rang.".to_string());
    }
    let blob = dpapi_protect(clean.as_bytes())?;
    let path = get_rank_session_file_path();
    fs::write(&path, blob).map_err(|e| format!("Nie udało się zapisać sesji DPAPI: {}", e))
}

pub fn load_rank_session() -> Option<String> {
    let path = get_rank_session_file_path();
    let blob = fs::read(&path).ok()?;
    let plain = dpapi_unprotect(&blob).ok()?;
    let s = String::from_utf8(plain).ok()?.trim().to_ascii_lowercase();
    if is_valid_rank_session_token(&s) {
        Some(s)
    } else {
        None
    }
}

pub fn clear_rank_session() {
    let path = get_rank_session_file_path();
    let _ = fs::remove_file(path);
}

fn build_client() -> Result<Client, String> {
    Client::builder()
        .user_agent(format!("ChaosHub/{}", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(5))
        .timeout(Duration::from_secs(8))
        .build()
        .map_err(|e| format!("Błąd HTTPS: {}", e))
}

fn ranks_endpoint() -> String {
    format!("{}/functions/v1/ranks", SUPABASE_URL)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RanksLoginResponse {
    session: Option<String>,
    rank: Option<String>,
    discord_id: Option<String>,
    error: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RanksMeResponse {
    rank: Option<String>,
    discord_id: Option<String>,
    error: Option<String>,
}

pub fn normalize_rank(raw: Option<&str>) -> String {
    match raw.unwrap_or("free").trim().to_ascii_lowercase().as_str() {
        "dev" => "dev".to_string(),
        "premium" => "premium".to_string(),
        "premium_promo" => "premium_promo".to_string(),
        _ => "free".to_string(),
    }
}

/// Exchange a Discord OAuth2 access token (which never leaves Rust!) for a 256-bit
/// ChaosHub rank session encrypted with Windows DPAPI.
pub async fn exchange_discord_token_for_rank_session(
    access_token: &str,
) -> VerifiedRankInfo {
    let client = match build_client() {
        Ok(c) => c,
        Err(msg) => {
            return VerifiedRankInfo {
                ok: false,
                rank: "free".to_string(),
                discord_id: None,
                message: msg,
            }
        }
    };

    let res = client
        .post(ranks_endpoint())
        .header("apikey", SUPABASE_PUBLISHABLE_KEY)
        .header("Content-Type", "application/json")
        .json(&json!({
            "action": "login",
            "accessToken": access_token
        }))
        .send()
        .await;

    match res {
        Ok(resp) if resp.status().is_success() => {
            match resp.json::<RanksLoginResponse>().await {
                Ok(parsed) => {
                    let Some(sess) = parsed.session.as_deref() else {
                        return VerifiedRankInfo {
                            ok: false,
                            rank: "free".to_string(),
                            discord_id: None,
                            message: parsed
                                .error
                                .unwrap_or_else(|| "Brak sesji w odpowiedzi serwera rang.".to_string()),
                        };
                    };
                    if let Err(e) = save_rank_session(sess) {
                        return VerifiedRankInfo {
                            ok: false,
                            rank: "free".to_string(),
                            discord_id: None,
                            message: e,
                        };
                    }
                    VerifiedRankInfo {
                        ok: true,
                        rank: normalize_rank(parsed.rank.as_deref()),
                        discord_id: parsed.discord_id,
                        message: "Zweryfikowano sesję rang.".to_string(),
                    }
                }
                Err(e) => VerifiedRankInfo {
                    ok: false,
                    rank: "free".to_string(),
                    discord_id: None,
                    message: format!("Błąd odczytu odpowiedzi rang: {}", e),
                },
            }
        }
        Ok(resp) => VerifiedRankInfo {
            ok: false,
            rank: "free".to_string(),
            discord_id: None,
            message: format!("Serwer rang odrzucił logowanie (HTTP {}).", resp.status().as_u16()),
        },
        Err(_) => VerifiedRankInfo {
            ok: false,
            rank: "free".to_string(),
            discord_id: None,
            message: "Brak połączenia z serwerem rang.".to_string(),
        },
    }
}

pub async fn fetch_verified_rank() -> VerifiedRankInfo {
    let Some(token) = load_rank_session() else {
        return VerifiedRankInfo {
            ok: false,
            rank: "free".to_string(),
            discord_id: None,
            message: "Brak aktywnej sesji rang.".to_string(),
        };
    };
    let client = match build_client() {
        Ok(c) => c,
        Err(msg) => {
            return VerifiedRankInfo {
                ok: false,
                rank: "free".to_string(),
                discord_id: None,
                message: msg,
            }
        }
    };
    let res = client
        .post(ranks_endpoint())
        .header("apikey", SUPABASE_PUBLISHABLE_KEY)
        .header("x-rank-session", token)
        .header("Content-Type", "application/json")
        .json(&json!({ "action": "me" }))
        .send()
        .await;

    match res {
        Ok(resp) if resp.status().is_success() => match resp.json::<RanksMeResponse>().await {
            Ok(parsed) => VerifiedRankInfo {
                ok: true,
                rank: normalize_rank(parsed.rank.as_deref()),
                discord_id: parsed.discord_id,
                message: parsed.error.unwrap_or_else(|| "OK".to_string()),
            },
            Err(e) => VerifiedRankInfo {
                ok: false,
                rank: "free".to_string(),
                discord_id: None,
                message: format!("Błąd odczytu rangi: {}", e),
            },
        },
        Ok(resp) if resp.status().as_u16() == 401 => {
            clear_rank_session();
            VerifiedRankInfo {
                ok: false,
                rank: "free".to_string(),
                discord_id: None,
                message: "Sesja rang wygasła — zaloguj się ponownie przez Discord.".to_string(),
            }
        }
        Ok(resp) => VerifiedRankInfo {
            ok: false,
            rank: "free".to_string(),
            discord_id: None,
            message: format!("Błąd serwera rang (HTTP {}).", resp.status().as_u16()),
        },
        Err(_) => VerifiedRankInfo {
            ok: false,
            rank: "free".to_string(),
            discord_id: None,
            message: "Brak połączenia z serwerem rang.".to_string(),
        },
    }
}

pub async fn logout_rank_session() -> VerifiedRankInfo {
    if let Some(token) = load_rank_session() {
        if let Ok(client) = build_client() {
            let _ = client
                .post(ranks_endpoint())
                .header("apikey", SUPABASE_PUBLISHABLE_KEY)
                .header("x-rank-session", token)
                .header("Content-Type", "application/json")
                .json(&json!({ "action": "logout" }))
                .send()
                .await;
        }
    }
    clear_rank_session();
    VerifiedRankInfo {
        ok: true,
        rank: "free".to_string(),
        discord_id: None,
        message: "Wylogowano sesję rang.".to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_validate_session_token_format() {
        let valid = "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90";
        assert!(is_valid_rank_session_token(valid));
        assert!(!is_valid_rank_session_token("too_short"));
        assert!(!is_valid_rank_session_token(&valid.to_uppercase()));
        assert!(!is_valid_rank_session_token("zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz"));
    }

    #[cfg(windows)]
    #[test]
    fn test_dpapi_roundtrip_and_tamper_rejected() {
        let secret = b"0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        let encrypted = dpapi_protect(secret).expect("dpapi_protect should succeed on Windows");
        assert_ne!(encrypted.as_slice(), secret);
        assert!(
            !String::from_utf8_lossy(&encrypted).contains("0123456789abcdef"),
            "DPAPI ciphertext must never contain plaintext token"
        );
        let decrypted = dpapi_unprotect(&encrypted).expect("dpapi_unprotect should recover plaintext");
        assert_eq!(decrypted.as_slice(), secret);

        // Flip a byte in the ciphertext and verify DPAPI rejects tampering.
        let mut tampered = encrypted.clone();
        let last = tampered.len() - 1;
        tampered[last] ^= 0xFF;
        assert!(dpapi_unprotect(&tampered).is_err());
    }
}
