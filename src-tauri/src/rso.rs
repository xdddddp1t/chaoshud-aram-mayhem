use std::process::Command;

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
    let allowed = matches!(host.as_str(), "playaram.gg" | "github.com" | "discord.com");
    if !allowed {
        return Err(format!("Niedozwolona domena zewnętrzna: {}", host));
    }
    open_url_in_default_browser(url)?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn external_url_allowlist_blocks_unknown_or_http() {
        assert!(open_allowed_external_url("http://playaram.gg/").is_err());
        assert!(open_allowed_external_url("https://evil.example.com/phish").is_err());
    }
}
