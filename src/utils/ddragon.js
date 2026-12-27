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

export function getItemIconUrl(numId, knownIcon = null) {
  if (knownIcon) return knownIcon;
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
