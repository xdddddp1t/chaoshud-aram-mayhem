//! Exact level-scaled base stats, inventory aggregation (incl. `adaptiveForce`),
//! and single-source evaluation for all 8 stat-converter augments in `card_engine_v2` (Step 3/5).

use super::load::engine_data_v2;
use super::types::{AugmentV2, ChampionV2, DamageStyle, EngineDataV2};

pub const MIN_LEVEL: u8 = 1;
pub const MAX_LEVEL: u8 = 21; // Headliner Champions cap

#[derive(Debug, Clone, PartialEq)]
pub struct BaseStatsAtLevel {
    pub level: u8,
    pub base_hp: f64,
    pub max_mana: f64,
    pub base_armor: f64,
    pub base_mr: f64,
    pub base_ad: f64,
    pub base_as: f64,
    pub move_speed: f64,
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct InventoryTotals {
    pub bonus_ad: f64,
    pub bonus_ap: f64,
    pub ap_amp_pct: f64,
    pub total_ap: f64,
    pub bonus_hp: f64,
    pub bonus_armor: f64,
    pub bonus_mr: f64,
    pub item_mana: f64,
    pub bonus_as_pct: f64,
    pub crit_pct: f64,
    pub crit_dmg_pct: f64,
    pub ah: f64,
    pub ult_ah: f64,
    pub lethality: f64,
    pub armor_pen_pct: f64,
    pub magic_pen_flat: f64,
    pub magic_pen_pct: f64,
    pub heal_shield_power: f64,
    pub ms_pct: f64,
    pub ms_flat: f64,
    pub lifesteal: f64,
    pub omnivamp: f64,
    pub tenacity: f64,
    pub raw_adaptive_force: f64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ConverterEval {
    pub delta: i32,
    /// Exact primary stat gained before secondary side effects (e.g. `100.0` AP for 1000 item mana on No Mana, No Problem).
    pub gained_primary: f64,
    /// Exact primary stat sacrificed (`0.0` when `keeps_original == true`).
    pub lost_primary: f64,
    pub bonus_note: String,
}

fn riot_growth(base: f64, per_level: f64, level: u8) -> f64 {
    let n = (level.clamp(MIN_LEVEL, MAX_LEVEL) as f64) - 1.0;
    base + per_level * n * (0.7025 + 0.0175 * n)
}

/// Computes Riot's exact base champion stats at `level` (clamped `1..=21` for Headliner Champions).
/// Level growth is NEVER miscounted as bonus AD/HP/AS.
pub fn compute_base_stats_at_level(champ: &ChampionV2, level: u8) -> BaseStatsAtLevel {
    let lvl = level.clamp(MIN_LEVEL, MAX_LEVEL);
    let bs = &champ.base_stats;
    let as_bonus_pct = riot_growth(0.0, bs.attack_speed_per_level, lvl);
    BaseStatsAtLevel {
        level: lvl,
        base_hp: riot_growth(bs.hp, bs.hp_per_level, lvl),
        max_mana: if champ.has_mana {
            riot_growth(bs.mp, bs.mp_per_level, lvl)
        } else {
            0.0
        },
        base_armor: riot_growth(bs.armor, bs.armor_per_level, lvl),
        base_mr: riot_growth(bs.mr, bs.mr_per_level, lvl),
        base_ad: riot_growth(bs.ad, bs.ad_per_level, lvl),
        base_as: bs.attack_speed * (1.0 + as_bonus_pct / 100.0),
        move_speed: bs.move_speed,
    }
}

/// Aggregates numeric bonus stats from owned `items_v2.json` IDs.
/// Ignores `is_voucher_or_arena_only: true` and converts `adaptive_force` into AP or AD
/// (`1.0 AP` or `0.6 AD` per 1 adaptive force) based on the larger bonus stat or `damage_style`.
pub fn aggregate_inventory_stats(
    data: &EngineDataV2,
    champ: &ChampionV2,
    owned_item_ids: &[String],
) -> InventoryTotals {
    let mut tot = InventoryTotals::default();
    for id in owned_item_ids {
        let Some(item) = data.items.get(id) else {
            continue;
        };
        if item.is_voucher_or_arena_only {
            continue;
        }
        let s = &item.stats;
        tot.bonus_ad += s.ad;
        tot.bonus_ap += s.ap;
        tot.ap_amp_pct += s.ap_amp_pct;
        tot.raw_adaptive_force += s.adaptive_force;
        tot.bonus_hp += s.hp;
        tot.bonus_armor += s.armor;
        tot.bonus_mr += s.mr;
        tot.item_mana += s.mana;
        tot.bonus_as_pct += s.as_pct;
        tot.crit_pct += s.crit_pct;
        tot.crit_dmg_pct += s.crit_dmg_pct;
        tot.ah += s.ah;
        tot.ult_ah += s.ult_ah;
        tot.lethality += s.lethality;
        tot.armor_pen_pct += s.armor_pen_pct;
        tot.magic_pen_flat += s.magic_pen_flat;
        tot.magic_pen_pct += s.magic_pen_pct;
        tot.heal_shield_power += s.heal_shield_power;
        tot.ms_pct += s.ms_pct;
        tot.ms_flat += s.ms_flat;
        tot.lifesteal += s.lifesteal;
        tot.omnivamp += s.omnivamp;
        tot.tenacity += s.tenacity;
    }

    if tot.raw_adaptive_force > 0.0 {
        let prefer_ap = if (tot.bonus_ap - tot.bonus_ad * (1.0 / 0.6)).abs() > 0.01 {
            tot.bonus_ap > tot.bonus_ad * (1.0 / 0.6)
        } else {
            matches!(champ.damage_style, DamageStyle::Ap | DamageStyle::Support)
        };
        if prefer_ap {
            tot.bonus_ap += tot.raw_adaptive_force;
        } else {
            tot.bonus_ad += tot.raw_adaptive_force * 0.6;
        }
    }

    tot.total_ap = tot.bonus_ap * (1.0 + tot.ap_amp_pct / 100.0);
    tot
}

fn bonus_f64(aug: &AugmentV2, key: &str, default: f64) -> f64 {
    aug.converter
        .as_ref()
        .and_then(|c| c.bonus.get(key))
        .and_then(|v| v.as_f64())
        .unwrap_or(default)
}

fn level_lerp(min_v: f64, max_v: f64, level: u8) -> f64 {
    let t = ((level.clamp(1, 18) as f64) - 1.0) / 17.0;
    min_v + (max_v - min_v) * t
}

/// Evaluates any of the 8 stat-converter augments strictly from `converter` (`converter.bonus`),
/// never reading `grants` so no side bonus can ever be double-counted.
pub fn evaluate_converter(
    aug: &AugmentV2,
    champ: &ChampionV2,
    level: u8,
    inv: &InventoryTotals,
) -> Option<ConverterEval> {
    let conv = aug.converter.as_ref()?;
    let base = compute_base_stats_at_level(champ, level);
    let w = &champ.weights;
    let lvl = level.clamp(MIN_LEVEL, MAX_LEVEL);

    let live_ap_build = inv.total_ap >= 150.0 && inv.total_ap > inv.bonus_ad * 2.0;
    let eff_style = if live_ap_build && !matches!(champ.damage_style, DamageStyle::Ap | DamageStyle::Support) {
        DamageStyle::Ap
    } else {
        champ.damage_style
    };
    let eff_ap_weight = if live_ap_build { w.ap.max(9) } else { w.ap };

    let eval = match aug.id.as_str() {
        "adapt" => {
            let gained_ap = inv.bonus_ad * conv.rate;
            let amp_pct = bonus_f64(aug, "apAmpPct", 15.0);
            let amplified_ap = (inv.total_ap + gained_ap) * (amp_pct / 100.0);
            let value = (gained_ap + amplified_ap) * (eff_ap_weight as f64 / 10.0) * 0.14;
            let loss = inv.bonus_ad * (w.ad as f64 / 10.0) * 0.10;
            let base_fit = match eff_style {
                DamageStyle::Ap => 9.0,
                DamageStyle::Hybrid => 6.0,
                DamageStyle::Support => 4.0,
                DamageStyle::Tank => 0.0,
                DamageStyle::Ad => -14.0,
            };
            ConverterEval {
                delta: (base_fit + value - loss).round().clamp(-30.0, 26.0) as i32,
                gained_primary: gained_ap,
                lost_primary: if conv.keeps_original { 0.0 } else { inv.bonus_ad },
                bonus_note: format!("+{gained_ap:.0} AP z bonus AD (+{amp_pct:.0}% AP)"),
            }
        }
        "escapade" => {
            let gained_ad = inv.total_ap * conv.rate;
            let amp_pct = bonus_f64(aug, "adAmpPct", 15.0);
            let amplified_ad = (base.base_ad + inv.bonus_ad + gained_ad) * (amp_pct / 100.0);
            let value = (gained_ad + amplified_ad) * (w.ad as f64 / 10.0) * 0.22;
            let loss = inv.total_ap * (w.ap as f64 / 10.0) * 0.08;
            let base_fit = match champ.damage_style {
                DamageStyle::Ad => 9.0,
                DamageStyle::Hybrid => 6.0,
                DamageStyle::Tank => 0.0,
                DamageStyle::Support => -8.0,
                DamageStyle::Ap => -14.0,
            };
            ConverterEval {
                delta: (base_fit + value - loss).round().clamp(-30.0, 26.0) as i32,
                gained_primary: gained_ad,
                lost_primary: if conv.keeps_original { 0.0 } else { inv.total_ap },
                bonus_note: format!("+{gained_ad:.0} bonus AD z AP (+{amp_pct:.0}% AD)"),
            }
        }
        "mind_to_matter" => {
            let total_mana = base.max_mana + inv.item_mana;
            let gained_hp = total_mana * conv.rate;
            let hp_val = (gained_hp / 120.0) * (0.6 + w.hp as f64 / 16.0);
            let delta = (3.0 + hp_val).round().clamp(-2.0, 22.0) as i32;
            ConverterEval {
                delta,
                gained_primary: gained_hp,
                lost_primary: 0.0, // keeps_original == true — AP/mana untouched!
                bonus_note: format!("+{gained_hp:.0} bonus HP z {total_mana:.0} many"),
            }
        }
        "gift_of_the_drowned" => {
            let flat_min = bonus_f64(aug, "lethalityFlatMin", 10.0);
            let flat_max = bonus_f64(aug, "lethalityFlatMax", 25.0);
            let flat_leth = level_lerp(flat_min, flat_max, lvl);
            let gained_leth = inv.bonus_hp * conv.rate + flat_leth;
            let value = gained_leth * (w.lethality as f64 / 10.0) * 0.42;
            let hp_loss = (inv.bonus_hp / 100.0) * (w.hp as f64 / 10.0) * 2.2;
            let base_fit = match champ.damage_style {
                DamageStyle::Ad if w.lethality >= 7 => 8.0,
                DamageStyle::Ad => 2.0,
                DamageStyle::Tank => -26.0,
                _ => -10.0,
            };
            ConverterEval {
                delta: (base_fit + value - hp_loss).round().clamp(-32.0, 24.0) as i32,
                gained_primary: gained_leth,
                lost_primary: if conv.keeps_original { 0.0 } else { inv.bonus_hp },
                bonus_note: format!("+{gained_leth:.0} Lethality (traci {0:.0} bonus HP)", inv.bonus_hp),
            }
        }
        "no_mana_no_problem" => {
            let gained_ap = inv.item_mana * conv.rate;
            let amp_pct = bonus_f64(aug, "apAmpPct", 15.0);
            let amplified_ap = (inv.total_ap + gained_ap) * (amp_pct / 100.0);
            let ap_fit = (eff_ap_weight as f64 / 10.0) * 0.14;
            let base_fit = if champ.has_mana && matches!(eff_style, DamageStyle::Ap | DamageStyle::Support) {
                6.0
            } else if champ.has_mana {
                1.0
            } else {
                -20.0
            };
            let delta = (base_fit + (gained_ap + amplified_ap) * ap_fit)
                .round()
                .clamp(-24.0, 24.0) as i32;
            ConverterEval {
                delta,
                gained_primary: gained_ap,
                lost_primary: if conv.keeps_original { 0.0 } else { inv.item_mana },
                bonus_note: format!("+{gained_ap:.0} AP z {0:.0} many z itemów (+{amp_pct:.0}% AP)", inv.item_mana),
            }
        }
        "purist_caster" => {
            let gained_ah = inv.bonus_as_pct * conv.rate;
            let cdr_pct = bonus_f64(aug, "totalCdrPct", 10.0);
            let caster_fit = (w.ah as f64 / 10.0) * 10.0 + (cdr_pct * 0.4);
            let as_loss = (champ.auto_damage_share as f64 / 100.0) * 18.0
                + (inv.bonus_as_pct / 25.0) * (w.attack_speed as f64 / 10.0) * 3.5;
            let sword_bridge = if champ.damage_style == DamageStyle::Support { 9.0 } else { 0.0 };
            let ah_gain = (gained_ah / 5.0) * (w.ah as f64 / 10.0);
            let delta = (caster_fit + ah_gain + sword_bridge - as_loss)
                .round()
                .clamp(-24.0, 26.0) as i32;
            ConverterEval {
                delta,
                gained_primary: gained_ah,
                lost_primary: if conv.keeps_original { 0.0 } else { inv.bonus_as_pct },
                bonus_note: format!("+{gained_ah:.0} AH z AS (+{cdr_pct:.0}% CDR cap)"),
            }
        }
        "big_shot" => {
            // Single non-duplicated formula: total_as * convert_fraction * rate
            let frac = conv.convert_fraction.unwrap_or(0.75);
            let as_growth_pct = riot_growth(0.0, champ.base_stats.attack_speed_per_level, lvl);
            let total_as_pct = (100.0 + as_growth_pct + inv.bonus_as_pct).max(0.0);
            let gained_crit_dmg = total_as_pct * frac * conv.rate;
            let bonus_ad_flat = bonus_f64(aug, "adFlat", 40.0);
            let bonus_ad_pct = bonus_f64(aug, "bonusAdPct", 10.0);
            let bonus_crit_dmg = bonus_f64(aug, "critDmgPct", 35.0);
            let crit_fit = (w.crit as f64 / 10.0) * 16.0 + (w.ad as f64 / 10.0) * 8.0;
            let mage_pen = if matches!(champ.damage_style, DamageStyle::Ap | DamageStyle::Support)
                && w.crit <= 2
            {
                -18.0
            } else {
                0.0
            };
            let on_hit_loss = if champ.weights.on_hit >= 8 && w.crit <= 5 { -9.0 } else { 0.0 };
            let val = (gained_crit_dmg + bonus_crit_dmg) * (w.crit as f64 / 10.0) * 0.08
                + (bonus_ad_flat + inv.bonus_ad * bonus_ad_pct / 100.0) * (w.ad as f64 / 10.0) * 0.08;
            let delta = (crit_fit + val + mage_pen + on_hit_loss - 4.0)
                .round()
                .clamp(-24.0, 26.0) as i32;
            ConverterEval {
                delta,
                gained_primary: gained_crit_dmg,
                lost_primary: total_as_pct * frac,
                bonus_note: format!("+{gained_crit_dmg:.0}% crit dmg z AS (+{bonus_ad_flat:.0} AD, +{bonus_crit_dmg:.0}% crit dmg)"),
            }
        }
        "tickle_monster" => {
            let gained_as_pct = inv.bonus_ad * conv.rate;
            let (min_oh, max_oh) = conv
                .on_hit_dmg
                .map(|pair| (pair[0], pair[1]))
                .unwrap_or((5.0, 50.0));
            let oh_dmg = level_lerp(min_oh, max_oh, lvl);
            let aa_fit = (w.on_hit as f64 / 10.0) * 10.0 + (w.attack_speed as f64 / 10.0) * 7.0;
            let caster_loss = if w.lethality >= 8 && champ.auto_damage_share < 35 {
                -12.0
            } else {
                0.0
            };
            let ad_loss = inv.bonus_ad * (w.ad as f64 / 10.0) * 0.10;
            let scaling = (gained_as_pct / 30.0) * (w.attack_speed as f64 / 10.0)
                + (oh_dmg / 25.0) * (w.on_hit as f64 / 10.0);
            let delta = (aa_fit + scaling + caster_loss - ad_loss - 4.0)
                .round()
                .clamp(-20.0, 24.0) as i32;
            ConverterEval {
                delta,
                gained_primary: gained_as_pct,
                lost_primary: if conv.keeps_original { 0.0 } else { inv.bonus_ad },
                bonus_note: format!("+{gained_as_pct:.0}% AS z bonus AD (+{oh_dmg:.0} magic on-hit)"),
            }
        }
        _ => return None,
    };

    Some(eval)
}

/// Convenience helper loading global `data_v2/` for callers without a `&EngineDataV2` reference.
pub fn evaluate_converter_global(
    card_id: &str,
    champion_id: &str,
    level: u8,
    owned_item_ids: &[String],
) -> Option<ConverterEval> {
    let data = engine_data_v2();
    let aug = data.augments.get(card_id)?;
    let champ = data.champions.get(champion_id)?;
    let inv = aggregate_inventory_stats(data, champ, owned_item_ids);
    evaluate_converter(aug, champ, level, &inv)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base_stats_at_level_18_and_21_never_fake_bonus_ad() {
        let data = engine_data_v2();
        for cid in ["Ezreal", "Garen", "Senna"] {
            let champ = &data.champions[cid];
            let inv = aggregate_inventory_stats(data, champ, &[]);
            assert_eq!(inv.bonus_ad, 0.0, "{cid} with 0 items must have bonus_ad == 0");
            assert_eq!(inv.bonus_hp, 0.0);
            assert_eq!(inv.bonus_as_pct, 0.0);

            let s18 = compute_base_stats_at_level(champ, 18);
            let s21 = compute_base_stats_at_level(champ, 21);
            let s99 = compute_base_stats_at_level(champ, 99);
            assert_eq!(s99.level, 21);
            assert_eq!(s21.base_ad, s99.base_ad);
            if cid == "Senna" {
                assert_eq!(s18.base_ad, champ.base_stats.ad);
                assert_eq!(s21.base_ad, champ.base_stats.ad);
            } else {
                assert!(s18.base_ad > champ.base_stats.ad);
                assert!(s21.base_ad > s18.base_ad);
            }
        }
    }

    #[test]
    fn adaptive_force_converts_to_ap_for_mage_and_ad_for_ad_champ() {
        let data = engine_data_v2();
        let sword_divine = vec!["443060".to_string()]; // 110 Adaptive Force
        let mage_inv = aggregate_inventory_stats(data, &data.champions["Syndra"], &sword_divine);
        let ad_inv = aggregate_inventory_stats(data, &data.champions["Jinx"], &sword_divine);
        assert_eq!(mage_inv.bonus_ap, 110.0);
        assert_eq!(mage_inv.bonus_ad, 0.0);
        assert!((ad_inv.bonus_ad - 66.0).abs() < 0.01);
        assert_eq!(ad_inv.bonus_ap, 0.0);

        // Arena vouchers (e.g. 220008 Anvil Voucher) are ignored cleanly
        let voucher_inv =
            aggregate_inventory_stats(data, &data.champions["Syndra"], &["220008".to_string()]);
        assert_eq!(voucher_inv.bonus_ap, 0.0);
    }

    #[test]
    fn purist_caster_and_big_shot_differentiate_roles_without_double_fraction() {
        let data = engine_data_v2();
        let purist = &data.augments["purist_caster"];
        let big_shot = &data.augments["big_shot"];

        let soraka_inv =
            aggregate_inventory_stats(data, &data.champions["Soraka"], &["4011".to_string()]);
        let jinx_inv =
            aggregate_inventory_stats(data, &data.champions["Jinx"], &["3031".to_string()]);
        let syndra_inv =
            aggregate_inventory_stats(data, &data.champions["Syndra"], &["3089".to_string()]);

        let p_soraka = evaluate_converter(purist, &data.champions["Soraka"], 11, &soraka_inv).unwrap();
        let p_jinx = evaluate_converter(purist, &data.champions["Jinx"], 11, &jinx_inv).unwrap();
        assert!(
            p_soraka.delta > p_jinx.delta + 10,
            "Purist caster Soraka ({}) must beat Jinx ({})",
            p_soraka.delta,
            p_jinx.delta
        );

        let b_jinx = evaluate_converter(big_shot, &data.champions["Jinx"], 11, &jinx_inv).unwrap();
        let b_syndra =
            evaluate_converter(big_shot, &data.champions["Syndra"], 11, &syndra_inv).unwrap();
        assert!(
            b_jinx.delta > b_syndra.delta + 15,
            "Big Shot Jinx ({}) must heavily beat Syndra ({})",
            b_jinx.delta,
            b_syndra.delta
        );
        // Verify exact non-doubled math: at lvl 1 with 0 bonus AS, 100 * 0.75 * 0.67 = 50.25
        let b_lvl1 = evaluate_converter(big_shot, &data.champions["Jinx"], 1, &InventoryTotals::default()).unwrap();
        assert!(
            (b_lvl1.gained_primary - 50.25).abs() < 0.01,
            "Expected 50.25 crit dmg at 100% AS (0.75 * 0.67), got {}",
            b_lvl1.gained_primary
        );
    }

    #[test]
    fn no_mana_no_problem_and_mind_to_matter_exact_math() {
        let data = engine_data_v2();
        let nmp = &data.augments["no_mana_no_problem"];
        let mtm = &data.augments["mind_to_matter"];
        let veigar = &data.champions["Veigar"];

        let custom_inv = InventoryTotals {
            item_mana: 1000.0,
            bonus_ap: 100.0,
            total_ap: 100.0,
            ..Default::default()
        };
        let r_nmp = evaluate_converter(nmp, veigar, 11, &custom_inv).unwrap();
        assert!(
            (r_nmp.gained_primary - 100.0).abs() < 0.01,
            "1000 item mana must yield exactly 100 AP before +15% amp, got {}",
            r_nmp.gained_primary
        );
        assert!(r_nmp.delta > 0);

        let r_mtm = evaluate_converter(mtm, veigar, 11, &custom_inv).unwrap();
        assert!(r_mtm.gained_primary > 500.0);
        assert_eq!(r_mtm.lost_primary, 0.0, "Mind to Matter keeps original mana/AP");
        assert!(r_mtm.delta > 0);
    }

    #[test]
    fn tickle_monster_penalizes_lost_bonus_ad_on_jinx() {
        let data = engine_data_v2();
        let tm = &data.augments["tickle_monster"];
        let jinx = &data.champions["Jinx"];
        let inv_empty = aggregate_inventory_stats(data, jinx, &[]);
        let inv_ad = aggregate_inventory_stats(
            data,
            jinx,
            &["3031".into(), "3072".into(), "6676".into()],
        );
        let d_empty = evaluate_converter(tm, jinx, 15, &inv_empty).unwrap().delta;
        let d_ad = evaluate_converter(tm, jinx, 15, &inv_ad).unwrap().delta;
        assert!(
            d_ad <= d_empty,
            "tickle_monster w/ high AD items ({d_ad}) must not exceed empty inventory ({d_empty})"
        );
    }
}
