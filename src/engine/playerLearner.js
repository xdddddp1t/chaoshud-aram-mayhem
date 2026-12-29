/**
 * Lightweight JS adapter for Personal Player Learning (`v0.60.0`).
 * Full Bayesian match analytics & session summaries run natively in Rust
 * (`src-tauri/src/player_learner.rs` & `src-tauri/src/stats_engine.rs`).
 */
import { getChampionById, getBuildsForChampion, getItem } from './recommender';

export function inferBuiltArchetypeFromItems(championId, finalItems = [], fallbackBuildId = '', fallbackBuildName = '') {
  const champ = getChampionById(championId);
  if (!champ || !Array.isArray(finalItems) || finalItems.length < 2) {
    return { buildId: fallbackBuildId, buildName: fallbackBuildName };
  }
  const { preferred } = getBuildsForChampion(champ);
  if (!preferred || preferred.length < 2) return { buildId: fallbackBuildId, buildName: fallbackBuildName };
  const owned = new Set(finalItems.map(String));
  let best = null;
  let bestScore = 0;
  for (const b of preferred) {
    let sc = 0;
    for (const k of b.core || []) { const it = getItem(k); if (it && owned.has(String(it.id))) sc += 3; }
    for (const k of b.situational || []) { const it = getItem(k); if (it && owned.has(String(it.id))) sc += 1.5; }
    if (sc > bestScore) { bestScore = sc; best = b; }
  }
  return best && bestScore >= 3 ? { buildId: best.id, buildName: best.name } : { buildId: fallbackBuildId, buildName: fallbackBuildName };
}

export function buildPlayerLearningProfile(matchHistory = []) {
  const byChampion = {};
  const globalAugments = {};
  let totalGames = 0;
  let totalWins = 0;
  let gamesWithResult = 0;

  for (const m of matchHistory || []) {
    if (!m?.championId) continue;
    totalGames++;
    const isWin = m.result === 'Win';
    const isLoss = m.result === 'Lose';
    if (isWin) totalWins++;
    if (isWin || isLoss) gamesWithResult++;
    const kda = (Number(m.kills || 0) + Number(m.assists || 0)) / Math.max(1, Number(m.deaths || 0));
    const inf = inferBuiltArchetypeFromItems(m.championId, m.finalItems || [], m.buildId || '', m.buildName || '');
    const bid = inf.buildId || m.buildId || '';
    if (!byChampion[m.championId]) {
      byChampion[m.championId] = {
        championId: m.championId, games: 0, wins: 0, ratedGames: 0, kdaSum: 0, builds: {}, augments: {}
      };
    }
    const ch = byChampion[m.championId];
    ch.games++;
    if (isWin) ch.wins++;
    if (isWin || isLoss) ch.ratedGames++;
    ch.kdaSum += kda;
    if (bid) {
      if (!ch.builds[bid]) {
        ch.builds[bid] = { buildId: bid, buildName: inf.buildName || bid, games: 0, wins: 0, ratedGames: 0, kdaSum: 0 };
      }
      const b = ch.builds[bid];
      b.games++;
      if (isWin) b.wins++;
      if (isWin || isLoss) b.ratedGames++;
      b.kdaSum += kda;
    }
    for (const aid of m.pickedAugmentIds || []) {
      for (const map of [ch.augments, globalAugments]) {
        if (!map[aid]) {
          map[aid] = { games: 0, wins: 0, ratedGames: 0 };
        }
        const a = map[aid];
        a.games++;
        if (isWin) a.wins++;
        if (isWin || isLoss) a.ratedGames++;
      }
    }
  }

  return {
    totalGames,
    totalWins,
    gamesWithResult,
    overallWinRate: gamesWithResult > 0 ? Math.round((totalWins / gamesWithResult) * 100) : null,
    byChampion,
    globalAugments
  };
}

export function getLearnedBuildForChampion(profile, championId, preferredBuilds = []) {
  const ch = profile?.byChampion?.[championId];
  if (!ch || !ch.builds) return null;
  let best = null;
  let bestScore = -1;
  for (const b of Object.values(ch.builds)) {
    if (b.games < 2) continue;
    const match = preferredBuilds.find((pb) => pb.id === b.buildId);
    if (!match) continue;
    const wr = b.ratedGames > 0 ? (b.wins + 2.5) / (b.ratedGames + 5) : 0.5;
    const sc = wr * 100 + Math.min(10, b.games * 1.5);
    if (sc > bestScore) { bestScore = sc; best = { build: match, games: b.games, wins: b.wins, ratedGames: b.ratedGames }; }
  }
  return best;
}
