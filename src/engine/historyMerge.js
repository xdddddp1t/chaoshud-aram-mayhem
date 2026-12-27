/**
 * Single-Source-Of-Truth Match History Deduplicator & Merger for ChaosHub.
 *
 * Prevents duplicate rows when local run tracking (`run_...`), End-Of-Game (`eog_...`),
 * and LCU Match History sync (`lcu_...`) all report the same match!
 */

function extractGameId(entry) {
  if (!entry) return 0;
  const direct = Number(entry.gameId || 0);
  if (direct > 0) return direct;
  const idStr = String(entry.id || '');
  const m = idStr.match(/^(?:lcu_|eog_|game_)(\d+)$/);
  if (m) return Number(m[1]);
  return 0;
}

function isSameMatchWithoutGameId(a, b) {
  if (!a || !b) return false;
  if (!a.championId || String(a.championId) !== String(b.championId)) return false;
  const tA = Number(a.playedAt || 0);
  const tB = Number(b.playedAt || 0);
  if (tA <= 0 || tB <= 0) return false;
  const diffMin = Math.abs(tA - tB) / 60000;
  if (diffMin > 25) return false;

  // If both have KDA, require matching kills/deaths/assists (or one is a local live draft with <= 1 delta)
  const kDiff = Math.abs(Number(a.kills || 0) - Number(b.kills || 0));
  const dDiff = Math.abs(Number(a.deaths || 0) - Number(b.deaths || 0));
  const aDiff = Math.abs(Number(a.assists || 0) - Number(b.assists || 0));
  if (kDiff <= 1 && dDiff <= 1 && aDiff <= 2) return true;

  // Or exact same result & duration within 60s
  if (a.result && b.result && a.result === b.result) {
    const durA = Number(a.duration || 0);
    const durB = Number(b.duration || 0);
    if (durA > 0 && durB > 0 && Math.abs(durA - durB) <= 75) return true;
  }
  return false;
}

function mergeTwoEntries(base, incoming) {
  const gid = extractGameId(incoming) || extractGameId(base);
  const canonicalId = gid > 0 ? `game_${gid}` : incoming.id || base.id;

  const baseAugs = Array.isArray(base.pickedAugmentIds) ? base.pickedAugmentIds : [];
  const incAugs = Array.isArray(incoming.pickedAugmentIds) ? incoming.pickedAugmentIds : [];
  const pickedAugmentIds = incAugs.length >= baseAugs.length ? incAugs : baseAugs;

  const baseRawAugs = Array.isArray(base.rawAugmentIds) ? base.rawAugmentIds : [];
  const incRawAugs = Array.isArray(incoming.rawAugmentIds) ? incoming.rawAugmentIds : [];
  const rawAugmentIds = incRawAugs.length > 0 ? incRawAugs : baseRawAugs;

  const baseItems = Array.isArray(base.finalItems) ? base.finalItems : [];
  const incItems = Array.isArray(incoming.finalItems) ? incoming.finalItems : [];
  const finalItems = incItems.length > 0 ? incItems : baseItems;

  const basePlayers = Array.isArray(base.eogPlayers) ? base.eogPlayers : [];
  const incPlayers = Array.isArray(incoming.eogPlayers) ? incoming.eogPlayers : [];
  const eogPlayers = incPlayers.length > 0 ? incPlayers : basePlayers;

  const baseEnemies = Array.isArray(base.enemyIds) ? base.enemyIds : [];
  const incEnemies = Array.isArray(incoming.enemyIds) ? incoming.enemyIds : [];
  const enemyIds = incEnemies.length > 0 ? incEnemies : baseEnemies;

  return {
    ...base,
    ...incoming,
    id: canonicalId,
    gameId: gid > 0 ? gid : undefined,
    championId: incoming.championId || base.championId,
    buildId: incoming.buildId || base.buildId || '',
    buildName: incoming.buildName || base.buildName || '',
    pickedAugmentIds,
    rawAugmentIds,
    finalItems,
    enemyIds,
    eogPlayers,
    localTeamId: incoming.localTeamId || base.localTeamId || 100,
    kills: incoming.kills ?? base.kills ?? 0,
    deaths: incoming.deaths ?? base.deaths ?? 0,
    assists: incoming.assists ?? base.assists ?? 0,
    duration: Number(incoming.duration || 0) > 0 ? incoming.duration : base.duration || 0,
    result: incoming.result || base.result || null,
    playedAt: Math.max(Number(base.playedAt || 0), Number(incoming.playedAt || 0)) || Date.now()
  };
}

/**
 * Deduplicate and merge an array of history entries into ONE canonical list sorted newest-first.
 */
export function normalizeAndDedupeHistory(entries = [], maxCount = 80) {
  const out = [];
  for (const raw of entries) {
    if (!raw || !raw.championId) continue;
    const gid = extractGameId(raw);
    const normalized = gid > 0 ? { ...raw, id: `game_${gid}`, gameId: gid } : { ...raw };

    const existingIdx = out.findIndex((x) => {
      const xGid = extractGameId(x);
      if (gid > 0 && xGid > 0) return gid === xGid;
      if (x.id === normalized.id) return true;
      // Match an un-IDed local run against an official LCU/EOG match (or vice versa)
      if ((gid > 0 && xGid === 0) || (gid === 0 && xGid > 0)) {
        return isSameMatchWithoutGameId(x, normalized);
      }
      return isSameMatchWithoutGameId(x, normalized);
    });

    if (existingIdx >= 0) {
      out[existingIdx] = mergeTwoEntries(out[existingIdx], normalized);
    } else {
      out.push(normalized);
    }
  }

  out.sort((a, b) => Number(b.playedAt || 0) - Number(a.playedAt || 0));
  return out.slice(0, maxCount);
}
