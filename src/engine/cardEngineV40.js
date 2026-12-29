/**
 * Thin JS adapter for live ARAM: Mayhem dataset sync & EV reroll bridge (`v0.60.0`).
 * All scoring, Empirical Bayes normalization, anti-trap rules, strict synergies and EV reroll
 * run natively in Rust (`src-tauri/src/card_engine/`).
 */
import rules2624 from '../data/rules_26_24.json';
import { rustBridge } from '../bridge';

const CACHE_KEY = 'chaoshub_v60_mayhem_live_cache_v1';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export const V40_RULES = rules2624;

let liveDatasetCache = null;

function normSlug(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function getCachedMayhemMeta() {
  if (liveDatasetCache) return liveDatasetCache;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(CACHE_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.augmentsByKey) {
        liveDatasetCache = parsed;
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return {
    expectedPatch: rules2624.expectedPatch,
    livePatch: rules2624.expectedPatch,
    patchStatus: 'offline',
    statsDate: rules2624.statsDate,
    augmentsCount: 0,
    augmentsByKey: {}
  };
}

export async function syncLiveMayhemDataset(force = false) {
  const existing = getCachedMayhemMeta();
  if (!force && existing.fetchedAt && Date.now() - existing.fetchedAt < CACHE_TTL_MS) {
    if (rustBridge.isDesktop) rustBridge.updateLiveMayhemMetaRs(existing).catch(() => {});
    return existing;
  }

  const expectedPatch = rules2624.expectedPatch || '26.24';
  const indexUrl = rules2624.sources?.arammayhem?.indexUrl;
  const augmentsUrl = rules2624.sources?.arammayhem?.augmentsUrl;
  if (!indexUrl || !augmentsUrl || typeof fetch !== 'function') return existing;

  try {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 7000) : null;
    const opts = ctrl ? { signal: ctrl.signal } : {};
    const [idxRes, augRes] = await Promise.all([fetch(indexUrl, opts), fetch(augmentsUrl, opts)]);
    if (timer) clearTimeout(timer);
    if (!idxRes.ok || !augRes.ok) return existing;

    const idxJson = await idxRes.json();
    const augJson = await augRes.json();
    const livePatch = String(idxJson?.latestPatch || expectedPatch);
    const statsDate =
      idxJson?.patches?.[0]?.statsDate || idxJson?.generatedAt?.slice(0, 10) || rules2624.statsDate;
    const augmentsByKey = {};
    const rows = Array.isArray(augJson?.rows) ? augJson.rows : [];
    for (const row of rows) {
      const key = normSlug(row?.name?.en || row?.augmentId || '');
      if (!key) continue;
      augmentsByKey[key] = {
        pickRate: Number(row.pickRate || 0),
        pickRateRank: Number(row.pickRateRank || 0),
        pickRateChange: Number(row.pickRateChange || 0),
        retiredPatch: row.retiredPatch || null
      };
    }

    const payload = {
      expectedPatch,
      livePatch,
      patchStatus: livePatch === expectedPatch ? 'ok' : 'stale',
      statsDate,
      fetchedAt: Date.now(),
      augmentsCount: rows.length,
      augmentsByKey
    };
    liveDatasetCache = payload;
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
    } catch {}
    if (rustBridge.isDesktop) rustBridge.updateLiveMayhemMetaRs(payload).catch(() => {});
    return payload;
  } catch {
    return existing;
  }
}

/**
 * Synchronous lightweight EV Reroll mirror of `src-tauri/src/card_engine/reroll.rs` (`v0.70.0`).
 * Favorite is strictly an icon (never overrides reroll/traps); never rerolls on negative EV.
 */
export function evaluateRerollDecision(slotAugment, allSlots = [], rankedAugments = [], options = {}) {
  if (!slotAugment) return null;
  const pickedSet = new Set(options.pickedAugmentIds || []);
  const shownIds = new Set(allSlots.map((s) => s.augment?.id).filter(Boolean));
  const scores = allSlots.map((s) => s.augment?.score || 0).sort((a, b) => b - a);
  const topScore = scores[0] || 0;
  const secondScore = scores[1] || 0;
  const isBest = allSlots.length >= 2 && slotAugment.score === topScore;
  const lead = Math.max(0, topScore - secondScore);
  const hasCombo = slotAugment.activeSynergies && slotAugment.activeSynergies.some((s) => s.kind === 'card');

  const samePool = (rankedAugments || [])
    .filter((a) => a.tier === (slotAugment.tier || 'Gold') && !pickedSet.has(a.id) && !shownIds.has(a.id))
    .map((a) => a.score)
    .sort((a, b) => b - a);
  const expectedSame = samePool.length > 0 ? samePool.reduce((s, v) => s + v, 0) / samePool.length : slotAugment.score;
  const top20 = samePool[Math.floor(samePool.length * 0.2)] ?? 74;
  const top35 = samePool[Math.floor(samePool.length * 0.35)] ?? 64;
  const keepThreshold = Math.max(58, Math.min(76, Math.round(top35 + (allSlots.length >= 4 ? 2 : 0))));
  const evDelta = Math.round(expectedSame - slotAugment.score);

  if (slotAugment.isHardTrap) {
    return {
      code: 'REROLL',
      label: evDelta > 0 ? `↻ REROLL (+${evDelta})` : '↻ REROLL',
      tone: 'reroll',
      evDelta
    };
  }
  if (hasCombo && slotAugment.score >= keepThreshold) {
    return { code: 'COMBO', label: `COMBO · ${slotAugment.score}`, tone: 'combo', evDelta };
  }
  if (isBest && (slotAugment.score >= keepThreshold || slotAugment.score >= top20)) {
    return {
      code: 'BEST',
      label: lead >= 8 ? `#1 BIERZ (+${lead})` : `#1 BIERZ · ${slotAugment.score}`,
      tone: 'best',
      evDelta
    };
  }
  if (evDelta >= 4 || (topScore < keepThreshold && evDelta >= 2)) {
    return {
      code: 'REROLL',
      label: evDelta >= 7 ? `↻ REROLL (+${evDelta})` : '↻ REROLL',
      tone: 'reroll',
      evDelta
    };
  }
  if (isBest) {
    return {
      code: 'BEST',
      label: lead >= 8 ? `#1 BIERZ (+${lead})` : `#1 BIERZ · ${slotAugment.score}`,
      tone: 'best',
      evDelta
    };
  }
  return { code: 'SCORE', label: String(slotAugment.score), tone: 'neutral', evDelta };
}
