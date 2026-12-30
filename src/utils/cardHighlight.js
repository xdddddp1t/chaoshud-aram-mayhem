/**
 * Shared overlay highlight & score formatting helpers (mirrors `card_engine_v2::rank_offers_v2`).
 */
export function isScorableNonTrap(aug) {
  if (!aug) return false;
  if (aug.isRetired || aug.isPicked || aug.isHardTrap) return false;
  if (aug.dynamicTier === '?' || aug.letterTier === '?') return false;
  if (typeof aug.score !== 'number' || aug.score <= 28) return false;
  return true;
}

export function computeHighlightedIds(activeSlots = [], highlightTopCard = true) {
  const out = new Set();
  if (!highlightTopCard || activeSlots.length < 2) return out;
  let best = -1;
  for (const s of activeSlots) {
    const aug = s?.augment;
    if (!isScorableNonTrap(aug)) continue;
    if (aug.score > best) best = aug.score;
  }
  if (best < 0) return out;
  for (const s of activeSlots) {
    const aug = s?.augment;
    if (isScorableNonTrap(aug) && aug.score === best) out.add(aug.id);
  }
  return out;
}

export function formatOverlayScore(aug) {
  if (!aug || aug.dynamicTier === '?' || aug.letterTier === '?' || aug.isRetired) {
    return { value: '—', showUnit: false };
  }
  if (typeof aug.score !== 'number' || aug.score <= 0) {
    return { value: '—', showUnit: false };
  }
  return { value: String(aug.score), showUnit: true };
}
