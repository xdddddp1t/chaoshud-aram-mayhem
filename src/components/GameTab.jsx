import React, { useState, useMemo } from 'react';
import {
  Play,
  Square,
  Check,
  X,
  Zap,
  Search,
  Coins,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
  Star,
  Sparkles,
  Users,
  Swords,
  Eye,
  Brain,
  Skull,
  ExternalLink,
  Pencil,
  Clock,
  Crown,
  Heart,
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
import HonorScreenStage from './HonorScreenStage';
import PostGameEogBoard from './PostGameEogBoard';
import ChampionBuildsModal from './ChampionBuildsModal';
import ScoutingPanel from './ScoutingPanel';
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
  onInspectChampion
}) {
  const [previewMatchLayout, setPreviewMatchLayout] = useState(false);
  const [previewHonor, setPreviewHonor] = useState(false);
  const [quickSearch, setQuickSearch] = useState('');
  const [expandedEnemyKey, setExpandedEnemyKey] = useState(null);
  const [inspectedPlayer, setInspectedPlayer] = useState(null);
  const [showAllStats, setShowAllStats] = useState(false);

  const phase = leagueStatus.phase || 'offline';
  const isInGame = phase === 'in_game';
  const isLivePhase = ['loading', 'game_start', 'in_game', 'reconnect'].includes(phase);
  const isChampSelect = phase === 'champ_select';
  const isReadyCheck = Boolean(leagueStatus.readyCheckActive);
  const isInQueue = Boolean(leagueStatus.inQueue);
  const showMatchCockpit = isLivePhase || previewMatchLayout;
  const activeHonorBallot = !isLivePhase && !isChampSelect ? leagueStatus.honorBallot || (previewHonor ? MOCK_HONOR_BALLOT : null) : null;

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
        level: skillRec.level || 7,
        kills: leagueStatus.liveStats?.kills ?? 4,
        deaths: leagueStatus.liveStats?.deaths ?? 2,
        assists: leagueStatus.liveStats?.assists ?? 9,
        creepScore: 34,
        isDead: false,
        items: leagueStatus.playerItems || []
      }
    ];
    const mockEnemies = (enemyIds || []).map((eid, idx) => {
      const ec = getChampionById(eid);
      const mockPresets = [
        { k: 8, d: 2, a: 7, items: [6655, 4645, 3020] },
        { k: 3, d: 4, a: 11, items: [3084, 3075, 3047] },
        { k: 5, d: 3, a: 6, items: [3031, 3032, 3006] },
        { k: 2, d: 5, a: 9, items: [6653, 2503, 3158] },
        { k: 4, d: 4, a: 5, items: [6697, 3142, 3158] }
      ];
      const mp = mockPresets[idx % mockPresets.length];
      return {
        championName: ec ? ec.name : eid,
        summonerName: `Wróg #${idx + 1}`,
        isAlly: false,
        isMe: false,
        level: skillRec.level || 9,
        kills: mp.k,
        deaths: mp.d,
        assists: mp.a,
        creepScore: 28 + idx * 7,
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
  if (!isChampSelect && !showMatchCockpit) {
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
        {/* POST-GAME SMART MATCH SUMMARY CARD + 1-CLICK PLAY AGAIN */}
        {postGameSummary && pgChamp && (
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
          onPreviewHonor={() => setPreviewHonor(true)}
          onToast={onToast}
        />
      </div>
    );
  }

  // =========================================================================
  // PHASE B: CHAMP SELECT (LOBBY)
  // =========================================================================
  if (isChampSelect && !previewMatchLayout) {
    const equippedSkin = (leagueStatus.ownedSkins || []).find(
      (sk) => Number(sk.id) === Number(leagueStatus.selectedSkinId)
    );
    const splashSkinNum = equippedSkin ? equippedSkin.skinNum : 0;
    const lobbySplashUrl = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${champion.id}_${splashSkinNum}.jpg`;

    return (
      <div className="tab-view-enter cs-two-col">
        {/* LEFT COLUMN: COMPACT HERO (~110PX) + UNIFIED BENCH/TRADES/CHAT */}
        <div className="cs-left-col">
          <div className="champ-hero-banner compact-hero cs-hero-110">
            <div
              className="champ-hero-bg"
              style={{ backgroundImage: `url(${lobbySplashUrl})` }}
            />
            <div className="champ-hero-scrim" />
            <div className="champ-hero-content">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                <img src={champion.icon} alt={champion.name} className="champ-hero-avatar" />
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span className="champ-hero-name">{champion.name}</span>
                    {champion.aramkit && (
                      <span className="ak-tier-pill">
                        Tier {champion.aramkit.tier}
                      </span>
                    )}
                    {equippedSkin && equippedSkin.skinNum > 0 && (
                      <span style={{ fontSize: 12, color: 'var(--text-2)' }}>· {equippedSkin.name}</span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 2 }}>
                    Build: <strong style={{ color: 'var(--text-1)' }}>{selectedBuild.name}</strong>
                    {' · '}Max: <strong style={{ color: 'var(--cyan)' }}>{skillRec.priority.join(' › ')}</strong>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <LobbyControlsPanel
            champion={champion}
            selectedBuild={selectedBuild}
            settings={settings}
            leagueStatus={leagueStatus}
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
          />
        </div>

        {/* RIGHT COLUMN: CLEARLY VISIBLE STICKY BUILD SELECTOR */}
        <aside className="card-surface cs-build-col">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: 13.5, fontWeight: 750 }}>
              Build · {champion.name}
            </span>
            {onOpenBuildEditor && (
              <button type="button" className="btn btn-xs" onClick={onOpenBuildEditor}>
                <Pencil size={12} /> Edytuj
              </button>
            )}
          </div>

          {learnedBuildInfo && (
            <span className="learned-pill">
              <Brain size={12} /> Twój styl: {learnedBuildInfo.build.name} (
              {learnedBuildInfo.games >= 5 && learnedBuildInfo.winrate != null
                ? `${learnedBuildInfo.winrate}% WR`
                : `${learnedBuildInfo.games}G`}
              )
            </span>
          )}

          <div className="cs-build-list">
            {preferredBuilds.map((b, idx) => {
              const active = b.id === selectedBuild.id;
              const isLearned = learnedBuildInfo && learnedBuildInfo.build.id === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  className={`vodka-preset-tile ${active ? 'active' : ''}`}
                  onClick={(ev) => onSelectBuild(b.id, ev)}
                >
                  <span className="vodka-preset-wm" aria-hidden="true">0{idx + 1}</span>
                  <span className="vodka-preset-name">
                    {isLearned ? '★ ' : ''}
                    {b.name}
                  </span>
                  <span className="vodka-preset-badge">{b.badge || b.damageType}</span>
                </button>
              );
            })}
          </div>

          <div className="cs-build-core">
            <div className="cs-section-label">
              Core · Max <strong style={{ color: 'var(--cyan)' }}>{skillRec.priority.join(' › ')}</strong>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              {[...(selectedBuild.core || []).slice(0, 1), ...(selectedBuild.boots || []).slice(0, 1), ...(selectedBuild.core || []).slice(1)]
                .map((k) => getItem(k))
                .filter(Boolean)
                .map((it) => (
                  <div key={it.key} className="item-chip-compact">
                    <img src={it.icon} alt="" />
                    <span>{settings.languageMode === 'en_only' ? it.name : it.namePl || it.name}</span>
                  </div>
                ))}
            </div>
          </div>
        </aside>
      </div>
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

  return (
    <div className="tab-view-enter" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* SINGLE COMPACT COMMAND STRIP: CLOCK + SCORE + REAL THREAT (ONLY >=3 KILLS) + QUICK SEARCH */}
      <div className="card-surface live-cmd-bar">
        <div className="live-cmd-left">
          <div className="live-clock-pill">
            <Clock size={13} color="var(--cyan)" />
            <span className="live-clock-val">{matchIntel.matchTimeFormatted}</span>
            <span className="live-clock-tag">
              {isInGame ? 'LIVE' : isLoadingMatch ? 'ŁADOWANIE' : 'PODGLĄD'}
            </span>
          </div>

          <div
            className="live-cmd-score"
            title={`Żywi: Sojusznicy ${matchIntel.alliesAlive}/5 · Przeciwnicy ${matchIntel.enemiesAlive}/5`}
          >
            <span className="score-ally">{matchIntel.allyKills}</span>
            <span className="score-sep">:</span>
            <span className="score-enemy">{matchIntel.enemyKills}</span>
            {matchIntel.killDiff !== 0 && (
              <span className={`live-diff-pill ${matchIntel.killDiff > 0 ? 'pos' : 'neg'}`}>
                {matchIntel.killDiff > 0 ? `+${matchIntel.killDiff}` : matchIntel.killDiff}
              </span>
            )}
          </div>

          {realThreat && (
            <div
              className="live-cmd-threat"
              title={`${realThreat.liveBuild.howToBeat}`}
            >
              <Flame size={12} color="#f87171" />
              {realThreat.champ && (
                <img src={realThreat.champ.icon} alt="" className="live-mvp-mini-ava" />
              )}
              <span>
                <strong>{realThreat.champ?.name || realThreat.championName}</strong>{' '}
                <span style={{ color: '#fca5a5', fontVariantNumeric: 'tabular-nums' }}>
                  {realThreat.kills}/{realThreat.deaths}/{realThreat.assists}
                </span>
              </span>
              {realThreat.weakness?.counterItems?.[0] && (
                <img
                  src={realThreat.weakness.counterItems[0].icon}
                  alt=""
                  title={`Kontra: ${realThreat.weakness.counterItems[0].namePl || realThreat.weakness.counterItems[0].name}`}
                  style={{ width: 18, height: 18, borderRadius: 4, border: '1px solid rgba(248,113,113,0.4)' }}
                />
              )}
            </div>
          )}
        </div>

        <div className="live-cmd-right">
          <div className="search-wrap" style={{ width: 250, maxWidth: '100%' }}>
            <Search size={13} className="search-icon" />
            <input
              className="search-input"
              style={{ height: 32, fontSize: 12 }}
              placeholder="Szukaj karty w meczu..."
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

          {!isInGame && previewMatchLayout && (
            <button
              type="button"
              className="btn btn-xs"
              onClick={() => setPreviewMatchLayout(false)}
            >
              <X size={12} /> Poczekalnia
            </button>
          )}
        </div>
      </div>

      {/* AUTOMATIC SCOUTING 5v5 + COUNTERS RIGHT ABOVE LIVE BUILD */}
      {isLivePhase && (
        <ScoutingPanel
          leagueStatus={leagueStatus}
          selectedBuild={selectedBuild}
          languageMode={settings.languageMode}
          region={region}
          developerMode={Boolean(settings.developerMode)}
          embedded
          onInspectChampion={onInspectChampion}
        />
      )}

      {/* INSTANT QUICK SEARCH RESULTS OVERLAY PANEL */}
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

      {/* LIVE SCANNED CARDS ON SCREEN RIGHT NOW (CLUTCH FOR 2-MONITOR PLAY!) */}
      {liveScannedAugments.length >= 2 && (
        <div className="card-surface live-scanned-panel">
          <div className="section-head" style={{ marginBottom: 10 }}>
            <span className="section-title">
              <Sparkles size={14} color="#fbbf24" />
              Karty otwarte teraz w grze ({liveScannedAugments.length}) — szybki werdykt:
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
                liveScannedAugments.map((x) => ({ augment: x }))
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

      {/* CLEAN 2-COLUMN LIVE OVERVIEW: BUILD & NEXT BUY | 4 AUGMENT MILESTONES + MINIMAL COUNTERS */}
      <div className="gra-overview-grid">
        {/* LEFT: CHAMPION + BUILD TABS + GOLD/NEXT BUY + CORE ITEMS */}
        <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <img src={champion.icon} alt="" style={{ width: 34, height: 34, borderRadius: 8 }} />
              <div>
                <div style={{ fontSize: 14, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 7 }}>
                  {champion.name}
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-2)' }}>
                    Poz. {skillRec.level || 1}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 5, marginTop: 4, flexWrap: 'wrap' }}>
                  {preferredBuilds.map((b) => {
                    const active = b.id === selectedBuild.id;
                    const isLearned = learnedBuildInfo && learnedBuildInfo.build.id === b.id;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        className={`pill-btn ${active ? 'active' : ''}`}
                        style={{ padding: '2px 9px', fontSize: 11 }}
                        onClick={(ev) => onSelectBuild(b.id, ev)}
                      >
                        {isLearned ? '★ ' : ''}
                        {b.name}
                      </button>
                    );
                  })}
                  {onOpenBuildEditor && (
                    <button
                      type="button"
                      className="pill-btn"
                      style={{ padding: '2px 8px', fontSize: 11 }}
                      onClick={onOpenBuildEditor}
                      title="Edytuj przedmioty w buildzie lub stwórz własny"
                    >
                      <Pencil size={10} style={{ display: 'inline', verticalAlign: '-1px', marginRight: 3 }} />
                      Edytuj
                    </button>
                  )}
                </div>
              </div>
            </div>

            {nextBuyInfo && (
              <div style={{ textAlign: 'right' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 13.5, fontWeight: 800, color: '#fbbf24' }}>
                  <Coins size={14} /> {nextBuyInfo.gold}g
                </div>
                {nextBuyInfo.nextItem && (
                  <div style={{ fontSize: 11, color: nextBuyInfo.canAffordNow ? '#34d399' : 'var(--text-2)', fontWeight: 600 }}>
                    {nextBuyInfo.canAffordNow
                      ? `Kup: ${settings.languageMode === 'en_only' ? nextBuyInfo.nextItem.name : nextBuyInfo.nextItem.namePl || nextBuyInfo.nextItem.name}`
                      : `-${nextBuyInfo.goldMissing}g do ${settings.languageMode === 'en_only' ? nextBuyInfo.nextItem.name : nextBuyInfo.nextItem.namePl || nextBuyInfo.nextItem.name}`}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* COMPACT KEY STATS + COLLAPSIBLE FULL COMBAT STATS WITH OFFICIAL LOL STAT ICONS */}
          <div className="gra-stat-pills">
            <span>
              KDA <strong>{st.kills ?? 0}/{st.deaths ?? 0}/{st.assists ?? 0}</strong>
            </span>
            {(st.abilityPower ?? 0) >= (st.attackDamage ?? 0) ? (
              <span><LolStatIcon stat="ap" size={13} /> AP <strong>{st.abilityPower ?? 0}</strong></span>
            ) : (
              <span><LolStatIcon stat="ad" size={13} /> AD <strong>{st.attackDamage ?? 0}</strong></span>
            )}
            <span><LolStatIcon stat="ah" size={13} /> AH <strong>{st.abilityHaste ?? 0}</strong></span>
            <span><LolStatIcon stat="hp" size={13} /> HP <strong>{st.maxHealth ?? 0}</strong></span>
            <button
              type="button"
              className="stat-toggle-btn"
              onClick={() => setShowAllStats((v) => !v)}
            >
              {showAllStats ? 'Mniej ▴' : 'Więcej statystyk ▾'}
            </button>

            {showAllStats && (
              <>
                {(st.abilityPower ?? 0) >= (st.attackDamage ?? 0) ? (
                  <span><LolStatIcon stat="ad" size={13} /> AD <strong>{st.attackDamage ?? 0}</strong></span>
                ) : (
                  <span><LolStatIcon stat="ap" size={13} /> AP <strong>{st.abilityPower ?? 0}</strong></span>
                )}
                <span><LolStatIcon stat="as" size={13} /> AS <strong>{((st.attackSpeedX100 ?? 0) / 100).toFixed(2)}</strong></span>
                <span><LolStatIcon stat="crit" size={13} /> Crit <strong>{st.critChance ?? 0}%</strong></span>
                <span><LolStatIcon stat="armor" size={13} /> Arm <strong>{st.armor ?? 0}</strong></span>
                <span><LolStatIcon stat="mr" size={13} /> MR <strong>{st.magicResist ?? 0}</strong></span>
                {((st.magicPenFlat ?? 0) > 0 || (st.magicPenPct ?? 0) > 0) && (
                  <span><LolStatIcon stat="mpen" size={13} /> MPen <strong>{st.magicPenFlat ?? 0} / {st.magicPenPct ?? 0}%</strong></span>
                )}
                {((st.armorPenFlat ?? 0) > 0 || (st.armorPenPct ?? 0) > 0) && (
                  <span><LolStatIcon stat="lethality" size={13} /> Leth/Pen <strong>{st.armorPenFlat ?? 0} / {st.armorPenPct ?? 0}%</strong></span>
                )}
                {((st.omnivamp ?? 0) > 0 || (st.lifesteal ?? 0) > 0) && (
                  <span><LolStatIcon stat="lifesteal" size={13} /> Vamp/LS <strong>{st.omnivamp ?? 0}% / {st.lifesteal ?? 0}%</strong></span>
                )}
                <span><LolStatIcon stat="tenacity" size={13} /> Ten <strong>{st.tenacity ?? 0}%</strong></span>
                <span><LolStatIcon stat="ms" size={13} /> MS <strong>{st.moveSpeed ?? 0}</strong></span>
                {(st.attackRange ?? 0) > 0 && (
                  <span><LolStatIcon stat="range" size={13} /> Zasięg <strong>{st.attackRange}</strong></span>
                )}
              </>
            )}
          </div>

          {/* OWNED / ADAPTED / CORE ITEMS */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {(leagueStatus.playerItems || []).filter((id) => id > 0 && id !== 2052).length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-3)', width: 58 }}>
                  Masz:
                </span>
                {(leagueStatus.playerItems || [])
                  .filter((id) => id > 0 && id !== 2052)
                  .map((iid, idx) => (
                    <div
                      key={`${iid}-${idx}`}
                      className="item-chip-compact owned"
                      title={itemLabel(iid, settings.languageMode)}
                    >
                      <img src={itemIconUrl(iid)} alt="" />
                      <span>{itemLabel(iid, settings.languageMode)}</span>
                    </div>
                  ))}
              </div>
            )}

            {adaptedItems.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 10.5, fontWeight: 700, color: '#fbbf24', width: 58 }}>
                  Karty:
                </span>
                {adaptedItems.slice(0, 4).map((rec) => {
                  const it = rec.item;
                  const owned = ownedSet.has(String(it.id));
                  return (
                    <div
                      key={it.key}
                      className={`item-chip-compact adapted ${owned ? 'owned' : ''}`}
                      title={`${rec.augmentNames.join(' + ')} — ${rec.reason}`}
                    >
                      <img src={it.icon} alt="" />
                      <span>{settings.languageMode === 'en_only' ? it.name : it.namePl || it.name}</span>
                      {owned && <Check size={10} color="#34d399" />}
                    </div>
                  );
                })}
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-3)', width: 58 }}>
                Core:
              </span>
              {[...(selectedBuild.core || []).slice(0, 1), ...(selectedBuild.boots || []).slice(0, 1), ...(selectedBuild.core || []).slice(1)]
                .map((k) => getItem(k))
                .filter(Boolean)
                .map((it) => {
                  const isBoot = TIER2_BOOTS_IDS.has(String(it.id));
                  const owned = ownedSet.has(String(it.id)) || (isBoot && hasAnyTier2Boots);
                  return (
                    <div key={it.key} className={`item-chip-compact ${owned ? 'owned' : ''}`}>
                      <img src={it.icon} alt="" />
                      <span>{settings.languageMode === 'en_only' ? it.name : it.namePl || it.name}</span>
                      {owned && <Check size={10} color="#34d399" />}
                    </div>
                  );
                })}
            </div>
          </div>
        </div>

        {/* RIGHT: AUGMENT MILESTONES (DYNAMIC 4 OR 5 SLOTS!) + QWER + LIVE COUNTERS */}
        <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span className="section-title">
              Karty ({pickedAugObjects.length >= 5 ? '5/5' : 'Poz. 3 / 7 / 11 / 15'})
            </span>
            <span style={{ fontSize: 11, color: 'var(--text-3)' }}>
              Max: <strong style={{ color: 'var(--text-1)' }}>{skillRec.priority.join(' › ')}</strong>
              {skillRec.unspentPoints > 0 && skillRec.nextSkill && (
                <span style={{ color: '#4ade80', fontWeight: 800, marginLeft: 7 }}>
                  ▲ CTRL+{skillRec.nextSkill}
                </span>
              )}
            </span>
          </div>

          <div className="milestone-slot-grid">
            {(pickedAugObjects.length >= 5 ? [...AUG_MILESTONE_LEVELS, 'Bonus'] : AUG_MILESTONE_LEVELS).map((reqLv, idx) => {
              const card = pickedAugObjects[idx];
              const isBonusSlot = reqLv === 'Bonus';
              const unlocked = isBonusSlot ? Boolean(card) : (skillRec.level || 0) >= reqLv;
              const isAvailableNow = !isBonusSlot && unlocked && !card;
              const fullCardName = card ? card.namePl || card.name : '';
              return (
                <div
                  key={String(reqLv)}
                  className={`milestone-card-slot ${
                    card ? 'picked' : isAvailableNow ? 'available' : ''
                  }`}
                  onClick={() => {
                    try {
                      if (card && typeof onTogglePick === 'function') onTogglePick(card.id);
                    } catch (err) {
                      console.error('[ChaosHub] milestone card click error', err);
                    }
                  }}
                  title={
                    card
                      ? `${fullCardName} — kliknij, aby usunąć`
                      : isAvailableNow
                      ? `Odblokowano na poziomie ${reqLv} — wybierz kartę w bazie!`
                      : `Odblokuje się na poziomie ${reqLv}`
                  }
                >
                  <div className="milestone-lv-tag">
                    {isBonusSlot ? 'Bonus #5' : `Poz. ${reqLv}`} {card ? '✓' : isAvailableNow ? '🔓' : ''}
                  </div>
                  {card ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                      {card.icon && (
                        <img
                          src={card.icon}
                          alt={fullCardName}
                          loading="lazy"
                          onError={onIconError}
                          style={{ width: 20, height: 20, borderRadius: 4, flexShrink: 0 }}
                        />
                      )}
                      <span className="milestone-card-name" title={fullCardName}>
                        {fullCardName}
                      </span>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div
                        style={{
                          fontSize: 11,
                          fontWeight: isAvailableNow || (levelProgress?.isApproachingMilestone && levelProgress?.nextMilestone === reqLv) ? 700 : 500,
                          color: isAvailableNow
                            ? '#fde68a'
                            : levelProgress?.waitForMilestone && levelProgress?.nextMilestone === reqLv
                            ? '#fbbf24'
                            : 'var(--text-3)'
                        }}
                      >
                        {isAvailableNow
                          ? 'DO WYBORU!'
                          : levelProgress && levelProgress.isApproachingMilestone && levelProgress.nextMilestone === reqLv
                          ? levelProgress.isExactPixel
                            ? `${levelProgress.pct}% XP`
                            : `~${levelProgress.pct}% (~${levelProgress.etaSeconds}s)`
                          : `Za ${Math.max(1, reqLv - (skillRec.level || 0))} poz.`}
                      </div>
                      {!isAvailableNow &&
                        levelProgress &&
                        levelProgress.isApproachingMilestone &&
                        levelProgress.nextMilestone === reqLv && (
                          <div className="milestone-xp-mini-bar">
                            <div
                              className="milestone-xp-mini-fill"
                              style={{ width: `${levelProgress.pct}%` }}
                            />
                          </div>
                        )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {augmentMilestone?.statAlerts?.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {augmentMilestone.statAlerts.map((al, i) => (
                <span key={i} className={`milestone-pill ${al.tone === 'warn' ? 'alert' : 'done'}`}>
                  {al.text}
                </span>
              ))}
            </div>
          )}

          {/* LIVE COUNTERS STRIP (SHORT ACTIONABLE TAGS + MAX 3 COUNTER ITEMS) */}
          {minimalCounterItems.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 7, borderTop: '1px solid var(--border-1)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <ShieldAlert size={12} color="#f87171" />
                <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-3)' }}>Kontry LIVE:</span>
                {(quickCounters || []).slice(0, 3).map((grp, gi) => (
                  <span key={gi} className={`tactical-tag-chip ${gi === 0 ? 'warn' : ''}`}>
                    {grp.title}
                  </span>
                ))}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                {minimalCounterItems.map(({ item: it, reason }) => {
                  const owned = ownedSet.has(String(it.id));
                  return (
                    <div
                      key={it.key}
                      className={`item-chip-compact ${owned ? 'owned' : ''}`}
                      title={reason}
                    >
                      <img src={it.icon} alt="" />
                      <span>{settings.languageMode === 'en_only' ? it.name : it.namePl || it.name}</span>
                      {owned && <Check size={10} color="#34d399" />}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* SYMMETRIC 5v5 LIVE MATCH BOARD — ALLIES (LEFT) & ENEMIES (RIGHT) */}
      <div className="gra-roster-grid">
        {/* ALLY TEAM */}
        <div className="card-surface roster-panel-v2">
          <div className="roster-panel-head">
            <span className="section-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Users size={13} color="var(--cyan)" /> Sojusznicy ({allyRoster.length})
            </span>
            {teamCompAnalysis && (
              <span style={{ fontSize: 11, color: 'var(--text-3)', fontWeight: 600 }}>
                {teamCompAnalysis.apCount} AP · {teamCompAnalysis.adCount} AD · {teamCompAnalysis.tankCount} Tank
              </span>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {allyRoster.map((p, idx) => {
              const ch = findChampionByName(p.championName) || getChampionById(p.championName);
              const aramUrl = buildPlayAramUrl(p.riotId, region);
              const respawnLeft = p.isDead
                ? Math.max(0, Math.ceil(Number(p.respawnTimer || 0) - elapsedSinceSync))
                : 0;
              return (
                <div
                  key={`${p.championName}-${idx}`}
                  className={`roster-row-v2 clickable ${p.isMe ? 'is-me' : ''} ${p.isDead ? 'is-dead' : ''}`}
                  onClick={() => setInspectedPlayer(p)}
                  title={`Kliknij, aby zobaczyć buildy dla ${ch ? ch.name : p.championName}`}
                >
                  <div className="roster-left-cluster">
                    <div style={{ position: 'relative', flexShrink: 0 }}>
                      {ch ? (
                        <img
                          src={ch.icon}
                          alt=""
                          style={{ width: 34, height: 34, borderRadius: 8, border: '1px solid var(--border-2)', display: 'block' }}
                        />
                      ) : (
                        <div style={{ width: 34, height: 34, borderRadius: 8, background: 'var(--bg-0)' }} />
                      )}
                      <span className="roster-lv-badge">{p.level}</span>
                    </div>

                    {(p.summonerSpell1 || p.summonerSpell2) && (
                      <div className="roster-spell-stack">
                        {renderSpellBadge(p.summonerSpell1, 's1')}
                        {renderSpellBadge(p.summonerSpell2, 's2')}
                      </div>
                    )}

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                        <span style={{ color: 'var(--text-1)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {ch ? ch.name : p.championName}
                        </span>
                        {p.isMe && <span className="roster-me-tag">TY</span>}
                        {p.isDead && (
                          <span className="roster-respawn-pill" title="Czas do odrodzenia">
                            <Skull size={10} /> {respawnLeft > 0 ? `${respawnLeft}s` : 'Martwy'}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-3)', display: 'flex', alignItems: 'center', gap: 7, marginTop: 1 }}>
                        <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700, color: 'var(--text-2)' }}>
                          {p.kills}/<span style={{ color: 'var(--danger)' }}>{p.deaths}</span>/{p.assists}
                        </span>
                        {aramUrl && (
                          <button
                            type="button"
                            className="roster-aram-link"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              rustBridge.openExternalUrl(aramUrl);
                            }}
                            title={`Otwórz profil ${p.riotId} na playaram.gg`}
                          >
                            <span>{p.riotId}</span>
                            <ExternalLink size={9.5} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {renderSixItemSlots(p.items, settings.languageMode)}
                </div>
              );
            })}
          </div>
        </div>

        {/* ENEMY TEAM — SYMMETRIC MATCHING HEIGHT, SPELL ICONS & ACCURATE BUILD CHIP */}
        <div className="card-surface roster-panel-v2">
          <div className="roster-panel-head">
            <span className="section-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Swords size={13} color="var(--danger)" /> Przeciwnicy ({enemyRoster.length})
            </span>
            <span style={{ fontSize: 10.5, color: 'var(--text-3)' }}>
              Kliknij wiersz → jak pokonać · nick → playaram.gg
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {enemyRoster.map((p, idx) => {
              const ch = findChampionByName(p.championName) || getChampionById(p.championName);
              const weak = ch ? getEnemyWeaknessProfile(ch, p.items || [], selectedBuild) : null;
              const aramUrl = buildPlayAramUrl(p.riotId, region);
              const rowKey = `${p.championName}-${idx}`;
              const isOpen = expandedEnemyKey === rowKey;
              const respawnLeft = p.isDead
                ? Math.max(0, Math.ceil(Number(p.respawnTimer || 0) - elapsedSinceSync))
                : 0;

              return (
                <div key={rowKey} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div
                    className={`roster-row-v2 clickable ${p.isDead ? 'is-dead' : ''}`}
                    style={{
                      borderColor: isOpen ? 'var(--cyan-border)' : undefined
                    }}
                    onClick={() => setExpandedEnemyKey(isOpen ? null : rowKey)}
                  >
                    <div className="roster-left-cluster">
                      <div style={{ position: 'relative', flexShrink: 0 }}>
                        {ch ? (
                          <img
                            src={ch.icon}
                            alt=""
                            style={{ width: 34, height: 34, borderRadius: 8, border: '1px solid var(--border-2)', display: 'block' }}
                          />
                        ) : (
                          <div style={{ width: 34, height: 34, borderRadius: 8, background: 'var(--bg-0)' }} />
                        )}
                        <span className="roster-lv-badge">{p.level}</span>
                      </div>

                      {(p.summonerSpell1 || p.summonerSpell2) && (
                        <div className="roster-spell-stack">
                          {renderSpellBadge(p.summonerSpell1, 's1')}
                          {renderSpellBadge(p.summonerSpell2, 's2')}
                        </div>
                      )}

                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                          <span style={{ color: 'var(--text-1)' }}>{ch ? ch.name : p.championName}</span>
                          {weak?.liveBuild && (
                            <span
                              className={`roster-build-chip tone-${weak.liveBuild.tone}`}
                              title={
                                weak.liveBuild.isOffMeta
                                  ? `Nietypowy build wykryty z przedmiotów: ${weak.liveBuild.label}`
                                  : `Wykryty styl: ${weak.liveBuild.label}`
                              }
                            >
                              {weak.liveBuild.isOffMeta && <span className="roster-offmeta-dot" />}
                              {weak.liveBuild.label}
                            </span>
                          )}
                          {p.isDead && (
                            <span className="roster-respawn-pill" title="Czas do odrodzenia">
                              <Skull size={10} /> {respawnLeft > 0 ? `${respawnLeft}s` : 'Martwy'}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-3)', display: 'flex', alignItems: 'center', gap: 7, marginTop: 1 }}>
                          <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700, color: 'var(--text-2)' }}>
                            {p.kills}/<span style={{ color: 'var(--danger)' }}>{p.deaths}</span>/{p.assists}
                          </span>
                          {aramUrl && (
                            <button
                              type="button"
                              className="roster-aram-link"
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                rustBridge.openExternalUrl(aramUrl);
                              }}
                              title={`Otwórz profil ${p.riotId} na playaram.gg`}
                            >
                              <span>{p.riotId}</span>
                              <ExternalLink size={9.5} />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                      {renderSixItemSlots(p.items, settings.languageMode)}
                      <span style={{ color: 'var(--text-3)', display: 'inline-flex' }}>
                        {isOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                      </span>
                    </div>
                  </div>

                  {/* EXPANDED ENEMY TACTICAL DRAWER — MAX 3 CRISP ACTIONABLE TAGS + COUNTER ITEMS */}
                  {isOpen && weak && (
                    <div className="enemy-weakness-drawer">
                      <div className="tactical-tags-row">
                        {[
                          weak.liveBuild?.label,
                          ...(weak.weaknesses || []).map((w) => w.tag)
                        ]
                          .filter(Boolean)
                          .filter((v, idx, arr) => arr.indexOf(v) === idx)
                          .slice(0, 3)
                          .map((tagText, ti) => (
                            <span
                              key={ti}
                              className={`tactical-tag-chip ${ti === 0 ? 'warn' : ti === 1 ? 'gold' : ''}`}
                              title={
                                ti === 0
                                  ? weak.liveBuild?.howToBeat || tagText
                                  : weak.weaknesses?.find((w) => w.tag === tagText)?.detail || tagText
                              }
                            >
                              {tagText}
                            </span>
                          ))}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginTop: 7, paddingTop: 7, borderTop: '1px solid var(--border-1)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          {weak.counterItems.length > 0 && (
                            <>
                              <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-3)' }}>Kontra:</span>
                              {weak.counterItems.slice(0, 3).map((it) => (
                                <div key={it.key} className="item-chip-compact">
                                  <img src={it.icon} alt="" />
                                  <span>{settings.languageMode === 'en_only' ? it.name : it.namePl || it.name}</span>
                                </div>
                              ))}
                            </>
                          )}
                        </div>
                        <button
                          type="button"
                          className="btn btn-xs"
                          onClick={(e) => {
                            e.stopPropagation();
                            setInspectedPlayer(p);
                          }}
                        >
                          Sprawdź buildy ({ch ? ch.name : p.championName}) →
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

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
