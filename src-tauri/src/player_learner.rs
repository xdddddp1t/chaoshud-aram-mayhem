//! Native Rust Bayesian Player Learning Engine (`v0.55.0`).
//! Analyzes ARAM: Mayhem match history with Empirical Bayes shrinkage (`m = 5` prior games)
//! to learn preferred builds, personal augment performance, favorite items, and enemy matchup WR.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LearnerMatchInput {
    #[serde(default)]
    pub champion_id: String,
    #[serde(default)]
    pub build_id: String,
    #[serde(default)]
    pub build_name: String,
    #[serde(default)]
    pub result: String,
    #[serde(default)]
    pub kills: u32,
    #[serde(default)]
    pub deaths: u32,
    #[serde(default)]
    pub assists: u32,
    #[serde(default)]
    pub final_items: Vec<u32>,
    #[serde(default)]
    pub picked_augment_ids: Vec<String>,
    #[serde(default)]
    pub enemy_threats: Vec<String>, // e.g. "tanky", "healing", "poke", "assassin"
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LearnedBuildStat {
    pub build_id: String,
    pub build_name: String,
    pub games: u32,
    pub wins: u32,
    pub winrate: Option<u32>,
    pub avg_kda: f64,
    pub rank_score: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LearnedAugmentStat {
    pub augment_id: String,
    pub games: u32,
    pub wins: u32,
    pub shrunk_wr: u32,
    pub score_delta: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LearnedChampionProfile {
    pub champion_id: String,
    pub games: u32,
    pub wins: u32,
    pub winrate: Option<u32>,
    pub avg_kda: f64,
    pub preferred_build: Option<LearnedBuildStat>,
    pub top_item_ids: Vec<u32>,
    pub best_augments: Vec<LearnedAugmentStat>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MatchupBucketStat {
    pub key: String,
    pub label: String,
    pub games: u32,
    pub wins: u32,
    pub winrate: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PlayerLearningProfileRs {
    pub total_games: u32,
    pub total_wins: u32,
    pub overall_winrate: Option<u32>,
    pub dominant_style: Option<String>,
    pub champions: Vec<LearnedChampionProfile>,
    pub global_augments: Vec<LearnedAugmentStat>,
    pub matchups: Vec<MatchupBucketStat>,
    pub coaching_insights: Vec<String>,
}

const PERSONAL_PRIOR_M: f64 = 5.0;

pub fn bayesian_personal_delta(wins: u32, rated_games: u32, max_pos: i32, max_neg: i32) -> (u32, i32) {
    if rated_games == 0 {
        return (50, 0);
    }
    let shrunk = (wins as f64 + 0.5 * PERSONAL_PRIOR_M) / (rated_games as f64 + PERSONAL_PRIOR_M);
    let wr_pct = (shrunk * 100.0).round() as u32;
    if rated_games < 2 {
        return (wr_pct, 0);
    }
    let raw = ((shrunk - 0.5) * 26.0).round() as i32;
    (wr_pct, raw.clamp(max_neg, max_pos))
}

pub fn build_player_learning_profile_rs(matches: &[LearnerMatchInput]) -> PlayerLearningProfileRs {
    let mut total_games: u32 = 0;
    let mut total_wins: u32 = 0;
    let mut rated_total: u32 = 0;

    let mut style_counts: HashMap<&'static str, u32> = HashMap::new();
    let mut matchup_counts: HashMap<&'static str, (u32, u32)> = HashMap::new(); // (games, wins)
    let mut global_augs: HashMap<String, (u32, u32)> = HashMap::new();

    #[derive(Default)]
    struct ChampAcc {
        games: u32,
        wins: u32,
        rated: u32,
        kda_sum: f64,
        builds: HashMap<String, (String, u32, u32, u32, f64)>, // (name, g, w, rated, kda)
        items: HashMap<u32, (u32, u32)>,
        augs: HashMap<String, (u32, u32)>,
    }
    let mut champs: HashMap<String, ChampAcc> = HashMap::new();

    for m in matches {
        let cid = m.champion_id.trim();
        if cid.is_empty() {
            continue;
        }
        let is_win = m.result.eq_ignore_ascii_case("win");
        let is_loss = m.result.eq_ignore_ascii_case("lose") || m.result.eq_ignore_ascii_case("loss");
        total_games += 1;
        if is_win {
            total_wins += 1;
        }
        if is_win || is_loss {
            rated_total += 1;
        }

        let kda = (m.kills as f64 + m.assists as f64) / (m.deaths.max(1) as f64);
        let acc = champs.entry(cid.to_string()).or_default();
        acc.games += 1;
        if is_win {
            acc.wins += 1;
        }
        if is_win || is_loss {
            acc.rated += 1;
        }
        acc.kda_sum += kda;

        let bid = m.build_id.trim();
        if !bid.is_empty() {
            let style = if bid.contains("tank") {
                "Tank / Frontline"
            } else if bid.contains("enchanter") {
                "Wsparcie / Leczenie"
            } else if bid.starts_with("ap_") {
                "AP Mag / Burst"
            } else {
                "AD Carry / Bruiser"
            };
            *style_counts.entry(style).or_insert(0) += 1;

            let bname = if m.build_name.trim().is_empty() {
                bid.to_string()
            } else {
                m.build_name.trim().to_string()
            };
            let b = acc.builds.entry(bid.to_string()).or_insert((bname, 0, 0, 0, 0.0));
            b.1 += 1;
            if is_win {
                b.2 += 1;
            }
            if is_win || is_loss {
                b.3 += 1;
            }
            b.4 += kda;
        }

        for &iid in &m.final_items {
            if iid == 0 || iid == 2052 {
                continue;
            }
            let e = acc.items.entry(iid).or_insert((0, 0));
            e.0 += 1;
            if is_win {
                e.1 += 1;
            }
        }

        for aid in &m.picked_augment_ids {
            let clean = aid.trim();
            if clean.is_empty() {
                continue;
            }
            let ce = acc.augs.entry(clean.to_string()).or_insert((0, 0));
            if is_win || is_loss {
                ce.0 += 1;
                if is_win {
                    ce.1 += 1;
                }
            }
            let ge = global_augs.entry(clean.to_string()).or_insert((0, 0));
            if is_win || is_loss {
                ge.0 += 1;
                if is_win {
                    ge.1 += 1;
                }
            }
        }

        if is_win || is_loss {
            for t in &m.enemy_threats {
                let key = match t.as_str() {
                    "tanky" => Some("tanks"),
                    "healing" => Some("healing"),
                    "poke" => Some("poke"),
                    "assassin" => Some("assassins"),
                    _ => None,
                };
                if let Some(k) = key {
                    let e = matchup_counts.entry(k).or_insert((0, 0));
                    e.0 += 1;
                    if is_win {
                        e.1 += 1;
                    }
                }
            }
        }
    }

    let mut champ_profiles: Vec<LearnedChampionProfile> = champs
        .into_iter()
        .map(|(cid, acc)| {
            let mut builds: Vec<LearnedBuildStat> = acc
                .builds
                .into_iter()
                .map(|(bid, (bname, g, w, r, ks))| {
                    let wr = if r > 0 { w as f64 / r as f64 } else { 0.52 };
                    let avg_kda = ((ks / g.max(1) as f64) * 100.0).round() / 100.0;
                    let conf = (g as f64 / 3.0).min(1.0);
                    let rank_score = g as f64 * 1.4 + wr * 4.0 * conf + (avg_kda * 0.25).min(2.0);
                    LearnedBuildStat {
                        build_id: bid,
                        build_name: bname,
                        games: g,
                        wins: w,
                        winrate: if r > 0 { Some((wr * 100.0).round() as u32) } else { None },
                        avg_kda,
                        rank_score,
                    }
                })
                .collect();
            builds.sort_by(|a, b| b.rank_score.partial_cmp(&a.rank_score).unwrap_or(std::cmp::Ordering::Equal));

            let mut items: Vec<(u32, u32, u32)> = acc.items.into_iter().map(|(id, (g, w))| (id, g, w)).collect();
            items.sort_by_key(|x| std::cmp::Reverse((x.1, x.2, x.0)));
            let top_item_ids: Vec<u32> = items.into_iter().take(6).map(|x| x.0).collect();

            let mut best_augments: Vec<LearnedAugmentStat> = acc
                .augs
                .into_iter()
                .map(|(aid, (g, w))| {
                    let (shrunk_wr, delta) = bayesian_personal_delta(w, g, 8, -6);
                    LearnedAugmentStat {
                        augment_id: aid,
                        games: g,
                        wins: w,
                        shrunk_wr,
                        score_delta: delta,
                    }
                })
                .collect();
            best_augments.sort_by_key(|a| std::cmp::Reverse((a.score_delta, a.games)));
            best_augments.truncate(6);

            LearnedChampionProfile {
                champion_id: cid,
                games: acc.games,
                wins: acc.wins,
                winrate: if acc.rated > 0 {
                    Some(((acc.wins as f64 / acc.rated as f64) * 100.0).round() as u32)
                } else {
                    None
                },
                avg_kda: ((acc.kda_sum / acc.games.max(1) as f64) * 100.0).round() / 100.0,
                preferred_build: builds.into_iter().next(),
                top_item_ids,
                best_augments,
            }
        })
        .collect();
    champ_profiles.sort_by_key(|c| std::cmp::Reverse((c.games, c.wins)));

    let mut global_augments: Vec<LearnedAugmentStat> = global_augs
        .into_iter()
        .filter(|(_, (g, _))| *g >= 2)
        .map(|(aid, (g, w))| {
            let (shrunk_wr, delta) = bayesian_personal_delta(w, g, 5, -4);
            LearnedAugmentStat {
                augment_id: aid,
                games: g,
                wins: w,
                shrunk_wr,
                score_delta: delta,
            }
        })
        .collect();
    global_augments.sort_by_key(|a| std::cmp::Reverse((a.score_delta, a.games)));
    global_augments.truncate(10);

    let dominant_style = style_counts
        .into_iter()
        .max_by_key(|(_, cnt)| *cnt)
        .map(|(s, _)| s.to_string());

    let label_for = |k: &str| match k {
        "tanks" => "vs Tanki (≥2)",
        "healing" => "vs Leczenie (≥2)",
        "poke" => "vs Zasięgowi / Poke (≥4)",
        _ => "vs Zabójcy (≥2)",
    };
    let matchups: Vec<MatchupBucketStat> = matchup_counts
        .into_iter()
        .filter(|(_, (g, _))| *g > 0)
        .map(|(k, (g, w))| MatchupBucketStat {
            key: k.to_string(),
            label: label_for(k).to_string(),
            games: g,
            wins: w,
            winrate: ((w as f64 / g as f64) * 100.0).round() as u32,
        })
        .collect();

    let mut coaching_insights = Vec::new();
    if let Some(ref st) = dominant_style {
        if total_games >= 2 {
            coaching_insights.push(format!("Dominujący styl gry: {}.", st));
        }
    }
    if let Some(weak) = matchups.iter().find(|m| m.games >= 2 && m.winrate < 45) {
        coaching_insights.push(format!(
            "Niższy winrate {} ({}%) — rozważ wcześniejsze przedmioty kontrujące.",
            weak.label, weak.winrate
        ));
    }

    PlayerLearningProfileRs {
        total_games,
        total_wins,
        overall_winrate: if rated_total > 0 {
            Some(((total_wins as f64 / rated_total as f64) * 100.0).round() as u32)
        } else {
            None
        },
        dominant_style,
        champions: champ_profiles,
        global_augments,
        matchups,
        coaching_insights,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_rust_bayesian_player_learner_shrinkage_and_ranking() {
        let (wr1, d1) = bayesian_personal_delta(1, 1, 8, -6);
        assert_eq!(d1, 0, "1 single game must not bias card score");
        assert!((55..=62).contains(&wr1));

        let (wr5, d5) = bayesian_personal_delta(5, 5, 8, -6);
        assert_eq!(wr5, 75);
        assert!(d5 >= 6);

        let matches = vec![
            LearnerMatchInput {
                champion_id: "Brand".into(),
                build_id: "ap_burn".into(),
                build_name: "AP Podpalenie".into(),
                result: "Win".into(),
                kills: 11,
                deaths: 4,
                assists: 18,
                final_items: vec![6653, 3116, 3020],
                picked_augment_ids: vec!["infernal_conduit".into(), "eureka".into()],
                enemy_threats: vec!["tanky".into()],
            },
            LearnerMatchInput {
                champion_id: "Brand".into(),
                build_id: "ap_burn".into(),
                build_name: "AP Podpalenie".into(),
                result: "Win".into(),
                kills: 9,
                deaths: 3,
                assists: 15,
                final_items: vec![6653, 3116],
                picked_augment_ids: vec!["infernal_conduit".into()],
                enemy_threats: vec!["tanky".into()],
            },
        ];

        let prof = build_player_learning_profile_rs(&matches);
        assert_eq!(prof.total_games, 2);
        assert_eq!(prof.overall_winrate, Some(100));
        assert_eq!(prof.dominant_style.as_deref(), Some("AP Mag / Burst"));
        assert_eq!(prof.champions[0].champion_id, "Brand");
        assert_eq!(prof.champions[0].top_item_ids[0], 6653);
        assert!(prof.global_augments.iter().any(|a| a.augment_id == "infernal_conduit" && a.score_delta > 0));
    }
}
