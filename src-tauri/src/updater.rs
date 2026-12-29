use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::fs;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::Command;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgressEvent {
    pub phase: String, // "download" | "verify" | "stage" | "restart" | "error"
    pub received: u64,
    pub total: u64,
    pub pct: u8,
    pub message: String,
}

fn emit_progress(app: &AppHandle, phase: &str, received: u64, total: u64, pct: u8, msg: &str) {
    let _ = app.emit(
        "updater:progress",
        UpdateProgressEvent {
            phase: phase.to_string(),
            received,
            total,
            pct,
            message: msg.to_string(),
        },
    );
}

pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
const GITHUB_REPO: &str = "xdddddp1t/chaoshud-aram-mayhem";

#[derive(Debug, Clone)]
pub struct CachedUpdateAsset {
    pub version: String,
    pub asset_url: String,
    pub expected_sha256: Option<String>,
}

#[derive(Default)]
pub struct UpdaterState {
    pub cached: Mutex<Option<CachedUpdateAsset>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub ok: bool,
    pub current_version: String,
    pub latest_version: Option<String>,
    pub update_available: bool,
    pub has_verified_checksum: bool,
    pub release_url: Option<String>,
    pub release_notes: String,
    pub published_at: Option<String>,
    pub asset_size_bytes: Option<u64>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInstallResult {
    pub ok: bool,
    pub restarting: bool,
    pub message: String,
}

const EXPECTED_ASSET_NAME: &str = "ChaosHub.exe";
const LEGACY_ASSET_NAME: &str = "mayhem-overlay.exe";

fn is_allowed_github_url(raw: &str) -> bool {
    let Ok(parsed) = reqwest::Url::parse(raw) else {
        return false;
    };
    if parsed.scheme() != "https" {
        return false;
    }
    matches!(
        parsed.host_str().map(|h| h.to_ascii_lowercase()).as_deref(),
        Some("api.github.com")
            | Some("github.com")
            | Some("objects.githubusercontent.com")
            | Some("release-assets.githubusercontent.com")
            | Some("github-releases.githubusercontent.com")
    )
}

/// Separate standard-TLS HTTPS client strictly for public GitHub API/Release downloads.
/// NEVER sets `danger_accept_invalid_certs(true)` and validates every redirect hop against the GitHub host allowlist.
fn build_public_https_client(timeout_secs: u64) -> Result<Client, String> {
    let policy = reqwest::redirect::Policy::custom(|attempt| {
        if attempt.previous().len() >= 5 {
            attempt.error("Too many redirects")
        } else if !is_allowed_github_url(attempt.url().as_str()) {
            attempt.error("Blocked redirect to untrusted host")
        } else {
            attempt.follow()
        }
    });
    Client::builder()
        .user_agent(format!("ChaosHub/{}", APP_VERSION))
        .redirect(policy)
        .connect_timeout(Duration::from_secs(8))
        .timeout(Duration::from_secs(timeout_secs))
        .build()
        .map_err(|e| format!("Nie udało się utworzyć klienta HTTPS: {}", e))
}

/// Full SemVer 2.0 comparable rank: `(major, minor, patch, is_stable, pre_num)`.
/// Ensures `0.33.0 < 0.34.0-beta.1 < 0.34.0-beta.2 < 0.34.0`!
pub type SemverRank = (u32, u32, u32, bool, u32);

pub fn parse_semver(raw: &str) -> Option<(u32, u32, u32)> {
    let clean = raw.trim().trim_start_matches(['v', 'V']);
    let core = clean.split(['-', '+']).next()?;
    let mut parts = core.split('.');
    let major: u32 = parts.next()?.parse().ok()?;
    let minor: u32 = parts.next()?.parse().ok()?;
    let patch: u32 = parts.next().and_then(|s| s.parse().ok()).unwrap_or(0);
    Some((major, minor, patch))
}

pub fn parse_semver_rank(raw: &str) -> Option<SemverRank> {
    let clean = raw.trim().trim_start_matches(['v', 'V']);
    let without_build = clean.split('+').next()?;
    let (core, pre_opt) = match without_build.split_once('-') {
        Some((c, p)) => (c, Some(p)),
        None => (without_build, None),
    };
    let (major, minor, patch) = parse_semver(core)?;
    match pre_opt {
        None => Some((major, minor, patch, true, 0)),
        Some(pre) => {
            // Extract numeric trailer (e.g. "beta.2" -> 2, "rc.1" -> 1, "alpha" -> 0)
            let pre_num = pre
                .rsplit(['.', '-', '_'])
                .find_map(|tok| tok.parse::<u32>().ok())
                .unwrap_or(0);
            Some((major, minor, patch, false, pre_num))
        }
    }
}

/// Legacy bridge: older 3.x / 1.x releases map to (0, 3, 9, true, 0) so 0.4.0+ is recognized as newer.
pub fn effective_local_version(raw: &str) -> SemverRank {
    match parse_semver_rank(raw) {
        Some((0, mi, pa, st, pn)) => (0, mi, pa, st, pn),
        Some((3, _, _, _, _)) | Some((1, _, _, _, _)) => (0, 3, 9, true, 0),
        Some(other) => other,
        None => (0, 0, 0, true, 0),
    }
}

/// Only accepts `v0.x.y` (major == 0) release tags (including `-beta.N` prereleases)
/// so legacy `v3.7` / `v3.8` / `v3.9` tags are never treated as newer!
pub fn parse_release_tag_v0(tag: &str) -> Option<SemverRank> {
    let v = parse_semver_rank(tag)?;
    if v.0 == 0 {
        Some(v)
    } else {
        None
    }
}

pub fn is_release_newer(local_raw: &str, remote_tag: &str) -> bool {
    let local = effective_local_version(local_raw);
    match parse_release_tag_v0(remote_tag) {
        Some(remote) => remote > local,
        None => false,
    }
}

fn parse_github_sha256_digest(digest: &str) -> Option<String> {
    let hex = digest.trim().strip_prefix("sha256:")?.trim().to_ascii_lowercase();
    if hex.len() == 64 && hex.chars().all(|c| c.is_ascii_hexdigit()) {
        Some(hex)
    } else {
        None
    }
}

fn parse_sha256sums_line(contents: &str, filename: &str) -> Option<String> {
    let target_low = filename.to_ascii_lowercase();
    for line in contents.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        let hash = parts.next()?.trim().to_ascii_lowercase();
        let rest = parts.next()?.trim_start_matches('*').to_ascii_lowercase();
        if rest.is_empty() {
            continue;
        }
        let basename = rest.rsplit(['/', '\\']).next().unwrap_or("");
        if hash.len() == 64
            && hash.chars().all(|c| c.is_ascii_hexdigit())
            && basename == target_low
        {
            return Some(hash);
        }
    }
    None
}

fn is_match_busy_phase(phase: &str) -> bool {
    matches!(
        phase,
        "champ_select" | "game_start" | "loading" | "in_game" | "reconnect"
    )
}

fn extract_tag_from_release_url(url: &str) -> Option<String> {
    let (_, tail) = url.split_once("/releases/tag/")?;
    let tag = tail.split(['?', '#', '/']).next()?.trim();
    if tag.is_empty() {
        None
    } else {
        Some(tag.to_string())
    }
}

/// Rate-limit-free fallback when `api.github.com` returns HTTP 403 / 429 (60 req/hr unauthenticated limit).
/// Resolves `https://github.com/{repo}/releases/latest` -> `/releases/tag/vX.Y.Z` and verifies `SHA256SUMS`
/// directly over `github.com/releases/download/...` (not subject to REST API rate limits!).
async fn check_update_via_web_redirect(
    client: &Client,
    state: &UpdaterState,
) -> Option<UpdateCheckResult> {
    let latest_url = format!("https://github.com/{}/releases/latest", GITHUB_REPO);
    let resp = client.head(&latest_url).send().await.ok()?;
    let final_url = resp.url().as_str().to_string();
    let tag_name = extract_tag_from_release_url(&final_url)?;
    parse_release_tag_v0(&tag_name)?;

    let clean_latest = tag_name.trim_start_matches(['v', 'V']).to_string();
    let update_available = is_release_newer(APP_VERSION, &tag_name);
    let asset_url = format!(
        "https://github.com/{}/releases/download/{}/{}",
        GITHUB_REPO, tag_name, EXPECTED_ASSET_NAME
    );
    let sums_url = format!(
        "https://github.com/{}/releases/download/{}/SHA256SUMS",
        GITHUB_REPO, tag_name
    );

    let mut expected_sha256: Option<String> = None;
    let mut asset_size_bytes: Option<u64> = None;

    if update_available && is_allowed_github_url(&sums_url) && is_allowed_github_url(&asset_url) {
        if let Ok(sr) = client.get(&sums_url).send().await {
            if sr.status().is_success() {
                if let Ok(text) = sr.text().await {
                    expected_sha256 = parse_sha256sums_line(&text, EXPECTED_ASSET_NAME);
                }
            }
        }
        if let Ok(hr) = client.head(&asset_url).send().await {
            if hr.status().is_success() {
                asset_size_bytes = hr.content_length();
            }
        }
        if let Ok(mut guard) = state.cached.lock() {
            *guard = Some(CachedUpdateAsset {
                version: clean_latest.clone(),
                asset_url,
                expected_sha256: expected_sha256.clone(),
            });
        }
    }

    let has_verified_checksum = expected_sha256.is_some();
    let message = if update_available {
        if has_verified_checksum {
            format!(
                "Dostępna nowa wersja v{} (zweryfikowano SHA-256 · tryb bez limitu API)!",
                clean_latest
            )
        } else {
            format!(
                "Dostępna v{}, ale brak manifestu SHA-256 — pobierz z GitHuba.",
                clean_latest
            )
        }
    } else {
        format!("ChaosHub v{} jest aktualny.", APP_VERSION)
    };

    Some(UpdateCheckResult {
        ok: true,
        current_version: APP_VERSION.to_string(),
        latest_version: Some(clean_latest),
        update_available,
        has_verified_checksum,
        release_url: Some(final_url),
        release_notes: format!(
            "## ChaosHub v{}\n\nSprawdzono bezpośrednio przez GitHub Releases (omijając limit zapytań API 403). Kliknij **Zainstaluj**, aby pobrać zweryfikowaną aktualizację.",
            tag_name.trim_start_matches(['v', 'V'])
        ),
        published_at: None,
        asset_size_bytes,
        message,
    })
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReleaseHistoryEntry {
    pub tag: String,
    pub version: String,
    pub prerelease: bool,
    pub published_at: Option<String>,
    pub release_url: String,
    pub asset_size_bytes: Option<u64>,
    pub has_exe: bool,
    pub is_current: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReleaseHistoryResult {
    pub ok: bool,
    pub current_version: String,
    pub releases: Vec<ReleaseHistoryEntry>,
    pub message: String,
}

pub async fn check_for_github_update(
    state: &UpdaterState,
    include_prereleases: bool,
) -> UpdateCheckResult {
    let client = match build_public_https_client(12) {
        Ok(c) => c,
        Err(e) => {
            return UpdateCheckResult {
                ok: false,
                current_version: APP_VERSION.to_string(),
                latest_version: None,
                update_available: false,
                has_verified_checksum: false,
                release_url: None,
                release_notes: String::new(),
                published_at: None,
                asset_size_bytes: None,
                message: e,
            };
        }
    };

    let url = format!("https://api.github.com/repos/{}/releases?per_page=10", GITHUB_REPO);
    let resp = match client
        .get(&url)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
    {
        Ok(r) => r,
        Err(e) => {
            if let Some(fb) = check_update_via_web_redirect(&client, state).await {
                return fb;
            }
            return UpdateCheckResult {
                ok: false,
                current_version: APP_VERSION.to_string(),
                latest_version: None,
                update_available: false,
                has_verified_checksum: false,
                release_url: None,
                release_notes: String::new(),
                published_at: None,
                asset_size_bytes: None,
                message: format!("Nie można połączyć z GitHubem: {}", e),
            };
        }
    };

    if !resp.status().is_success() {
        let code = resp.status().as_u16();
        // Automatically bypass GitHub REST API rate-limit (HTTP 403 / 429) using web redirect!
        if let Some(fb) = check_update_via_web_redirect(&client, state).await {
            return fb;
        }
        return UpdateCheckResult {
            ok: false,
            current_version: APP_VERSION.to_string(),
            latest_version: None,
            update_available: false,
            has_verified_checksum: false,
            release_url: Some(format!("https://github.com/{}/releases/latest", GITHUB_REPO)),
            release_notes: String::new(),
            published_at: None,
            asset_size_bytes: None,
            message: format!("GitHub API zwrócił HTTP {} (limit zapytań — spróbuj ponownie za chwilę).", code),
        };
    }

    let releases: Vec<Value> = match resp.json().await {
        Ok(v) => v,
        Err(e) => {
            return UpdateCheckResult {
                ok: false,
                current_version: APP_VERSION.to_string(),
                latest_version: None,
                update_available: false,
                has_verified_checksum: false,
                release_url: None,
                release_notes: String::new(),
                published_at: None,
                asset_size_bytes: None,
                message: format!("Błąd parsowania odpowiedzi GitHub: {}", e),
            };
        }
    };

    // Pick the highest published non-draft `v0.x.y` release (strictly non-prerelease unless Dev Beta channel is ON!)
    let best = releases
        .into_iter()
        .filter(|r| {
            let is_draft = r.get("draft").and_then(|v| v.as_bool()).unwrap_or(true);
            let is_pre = r.get("prerelease").and_then(|v| v.as_bool()).unwrap_or(true);
            !is_draft && (include_prereleases || !is_pre)
        })
        .filter_map(|r| {
            let tag = r.get("tag_name").and_then(|v| v.as_str())?.to_string();
            let parsed = parse_release_tag_v0(&tag)?;
            Some((parsed, tag, r))
        })
        .max_by_key(|(ver, _, _)| *ver);

    let Some((_, tag_name, rel)) = best else {
        return UpdateCheckResult {
            ok: true,
            current_version: APP_VERSION.to_string(),
            latest_version: Some(APP_VERSION.to_string()),
            update_available: false,
            has_verified_checksum: false,
            release_url: Some(format!("https://github.com/{}/releases", GITHUB_REPO)),
            release_notes: String::new(),
            published_at: None,
            asset_size_bytes: None,
            message: format!("Masz najnowszą wersję (v{}).", APP_VERSION),
        };
    };

    let clean_latest = tag_name.trim_start_matches(['v', 'V']).to_string();
    let update_available = is_release_newer(APP_VERSION, &tag_name);
    let release_url = rel
        .get("html_url")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let published_at = rel
        .get("published_at")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let raw_body = rel.get("body").and_then(|v| v.as_str()).unwrap_or("");
    let release_notes = if raw_body.chars().count() > 2500 {
        format!("{}…", raw_body.chars().take(2500).collect::<String>())
    } else {
        raw_body.to_string()
    };

    let assets = rel
        .get("assets")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();

    let exe_candidates: Vec<&Value> = assets
        .iter()
        .filter(|a| {
            a.get("name")
                .and_then(|v| v.as_str())
                .map(|n| n.to_ascii_lowercase().ends_with(".exe"))
                .unwrap_or(false)
        })
        .collect();

    // Prefer exact `ChaosHub.exe`, then legacy `mayhem-overlay.exe` (for seamless rollbacks),
    // and fall back to a sole `.exe` asset if present
    let exe_asset = exe_candidates
        .iter()
        .copied()
        .find(|a| {
            a.get("name")
                .and_then(|v| v.as_str())
                .map(|n| n.eq_ignore_ascii_case(EXPECTED_ASSET_NAME))
                .unwrap_or(false)
        })
        .or_else(|| {
            exe_candidates.iter().copied().find(|a| {
                a.get("name")
                    .and_then(|v| v.as_str())
                    .map(|n| n.eq_ignore_ascii_case(LEGACY_ASSET_NAME))
                    .unwrap_or(false)
            })
        })
        .or_else(|| {
            if exe_candidates.len() == 1 {
                Some(exe_candidates[0])
            } else {
                None
            }
        });

    let mut expected_sha256: Option<String> = None;
    let mut asset_size_bytes: Option<u64> = None;

    if let Some(asset) = exe_asset {
        let asset_name = asset
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or(EXPECTED_ASSET_NAME)
            .to_string();
        let asset_url = asset
            .get("browser_download_url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        asset_size_bytes = asset.get("size").and_then(|v| v.as_u64());

        if is_allowed_github_url(&asset_url) {
            // 1. Primary: GitHub API automatic asset digest (`sha256:<hex>`)
            if let Some(d) = asset.get("digest").and_then(|v| v.as_str()) {
                expected_sha256 = parse_github_sha256_digest(d);
            }

            // 2. Fallback: companion SHA256SUMS asset in the same release
            if expected_sha256.is_none() {
                if let Some(sums_asset) = assets.iter().find(|a| {
                    a.get("name")
                        .and_then(|v| v.as_str())
                        .map(|n| n.eq_ignore_ascii_case("SHA256SUMS") || n.eq_ignore_ascii_case("SHA256SUMS.txt"))
                        .unwrap_or(false)
                }) {
                    if let Some(sums_url) = sums_asset.get("browser_download_url").and_then(|v| v.as_str()) {
                        if is_allowed_github_url(sums_url) {
                            if let Ok(sr) = client.get(sums_url).send().await {
                                if sr.status().is_success() {
                                    if let Ok(text) = sr.text().await {
                                        expected_sha256 = parse_sha256sums_line(&text, &asset_name);
                                    }
                                }
                            }
                        }
                    }
                }
            }

            if update_available {
                if let Ok(mut guard) = state.cached.lock() {
                    *guard = Some(CachedUpdateAsset {
                        version: clean_latest.clone(),
                        asset_url,
                        expected_sha256: expected_sha256.clone(),
                    });
                }
            }
        }
    }

    let has_verified_checksum = expected_sha256.is_some();
    let message = if update_available {
        if has_verified_checksum {
            format!("Dostępna nowa wersja v{} (zweryfikowano SHA-256)!", clean_latest)
        } else {
            format!("Dostępna v{}, ale brak manifestu SHA-256 — pobierz z GitHuba.", clean_latest)
        }
    } else {
        format!("ChaosHub v{} jest aktualny.", APP_VERSION)
    };

    UpdateCheckResult {
        ok: true,
        current_version: APP_VERSION.to_string(),
        latest_version: Some(clean_latest),
        update_available,
        has_verified_checksum,
        release_url,
        release_notes,
        published_at,
        asset_size_bytes,
        message,
    }
}

/// List recent GitHub releases for Developer Mode Rollback / Version Switcher (max 8 entries).
pub async fn list_github_releases(include_prereleases: bool) -> ReleaseHistoryResult {
    let err_res = |msg: String| ReleaseHistoryResult {
        ok: false,
        current_version: APP_VERSION.to_string(),
        releases: Vec::new(),
        message: msg,
    };
    let client = match build_public_https_client(12) {
        Ok(c) => c,
        Err(e) => return err_res(e),
    };
    let url = format!(
        "https://api.github.com/repos/{}/releases?per_page=10",
        GITHUB_REPO
    );
    let resp = match client
        .get(&url)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => r,
        Ok(r) => {
            return err_res(format!(
                "GitHub API zwrócił HTTP {} (spróbuj za chwilę).",
                r.status().as_u16()
            ))
        }
        Err(e) => return err_res(format!("Błąd połączenia z GitHubem: {}", e)),
    };
    let list: Vec<Value> = match resp.json().await {
        Ok(v) => v,
        Err(e) => return err_res(format!("Błąd parsowania listy wydań: {}", e)),
    };

    let cur_sem = effective_local_version(APP_VERSION);
    let mut entries = Vec::new();
    for rel in list {
        if rel.get("draft").and_then(|v| v.as_bool()).unwrap_or(true) {
            continue;
        }
        let pre = rel
            .get("prerelease")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        if pre && !include_prereleases {
            continue;
        }
        let Some(tag) = rel.get("tag_name").and_then(|v| v.as_str()) else {
            continue;
        };
        let Some(parsed) = parse_release_tag_v0(tag) else {
            continue;
        };
        let clean_ver = tag.trim_start_matches(['v', 'V']).to_string();
        let release_url = rel
            .get("html_url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let published_at = rel
            .get("published_at")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());
        let assets = rel
            .get("assets")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        let exe_asset = assets.iter().find(|a| {
            a.get("name")
                .and_then(|v| v.as_str())
                .map(|n| n.eq_ignore_ascii_case(EXPECTED_ASSET_NAME))
                .unwrap_or(false)
        });
        let has_exe = exe_asset.is_some();
        let asset_size_bytes = exe_asset
            .and_then(|a| a.get("size"))
            .and_then(|v| v.as_u64());
        entries.push(ReleaseHistoryEntry {
            tag: tag.to_string(),
            version: clean_ver,
            prerelease: pre,
            published_at,
            release_url,
            asset_size_bytes,
            has_exe,
            is_current: parsed == cur_sem,
        });
        if entries.len() >= 8 {
            break;
        }
    }

    ReleaseHistoryResult {
        ok: true,
        current_version: APP_VERSION.to_string(),
        message: format!("Wczytano {} ostatnich wydań z GitHuba.", entries.len()),
        releases: entries,
    }
}

/// Developer Mode Rollback / Specific Version Install — ALWAYS enforces GitHub host allowlist + SHA-256 verification!
pub async fn install_specific_github_release(
    app: &AppHandle,
    state: &UpdaterState,
    tag: &str,
    current_league_phase: &str,
    allow_in_match: bool,
    include_prereleases: bool,
) -> UpdateInstallResult {
    let clean_tag = tag.trim();
    if parse_release_tag_v0(clean_tag).is_none()
        || !clean_tag
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
    {
        return UpdateInstallResult {
            ok: false,
            restarting: false,
            message: "Nieprawidłowy tag wydania.".to_string(),
        };
    }

    let client = match build_public_https_client(15) {
        Ok(c) => c,
        Err(e) => {
            return UpdateInstallResult {
                ok: false,
                restarting: false,
                message: e,
            }
        }
    };
    let url = format!(
        "https://api.github.com/repos/{}/releases/tags/{}",
        GITHUB_REPO, clean_tag
    );
    let resp = match client
        .get(&url)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => r,
        Ok(r) => {
            return UpdateInstallResult {
                ok: false,
                restarting: false,
                message: format!(
                    "Nie znaleziono wydania {} na GitHubie (HTTP {}).",
                    clean_tag,
                    r.status().as_u16()
                ),
            }
        }
        Err(e) => {
            return UpdateInstallResult {
                ok: false,
                restarting: false,
                message: format!("Błąd pobierania metadanych wydania: {}", e),
            }
        }
    };
    let Ok(rel) = resp.json::<Value>().await else {
        return UpdateInstallResult {
            ok: false,
            restarting: false,
            message: "Nieprawidłowa odpowiedź GitHub API dla tego wydania.".to_string(),
        };
    };
    if rel.get("draft").and_then(|v| v.as_bool()).unwrap_or(true) {
        return UpdateInstallResult {
            ok: false,
            restarting: false,
            message: "Wersje robocze (draft) nie są obsługiwane.".to_string(),
        };
    }
    let is_pre = rel
        .get("prerelease")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    if is_pre && !include_prereleases {
        return UpdateInstallResult {
            ok: false,
            restarting: false,
            message: "Włącz kanał Beta, aby instalować wydania pre-release.".to_string(),
        };
    }

    let assets = rel
        .get("assets")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let Some(exe_asset) = assets.iter().find(|a| {
        a.get("name")
            .and_then(|v| v.as_str())
            .map(|n| n.eq_ignore_ascii_case(EXPECTED_ASSET_NAME))
            .unwrap_or(false)
    }) else {
        return UpdateInstallResult {
            ok: false,
            restarting: false,
            message: format!("Wydanie {} nie zawiera pliku {}.", clean_tag, EXPECTED_ASSET_NAME),
        };
    };
    let asset_url = exe_asset
        .get("browser_download_url")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if !is_allowed_github_url(&asset_url) {
        return UpdateInstallResult {
            ok: false,
            restarting: false,
            message: "Zablokowano niedozwolony adres pobierania.".to_string(),
        };
    }

    let mut expected_sha256 = exe_asset
        .get("digest")
        .and_then(|v| v.as_str())
        .and_then(parse_github_sha256_digest);
    if expected_sha256.is_none() {
        if let Some(sums_asset) = assets.iter().find(|a| {
            a.get("name")
                .and_then(|v| v.as_str())
                .map(|n| {
                    n.eq_ignore_ascii_case("SHA256SUMS")
                        || n.eq_ignore_ascii_case("SHA256SUMS.txt")
                })
                .unwrap_or(false)
        }) {
            if let Some(sums_url) = sums_asset
                .get("browser_download_url")
                .and_then(|v| v.as_str())
            {
                if is_allowed_github_url(sums_url) {
                    if let Ok(sr) = client.get(sums_url).send().await {
                        if sr.status().is_success() {
                            if let Ok(text) = sr.text().await {
                                expected_sha256 =
                                    parse_sha256sums_line(&text, EXPECTED_ASSET_NAME);
                            }
                        }
                    }
                }
            }
        }
    }

    if let Ok(mut guard) = state.cached.lock() {
        *guard = Some(CachedUpdateAsset {
            version: clean_tag.trim_start_matches(['v', 'V']).to_string(),
            asset_url,
            expected_sha256,
        });
    }

    download_and_apply_update(app, state, current_league_phase, allow_in_match).await
}

pub async fn download_and_apply_update(
    app: &AppHandle,
    state: &UpdaterState,
    current_league_phase: &str,
    allow_in_match: bool,
) -> UpdateInstallResult {
    if !allow_in_match && is_match_busy_phase(current_league_phase) {
        return UpdateInstallResult {
            ok: false,
            restarting: false,
            message: "Aktualizacja w trakcie meczu jest zablokowana — włącz „Pozwalaj na aktualizacje w trakcie meczu” lub zaktualizuj po grze!".to_string(),
        };
    }

    let cached = state.cached.lock().ok().and_then(|g| g.clone());
    let Some(asset) = cached else {
        return UpdateInstallResult {
            ok: false,
            restarting: false,
            message: "Najpierw sprawdź dostępność aktualizacji.".to_string(),
        };
    };

    let Some(expected_hash) = asset.expected_sha256 else {
        return UpdateInstallResult {
            ok: false,
            restarting: false,
            message: "Brak sumy kontrolnej SHA-256 dla tego wydania — zaktualizuj ręcznie ze strony GitHub.".to_string(),
        };
    };

    let current_exe = match std::env::current_exe() {
        Ok(p) => p,
        Err(e) => {
            return UpdateInstallResult {
                ok: false,
                restarting: false,
                message: format!("Nie można ustalić ścieżki obecnego .exe: {}", e),
            };
        }
    };

    let client = match build_public_https_client(180) {
        Ok(c) => c,
        Err(e) => {
            return UpdateInstallResult {
                ok: false,
                restarting: false,
                message: e,
            };
        }
    };

    if !is_allowed_github_url(&asset.asset_url) {
        return UpdateInstallResult {
            ok: false,
            restarting: false,
            message: "Zablokowano nieprawidłowy adres URL aktualizacji.".to_string(),
        };
    }

    emit_progress(app, "download", 0, 0, 4, &format!("Łączenie z GitHub Release v{}...", asset.version));

    let mut resp = match client.get(&asset.asset_url).send().await {
        Ok(r) if r.status().is_success() => r,
        Ok(r) => {
            let msg = format!("Pobieranie aktualizacji nie powiodło się (HTTP {})", r.status().as_u16());
            emit_progress(app, "error", 0, 0, 0, &msg);
            return UpdateInstallResult {
                ok: false,
                restarting: false,
                message: msg,
            };
        }
        Err(e) => {
            let msg = format!("Błąd pobierania aktualizacji: {}", e);
            emit_progress(app, "error", 0, 0, 0, &msg);
            return UpdateInstallResult {
                ok: false,
                restarting: false,
                message: msg,
            };
        }
    };

    let total_size = resp.content_length().unwrap_or(0);
    let mut bytes: Vec<u8> = if total_size > 0 && total_size < 64_000_000 {
        Vec::with_capacity(total_size as usize)
    } else {
        Vec::new()
    };
    let mut last_emit = Instant::now();
    loop {
        match resp.chunk().await {
            Ok(Some(chunk)) => {
                bytes.extend_from_slice(&chunk);
                if last_emit.elapsed() >= Duration::from_millis(120) {
                    let pct = if total_size > 0 {
                        ((bytes.len() as f64 / total_size as f64) * 76.0).round().clamp(5.0, 80.0) as u8
                    } else {
                        40
                    };
                    emit_progress(
                        app,
                        "download",
                        bytes.len() as u64,
                        total_size,
                        pct,
                        &format!(
                            "Pobieranie ChaosHub v{} ({:.2} MB{})...",
                            asset.version,
                            bytes.len() as f64 / 1_048_576.0,
                            if total_size > 0 {
                                format!(" / {:.2} MB", total_size as f64 / 1_048_576.0)
                            } else {
                                String::new()
                            }
                        ),
                    );
                    last_emit = Instant::now();
                }
            }
            Ok(None) => break,
            Err(e) => {
                let msg = format!("Błąd odczytu pobranego pliku: {}", e);
                emit_progress(app, "error", bytes.len() as u64, total_size, 0, &msg);
                return UpdateInstallResult {
                    ok: false,
                    restarting: false,
                    message: msg,
                };
            }
        }
    }

    if bytes.len() < 512_000 {
        let msg = "Pobrany plik jest zbyt mały lub uszkodzony.".to_string();
        emit_progress(app, "error", bytes.len() as u64, total_size, 0, &msg);
        return UpdateInstallResult {
            ok: false,
            restarting: false,
            message: msg,
        };
    }

    emit_progress(app, "verify", bytes.len() as u64, total_size.max(bytes.len() as u64), 86, "Weryfikacja integralności SHA-256...");

    let hash_bytes = bytes.clone();
    let actual_hash = match tokio::task::spawn_blocking(move || {
        let digest = Sha256::digest(&hash_bytes);
        digest.iter().map(|b| format!("{:02x}", b)).collect::<String>()
    })
    .await
    {
        Ok(h) => h,
        Err(_) => {
            let msg = "Błąd wątku weryfikacji SHA-256.".to_string();
            emit_progress(app, "error", 0, 0, 0, &msg);
            return UpdateInstallResult {
                ok: false,
                restarting: false,
                message: msg,
            };
        }
    };

    if actual_hash != expected_hash {
        let msg = "Błąd weryfikacji SHA-256 — aktualizacja przerwana ze względów bezpieczeństwa!".to_string();
        emit_progress(app, "error", 0, 0, 0, &msg);
        return UpdateInstallResult {
            ok: false,
            restarting: false,
            message: msg,
        };
    }

    emit_progress(app, "stage", bytes.len() as u64, total_size.max(bytes.len() as u64), 94, "Podmiana pliku i przygotowanie restartu...");

    let update_dir = std::env::var("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| std::env::temp_dir())
        .join("ChaosHUD")
        .join("updates");
    if let Err(e) = fs::create_dir_all(&update_dir) {
        let msg = format!("Nie można utworzyć folderu updates: {}", e);
        emit_progress(app, "error", 0, 0, 0, &msg);
        return UpdateInstallResult {
            ok: false,
            restarting: false,
            message: msg,
        };
    }

    let safe_ver: String = asset
        .version
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '.')
        .collect();
    let staged_exe = update_dir.join(format!("ChaosHub-{}.exe", safe_ver));
    if let Err(e) = fs::write(&staged_exe, &bytes) {
        let msg = format!("Nie można zapisać pliku aktualizacji: {}", e);
        emit_progress(app, "error", 0, 0, 0, &msg);
        return UpdateInstallResult {
            ok: false,
            restarting: false,
            message: msg,
        };
    }

    let script_path = update_dir.join("apply_update.ps1");
    let script_body = r#"param([int]$OldPid, [string]$NewExe, [string]$TargetExe, [string]$ExpectedSha256)
$exited = $false
for ($i = 0; $i -lt 80; $i++) {
  if (-not (Get-Process -Id $OldPid -ErrorAction SilentlyContinue)) {
    $exited = $true
    break
  }
  Start-Sleep -Milliseconds 250
}
try {
  if (-not $exited) { exit 1 }
  $actual = (Get-FileHash -LiteralPath $NewExe -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($actual -ne $ExpectedSha256.ToLowerInvariant()) {
    Remove-Item -LiteralPath $NewExe -Force -ErrorAction SilentlyContinue
    exit 2
  }
  Move-Item -LiteralPath $NewExe -Destination $TargetExe -Force
  Start-Process -FilePath $TargetExe
} finally {
  Remove-Item -LiteralPath $MyInvocation.MyCommand.Path -Force -ErrorAction SilentlyContinue
}
"#;
    if let Err(e) = fs::write(&script_path, script_body) {
        let msg = format!("Nie można zapisać skryptu aktualizacji: {}", e);
        emit_progress(app, "error", 0, 0, 0, &msg);
        return UpdateInstallResult {
            ok: false,
            restarting: false,
            message: msg,
        };
    }

    let pid = std::process::id().to_string();
    let spawn_res = Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-WindowStyle",
            "Hidden",
            "-File",
            &script_path.to_string_lossy(),
            "-OldPid",
            &pid,
            "-NewExe",
            &staged_exe.to_string_lossy(),
            "-TargetExe",
            &current_exe.to_string_lossy(),
            "-ExpectedSha256",
            &actual_hash,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn();

    match spawn_res {
        Ok(_) => {
            emit_progress(
                app,
                "restart",
                bytes.len() as u64,
                total_size.max(bytes.len() as u64),
                100,
                &format!("Zweryfikowano SHA-256 — restartuję do ChaosHub v{}!", asset.version),
            );
            UpdateInstallResult {
                ok: true,
                restarting: true,
                message: format!("Zweryfikowano SHA-256 ({}) — restartuję do v{}!", &actual_hash[..8], asset.version),
            }
        }
        Err(e) => {
            let msg = format!("Nie udało się uruchomić instalatora podmiany: {}", e);
            emit_progress(app, "error", 0, 0, 0, &msg);
            UpdateInstallResult {
                ok: false,
                restarting: false,
                message: msg,
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_semver_legacy_bridge() {
        assert!(is_release_newer("3.9.0", "v0.4.0"));
        assert!(is_release_newer("0.3.9", "v0.4.0"));
        assert!(is_release_newer("0.4.0", "v0.4.1"));
        assert!(is_release_newer("0.4.0", "v0.5.0"));
        assert!(!is_release_newer("0.4.0", "v3.9"));
        assert!(!is_release_newer("0.4.0", "v0.4.0"));
        assert!(!is_release_newer("0.4.1", "v0.4.0"));
    }

    #[test]
    fn test_sha256_parsers() {
        let valid = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        assert_eq!(
            parse_github_sha256_digest(&format!("sha256:{}", valid)),
            Some(valid.to_string())
        );
        assert_eq!(parse_github_sha256_digest("sha256:short"), None);
        assert_eq!(
            parse_sha256sums_line(&format!("{}  mayhem-overlay.exe\n", valid), "mayhem-overlay.exe"),
            Some(valid.to_string())
        );
        // Reject filename-less lines or mismatched filenames!
        assert_eq!(parse_sha256sums_line(&format!("{}\n", valid), "mayhem-overlay.exe"), None);
        assert_eq!(
            parse_sha256sums_line(&format!("{}  other.exe\n", valid), "mayhem-overlay.exe"),
            None
        );
    }

    #[test]
    fn test_allowed_github_urls() {
        assert!(is_allowed_github_url("https://github.com/xdddddp1t/chaoshud-aram-mayhem/releases/download/v0.4.0/mayhem-overlay.exe"));
        assert!(is_allowed_github_url("https://objects.githubusercontent.com/github-production-release-asset/test"));
        assert!(!is_allowed_github_url("http://github.com/xdddddp1t/chaoshud-aram-mayhem"));
        assert!(!is_allowed_github_url("https://evil.example.com/mayhem-overlay.exe"));
    }

    #[test]
    fn test_match_busy_guard() {
        assert!(is_match_busy_phase("in_game"));
        assert!(is_match_busy_phase("champ_select"));
        assert!(is_match_busy_phase("loading"));
        assert!(!is_match_busy_phase("lobby"));
        assert!(!is_match_busy_phase("menu"));
        assert!(!is_match_busy_phase("offline"));
    }

    #[test]
    fn test_extract_tag_from_release_url() {
        assert_eq!(
            extract_tag_from_release_url(
                "https://github.com/xdddddp1t/chaoshud-aram-mayhem/releases/tag/v0.8.1"
            ),
            Some("v0.8.1".to_string())
        );
        assert_eq!(
            extract_tag_from_release_url(
                "https://github.com/xdddddp1t/chaoshud-aram-mayhem/releases/tag/v0.8.1?foo=1"
            ),
            Some("v0.8.1".to_string())
        );
        assert_eq!(
            extract_tag_from_release_url("https://github.com/xdddddp1t/chaoshud-aram-mayhem/releases"),
            None
        );
    }

    #[test]
    fn test_prerelease_semver_ordering() {
        assert!(is_release_newer("0.33.0", "v0.34.0-beta.1"));
        assert!(!is_release_newer("0.34.0-beta.1", "v0.34.0-beta.1"));
        assert!(is_release_newer("0.34.0-beta.1", "v0.34.0-beta.2"));
        assert!(is_release_newer("0.34.0-beta.1", "v0.34.0"));
        assert!(!is_release_newer("0.34.0", "v0.34.0-beta.1"));
        assert!(!is_release_newer("0.34.0-beta.1", "v0.33.0"));
    }
}
