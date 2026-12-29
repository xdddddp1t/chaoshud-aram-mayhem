/**
 * Server-verified rank helpers (`v0.69.6`).
 * NEVER grant `DEV` or elevated badges locally based on raw `discordId` —
 * only trust explicit server-verified `isDev: true` or `rank: 'dev'`.
 */

export function isVerifiedDevRank(rank) {
  return String(rank || '').trim().toLowerCase() === 'dev';
}

export function isVerifiedDev(member) {
  if (!member || typeof member !== 'object') return false;
  return member.isDev === true || isVerifiedDevRank(member.rank);
}

export function normalizeRank(rank) {
  const r = String(rank || '').trim().toLowerCase();
  if (r === 'dev' || r === 'premium' || r === 'premium_promo') return r;
  return 'free';
}
