/**
 * Thin JS adapter for ARAM skill orders (`v0.60.0`).
 * Full schedule & live recommendation logic lives in `src-tauri/src/skill_orders.rs`
 * using the shared `skillOrders.json` dataset.
 */
import skillOrdersData from './skillOrders.json';

const DEFAULT_SKILL_PRIORITY = skillOrdersData.defaultPriority || {};
const BUILD_SKILL_OVERRIDES = skillOrdersData.buildOverrides || {};
const FREE_R_AT_LV1 = new Set(['Elise', 'Nidalee', 'Karma', 'Jayce', 'Udyr']);
const SIX_RANK_BASICS = new Set(['Jayce', 'Udyr']);

export function getSkillPriority(championId, buildTemplate) {
  const bid = buildTemplate?.id || '';
  if (bid && BUILD_SKILL_OVERRIDES[championId]?.[bid]) {
    return BUILD_SKILL_OVERRIDES[championId][bid];
  }
  return DEFAULT_SKILL_PRIORITY[championId] || ['Q', 'W', 'E'];
}

export function buildSkillSchedule(championId, buildTemplate) {
  const prio = getSkillPriority(championId, buildTemplate);
  const isUdyr = championId === 'Udyr';
  const isJayce = championId === 'Jayce';
  const freeR = FREE_R_AT_LV1.has(championId);
  const maxBasic = SIX_RANK_BASICS.has(championId) ? 6 : 5;
  const udyrOrder = prio.includes('R') ? ['R', 'W', 'E', 'Q'] : ['Q', 'W', 'E', 'R'];
  const ranks = { Q: 0, W: 0, E: 0, R: freeR && !isUdyr ? 1 : 0 };
  const schedule = [];

  for (let lv = 1; lv <= 18; lv++) {
    let pick = null;
    if (isUdyr) {
      pick = lv <= 3 ? udyrOrder[lv - 1] : udyrOrder.find((s) => ranks[s] < maxBasic && lv >= ranks[s] * 2 + 1);
    } else if (isJayce) {
      pick = lv <= 3 ? prio[lv - 1] : prio.find((s) => ranks[s] < 6);
    } else {
      const maxR = freeR ? 4 : 3;
      const rUnlock = freeR
        ? ranks.R === 1 ? 6 : ranks.R === 2 ? 11 : ranks.R === 3 ? 16 : 99
        : ranks.R === 0 ? 6 : ranks.R === 1 ? 11 : ranks.R === 2 ? 16 : 99;
      if (lv >= rUnlock && ranks.R < maxR) pick = 'R';
      else if (lv <= 3) pick = prio.find((s) => ranks[s] === 0) || prio[0];
      else pick = prio.find((s) => ranks[s] < Math.min(maxBasic, Math.ceil(lv / 2)));
    }
    pick = pick || prio.find((s) => ranks[s] < maxBasic) || prio[0];
    ranks[pick] = (ranks[pick] || 0) + 1;
    schedule.push(pick);
  }
  return {
    priority: isUdyr ? udyrOrder : isJayce ? prio : ['R', ...prio],
    basicPriority: prio,
    schedule
  };
}

export function getNextSkillRecommendation(championId, buildTemplate, liveAbilities) {
  const info = buildSkillSchedule(championId, buildTemplate);
  if (!liveAbilities?.level || liveAbilities.level <= 0) {
    return { ...info, nextSkill: info.basicPriority[0], unspentPoints: 0, ranks: { Q: 0, W: 0, E: 0, R: 0 }, level: 0 };
  }
  const lv = Number(liveAbilities.level) || 1;
  const ranks = { Q: Number(liveAbilities.q || 0), W: Number(liveAbilities.w || 0), E: Number(liveAbilities.e || 0), R: Number(liveAbilities.r || 0) };
  const freeR = FREE_R_AT_LV1.has(championId);
  const maxBasic = SIX_RANK_BASICS.has(championId) ? 6 : 5;
  const spent = ranks.Q + ranks.W + ranks.E + (freeR ? Math.max(0, ranks.R - 1) : ranks.R);
  const unspentPoints = Math.max(0, Math.min(18, lv) - spent);
  if (unspentPoints === 0) return { ...info, nextSkill: null, unspentPoints: 0, ranks, level: lv };

  const prio = info.basicPriority;
  const allowedR = freeR ? (lv >= 16 ? 4 : lv >= 11 ? 3 : lv >= 6 ? 2 : 1) : (lv >= 16 ? 3 : lv >= 11 ? 2 : lv >= 6 ? 1 : 0);
  let nextSkill = null;
  if (championId === 'Udyr') {
    nextSkill = info.priority.find((s) => ranks[s] < maxBasic && lv >= ranks[s] * 2 + 1) || null;
  } else if (championId === 'Jayce') {
    nextSkill = prio.find((s) => ranks[s] === 0) || prio.find((s) => ranks[s] < 6) || null;
  } else if (ranks.R < allowedR) {
    nextSkill = 'R';
  } else {
    nextSkill = prio.find((s) => ranks[s] === 0) || prio.find((s) => ranks[s] < Math.min(maxBasic, Math.ceil(lv / 2))) || null;
  }
  return { ...info, nextSkill: nextSkill || prio.find((s) => ranks[s] < maxBasic) || null, unspentPoints, ranks, level: lv };
}
