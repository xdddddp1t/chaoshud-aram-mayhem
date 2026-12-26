import {
  ALL_AUGMENTS,
  getChampionById,
  getBuildsForChampion,
  getItem
} from './recommender';

const AUG_BY_ID = Object.fromEntries(ALL_AUGMENTS.map((a) => [a.id, a]));

/**
 * Infers which build template the player ACTUALLY built from their final bought items
 * (even if they forgot to manually switch the build tab during the match!).
 */
export function inferBuiltArchetypeFromItems(championId, finalItems = [], fallbackBuildId = '', fallbackBuildName = '') {
  const champ = getChampionById(championId);
  if (!champ || !Array.isArray(finalItems) || finalItems.length < 2) {
    return { buildId: fallbackBuildId, buildName: fallbackBuildName };
  }
  const { preferred } = getBuildsForChampion(champ);
  if (!preferred || preferred.length < 2) {
    return { buildId: fallbackBuildId, buildName: fallbackBuildName };
  }

  const owned = new Set(finalItems.map(String));
  let best = null;
  let bestScore = 0;

  for (const b of preferred) {
    let sc = 0;
    for (const k of b.core || []) {
      const it = getItem(k);
      if (it && owned.has(String(it.id))) sc += 3;
    }
    for (const k of b.situational || []) {
      const it = getItem(k);
      if (it && owned.has(String(it.id))) sc += 1.5;
    }
    for (const k of b.boots || []) {
      const it = getItem(k);
      if (it && owned.has(String(it.id))) sc += 1;
    }
    if (sc > bestScore) {
      bestScore = sc;
      best = b;
    }
  }

  if (best && bestScore >= 3) {
    return { buildId: best.id, buildName: best.name };
  }
  return { buildId: fallbackBuildId, buildName: fallbackBuildName };
}

/**
 * Deeply analyzes played ARAM: Mayhem matches to learn:
 * - Actual built archetype per champion (cross-checked against final items bought!)
 * - Personal favorite items & winrate per champion
 * - Personal augment affinity & best/worst performing cards
 * - Winrate against enemy comp archetypes (vs Tanks, vs Heal, vs Poke, vs Assassins)
 * - Actionable Polish coaching insights
 */
export function buildPlayerLearningProfile(matchHistory = []) {
  const byChampion = {};
  const globalAugments = {};
  const styleCounts = { AP: 0, AD: 0, Tank: 0, Enchanter: 0 };
  const vsArchetypes = {
    tanks: { label: 'vs Tanki (≥2)', games: 0, wins: 0 },
    healing: { label: 'vs Leczenie (≥2)', games: 0, wins: 0 },
    poke: { label: 'vs Zasięgowi / Poke (≥4)', games: 0, wins: 0 },
    assassins: { label: 'vs Zabójcy (≥2)', games: 0, wins: 0 }
  };

  let totalGames = 0;
  let totalWins = 0;
  let gamesWithResult = 0;

  for (const m of matchHistory || []) {
    if (!m || !m.championId) continue;
    totalGames++;
    const isWin = m.result === 'Win';
    const isLoss = m.result === 'Lose';
    if (isWin) totalWins++;
    if (isWin || isLoss) gamesWithResult++;

    const kda = (Number(m.kills || 0) + Number(m.assists || 0)) / Math.max(1, Number(m.deaths || 0));

    // Use real item-inferred build when final items exist!
    const inferred = inferBuiltArchetypeFromItems(
      m.championId,
      m.finalItems || [],
      m.buildId || '',
      m.buildName || ''
    );
    const bid = inferred.buildId || m.buildId || '';
    const bname = inferred.buildName || m.buildName || bid;

    if (!byChampion[m.championId]) {
      byChampion[m.championId] = {
        championId: m.championId,
        games: 0,
        wins: 0,
        ratedGames: 0,
        kdaSum: 0,
        builds: {},
        items: {},
        augments: {}
      };
    }
    const ch = byChampion[m.championId];
    ch.games++;
    if (isWin) ch.wins++;
    if (isWin || isLoss) ch.ratedGames++;
    ch.kdaSum += kda;

    if (bid.includes('tank')) styleCounts.Tank++;
    else if (bid.includes('enchanter')) styleCounts.Enchanter++;
    else if (bid.startsWith('ap_')) styleCounts.AP++;
    else if (bid) styleCounts.AD++;

    if (bid) {
      if (!ch.builds[bid]) {
        ch.builds[bid] = {
          buildId: bid,
          buildName: bname,
          games: 0,
          wins: 0,
          ratedGames: 0,
          kdaSum: 0
        };
      }
      const bs = ch.builds[bid];
      bs.games++;
      if (isWin) bs.wins++;
      if (isWin || isLoss) bs.ratedGames++;
      bs.kdaSum += kda;
    }

    for (const rawId of m.finalItems || []) {
      const num = Number(rawId);
      if (!num || num === 2052) continue;
      const sid = String(num);
      if (!ch.items[sid]) ch.items[sid] = { itemId: num, games: 0, wins: 0 };
      ch.items[sid].games++;
      if (isWin) ch.items[sid].wins++;
    }

    for (const aid of m.pickedAugmentIds || []) {
      if (!aid) continue;
      if (!ch.augments[aid]) {
        ch.augments[aid] = { games: 0, wins: 0, ratedGames: 0, kdaSum: 0 };
      }
      ch.augments[aid].games++;
      if (isWin) ch.augments[aid].wins++;
      if (isWin || isLoss) ch.augments[aid].ratedGames++;
      ch.augments[aid].kdaSum += kda;

      if (!globalAugments[aid]) {
        globalAugments[aid] = { augId: aid, games: 0, wins: 0, ratedGames: 0, kdaSum: 0 };
      }
      globalAugments[aid].games++;
      if (isWin) globalAugments[aid].wins++;
      if (isWin || isLoss) globalAugments[aid].ratedGames++;
      globalAugments[aid].kdaSum += kda;
    }

    // Track enemy archetype matchup outcomes!
    if ((isWin || isLoss) && Array.isArray(m.enemyIds) && m.enemyIds.length >= 3) {
      const eChamps = m.enemyIds.map((id) => getChampionById(id)).filter(Boolean);
      const tCnt = eChamps.filter((c) => (c.threats || []).includes('tanky')).length;
      const hCnt = eChamps.filter((c) => (c.threats || []).includes('healing')).length;
      const rCnt = eChamps.filter((c) => c.rangeType === 'ranged').length;
      const aCnt = eChamps.filter((c) => (c.threats || []).includes('assassin')).length;

      if (tCnt >= 2) {
        vsArchetypes.tanks.games++;
        if (isWin) vsArchetypes.tanks.wins++;
      }
      if (hCnt >= 2) {
        vsArchetypes.healing.games++;
        if (isWin) vsArchetypes.healing.wins++;
      }
      if (rCnt >= 4) {
        vsArchetypes.poke.games++;
        if (isWin) vsArchetypes.poke.wins++;
      }
      if (aCnt >= 2) {
        vsArchetypes.assassins.games++;
        if (isWin) vsArchetypes.assassins.wins++;
      }
    }
  }

  // Finalize per-champion mastery & ranked builds
  for (const ch of Object.values(byChampion)) {
    ch.avgKda = Number((ch.kdaSum / Math.max(1, ch.games)).toFixed(2));
    ch.winrate = ch.ratedGames > 0 ? Math.round((ch.wins / ch.ratedGames) * 100) : null;

    const buildList = Object.values(ch.builds).map((b) => {
      const wr = b.ratedGames > 0 ? b.wins / b.ratedGames : 0.52;
      const avgKda = b.kdaSum / Math.max(1, b.games);
      const confidence = Math.min(1, b.games / 3);
      return {
        ...b,
        winrate: b.ratedGames > 0 ? Math.round(wr * 100) : null,
        avgKda: Number(avgKda.toFixed(2)),
        rankScore: b.games * 1.4 + wr * 4 * confidence + Math.min(2, avgKda * 0.25)
      };
    });
    buildList.sort((a, b) => b.rankScore - a.rankScore);
    ch.rankedBuilds = buildList;
    ch.preferredBuild = buildList[0] || null;

    ch.topItems = Object.values(ch.items)
      .sort((a, b) => b.games - a.games || b.wins - a.wins)
      .slice(0, 6);

    const bestAugEntry = Object.entries(ch.augments)
      .filter(([aid]) => AUG_BY_ID[aid])
      .sort((a, b) => b[1].wins - a[1].wins || b[1].games - a[1].games)[0];
    ch.bestAugment = bestAugEntry ? AUG_BY_ID[bestAugEntry[0]] : null;
  }

  const topStyleEntry = Object.entries(styleCounts).sort((a, b) => b[1] - a[1])[0];
  const styleLabels = {
    AP: 'AP Mag / Burst',
    AD: 'AD Carry / Bruiser',
    Tank: 'Tank / Frontline',
    Enchanter: 'Wsparcie / Leczenie'
  };
  const dominantStyle =
    topStyleEntry && topStyleEntry[1] > 0
      ? {
          key: topStyleEntry[0],
          label: styleLabels[topStyleEntry[0]] || topStyleEntry[0],
          pct: Math.round((topStyleEntry[1] / Math.max(1, totalGames)) * 100)
        }
      : null;

  const topChampions = Object.values(byChampion)
    .sort((a, b) => b.games - a.games || (b.winrate ?? 50) - (a.winrate ?? 50))
    .slice(0, 6)
    .map((c) => ({ ...c, champ: getChampionById(c.championId) }))
    .filter((c) => c.champ);

  const bestGlobalAugments = Object.values(globalAugments)
    .filter((a) => a.games >= 1 && AUG_BY_ID[a.augId])
    .map((a) => ({
      ...a,
      aug: AUG_BY_ID[a.augId],
      winrate: a.ratedGames > 0 ? Math.round((a.wins / a.ratedGames) * 100) : null,
      avgKda: Number((a.kdaSum / Math.max(1, a.games)).toFixed(2))
    }))
    .sort(
      (a, b) =>
        (b.winrate ?? 50) * Math.min(3, b.games) - (a.winrate ?? 50) * Math.min(3, a.games) ||
        b.games - a.games
    )
    .slice(0, 6);

  const matchupStats = Object.entries(vsArchetypes)
    .filter(([, v]) => v.games > 0)
    .map(([key, v]) => ({
      key,
      label: v.label,
      games: v.games,
      wins: v.wins,
      winrate: Math.round((v.wins / v.games) * 100)
    }));

  // Generate personal Polish coaching tips based on real data!
  const insights = [];
  if (dominantStyle && totalGames >= 2) {
    insights.push(
      `Najczęściej wybierasz styl ${dominantStyle.label} (${dominantStyle.pct}% gier).`
    );
  }
  const weakMatchup = matchupStats.find((m) => m.games >= 2 && m.winrate < 45);
  if (weakMatchup) {
    const tipMap = {
      tanks: 'Rozważ szybsze Liandry’s / BotRK / kartę Pochodnia przeciwko przedniej linii.',
      healing: 'Złóż wcześniejsze Głębokie Rany (Morello / Kat / Kamizelka) w 2. przedmiocie.',
      poke: 'Przeciwko 4+ zasięgowym unikaj Szybkowaru i rozważ Śnieżkę / tarcze.',
      assassins: 'Klepsydra Zhonyi / Taniec Śmierci drastycznie podnoszą przeżywalność.'
    };
    insights.push(
      `Niższy winrate ${weakMatchup.label} (${weakMatchup.winrate}%): ${tipMap[weakMatchup.key]}`
    );
  }
  const strongChamp = topChampions.find((c) => c.ratedGames >= 2 && (c.winrate ?? 0) >= 65);
  if (strongChamp) {
    insights.push(
      `Świetna forma na ${strongChamp.champ.name}: ${strongChamp.winrate}% WR (KDA ${strongChamp.avgKda}).`
    );
  }

  return {
    totalGames,
    totalWins,
    gamesWithResult,
    overallWinrate: gamesWithResult > 0 ? Math.round((totalWins / gamesWithResult) * 100) : null,
    dominantStyle,
    byChampion,
    globalAugments,
    topChampions,
    bestGlobalAugments,
    matchupStats,
    insights
  };
}

/**
 * Returns the user's learned preferred build + personal mastery stats for a champion.
 */
export function getLearnedBuildForChampion(profile, championId, preferredBuilds = []) {
  if (!profile || !championId) return null;
  const ch = profile.byChampion?.[championId];
  if (!ch || !ch.preferredBuild) return null;
  const matched = preferredBuilds.find((b) => b.id === ch.preferredBuild.buildId);
  if (!matched) return null;
  return {
    build: matched,
    games: ch.preferredBuild.games,
    wins: ch.preferredBuild.wins,
    winrate: ch.preferredBuild.winrate,
    avgKda: ch.preferredBuild.avgKda,
    champGames: ch.games,
    champWins: ch.wins,
    champWinrate: ch.winrate,
    champAvgKda: ch.avgKda,
    bestAugment: ch.bestAugment || null,
    topItems: ch.topItems || []
  };
}
