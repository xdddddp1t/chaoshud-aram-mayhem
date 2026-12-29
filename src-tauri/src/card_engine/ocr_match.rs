//! Native Rust OCR Augment Name & Tooltip Matcher (`v0.70.0`).
//! Handles Polish diacritics, OCR typos (Levenshtein + token overlap), rarity hints,
//! tooltip lines, and ambiguity rejection (never returns a guess for generic prefixes
//! like `"Upgrade"`, `"Ulepszenie"`, `"Quest"`, or `"Soul"`).

use super::dataset::{get_dataset, AugmentDef};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OcrMatchResult {
    pub augment_id: String,
    pub confidence: f64,
    pub matched_name: String,
}

pub fn normalize_pl(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut prev_space = true;
    for ch in raw.chars() {
        let mapped = match ch {
            'ą' | 'Ą' => 'a',
            'ć' | 'Ć' => 'c',
            'ę' | 'Ę' => 'e',
            'ł' | 'Ł' => 'l',
            'ń' | 'Ń' => 'n',
            'ó' | 'Ó' => 'o',
            'ś' | 'Ś' => 's',
            'ź' | 'Ź' | 'ż' | 'Ż' => 'z',
            c => c.to_ascii_lowercase(),
        };
        if mapped.is_ascii_alphanumeric() {
            out.push(mapped);
            prev_space = false;
        } else if !prev_space {
            out.push(' ');
            prev_space = true;
        }
    }
    out.trim().to_string()
}

fn levenshtein_distance(a: &str, b: &str) -> usize {
    let ab: Vec<char> = a.chars().collect();
    let bb: Vec<char> = b.chars().collect();
    let m = ab.len();
    let n = bb.len();
    if m == 0 {
        return n;
    }
    if n == 0 {
        return m;
    }
    let mut prev: Vec<usize> = (0..=n).collect();
    let mut curr = vec![0usize; n + 1];
    for i in 1..=m {
        curr[0] = i;
        for j in 1..=n {
            let cost = usize::from(ab[i - 1] != bb[j - 1]);
            curr[j] = (prev[j] + 1).min(curr[j - 1] + 1).min(prev[j - 1] + cost);
        }
        std::mem::swap(&mut prev, &mut curr);
    }
    prev[n]
}

fn similarity(a: &str, b: &str) -> f64 {
    if a.is_empty() || b.is_empty() {
        return 0.0;
    }
    if a == b {
        return 1.0;
    }
    if a.contains(b) || b.contains(a) {
        let min_len = a.len().min(b.len()) as f64;
        let max_len = a.len().max(b.len()) as f64;
        if min_len >= 4.0 {
            let ratio = min_len / max_len;
            // Only give a high substring score when the query covers most of the candidate name.
            // Short generic prefixes like "upgrade" inside "upgrade sheen" (7/13 = 0.54) stay modest!
            if ratio >= 0.65 {
                return (0.78 + 0.20 * ratio).min(0.98);
            } else {
                return (0.45 + 0.42 * ratio).min(0.74);
            }
        }
    }
    let max_len = a.chars().count().max(b.chars().count()).max(1) as f64;
    let dist = levenshtein_distance(a, b) as f64;
    let lev_sim = (1.0 - dist / max_len).max(0.0);

    // Token Jaccard boost for multi-word Polish/English card names
    let ta: Vec<&str> = a.split_whitespace().collect();
    let tb: Vec<&str> = b.split_whitespace().collect();
    if ta.len() >= 2 && tb.len() >= 2 {
        let mut hits = 0usize;
        for w in &ta {
            if tb
                .iter()
                .any(|bw| bw == w || (w.len() >= 4 && bw.starts_with(w)))
            {
                hits += 1;
            }
        }
        let tok_sim = (2.0 * hits as f64) / (ta.len() + tb.len()) as f64;
        return lev_sim.max(tok_sim * 0.96);
    }
    lev_sim
}

fn candidate_names(aug: &AugmentDef) -> Vec<String> {
    let mut out = Vec::with_capacity(2 + aug.ocr_aliases.len());
    out.push(normalize_pl(&aug.name));
    if !aug.name_pl.is_empty() {
        out.push(normalize_pl(&aug.name_pl));
    }
    for alias in &aug.ocr_aliases {
        let n = normalize_pl(alias);
        if !n.is_empty() {
            out.push(n);
        }
    }
    out
}

/// Matches raw OCR text against the in-memory Rust augment catalog.
/// Rejects ambiguous partial matches where a runner-up card scores within `0.06` of the leader
/// (unless the leader is an exact `1.0` match, e.g. `"Stats"` vs `"Stats on Stats"`).
pub fn match_augment_from_text_rs(
    raw_text: &str,
    detected_rarity: Option<&str>,
) -> Option<OcrMatchResult> {
    let norm = normalize_pl(raw_text);
    if norm.len() < 3 {
        return None;
    }

    let ds = get_dataset();
    let mut best: Option<(f64, bool, &AugmentDef)> = None;
    let mut second_best_sim: f64 = 0.0;

    for aug in &ds.augments {
        let rarity_bonus = match detected_rarity {
            Some(r) if !r.is_empty() && aug.tier.eq_ignore_ascii_case(r) => 0.04,
            Some(r) if !r.is_empty() => -0.04,
            _ => 0.0,
        };
        let mut aug_best_sim = 0.0_f64;
        let mut aug_exact = false;
        for cand in candidate_names(aug) {
            if norm == cand {
                aug_exact = true;
            }
            let sim = (similarity(&norm, &cand) + rarity_bonus).clamp(0.0, 1.0);
            if sim > aug_best_sim {
                aug_best_sim = sim;
            }
        }

        let is_better = match best {
            None => true,
            Some((b_sim, b_exact, _)) => {
                (aug_exact && !b_exact) || (aug_exact == b_exact && aug_best_sim > b_sim)
            }
        };

        if is_better {
            if let Some((prev_sim, _, _)) = best {
                if prev_sim > second_best_sim {
                    second_best_sim = prev_sim;
                }
            }
            best = Some((aug_best_sim, aug_exact, aug));
        } else if aug_best_sim > second_best_sim {
            second_best_sim = aug_best_sim;
        }
    }

    let (conf, is_exact, aug) = best?;
    if conf < 0.68 {
        return None;
    }
    // Reject ambiguous matches (e.g. "Upgrade", "Ulepszenie", "Quest", "Soul", "Bread")
    if !is_exact && (conf - second_best_sim) < 0.06 {
        return None;
    }

    Some(OcrMatchResult {
        augment_id: aug.id.clone(),
        confidence: (conf * 1000.0).round() / 1000.0,
        matched_name: if !aug.name_pl.is_empty() {
            aug.name_pl.clone()
        } else {
            aug.name.clone()
        },
    })
}

/// Matches a hovered tooltip block (multiple OCR lines) to the most likely augment.
pub fn match_augment_from_tooltip_lines_rs(lines: &[String]) -> Option<OcrMatchResult> {
    let mut best: Option<OcrMatchResult> = None;
    for line in lines.iter().take(4) {
        if let Some(m) = match_augment_from_text_rs(line, None) {
            if best
                .as_ref()
                .map(|b| m.confidence > b.confidence)
                .unwrap_or(true)
            {
                best = Some(m);
            }
        }
    }
    best.filter(|m| m.confidence >= 0.72)
}
