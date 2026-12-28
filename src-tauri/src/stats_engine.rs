//! Canonical Rust Statistics & Session Summary Engine (`v0.50.0`).
//! Provides a single deterministic source of truth for:
//! - Canonical 20-game player stats (Winrate, Avg KDA, Games, Top 3 Champions)
//! - Today / Current Session summary (W/L, WR%, Best Champion, Most-Picked Augment)

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchRecordInput {
    #[serde(default)]
    pub champion_id: String,
    #[serde(default)]
    pub result: String,
    #[serde(default)]
    pub kills: u32,
    #[serde(default)]
    pub deaths: u32,
    #[serde(default)]
    pub assists: u32,
    #[serde(default)]
    pub played_at: u64,
    #[serde(default)]
    pub picked_augment_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SessionSummary {
    pub games: u32,
    pub wins: u32,
    pub losses: u32,
    pub winrate: Option<u32>,
    pub avg_kda: Option<String>,
    pub best_champion_id: Option<String>,
    pub best_champion_games: u32,
    pub best_champion_wr: Option<u32>,
    pub top_augment_id: Option<String>,
    pub top_augment_games: u32,
}

/// Computes a deterministic session summary for matches played within `window_secs`
/// (default: 12 hours / current play session) from `now_epoch_ms`.
pub fn compute_session_summary(
    matches: &[MatchRecordInput],
    now_epoch_ms: u64,
    window_secs: u64,
) -> SessionSummary {
    let window_ms = window_secs.saturating_mul(1000);
    let cutoff_ms = now_epoch_ms.saturating_sub(window_ms);

    let mut games: u32 = 0;
    let mut wins: u32 = 0;
    let mut losses: u32 = 0;
    let mut kda_sum: f64 = 0.0;

    let mut champ_stats: HashMap<String, (u32, u32, f64)> = HashMap::new(); // (games, wins, kda_sum)
    let mut aug_counts: HashMap<String, u32> = HashMap::new();

    for m in matches {
        // Normalize seconds vs milliseconds timestamps
        let ts_ms = if m.played_at > 0 && m.played_at < 10_000_000_000 {
            m.played_at.saturating_mul(1000)
        } else {
            m.played_at
        };
        if ts_ms < cutoff_ms {
            continue;
        }
        let is_win = m.result.eq_ignore_ascii_case("win");
        let is_loss = m.result.eq_ignore_ascii_case("lose") || m.result.eq_ignore_ascii_case("loss");
        if !is_win && !is_loss {
            continue;
        }
        games += 1;
        if is_win {
            wins += 1;
        } else {
            losses += 1;
        }
        let kda = (m.kills as f64 + m.assists as f64) / (m.deaths.max(1) as f64);
        kda_sum += kda;

        if !m.champion_id.trim().is_empty() {
            let entry = champ_stats
                .entry(m.champion_id.trim().to_string())
                .or_insert((0, 0, 0.0));
            entry.0 += 1;
            if is_win {
                entry.1 += 1;
            }
            entry.2 += kda;
        }

        for aid in &m.picked_augment_ids {
            let clean = aid.trim();
            if !clean.is_empty() {
                *aug_counts.entry(clean.to_string()).or_insert(0) += 1;
            }
        }
    }

    let winrate = if games > 0 {
        Some(((wins as f64 / games as f64) * 100.0).round() as u32)
    } else {
        None
    };
    let avg_kda = if games > 0 {
        Some(format!("{:.1}", kda_sum / games as f64))
    } else {
        None
    };

    let best_champ = champ_stats
        .into_iter()
        .max_by(|a, b| {
            let wr_a = (a.1 .1 as f64) / (a.1 .0.max(1) as f64);
            let wr_b = (b.1 .1 as f64) / (b.1 .0.max(1) as f64);
            a.1 .1
                .cmp(&b.1 .1)
                .then_with(|| wr_a.partial_cmp(&wr_b).unwrap_or(std::cmp::Ordering::Equal))
                .then_with(|| a.1 .2.partial_cmp(&b.1 .2).unwrap_or(std::cmp::Ordering::Equal))
        });

    let (best_champion_id, best_champion_games, best_champion_wr) = match best_champ {
        Some((cid, (cg, cw, _))) => (
            Some(cid),
            cg,
            Some(((cw as f64 / cg.max(1) as f64) * 100.0).round() as u32),
        ),
        None => (None, 0, None),
    };

    let top_aug = aug_counts.into_iter().max_by_key(|(_, cnt)| *cnt);
    let (top_augment_id, top_augment_games) = match top_aug {
        Some((aid, cnt)) => (Some(aid), cnt),
        None => (None, 0),
    };

    SessionSummary {
        games,
        wins,
        losses,
        winrate,
        avg_kda,
        best_champion_id,
        best_champion_games,
        best_champion_wr,
        top_augment_id,
        top_augment_games,
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ChampionPersonalStat {
    pub champion_id: String,
    pub games: u32,
    pub wins: u32,
    pub winrate: Option<u32>,
    pub avg_kda: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PersonalAugmentDelta {
    pub augment_id: String,
    pub games: u32,
    pub wins: u32,
    pub shrunk_wr: u32,
    pub score_delta: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PlayerAnalyticsSummary {
    pub total_games: u32,
    pub total_wins: u32,
    pub overall_winrate: Option<u32>,
    pub overall_kda: Option<String>,
    pub top_champions: Vec<ChampionPersonalStat>,
    pub augment_deltas: Vec<PersonalAugmentDelta>,
}

/// Native Rust Bayesian player analytics (`m = 5` prior games at 50% WR) — zero overfitting on 1-2 games.
pub fn compute_player_analytics(matches: &[MatchRecordInput]) -> PlayerAnalyticsSummary {
    let mut total_games: u32 = 0;
    let mut total_wins: u32 = 0;
    let mut kda_sum: f64 = 0.0;
    let mut by_champ: HashMap<String, (u32, u32, f64)> = HashMap::new();
    let mut by_aug: HashMap<String, (u32, u32)> = HashMap::new();

    for m in matches {
        let is_win = m.result.eq_ignore_ascii_case("win");
        let is_loss = m.result.eq_ignore_ascii_case("lose") || m.result.eq_ignore_ascii_case("loss");
        if !is_win && !is_loss {
            continue;
        }
        total_games += 1;
        if is_win {
            total_wins += 1;
        }
        let kda = (m.kills as f64 + m.assists as f64) / (m.deaths.max(1) as f64);
        kda_sum += kda;

        if !m.champion_id.trim().is_empty() {
            let e = by_champ.entry(m.champion_id.trim().to_string()).or_insert((0, 0, 0.0));
            e.0 += 1;
            if is_win {
                e.1 += 1;
            }
            e.2 += kda;
        }
        for aid in &m.picked_augment_ids {
            let clean = aid.trim();
            if !clean.is_empty() {
                let e = by_aug.entry(clean.to_string()).or_insert((0, 0));
                e.0 += 1;
                if is_win {
                    e.1 += 1;
                }
            }
        }
    }

    let mut top_champions: Vec<ChampionPersonalStat> = by_champ
        .into_iter()
        .map(|(cid, (g, w, ks))| ChampionPersonalStat {
            champion_id: cid,
            games: g,
            wins: w,
            winrate: if g > 0 {
                Some(((w as f64 / g as f64) * 100.0).round() as u32)
            } else {
                None
            },
            avg_kda: format!("{:.1}", ks / g.max(1) as f64),
        })
        .collect();
    top_champions.sort_by_key(|c| std::cmp::Reverse((c.games, c.wins)));
    top_champions.truncate(8);

    let prior_m = 5.0_f64;
    let mut augment_deltas: Vec<PersonalAugmentDelta> = by_aug
        .into_iter()
        .filter(|(_, (g, _))| *g >= 2)
        .map(|(aid, (g, w))| {
            let shrunk = (w as f64 + 0.5 * prior_m) / (g as f64 + prior_m);
            let delta = ((shrunk - 0.5) * 26.0).round().clamp(-6.0, 8.0) as i32;
            PersonalAugmentDelta {
                augment_id: aid,
                games: g,
                wins: w,
                shrunk_wr: (shrunk * 100.0).round() as u32,
                score_delta: delta,
            }
        })
        .collect();
    augment_deltas.sort_by_key(|a| std::cmp::Reverse((a.score_delta, a.games)));

    PlayerAnalyticsSummary {
        total_games,
        total_wins,
        overall_winrate: if total_games > 0 {
            Some(((total_wins as f64 / total_games as f64) * 100.0).round() as u32)
        } else {
            None
        },
        overall_kda: if total_games > 0 {
            Some(format!("{:.1}", kda_sum / total_games as f64))
        } else {
            None
        },
        top_champions,
        augment_deltas,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_compute_session_summary_filters_window_and_ranks_best() {
        let now = 1_800_000_000_000u64;
        let recent = now - 3_600_000; // 1h ago
        let old = now - 86_400_000 * 3; // 3 days ago
        let input = vec![
            MatchRecordInput {
                champion_id: "Lux".into(),
                result: "Win".into(),
                kills: 10,
                deaths: 2,
                assists: 14,
                played_at: recent,
                picked_augment_ids: vec!["eureka".into(), "erosion".into()],
            },
            MatchRecordInput {
                champion_id: "Lux".into(),
                result: "Win".into(),
                kills: 8,
                deaths: 4,
                assists: 12,
                played_at: recent - 1_000_000,
                picked_augment_ids: vec!["eureka".into()],
            },
            MatchRecordInput {
                champion_id: "Malphite".into(),
                result: "Lose".into(),
                kills: 3,
                deaths: 7,
                assists: 9,
                played_at: recent - 2_000_000,
                picked_augment_ids: vec!["goliath".into()],
            },
            MatchRecordInput {
                champion_id: "Ahri".into(),
                result: "Win".into(),
                kills: 20,
                deaths: 0,
                assists: 10,
                played_at: old, // outside 12h session window!
                picked_augment_ids: vec!["goliath".into(), "goliath".into()],
            },
        ];

        let s = compute_session_summary(&input, now, 12 * 3600);
        assert_eq!(s.games, 3);
        assert_eq!(s.wins, 2);
        assert_eq!(s.losses, 1);
        assert_eq!(s.winrate, Some(67));
        assert_eq!(s.best_champion_id.as_deref(), Some("Lux"));
        assert_eq!(s.best_champion_wr, Some(100));
        assert_eq!(s.top_augment_id.as_deref(), Some("eureka"));
        assert_eq!(s.top_augment_games, 2);

        let analytics = compute_player_analytics(&input);
        assert_eq!(analytics.total_games, 4);
        assert_eq!(analytics.total_wins, 3);
        assert_eq!(analytics.overall_winrate, Some(75));
        assert_eq!(analytics.top_champions[0].champion_id, "Lux");
        assert!(analytics.augment_deltas.iter().any(|a| a.augment_id == "eureka" && a.score_delta > 0));
    }
}
