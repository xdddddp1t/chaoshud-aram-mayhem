export const DATA_PATCH = '16.24';
export const DEFAULT_DDRAGON_VER = '16.24.1';

let activeDdragonVer = DEFAULT_DDRAGON_VER;
let liveClientPatch = null;

function isValidDdragonVersion(ver) {
  return typeof ver === 'string' && /^\d+\.\d+\.\d+$/.test(ver.trim());
}

export function setDdragonVersion(ver) {
  if (!isValidDdragonVersion(ver)) return false;
  const clean = ver.trim();
  liveClientPatch = clean;
  activeDdragonVer = clean;
  return true;
}

export function getDdragonVersion() {
  return activeDdragonVer;
}

export function getLiveClientPatch() {
  return liveClientPatch;
}

/**
 * Compares live LoL client patch (e.g. "16.25.1") against bundled augment/tierlist data patch ("16.24").
 */
export function getPatchMismatchInfo(clientPatch = liveClientPatch) {
  if (!clientPatch || typeof clientPatch !== 'string') {
    return { mismatch: false, dataPatch: DATA_PATCH, clientShort: null };
  }
  const parts = clientPatch.trim().split('.');
  if (parts.length < 2) {
    return { mismatch: false, dataPatch: DATA_PATCH, clientShort: null };
  }
  const clientShort = `${parts[0]}.${parts[1]}`;
  return {
    mismatch: clientShort !== DATA_PATCH,
    dataPatch: DATA_PATCH,
    clientShort
  };
}

const ITEM_CDN_RE =
  /^https?:\/\/ddragon\.leagueoflegends\.com\/cdn\/[^/]+\/img\/item\/([^/?#]+)(?:[?#].*)?$/i;

export const FALLBACK_ICON_DATA_URI =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" rx="8" fill="#1c1c24"/><rect x="18" y="22" width="28" height="4" rx="1" fill="#6b6b78"/><rect x="18" y="32" width="18" height="4" rx="1" fill="#6b6b78"/></svg>'
  );

export function onIconError(e) {
  const img = e.currentTarget;
  if (!img || img.dataset.iconFallback === '1') return;
  img.dataset.iconFallback = '1';
  img.src = FALLBACK_ICON_DATA_URI;
}

export function getItemIconUrl(numId, knownIcon = null) {
  if (knownIcon) {
    const m = String(knownIcon).match(ITEM_CDN_RE);
    if (m) {
      return `https://ddragon.leagueoflegends.com/cdn/${activeDdragonVer}/img/item/${m[1]}`;
    }
    return knownIcon;
  }
  return `https://ddragon.leagueoflegends.com/cdn/${activeDdragonVer}/img/item/${numId}.png`;
}

export function getChampionIconUrl(champId) {
  return `https://ddragon.leagueoflegends.com/cdn/${activeDdragonVer}/img/champion/${champId}.png`;
}

const SPELL_ID_TO_KEY = {
  1: 'SummonerBoost',
  3: 'SummonerExhaust',
  4: 'SummonerFlash',
  6: 'SummonerHaste',
  7: 'SummonerHeal',
  11: 'SummonerSmite',
  12: 'SummonerTeleport',
  13: 'SummonerMana',
  14: 'SummonerDot',
  21: 'SummonerBarrier',
  32: 'SummonerSnowball'
};

export function getSpellIconUrl(spellIconKey) {
  const num = Number(spellIconKey);
  const resolved =
    Number.isFinite(num) && SPELL_ID_TO_KEY[num]
      ? SPELL_ID_TO_KEY[num]
      : String(spellIconKey || 'SummonerFlash').replace(/\.png$/i, '');
  return `https://ddragon.leagueoflegends.com/cdn/${activeDdragonVer}/img/spell/${resolved}.png`;
}

export function getProfileIconUrl(iconId = 29) {
  const safe = Number(iconId) > 0 ? Number(iconId) : 29;
  return `https://ddragon.leagueoflegends.com/cdn/${activeDdragonVer}/img/profileicon/${safe}.png`;
}

const PASSIVE_CACHE = new Map();

function stripLoLHtml(raw = '') {
  return String(raw || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function fetchChampionPassive(championId, lang = 'pl_PL') {
  if (!championId) return null;
  const cacheKey = `${activeDdragonVer}:${lang}:${championId}`;
  if (PASSIVE_CACHE.has(cacheKey)) return PASSIVE_CACHE.get(cacheKey);
  try {
    const res = await fetch(
      `https://ddragon.leagueoflegends.com/cdn/${activeDdragonVer}/data/${lang}/champion/${championId}.json`
    );
    if (!res.ok) return null;
    const json = await res.json();
    const passive = json?.data?.[championId]?.passive;
    if (!passive) return null;
    const parsed = {
      name: passive.name || '',
      description: stripLoLHtml(passive.description || ''),
      icon: passive.image?.full
        ? `https://ddragon.leagueoflegends.com/cdn/${activeDdragonVer}/img/passive/${passive.image.full}`
        : ''
    };
    PASSIVE_CACHE.set(cacheKey, parsed);
    return parsed;
  } catch {
    return null;
  }
}

const ABILITIES_CACHE = new Map();

export async function fetchChampionAbilities(championId, lang = 'pl_PL') {
  if (!championId) return null;
  const cacheKey = `${activeDdragonVer}:${lang}:${championId}`;
  if (ABILITIES_CACHE.has(cacheKey)) return ABILITIES_CACHE.get(cacheKey);
  try {
    const res = await fetch(
      `https://ddragon.leagueoflegends.com/cdn/${activeDdragonVer}/data/${lang}/champion/${championId}.json`
    );
    if (!res.ok) return null;
    const json = await res.json();
    const data = json?.data?.[championId];
    if (!data) return null;
    const passive = data.passive
      ? {
          key: 'P',
          name: data.passive.name || 'Pasywka',
          description: stripLoLHtml(data.passive.description || ''),
          icon: data.passive.image?.full
            ? `https://ddragon.leagueoflegends.com/cdn/${activeDdragonVer}/img/passive/${data.passive.image.full}`
            : ''
        }
      : null;
    const keys = ['Q', 'W', 'E', 'R'];
    const spells = (data.spells || []).slice(0, 4).map((sp, idx) => ({
      key: keys[idx] || '?',
      name: sp.name || keys[idx],
      description: stripLoLHtml(sp.description || ''),
      icon: sp.image?.full
        ? `https://ddragon.leagueoflegends.com/cdn/${activeDdragonVer}/img/spell/${sp.image.full}`
        : ''
    }));
    const out = passive ? [passive, ...spells] : spells;
    ABILITIES_CACHE.set(cacheKey, out);
    return out;
  } catch {
    return null;
  }
}
