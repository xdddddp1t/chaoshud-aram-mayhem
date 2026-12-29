import React, { useState, useMemo, useEffect } from 'react';
import {
  Play,
  Check,
  X,
  Plus,
  Zap,
  Search,
  Coins,
  ShieldAlert,
  Star,
  Sparkles,
  Users,
  Swords,
  Brain,
  Skull,
  ExternalLink,
  Pencil,
  Crown,
  Flame,
  Camera
} from 'lucide-react';
import {
  findChampionByName,
  getChampionById,
  getItem,
  getItemByNumericId
} from '../engine/recommender';
import {
  getEnemyWeaknessProfile,
  getRerollVerdict,
  formatDuration,
  analyzeLiveMatchState,
  TIER2_BOOTS_IDS
} from '../engine/matchHelpers';
import LobbyControlsPanel from './LobbyControlsPanel';
import PartyLobbyStage from './PartyLobbyStage';
import ChampionBuildsModal from './ChampionBuildsModal';
import AugmentCard from './AugmentCard';
import LolStatIcon from './LolStatIcon';
import { Card, Badge, Button, Input, Tooltip, TooltipTrigger } from './ui';
import { ItemTooltipContent } from './ItemTooltipCard';
import { cn } from '../lib/utils';
import { getItemIconUrl, getSpellIconUrl, onIconError } from '../utils/ddragon';
import { rustBridge } from '../bridge';

const AUG_SLOTS_V65 = [
  { key: 'slot-3', reqLv: 3, label: 'Poz. 3', isBonus: false },
  { key: 'slot-7', reqLv: 7, label: 'Poz. 7', isBonus: false },
  { key: 'slot-11', reqLv: 11, label: 'Poz. 11', isBonus: false },
  { key: 'slot-15', reqLv: 15, label: 'Poz. 15', isBonus: false },
  { key: 'slot-bonus', reqLv: null, label: 'Bonus', isBonus: true }
];

const RANK_TIER_PL = {
  IRON: { name: 'Żelazo', color: '#9ca3af' },
  BRONZE: { name: 'Brąz', color: '#cd7f32' },
  SILVER: { name: 'Srebro', color: '#cbd5e1' },
  GOLD: { name: 'Złoto', color: '#facc15' },
  PLATINUM: { name: 'Platyna', color: '#2dd4bf' },
  EMERALD: { name: 'Szmaragd', color: '#34d399' },
  DIAMOND: { name: 'Diament', color: '#60a5fa' },
  MASTER: { name: 'Mistrz', color: '#c084fc' },
  GRANDMASTER: { name: 'Arcymistrz', color: '#f87171' },
  CHALLENGER: { name: 'Pretendent', color: '#fde047' },
  UNRANKED: { name: 'Unranked', color: '#949ba4' }
};

const APEX_TIERS = new Set(['MASTER', 'GRANDMASTER', 'CHALLENGER']);

function formatRankInfo(tierRaw, divisionRaw, lp = 0, summonerLevel = 0) {
  const tier = String(tierRaw || 'UNRANKED').toUpperCase();
  const meta = RANK_TIER_PL[tier] || RANK_TIER_PL.UNRANKED;
  if (tier === 'UNRANKED' || tier === 'NONE' || tier === 'NA') {
    return {
      label: 'Unranked',
      sub: summonerLevel > 0 ? `Poz. ${summonerLevel}` : null,
      color: meta.color,
      isRanked: false
    };
  }
  const div = !APEX_TIERS.has(tier) && divisionRaw ? ` ${divisionRaw}` : '';
  return {
    label: `${meta.name}${div}`,
    sub: lp > 0 ? `${lp} LP` : summonerLevel > 0 ? `Poz. ${summonerLevel}` : null,
    color: meta.color,
    isRanked: true
  };
}

function buildPreviewLiveStats(selectedBuild) {
  const dmg = selectedBuild?.damageType || 'AD';
  if (dmg === 'AP') {
    return {
      attackDamage: 92,
      abilityPower: 438,
      maxHealth: 2240,
      armor: 84,
      magicResist: 56,
      attackSpeedX100: 89,
      abilityHaste: 72,
      critChance: 0,
      armorPenFlat: 0,
      armorPenPct: 0,
      magicPenFlat: 33,
      magicPenPct: 40,
      lifesteal: 0,
      omnivamp: 12,
      healShieldPower: 0,
      moveSpeed: 392,
      tenacity: 20,
      currentGold: 1650,
      kills: 9,
      deaths: 4,
      assists: 17
    };
  }
  if (dmg === 'Tank') {
    return {
      attackDamage: 142,
      abilityPower: 34,
      maxHealth: 4680,
      armor: 214,
      magicResist: 168,
      attackSpeedX100: 94,
      abilityHaste: 65,
      critChance: 0,
      armorPenFlat: 0,
      armorPenPct: 0,
      magicPenFlat: 0,
      magicPenPct: 0,
      lifesteal: 0,
      omnivamp: 6,
      healShieldPower: 10,
      moveSpeed: 384,
      tenacity: 45,
      currentGold: 1480,
      kills: 4,
      deaths: 5,
      assists: 26
    };
  }
  if (dmg === 'Enchanter') {
    return {
      attackDamage: 78,
      abilityPower: 216,
      maxHealth: 2180,
      armor: 88,
      magicResist: 62,
      attackSpeedX100: 104,
      abilityHaste: 88,
      critChance: 0,
      armorPenFlat: 0,
      armorPenPct: 0,
      magicPenFlat: 0,
      magicPenPct: 0,
      lifesteal: 0,
      omnivamp: 0,
      healShieldPower: 42,
      moveSpeed: 396,
      tenacity: 25,
      currentGold: 1320,
      kills: 2,
      deaths: 3,
      assists: 31
    };
  }
  return {
    attackDamage: 274,
    abilityPower: 0,
    maxHealth: 2890,
    armor: 136,
    magicResist: 88,
    attackSpeedX100: 118,
    abilityHaste: 68,
    critChance: 25,
    armorPenFlat: 18,
    armorPenPct: 30,
    magicPenFlat: 0,
    magicPenPct: 0,
    lifesteal: 12,
    omnivamp: 10,
    healShieldPower: 0,
    moveSpeed: 398,
    tenacity: 30,
    currentGold: 1820,
    kills: 11,
    deaths: 4,
    assists: 14
  };
}

function makeAugMonogram(name) {
  const words = String(name || '')
    .replace(/[^a-zA-Z0-9ąćęłńóśźżĄĆĘŁŃÓŚŹŻ ]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0] || '?').slice(0, 2).toUpperCase();
}

const SPELL_LABEL_TO_DDRAGON = {
  'Błysk': 'SummonerFlash',
  'Śnieżka': 'SummonerSnowball',
  'Mana': 'SummonerMana',
  'Bariera': 'SummonerBarrier',
  'Oczyszcz.': 'SummonerBoost',
  'Duch': 'SummonerHaste',
  'Podpal.': 'SummonerDot',
  'Uzdrow.': 'SummonerHeal',
  'Wyczerp.': 'SummonerExhaust',
  Flash: 'SummonerFlash',
  Mark: 'SummonerSnowball',
  Snowball: 'SummonerSnowball',
  Clarity: 'SummonerMana',
  Barrier: 'SummonerBarrier',
  Cleanse: 'SummonerBoost',
  Ghost: 'SummonerHaste',
  Ignite: 'SummonerDot',
  Heal: 'SummonerHeal',
  Exhaust: 'SummonerExhaust'
};

function renderSpellBadge(rawLabel, key) {
  const lbl = String(rawLabel || '').trim();
  if (!lbl) return null;
  const ddKey = SPELL_LABEL_TO_DDRAGON[lbl];
  if (ddKey) {
    return (
      <img
        key={key}
        src={getSpellIconUrl(ddKey)}
        alt={lbl}
        title={lbl}
        className="roster-spell-ico"
        loading="lazy"
        onError={onIconError}
      />
    );
  }
  const initials = lbl
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <span key={key} className="roster-spell-monogram" title={lbl}>
      {initials || '?'}
    </span>
  );
}

function renderSixItemSlots(itemIds, languageMode) {
  const clean = (itemIds || []).map(Number).filter((id) => id > 0 && id !== 2052).slice(0, 6);
  return (
    <div className="roster-items-strip">
      {Array.from({ length: 6 }, (_, i) => {
        const iid = clean[i];
        if (!iid) return <span key={`empty-${i}`} className="roster-slot-empty" />;
        return (
          <img
            key={`${iid}-${i}`}
            src={itemIconUrl(iid)}
            alt=""
            loading="lazy"
            onError={onIconError}
            title={itemLabel(iid, languageMode)}
            className="roster-item-ico"
            style={{ width: 23, height: 23 }}
          />
        );
      })}
    </div>
  );
}

function itemIconUrl(numId) {
  const known = getItemByNumericId(numId);
  return getItemIconUrl(numId, known?.icon || null);
}

function itemLabel(numId, languageMode) {
  const known = getItemByNumericId(numId);
  if (!known) return `Przedmiot #${numId}`;
  return languageMode === 'en_only' ? known.name : known.namePl || known.name;
}

function buildPlayAramUrl(riotId, region = 'eune') {
  const raw = String(riotId || '').trim();
  const hashIdx = raw.indexOf('#');
  if (hashIdx <= 0 || hashIdx >= raw.length - 1) return null;
  const gameName = raw.slice(0, hashIdx).trim();
  const tagLine = raw.slice(hashIdx + 1).trim();
  if (!gameName || !tagLine) return null;
  const reg = String(region || 'eune').toLowerCase();
  return `https://playaram.gg/en/profile/${encodeURIComponent(reg)}/${encodeURIComponent(gameName)}%23${encodeURIComponent(tagLine)}`;
}

const GameTab = React.memo(function GameTab({
  champion,
  selectedBuild,
  preferredBuilds,
  learnedBuildInfo,
  onSelectBuild,
  pickedAugmentIds,
  rankedAugments,
  liveScannedAugments = [],
  liveMayhemMeta = null,
  enemyIds,
  quickCounters,
  adaptedItems = [],
  nextBuyInfo,
  augmentMilestone,
  levelProgress = null,
  liveMatchClockSec = 0,
  liveEnemyProfile = null,
  skillRec,
  teamCompAnalysis,
  personalProfile,
  leagueStatus,
  summonerInfo,
  region = 'eune',
  settings,
  onUpdateSettings,
  onToggleRiskAutomation,
  onTogglePick,
  onToggleFavorite,
  onAcceptMatch,
  onDeclineMatch,
  onToggleQueue,
  onCreateLobby,
  onSendChat,
  onOpenBuildEditor,
  onToast,
  onBenchSwap,
  onPickOffered,
  onTradeAction,
  onReroll,
  onSelectSkin,
  onSetSpells,
  onOpenTab,
  onInspectChampion,
  lobbyResetSeq = 0,
  sharedRoomCtrl = null,
  simPartySize = 0,
  verifiedRank = 'free'
}) {
  const [previewMatchLayout, setPreviewMatchLayout] = useState(false);
  const [previewChampSelect, setPreviewChampSelect] = useState(false);
  const [liveTab, setLiveTab] = useState('match'); // 'match' | 'teams' | 'counters'
  const [teamsSide, setTeamsSide] = useState('enemies'); // 'enemies' | 'allies' (Variant A: Enemies default!)
  const [scoutPlayers, setScoutPlayers] = useState([]);
  const [scoutFetchedKey, setScoutFetchedKey] = useState('');
  const [quickSearch, setQuickSearch] = useState('');
  const [inspectedPlayer, setInspectedPlayer] = useState(null);

  // Clicking the Gra rail button while in preview cleanly returns to Lobby!
  useEffect(() => {
    if (lobbyResetSeq > 0) {
      setPreviewMatchLayout(false);
      setPreviewChampSelect(false);
    }
  }, [lobbyResetSeq]);

  const phase = leagueStatus.phase || 'offline';
  const isInGame = phase === 'in_game';
  const isLivePhase = ['loading', 'game_start', 'in_game', 'reconnect'].includes(phase);
  const isChampSelect = phase === 'champ_select';
  const isReadyCheck = Boolean(leagueStatus.readyCheckActive);
  const isInQueue = Boolean(leagueStatus.inQueue);
  const showMatchCockpit = isLivePhase || previewMatchLayout;
  const showChampSelect = isChampSelect || previewChampSelect;

  const liveScoutKey = `${phase}_${leagueStatus?.gameId || 0}_${(leagueStatus?.liveRoster || []).length}`;
  useEffect(() => {
    if (!rustBridge.isDesktop || !isLivePhase) return;
    if (scoutFetchedKey === liveScoutKey) return;
    setScoutFetchedKey(liveScoutKey);
    rustBridge
      .fetchMatchScouting()
      .then((res) => {
        if (Array.isArray(res?.players)) setScoutPlayers(res.players);
      })
      .catch(() => {});
  }, [isLivePhase, liveScoutKey, scoutFetchedKey]);

  const scoutByName = useMemo(() => {
    const map = new Map();
    for (const sp of scoutPlayers) {
      if (sp.riotId) {
        const rid = String(sp.riotId).toLowerCase();
        map.set(rid, sp);
        const gn = rid.split('#')[0];
        if (gn) map.set(gn, sp);
      }
      if (sp.summonerName) map.set(String(sp.summonerName).toLowerCase(), sp);
    }
    return map;
  }, [scoutPlayers]);

  const pickedAugObjects = useMemo(
    () =>
      (pickedAugmentIds || [])
        .map((id) => rankedAugments.find((a) => a.id === id))
        .filter(Boolean),
    [pickedAugmentIds, rankedAugments]
  );

  // Build 5v5 roster:
  // - Real live data from Riot :2999 when in-game
  // - Clean zeroed loading state during loading/game_start/reconnect (NEVER leak fake Nasus/Yuumi preview data!)
  // - Mock preview roster ONLY when developer explicitly toggled `previewMatchLayout`
  const isLoadingMatch = isLivePhase && !isInGame && !previewMatchLayout;
  const { allyRoster, enemyRoster } = useMemo(() => {
    const raw = leagueStatus.liveRoster || [];
    if (isLivePhase && raw.length > 0) {
      return {
        allyRoster: raw.filter((p) => p.isAlly),
        enemyRoster: raw.filter((p) => !p.isAlly)
      };
    }
    if (isLoadingMatch) {
      return {
        allyRoster: [
          {
            championName: champion.name,
            summonerName: 'Ty',
            isAlly: true,
            isMe: true,
            level: 1,
            kills: 0,
            deaths: 0,
            assists: 0,
            creepScore: 0,
            isDead: false,
            items: []
          }
        ],
        enemyRoster: []
      };
    }
    const myRiotId = summonerInfo?.riotId || 'TwojNick#EUNE';
    const myNick = myRiotId.split('#')[0] || 'Ty';
    const mockAllies = [
      {
        championName: champion.name,
        summonerName: myNick,
        riotId: myRiotId,
        isAlly: true,
        isMe: true,
        level: skillRec.level || 14,
        kills: leagueStatus.liveStats?.kills || 11,
        deaths: leagueStatus.liveStats?.deaths || 4,
        assists: leagueStatus.liveStats?.assists || 14,
        creepScore: 48,
        isDead: false,
        summonerSpell1: 'Błysk',
        summonerSpell2: 'Śnieżka',
        previewRank: { tier: 'EMERALD', division: 'II', lp: 64, level: 248 },
        items:
          (leagueStatus.playerItems || []).length > 0
            ? leagueStatus.playerItems
            : [6692, 3047, 6610, 6333, 3053]
      },
      {
        championName: 'Vladimir',
        summonerName: 'BloodLord',
        riotId: 'BloodLord#EUNE',
        isAlly: true,
        isMe: false,
        level: 14,
        kills: 11,
        deaths: 6,
        assists: 14,
        creepScore: 52,
        isDead: false,
        summonerSpell1: 'Błysk',
        summonerSpell2: 'Duch',
        previewRank: { tier: 'DIAMOND', division: 'IV', lp: 28, level: 412 },
        items: [3157, 6653, 3020, 3089, 3135]
      },
      {
        championName: 'Vi',
        summonerName: 'PiltoverPunch',
        riotId: 'PiltoverPunch#PL1',
        isAlly: true,
        isMe: false,
        level: 13,
        kills: 9,
        deaths: 8,
        assists: 17,
        creepScore: 44,
        isDead: false,
        summonerSpell1: 'Błysk',
        summonerSpell2: 'Śnieżka',
        previewRank: { tier: 'PLATINUM', division: 'I', lp: 71, level: 186 },
        items: [3075, 3071, 3111, 3053]
      },
      {
        championName: 'Xerath',
        summonerName: 'ArcaneBolt',
        riotId: 'ArcaneBolt#EUNE',
        isAlly: true,
        isMe: false,
        level: 14,
        kills: 12,
        deaths: 5,
        assists: 18,
        creepScore: 66,
        isDead: false,
        summonerSpell1: 'Błysk',
        summonerSpell2: 'Bariera',
        previewRank: { tier: 'GOLD', division: 'II', lp: 45, level: 134 },
        items: [2503, 4645, 3020, 6653, 3135]
      },
      {
        championName: 'Sona',
        summonerName: 'ChordFlow',
        riotId: 'ChordFlow#EUW',
        isAlly: true,
        isMe: false,
        level: 13,
        kills: 3,
        deaths: 5,
        assists: 29,
        creepScore: 19,
        isDead: false,
        summonerSpell1: 'Błysk',
        summonerSpell2: 'Uzdrow.',
        previewRank: { tier: 'SILVER', division: 'I', lp: 88, level: 97 },
        items: [3158, 6617, 3003, 3504, 3107]
      }
    ];
    const previewEnemyIds =
      (enemyIds || []).length > 0 ? enemyIds : ['Ambessa', 'Gangplank', 'Lux', 'Poppy', 'Ashe'];
    const mockPresets = [
      { nick: 'IronFang', tag: 'EUNE', k: 7, d: 5, a: 14, spells: ['Błysk', 'Śnieżka'], rank: { tier: 'EMERALD', division: 'II', lp: 52, level: 309 }, items: [3075, 3071, 3047, 6333, 3065] },
      { nick: 'Redmamfis', tag: '2137', k: 18, d: 6, a: 11, spells: ['Błysk', 'Oczyszcz.'], rank: { tier: 'DIAMOND', division: 'III', lp: 19, level: 521 }, items: [3031, 3508, 3006, 3036, 6676, 3072] },
      { nick: 'StarBeam', tag: 'EUNE', k: 9, d: 6, a: 18, spells: ['Błysk', 'Bariera'], rank: { tier: 'PLATINUM', division: 'II', lp: 81, level: 214 }, items: [2503, 3137, 3020, 4645, 3089] },
      { nick: 'HammerWall', tag: 'PL1', k: 3, d: 8, a: 22, spells: ['Błysk', 'Śnieżka'], rank: { tier: 'GOLD', division: 'I', lp: 37, level: 162 }, items: [3084, 3075, 3111, 2504] },
      { nick: 'FrostArrow', tag: 'EUW', k: 5, d: 4, a: 24, spells: ['Błysk', 'Wyczerp.'], rank: { tier: 'UNRANKED', division: '', lp: 0, level: 68 }, items: [3158, 6672, 3085, 3033, 3006] }
    ];
    const mockEnemies = previewEnemyIds.map((eid, idx) => {
      const ec = getChampionById(eid);
      const mp = mockPresets[idx % mockPresets.length];
      return {
        championName: ec ? ec.name : eid,
        summonerName: mp.nick,
        riotId: `${mp.nick}#${mp.tag}`,
        isAlly: false,
        isMe: false,
        level: skillRec.level || 14,
        kills: mp.k,
        deaths: mp.d,
        assists: mp.a,
        creepScore: 29 + idx * 11,
        isDead: false,
        summonerSpell1: mp.spells[0],
        summonerSpell2: mp.spells[1],
        previewRank: mp.rank,
        items: mp.items
      };
    });
    return { allyRoster: mockAllies, enemyRoster: mockEnemies };
  }, [isLivePhase, isLoadingMatch, leagueStatus.liveRoster, leagueStatus.liveStats, leagueStatus.playerItems, champion.name, enemyIds, skillRec.level, summonerInfo?.riotId]);

  const effectiveMatchSec = isInGame
    ? liveMatchClockSec || leagueStatus.gameTime || 0
    : isLoadingMatch
    ? 0
    : 742;
  const elapsedSinceSync = isInGame
    ? Math.max(0, Math.min(20, effectiveMatchSec - Number(leagueStatus.gameTime || 0)))
    : 0;
  const matchIntel = useMemo(
    () => analyzeLiveMatchState([...allyRoster, ...enemyRoster], effectiveMatchSec, selectedBuild),
    [allyRoster, enemyRoster, effectiveMatchSec, selectedBuild]
  );
  const minimalCounterItems = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const grp of quickCounters || []) {
      for (const it of grp.items || []) {
        if (!it || seen.has(it.key)) continue;
        seen.add(it.key);
        out.push({ item: it, reason: grp.title });
        if (out.length >= 3) return out;
      }
    }
    return out;
  }, [quickCounters]);

  // Ultra-fast quick search results (augments + items!)
  const quickSearchResults = useMemo(() => {
    const q = quickSearch.trim().toLowerCase();
    if (q.length < 2) return null;
    const augHits = rankedAugments
      .filter(
        (a) =>
          a.name.toLowerCase().includes(q) ||
          (a.namePl || '').toLowerCase().includes(q) ||
          (a.descPl || '').toLowerCase().includes(q)
      )
      .slice(0, 6);
    return { augHits };
  }, [quickSearch, rankedAugments]);

  // Resolve equipped base skinNum from (1) explicit selectedSkinNum (LCU / Live Client / restored session),
  // (2) Live Client Data allPlayers[].skinId for self, (3) ownedSkins lookup for chromas, (4) selectedSkinId % 1000!
  const [heroSplashBroken, setHeroSplashBroken] = useState(false);
  const myRosterSkinId = useMemo(() => {
    const meRow = (allyRoster || []).find((p) => p.isMe);
    return typeof meRow?.skinId === 'number' && meRow.skinId > 0 ? meRow.skinId : 0;
  }, [allyRoster]);

  const equippedSkinNum = useMemo(() => {
    if (
      typeof leagueStatus?.selectedSkinNum === 'number' &&
      Number.isFinite(leagueStatus.selectedSkinNum) &&
      leagueStatus.selectedSkinNum >= 0
    ) {
      return leagueStatus.selectedSkinNum;
    }
    if (myRosterSkinId > 0) return myRosterSkinId;
    const sid = Number(leagueStatus?.selectedSkinId || 0);
    const ck = Number(champion?.key || 0);
    if (sid >= 1000 && ck > 0 && Math.floor(sid / 1000) === ck) {
      const matched = (leagueStatus?.ownedSkins || []).find((sk) => Number(sk.id) === sid);
      if (matched && typeof matched.skinNum === 'number') return matched.skinNum;
      return sid % 1000;
    }
    return 0;
  }, [
    leagueStatus?.selectedSkinNum,
    leagueStatus?.selectedSkinId,
    leagueStatus?.ownedSkins,
    myRosterSkinId,
    champion?.key
  ]);

  useEffect(() => {
    setHeroSplashBroken(false);
  }, [champion?.id, equippedSkinNum]);

  // Threat composition & per-enemy counter items for the dedicated LIVE "Kontry" tab
  const liveCountersBoard = useMemo(() => {
    const threats = {
      ap: [],
      ad: [],
      tank: [],
      heal: [],
      cc: []
    };
    const itemMap = new Map();

    const registerItem = (it, targetChamp, reason, priorityScore) => {
      if (!it || !it.key) return;
      const existing = itemMap.get(it.key);
      if (!existing) {
        itemMap.set(it.key, {
          item: it,
          targets: targetChamp ? [targetChamp] : [],
          reasons: reason ? [reason] : [],
          score: priorityScore || 1
        });
      } else {
        existing.score += priorityScore || 1;
        if (targetChamp && !existing.targets.some((c) => c.id === targetChamp.id)) {
          existing.targets.push(targetChamp);
        }
        if (reason && !existing.reasons.includes(reason)) {
          existing.reasons.push(reason);
        }
      }
    };

    for (const p of enemyRoster || []) {
      const ch = findChampionByName(p.championName);
      if (!ch) continue;
      const weak = getEnemyWeaknessProfile(ch, Array.isArray(p.items) ? p.items : [], selectedBuild);
      const roles = Array.isArray(ch.roles) ? ch.roles.map((r) => String(r).toLowerCase()) : [];
      const tags = (weak?.weaknesses || []).map((w) => String(w.tag || '').toLowerCase());
      const buildLbl = String(weak?.liveBuild?.label || '').toLowerCase();

      const isAp =
        buildLbl.includes('ap') ||
        roles.some((r) => r.includes('mage') || r.includes('ap') || r.includes('enchanter'));
      const isAd =
        buildLbl.includes('ad') ||
        buildLbl.includes('kryt') ||
        buildLbl.includes('leth') ||
        roles.some((r) => r.includes('marksman') || r.includes('adc') || r.includes('fighter') || r.includes('assassin'));
      const isTank =
        buildLbl.includes('tank') ||
        buildLbl.includes('hp') ||
        tags.some((t) => t.includes('tank') || t.includes('hp') || t.includes('pancerz')) ||
        roles.some((r) => r.includes('tank') || r.includes('juggernaut'));
      const isHeal =
        tags.some((t) => t.includes('lecz') || t.includes('heal') || t.includes('vamp') || t.includes('drain')) ||
        roles.some((r) => r.includes('enchanter'));
      const isCc =
        tags.some((t) => t.includes('cc') || t.includes('engage') || t.includes('kontr')) ||
        roles.some((r) => r.includes('tank') || r.includes('support') || r.includes('catcher'));

      if (isAp) threats.ap.push(ch);
      if (isAd || (!isAp && !isTank)) threats.ad.push(ch);
      if (isTank) threats.tank.push(ch);
      if (isHeal) threats.heal.push(ch);
      if (isCc) threats.cc.push(ch);

      for (const ci of weak?.counterItems || []) {
        const primaryReason = weak?.weaknesses?.[0]?.tag || weak?.liveBuild?.label || 'Kontra';
        registerItem(ci, ch, primaryReason, 2);
      }
    }

    for (const grp of quickCounters || []) {
      const prio = grp.priority === 'HIGH' ? 4 : 2;
      for (const it of grp.items || []) {
        registerItem(it, null, grp.title, prio);
      }
    }

    const total = Math.max(1, (enemyRoster || []).length);
    const threatRows = [
      { id: 'ap', label: 'Obrażenia AP', stat: 'ap', color: '#a78bfa', champs: threats.ap },
      { id: 'ad', label: 'Obrażenia AD', stat: 'ad', color: '#fb923c', champs: threats.ad },
      { id: 'tank', label: 'Tank / HP', stat: 'hp', color: '#4ade80', champs: threats.tank },
      { id: 'heal', label: 'Leczenie / Sustain', stat: 'grievous', color: '#f87171', champs: threats.heal },
      { id: 'cc', label: 'Kontrola CC', stat: 'tenacity', color: '#38bdf8', champs: threats.cc }
    ].map((row) => ({
      ...row,
      count: row.champs.length,
      pct: Math.round((row.champs.length / total) * 100)
    }));

    const items = Array.from(itemMap.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);

    return { threatRows, items };
  }, [enemyRoster, selectedBuild, quickCounters]);

  // v0.50 Full 6-slot core build (5 items + boots or 6 items, filled from situational)
  const coreIconItems = useMemo(() => {
    const rawKeys = [
      ...(selectedBuild?.core || []).slice(0, 1),
      ...(selectedBuild?.boots || []).slice(0, 1),
      ...(selectedBuild?.core || []).slice(1),
      ...(selectedBuild?.situational || [])
    ];
    const seen = new Set();
    const out = [];
    for (const k of rawKeys) {
      const it = getItem(k);
      if (!it || seen.has(it.key)) continue;
      seen.add(it.key);
      out.push(it);
      if (out.length >= 6) break;
    }
    return out;
  }, [selectedBuild]);

  // Situational items for compact summary strip on Mecz
  const situationalPreviewItems = useMemo(() => {
    const coreKeys = new Set(coreIconItems.map((it) => it.key));
    const seen = new Set();
    const out = [];
    for (const k of selectedBuild?.situational || []) {
      const it = getItem(k);
      if (!it || coreKeys.has(it.key) || seen.has(it.key)) continue;
      seen.add(it.key);
      out.push(it);
      if (out.length >= 5) break;
    }
    return out;
  }, [selectedBuild, coreIconItems]);

  // Unique picked cards for the dedicated 5-slot Augments section
  const uniquePickedCards = useMemo(() => {
    const out = [];
    const seenCardIds = new Set();
    for (const c of pickedAugObjects || []) {
      if (c && c.id && !seenCardIds.has(c.id)) {
        seenCardIds.add(c.id);
        out.push(c);
      }
    }
    return out;
  }, [pickedAugObjects]);

  // =========================================================================
  // PHASE A: SEARCHING / QUEUE / READY-CHECK / CLIENT LOBBY
  // =========================================================================
  if (!showChampSelect && !showMatchCockpit) {
    return (
      <div className="gra-queue-wrap tab-view-enter">
        <PartyLobbyStage
          leagueStatus={leagueStatus}
          summonerInfo={summonerInfo}
          personalProfile={personalProfile}
          settings={settings}
          onUpdateSettings={onUpdateSettings}
          onToggleRiskAutomation={onToggleRiskAutomation}
          onAcceptMatch={onAcceptMatch}
          onDeclineMatch={onDeclineMatch}
          onToggleQueue={onToggleQueue}
          onCreateLobby={onCreateLobby}
          onSendChat={onSendChat}
          onPreviewMatchLayout={() => setPreviewMatchLayout(true)}
          onPreviewChampSelect={() => setPreviewChampSelect(true)}
          onToast={onToast}
          sharedRoomCtrl={sharedRoomCtrl}
          simPartySize={simPartySize}
          verifiedRank={verifiedRank}
        />
      </div>
    );
  }

  // =========================================================================
  // PHASE B: CHAMP SELECT (REWRITTEN 2-COLUMN VARIANT B)
  // =========================================================================
  if (showChampSelect && !previewMatchLayout) {
    const csIsPreview = !isChampSelect && previewChampSelect;
    const csStatus = csIsPreview
      ? {
          ...leagueStatus,
          phase: 'champ_select',
          connected: true,
          championKey: Number(champion?.key || 54),
          benchEnabled: true,
          rerollsRemaining: 1,
          offeredChampionKeys: [202, 99],
          benchChampionKeys: [63, 21, 516],
          spell1Id: 32,
          spell2Id: 4,
          selectedSkinId: Number(champion?.key || 54) * 1000 + 2,
          ownedSkins: [
            { id: Number(champion?.key || 54) * 1000, skinNum: 0, name: `${champion.name} (Bazowa)`, isChroma: false, colors: [] },
            { id: Number(champion?.key || 54) * 1000 + 1, skinNum: 1, name: `${champion.name} · Edycja II`, isChroma: false, colors: [] },
            { id: Number(champion?.key || 54) * 1000 + 101, skinNum: 1, name: 'Rubinowa', isChroma: true, colors: ['#ef4444', '#7f1d1d'] },
            { id: Number(champion?.key || 54) * 1000 + 102, skinNum: 1, name: 'Ametystowa', isChroma: true, colors: ['#a855f7', '#581c87'] },
            { id: Number(champion?.key || 54) * 1000 + 2, skinNum: 2, name: `${champion.name} · Edycja III`, isChroma: false, colors: [] },
            { id: Number(champion?.key || 54) * 1000 + 201, skinNum: 2, name: 'Szmaragdowa', isChroma: true, colors: ['#34d399'] },
            { id: Number(champion?.key || 54) * 1000 + 202, skinNum: 2, name: 'Szafirowa', isChroma: true, colors: ['#3b82f6'] },
            { id: Number(champion?.key || 54) * 1000 + 203, skinNum: 2, name: 'Obsydianowa', isChroma: true, colors: ['#c084fc', '#1e1b4b'] }
          ],
          teammates: [
            { cellId: 1, summonerName: 'urmog', riotId: 'urmog#EUNE', championKey: 82, tradeId: 11, tradeState: 'AVAILABLE' },
            { cellId: 2, summonerName: 'burzyn', riotId: 'burzyn#xdd', championKey: 25, tradeId: 12, tradeState: 'RECEIVED' },
            { cellId: 3, summonerName: '3en9', riotId: '3en9#EUNE', championKey: 222, tradeId: 13, tradeState: 'AVAILABLE' },
            { cellId: 4, summonerName: 'kamil', riotId: 'kamil#EUNE', championKey: 81, tradeId: 14, tradeState: 'SENT' }
          ],
          previewChat: [
            { id: 'p1', sender: 'urmog', body: 'bierz morde' },
            { id: 'p2', sender: 'burzyn', body: 'mam morgane' },
            { id: 'p3', sender: '3en9', body: 'lecimy' }
          ]
        }
      : leagueStatus;

    return (
      <LobbyControlsPanel
        champion={champion}
        selectedBuild={selectedBuild}
        settings={settings}
        leagueStatus={csStatus}
        region={region}
        autoAccept={Boolean(settings.autoAcceptMatch)}
        autoPickFavorites={Boolean(settings.autoPickFavorites)}
        favoriteChampionKeys={settings.favoriteChampionKeys || []}
        onToggleAutoAccept={(v) =>
          onToggleRiskAutomation
            ? onToggleRiskAutomation('autoAcceptMatch', v)
            : onUpdateSettings({ ...settings, autoAcceptMatch: v })
        }
        onAcceptMatch={onAcceptMatch}
        onDeclineMatch={onDeclineMatch}
        onToggleQueue={onToggleQueue}
        onBenchSwap={onBenchSwap}
        onPickOffered={onPickOffered}
        onTradeAction={onTradeAction}
        onReroll={onReroll}
        onSelectSkin={onSelectSkin}
        onSetSpells={onSetSpells}
        onSendChat={onSendChat}
        preferredBuilds={preferredBuilds}
        learnedBuildInfo={learnedBuildInfo}
        onSelectBuild={onSelectBuild}
        onOpenBuildEditor={onOpenBuildEditor}
        isPreview={csIsPreview}
        onExitPreview={() => setPreviewChampSelect(false)}
      />
    );
  }

  // =========================================================================
  // PHASE C: LIVE IN-GAME MATCH COCKPIT (v0.65: 15 LIVE STATS + 5 AUG SLOTS + VARIANT A ROSTER)
  // =========================================================================
  const isPreviewStats = Boolean(previewMatchLayout && !isInGame);
  const rawStats = leagueStatus.liveStats || {};
  const previewSample = isPreviewStats ? buildPreviewLiveStats(selectedBuild) : null;
  const st = isPreviewStats ? previewSample : rawStats;
  const ownedSet = new Set((leagueStatus.playerItems || []).map(String));
  const hasAnyTier2Boots = Array.from(ownedSet).some((id) => TIER2_BOOTS_IDS.has(id));
  const realThreat =
    matchIntel.dominatingEnemy && Number(matchIntel.dominatingEnemy.kills || 0) >= 3
      ? matchIntel.dominatingEnemy
      : null;

  const topSignalLabel =
    (quickCounters || [])[0]?.title ||
    (realThreat ? `Uwaga: ${realThreat.champ?.name || realThreat.championName}` : 'Skład 5v5');
  const nextItemName = nextBuyInfo?.nextItem
    ? settings.languageMode === 'en_only'
      ? nextBuyInfo.nextItem.name
      : nextBuyInfo.nextItem.namePl || nextBuyInfo.nextItem.name
    : null;

  const dmgType = selectedBuild?.damageType || 'AD';
  const dmgColor =
    dmgType === 'AP'
      ? '#786cff'
      : dmgType === 'Tank'
      ? '#39d353'
      : dmgType === 'Enchanter'
      ? '#4ce0a0'
      : '#f09236';

  const asDisplay = ((Number(st.attackSpeedX100 || 0) / 100)).toFixed(2);
  const armorPenFlat = Math.round(st.armorPenFlat || 0);
  const armorPenPct = Math.round(st.armorPenPct || 0);
  const armorPenText =
    armorPenPct > 0 && armorPenFlat > 0
      ? `${armorPenFlat} · ${armorPenPct}%`
      : armorPenPct > 0
      ? `${armorPenPct}%`
      : `${armorPenFlat}`;

  const magicPenFlat = Math.round(st.magicPenFlat || 0);
  const magicPenPct = Math.round(st.magicPenPct || 0);
  const magicPenText =
    magicPenPct > 0 && magicPenFlat > 0
      ? `${magicPenFlat} · ${magicPenPct}%`
      : magicPenPct > 0
      ? `${magicPenPct}%`
      : `${magicPenFlat}`;

  const liveStatTiles = [
    { key: 'ad', label: 'AD', val: Math.round(st.attackDamage || 0), title: 'Obrażenia od Ataku (AD)' },
    { key: 'ap', label: 'AP', val: Math.round(st.abilityPower || 0), title: 'Moc Umiejętności (AP)' },
    { key: 'hp', label: 'Zdrowie', val: Math.round(st.maxHealth || 0), title: 'Maksymalne Zdrowie (HP)' },
    { key: 'armor', label: 'Pancerz', val: Math.round(st.armor || 0), title: 'Pancerz (Armor)' },
    { key: 'mr', label: 'MR', val: Math.round(st.magicResist || 0), title: 'Odporność na Magię (MR)' },
    { key: 'as', label: 'Pręd. ataku', val: asDisplay, title: 'Prędkość Ataku (AS)' },
    { key: 'ah', label: 'Haste (AH)', val: Math.round(st.abilityHaste || 0), title: 'Przyspieszenie Umiejętności (AH)' },
    { key: 'crit', label: 'Kryt', val: `${Math.round(st.critChance || 0)}%`, title: 'Szansa na Trafienie Krytyczne' },
    { key: 'lethality', label: 'Lethality / Pen', val: armorPenText, title: 'Destrukcja / Przebicie pancerza (%)' },
    { key: 'mpen', label: 'Przeb. magii', val: magicPenText, title: 'Przebicie odporności na magię' },
    { key: 'lifesteal', label: 'Kradz. życia', val: `${Math.round(st.lifesteal || 0)}%`, title: 'Kradzież życia (Lifesteal)' },
    { key: 'omnivamp', label: 'Wszechwamp.', val: `${Math.round(st.omnivamp || 0)}%`, title: 'Wszechwampiryzm (Omnivamp)' },
    { key: 'heal', label: 'Lecz. / Tarcze', val: `${Math.round(st.healShieldPower || 0)}%`, title: 'Siła leczenia i tarcz' },
    { key: 'ms', label: 'Pręd. ruchu', val: Math.round(st.moveSpeed || 0), title: 'Prędkość ruchu (Move Speed)' },
    { key: 'tenacity', label: 'Nieustępl.', val: `${Math.round(st.tenacity || 0)}%`, title: 'Nieustępliwość (Tenacity)' }
  ];

  const cardIconCounts = new Map();
  for (const c of uniquePickedCards) {
    if (c.icon) cardIconCounts.set(c.icon, (cardIconCounts.get(c.icon) || 0) + 1);
  }

  const renderRosterRow = (p, idx, isEnemy) => {
    const ch = findChampionByName(p.championName) || getChampionById(p.championName);
    const weak = ch ? getEnemyWeaknessProfile(ch, p.items || [], selectedBuild) : null;
    const displayRiotId =
      p.riotId ||
      (p.summonerName ? String(p.summonerName) : 'Gracz');
    const aramUrl = buildPlayAramUrl(displayRiotId, region);
    const scout =
      scoutByName.get(String(p.riotId || '').toLowerCase()) ||
      scoutByName.get(String(p.summonerName || '').toLowerCase()) ||
      scoutByName.get(String(displayRiotId).split('#')[0].toLowerCase()) ||
      null;

    const rankInfo = scout
      ? formatRankInfo(scout.soloTier, scout.soloDivision, scout.soloLp || 0, scout.summonerLevel || 0)
      : p.previewRank
      ? formatRankInfo(p.previewRank.tier, p.previewRank.division, p.previewRank.lp || 0, p.previewRank.level || 0)
      : formatRankInfo('UNRANKED', '', 0, 0);

    const splashUrl = ch
      ? `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${ch.id}_0.jpg`
      : null;
    const respawnLeft = p.isDead
      ? Math.max(0, Math.ceil(Number(p.respawnTimer || 0) - elapsedSinceSync))
      : 0;
    const isMvp =
      !p.isMe &&
      Number(p.kills || 0) >= 6 &&
      Number(p.kills || 0) > Number(p.deaths || 0) * 1.5;
    const buildLabel = p.isMe
      ? selectedBuild?.name || weak?.liveBuild?.label || 'Standardowy'
      : weak?.liveBuild?.label || 'Standardowy';
    const buildTone = p.isMe
      ? (dmgType === 'AP' ? 'ap' : dmgType === 'Tank' ? 'tank' : dmgType === 'Enchanter' ? 'heal' : 'ad')
      : weak?.liveBuild?.tone || 'neutral';

    const cleanItems = (p.items || [])
      .map(Number)
      .filter((id) => id > 0 && id !== 2052 && id !== 220013)
      .slice(0, 6);
    const kdaRatio = ((Number(p.kills || 0) + Number(p.assists || 0)) / Math.max(1, Number(p.deaths || 0))).toFixed(2);
    const rowKey = `${isEnemy ? 'e' : 'a'}-${p.championName}-${idx}`;

    const toneBadgeCls =
      buildTone === 'ap'
        ? 'border-[rgba(192,132,252,0.4)] bg-[rgba(192,132,252,0.14)] text-[#e9d5ff]'
        : buildTone === 'ad'
        ? 'border-[rgba(251,146,60,0.4)] bg-[rgba(251,146,60,0.14)] text-[#fed7aa]'
        : buildTone === 'tank'
        ? 'border-[rgba(56,189,248,0.4)] bg-[rgba(56,189,248,0.14)] text-[#bae6fd]'
        : buildTone === 'heal'
        ? 'border-[rgba(52,211,153,0.4)] bg-[rgba(52,211,153,0.14)] text-[#a7f3d0]'
        : 'border-[var(--ch-border)] bg-[rgba(255,255,255,0.06)] text-[var(--ch-secondary)]';

    return (
      <div
        key={rowKey}
        role="button"
        tabIndex={0}
        onClick={() => setInspectedPlayer(p)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setInspectedPlayer(p);
          }
        }}
        className={cn(
          'relative overflow-hidden rounded-[12px] border border-solid grid grid-cols-[minmax(220px,1.5fr)_minmax(115px,0.75fr)_minmax(96px,0.62fr)_minmax(204px,1.15fr)_auto] max-[1220px]:grid-cols-[minmax(188px,1.4fr)_minmax(96px,0.68fr)_minmax(84px,0.56fr)_minmax(180px,1.1fr)_auto] items-center gap-3 max-[1220px]:gap-2 px-3 max-[1220px]:px-2.5 cursor-pointer transition-colors min-h-0 h-full',
          p.isMe
            ? 'border-[rgba(var(--ch-accent-rgb),0.58)] bg-[var(--ch-card)]'
            : isEnemy
            ? 'border-[rgba(248,113,113,0.22)] hover:border-[rgba(248,113,113,0.45)] bg-[var(--ch-card)]'
            : 'border-[rgba(56,189,248,0.22)] hover:border-[rgba(56,189,248,0.45)] bg-[var(--ch-card)]',
          p.isDead && 'opacity-80'
        )}
      >
        {splashUrl && (
          <div
            aria-hidden="true"
            style={{ backgroundImage: `url(${splashUrl})` }}
            className="pointer-events-none absolute inset-0 bg-cover bg-[position:20%_25%] opacity-25"
          />
        )}
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-0',
            isEnemy
              ? 'bg-[linear-gradient(90deg,rgba(14,15,20,0.88)_0%,rgba(14,15,20,0.82)_42%,rgba(28,14,18,0.88)_100%)]'
              : 'bg-[linear-gradient(90deg,rgba(14,15,20,0.88)_0%,rgba(14,15,20,0.82)_42%,rgba(13,22,34,0.88)_100%)]'
          )}
        />

        {/* COL 1: Portrait + Champ + Role + Riot ID */}
        <div className="relative z-10 flex items-center gap-2.5 min-w-0">
          <div className="relative w-12 h-12 max-[1220px]:w-11 max-[1220px]:h-11 shrink-0">
            {ch?.icon ? (
              <img
                src={ch.icon}
                alt={ch.name}
                onError={onIconError}
                className={cn(
                  'w-full h-full rounded-[10px] object-cover border border-solid block',
                  p.isMe ? 'border-[var(--ch-accent)]' : isEnemy ? 'border-[rgba(248,113,113,0.4)]' : 'border-[rgba(56,189,248,0.4)]',
                  p.isDead && 'grayscale'
                )}
              />
            ) : (
              <div className="w-full h-full rounded-[10px] bg-[var(--ch-surface)] border border-solid border-[var(--ch-border)] flex items-center justify-center text-[var(--ch-muted)] font-bold">
                ?
              </div>
            )}
            <span className="absolute -bottom-1 -right-1 min-w-[18px] h-[17px] px-1 rounded-[5px] bg-[#0b0e14] border border-solid border-[rgba(255,255,255,0.2)] text-[10px] font-black text-[#f8fafc] inline-flex items-center justify-center tabular-nums leading-none">
              {p.level || 1}
            </span>
            {p.isDead && (
              <span className="absolute inset-0 rounded-[10px] bg-[rgba(0,0,0,0.58)] flex flex-col items-center justify-center text-[10px] font-black text-[#fca5a5] leading-tight">
                <Skull size={12} />
                {respawnLeft > 0 ? `${respawnLeft}s` : ''}
              </span>
            )}
          </div>

          <div className="min-w-0 flex flex-col gap-0.5 flex-1">
            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
              <span className="text-[14px] max-[1220px]:text-[13px] font-black text-[var(--ch-fg)] truncate leading-tight">
                {ch ? ch.name : p.championName}
              </span>
              {p.isMe && (
                <span className="rounded-[5px] bg-[var(--ch-accent)] text-[var(--ch-accent-fg)] px-1.5 py-[1px] text-[9.5px] font-black leading-none shrink-0">
                  TY
                </span>
              )}
              {!p.isMe && isMvp && (
                <span className="inline-flex items-center gap-0.5 rounded-[5px] bg-[rgba(251,191,36,0.18)] border border-solid border-[rgba(251,191,36,0.45)] text-[#fde68a] px-1.5 py-[1px] text-[9.5px] font-black leading-none shrink-0">
                  <Crown size={9} /> MVP
                </span>
              )}
              {p.isDead && (
                <span className="rounded-[5px] bg-[rgba(248,113,113,0.18)] border border-solid border-[rgba(248,113,113,0.4)] text-[#fca5a5] px-1.5 py-[1px] text-[9.5px] font-bold leading-none shrink-0">
                  Martwy{respawnLeft > 0 ? ` · ${respawnLeft}s` : ''}
                </span>
              )}
              <span className={cn('rounded-[5px] border border-solid px-1.5 py-[1px] text-[9.5px] font-bold leading-none shrink-0', toneBadgeCls)}>
                {buildLabel}
              </span>
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <span
                title={displayRiotId}
                className="text-[12px] max-[1220px]:text-[11px] font-semibold text-[var(--ch-secondary)] truncate"
              >
                {displayRiotId}
              </span>
              {(p.summonerSpell1 || p.summonerSpell2) && (
                <span className="inline-flex items-center gap-1 shrink-0">
                  {renderSpellBadge(p.summonerSpell1, `${rowKey}-s1`)}
                  {renderSpellBadge(p.summonerSpell2, `${rowKey}-s2`)}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* COL 2: RANK */}
        <div
          title={rankInfo.sub ? `${rankInfo.label} · ${rankInfo.sub}` : rankInfo.label}
          className="relative z-10 flex flex-col items-start gap-0.5 min-w-0"
        >
          <span
            style={{
              borderColor: rankInfo.isRanked ? `${rankInfo.color}55` : 'var(--ch-border)',
              backgroundColor: rankInfo.isRanked ? `${rankInfo.color}1c` : 'rgba(255,255,255,0.04)',
              color: rankInfo.isRanked ? rankInfo.color : 'var(--ch-muted)'
            }}
            className="inline-flex items-center gap-1.5 rounded-[7px] border border-solid px-2 py-[3px] text-[11px] max-[1220px]:text-[10.5px] font-extrabold leading-none max-w-full truncate"
          >
            <span
              style={{ backgroundColor: rankInfo.color || '#94a3b8' }}
              className="w-[7px] h-[7px] rounded-full shrink-0"
            />
            <span className="truncate">{rankInfo.label}</span>
          </span>
          {rankInfo.sub && (
            <span className="text-[10px] font-semibold text-[var(--ch-muted)] pl-0.5 truncate max-w-full">
              {rankInfo.sub}
            </span>
          )}
        </div>

        {/* COL 3: KDA & CS */}
        <div className="relative z-10 flex flex-col items-center min-w-0 text-center">
          <div className="text-[13.5px] max-[1220px]:text-[12.5px] font-black text-[var(--ch-fg)] tabular-nums leading-tight">
            {p.kills ?? 0} / <span className="text-[#f87171]">{p.deaths ?? 0}</span> / {p.assists ?? 0}
          </div>
          <div className="text-[10.5px] font-semibold text-[var(--ch-muted)] tabular-nums">
            {p.creepScore ?? 0} CS · {kdaRatio}
          </div>
        </div>

        {/* COL 4: 6 ITEMS (with LoL Shop ItemTooltipCard!) */}
        <div className="relative z-10 flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
          {[0, 1, 2, 3, 4, 5].map((slot) => {
            const iid = cleanItems[slot];
            if (!iid) {
              return (
                <span
                  key={`${rowKey}-empty-${slot}`}
                  className="w-8 h-8 max-[1220px]:w-7 max-[1220px]:h-7 rounded-[7px] border border-dashed border-[rgba(255,255,255,0.12)] bg-[rgba(0,0,0,0.28)] shrink-0"
                />
              );
            }
            const known = getItemByNumericId(iid);
            const lbl = itemLabel(iid, settings.languageMode);
            if (!known) {
              return (
                <img
                  key={`${rowKey}-it-${slot}`}
                  src={itemIconUrl(iid)}
                  alt={lbl}
                  loading="lazy"
                  onError={onIconError}
                  title={lbl}
                  className="w-8 h-8 max-[1220px]:w-7 max-[1220px]:h-7 rounded-[7px] border border-solid border-[rgba(255,255,255,0.18)] object-cover shrink-0 bg-[#12141c]"
                />
              );
            }
            return (
              <Tooltip key={`${rowKey}-it-${slot}`}>
                <TooltipTrigger asChild>
                  <img
                    src={itemIconUrl(iid)}
                    alt={lbl}
                    loading="lazy"
                    onError={onIconError}
                    className="w-8 h-8 max-[1220px]:w-7 max-[1220px]:h-7 rounded-[7px] border border-solid border-[rgba(255,255,255,0.18)] object-cover shrink-0 bg-[#12141c] hover:border-[var(--ch-accent)] transition-colors"
                  />
                </TooltipTrigger>
                <ItemTooltipContent item={known} name={lbl} />
              </Tooltip>
            );
          })}
        </div>

        {/* COL 5: ACTIONS */}
        <div className="relative z-10 flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
          {aramUrl && (
            <button
              type="button"
              title={`Otwórz ${displayRiotId} na playaram.gg`}
              onClick={() => rustBridge.openExternalUrl(aramUrl)}
              className="w-7 h-7 rounded-[7px] border border-solid border-[var(--ch-border)] bg-[rgba(0,0,0,0.34)] text-[var(--ch-secondary)] hover:text-[var(--ch-fg)] hover:border-[var(--ch-border-strong)] inline-flex items-center justify-center cursor-pointer"
            >
              <ExternalLink size={12} />
            </button>
          )}
          <Button
            variant="secondary"
            size="sm"
            className="h-7 px-2.5 text-[11.5px] font-bold bg-[rgba(0,0,0,0.38)]"
            onClick={() => setInspectedPlayer(p)}
          >
            Build ›
          </Button>
        </div>
      </div>
    );
  };

  const activeRoster = teamsSide === 'enemies' ? enemyRoster : allyRoster;

  return (
    <div
      key="phase-live"
      className={cn(
        'v65-live-root flex flex-col gap-2.5 max-[1220px]:gap-2 min-w-0',
        liveTab === 'counters' ? 'is-counters-tab pb-4' : 'h-full min-h-0 flex-1 overflow-hidden'
      )}
    >
      {/* SINGLE COMPACT TOP BAR: MECZ | DRUŻYNY | KONTRY + SEARCH */}
      <div className="flex items-center justify-between gap-2.5 h-[44px] max-[1220px]:h-[40px] shrink-0">
        <div className="flex items-center gap-2">
          <div
            role="tablist"
            aria-label="Widok meczu"
            className="inline-flex items-center gap-1 p-1 rounded-[10px] border border-solid border-[var(--ch-border)] bg-[var(--ch-card)]"
          >
            {[
              ['match', 'Mecz'],
              ['teams', 'Drużyny'],
              ['counters', 'Kontry']
            ].map(([tid, tlbl]) => (
              <button
                key={tid}
                type="button"
                role="tab"
                aria-selected={liveTab === tid}
                onClick={() => setLiveTab(tid)}
                className={cn(
                  'h-[28px] px-3.5 rounded-[7px] text-[12px] font-extrabold border-0 cursor-pointer transition-colors',
                  liveTab === tid
                    ? 'bg-[var(--ch-accent)] text-[var(--ch-accent-fg)]'
                    : 'bg-transparent text-[var(--ch-secondary)] hover:text-[var(--ch-fg)]'
                )}
              >
                {tlbl}
              </button>
            ))}
          </div>
          {!isInGame && previewMatchLayout && (
            <Button
              variant="secondary"
              size="sm"
              className="h-[30px] px-2.5 text-[11.5px] font-bold"
              onClick={() => setPreviewMatchLayout(false)}
              title="Wyjdź z trybu podglądu meczu i wróć do Lobby"
            >
              ‹ Wróć do Lobby
            </Button>
          )}
        </div>

        <div className="relative w-[206px]">
          <Search
            size={13}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--ch-muted)]"
          />
          <Input
            placeholder="Szukaj karty..."
            value={quickSearch}
            onChange={(e) => setQuickSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setQuickSearch('')}
            className="h-[32px] pl-8 pr-7 text-[12px]"
          />
          {quickSearch && (
            <button
              type="button"
              onClick={() => setQuickSearch('')}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 border-0 bg-transparent text-[var(--ch-muted)] hover:text-[var(--ch-fg)] cursor-pointer p-0.5"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {/* INSTANT QUICK SEARCH RESULTS OVERLAY */}
      {quickSearchResults && (
        <Card className="p-3 border-[var(--ch-border-strong)] bg-[var(--ch-card)] shrink-0 max-h-[260px] overflow-y-auto">
          <div className="flex items-center justify-between mb-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-extrabold text-[var(--ch-fg)]">
              <Search size={13} /> Wyniki dla „{quickSearch}” ({quickSearchResults.augHits.length})
            </span>
            <Button variant="secondary" size="sm" className="h-6 px-2 text-[11px]" onClick={() => setQuickSearch('')}>
              Zamknij
            </Button>
          </div>
          {quickSearchResults.augHits.length === 0 ? (
            <div className="text-[12px] text-[var(--ch-muted)]">Brak pasujących kart.</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
              {quickSearchResults.augHits.map((a) => (
                <AugmentCard
                  key={a.id}
                  augment={a}
                  onTogglePick={onTogglePick}
                  onToggleFavorite={onToggleFavorite}
                  languageMode={settings.languageMode}
                  itemSynergyMode={settings.itemSynergyMode || 'hover'}
                  compact
                />
              ))}
            </div>
          )}
        </Card>
      )}

      {/* TAB 1: MECZ — 3 SUMMARY CARDS + [HERO BUILD | 15 LIVE STATS] + 5-SLOT AUGMENTS (0px SCROLL!) */}
      {liveTab === 'match' && (
        <div className="flex flex-col gap-2.5 max-[1220px]:gap-2 flex-1 min-h-0 overflow-hidden">
          {/* 3 EQUAL SUMMARY CARDS: TY | NASTĘPNY ZAKUP | SYGNAŁ KONTRY */}
          <div className="grid grid-cols-3 gap-2.5 max-[1220px]:gap-2 shrink-0">
            <Card className="px-3.5 py-2 max-[1220px]:px-3 max-[1220px]:py-1.5 h-[68px] max-[1220px]:h-[60px] flex flex-col justify-between border-[var(--ch-border)] bg-[var(--ch-card)]">
              <span className="text-[9.5px] font-extrabold uppercase tracking-[0.08em] text-[var(--ch-muted)] leading-none">
                Ty
              </span>
              <div className="flex items-baseline justify-between gap-2 text-[16px] max-[1220px]:text-[14.5px] font-black text-[var(--ch-fg)] tabular-nums leading-tight">
                <span>
                  {st.kills ?? 0} / <span className="text-[#f87171]">{st.deaths ?? 0}</span> / {st.assists ?? 0}
                </span>
                <span className="text-[13.5px] text-[#fde68a]">
                  {nextBuyInfo?.gold || Math.round(st.currentGold || 0)}g
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 leading-none">
                <span className="text-[11px] font-semibold text-[var(--ch-muted)]">
                  Poz. {isPreviewStats ? 14 : (skillRec.level || 1)}
                </span>
                {Array.isArray(skillRec?.priority) && skillRec.priority.length > 0 && (
                  <span className="rounded-[5px] bg-[rgba(var(--ch-accent-rgb),0.14)] border border-solid border-[rgba(var(--ch-accent-rgb),0.3)] px-1.5 py-[1px] text-[10px] font-extrabold text-[var(--ch-accent)]">
                    Max: {skillRec.priority.join(' › ')}
                  </span>
                )}
              </div>
            </Card>

            <Card className="px-3.5 py-2 max-[1220px]:px-3 max-[1220px]:py-1.5 h-[68px] max-[1220px]:h-[60px] flex flex-col justify-between border-[var(--ch-border)] bg-[var(--ch-card)]">
              <span className="text-[9.5px] font-extrabold uppercase tracking-[0.08em] text-[var(--ch-muted)] leading-none">
                Następny zakup
              </span>
              {nextBuyInfo?.nextItem ? (
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={nextBuyInfo.nextItem.icon}
                    alt=""
                    onError={onIconError}
                    className="w-8 h-8 max-[1220px]:w-7 max-[1220px]:h-7 rounded-[7px] border border-solid border-[var(--ch-border-strong)] object-cover shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-extrabold text-[var(--ch-fg)] truncate leading-tight">
                      {nextItemName}
                    </div>
                    <div
                      className={cn(
                        'text-[11px] font-bold leading-tight tabular-nums',
                        nextBuyInfo.canAffordNow ? 'text-[#6ee7b7]' : 'text-[#f87171]'
                      )}
                    >
                      {nextBuyInfo.canAffordNow ? 'Kup teraz ✓' : `−${nextBuyInfo.goldMissing}g`}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-[13.5px] font-bold text-[var(--ch-secondary)]">
                  Pełny Core Build ✓
                </div>
              )}
            </Card>

            <button
              type="button"
              onClick={() => setLiveTab('counters')}
              title="Przejdź do zakładki Kontry pod ten mecz"
              className="text-left cursor-pointer px-3.5 py-2 max-[1220px]:px-3 max-[1220px]:py-1.5 h-[68px] max-[1220px]:h-[60px] flex flex-col justify-between rounded-[12px] border border-solid border-[var(--ch-border)] hover:border-[rgba(248,113,113,0.45)] bg-[var(--ch-card)] transition-colors"
            >
              <span className="text-[9.5px] font-extrabold uppercase tracking-[0.08em] text-[var(--ch-muted)] leading-none">
                Sygnał kontry
              </span>
              <div className="flex items-center gap-1.5 text-[13.5px] max-[1220px]:text-[12.5px] font-extrabold text-[var(--ch-fg)] min-w-0">
                <ShieldAlert size={14} className="text-[#f87171] shrink-0" />
                <span className="truncate">{topSignalLabel}</span>
              </div>
              <span className="text-[11px] font-semibold text-[var(--ch-muted)] leading-none">
                Zobacz Kontry →
              </span>
            </button>
          </div>

          {/* LIVE SCANNED CARDS ON SCREEN RIGHT NOW */}
          {liveScannedAugments.length >= 2 && (
            <Card className="p-2.5 border-[rgba(251,191,36,0.45)] bg-[rgba(251,191,36,0.05)] shrink-0">
              <div className="flex items-center gap-1.5 mb-1.5 text-[11.5px] font-extrabold text-[var(--ch-fg)]">
                <Sparkles size={13} className="text-[#fbbf24]" />
                <span>Wybór kart na ekranie ({liveScannedAugments.length})</span>
              </div>
              <div
                style={{ gridTemplateColumns: `repeat(${Math.min(4, liveScannedAugments.length)}, minmax(0, 1fr))` }}
                className="grid gap-2"
              >
                {liveScannedAugments.map((aug) => {
                  const verdict = getRerollVerdict(
                    aug,
                    liveScannedAugments.map((x) => ({ augment: x })),
                    rankedAugments,
                    { pickedAugmentIds }
                  );
                  return (
                    <AugmentCard
                      key={aug.id}
                      augment={aug}
                      highlightBest={verdict?.code === 'BEST' || verdict?.code === 'COMBO'}
                      onTogglePick={onTogglePick}
                      onToggleFavorite={onToggleFavorite}
                      languageMode={settings.languageMode}
                      itemSynergyMode="always"
                      compact
                    />
                  );
                })}
              </div>
            </Card>
          )}

          {/* MIDDLE 2-COL GRID: [HERO + ACTIVE BUILD] | [15 LIVE STATS] */}
          <div className="grid grid-cols-[minmax(0,1.16fr)_minmax(346px,0.94fr)] max-[1220px]:grid-cols-[minmax(0,1.12fr)_minmax(336px,0.94fr)] gap-2.5 max-[1220px]:gap-2 flex-1 min-h-0 overflow-hidden">
            {/* LEFT: CHAMPION + ACTIVE BUILD + 6-SLOT CORE + SITUATIONAL */}
            <div className="relative overflow-hidden rounded-[12px] border border-solid border-[var(--ch-border)] bg-[var(--ch-card)] flex flex-col min-h-0">
              <img
                aria-hidden="true"
                alt=""
                src={`https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${champion.id}_${heroSplashBroken ? 0 : equippedSkinNum}.jpg`}
                onError={() => {
                  if (!heroSplashBroken && equippedSkinNum !== 0) setHeroSplashBroken(true);
                }}
                className="pointer-events-none absolute inset-0 w-full h-full object-cover object-[center_20%] opacity-30"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(12,13,18,0.52)_0%,rgba(12,13,18,0.88)_58%,rgba(12,13,18,0.96)_100%)]"
              />

              <div className="relative z-10 flex flex-col justify-between gap-2.5 max-[1220px]:gap-2 p-3.5 max-[1220px]:p-2.5 flex-1 min-h-0">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={champion.icon}
                    alt={champion.name}
                    className="w-14 h-14 max-[1220px]:w-12 max-[1220px]:h-12 rounded-[12px] border border-solid border-[var(--ch-border-strong)] object-cover shrink-0 shadow-[0_6px_20px_rgba(0,0,0,0.45)]"
                  />
                  <div className="min-w-0 flex-1 flex flex-col gap-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[22px] max-[1220px]:text-[19px] font-black text-[#f8fafc] leading-none truncate">
                        {champion.name}
                      </span>
                      {champion.aramkit?.tier && (
                        <Badge variant="accent" className="text-[10px] font-black shrink-0">
                          Tier {champion.aramkit.tier}
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-solid border-[rgba(var(--ch-accent-rgb),0.45)] bg-[rgba(var(--ch-accent-rgb),0.14)] px-2.5 py-[2px] text-[11px] font-extrabold text-[var(--ch-fg)] leading-tight">
                        <span
                          style={{ backgroundColor: dmgColor || 'var(--ch-accent)' }}
                          className="w-2 h-2 rounded-full shrink-0"
                        />
                        {selectedBuild?.name || 'Standardowy'}
                      </span>
                      {(() => {
                        const bNameLower = String(selectedBuild?.name || '').toLowerCase();
                        const showDmg = dmgType && !bNameLower.includes(String(dmgType).toLowerCase());
                        const isLearned = learnedBuildInfo?.build?.id === selectedBuild?.id;
                        if (!showDmg && !isLearned) return null;
                        return (
                          <span className="text-[11px] font-semibold text-[var(--ch-secondary)]">
                            {[showDmg ? dmgType : null, isLearned ? '★ Twój styl' : null]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        );
                      })()}
                    </div>
                  </div>
                </div>

                {/* CORE BUILD (6) WITH DISCREET EDYTUJ */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-extrabold uppercase tracking-[0.08em] text-[var(--ch-secondary)]">
                      Core Build ({coreIconItems.length})
                    </span>
                    {onOpenBuildEditor && (
                      <button
                        type="button"
                        onClick={onOpenBuildEditor}
                        title="Edytuj aktywny build i zapisz do LoL"
                        className="inline-flex items-center gap-1 h-[22px] px-2 rounded-[6px] border border-solid border-[var(--ch-border)] bg-[rgba(0,0,0,0.42)] text-[10.5px] font-bold text-[var(--ch-secondary)] hover:text-[var(--ch-fg)] hover:border-[var(--ch-border-strong)] cursor-pointer"
                      >
                        <Pencil size={10} />
                        <span>Edytuj</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-6 gap-2 max-[1220px]:gap-1.5">
                    {coreIconItems.map((it, idx) => {
                      const isBoot = TIER2_BOOTS_IDS.has(String(it.id));
                      const owned = ownedSet.has(String(it.id)) || (isBoot && hasAnyTier2Boots);
                      const isNext = !owned && nextBuyInfo?.nextItem?.key === it.key;
                      const nm = settings.languageMode === 'en_only' ? it.name : it.namePl || it.name;
                      const tagLabel = owned ? 'Kupiony' : isNext ? 'Następny zakup' : `Core #${idx + 1}`;
                      return (
                        <Tooltip key={it.key}>
                          <TooltipTrigger asChild>
                            <div
                              className={cn(
                                'flex flex-col items-center gap-1.5 rounded-[9px] border border-solid p-1.5 max-[1220px]:p-1 text-center cursor-default min-w-0 transition-colors',
                                owned
                                  ? 'border-[rgba(52,211,153,0.55)] bg-[rgba(16,185,129,0.12)]'
                                  : isNext
                                  ? 'border-[rgba(var(--ch-accent-rgb),0.72)] bg-[rgba(var(--ch-accent-rgb),0.14)]'
                                  : 'border-[rgba(255,255,255,0.08)] bg-[rgba(0,0,0,0.34)] hover:border-[rgba(255,255,255,0.22)]'
                              )}
                            >
                              <div className="relative">
                                <img
                                  src={it.icon}
                                  alt={nm}
                                  onError={onIconError}
                                  className="w-11 h-11 max-[1220px]:w-10 max-[1220px]:h-10 rounded-[8px] border border-solid border-[rgba(255,255,255,0.16)] object-cover block"
                                />
                                {owned && (
                                  <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-[#10b981] text-[#052e16] inline-flex items-center justify-center border border-solid border-[#0b0e14]">
                                    <Check size={9} strokeWidth={3} />
                                  </span>
                                )}
                              </div>
                              <span className="w-full truncate text-[10px] font-bold text-[var(--ch-fg)] leading-tight">
                                {nm}
                              </span>
                            </div>
                          </TooltipTrigger>
                          <ItemTooltipContent item={it} name={nm} tagLabel={tagLabel} />
                        </Tooltip>
                      );
                    })}
                  </div>
                </div>

                {/* SITUATIONAL */}
                <div className="flex flex-col gap-1.5 border-0 border-t border-solid border-[rgba(255,255,255,0.08)] pt-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.08em] text-[var(--ch-secondary)]">
                    Sytuacyjne
                  </span>
                  {situationalPreviewItems.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {situationalPreviewItems.map((it) => {
                        const owned = ownedSet.has(String(it.id));
                        const nm = settings.languageMode === 'en_only' ? it.name : it.namePl || it.name;
                        return (
                          <Tooltip key={it.key}>
                            <TooltipTrigger asChild>
                              <div
                                className={cn(
                                  'inline-flex items-center gap-1.5 rounded-[7px] border border-solid px-2 py-1 text-[11px] font-semibold cursor-default',
                                  owned
                                    ? 'border-[rgba(52,211,153,0.5)] bg-[rgba(16,185,129,0.12)] text-[#a7f3d0]'
                                    : 'border-[rgba(255,255,255,0.1)] bg-[rgba(0,0,0,0.34)] text-[var(--ch-fg)] hover:border-[rgba(255,255,255,0.24)]'
                                )}
                              >
                                <img
                                  src={it.icon}
                                  alt={nm}
                                  onError={onIconError}
                                  className="w-5 h-5 rounded-[5px] object-cover shrink-0"
                                />
                                <span className="max-w-[130px] truncate">{nm}</span>
                              </div>
                            </TooltipTrigger>
                            <ItemTooltipContent
                              item={it}
                              name={nm}
                              tagLabel={owned ? 'Sytuacyjny · Kupiony' : 'Sytuacyjny'}
                            />
                          </Tooltip>
                        );
                      })}
                    </div>
                  ) : (
                    <span className="text-[11px] text-[var(--ch-muted)]">
                      Brak dodatkowych pozycji sytuacyjnych.
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* RIGHT: 15 LIVE PLAYER STATS (3x5 grid with pre-tinted LoL PNG icons) */}
            <Card className="p-3 max-[1220px]:p-2.5 flex flex-col gap-2 min-h-0 border-[var(--ch-border)] bg-[var(--ch-card)]">
              <div className="flex items-center justify-between gap-2 shrink-0">
                <span className="text-[10px] font-extrabold uppercase tracking-[0.08em] text-[var(--ch-secondary)]">
                  Statystyki na żywo
                </span>
                {isPreviewStats ? (
                  <Badge variant="default" className="text-[9.5px] py-[1px]">Podgląd</Badge>
                ) : isLoadingMatch ? (
                  <span className="text-[10.5px] text-[var(--ch-muted)]">Łączenie…</span>
                ) : (
                  <Badge variant="success" className="text-[9.5px] py-[1px]">LIVE</Badge>
                )}
              </div>
              <div className="grid grid-cols-3 grid-rows-5 gap-1.5 flex-1 min-h-0">
                {liveStatTiles.map((tile) => (
                  <div
                    key={tile.key}
                    title={`${tile.title}: ${tile.val}`}
                    className="flex items-center gap-2 max-[1220px]:gap-1.5 rounded-[9px] border border-solid border-[var(--ch-border)] bg-[var(--ch-surface)] px-2.5 max-[1220px]:px-2 min-w-0 min-h-0"
                  >
                    <div className="w-7 h-7 max-[1220px]:w-6 max-[1220px]:h-6 rounded-[7px] bg-[rgba(0,0,0,0.34)] inline-flex items-center justify-center shrink-0">
                      <LolStatIcon stat={tile.key} size={15} />
                    </div>
                    <div className="min-w-0 flex flex-col leading-tight">
                      <span className="text-[13.5px] max-[1220px]:text-[12.5px] font-black text-[var(--ch-fg)] tabular-nums truncate">
                        {tile.val}
                      </span>
                      <span className="text-[9.5px] font-semibold text-[var(--ch-muted)] truncate">
                        {tile.label}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* BOTTOM FULL-WIDTH: 5-SLOT AUGMENTS (Poz. 3 / 7 / 11 / 15 + BONUS) */}
          <Card className="px-3.5 py-2.5 max-[1220px]:px-2.5 max-[1220px]:py-2 flex flex-col gap-2 shrink-0 border-[var(--ch-border)] bg-[var(--ch-card)]">
            <div className="flex items-center justify-between gap-2 leading-none">
              <div className="flex items-center gap-2">
                <Sparkles size={13} className="text-[#fbbf24] shrink-0" />
                <span className="text-[10.5px] font-extrabold uppercase tracking-[0.07em] text-[var(--ch-fg)]">
                  Twoje Karty (Augmenty)
                </span>
                <Badge variant="warning" className="text-[10px] py-[1px] tabular-nums">
                  {Math.min(5, uniquePickedCards.length)}/5
                </Badge>
              </div>
              <span className="text-[11px] font-semibold text-[var(--ch-muted)]">
                Kliknij slot, aby otworzyć Bazę kart
              </span>
            </div>

            <div className="grid grid-cols-5 gap-2 max-[1220px]:gap-1.5">
              {AUG_SLOTS_V65.map((slot, idx) => {
                const isBonus = Boolean(slot.isBonus);
                const card = uniquePickedCards[idx] || null;
                const cardName = card ? (settings.languageMode === 'en_only' ? card.name : card.namePl || card.name) : '';
                const sharedIcon = Boolean(card && card.icon && (cardIconCounts.get(card.icon) || 0) > 1);
                const tierRarity = card?.tier || 'Gold';
                const tip = card
                  ? `${cardName} (${slot.label}) — kliknij, aby zmienić w Kartach`
                  : isBonus
                  ? 'Slot #5 (Bonus) — dodatkowa 5. karta w ARAM: Mayhem'
                  : `Slot #${idx + 1} (${slot.label}) — kliknij, aby wybrać kartę`;
                const filledBorder =
                  tierRarity === 'Prismatic'
                    ? 'border-[rgba(216,180,254,0.52)] bg-[rgba(192,132,252,0.09)]'
                    : tierRarity === 'Silver'
                    ? 'border-[rgba(148,163,184,0.45)] bg-[rgba(148,163,184,0.08)]'
                    : 'border-[rgba(251,191,36,0.48)] bg-[rgba(251,191,36,0.08)]';

                return (
                  <button
                    key={slot.key}
                    type="button"
                    title={tip}
                    onClick={() => onOpenTab && onOpenTab('cards')}
                    className={cn(
                      'flex items-center gap-2.5 max-[1220px]:gap-2 h-[60px] max-[1220px]:h-[54px] px-2.5 max-[1220px]:px-2 rounded-[10px] border border-solid text-left cursor-pointer min-w-0 transition-colors',
                      card
                        ? filledBorder
                        : isBonus
                        ? 'border-dashed border-[rgba(251,191,36,0.3)] bg-[rgba(251,191,36,0.03)] hover:border-[rgba(251,191,36,0.55)]'
                        : 'border-dashed border-[var(--ch-border-strong)] bg-[var(--ch-surface)] hover:border-[var(--ch-accent)]'
                    )}
                  >
                    {card ? (
                      <>
                        <div className="relative w-9 h-9 max-[1220px]:w-8 max-[1220px]:h-8 shrink-0">
                          <img
                            src={card.icon}
                            alt={cardName}
                            loading="lazy"
                            onError={onIconError}
                            className="w-full h-full rounded-[8px] object-cover border border-solid border-[rgba(255,255,255,0.16)] block"
                          />
                          {sharedIcon && (
                            <span className="absolute -bottom-1 -right-1 rounded-[4px] bg-[#0b0e14] border border-solid border-[rgba(255,255,255,0.2)] px-1 text-[8.5px] font-black text-[var(--ch-fg)] leading-tight">
                              {makeAugMonogram(cardName)}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                          <span className="text-[11.5px] font-extrabold text-[var(--ch-fg)] truncate leading-tight">
                            {cardName}
                          </span>
                          <div className="flex items-center gap-1.5 text-[9.5px] font-bold leading-none">
                            <span
                              className={cn(
                                tierRarity === 'Prismatic'
                                  ? 'text-[#d8b4fe]'
                                  : tierRarity === 'Silver'
                                  ? 'text-[#cbd5e1]'
                                  : 'text-[#fde68a]'
                              )}
                            >
                              {tierRarity}
                            </span>
                            <span className={cn('uppercase', isBonus ? 'text-[#fbbf24]' : 'text-[var(--ch-muted)]')}>
                              {isBonus ? 'BONUS' : slot.label}
                            </span>
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        <span
                          className={cn(
                            'w-8 h-8 rounded-[8px] border border-dashed inline-flex items-center justify-center shrink-0',
                            isBonus
                              ? 'border-[rgba(251,191,36,0.4)] text-[#fbbf24]'
                              : 'border-[var(--ch-border-strong)] text-[var(--ch-muted)]'
                          )}
                        >
                          <Plus size={14} />
                        </span>
                        <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                          <span className="text-[11.5px] font-bold text-[var(--ch-secondary)] truncate leading-tight">
                            {isBonus ? 'Slot #5 · Bonus' : `Slot #${idx + 1}`}
                          </span>
                          <span className="text-[10px] font-semibold text-[var(--ch-muted)] leading-none">
                            {isBonus ? '5. karta (opcj.)' : slot.label}
                          </span>
                        </div>
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </Card>
        </div>
      )}

      {/* TAB 2: DRUŻYNY — VARIANT A (ENEMIES DEFAULT, 5 WIDE ROWS, 0px SCROLL!) */}
      {liveTab === 'teams' && (
        <div className="flex flex-col gap-2.5 max-[1220px]:gap-2 flex-1 min-h-0 overflow-hidden">
          <div className="flex items-center justify-between gap-2.5 shrink-0">
            <div
              role="tablist"
              aria-label="Wybór drużyny"
              className="inline-flex items-center gap-1 p-1 rounded-[10px] border border-solid border-[var(--ch-border)] bg-[var(--ch-card)]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={teamsSide === 'enemies'}
                onClick={() => setTeamsSide('enemies')}
                className={cn(
                  'h-[30px] px-3.5 rounded-[7px] text-[12px] font-extrabold border-0 cursor-pointer transition-colors',
                  teamsSide === 'enemies'
                    ? 'bg-[rgba(248,113,113,0.2)] text-[#fecaca] shadow-[0_0_0_1px_rgba(248,113,113,0.45)_inset]'
                    : 'bg-transparent text-[var(--ch-secondary)] hover:text-[var(--ch-fg)]'
                )}
              >
                Przeciwnicy ({enemyRoster.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={teamsSide === 'allies'}
                onClick={() => setTeamsSide('allies')}
                className={cn(
                  'h-[30px] px-3.5 rounded-[7px] text-[12px] font-extrabold border-0 cursor-pointer transition-colors',
                  teamsSide === 'allies'
                    ? 'bg-[rgba(56,189,248,0.2)] text-[#bae6fd] shadow-[0_0_0_1px_rgba(56,189,248,0.45)_inset]'
                    : 'bg-transparent text-[var(--ch-secondary)] hover:text-[var(--ch-fg)]'
                )}
              >
                Twoja drużyna ({allyRoster.length})
              </button>
            </div>

            <div className="inline-flex items-center gap-2 rounded-[10px] border border-solid border-[var(--ch-border)] bg-[var(--ch-card)] px-3 h-[38px] text-[13px] font-black tabular-nums">
              <span className="w-2 h-2 rounded-full bg-[#10b981]" />
              <span className="text-[var(--ch-fg)]">{matchIntel.matchTimeFormatted}</span>
              <span className="text-[var(--ch-muted)]">·</span>
              <span className="text-[#38bdf8]">{matchIntel.allyKills}</span>
              <span className="text-[var(--ch-muted)]">:</span>
              <span className="text-[#f87171]">{matchIntel.enemyKills}</span>
            </div>
          </div>

          {activeRoster.length === 0 ? (
            <Card className="flex-1 flex flex-col items-center justify-center gap-2 text-center border-[var(--ch-border)] bg-[var(--ch-card)]">
              <Users size={24} className="text-[var(--ch-muted)]" />
              <div className="text-[14px] font-bold text-[var(--ch-fg)]">
                Oczekiwanie na skład meczu z klienta LoL…
              </div>
              <div className="text-[12px] text-[var(--ch-muted)]">
                Gdy mecz się załaduje, zobaczysz tutaj wszystkich 5 graczy wraz z rangami i ekwipunkiem.
              </div>
            </Card>
          ) : (
            <div className="grid grid-rows-5 gap-2 max-[1220px]:gap-1.5 flex-1 min-h-0 overflow-hidden">
              {activeRoster.slice(0, 5).map((p, idx) =>
                renderRosterRow(p, idx, teamsSide === 'enemies')
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: KONTRY — ENEMY THREAT PROFILE + MATCH-SPECIFIC COUNTER ITEMS (SMOOTH SCROLL) */}
      {liveTab === 'counters' && (
        <div className="flex flex-col gap-3 tab-view-enter">
          <Card className="p-3.5 flex flex-col gap-3 border-[var(--ch-border)] bg-[var(--ch-card)]">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <ShieldAlert size={15} className="text-[#f87171]" />
                <span className="text-[14.5px] font-extrabold text-[var(--ch-fg)]">
                  Profil zagrożeń wrogiego składu ({enemyRoster.length})
                </span>
              </div>
              <span className="text-[11.5px] font-semibold text-[var(--ch-muted)]">
                Skład przeciwników w tym meczu
              </span>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {liveCountersBoard.threatRows.map((tr) => (
                <div
                  key={tr.id}
                  className={cn(
                    'flex flex-col gap-2 rounded-[10px] border border-solid p-2.5 min-w-0',
                    tr.count >= 2
                      ? 'border-[rgba(248,113,113,0.42)] bg-[rgba(248,113,113,0.06)]'
                      : 'border-[var(--ch-border)] bg-[var(--ch-surface)]'
                  )}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1.5 text-[11.5px] font-bold text-[var(--ch-fg)] truncate">
                      <LolStatIcon stat={tr.stat} size={14} />
                      <span className="truncate">{tr.label}</span>
                    </span>
                    <span
                      style={{ color: tr.count > 0 ? tr.color : 'var(--ch-muted)' }}
                      className="text-[12px] font-black tabular-nums shrink-0"
                    >
                      {tr.count}/{enemyRoster.length || 5}
                    </span>
                  </div>
                  <div className="h-[5px] w-full rounded-full bg-[rgba(255,255,255,0.08)] overflow-hidden">
                    <div
                      style={{ width: `${tr.pct}%`, backgroundColor: tr.color }}
                      className="h-full rounded-full"
                    />
                  </div>
                  <div className="flex items-center gap-1 min-h-[24px] flex-wrap">
                    {tr.champs.length > 0 ? (
                      tr.champs.slice(0, 5).map((ch) => (
                        <img
                          key={ch.id}
                          src={ch.icon}
                          alt={ch.name}
                          title={ch.name}
                          onError={onIconError}
                          className="w-6 h-6 rounded-[6px] border border-solid border-[rgba(255,255,255,0.16)] object-cover"
                        />
                      ))
                    ) : (
                      <span className="text-[11px] text-[var(--ch-muted)]">Brak</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-3.5 flex flex-col gap-3 border-[var(--ch-border)] bg-[var(--ch-card)]">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] font-extrabold uppercase tracking-[0.06em] text-[var(--ch-muted)]">
                Zalecane przedmioty kontrujące pod ten mecz
              </span>
              <span className="text-[11.5px] font-semibold text-[var(--ch-muted)]">
                {liveCountersBoard.items.length} dopasowań · {selectedBuild?.name}
              </span>
            </div>

            {liveCountersBoard.items.length === 0 ? (
              <div className="text-[12.5px] text-[var(--ch-muted)]">
                Brak wykrytych zagrożeń — trzymaj standardowy Core Build.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {liveCountersBoard.items.map(({ item, targets, reasons }) => {
                  const owned = ownedSet.has(String(item.id));
                  const nm = settings.languageMode === 'en_only' ? item.name : item.namePl || item.name;
                  return (
                    <Tooltip key={item.key}>
                      <TooltipTrigger asChild>
                        <div
                          className={cn(
                            'flex flex-col gap-2.5 rounded-[11px] border border-solid p-3 transition-colors min-w-0 cursor-default',
                            owned
                              ? 'border-[rgba(52,211,153,0.48)] bg-[rgba(16,185,129,0.08)]'
                              : 'border-[var(--ch-border)] bg-[var(--ch-surface)] hover:border-[var(--ch-border-strong)]'
                          )}
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <img
                              src={item.icon}
                              alt={nm}
                              onError={onIconError}
                              className="w-11 h-11 rounded-[9px] border border-solid border-[var(--ch-border-strong)] object-cover shrink-0"
                            />
                            <div className="min-w-0 flex-1 flex flex-col gap-1">
                              <div className="flex items-center justify-between gap-2">
                                <strong className="text-[13px] font-extrabold text-[var(--ch-fg)] truncate">
                                  {nm}
                                </strong>
                                {owned ? (
                                  <Badge variant="success" className="text-[9.5px] py-[1px] shrink-0">
                                    <Check size={9} /> Kupiony
                                  </Badge>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#fbbf24] tabular-nums shrink-0">
                                    <LolStatIcon stat="gold" size={11} /> {item.gold || 0}g
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {reasons.slice(0, 2).map((r, ri) => (
                                  <Badge key={ri} variant="default" className="text-[9.5px] py-[1px]">
                                    {r}
                                  </Badge>
                                ))}
                              </div>
                            </div>
                          </div>

                          {targets.length > 0 && (
                            <div className="flex items-center gap-1.5 flex-wrap pt-2 border-0 border-t border-solid border-[var(--ch-border)]">
                              <span className="text-[10.5px] font-semibold text-[var(--ch-muted)]">
                                Kontruje:
                              </span>
                              {targets.slice(0, 5).map((ch) => (
                                <div
                                  key={ch.id}
                                  title={ch.name}
                                  className="inline-flex items-center gap-1 rounded-[6px] border border-solid border-[var(--ch-border)] bg-[rgba(0,0,0,0.28)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--ch-fg)]"
                                >
                                  <img
                                    src={ch.icon}
                                    alt={ch.name}
                                    onError={onIconError}
                                    className="w-4 h-4 rounded-[4px] object-cover"
                                  />
                                  <span>{ch.name}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </TooltipTrigger>
                      <ItemTooltipContent item={item} name={nm} tagLabel={owned ? 'Kontra · Kupiony' : 'Kontra'} />
                    </Tooltip>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* CLICK-ANY-PLAYER CHAMPION BUILDS INSPECTOR MODAL */}
      {inspectedPlayer && (
        <ChampionBuildsModal
          player={inspectedPlayer}
          allPlayers={[...allyRoster, ...enemyRoster]}
          onSelectPlayer={setInspectedPlayer}
          customBuilds={settings.customBuilds}
          languageMode={settings.languageMode}
          region={region}
          onClose={() => setInspectedPlayer(null)}
        />
      )}
    </div>
  );
});

export default GameTab;
