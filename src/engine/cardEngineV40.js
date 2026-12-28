import rules2624 from '../data/rules_26_24.json';
import { getNextSkillRecommendation } from '../data/skillOrders';

const CACHE_KEY = 'chaoshub_v40_mayhem_live_cache_v1';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours offline-safe cache

export const V40_RULES = rules2624;
export const HEADLINERS_MAP = rules2624.headliners || {};
export const HEADLINERS_LIST = Object.values(HEADLINERS_MAP);

let liveDatasetCache = null;

function normSlug(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function loadLocalCache() {
  if (liveDatasetCache) return liveDatasetCache;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(CACHE_KEY) : null;
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.augmentsByKey) {
      liveDatasetCache = parsed;
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function saveLocalCache(payload) {
  liveDatasetCache = payload;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function getCachedMayhemMeta() {
  const cached = loadLocalCache();
  if (!cached) {
    return {
      expectedPatch: rules2624.expectedPatch,
      livePatch: rules2624.expectedPatch,
      patchStatus: 'offline',
      statsDate: rules2624.statsDate,
      augmentsCount: 0,
      augmentsByKey: {}
    };
  }
  return cached;
}

/**
 * Patch-guard + open CC BY 4.0 data sync from arammayhem.com/data/v1/latest/.
 * Strictly respects `scope: "Pick rates only"` (never fabricates WR from PR)
 * and never queries 403-protected sites. Safe offline fallback via localStorage.
 */
export async function syncLiveMayhemDataset(force = false) {
  const existing = loadLocalCache();
  if (!force && existing && existing.fetchedAt && Date.now() - existing.fetchedAt < CACHE_TTL_MS) {
    return existing;
  }

  const expectedPatch = rules2624.expectedPatch || '26.24';
  const indexUrl = rules2624.sources?.arammayhem?.indexUrl;
  const augmentsUrl = rules2624.sources?.arammayhem?.augmentsUrl;
  if (!indexUrl || !augmentsUrl || typeof fetch !== 'function') {
    return getCachedMayhemMeta();
  }

  try {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 7000) : null;
    const opts = ctrl ? { signal: ctrl.signal } : {};

    const [idxRes, augRes] = await Promise.all([fetch(indexUrl, opts), fetch(augmentsUrl, opts)]);
    if (timer) clearTimeout(timer);

    if (!idxRes.ok || !augRes.ok) {
      return getCachedMayhemMeta();
    }

    const idxJson = await idxRes.json();
    const augJson = await augRes.json();
    const livePatch = String(idxJson?.latestPatch || expectedPatch);
    const statsDate =
      idxJson?.patches?.[0]?.statsDate || idxJson?.generatedAt?.slice(0, 10) || rules2624.statsDate;
    const patchStatus = livePatch === expectedPatch ? 'ok' : 'stale';

    const augmentsByKey = {};
    const rows = Array.isArray(augJson?.rows) ? augJson.rows : [];
    for (const row of rows) {
      const enName = row?.name?.en || row?.augmentId || '';
      const key = normSlug(enName);
      if (!key) continue;
      augmentsByKey[key] = {
        pickRate: Number(row.pickRate || 0),
        pickRateRank: Number(row.pickRateRank || 0),
        pickRateChange: Number(row.pickRateChange || 0),
        presence: row.presence || 'continuing',
        retiredPatch: row.retiredPatch || null,
        introducedPatch: row.introducedPatch || null,
        rarity: row.rarity || null
      };
    }

    const payload = {
      expectedPatch,
      livePatch,
      patchStatus,
      statsDate,
      fetchedAt: Date.now(),
      attribution: rules2624.sources?.arammayhem?.attribution || 'Data: arammayhem.com',
      augmentsCount: rows.length,
      augmentsByKey
    };
    saveLocalCache(payload);
    return payload;
  } catch {
    return getCachedMayhemMeta();
  }
}

/**
 * Builds per-rarity statistical distributions across all augments so every source
 * (AramKit WR, Blitz Tier, AramMayhem PR) is normalized INSIDE its own rarity bucket
 * (`Silver` / `Gold` / `Prismatic`) instead of naively averaging incompatible scales.
 */
export function buildRarityNormalizationStats(allAugments = [], liveMeta = null) {
  const meta = liveMeta || getCachedMayhemMeta();
  const liveByKey = meta?.augmentsByKey || {};
  const priorM = Number(rules2624.priors?.externalWinRatePriorGames || 150);

  const buckets = {
    Silver: { wrs: [], prs: [] },
    Gold: { wrs: [], prs: [] },
    Prismatic: { wrs: [], prs: [] }
  };

  for (const aug of allAugments) {
    const tier = aug.tier || 'Gold';
    const b = buckets[tier] || buckets.Gold;
    const akWr = Number(aug.aramkit?.winRate);
    if (Number.isFinite(akWr) && akWr > 20 && akWr < 85) {
      // Proxy effective sample from pickRate when explicit sampleSize is absent
      const rawPr = Number(aug.aramkit?.pickRate || 0);
      const nEst = Number(aug.aramkit?.sampleSize || Math.max(40, Math.round(rawPr * 85)));
      const wrAdj = (akWr * nEst + 50 * priorM) / (nEst + priorM);
      b.wrs.push(wrAdj);
    }
    const amRow = liveByKey[normSlug(aug.name)];
    const pr = amRow ? Number(amRow.pickRate || 0) : Number(aug.aramkit?.pickRate || 0);
    if (Number.isFinite(pr) && pr > 0) b.prs.push(pr);
  }

  for (const b of Object.values(buckets)) {
    b.wrs.sort((a, c) => a - c);
    b.prs.sort((a, c) => a - c);
  }

  return { buckets, liveByKey, priorM, patchStatus: meta?.patchStatus || 'offline' };
}

function percentileInSorted(arr, val) {
  if (!arr || arr.length === 0) return 0.5;
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] < val) lo = mid + 1;
    else hi = mid;
  }
  return Math.max(0, Math.min(1, lo / Math.max(1, arr.length - 1)));
}

/**
 * Computes rarity-normalized baseline (0..62 scale compatible with recommender.js)
 * + provenance + explicit confidence/sample-size indicator.
 */
export function computeNormalizedAugmentBaseline(augment, normStats) {
  const tier = augment.tier || 'Gold';
  const bucket = normStats?.buckets?.[tier] || { wrs: [], prs: [] };
  const priorM = normStats?.priorM || 150;
  const amRow = normStats?.liveByKey?.[normSlug(augment.name)] || null;

  const sourceSignals = [];
  let provenance = 'mayhem_curated';

  // 1. Blitz tier signal (1=S .. 5=D) -> normalized 0..100
  const bTier = Number(augment.blitzTier);
  const blitzMap = { 1: 88, 2: 72, 3: 54, 4: 34, 5: 20 };
  if (Number.isFinite(bTier) && blitzMap[bTier] != null) {
    sourceSignals.push({ source: 'blitz', norm: blitzMap[bTier], weight: 1.0 });
  }

  // 2. AramKit WR signal -> Empirical Bayes shrinkage + per-rarity percentile 0..100
  const akWr = Number(augment.aramkit?.winRate);
  const akPr = Number(augment.aramkit?.pickRate || 0);
  let sampleEst = 0;
  if (Number.isFinite(akWr) && akWr > 20 && akWr < 85) {
    provenance = 'mayhem_live';
    sampleEst = Number(augment.aramkit?.sampleSize || Math.max(40, Math.round(akPr * 85)));
    const wrAdj = (akWr * sampleEst + 50 * priorM) / (sampleEst + priorM);
    const pct = percentileInSorted(bucket.wrs, wrAdj) * 100;
    const sampleReliability = Math.min(1, sampleEst / 260);
    sourceSignals.push({
      source: 'aramkit',
      norm: pct,
      weight: 0.75 + 0.55 * sampleReliability
    });
  }

  // 3. AramMayhem live API (Pick Rate ONLY — contributes popularity tie-breaker + confidence, never WR!)
  const livePr = amRow ? Number(amRow.pickRate || 0) : akPr;
  const isRetired = Boolean(amRow?.retiredPatch);
  if (amRow) {
    provenance = 'mayhem_live';
    sampleEst = Math.max(sampleEst, Math.round(livePr * 95));
  }

  // Downweight fallback / non-Mayhem records
  const provenanceMultiplier =
    provenance === 'mayhem_live'
      ? 1.0
      : provenance === 'mayhem_curated'
      ? 0.92
      : Number(rules2624.priors?.nonMayhemFallbackWeight || 0.35);

  let weightedSum = 0;
  let totalWeight = 0;
  for (const s of sourceSignals) {
    weightedSum += s.norm * s.weight;
    totalWeight += s.weight;
  }
  const consensusNorm = totalWeight > 0 ? weightedSum / totalWeight : 50;

  // Source agreement (disagreement lowers confidence)
  let disagreement = 0;
  if (sourceSignals.length >= 2) {
    const vals = sourceSignals.map((s) => s.norm);
    disagreement = Math.max(...vals) - Math.min(...vals);
  }

  // Small popularity nudge from arammayhem PR percentile (max ±2.5 pts so PR never overrides WR/kit)
  const prPct = livePr > 0 ? percentileInSorted(bucket.prs, livePr) : 0.5;
  const prNudge = (prPct - 0.5) * 5;

  // Map 0..100 consensus into calibrated recommender baseline (28..60)
  const rawBase = 28 + (consensusNorm / 100) * 32 + prNudge;
  const baselineScore = Math.max(24, Math.min(62, Math.round(rawBase * provenanceMultiplier + (1 - provenanceMultiplier) * 44)));

  // Confidence score (0..1) from source count, sample size, and inter-source agreement
  const sampleFactor = Math.min(1, sampleEst / 280);
  const agreementFactor = Math.max(0.35, 1 - disagreement / 75);
  const sourceFactor = sourceSignals.length >= 2 ? 1.0 : 0.72;
  const confScore = Number((0.25 + 0.75 * sampleFactor * agreementFactor * sourceFactor).toFixed(2));
  const confLevel = confScore >= 0.74 ? 'HIGH' : confScore >= 0.48 ? 'MED' : 'LOW';

  return {
    baselineScore,
    consensusNorm: Math.round(consensusNorm),
    provenance,
    isRetired,
    livePickRate: livePr > 0 ? Number(livePr.toFixed(2)) : null,
    pickRateChange: amRow ? Number(amRow.pickRateChange || 0) : null,
    confidence: {
      level: confLevel,
      score: confScore,
      sampleEst,
      disagreement: Math.round(disagreement),
      sourcesCount: sourceSignals.length + (amRow ? 1 : 0)
    }
  };
}

/**
 * Factors Howling Abyss champion balance modifiers (`dmg_dealt`, `dmg_taken`, `healing`, `shielding`)
 * into augment valuation.
 */
export function computeHowlingAbyssAdjustment(augment, champion, buildTemplate) {
  const mods = champion?.aramModifiers || {};
  const dmgDealt = Number(mods.dmg_dealt ?? 1.0);
  const dmgTaken = Number(mods.dmg_taken ?? 1.0);
  const healMod = Number(mods.healing ?? 1.0);
  const shieldMod = Number(mods.shielding ?? 1.0);

  const mechTags = new Set(augment?.mechanicTags || []);
  const tags = new Set((augment?.tags || []).map((t) => String(t).toLowerCase()));
  const dmgType = buildTemplate?.damageType || 'AD';

  let delta = 0;
  let reason = null;

  // Nerfed damage dealer on HA (<= 0.92): utility/haste/CC/true-damage scale better than raw flat dmg
  if (dmgDealt <= 0.92) {
    if (mechTags.has('ability_haste') || mechTags.has('cc_utility') || tags.has('utility')) {
      delta += 3;
      reason = `Howling Abyss (${Math.round((dmgDealt - 1) * 100)}% obr.): Haste/Utility omijają nerf obrażeń`;
    } else if (mechTags.has('burst_proc') && dmgType !== 'Tank') {
      delta -= 2;
    }
  } else if (dmgDealt >= 1.06) {
    if (mechTags.has('burst_proc') || mechTags.has('crit') || mechTags.has('ap_amp') || mechTags.has('ad_amp')) {
      delta += 3;
      reason = `Howling Abyss (+${Math.round((dmgDealt - 1) * 100)}% obr.): podwójny zysk z kart obrażeń`;
    }
  }

  // Fragile champion taking extra HA damage (>= 1.06)
  if (dmgTaken >= 1.06) {
    if (mechTags.has('defense') || mechTags.has('shield_heal_amp') || tags.has('shield') || tags.has('defense')) {
      delta += 3;
      if (!reason) {
        reason = `Howling Abyss (+${Math.round((dmgTaken - 1) * 100)}% otrzym. obr.): wysoka wartość obrony/tarcz`;
      }
    }
  }

  // Heavy HA healing nerf (<= 0.85) reduces pure heal-amp value on non-enchanters
  if (healMod <= 0.85 && tags.has('heal') && dmgType !== 'Enchanter') {
    delta -= 3;
  } else if (shieldMod >= 1.08 && tags.has('shield')) {
    delta += 2;
  }

  return { delta: Math.max(-5, Math.min(6, delta)), reason };
}

/**
 * Bayesian-shrunk personal history delta (`m = 5` prior games at 50% WR)
 * so 1-2 lucky/unlucky games never distort card rankings.
 */
export function computeBayesianPersonalDelta(personalProfile, champion, augment) {
  if (!personalProfile || !champion || !augment) return { delta: 0, reason: null };
  const priorM = Number(rules2624.priors?.personalHistoryPriorGames || 5);
  const chAug = personalProfile.byChampion?.[champion.id]?.augments?.[augment.id];

  if (chAug && chAug.ratedGames >= 2) {
    const shrunkWr = (chAug.wins + 0.5 * priorM) / (chAug.ratedGames + priorM);
    const diff = shrunkWr - 0.5; // roughly -0.35..+0.35
    const delta = Math.max(-6, Math.min(8, Math.round(diff * 26)));
    if (delta >= 3) {
      return {
        delta,
        reason: `Twoja historia (${chAug.wins}W/${chAug.ratedGames}G na ${champion.name}, skoryg. ${Math.round(shrunkWr * 100)}% WR)`
      };
    }
    if (delta <= -3) {
      return { delta, reason: null };
    }
    return { delta, reason: null };
  }

  const gAug = personalProfile.globalAugments?.[augment.id];
  if (gAug && gAug.ratedGames >= 4) {
    const shrunkWr = (gAug.wins + 0.5 * priorM) / (gAug.ratedGames + priorM);
    const delta = Math.max(-4, Math.min(5, Math.round((shrunkWr - 0.5) * 16)));
    if (delta >= 3) {
      return {
        delta,
        reason: `Sprawdzona przez Ciebie globalnie (${gAug.wins}W/${gAug.ratedGames}G)`
      };
    }
    return { delta, reason: null };
  }

  return { delta: 0, reason: null };
}

/**
 * Headliner-aware augment adjustment (replaces `_unusedHeadliner`).
 */
export function computeHeadlinerAdjustment(augment, headlinerId, champion, buildTemplate, matchStage = 1) {
  if (!headlinerId) return { delta: 0, reason: null };
  const hl = HEADLINERS_MAP[headlinerId];
  if (!hl) return { delta: 0, reason: null };

  const mechTags = new Set(augment?.mechanicTags || []);
  const name = augment?.name || '';
  let delta = 0;
  let reason = null;

  if (headlinerId === 'pentakill') {
    // PENTAKILL grants +20 AH & +10% dmg/heal/shield on empowered skill -> haste/spell-spam cards snowball harder
    if (mechTags.has('ability_haste') || mechTags.has('spell_crit') || name.startsWith('Bread and')) {
      delta += 4;
      reason = 'Headliner PENTAKILL: wzmacnia skalowanie i częstotliwość wzmocnionego skilla';
    }
  } else if (headlinerId === 'command_line') {
    // COMMAND LINE: Prismatic cards only appear via Hacked Reroll -> top Prismatics are rarer and higher value
    if (augment.tier === 'Prismatic') {
      delta += 3;
      reason = 'COMMAND LINE: Prismatic z Hacked Rerolla — wyższa wartość w tej partii';
    }
  } else if (headlinerId === 'kda' || headlinerId === 'superfans') {
    // 5 augment slots / level 21 cap -> scaling / stacking / late-game augments gain value
    if (
      augment.profile?.requiresPermanentStacks ||
      mechTags.has('hp_stack') ||
      mechTags.has('ap_amp') ||
      mechTags.has('ad_amp') ||
      matchStage <= 2
    ) {
      delta += matchStage <= 2 ? 3 : 2;
      reason = `${hl.shortLabel}: 5 slotów / dłuższe skalowanie premiuje skalujące karty`;
    }
  }

  return { delta: Math.max(-4, Math.min(6, delta)), reason };
}

/**
 * Evaluates the PENTAKILL Headliner ability choice modal:
 * `HEAVY` (Q), `POWER` (W), `THRASH` (E), and `DOOM` (R at lv 18).
 */
export function evaluatePentakillChoice(champion, level = 3, empoweredSlots = []) {
  const already = new Set((empoweredSlots || []).map((s) => String(s).toUpperCase()));
  const skillOrder = champion
    ? getNextSkillRecommendation(champion.id, null, null)?.basicPriority || ['Q', 'W', 'E']
    : ['Q', 'W', 'E'];
  const kit = champion?.kit || {};

  const options = [
    { id: 'heavy', name: 'HEAVY', slot: 'Q', minLevel: 1 },
    { id: 'power', name: 'POWER', slot: 'W', minLevel: 1 },
    { id: 'thrash', name: 'THRASH', slot: 'E', minLevel: 1 },
    { id: 'doom', name: 'DOOM', slot: 'R', minLevel: 18 }
  ].filter((o) => level >= o.minLevel && !already.has(o.slot));

  const ranked = options.map((opt) => {
    let score = 50;
    let reason = '+20 AH i +10% obrażeń/leczenia/tarcz';

    if (opt.slot === 'R') {
      if (kit.ultDependent) {
        score = 95;
        reason = `Kluczowy ult na ${champion?.name || 'tej postaci'} — DOOM (R) to #1 na poz. 18!`;
      } else if (kit.lovesBackToBasics) {
        score = 48;
        reason = 'Ult ma mniejszy priorytet — rozważ drugą podstawową umiejętność';
      } else {
        score = 82;
        reason = 'Silny spike na poz. 18 (+20 AH i +10% mocy dla R)';
      }
    } else {
      const idx = skillOrder.indexOf(opt.slot);
      if (idx === 0) {
        score = 92;
        reason = `Główna maksowana umiejętność (${opt.slot}) — maksymalny zysk przez cały mecz!`;
      } else if (idx === 1) {
        score = 74;
        reason = `Druga maksowana umiejętność (${opt.slot}) — dobry wybór jako 2. wzmocnienie`;
      } else {
        score = 54;
        reason = `Umiejętność maksowana jako ostatnia (${opt.slot})`;
      }
    }

    return { ...opt, score, reason };
  });

  ranked.sort((a, b) => b.score - a.score);
  return ranked;
}

/**
 * Detects active Headliner ID from OCR banner/modal text lines (EN & PL).
 */
export function detectHeadlinerFromText(rawText) {
  const norm = String(rawText || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!norm || norm.length < 3) return null;

  for (const hl of HEADLINERS_LIST) {
    for (const kw of hl.ocrKeywords || []) {
      if (norm.includes(kw)) {
        return hl.id;
      }
    }
  }
  return null;
}

/**
 * Expected-Value (EV) Reroll & COMMAND LINE Hacked Reroll engine.
 * Calculates expected score of rolling from the same rarity pool `E[pool(rarity)]`
 * and — when COMMAND LINE is active — the upgrade pool `E[pool(rarity + 1)]`.
 */
export function evaluateRerollDecision(
  slotAugment,
  allSlots = [],
  rankedAugments = [],
  options = {}
) {
  if (!slotAugment) return null;
  if (slotAugment.isFavorite) {
    return { code: 'FAV', label: '★ ULUBIONA', tone: 'fav', evDelta: 0 };
  }

  const {
    headlinerId = null,
    hackedRerollAvailable = headlinerId === 'command_line',
    pickedAugmentIds = []
  } = options;

  const pickedSet = new Set(pickedAugmentIds || []);
  const shownIds = new Set(allSlots.map((s) => s.augment?.id).filter(Boolean));
  const scores = allSlots.map((s) => s.augment?.score || 0).sort((a, b) => b - a);
  const topScore = scores[0] || 0;
  const secondScore = scores[1] || 0;
  const minScore = scores[scores.length - 1] || 0;
  const isBest = allSlots.length >= 2 && slotAugment.score === topScore;
  const isWorst = allSlots.length >= 2 && slotAugment.score === minScore;
  const lead = Math.max(0, topScore - secondScore);
  const hasCombo = slotAugment.activeSynergies && slotAugment.activeSynergies.length > 0;

  // Build eligible remaining pool per rarity (excluding picked & currently displayed cards)
  const poolForRarity = (rarity) =>
    (rankedAugments || [])
      .filter((a) => a.tier === rarity && !pickedSet.has(a.id) && !shownIds.has(a.id))
      .map((a) => a.score)
      .sort((a, b) => b - a);

  const samePool = poolForRarity(slotAugment.tier || 'Gold');
  const expectedSame =
    samePool.length > 0
      ? samePool.reduce((acc, v) => acc + v, 0) / samePool.length
      : 58;
  const top15Same = samePool[Math.floor(samePool.length * 0.15)] ?? 76;
  const top35Same = samePool[Math.floor(samePool.length * 0.35)] ?? 65;

  // Jhin (4 cards) gives 33% wider offer -> slightly higher bar to keep
  const jhinShift = headlinerId === 'jhin' ? 3 : 0;
  const keepThreshold = Math.max(58, Math.min(78, Math.round(top35Same + jhinShift)));

  // COMMAND LINE Hacked Reroll EV check (Silver -> Gold, Gold -> Prismatic)
  const upgradeTier = rules2624.rarities?.[slotAugment.tier]?.upgradeTo || null;
  if (headlinerId === 'command_line' && hackedRerollAvailable && upgradeTier) {
    const nextPool = poolForRarity(upgradeTier);
    const expectedUp =
      nextPool.length > 0
        ? nextPool.reduce((acc, v) => acc + v, 0) / nextPool.length
        : expectedSame + 9;
    // Prismatic upgrade has huge ceiling (top 30% of Prismatic pool)
    const upgradeWeight = upgradeTier === 'Prismatic' ? 1.1 : 1.05;
    const effectiveUpEv = expectedUp * upgradeWeight;
    const evDelta = Math.round(effectiveUpEv - slotAugment.score);

    // Recommend Hacked Reroll on the weakest slot (or any non-S+ slot if top offer isn't S+)
    const shouldHackThisSlot =
      (isWorst && topScore < 86 && evDelta >= 2) ||
      (!isBest && slotAugment.score < keepThreshold && evDelta >= 5) ||
      (topScore < keepThreshold && isWorst);

    if (shouldHackThisSlot) {
      const shortNext = upgradeTier === 'Prismatic' ? 'PRISM' : 'GOLD';
      return {
        code: 'HACKED_REROLL',
        label: `⚡ HACK → ${shortNext}`,
        tone: 'hacked',
        evDelta,
        tip: `COMMAND LINE: 1. reroll podniesie ten slot do ${upgradeTier} (EV ${evDelta >= 0 ? '+' : ''}${evDelta} pkt; pozostałe sloty wrócą do zwykłego rerolla).`
      };
    }
  }

  if (hasCombo && slotAugment.score >= keepThreshold) {
    return { code: 'COMBO', label: `COMBO · ${slotAugment.score}`, tone: 'combo', evDelta: 0 };
  }

  if (isBest && slotAugment.score >= keepThreshold) {
    if (slotAugment.score >= top15Same && slotAugment.tier === 'Silver') {
      return { code: 'BEST', label: '#1 TOP SILVER', tone: 'best', evDelta: 0 };
    }
    return {
      code: 'BEST',
      label: lead >= 8 ? `#1 (+${lead})` : `#1 · ${slotAugment.score}`,
      tone: 'best',
      evDelta: 0
    };
  }

  // Standard EV reroll: if rolling same rarity is expected to beat this card (or all cards are below keepThreshold)
  const evDelta = Math.round(expectedSame - slotAugment.score);
  if (evDelta >= 3 || (topScore < keepThreshold && !isBest)) {
    return {
      code: 'REROLL',
      label: evDelta >= 8 ? `↻ REROLL (+${evDelta})` : '↻ REROLL',
      tone: 'reroll',
      evDelta
    };
  }

  return { code: 'SCORE', label: String(slotAugment.score), tone: 'neutral', evDelta };
}
