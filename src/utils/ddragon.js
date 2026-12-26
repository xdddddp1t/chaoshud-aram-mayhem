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

export function getSpellIconUrl(spellIconKey) {
  return `https://ddragon.leagueoflegends.com/cdn/${activeDdragonVer}/img/spell/${spellIconKey}.png`;
}

export function getProfileIconUrl(iconId = 29) {
  const safe = Number(iconId) > 0 ? Number(iconId) : 29;
  return `https://ddragon.leagueoflegends.com/cdn/${activeDdragonVer}/img/profileicon/${safe}.png`;
}
