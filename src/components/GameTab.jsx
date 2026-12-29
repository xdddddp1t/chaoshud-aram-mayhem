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
import { Tooltip, TooltipTrigger } from './ui';
import { ItemTooltipContent } from './ItemTooltipCard';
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
  simPartySize = 0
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

    return (
      <div
        key={rowKey}
        className={`v65-roster-row ${isEnemy ? 'enemy' : 'ally'} ${p.isMe ? 'is-me' : ''} ${p.isDead ? 'is-dead' : ''}`}
        role="button"
        tabIndex={0}
        onClick={() => setInspectedPlayer(p)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setInspectedPlayer(p);
          }
        }}
      >
        {splashUrl && (
          <div
            className="v65-roster-splash"
            style={{ backgroundImage: `url(${splashUrl})` }}
            aria-hidden="true"
          />
        )}
        <div className="v65-roster-scrim" aria-hidden="true" />

        {/* COL 1: Portrait + Champ + Role + Riot ID */}
        <div className="v65-roster-identity">
          <div className="v65-roster-ava-wrap">
            {ch?.icon ? (
              <img src={ch.icon} alt={ch.name} className="v65-roster-ava" onError={onIconError} />
            ) : (
              <div className="v65-roster-ava v65-roster-ava-fallback">?</div>
            )}
            <span className="v65-roster-lv">{p.level || 1}</span>
            {p.isDead && (
              <span className="v65-roster-dead-mask">
                <Skull size={13} />
                {respawnLeft > 0 ? `${respawnLeft}s` : ''}
              </span>
            )}
          </div>

          <div className="v65-roster-meta">
            <div className="v65-roster-line-top">
              <span className="v65-roster-champ">{ch ? ch.name : p.championName}</span>
              {p.isMe && <span className="v65-pill-me">TY</span>}
              {!p.isMe && isMvp && <span className="v65-pill-mvp"><Crown size={9} /> MVP</span>}
              {p.isDead && (
                <span className="v65-pill-dead">
                  Martwy{respawnLeft > 0 ? ` · ${respawnLeft}s` : ''}
                </span>
              )}
              <span className={`v65-role-badge tone-${buildTone}`}>{buildLabel}</span>
            </div>
            <div className="v65-roster-line-sub">
              <span className="v65-roster-riotid" title={displayRiotId}>
                {displayRiotId}
              </span>
              {(p.summonerSpell1 || p.summonerSpell2) && (
                <span className="v65-roster-spells">
                  {renderSpellBadge(p.summonerSpell1, `${rowKey}-s1`)}
                  {renderSpellBadge(p.summonerSpell2, `${rowKey}-s2`)}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* COL 2: RANK */}
        <div className="v65-roster-rank-col" title={rankInfo.sub ? `${rankInfo.label} · ${rankInfo.sub}` : rankInfo.label}>
          <span
            className={`v65-rank-pill ${rankInfo.isRanked ? 'ranked' : 'unranked'}`}
            style={{ '--rank-color': rankInfo.color }}
          >
            <span className="v65-rank-dot" />
            <span className="v65-rank-text">{rankInfo.label}</span>
          </span>
          {rankInfo.sub && <span className="v65-rank-sub">{rankInfo.sub}</span>}
        </div>

        {/* COL 3: KDA & CS */}
        <div className="v65-roster-kda-col">
          <div className="v65-roster-kda">
            {p.kills ?? 0} / <span className="d">{p.deaths ?? 0}</span> / {p.assists ?? 0}
          </div>
          <div className="v65-roster-cs">
            {p.creepScore ?? 0} CS · {kdaRatio}
          </div>
        </div>

        {/* COL 4: 6 ITEMS */}
        <div className="v65-roster-items-col">
          {[0, 1, 2, 3, 4, 5].map((slot) => {
            const iid = cleanItems[slot];
            return iid ? (
              <img
                key={`${rowKey}-it-${slot}`}
                src={itemIconUrl(iid)}
                alt=""
                loading="lazy"
                onError={onIconError}
                title={itemLabel(iid, settings.languageMode)}
                className="v65-roster-item-ico"
              />
            ) : (
              <span key={`${rowKey}-empty-${slot}`} className="v65-roster-item-empty" />
            );
          })}
        </div>

        {/* COL 5: ACTIONS */}
        <div className="v65-roster-actions" onClick={(e) => e.stopPropagation()}>
          {aramUrl && (
            <button
              type="button"
              className="v65-row-icon-btn"
              title={`Otwórz ${displayRiotId} na playaram.gg`}
              onClick={() => rustBridge.openExternalUrl(aramUrl)}
            >
              <ExternalLink size={12} />
            </button>
          )}
          <button
            type="button"
            className="v65-row-build-btn"
            onClick={() => setInspectedPlayer(p)}
          >
            Build ›
          </button>
        </div>
      </div>
    );
  };

  const activeRoster = teamsSide === 'enemies' ? enemyRoster : allyRoster;

  return (
    <div
      key="phase-live"
      className={`ch-phase-stage live-v2-root v31-live-root v65-live-root ${liveTab === 'counters' ? 'is-counters-tab' : ''}`}
    >
      {/* SINGLE 54PX TOP BAR: MECZ | DRUŻYNY (+ ‹ WRÓĆ DO LOBBY IN DEMO PREVIEW) + SEARCH */}
      <div className="live-topbar-54">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="live-seg-switch" role="tablist" aria-label="Widok meczu">
            <button
              type="button"
              role="tab"
              aria-selected={liveTab === 'match'}
              className={`live-seg-btn ${liveTab === 'match' ? 'active' : ''}`}
              onClick={() => setLiveTab('match')}
            >
              Mecz
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={liveTab === 'teams'}
              className={`live-seg-btn ${liveTab === 'teams' ? 'active' : ''}`}
              onClick={() => setLiveTab('teams')}
            >
              Drużyny
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={liveTab === 'counters'}
              className={`live-seg-btn ${liveTab === 'counters' ? 'active' : ''}`}
              onClick={() => setLiveTab('counters')}
            >
              Kontry
            </button>
          </div>
          {!isInGame && previewMatchLayout && (
            <button
              type="button"
              className="btn btn-xs"
              style={{ height: 30, padding: '0 10px', fontWeight: 700 }}
              onClick={() => setPreviewMatchLayout(false)}
              title="Wyjdź z trybu podglądu meczu i wróć do Lobby"
            >
              ‹ Wróć do Lobby
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div className="search-wrap" style={{ width: 206 }}>
            <Search size={13} className="search-icon" />
            <input
              className="search-input"
              style={{ height: 32, fontSize: 12 }}
              placeholder="Szukaj karty..."
              value={quickSearch}
              onChange={(e) => setQuickSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setQuickSearch('')}
            />
            {quickSearch && (
              <button
                type="button"
                className="icon-btn-sm"
                style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)' }}
                onClick={() => setQuickSearch('')}
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* INSTANT QUICK SEARCH RESULTS OVERLAY */}
      {quickSearchResults && (
        <div className="card-surface" style={{ borderColor: 'var(--border-3)' }}>
          <div className="section-head" style={{ marginBottom: 10 }}>
            <span className="section-title">
              <Search size={13} /> Wyniki dla „{quickSearch}” ({quickSearchResults.augHits.length})
            </span>
            <button type="button" className="btn btn-xs" onClick={() => setQuickSearch('')}>
              Zamknij
            </button>
          </div>
          {quickSearchResults.augHits.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-3)' }}>Brak pasujących kart.</div>
          ) : (
            <div className="aug-grid">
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
        </div>
      )}

      {/* TAB 1: MECZ — 3 SUMMARY CARDS + [HERO BUILD | 15 LIVE STATS] + 5-SLOT AUGMENTS */}
      {liveTab === 'match' && (
        <div className="v31-live-match-col v65-match-col">
          {/* 3 EQUAL SUMMARY CARDS: TY | NASTĘPNY ZAKUP | SYGNAŁ KONTRY */}
          <div className="live-summary-3 v65-summary-3">
            <div className="card-surface live-sum-card v65-sum-card">
              <span className="live-sum-label">Ty</span>
              <div className="live-sum-main">
                <span>
                  {st.kills ?? 0} / <span style={{ color: '#f87171' }}>{st.deaths ?? 0}</span> / {st.assists ?? 0}
                </span>
                <span className="live-sum-gold">{nextBuyInfo?.gold || Math.round(st.currentGold || 0)}g</span>
              </div>
              <div className="v65-sum-sub-row">
                <span className="live-sum-sub">
                  Poz. {isPreviewStats ? 14 : (skillRec.level || 1)}
                </span>
                {Array.isArray(skillRec?.priority) && skillRec.priority.length > 0 && (
                  <span className="v65-max-pill">
                    Max: {skillRec.priority.join(' › ')}
                  </span>
                )}
              </div>
            </div>

            <div className="card-surface live-sum-card v65-sum-card">
              <span className="live-sum-label">Następny zakup</span>
              {nextBuyInfo?.nextItem ? (
                <div className="live-sum-next">
                  <img src={nextBuyInfo.nextItem.icon} alt="" className="live-sum-item-ico" />
                  <div style={{ minWidth: 0 }}>
                    <div className="live-sum-item-name">{nextItemName}</div>
                    <div
                      className="live-sum-sub"
                      style={{ color: nextBuyInfo.canAffordNow ? '#6ee7b7' : '#f87171', fontWeight: 700 }}
                    >
                      {nextBuyInfo.canAffordNow ? 'Kup teraz ✓' : `−${nextBuyInfo.goldMissing}g`}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="live-sum-main" style={{ color: 'var(--text-2)', fontSize: 13.5 }}>
                  Pełny Core Build ✓
                </div>
              )}
            </div>

            <button
              type="button"
              className="card-surface live-sum-card live-sum-clickable v65-sum-card"
              onClick={() => setLiveTab('counters')}
              title="Przejdź do zakładki Kontry pod ten mecz"
            >
              <span className="live-sum-label">Sygnał kontry</span>
              <div className="live-sum-main" style={{ fontSize: 14.5 }}>
                <ShieldAlert size={15} color="#f87171" style={{ flexShrink: 0 }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {topSignalLabel}
                </span>
              </div>
              <span className="live-sum-sub">Zobacz Kontry →</span>
            </button>
          </div>

          {/* LIVE SCANNED CARDS ON SCREEN RIGHT NOW */}
          {liveScannedAugments.length >= 2 && (
            <div className="card-surface live-scanned-panel v65-scanned-compact">
              <div className="section-head" style={{ marginBottom: 6 }}>
                <span className="section-title">
                  <Sparkles size={13} color="#fbbf24" />
                  Wybór kart na ekranie ({liveScannedAugments.length})
                </span>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${Math.min(4, liveScannedAugments.length)}, 1fr)`,
                  gap: 8
                }}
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
            </div>
          )}

          {/* MIDDLE 2-COL GRID: [HERO + ACTIVE BUILD] | [15 LIVE STATS] */}
          <div className="v65-match-mid-grid">
            {/* LEFT: CHAMPION + ACTIVE BUILD BADGE + 6-SLOT CORE + SITUATIONAL */}
            <div
              className="card-surface v65-hero-build-card"
              style={{ '--v42-card-tint': dmgColor }}
            >
              <img
                className="v65-hero-splash"
                aria-hidden="true"
                alt=""
                src={`https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${champion.id}_${heroSplashBroken ? 0 : equippedSkinNum}.jpg`}
                onError={() => {
                  if (!heroSplashBroken && equippedSkinNum !== 0) setHeroSplashBroken(true);
                }}
              />
              <div className="v65-hero-scrim" aria-hidden="true" />

              <div className="v65-hero-inner">
                <div className="v65-hero-head">
                  <img
                    src={champion.icon}
                    alt={champion.name}
                    className="v65-hero-portrait"
                  />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="v65-hero-name-line">
                      <span className="v65-hero-name">{champion.name}</span>
                      {champion.aramkit?.tier && (
                        <span className="v65-tier-chip">
                          Tier {champion.aramkit.tier}
                        </span>
                      )}
                    </div>
                    <div className="v65-active-build-row">
                      <span className="v65-active-build-badge">
                        <span className="v65-build-dot" />
                        {selectedBuild?.name || 'Standardowy'}
                      </span>
                      {(() => {
                        const bNameLower = String(selectedBuild?.name || '').toLowerCase();
                        const showDmg = dmgType && !bNameLower.includes(String(dmgType).toLowerCase());
                        const isLearned = learnedBuildInfo?.build?.id === selectedBuild?.id;
                        if (!showDmg && !isLearned) return null;
                        return (
                          <span className="v65-build-meta">
                            {[showDmg ? dmgType : null, isLearned ? '★ Twój styl' : null]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        );
                      })()}
                    </div>
                  </div>
                </div>

                {/* ACTIVE BUILD BODY WITH DISCREET ✎ EDYTUJ IN TOP-RIGHT */}
                <div className="v65-build-section">
                  <div className="v65-build-sec-head">
                    <span className="v65-sec-title">CORE BUILD ({coreIconItems.length})</span>
                    {onOpenBuildEditor && (
                      <button
                        type="button"
                        className="v65-edit-build-btn"
                        onClick={onOpenBuildEditor}
                        title="Edytuj aktywny build i zapisz do LoL"
                      >
                        <Pencil size={11} />
                        <span>Edytuj</span>
                      </button>
                    )}
                  </div>

                  <div className="v65-core-grid">
                    {coreIconItems.map((it, idx) => {
                      const isBoot = TIER2_BOOTS_IDS.has(String(it.id));
                      const owned = ownedSet.has(String(it.id)) || (isBoot && hasAnyTier2Boots);
                      const isNext = !owned && nextBuyInfo?.nextItem?.key === it.key;
                      const nm = settings.languageMode === 'en_only' ? it.name : it.namePl || it.name;
                      const tagLabel = owned ? 'Kupiony' : isNext ? 'Następny zakup' : `Core #${idx + 1}`;
                      return (
                        <Tooltip key={it.key}>
                          <TooltipTrigger asChild>
                            <div className={`v65-core-slot ${owned ? 'owned' : isNext ? 'next' : ''}`}>
                              <div className="v65-core-ico-wrap">
                                <img src={it.icon} alt={nm} onError={onIconError} />
                                {owned && (
                                  <span className="live-slot-check">
                                    <Check size={9} />
                                  </span>
                                )}
                              </div>
                              <span className="v65-core-slot-name">{nm}</span>
                            </div>
                          </TooltipTrigger>
                          <ItemTooltipContent item={it} name={nm} tagLabel={tagLabel} />
                        </Tooltip>
                      );
                    })}
                  </div>
                </div>

                {/* COMPACT SITUATIONAL SUMMARY */}
                <div className="v65-situational-box">
                  <span className="v65-sec-title">SYTUACYJNE</span>
                  {situationalPreviewItems.length > 0 ? (
                    <div className="v65-sit-strip">
                      {situationalPreviewItems.map((it) => {
                        const owned = ownedSet.has(String(it.id));
                        const nm = settings.languageMode === 'en_only' ? it.name : it.namePl || it.name;
                        return (
                          <Tooltip key={it.key}>
                            <TooltipTrigger asChild>
                              <div className={`v65-sit-chip ${owned ? 'owned' : ''}`}>
                                <img src={it.icon} alt={nm} onError={onIconError} />
                                <span>{nm}</span>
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
                    <span className="v65-muted-sm">Brak dodatkowych pozycji sytuacyjnych.</span>
                  )}
                </div>
              </div>
            </div>

            {/* RIGHT: 15 LIVE PLAYER STATS (1:1 LoL ICONS & COLORS) */}
            <div className="card-surface v65-stats-card">
              <div className="v65-stats-head">
                <span className="v65-sec-title">STATYSTYKI NA ŻYWO</span>
                {isPreviewStats ? (
                  <span className="v65-preview-pill">Podgląd</span>
                ) : isLoadingMatch ? (
                  <span className="v65-muted-sm">Łączenie…</span>
                ) : (
                  <span className="v65-live-pill">LIVE</span>
                )}
              </div>
              <div className="v65-stats-grid">
                {liveStatTiles.map((tile) => (
                  <div
                    key={tile.key}
                    className="v65-stat-tile"
                    title={`${tile.title}: ${tile.val}`}
                  >
                    <div className="v65-stat-ico-box">
                      <LolStatIcon stat={tile.key} size={15} />
                    </div>
                    <div className="v65-stat-text">
                      <span className="v65-stat-val">{tile.val}</span>
                      <span className="v65-stat-lbl">{tile.label}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* BOTTOM FULL-WIDTH: DEDICATED 5-SLOT AUGMENTS SECTION (Poz. 3 / 7 / 11 / 15 + BONUS) */}
          <div className="card-surface v65-augments-card">
            <div className="v65-augments-head">
              <div className="v65-aug-head-left">
                <Sparkles size={14} color="#fbbf24" />
                <span className="v65-sec-title" style={{ color: 'var(--text-1)' }}>
                  Twoje Karty (Augmenty)
                </span>
                <span className="v65-aug-counter">
                  {Math.min(5, uniquePickedCards.length)}/5
                </span>
              </div>
              <span className="v65-muted-sm">
                Kliknij slot, aby otworzyć Bazę kart
              </span>
            </div>

            <div className="v65-aug-slots-5">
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

                return (
                  <button
                    key={slot.key}
                    type="button"
                    className={`v65-aug-slot ${card ? 'filled' : 'empty'} ${isBonus ? 'is-bonus' : ''}`}
                    data-rarity={card ? tierRarity : undefined}
                    title={tip}
                    onClick={() => onOpenTab && onOpenTab('cards')}
                  >
                    {card ? (
                      <>
                        <div className="v65-aug-slot-ico">
                          <img
                            src={card.icon}
                            alt={cardName}
                            loading="lazy"
                            onError={onIconError}
                          />
                          {sharedIcon && (
                            <span className="v65-aug-mono">{makeAugMonogram(cardName)}</span>
                          )}
                        </div>
                        <div className="v65-aug-slot-info">
                          <span className="v65-aug-slot-name">{cardName}</span>
                          <div className="v65-aug-slot-meta">
                            <span className={`v65-rarity-dot r-${tierRarity.toLowerCase()}`}>
                              {tierRarity}
                            </span>
                            <span className={`v65-slot-tag ${isBonus ? 'bonus' : ''}`}>
                              {isBonus ? 'BONUS' : slot.label}
                            </span>
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="v65-aug-empty-inner">
                        <span className={`v65-aug-plus ${isBonus ? 'bonus' : ''}`}>
                          <Plus size={14} />
                        </span>
                        <div className="v65-aug-slot-info">
                          <span className="v65-aug-empty-title">
                            {isBonus ? 'Slot #5 · Bonus' : `Slot #${idx + 1}`}
                          </span>
                          <span className="v65-aug-empty-sub">
                            {isBonus ? '5. karta (opcj.)' : slot.label}
                          </span>
                        </div>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DRUŻYNY — VARIANT A (ENEMIES DEFAULT, 5 WIDE HORIZONTAL ROWS, ZERO SCROLL) */}
      {liveTab === 'teams' && (
        <div className="v65-teams-wrap">
          <div className="v65-teams-toolbar">
            <div className="v65-side-switch" role="tablist" aria-label="Wybór drużyny">
              <button
                type="button"
                role="tab"
                aria-selected={teamsSide === 'enemies'}
                className={`v65-side-btn enemy ${teamsSide === 'enemies' ? 'active' : ''}`}
                onClick={() => setTeamsSide('enemies')}
              >
                Przeciwnicy ({enemyRoster.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={teamsSide === 'allies'}
                className={`v65-side-btn ally ${teamsSide === 'allies' ? 'active' : ''}`}
                onClick={() => setTeamsSide('allies')}
              >
                Twoja drużyna ({allyRoster.length})
              </button>
            </div>

            <div className="v65-score-strip">
              <span className="live-strip-dot" />
              <span className="live-strip-time">{matchIntel.matchTimeFormatted}</span>
              <span className="live-strip-sep">·</span>
              <span className="live-strip-ally">{matchIntel.allyKills}</span>
              <span className="live-strip-colon">:</span>
              <span className="live-strip-enemy">{matchIntel.enemyKills}</span>
            </div>
          </div>

          {activeRoster.length === 0 ? (
            <div className="card-surface v65-roster-empty">
              <Users size={22} color="var(--text-3)" />
              <div style={{ fontWeight: 700, color: 'var(--text-1)' }}>
                Oczekiwanie na skład meczu z klienta LoL…
              </div>
              <div className="v65-muted-sm">
                Gdy mecz się załaduje, zobaczysz tutaj wszystkich 5 graczy wraz z rangami i ekwipunkiem.
              </div>
            </div>
          ) : (
            <div className="v65-roster-list">
              {activeRoster.slice(0, 5).map((p, idx) =>
                renderRosterRow(p, idx, teamsSide === 'enemies')
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: KONTRY — ENEMY THREAT PROFILE + MATCH-SPECIFIC COUNTER ITEMS (ZERO BOT TIPS!) */}
      {liveTab === 'counters' && (
        <div className="v31-counters-wrap tab-view-enter">
          <section className="v31-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="v31-row-between">
              <div className="v31-row" style={{ gap: 8 }}>
                <ShieldAlert size={15} color="#f87171" />
                <span className="v31-title" style={{ fontSize: 14.5 }}>
                  Profil zagrożeń wrogiego składu ({enemyRoster.length})
                </span>
              </div>
              <span className="v31-muted">Skład przeciwników w tym meczu</span>
            </div>

            <div className="v31-threat-grid">
              {liveCountersBoard.threatRows.map((tr) => (
                <div key={tr.id} className={`v31-threat-tile ${tr.count >= 2 ? 'high' : ''}`}>
                  <div className="v31-row-between">
                    <span className="v31-row" style={{ gap: 6, fontSize: 12, fontWeight: 750, color: 'var(--text-1)' }}>
                      <LolStatIcon stat={tr.stat} size={14} />
                      {tr.label}
                    </span>
                    <span style={{ fontSize: 12, fontWeight: 800, color: tr.count > 0 ? tr.color : 'var(--text-3)' }}>
                      {tr.count}/{enemyRoster.length || 5}
                    </span>
                  </div>
                  <div className="v31-threat-bar">
                    <div
                      className="v31-threat-fill"
                      style={{ width: `${tr.pct}%`, background: tr.color }}
                    />
                  </div>
                  <div className="v31-threat-champs">
                    {tr.champs.length > 0 ? (
                      tr.champs.slice(0, 5).map((ch) => (
                        <img
                          key={ch.id}
                          src={ch.icon}
                          alt={ch.name}
                          title={ch.name}
                          onError={onIconError}
                        />
                      ))
                    ) : (
                      <span className="v31-muted" style={{ fontSize: 11 }}>Brak</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="v31-card" style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1 }}>
            <div className="v31-row-between">
              <span className="v31-label">Zalecane przedmioty kontrujące pod ten mecz</span>
              <span className="v31-muted">
                {liveCountersBoard.items.length} dopasowań · {selectedBuild?.name}
              </span>
            </div>

            {liveCountersBoard.items.length === 0 ? (
              <div className="v31-muted">Brak wykrytych zagrożeń — trzymaj standardowy Core Build.</div>
            ) : (
              <div className="v31-counter-cards-grid">
                {liveCountersBoard.items.map(({ item, targets, reasons }) => {
                  const owned = ownedSet.has(String(item.id));
                  const nm = settings.languageMode === 'en_only' ? item.name : item.namePl || item.name;
                  return (
                    <Tooltip key={item.key}>
                      <TooltipTrigger asChild>
                        <div className={`v31-counter-item-card ${owned ? 'owned' : ''}`}>
                          <div className="v31-row" style={{ gap: 10, flexWrap: 'nowrap' }}>
                            <img src={item.icon} alt={nm} className="v31-counter-item-ico" onError={onIconError} />
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div className="v31-row-between" style={{ gap: 6 }}>
                                <strong style={{ fontSize: 13, color: 'var(--text-1)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                  {nm}
                                </strong>
                                {owned ? (
                                  <span className="v31-counter-owned-pill">
                                    <Check size={10} /> Kupiony
                                  </span>
                                ) : (
                                  <span className="v31-counter-gold">
                                    <LolStatIcon stat="gold" size={11} /> {item.gold || 0}g
                                  </span>
                                )}
                              </div>
                              <div className="v31-counter-reasons">
                                {reasons.slice(0, 2).map((r, ri) => (
                                  <span key={ri} className="v31-counter-reason-pill">{r}</span>
                                ))}
                              </div>
                            </div>
                          </div>

                          {targets.length > 0 && (
                            <div className="v31-counter-targets">
                              <span className="v31-muted" style={{ fontSize: 11 }}>Kontruje:</span>
                              <div className="v31-counter-target-avas">
                                {targets.slice(0, 5).map((ch) => (
                                  <div key={ch.id} className="v31-counter-target-chip" title={ch.name}>
                                    <img src={ch.icon} alt={ch.name} onError={onIconError} />
                                    <span>{ch.name}</span>
                                  </div>
                                ))}
                              </div>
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
          </section>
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
