/**
 * Lightweight JS helpers & adapters for live match UI (`v0.60.0`).
 * Heavy enemy comp, power-spike, wipe-advantage and EV reroll math lives in Rust
 * (`src-tauri/src/match_logic.rs`, `src-tauri/src/live_match.rs`, `src-tauri/src/card_engine/`).
 */
import combosData from '../data/combos.json';
import {
  getChampionById,
  getChampionByKey,
  findChampionByName,
  getItem,
  getItemByNumericId
} from './recommender';
import { evaluateRerollDecision } from './cardEngineV40';

export const TIER2_BOOTS_IDS = new Set([
  '3006', '3009', '3020', '3047', '3111', '3158', '3010', '3013',
  '3170', '3171', '3172', '3173', '3174', '3175', '3176'
]);

const LIVE_HEAL_IDS = new Set([6610, 3072, 3153, 4633, 3065, 6617, 3074, 6630]);
const LIVE_SHIELD_IDS = new Set([3053, 6692, 3040, 6673, 2504, 3121, 3190]);
const LIVE_ARMOR_IDS = new Set([3075, 3143, 3110, 3068, 3026, 3047, 2502, 3742, 6665, 3157]);
const LIVE_MR_IDS = new Set([2504, 3065, 4401, 3111, 3091, 3156, 3102, 6665]);
const LIVE_HP_TANK_IDS = new Set([3084, 3083, 6665, 2502, 3068, 6664, 3119, 3121]);

function normOwnedSet(ids = []) {
  const s = new Set();
  for (const raw of ids || []) {
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) continue;
    s.add(String(n));
    if (n >= 220000 && n < 230000) s.add(String(n - 220000));
  }
  return s;
}

export function formatDuration(sec = 0) {
  const s = Math.max(0, Math.floor(Number(sec || 0)));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

export function analyzeTeamComposition(allyIdentifiers = [], currentChampion = null, preferredBuilds = []) {
  const champs = [];
  const seen = new Set();
  const push = (c) => { if (c && !seen.has(c.id)) { seen.add(c.id); champs.push(c); } };
  if (currentChampion) push(currentChampion);
  for (const id of allyIdentifiers || []) {
    if (typeof id === 'number' || /^\d+$/.test(String(id))) push(getChampionByKey(Number(id)));
    else push(getChampionById(id) || findChampionByName(id));
  }

  let apCount = 0, adCount = 0, tankCount = 0, otherTankCount = 0, enchanterCount = 0, ccCount = 0;
  for (const c of champs) {
    const p = (c.builds || c.preferredBuilds || [])[0] || '';
    const isMe = currentChampion && c.id === currentChampion.id;
    if (p.startsWith('ap_')) apCount++;
    else if (p.includes('tank')) { tankCount++; if (!isMe) otherTankCount++; }
    else if (p.includes('enchanter')) { enchanterCount++; apCount += 0.5; }
    else adCount++;
    if (c.kit?.hasHardCC || (c.threats || []).includes('heavy_cc')) ccCount++;
  }
  const dmgTot = Math.max(1, apCount + adCount);
  const apPct = Math.round((apCount / dmgTot) * 100);
  const adPct = 100 - apPct;
  const alerts = [];
  let recommendedBuild = null;

  if (champs.length >= 3) {
    if (tankCount === 0) {
      alerts.push({ tone: 'warn', text: 'Brak tanka w drużynie — rozważ build Tank / Bruiser.' });
      recommendedBuild = preferredBuilds.find((b) => (b.id || '').includes('tank') || (b.id || '').includes('bruiser')) || null;
    } else if (apCount === 0) {
      alerts.push({ tone: 'warn', text: 'Pełny skład AD — wróg złoży pancerz, build AP ma ogromną wartość.' });
      recommendedBuild = preferredBuilds.find((b) => b.damageType === 'AP') || null;
    } else if (adCount === 0) {
      alerts.push({ tone: 'warn', text: 'Pełny skład AP — wróg złoży MR, rozważ AD lub wczesne przebicie.' });
      recommendedBuild = preferredBuilds.find((b) => b.damageType === 'AD') || null;
    }
  }
  return {
    teamSize: champs.length, champions: champs, apCount, adCount, apPct, adPct,
    tankCount, otherTankCount, enchanterCount, ccCount, alerts, recommendedBuild
  };
}

export function getLobbyCandidateTag(candidateChamp, teamAnalysis) {
  if (!candidateChamp || !teamAnalysis || teamAnalysis.teamSize < 2) return null;
  const k = candidateChamp.kit || {};
  const th = candidateChamp.threats || [];
  const primary = (candidateChamp.builds || candidateChamp.preferredBuilds || [])[0] || '';
  if ((teamAnalysis.otherTankCount === 0 || teamAnalysis.tankCount === 0) && (th.includes('tanky') || primary.includes('tank') || k.isArmorTank)) return { label: '+TANK', tone: 'good' };
  if (teamAnalysis.apCount >= 3 && (primary.startsWith('ad') || primary.startsWith('adc'))) return { label: '+AD', tone: 'good' };
  if (teamAnalysis.adCount >= 3 && primary.startsWith('ap_')) return { label: '+AP', tone: 'good' };
  if (teamAnalysis.ccCount <= 1 && (k.hasHardCC || th.includes('heavy_cc'))) return { label: '+CC', tone: 'good' };
  if (teamAnalysis.enchanterCount === 0 && k.hasAllySupport) return { label: '+SUPP', tone: 'good' };
  return null;
}

export function detectAdaptiveBuild(preferredBuilds = [], selectedBuild = null, playerItemIds = []) {
  if (!selectedBuild || !Array.isArray(preferredBuilds) || preferredBuilds.length < 2) return null;
  const owned = normOwnedSet(playerItemIds);
  if (owned.size === 0) return null;
  const hitsOf = (b) => (b.core || []).filter((k) => { const it = getItem(k); return it && owned.has(String(it.id)); }).length;
  const curHits = hitsOf(selectedBuild);
  let best = null;
  let bestHits = curHits + 1;
  for (const b of preferredBuilds) {
    if (b.id === selectedBuild.id) continue;
    const h = hitsOf(b);
    if (h >= 2 && h > bestHits) { bestHits = h; best = b; }
  }
  return best;
}

export function getNextBuyRecommendation(selectedBuild, playerItemIds = [], currentGold = 0, counters = [], adaptedItems = []) {
  if (!selectedBuild) return null;
  const owned = normOwnedSet(playerItemIds);
  const hasTier2Boots = [...TIER2_BOOTS_IDS].some((id) => owned.has(id));
  const gold = Math.max(0, Math.floor(Number(currentGold || 0)));

  const queue = [];
  const seenIds = new Set();
  const pushItem = (it, slotLabel, reason = '', urgent = false) => {
    if (!it?.id || seenIds.has(String(it.id)) || owned.has(String(it.id))) return;
    if (TIER2_BOOTS_IDS.has(String(it.id)) && hasTier2Boots) return;
    seenIds.add(String(it.id));
    queue.push({ item: it, slotLabel, reason, urgent, cost: Number(it.gold || 0), canAfford: gold >= Number(it.gold || 0) });
  };

  for (const a of adaptedItems || []) pushItem(a.item, 'Pod Kartę', a.reason, true);
  const coreItems = (selectedBuild.core || []).map(getItem).filter(Boolean);
  if (coreItems[0]) pushItem(coreItems[0], 'Core #1', 'Pierwszy kluczowy przedmiot');
  const bootsItem = (selectedBuild.boots || []).map(getItem).filter(Boolean)[0];
  if (bootsItem && !hasTier2Boots) pushItem(bootsItem, 'Buty', 'Buty Tier 2');
  for (let i = 1; i < coreItems.length; i++) pushItem(coreItems[i], `Core #${i + 1}`, 'Główny Core Build');
  for (const c of (counters || []).filter((x) => x.priority === 'HIGH').slice(0, 1)) {
    if (c.items?.[0]) pushItem(c.items[0], 'Kontra', c.reason, true);
  }
  for (const k of selectedBuild.situational || []) pushItem(getItem(k), 'Sytuacyjny', 'Domknięcie buildu');

  const next = queue[0] || null;
  const missingGold = next ? Math.max(0, next.cost - gold) : 0;
  const canAfford = Boolean(next?.canAfford);
  return {
    nextItem: next?.item || null,
    slotLabel: next?.slotLabel || 'Pełny build',
    reason: next?.reason || '',
    urgent: Boolean(next?.urgent),
    gold,
    currentGold: gold,
    goldMissing: missingGold,
    missingGold,
    canAffordNow: canAfford,
    canAfford,
    hasTier2Boots,
    upcoming: queue.slice(0, 4)
  };
}

export function getAugmentMilestoneInfo(level = 0, pickedCount = 0, liveStats = null) {
  const milestones = [3, 7, 11, 15];
  const lv = Number(level || 0);
  const unlockedByLevel = milestones.filter((m) => lv >= m).length;
  const nextAugLevel = milestones.find((m) => lv < m) || null;
  const statAlerts = [];
  if (liveStats) {
    const ah = Number(liveStats.abilityHaste || 0);
    const crit = Number(liveStats.critChance || 0);
    if (ah >= 380) statAlerts.push({ tone: 'warn', text: `Masz ${ah} Haste (blisko limitu 500)!` });
    if (crit >= 100) statAlerts.push({ tone: 'good', text: '100% Kryta — kolejne karty krytowe wzmacniają obrażenia krytów!' });
  }
  return {
    level: lv,
    maxSlots: 4,
    unlockedByLevel,
    pickedCount,
    nextAugLevel,
    levelsToNext: nextAugLevel ? Math.max(0, nextAugLevel - lv) : 0,
    hasUnclaimedCard: lv >= 3 && unlockedByLevel > pickedCount,
    statAlerts
  };
}

export function getRecommendedLobbySpells(champion, selectedBuild = null, settings = {}) {
  const isMelee = champion?.rangeType === 'melee';
  const dmg = selectedBuild?.damageType || 'AD';
  const flashKey = settings?.flashSlot === 'D' ? 4 : 4;
  const secondary = isMelee ? 32 : dmg === 'Enchanter' ? 3 : dmg === 'AP' ? 21 : 7; // Mark(32), Exhaust(3), Barrier(21), Heal(7)
  return settings?.flashSlot === 'D'
    ? { spell1Id: flashKey, spell2Id: secondary }
    : { spell1Id: secondary, spell2Id: flashKey };
}

export function getChampionDeepProfile(champion, rankedAugments = [], selectedBuild = null) {
  if (!champion) return null;
  const topAugs = (rankedAugments || []).filter((a) => !a.isHardTrap).slice(0, 6);
  const traps = (rankedAugments || []).filter((a) => a.isHardTrap).slice(0, 4);
  return {
    championId: champion.id,
    buildName: selectedBuild?.name || '',
    topAugments: topAugs,
    avoidAugments: traps,
    aramModifiers: champion.aramModifiers || {}
  };
}

export function getExploreCombos(rankedAugments = [], pickedAugmentIds = []) {
  const byEn = new Map((rankedAugments || []).map((a) => [String(a.name || '').toLowerCase(), a]));
  const pickedSet = new Set(pickedAugmentIds || []);
  const out = [];
  for (const c of combosData || []) {
    const aAugs = (c.a || []).map((n) => byEn.get(String(n).toLowerCase())).filter(Boolean);
    const bAugs = (c.b || []).map((n) => byEn.get(String(n).toLowerCase())).filter(Boolean);
    if (!aAugs.length || !bAugs.length) continue;
    const hasA = aAugs.some((x) => pickedSet.has(x.id));
    const hasB = bAugs.some((x) => pickedSet.has(x.id));
    const completed = hasA && hasB;
    const partial = (hasA && !hasB) || (!hasA && hasB);
    const status = completed ? 'completed' : partial ? 'ready' : 'available';
    const topAScore = Math.max(...aAugs.map((x) => Number(x.score || 60)));
    const topBScore = Math.max(...bAugs.map((x) => Number(x.score || 60)));
    const champFitScore = Math.min(99, Math.round((topAScore + topBScore) / 2 + (c.bonus || 15) * 0.25));
    out.push({
      id: `${aAugs[0].id}__${bAugs[0].id}`,
      label: c.label || `${aAugs[0].namePl || aAugs[0].name} + ${bAugs[0].namePl || bAugs[0].name}`,
      whyPl: c.whyPl || '',
      bonus: c.bonus || 20,
      aAugs,
      bAugs,
      cardA: aAugs[0],
      cardB: bAugs[0],
      status,
      completed,
      partial,
      champFitScore,
      score: champFitScore
    });
  }
  return out.sort((a, b) => Number(b.completed) - Number(a.completed) || Number(b.partial) - Number(a.partial) || b.champFitScore - a.champFitScore);
}

export function getRerollVerdict(slotAugment, allSlots = [], rankedAugments = [], options = {}) {
  return evaluateRerollDecision(slotAugment, allSlots, rankedAugments, options);
}

export function getComboHuntTargets(pickedAugmentIds = [], currentTier = null, rankedAugments = []) {
  if (!pickedAugmentIds?.length || !rankedAugments?.length) return [];
  const pickedSet = new Set(pickedAugmentIds);
  const byEn = new Map(rankedAugments.map((a) => [a.name.toLowerCase(), a]));
  const pickedNames = new Set(rankedAugments.filter((a) => pickedSet.has(a.id)).map((a) => a.name.toLowerCase()));
  const seen = new Set();
  const targets = [];
  for (const c of combosData || []) {
    const hitA = (c.a || []).some((n) => pickedNames.has(n.toLowerCase()));
    const hitB = (c.b || []).some((n) => pickedNames.has(n.toLowerCase()));
    if (hitA === hitB) continue;
    for (const targetName of hitA ? c.b : c.a) {
      const aug = byEn.get(targetName.toLowerCase());
      if (!aug || pickedSet.has(aug.id) || seen.has(aug.id)) continue;
      if (currentTier && aug.tier !== currentTier) continue;
      seen.add(aug.id);
      targets.push({ augment: aug, bonus: c.bonus || 20, label: c.label || '' });
    }
  }
  return targets.sort((a, b) => b.bonus - a.bonus).slice(0, 4);
}

const SPIKE_DEFS = [
  [3084, 'Stalowe Serce', 'Nie dawaj darmowych stacków — kup %HP.'],
  [3089, 'Kapelusz Rabadona', 'Duży spike AP — rozważ MR (Kaenic / Banshee).'],
  [3031, 'Ostrze Nieskończoności', 'Krytyki x2 — Randuin / Mroźne Serce.'],
  [6653, 'Udręka Liandry', 'Burn %HP — unikaj długiego poke przed walką.'],
  [6665, "Jak'Sho", 'Wysokie odporności — przebicie (Void / Dominik).']
];

export function detectEnemyPowerSpikes(enemyRoster = [], seenKeysSet, _yourBuild = null, seedOnly = false) {
  const alerts = [];
  for (const e of enemyRoster || []) {
    const items = (e.items || []).map(Number);
    for (const [id, namePl, tip] of SPIKE_DEFS) {
      if (!items.includes(id)) continue;
      const key = `${e.championName || e.championId}_${id}`;
      if (seenKeysSet?.has(key)) continue;
      seenKeysSet?.add(key);
      if (!seedOnly) alerts.push({ key, championName: e.championName || e.championId, itemId: id, title: `${e.championName || e.championId}: ${namePl}`, tip });
    }
  }
  return alerts;
}

export function getTeamWipeAdvantage(liveRoster = [], elapsedSecSinceSync = 0) {
  const allies = (liveRoster || []).filter((p) => p.isAlly);
  const enemies = (liveRoster || []).filter((p) => !p.isAlly);
  const alive = (list) => list.filter((p) => !p.isDead || Math.max(0, Number(p.respawnTimer || 0) - elapsedSecSinceSync) <= 0.5).length;
  const alliesAlive = alive(allies);
  const enemiesAlive = alive(enemies);
  const diff = alliesAlive - enemiesAlive;
  const deadTimers = enemies.filter((p) => p.isDead).map((p) => Math.max(0, Math.round(Number(p.respawnTimer || 0) - elapsedSecSinceSync))).filter((t) => t > 0);
  const nextRespawn = deadTimers.length ? Math.min(...deadTimers) : 0;
  let callout = null;
  if (enemies.length > 0 && enemiesAlive === 0 && alliesAlive >= 2) callout = `ACE! Pushuj wieżę (${nextRespawn}s do odrodzenia)`;
  else if (diff >= 2 && alliesAlive >= 3) callout = `Przewaga ${alliesAlive}v${enemiesAlive} — wymuś wieżę!`;
  else if (diff <= -2 && enemiesAlive >= 3) callout = `Osłabienie ${alliesAlive}v${enemiesAlive} — broń pod wieżą!`;
  return { alliesAlive, enemiesAlive, advantage: diff, nextEnemyRespawnSec: nextRespawn, callout };
}

export function classifyEnemyLiveBuild(champion, liveItemIds = []) {
  const ids = (liveItemIds || []).map(Number).filter((x) => x > 0 && x !== 2052);
  const set = new Set(ids);
  const count = (s) => [...s].filter((id) => set.has(id)).length;
  const armorItems = count(LIVE_ARMOR_IDS);
  const mrItems = count(LIVE_MR_IDS);
  const healItems = count(LIVE_HEAL_IDS);
  const shieldItems = count(LIVE_SHIELD_IDS);
  const tankItems = count(LIVE_HP_TANK_IDS);
  const completedCount = ids.filter((id) => { const it = getItemByNumericId(id); return it && Number(it.gold || 0) >= 2100 && !TIER2_BOOTS_IDS.has(String(id)); }).length;

  let key = (champion?.builds || [])[0] || 'ad_bruiser';
  let label = 'Standardowy';
  let tone = 'neutral';
  if (tankItems >= 2 || armorItems + mrItems >= 2) { key = 'hp_tank'; label = 'Tank / HP'; tone = 'tank'; }
  else if (healItems >= 2) { key = 'drain_heal'; label = 'Leczenie / Drain'; tone = 'heal'; }
  else if (key.startsWith('ap_')) { label = 'AP Burst'; tone = 'ap'; }
  else if (key.startsWith('adc')) { label = 'ADC Crit'; tone = 'ad'; }
  else { label = 'AD / Bruiser'; tone = 'ad'; }

  return { key, label, tone, fromLiveItems: completedCount >= 2, isOffMeta: false, completedCount, armorItems, mrItems, healItems, shieldItems };
}

export function analyzeLiveMatchState(liveRoster = [], gameTimeSec = 0, yourBuild = null) {
  const allies = (liveRoster || []).filter((p) => p.isAlly);
  const enemies = (liveRoster || []).filter((p) => !p.isAlly);
  let allyKills = 0, allyDeaths = 0, allyAssists = 0, enemyKills = 0, enemyDeaths = 0, enemyAssists = 0;
  let hpTankCount = 0, rangedCount = 0, meleeCount = 0, healDrainCount = 0, shieldCount = 0, squishyCount = 0;
  let allyMvp = null, enemyThreat = null;

  for (const p of allies) {
    allyKills += Number(p.kills || 0); allyDeaths += Number(p.deaths || 0); allyAssists += Number(p.assists || 0);
    const kda = (Number(p.kills || 0) + Number(p.assists || 0)) / Math.max(1, Number(p.deaths || 0));
    if (!allyMvp || kda > Number(allyMvp.kdaRatio)) allyMvp = { ...p, champ: findChampionByName(p.championName), kdaRatio: kda.toFixed(1) };
  }
  for (const p of enemies) {
    enemyKills += Number(p.kills || 0); enemyDeaths += Number(p.deaths || 0); enemyAssists += Number(p.assists || 0);
    const ch = findChampionByName(p.championName);
    const cls = classifyEnemyLiveBuild(ch, p.items || [], yourBuild);
    if (ch?.rangeType === 'ranged') rangedCount++; else meleeCount++;
    if (cls.key === 'hp_tank' || (ch?.threats || []).includes('tanky')) hpTankCount++; else squishyCount++;
    if (cls.healItems >= 1 || (ch?.threats || []).includes('healing')) healDrainCount++;
    if (cls.shieldItems >= 1 || (ch?.threats || []).includes('shields')) shieldCount++;
    const kda = (Number(p.kills || 0) + Number(p.assists || 0)) / Math.max(1, Number(p.deaths || 0));
    if (!enemyThreat || kda > Number(enemyThreat.kdaRatio)) enemyThreat = { ...p, champ: ch, kdaRatio: kda.toFixed(1) };
  }

  return {
    matchTimeSec: Math.max(0, Math.floor(Number(gameTimeSec || 0))),
    matchTimeFormatted: formatDuration(gameTimeSec),
    allyKills, allyDeaths, allyAssists, enemyKills, enemyDeaths, enemyAssists,
    killDiff: allyKills - enemyKills,
    alliesAlive: allies.filter((p) => !p.isDead).length,
    enemiesAlive: enemies.filter((p) => !p.isDead).length,
    allyMvp,
    enemyThreat,
    liveEnemyProfile: { hpTankCount, rangedCount, meleeCount, healDrainCount, shieldCount, squishyCount }
  };
}

export function getEnemyWeaknessProfile(champion, liveItemIds = [], yourBuild = null) {
  if (!champion) return null;
  const dmg = yourBuild?.damageType || 'AP';
  const liveBuild = classifyEnemyLiveBuild(champion, liveItemIds, yourBuild);
  const weaknesses = [];
  const counterItems = [];
  const addItem = (k) => { const it = getItem(k); if (it && !counterItems.some((x) => x.id === it.id)) counterItems.push(it); };

  if (liveBuild.key === 'hp_tank' || (champion.threats || []).includes('tanky')) {
    weaknesses.push('Słaby na obrażenia %HP i przebicie odporności.');
    addItem(dmg === 'AP' ? 'liandry_s_torment' : 'lord_dominik_s_regards');
    addItem(dmg === 'AP' ? 'void_staff' : 'blade_of_the_ruined_king');
  }
  if (liveBuild.healItems >= 1 || (champion.threats || []).includes('healing')) {
    weaknesses.push('Wymaga Głębokich Ran (Anty-Heal).');
    addItem(dmg === 'AP' ? 'morellonomicon' : dmg === 'Tank' ? 'thornmail' : 'mortal_reminder');
  }
  if (liveBuild.shieldItems >= 1 || (champion.threats || []).includes('shields')) {
    weaknesses.push('Silne tarcze — wysoka wartość Serpent\'s Fang / burstu.');
    if (dmg === 'AD') addItem('serpent_s_fang');
  }
  if (weaknesses.length === 0) weaknesses.push('Standardowy profil — trzymaj się Core Buildu.');

  return {
    weaknesses: weaknesses.slice(0, 4),
    counterItems: counterItems.slice(0, 3),
    threatLevel: liveBuild.completedCount >= 3 ? 'HIGH' : 'MEDIUM',
    liveBuild,
    aramkit: champion.aramkit || null
  };
}
