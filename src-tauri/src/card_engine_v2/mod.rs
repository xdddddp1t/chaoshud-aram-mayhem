//! ChaosHub Card Engine (`card_engine_v2`, Riot Developer Policy compliant).
//! Strict typed `data_v2/` catalogs, universal `LiveStyle`, Riot spell-scaling `Q/W/E` evaluation,
//! zero external winrate/pickrate bias, and deterministic `BTreeMap` offer ranking.

pub mod anti_trap;
pub mod converters;
pub mod ipc;
pub mod load;
pub mod scoring;
#[cfg(test)]
mod tests_regression;
pub mod types;
pub mod upgrades;

pub use ipc::{
    evaluate_reroll_decision_v2, match_augment_from_text_v2, match_augment_from_tooltip_lines_v2,
    rank_augments_ipc, OcrMatchResult, RankAugmentsRequest, RankedAugmentScore,
    RerollEvalRequest, RerollVerdict,
};
#[cfg(test)]
pub use ipc::{normalize_crit_pct, LivePlayerStatsInput};
#[cfg(test)]
pub use load::resolve_augment_id_v2;
