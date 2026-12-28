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
  Camera,
  Share2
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
  TIER2_BOOTS_IDS,
  detectAdaptiveBuild
} from '../engine/matchHelpers';
import { HEADLINERS_LIST, HEADLINERS_MAP } from '../engine/cardEngineV40';
import LobbyControlsPanel from './LobbyControlsPanel';
import PartyLobbyStage from './PartyLobbyStage';
import HonorScreenStage from './HonorScreenStage';
import PostGameEogBoard from './PostGameEogBoard';
import ChampionBuildsModal from './ChampionBuildsModal';
import AugmentCard from './AugmentCard';
import LolStatIcon from './LolStatIcon';
import { getItemIconUrl, getSpellIconUrl, onIconError } from '../utils/ddragon';
import { copyMatchSummaryCardPng } from '../utils/matchSummaryPng';
import { rustBridge } from '../bridge';

const MOCK_HONOR_BALLOT = {
  gameId: 0,
  votesRemaining: 3,
  votesTotal: 4,
  allies: [
    { summonerId: 1, puuid: 'a1', summonerName: 'FierceHobbit', championKey: 202, championName: 'Jhin', skinNum: 1, isAlly: true, honored: false },
    { summonerId: 2, puuid: 'a2', summonerName: 'two peaches', championKey: 79, championName: 'Gragas', skinNum: 6, isAlly: true, honored: false },
    { summonerId: 3, puuid: 'a3', summonerName: 'Daejvid', championKey: 166, championName: 'Akshan', skinNum: 0, isAlly: true, honored: false },
    { summonerId: 4, puuid: 'a4', summonerName: 'FoczkaObiboczka', championKey: 61, championName: 'Orianna', skinNum: 0, isAlly: true, honored: true }
  ],
  opponents: [
    { summonerId: 5, puuid: 'e1', summonerName: 'King Crimson', championKey: 9, championName: 'Fiddlesticks', skinNum: 6, isAlly: false, honored: false },
    { summonerId: 6, puuid: 'e2', summonerName: 'sielunsarkija', championKey: 412, championName: 'Thresh', skinNum: 0, isAlly: false, honored: false },
    { summonerId: 7, puuid: 'e3', summonerName: 'JustASHad0w', championKey: 59, championName: 'JarvanIV', skinNum: 0, isAlly: false, honored: false },
    { summonerId: 8, puuid: 'e4', summonerName: 'Rina', championKey: 1, championName: 'Annie', skinNum: 0, isAlly: false, honored: false },
    { summonerId: 9, puuid: 'e5', summonerName: 'MUTEALL', championKey: 72, championName: 'Skarner', skinNum: 0, isAlly: false, honored: false }
  ]
};

const AUG_MILESTONE_LEVELS = [3, 7, 11, 15];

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
  activeHeadliner = null,
  onSelectHeadliner = null,
  liveMayhemMeta = null,
  enemyIds,
  quickCounters,
  adaptedItems = [],
  nextBuyInfo,
  augmentMilestone,
  levelProgress = null,
  liveMatchClockSec = 0,
  liveEnemyProfile = null,
  postGameSummary = null,
  onDismissPostGame,
  onPlayAgain,
  onHonorPlayer,
  onSkipHonor,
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
  onShareBuild = null,
  canShareToParty = false
}) {
  const [previewMatchLayout, setPreviewMatchLayout] = useState(false);
  const [previewChampSelect, setPreviewChampSelect] = useState(false);
  const [previewHonor, setPreviewHonor] = useState(false);
  const [liveTab, setLiveTab] = useState('match'); // 'match' | 'teams'
  const [flippedCardKey, setFlippedCardKey] = useState(null);
  const [scoutPlayers, setScoutPlayers] = useState([]);
  const [scoutFetchedKey, setScoutFetchedKey] = useState('');
  const [quickSearch, setQuickSearch] = useState('');
  const [inspectedPlayer, setInspectedPlayer] = useState(null);

  // Clicking the Gra rail button while in preview cleanly returns to Lobby!
  useEffect(() => {
    if (lobbyResetSeq > 0) {
      setPreviewMatchLayout(false);
      setPreviewChampSelect(false);
      setPreviewHonor(false);
      setFlippedCardKey(null);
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
  const activeHonorBallot = !isLivePhase && !showChampSelect ? leagueStatus.honorBallot || (previewHonor ? MOCK_HONOR_BALLOT : null) : null;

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
      if (sp.riotId) map.set(String(sp.riotId).toLowerCase(), sp);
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
    const mockAllies = [
      {
        championName: champion.name,
        summonerName: 'Ty',
        isAlly: true,
        isMe: true,
        level: skillRec.level || 14,
        kills: leagueStatus.liveStats?.kills ?? 6,
        deaths: leagueStatus.liveStats?.deaths ?? 3,
        assists: leagueStatus.liveStats?.assists ?? 19,
        creepScore: 48,
        isDead: false,
        items:
          (leagueStatus.playerItems || []).length > 0
            ? leagueStatus.playerItems
            : [2503, 3020, 3157]
      },
      { championName: 'Vladimir', summonerName: 'BloodLord', isAlly: true, isMe: false, level: 14, kills: 11, deaths: 6, assists: 14, creepScore: 52, isDead: false, items: [3157, 6653, 3020] },
      { championName: 'Vi', summonerName: 'PiltoverPunch', isAlly: true, isMe: false, level: 13, kills: 9, deaths: 8, assists: 17, creepScore: 44, isDead: false, items: [3075, 3071, 3111] },
      { championName: 'Xerath', summonerName: 'ArcaneBolt', isAlly: true, isMe: false, level: 14, kills: 12, deaths: 5, assists: 18, creepScore: 66, isDead: false, items: [2503, 4645, 3020] },
      { championName: 'Sona', summonerName: 'ChordFlow', isAlly: true, isMe: false, level: 13, kills: 3, deaths: 5, assists: 29, creepScore: 19, isDead: false, items: [3158, 6617, 3003] }
    ];
    const previewEnemyIds =
      (enemyIds || []).length > 0 ? enemyIds : ['Ambessa', 'Gangplank', 'Lux', 'Poppy', 'Ashe'];
    const mockEnemies = previewEnemyIds.map((eid, idx) => {
      const ec = getChampionById(eid);
      const mockPresets = [
        { nick: 'IronFang', k: 7, d: 5, a: 14, items: [3075, 3071, 3047] },
        { nick: 'Redmamfis', k: 18, d: 6, a: 11, items: [3031, 3508, 3006, 3036] },
        { nick: 'StarBeam', k: 9, d: 6, a: 18, items: [2503, 3137, 3020] },
        { nick: 'HammerWall', k: 3, d: 8, a: 22, items: [3084, 3075, 3111] },
        { nick: 'FrostArrow', k: 5, d: 4, a: 24, items: [3158, 6672, 3085] }
      ];
      const mp = mockPresets[idx % mockPresets.length];
      return {
        championName: ec ? ec.name : eid,
        summonerName: mp.nick,
        isAlly: false,
        isMe: false,
        level: skillRec.level || 14,
        kills: mp.k,
        deaths: mp.d,
        assists: mp.a,
        creepScore: 29 + idx * 11,
        isDead: false,
        items: mp.items
      };
    });
    return { allyRoster: mockAllies, enemyRoster: mockEnemies };
  }, [isLivePhase, isLoadingMatch, leagueStatus.liveRoster, leagueStatus.liveStats, leagueStatus.playerItems, champion.name, enemyIds, skillRec.level]);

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

  // Adaptive build direction detection from currently owned items (BEFORE any early return!)
  const adaptiveSuggestedBuild = useMemo(
    () => detectAdaptiveBuild(preferredBuilds, selectedBuild, leagueStatus.playerItems || []),
    [leagueStatus.playerItems, preferredBuilds, selectedBuild]
  );

  // =========================================================================
  // PHASE A0: 1:1 POST-GAME HONOR SCREEN (AUTOMATIC RIGHT AFTER MATCH!)
  // =========================================================================
  if (activeHonorBallot && !showMatchCockpit) {
    return (
      <div className="gra-queue-wrap tab-view-enter">
        <HonorScreenStage
          ballot={activeHonorBallot}
          isPreview={!leagueStatus.honorBallot && previewHonor}
          onHonorPlayer={onHonorPlayer}
          onSkipHonor={onSkipHonor}
          onClosePreview={() => setPreviewHonor(false)}
        />
      </div>
    );
  }

  // =========================================================================
  // PHASE A: SEARCHING / QUEUE / READY-CHECK / CLIENT LOBBY
  // =========================================================================
  if (!showChampSelect && !showMatchCockpit) {
    const pgChamp = postGameSummary ? getChampionById(postGameSummary.championId) : null;
    const pgLearned =
      postGameSummary && personalProfile?.byChampion?.[postGameSummary.championId]
        ? personalProfile.byChampion[postGameSummary.championId]
        : null;
    const pgWr =
      pgLearned && (pgLearned.ratedGames || 0) >= 5
        ? Math.round((pgLearned.wins / pgLearned.ratedGames) * 100)
        : null;
    const pgAvgKda =
      pgLearned && pgLearned.games > 0
        ? (pgLearned.kdaSum / pgLearned.games).toFixed(1)
        : null;

    return (
      <div className="gra-queue-wrap tab-view-enter">
        {/* v0.50: NEVER show 10-player Post-Game EOG summary inside Lobby (full EOG lives in Profil -> Historia) */}
        {postGameSummary && pgChamp && !leagueStatus?.partyLobby && !leagueStatus?.inQueue && (
          <div className={`card-surface postgame-summary-card ${postGameSummary.result === 'Win' ? 'win' : 'lose'}`}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                <img
                  src={pgChamp.icon}
                  alt={pgChamp.name}
                  style={{ width: 42, height: 42, borderRadius: 9 }}
                />
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span className={`history-res-badge ${postGameSummary.result === 'Win' ? 'win' : 'lose'}`}>
                      {postGameSummary.result === 'Win' ? 'WYGRANA' : 'PORAŻKA'}
                    </span>
                    <span style={{ fontSize: 15, fontWeight: 800 }}>{pgChamp.name}</span>
                    {postGameSummary.buildName && (
                      <span style={{ fontSize: 12, color: 'var(--text-2)' }}>· {postGameSummary.buildName}</span>
                    )}
                    <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-1)', fontVariantNumeric: 'tabular-nums' }}>
                      {postGameSummary.kills}/{postGameSummary.deaths}/{postGameSummary.assists}
                    </span>
                    {postGameSummary.duration > 0 && (
                      <span style={{ fontSize: 11.5, color: 'var(--text-3)' }}>
                        · {formatDuration(postGameSummary.duration)}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-2)', marginTop: 3, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <Brain size={12} color="var(--cyan)" />
                    <span>
                      Zaktualizowano profil uczenia: <strong>{pgChamp.name}</strong>
                      {pgWr != null
                        ? ` ma teraz ${pgWr}% WR (${pgLearned.wins}W/${pgLearned.ratedGames}G · śr. KDA ${pgAvgKda})`
                        : pgLearned
                        ? ` (${pgLearned.games} zapisanych meczów · śr. KDA ${pgAvgKda})`
                        : ' — zapisano statystyki i przedmioty.'}
                    </span>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={async () => {
                    const res = await copyMatchSummaryCardPng(postGameSummary, settings.languageMode);
                    if (onToast && res?.message) onToast(res.message);
                  }}
                  title="Kopiuj gotową Kartę Meczu PNG do schowka (Ctrl+V na Discorda)"
                >
                  <Camera size={12} /> Karta PNG
                </button>
                {leagueStatus.connected && !isInQueue && !isReadyCheck && onPlayAgain && (
                  <button
                    type="button"
                    className="btn btn-sm btn-cyan"
                    onClick={onPlayAgain}
                  >
                    <Play size={12} /> Zagraj ponownie
                  </button>
                )}
                {onDismissPostGame && (
                  <button
                    type="button"
                    className="icon-btn-sm"
                    onClick={onDismissPostGame}
                    title="Ukryj podsumowanie"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>

            {((postGameSummary.finalItems || []).length > 0 || (postGameSummary.pickedAugmentIds || []).length > 0) && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', paddingTop: 9, marginTop: 9, borderTop: '1px solid var(--border-1)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                  {(postGameSummary.finalItems || [])
                    .filter((id) => id > 0 && id !== 2052)
                    .slice(0, 6)
                    .map((iid, idx) => (
                      <img
                        key={`${iid}-${idx}`}
                        src={itemIconUrl(iid)}
                        alt=""
                        title={itemLabel(iid, settings.languageMode)}
                        className="roster-item-ico"
                        style={{ width: 24, height: 24 }}
                      />
                    ))}
                </div>

                {(postGameSummary.pickedAugmentIds || []).length > 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                    {postGameSummary.pickedAugmentIds.map((aid) => {
                      const aug = rankedAugments.find((a) => a.id === aid);
                      if (!aug) return null;
                      return (
                        <span key={aid} className="history-aug-chip">
                          {aug.icon && <img src={aug.icon} alt="" />}
                          {settings.languageMode === 'en_only' ? aug.name : aug.namePl || aug.name}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {Array.isArray(postGameSummary.eogPlayers) && postGameSummary.eogPlayers.length > 0 && (
              <PostGameEogBoard
                players={postGameSummary.eogPlayers}
                localTeamId={postGameSummary.localTeamId || 100}
                languageMode={settings.languageMode}
              />
            )}
          </div>
        )}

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
          onPreviewHonor={() => setPreviewHonor(true)}
          onToast={onToast}
          sharedRoomCtrl={sharedRoomCtrl}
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
        onShareBuild={onShareBuild}
        canShareToParty={canShareToParty}
        isPreview={csIsPreview}
        onExitPreview={() => setPreviewChampSelect(false)}
      />
    );
  }

  // =========================================================================
  // PHASE C: LIVE IN-GAME MATCH COCKPIT (CLEAN, UNCLUTTERED & SCANNABLE)
  // =========================================================================
  const st = leagueStatus.liveStats || {};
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

  const formatAramModBadge = (ch) => {
    const m = ch?.aramModifiers;
    if (!m) return null;
    const parts = [];
    const dealt = m.dmg_dealt ?? m.dmgDealt;
    if (dealt && dealt !== 1 && dealt !== 100) {
      const pct = dealt > 10 ? Math.round(dealt - 100) : Math.round((dealt - 1) * 100);
      if (pct !== 0) parts.push(`${pct > 0 ? '+' : ''}${pct}% dmg`);
    }
    const taken = m.dmg_taken ?? m.dmgTaken;
    if (taken && taken !== 1 && taken !== 100) {
      const pct = taken > 10 ? Math.round(taken - 100) : Math.round((taken - 1) * 100);
      if (pct !== 0) parts.push(`${pct > 0 ? '+' : ''}${pct}% otrzym.`);
    }
    return parts.length > 0 ? parts.join(' · ') : null;
  };

  const renderTeamSplashCard = (p, idx, isEnemy) => {
    const ch = findChampionByName(p.championName) || getChampionById(p.championName);
    const weak = isEnemy && ch ? getEnemyWeaknessProfile(ch, p.items || [], selectedBuild) : null;
    const aramUrl = buildPlayAramUrl(p.riotId, region);
    const scout =
      scoutByName.get(String(p.riotId || '').toLowerCase()) ||
      scoutByName.get(String(p.summonerName || '').toLowerCase()) ||
      null;
    const rankLabel =
      scout && scout.soloTier && scout.soloTier !== 'UNRANKED'
        ? `${scout.soloTier.charAt(0) + scout.soloTier.slice(1).toLowerCase()}${scout.soloDivision ? ` ${scout.soloDivision}` : ''}`
        : null;
    const cardKey = `${isEnemy ? 'e' : 'a'}-${p.championName}-${idx}`;
    const isFlipped = flippedCardKey === cardKey;
    const splashUrl = ch
      ? `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${ch.id}_0.jpg`
      : null;
    const respawnLeft = p.isDead
      ? Math.max(0, Math.ceil(Number(p.respawnTimer || 0) - elapsedSinceSync))
      : 0;
    const aramModText = formatAramModBadge(ch);
    const primaryTag =
      p.isMe
        ? 'TY'
        : weak?.liveBuild?.label ||
          (scout?.tags?.[0]?.label) ||
          (Number(p.kills || 0) >= 5 && Number(p.kills || 0) > Number(p.deaths || 0) * 1.5 ? 'MVP' : null);

    return (
      <div
        key={cardKey}
        className={`live-team-card ${isEnemy ? 'enemy' : 'ally'} ${p.isMe ? 'is-me' : ''} ${p.isDead ? 'is-dead' : ''} ${isFlipped ? 'flipped' : ''}`}
        onClick={() => setFlippedCardKey(isFlipped ? null : cardKey)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setFlippedCardKey(isFlipped ? null : cardKey);
          }
        }}
      >
        {splashUrl && (
          <div
            className="live-team-splash"
            style={{ backgroundImage: `url(${splashUrl})` }}
          />
        )}
        <div className="live-team-scrim" />

        {/* TOP BADGE ROW */}
        <div className="live-team-top">
          <span className="live-team-lv">{p.level || 1}</span>
          {p.isDead ? (
            <span className="live-team-tag dead">
              <Skull size={10} /> {respawnLeft > 0 ? `${respawnLeft}s` : 'Martwy'}
            </span>
          ) : primaryTag ? (
            <span className={`live-team-tag ${p.isMe ? 'me' : ''}`}>{primaryTag}</span>
          ) : null}
        </div>

        {/* BOTTOM INFO */}
        <div className="live-team-foot">
          <div className="live-team-champ">{ch ? ch.name : p.championName}</div>
          <div className="live-team-nick" title={p.riotId || p.summonerName}>
            {p.summonerName || p.riotId?.split('#')[0] || 'Gracz'}
          </div>
          <div className="live-team-stats">
            <span className="live-team-kda">
              {p.kills}/<span className="d">{p.deaths}</span>/{p.assists}
            </span>
            {rankLabel && <span className="live-team-rank">{rankLabel}</span>}
            {p.creepScore != null && <span className="live-team-cs">{p.creepScore} CS</span>}
          </div>
          <div className="live-team-items">
            {[0, 1, 2, 3, 4, 5].map((slot) => {
              const iid = (p.items || []).filter((id) => Number(id) > 0 && Number(id) !== 2052 && Number(id) !== 220013)[slot];
              return iid ? (
                <img
                  key={slot}
                  src={itemIconUrl(iid)}
                  alt=""
                  title={itemLabel(iid, settings.languageMode)}
                />
              ) : (
                <span key={slot} className="live-item-empty" />
              );
            })}
          </div>
        </div>

        {/* IN-PLACE BLURRED OVERLAY ON CLICK — REAL PLAYER DATA (MASTERY / WR / STYLE / PICKED CARDS) */}
        {isFlipped && (() => {
          const myChampHist = p.isMe && ch?.id ? personalProfile?.byChampion?.[ch.id] : null;
          const myWr =
            myChampHist && myChampHist.ratedGames > 0
              ? Math.round((myChampHist.wins / myChampHist.ratedGames) * 100)
              : null;
          const scoutWr =
            scout && scout.recentGames > 0
              ? Math.round((scout.recentWins / scout.recentGames) * 100)
              : null;
          const displayWr = p.isMe ? myWr : scoutWr;
          const displayGames = p.isMe ? myChampHist?.games || 0 : scout?.recentGames || 0;
          const masteryPtsK =
            scout && scout.masteryPoints > 0 ? Math.round(scout.masteryPoints / 1000) : 0;
          const styleLabel = p.isMe
            ? selectedBuild?.name || 'ARAM: Mayhem'
            : weak?.liveBuild?.label || scout?.tags?.[0]?.label || 'Standard';

          return (
            <div
              className="live-card-overlay"
              onClick={(e) => {
                e.stopPropagation();
                setFlippedCardKey(null);
              }}
            >
              <div className="live-overlay-head">
                {ch && <img src={ch.icon} alt={ch.name} className="live-overlay-ava" />}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="live-overlay-name">{p.summonerName || ch?.name}</div>
                  <div className="live-overlay-sub">
                    {rankLabel || (ch ? ch.name : p.championName)}
                  </div>
                </div>
              </div>

              <div className="live-overlay-metrics">
                <div className="live-ov-metric">
                  <span className="live-ov-m-lbl">Styl</span>
                  <span className="live-ov-m-val">{styleLabel}</span>
                </div>
                <div className="live-ov-metric">
                  <span className="live-ov-m-lbl">
                    {masteryPtsK > 0 ? 'Mastery' : 'Forma'}
                  </span>
                  <span className="live-ov-m-val">
                    {masteryPtsK > 0
                      ? `M${scout.masteryLevel || 1} · ${masteryPtsK}k`
                      : displayWr != null
                      ? `${displayWr}% (${displayGames}g)`
                      : `${p.kills}/${p.deaths}/${p.assists}`}
                  </span>
                </div>
              </div>

              <div className="live-overlay-tags">
                {displayWr != null && masteryPtsK > 0 && (
                  <span className="live-ov-pill">{displayWr}% WR ({displayGames}g)</span>
                )}
                {(weak?.weaknesses || []).slice(0, 2).map((w, wi) => (
                  <span key={wi} className="live-ov-pill">{w.tag}</span>
                ))}
                {aramModText && <span className="live-ov-pill">{aramModText}</span>}
              </div>

              {p.isMe && pickedAugObjects.length > 0 && (
                <div className="live-overlay-counters">
                  <span className="live-ov-lbl">Wybrane karty</span>
                  <div className="live-ov-items">
                    {pickedAugObjects.slice(0, 5).map((aug) => (
                      <img
                        key={aug.id}
                        src={aug.icon}
                        alt={aug.namePl || aug.name}
                        title={aug.namePl || aug.name}
                        onError={onIconError}
                      />
                    ))}
                  </div>
                </div>
              )}

              {isEnemy && weak?.counterItems?.length > 0 && (
                <div className="live-overlay-counters">
                  <span className="live-ov-lbl">Kontry</span>
                  <div className="live-ov-items">
                    {weak.counterItems.slice(0, 3).map((it) => (
                      <img
                        key={it.key}
                        src={it.icon}
                        alt={it.name}
                        title={settings.languageMode === 'en_only' ? it.name : it.namePl || it.name}
                      />
                    ))}
                  </div>
                </div>
              )}

              <div className="live-overlay-actions" onClick={(e) => e.stopPropagation()}>
                {aramUrl && (
                  <button
                    type="button"
                    className="live-ov-link"
                    onClick={() => rustBridge.openExternalUrl(aramUrl)}
                  >
                    playaram.gg <ExternalLink size={10} />
                  </button>
                )}
                <button
                  type="button"
                  className="live-ov-link"
                  onClick={() => {
                    setFlippedCardKey(null);
                    setInspectedPlayer(p);
                  }}
                >
                  Build ↗
                </button>
              </div>
            </div>
          );
        })()}
      </div>
    );
  };

  return (
    <div key="phase-live" className="ch-phase-stage live-v2-root v31-live-root">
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

      {/* TAB 1: MECZ — 3 SUMMARY CARDS (74PX) + CINEMATIC HERO BUILD */}
      {liveTab === 'match' && (
        <div className="v31-live-match-col">
          {/* 3 EQUAL 74PX SUMMARY CARDS: TY | NASTĘPNY ZAKUP | SYGNAŁ */}
          <div className="live-summary-3">
            <div className="card-surface live-sum-card">
              <span className="live-sum-label">Ty</span>
              <div className="live-sum-main">
                <span>
                  {st.kills ?? 0} / <span style={{ color: '#f87171' }}>{st.deaths ?? 0}</span> / {st.assists ?? 0}
                </span>
                <span className="live-sum-gold">{nextBuyInfo?.gold ?? Math.round(st.currentGold || 0)}g</span>
              </div>
              <span className="live-sum-sub">Poz. {skillRec.level || 1}</span>
            </div>

            <div className="card-surface live-sum-card">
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
              className="card-surface live-sum-card live-sum-clickable"
              onClick={() => setLiveTab('counters')}
              title="Przejdź do zakładki Kontry pod ten mecz"
            >
              <span className="live-sum-label">Sygnał</span>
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
            <div className="card-surface live-scanned-panel">
              <div className="section-head" style={{ marginBottom: 10 }}>
                <span className="section-title">
                  <Sparkles size={14} color="#fbbf24" />
                  Wybór kart na ekranie ({liveScannedAugments.length})
                </span>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${Math.min(4, liveScannedAugments.length)}, 1fr)`,
                  gap: 10
                }}
              >
                {liveScannedAugments.map((aug) => {
                  const verdict = getRerollVerdict(
                    aug,
                    liveScannedAugments.map((x) => ({ augment: x })),
                    rankedAugments,
                    {
                      headlinerId: activeHeadliner,
                      hackedRerollAvailable: activeHeadliner === 'command_line',
                      pickedAugmentIds
                    }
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

          {/* v0.40 HEADLINER & PATCH 26.24 ENGINE BAR */}
          <div
            className="card-surface"
            style={{
              padding: '8px 12px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-3)', marginRight: 2 }}>
                Headliner:
              </span>
              <button
                type="button"
                className={`pill-btn ${!activeHeadliner ? 'active' : ''}`}
                style={{ padding: '2px 8px', fontSize: 11 }}
                onClick={() => onSelectHeadliner && onSelectHeadliner(null)}
              >
                Brak
              </button>
              {HEADLINERS_LIST.map((hl) => (
                <button
                  key={hl.id}
                  type="button"
                  className={`pill-btn ${activeHeadliner === hl.id ? 'active' : ''}`}
                  style={{ padding: '2px 8px', fontSize: 11 }}
                  title={hl.summaryPl}
                  onClick={() => onSelectHeadliner && onSelectHeadliner(hl.id)}
                >
                  {hl.shortLabel}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: 'var(--text-3)' }}>
              {activeHeadliner && HEADLINERS_MAP[activeHeadliner] && (
                <span style={{ color: '#67e8f9', fontWeight: 600 }}>
                  {HEADLINERS_MAP[activeHeadliner].strategyTipPl}
                </span>
              )}
              <span
                style={{
                  padding: '2px 7px',
                  borderRadius: 99,
                  fontSize: 10.5,
                  fontWeight: 700,
                  background:
                    liveMayhemMeta?.patchStatus === 'stale'
                      ? 'rgba(245, 158, 11, 0.16)'
                      : 'rgba(16, 185, 129, 0.14)',
                  color: liveMayhemMeta?.patchStatus === 'stale' ? '#fbbf24' : '#34d399',
                  border:
                    liveMayhemMeta?.patchStatus === 'stale'
                      ? '1px solid rgba(245, 158, 11, 0.4)'
                      : '1px solid rgba(16, 185, 129, 0.35)'
                }}
                title={`Silnik v0.40 · Patch bazowy: ${liveMayhemMeta?.expectedPatch || '26.24'} · Live: ${liveMayhemMeta?.livePatch || '26.24'}`}
              >
                Patch {liveMayhemMeta?.livePatch || '26.24'}
                {liveMayhemMeta?.patchStatus === 'stale' ? ' (aktualizacja!)' : ' · OK'}
              </span>
            </div>
          </div>

          {/* CINEMATIC HERO BUILD — v0.55 REFINED SPLASH FRAMING, AP/AD BUILD-AWARE STAT ICONS, ZERO LINE */}
          {(() => {
            const dmgType = selectedBuild?.damageType || 'AD';
            const dmgColor =
              dmgType === 'AP'
                ? '#786cff'
                : dmgType === 'Tank'
                ? '#39d353'
                : dmgType === 'Enchanter'
                ? '#4ce0a0'
                : '#f09236';
            // v0.55: Respect champion's build damageType first so AP mages (e.g. Brand at lv3 with 0 AP / 57 AD)
            // ALWAYS show purple AP icon first instead of misleading orange AD!
            const preferAp =
              dmgType === 'AP' ||
              dmgType === 'Enchanter' ||
              (Number(st.abilityPower ?? 0) > Number(st.attackDamage ?? 0));
            const statChips = [
              preferAp
                ? { key: 'ap', val: Math.round(st.abilityPower ?? 0), label: 'Moc Umiejętności (AP)' }
                : { key: 'ad', val: Math.round(st.attackDamage ?? 0), label: 'Obrażenia od Ataku (AD)' },
              { key: 'ah', val: Math.round(st.abilityHaste ?? 0), label: 'Przyspieszenie Umiejętności (AH)' },
              { key: 'hp', val: Math.round(st.maxHealth ?? 0), label: 'Maksymalne Zdrowie (HP)' },
              ...(Number(st.armor || 0) > 0
                ? [{ key: 'armor', val: Math.round(st.armor), label: 'Pancerz (Armor)' }]
                : []),
              ...(Number(st.magicResist || 0) > 0
                ? [{ key: 'mr', val: Math.round(st.magicResist), label: 'Odporność na Magię (MR)' }]
                : [])
            ];
            return (
          <div
            className="card-surface live-hero-build v42-hero-card v55-hero-card"
            style={{ '--v42-card-tint': dmgColor }}
          >
            <img
              className="live-hero-splash-img v55-hero-splash"
              aria-hidden="true"
              alt=""
              src={`https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${champion.id}_${heroSplashBroken ? 0 : equippedSkinNum}.jpg`}
              onError={() => {
                if (!heroSplashBroken && equippedSkinNum !== 0) setHeroSplashBroken(true);
              }}
            />
            <div className="v55-hero-scrim" aria-hidden="true" />
            <div className="live-hero-content">
              <div className="live-hero-top">
                <img
                  src={champion.icon}
                  alt={champion.name}
                  className="live-hero-portrait v55-hero-portrait"
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="v42-hero-name-row">
                    <div className="live-hero-name">{champion.name}</div>
                    <div className="v42-stat-icon-row">
                      {statChips.map((chip) => (
                        <span
                          key={chip.key}
                          className="v42-stat-chip"
                          title={`${chip.label}: ${chip.val}`}
                        >
                          <LolStatIcon stat={chip.key} size={13} />
                          <span>{chip.val}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="live-hero-styles">
                    {preferredBuilds.map((b) => {
                      const active = b.id === selectedBuild.id;
                      const isLearned = learnedBuildInfo && learnedBuildInfo.build.id === b.id;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          className={`pill-btn ${active ? 'active' : ''}`}
                          style={{ padding: '4px 11px', fontSize: 12 }}
                          onClick={(ev) => onSelectBuild(b.id, ev)}
                        >
                          {isLearned ? '★ ' : ''}
                          {b.name}
                        </button>
                      );
                    })}
                    {adaptiveSuggestedBuild && adaptiveSuggestedBuild.id !== selectedBuild.id && (
                      <button
                        type="button"
                        className="pill-btn"
                        style={{ padding: '4px 11px', fontSize: 12, borderColor: '#fcd34d', color: '#fde68a' }}
                        onClick={(ev) => onSelectBuild(adaptiveSuggestedBuild.id, ev)}
                        title="Wykryto inny kierunek z kupionych przedmiotów — kliknij, aby dostosować build"
                      >
                        Adaptuj → {adaptiveSuggestedBuild.name}
                      </button>
                    )}
                    {onShareBuild && selectedBuild && (
                      <button
                        type="button"
                        className="pill-btn"
                        style={{ padding: '4px 10px', fontSize: 12 }}
                        onClick={() => onShareBuild(champion, selectedBuild)}
                        title={
                          canShareToParty
                            ? 'Wyślij ten build 1 kliknięciem do znajomych w party'
                            : 'Udostępnij build w pokoju party'
                        }
                      >
                        <Share2 size={11} style={{ marginRight: 4 }} /> Wyślij do party
                      </button>
                    )}
                    {onOpenBuildEditor && (
                      <button
                        type="button"
                        className="pill-btn"
                        style={{ padding: '4px 10px', fontSize: 12 }}
                        onClick={onOpenBuildEditor}
                      >
                        <Pencil size={11} style={{ marginRight: 4 }} /> Edytuj
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* BOTTOM ROW: CORE BUILD (50PX ICONS) + KARTY (50PX ICON-ONLY SLOTS + 5TH BONUS NODE) */}
              <div className="live-hero-bottom">
                <div className="live-hero-section">
                  <div className="live-hero-sec-title">CORE BUILD</div>
                  <div className="live-icon-strip">
                    {coreIconItems.map((it) => {
                      const isBoot = TIER2_BOOTS_IDS.has(String(it.id));
                      const owned = ownedSet.has(String(it.id)) || (isBoot && hasAnyTier2Boots);
                      const isNext = !owned && nextBuyInfo?.nextItem?.key === it.key;
                      const nm = settings.languageMode === 'en_only' ? it.name : it.namePl || it.name;
                      return (
                        <div
                          key={it.key}
                          className={`live-core-slot ${owned ? 'owned' : isNext ? 'next' : ''}`}
                          title={`${nm} (${it.gold || 0}g)${owned ? ' · Kupiony' : isNext ? ' · Następny zakup' : ''}`}
                        >
                          <img src={it.icon} alt={nm} />
                          {owned && (
                            <span className="live-slot-check">
                              <Check size={10} />
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="live-hero-section">
                  <div className="live-hero-sec-title">KARTY</div>
                  <div className="live-icon-strip">
                    {(() => {
                      const uniqueCards = [];
                      const seenCardIds = new Set();
                      for (const c of pickedAugObjects || []) {
                        if (c && c.id && !seenCardIds.has(c.id)) {
                          seenCardIds.add(c.id);
                          uniqueCards.push(c);
                        }
                      }
                      const iconCounts = new Map();
                      for (const c of uniqueCards) {
                        if (c.icon) iconCounts.set(c.icon, (iconCounts.get(c.icon) || 0) + 1);
                      }
                      const makeMono = (name) => {
                        const words = String(name || '')
                          .replace(/[^a-zA-Z0-9ąćęłńóśźżĄĆĘŁŃÓŚŹŻ ]/g, ' ')
                          .trim()
                          .split(/\s+/)
                          .filter(Boolean);
                        if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
                        return (words[0] || '?').slice(0, 2).toUpperCase();
                      };
                      const showBonusSlot =
                        activeHeadliner === 'kda' ||
                        activeHeadliner === 'superfans' ||
                        uniqueCards.length >= 5;
                      const slotLevels = showBonusSlot ? [3, 7, 11, 15, 'Bonus'] : [3, 7, 11, 15];
                      return slotLevels.map((reqLv, idx) => {
                        const card = uniqueCards[idx];
                        const isBonus = reqLv === 'Bonus';
                        const cardName = card ? card.namePl || card.name : '';
                        const sharedIcon = Boolean(card && card.icon && (iconCounts.get(card.icon) || 0) > 1);
                        const tip = card
                          ? `${cardName} (${isBonus ? 'Bonus +5' : `Poz. ${reqLv}`}) — kliknij, aby zmienić w Kartach`
                          : isBonus
                          ? '5. karta Bonus (K/DA / Superfans · poz. 21) — kliknij → Baza → Karty'
                          : `Karta na Poz. ${reqLv} (kliknij → Baza → Karty)`;
                        return (
                          <button
                            key={String(reqLv)}
                            type="button"
                            className={`live-aug-slot ${card ? 'filled' : ''} ${isBonus && !card ? 'bonus-empty' : ''}`}
                            data-rarity={card?.tier || undefined}
                            title={tip}
                            onClick={() => onOpenTab && onOpenTab('cards')}
                          >
                            {card ? (
                              <>
                                <img
                                  src={card.icon}
                                  alt={cardName}
                                  loading="lazy"
                                  onError={onIconError}
                                />
                                {sharedIcon && (
                                  <span
                                    style={{
                                      position: 'absolute',
                                      top: 2,
                                      left: 2,
                                      padding: '0 3px',
                                      borderRadius: 4,
                                      background: 'rgba(11, 12, 16, 0.88)',
                                      color: '#f2f3f5',
                                      fontSize: 8.5,
                                      fontWeight: 800,
                                      lineHeight: '13px',
                                      letterSpacing: '0.02em',
                                      pointerEvents: 'none'
                                    }}
                                  >
                                    {makeMono(cardName)}
                                  </span>
                                )}
                              </>
                            ) : (
                              <Plus size={16} />
                            )}
                            <span className="live-aug-lv">{isBonus ? '+5' : reqLv}</span>
                          </button>
                        );
                      });
                    })()}
                  </div>
                </div>
              </div>
            </div>
          </div>
            );
          })()}
        </div>
      )}

      {/* TAB 2: DRUŻYNY — 10 TALL SPLASH CARDS (5 ENEMIES | CENTER CLOCK+SCORE | 5 ALLIES) + IN-PLACE CLICK OVERLAY */}
      {liveTab === 'teams' && (
        <div className="live-teams-wrap">
          <div className="live-teams-grid-5">
            {enemyRoster.map((p, idx) => renderTeamSplashCard(p, idx, true))}
          </div>

          <div className="live-teams-center-strip">
            <span className="live-strip-side enemy">PRZECIWNICY ({enemyRoster.length})</span>
            <div className="live-strip-score">
              <span className="live-strip-dot" />
              <span className="live-strip-time">{matchIntel.matchTimeFormatted}</span>
              <span className="live-strip-sep">·</span>
              <span className="live-strip-ally">{matchIntel.allyKills}</span>
              <span className="live-strip-colon">:</span>
              <span className="live-strip-enemy">{matchIntel.enemyKills}</span>
            </div>
            <span className="live-strip-side ally">TWOJA DRUŻYNA ({allyRoster.length})</span>
          </div>

          <div className="live-teams-grid-5">
            {allyRoster.map((p, idx) => renderTeamSplashCard(p, idx, false))}
          </div>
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
                    <div key={item.key} className={`v31-counter-item-card ${owned ? 'owned' : ''}`}>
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
