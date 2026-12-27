use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::process::Command;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use windows::Win32::Foundation::{LocalFree, HLOCAL};
use windows::Win32::Security::Cryptography::{
    BCryptGenRandom, CryptProtectData, CryptUnprotectData, BCRYPT_USE_SYSTEM_PREFERRED_RNG,
    CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
};

const RIOT_AUTHORIZE_URL: &str = "https://auth.riotgames.com/authorize";
const RIOT_TOKEN_URL: &str = "https://auth.riotgames.com/token";

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct RsoSessionStatus {
    pub connected: bool,
    pub client_id: String,
    pub redirect_port: u16,
    pub riot_id: String,
    pub puuid: String,
    pub region: String,
    pub scopes: Vec<String>,
    pub expires_at: i64,
    pub connected_at: i64,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct StoredRsoSession {
    client_id: String,
    redirect_port: u16,
    riot_id: String,
    puuid: String,
    region: String,
    scopes: Vec<String>,
    access_token: String,
    refresh_token: String,
    expires_at: i64,
    connected_at: i64,
}

fn rso_session_path() -> PathBuf {
    let base = std::env::var("APPDATA")
        .or_else(|_| std::env::var("USERPROFILE"))
        .unwrap_or_else(|_| ".".to_string());
    let dir = PathBuf::from(base).join("MayhemOverlay");
    let _ = fs::create_dir_all(&dir);
    dir.join("rso_session.dat")
}

fn dpapi_protect(plain: &[u8]) -> Result<Vec<u8>, String> {
    let input = CRYPT_INTEGER_BLOB {
        cbData: plain.len() as u32,
        pbData: plain.as_ptr() as *mut u8,
    };
    let mut output = CRYPT_INTEGER_BLOB::default();
    let ok = unsafe {
        CryptProtectData(
            &input,
            windows::core::PCWSTR::null(),
            None,
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output,
        )
    };
    if ok.is_err() || output.pbData.is_null() {
        return Err("Nie udało się zaszyfrować sesji RSO (Windows DPAPI).".to_string());
    }
    let encrypted = unsafe {
        let slice = std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(output.pbData as *mut _)));
        slice
    };
    Ok(encrypted)
}

fn dpapi_unprotect(cipher: &[u8]) -> Result<Vec<u8>, String> {
    let input = CRYPT_INTEGER_BLOB {
        cbData: cipher.len() as u32,
        pbData: cipher.as_ptr() as *mut u8,
    };
    let mut output = CRYPT_INTEGER_BLOB::default();
    let ok = unsafe {
        CryptUnprotectData(
            &input,
            None,
            None,
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output,
        )
    };
    if ok.is_err() || output.pbData.is_null() {
        return Err("Nie udało się odszyfrować sesji RSO (Windows DPAPI).".to_string());
    }
    let plain = unsafe {
        let slice = std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(output.pbData as *mut _)));
        slice
    };
    Ok(plain)
}

fn now_unix_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn random_url_safe_token(num_bytes: usize) -> Result<String, String> {
    let mut buf = vec![0u8; num_bytes];
    let status = unsafe { BCryptGenRandom(None, &mut buf, BCRYPT_USE_SYSTEM_PREFERRED_RNG) };
    if status.is_err() {
        return Err("Nie udało się wygenerować losowego tokenu kryptograficznego PKCE.".to_string());
    }
    Ok(URL_SAFE_NO_PAD.encode(&buf))
}

fn pkce_s256_challenge(verifier: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(verifier.as_bytes());
    URL_SAFE_NO_PAD.encode(hasher.finalize())
}

fn url_encode_component(s: &str) -> String {
    let mut out = String::with_capacity(s.len() * 2);
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char);
            }
            _ => {
                out.push_str(&format!("%{:02X}", b));
            }
        }
    }
    out
}

fn url_decode_component(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(h1), Some(h2)) = (
                (bytes[i + 1] as char).to_digit(16),
                (bytes[i + 2] as char).to_digit(16),
            ) {
                out.push(((h1 << 4) | h2) as u8);
                i += 3;
                continue;
            }
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn parse_query_params(query: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for pair in query.split('&') {
        if pair.is_empty() {
            continue;
        }
        if let Some((k, v)) = pair.split_once('=') {
            map.insert(url_decode_component(k), url_decode_component(v));
        }
    }
    map
}

fn open_url_in_default_browser(url: &str) -> Result<(), String> {
    let parsed = reqwest::Url::parse(url).map_err(|_| "Nieprawidłowy adres URL.".to_string())?;
    if parsed.scheme() != "https" {
        return Err("Dozwolone są wyłącznie bezpieczne adresy HTTPS.".to_string());
    }
    Command::new("rundll32")
        .args(["url.dll,FileProtocolHandler", url])
        .spawn()
        .map_err(|e| format!("Nie udało się otworzyć przeglądarki: {}", e))?;
    Ok(())
}

pub fn open_allowed_external_url(url: &str) -> Result<bool, String> {
    let parsed = reqwest::Url::parse(url).map_err(|_| "Nieprawidłowy URL.".to_string())?;
    if parsed.scheme() != "https" {
        return Err("Dozwolone są wyłącznie adresy HTTPS.".to_string());
    }
    let host = parsed.host_str().unwrap_or("").to_ascii_lowercase();
    let allowed = matches!(
        host.as_str(),
        "developer.riotgames.com"
            | "account.riotgames.com"
            | "auth.riotgames.com"
            | "playaram.gg"
            | "github.com"
    );
    if !allowed {
        return Err(format!("Niedozwolona domena zewnętrzna: {}", host));
    }
    open_url_in_default_browser(url)?;
    Ok(true)
}

pub fn load_rso_status() -> RsoSessionStatus {
    let path = rso_session_path();
    let cipher = match fs::read(&path) {
        Ok(b) => b,
        Err(_) => {
            return RsoSessionStatus {
                connected: false,
                redirect_port: 47821,
                message: "Nie połączono przez przeglądarkę (RSO).".to_string(),
                ..Default::default()
            };
        }
    };
    let plain = match dpapi_unprotect(&cipher) {
        Ok(p) => p,
        Err(_) => {
            return RsoSessionStatus {
                connected: false,
                redirect_port: 47821,
                message: "Zaszyfrowana sesja RSO jest nieczytelna — połącz ponownie.".to_string(),
                ..Default::default()
            };
        }
    };
    match serde_json::from_slice::<StoredRsoSession>(&plain) {
        Ok(s) => {
            let now = now_unix_secs();
            let active = !s.access_token.is_empty() && s.expires_at > now;
            RsoSessionStatus {
                connected: active,
                client_id: s.client_id,
                redirect_port: if s.redirect_port >= 1024 {
                    s.redirect_port
                } else {
                    47821
                },
                riot_id: s.riot_id,
                puuid: s.puuid,
                region: s.region,
                scopes: s.scopes,
                expires_at: s.expires_at,
                connected_at: s.connected_at,
                message: if active {
                    "Połączono z kontem Riot (RSO OAuth 2.0, tokeny zaszyfrowane DPAPI).".to_string()
                } else {
                    "Sesja RSO wygasła — kliknij ponownie, aby odnowić zgodę w przeglądarce.".to_string()
                },
            }
        }
        Err(_) => RsoSessionStatus {
            connected: false,
            redirect_port: 47821,
            message: "Sesja RSO jest nieczytelna — połącz ponownie.".to_string(),
            ..Default::default()
        },
    }
}

pub fn disconnect_rso_session() -> RsoSessionStatus {
    let path = rso_session_path();
    let _ = fs::remove_file(&path);
    // Clean up any legacy plaintext file if one ever existed
    if let Some(parent) = path.parent() {
        let _ = fs::remove_file(parent.join("rso_session.json"));
    }
    RsoSessionStatus {
        connected: false,
        redirect_port: 47821,
        message: "Rozłączono konto Riot (RSO) i usunięto zaszyfrowane tokeny lokalne.".to_string(),
        ..Default::default()
    }
}

fn regional_account_host(region: &str) -> &'static str {
    match region.to_ascii_lowercase().as_str() {
        "na" | "na1" | "br" | "br1" | "la1" | "la2" | "lan" | "las" | "oce" | "oc1" => {
            "americas.api.riotgames.com"
        }
        "kr" | "jp" | "jp1" => "asia.api.riotgames.com",
        _ => "europe.api.riotgames.com",
    }
}

fn decode_jwt_subject(id_token: &str) -> Option<(String, String)> {
    let mut parts = id_token.split('.');
    let _hdr = parts.next()?;
    let payload_b64 = parts.next()?;
    let bytes = URL_SAFE_NO_PAD.decode(payload_b64).ok()?;
    let v: Value = serde_json::from_slice(&bytes).ok()?;
    let sub = v.get("sub").and_then(|x| x.as_str()).unwrap_or("").to_string();
    let cpid = v.get("cpid").and_then(|x| x.as_str()).unwrap_or("").to_string();
    if sub.is_empty() && cpid.is_empty() {
        None
    } else {
        Some((sub, cpid))
    }
}

fn callback_html(ok: bool, title: &str, subtitle: &str) -> String {
    let accent = if ok { "#34d399" } else { "#f87171" };
    let body = format!(
        "<!doctype html><html lang=\"pl\"><head><meta charset=\"utf-8\"/><title>ChaosHUD — Riot Sign-On</title>\
         <style>body{{margin:0;min-height:100vh;display:grid;place-items:center;background:#0e0f13;color:#f4f4f6;\
         font-family:-apple-system,Segoe UI,sans-serif}}.card{{max-width:440px;padding:28px 32px;border-radius:16px;\
         background:#16181f;border:1px solid rgba(255,255,255,.12);text-align:center;box-shadow:0 20px 60px rgba(0,0,0,.6)}}\
         .dot{{width:14px;height:14px;border-radius:50%;background:{accent};display:inline-block;margin-bottom:12px}}\
         h1{{font-size:18px;margin:0 0 8px}}p{{font-size:13.5px;color:#a1a1aa;margin:0;line-height:1.5}}</style></head>\
         <body><div class=\"card\"><span class=\"dot\"></span><h1>{title}</h1><p>{subtitle}</p></div></body></html>"
    );
    format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        body.len(),
        body
    )
}

pub async fn run_rso_browser_login(
    client_id: String,
    redirect_port: u16,
    region: String,
) -> RsoSessionStatus {
    let cid = client_id.trim().to_string();
    if cid.is_empty()
        || cid.len() > 128
        || !cid
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
    {
        return RsoSessionStatus {
            connected: false,
            redirect_port,
            message: "Podaj prawidłowy Riot RSO Client ID z Riot Developer Portal.".to_string(),
            ..Default::default()
        };
    }

    let port = if redirect_port >= 1024 {
        redirect_port
    } else {
        47821
    };
    let redirect_uri = format!("http://127.0.0.1:{}/callback", port);

    let verifier = match random_url_safe_token(32) {
        Ok(v) => v,
        Err(e) => {
            return RsoSessionStatus {
                connected: false,
                client_id: cid,
                redirect_port: port,
                message: e,
                ..Default::default()
            };
        }
    };
    let state_nonce = match random_url_safe_token(24) {
        Ok(s) => s,
        Err(e) => {
            return RsoSessionStatus {
                connected: false,
                client_id: cid,
                redirect_port: port,
                message: e,
                ..Default::default()
            };
        }
    };
    let challenge = pkce_s256_challenge(&verifier);

    let listener = match TcpListener::bind(("127.0.0.1", port)).await {
        Ok(l) => l,
        Err(e) => {
            return RsoSessionStatus {
                connected: false,
                client_id: cid,
                redirect_port: port,
                message: format!(
                    "Port lokalny {} jest zajęty ({}). Wybierz inny port callbacku.",
                    port, e
                ),
                ..Default::default()
            };
        }
    };

    let auth_url = format!(
        "{}?client_id={}&redirect_uri={}&response_type=code&scope=openid%20offline_access&code_challenge={}&code_challenge_method=S256&state={}",
        RIOT_AUTHORIZE_URL,
        url_encode_component(&cid),
        url_encode_component(&redirect_uri),
        url_encode_component(&challenge),
        url_encode_component(&state_nonce),
    );

    if let Err(e) = open_url_in_default_browser(&auth_url) {
        return RsoSessionStatus {
            connected: false,
            client_id: cid,
            redirect_port: port,
            message: e,
            ..Default::default()
        };
    }

    // Wait up to 180 seconds for the browser redirect to http://127.0.0.1:{port}/callback
    let callback_result = tokio::time::timeout(Duration::from_secs(180), async {
        loop {
            let (mut stream, _) = listener
                .accept()
                .await
                .map_err(|e| format!("Błąd odbioru callbacku OAuth: {}", e))?;

            // Read HTTP headers reliably in a loop until \r\n\r\n (handles fragmented TCP reads, capped at 8 KB)
            let mut req_bytes = Vec::with_capacity(1024);
            let mut tmp = [0u8; 1024];
            let read_ok = tokio::time::timeout(Duration::from_secs(5), async {
                loop {
                    let n = stream.read(&mut tmp).await?;
                    if n == 0 {
                        break;
                    }
                    req_bytes.extend_from_slice(&tmp[..n]);
                    if req_bytes.windows(4).any(|w| w == b"\r\n\r\n") || req_bytes.len() >= 8192 {
                        break;
                    }
                }
                Ok::<(), std::io::Error>(())
            })
            .await;

            if read_ok.is_err() || req_bytes.is_empty() {
                continue;
            }

            let req = String::from_utf8_lossy(&req_bytes);
            let first_line = req.lines().next().unwrap_or("");
            let path = first_line.split_whitespace().nth(1).unwrap_or("/");

            if !path.starts_with("/callback") {
                let not_found =
                    "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
                let _ = stream.write_all(not_found.as_bytes()).await;
                continue;
            }

            let query = path.split_once('?').map(|(_, q)| q).unwrap_or("");
            let params = parse_query_params(query);

            // Validate CSRF `state` BEFORE inspecting `error` or `code` so unauthenticated local requests cannot abort login!
            let ret_state = params.get("state").cloned().unwrap_or_default();
            if ret_state != state_nonce {
                let resp = callback_html(
                    false,
                    "Nieprawidłowy parametr bezpieczeństwa (state)",
                    "Zignorowano nieautoryzowane żądanie. Dokończ logowanie w karcie Riot.",
                );
                let _ = stream.write_all(resp.as_bytes()).await;
                continue;
            }

            if let Some(err_code) = params.get("error") {
                let desc = params
                    .get("error_description")
                    .cloned()
                    .unwrap_or_else(|| err_code.clone());
                let resp = callback_html(
                    false,
                    "Autoryzacja Riot została anulowana",
                    "Możesz zamknąć tę kartę i wrócić do ChaosHUD.",
                );
                let _ = stream.write_all(resp.as_bytes()).await;
                return Err(format!("Riot OAuth zwrócił błąd: {}", desc));
            }

            let code = params.get("code").cloned().unwrap_or_default();
            if code.is_empty() {
                let resp = callback_html(
                    false,
                    "Brak kodu autoryzacji Riot",
                    "Spróbuj zalogować się ponownie w ChaosHUD.",
                );
                let _ = stream.write_all(resp.as_bytes()).await;
                return Err("Callback OAuth nie zawierał parametru `code`.".to_string());
            }

            let resp = callback_html(
                true,
                "Połączono konto Riot z ChaosHUD!",
                "Uprawnienia zostały nadane. Możesz teraz zamknąć tę kartę przeglądarki.",
            );
            let _ = stream.write_all(resp.as_bytes()).await;
            return Ok(code);
        }
    })
    .await;

    let auth_code = match callback_result {
        Ok(Ok(code)) => code,
        Ok(Err(e)) => {
            return RsoSessionStatus {
                connected: false,
                client_id: cid,
                redirect_port: port,
                message: e,
                ..Default::default()
            };
        }
        Err(_) => {
            return RsoSessionStatus {
                connected: false,
                client_id: cid,
                redirect_port: port,
                message: "Przekroczono czas logowania w przeglądarce (180 s).".to_string(),
                ..Default::default()
            };
        }
    };

    // Strict TLS-verified HTTPS client for official Riot auth & account endpoints (NEVER skips cert checks!)
    let https_client = match reqwest::Client::builder()
        .https_only(true)
        .timeout(Duration::from_secs(12))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return RsoSessionStatus {
                connected: false,
                client_id: cid,
                redirect_port: port,
                message: format!("Nie udało się utworzyć klienta HTTPS: {}", e),
                ..Default::default()
            };
        }
    };

    let form_body = [
        ("grant_type", "authorization_code"),
        ("code", auth_code.as_str()),
        ("redirect_uri", redirect_uri.as_str()),
        ("client_id", cid.as_str()),
        ("code_verifier", verifier.as_str()),
    ];

    let token_res = match https_client
        .post(RIOT_TOKEN_URL)
        .form(&form_body)
        .send()
        .await
    {
        Ok(r) => r,
        Err(e) => {
            return RsoSessionStatus {
                connected: false,
                client_id: cid,
                redirect_port: port,
                message: format!("Błąd połączenia z auth.riotgames.com: {}", e),
                ..Default::default()
            };
        }
    };

    let token_status = token_res.status();
    let token_json: Value = token_res.json().await.unwrap_or(Value::Null);
    if !token_status.is_success() {
        let err_msg = token_json
            .get("error_description")
            .or_else(|| token_json.get("error"))
            .and_then(|v| v.as_str())
            .unwrap_or("Odrzucono wymianę kodu OAuth");
        return RsoSessionStatus {
            connected: false,
            client_id: cid,
            redirect_port: port,
            message: format!("Błąd tokenu Riot (HTTP {}): {}", token_status.as_u16(), err_msg),
            ..Default::default()
        };
    }

    let access_token = token_json
        .get("access_token")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let refresh_token = token_json
        .get("refresh_token")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let id_token = token_json
        .get("id_token")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let expires_in = token_json
        .get("expires_in")
        .and_then(|v| v.as_i64())
        .unwrap_or(600);
    let scopes: Vec<String> = token_json
        .get("scope")
        .and_then(|v| v.as_str())
        .unwrap_or("openid offline_access")
        .split_whitespace()
        .map(|s| s.to_string())
        .collect();

    if access_token.is_empty() {
        return RsoSessionStatus {
            connected: false,
            client_id: cid,
            redirect_port: port,
            message: "Riot nie zwrócił tokenu dostępu (access_token).".to_string(),
            ..Default::default()
        };
    }

    let mut riot_id = String::new();
    let mut puuid = String::new();
    let mut detected_region = region.trim().to_ascii_lowercase();
    if detected_region.is_empty() {
        detected_region = "eune".to_string();
    }

    // Try Riot's official /riot/account/v1/accounts/me endpoint with the Bearer access token
    let host = regional_account_host(&detected_region);
    let me_url = format!("https://{}/riot/account/v1/accounts/me", host);
    if let Ok(me_res) = https_client
        .get(&me_url)
        .bearer_auth(&access_token)
        .send()
        .await
    {
        if me_res.status().is_success() {
            if let Ok(v) = me_res.json::<Value>().await {
                let gn = v.get("gameName").and_then(|x| x.as_str()).unwrap_or("");
                let tl = v.get("tagLine").and_then(|x| x.as_str()).unwrap_or("");
                if !gn.is_empty() {
                    riot_id = if tl.is_empty() {
                        gn.to_string()
                    } else {
                        format!("{}#{}", gn, tl)
                    };
                }
                if let Some(p) = v.get("puuid").and_then(|x| x.as_str()) {
                    puuid = p.to_string();
                }
            }
        }
    }

    if let Some((sub, cpid)) = decode_jwt_subject(id_token) {
        if puuid.is_empty() && !sub.is_empty() {
            puuid = sub;
        }
        if !cpid.is_empty() {
            detected_region = cpid.to_ascii_lowercase();
        }
    }
    if riot_id.is_empty() {
        riot_id = "Połączone konto Riot (RSO)".to_string();
    }

    let now = now_unix_secs();
    let stored = StoredRsoSession {
        client_id: cid.clone(),
        redirect_port: port,
        riot_id: riot_id.clone(),
        puuid: puuid.clone(),
        region: detected_region.clone(),
        scopes: scopes.clone(),
        access_token,
        refresh_token,
        expires_at: now + expires_in,
        connected_at: now,
    };

    if let Ok(serialized) = serde_json::to_vec(&stored) {
        if let Ok(encrypted) = dpapi_protect(&serialized) {
            let _ = fs::write(rso_session_path(), encrypted);
        }
    }

    RsoSessionStatus {
        connected: true,
        client_id: cid,
        redirect_port: port,
        riot_id,
        puuid,
        region: detected_region,
        scopes,
        expires_at: now + expires_in,
        connected_at: now,
        message: "Połączono konto Riot przez przeglądarkę (RSO OAuth 2.0)!".to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pkce_s256_matches_rfc7636_vector() {
        // RFC 7636 Appendix B test vector
        let verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
        let expected = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
        assert_eq!(pkce_s256_challenge(verifier), expected);
    }

    #[test]
    fn query_parser_decodes_oauth_callback() {
        let m = parse_query_params("code=abc%2B123&state=xyz_99&error_description=access+denied");
        assert_eq!(m.get("code").map(String::as_str), Some("abc+123"));
        assert_eq!(m.get("state").map(String::as_str), Some("xyz_99"));
        assert_eq!(
            m.get("error_description").map(String::as_str),
            Some("access denied")
        );
    }

    #[test]
    fn external_url_allowlist_blocks_unknown_or_http() {
        assert!(open_allowed_external_url("http://developer.riotgames.com/").is_err());
        assert!(open_allowed_external_url("https://evil.example.com/phish").is_err());
    }

    #[test]
    fn dpapi_roundtrip_encrypts_and_decrypts_session() {
        let secret = b"{\"access_token\":\"test-secret-token\"}";
        let cipher = dpapi_protect(secret).expect("dpapi protect");
        assert_ne!(cipher.as_slice(), secret);
        let plain = dpapi_unprotect(&cipher).expect("dpapi unprotect");
        assert_eq!(plain.as_slice(), secret);
    }
}
