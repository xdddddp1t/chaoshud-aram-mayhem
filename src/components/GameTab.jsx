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
  TrendingUp,
  Activity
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
  getHealthRelicTimerInfo,
  TIER2_BOOTS_IDS
} from '../engine/matchHelpers';
import LobbyControlsPanel from './LobbyControlsPanel';
import PartyLobbyStage from './PartyLobbyStage';
import HonorScreenStage from './HonorScreenStage';
import PostGameEogBoard from './PostGameEogBoard';
import ChampionBuildsModal from './ChampionBuildsModal';
import AugmentCard from './AugmentCard';
import { getItemIconUrl } from '../utils/ddragon';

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
  onLockIn,
  onSelectSkin,
  onSetSpells,
  onOpenTab
}) {
  const [previewMatchLayout, setPreviewMatchLayout] = useState(false);
  const [previewHonor, setPreviewHonor] = useState(false);
  const [quickSearch, setQuickSearch] = useState('');
  const [expandedEnemyKey, setExpandedEnemyKey] = useState(null);
  const [inspectedPlayer, setInspectedPlayer] = useState(null);

  const phase = leagueStatus.phase || 'offline';
  const isInGame = phase === 'in_game';
  const isChampSelect = phase === 'champ_select';
  const isReadyCheck = Boolean(leagueStatus.readyCheckActive);
  const isInQueue = Boolean(leagueStatus.inQueue);
  const showMatchCockpit = isInGame || previewMatchLayout;
  const activeHonorBallot = !isInGame && !isChampSelect ? leagueStatus.honorBallot || (previewHonor ? MOCK_HONOR_BALLOT : null) : null;

  const pickedAugObjects = useMemo(
    () =>
      (pickedAugmentIds || [])
        .map((id) => rankedAugments.find((a) => a.id === id))
        .filter(Boolean),
    [pickedAugmentIds, rankedAugments]
  );

  // Build 5v5 roster (real live data from Riot :2999 when in-game, or clean preview roster when previewing!)
  const { allyRoster, enemyRoster } = useMemo(() => {
    const raw = leagueStatus.liveRoster || [];
    if (isInGame && raw.length > 0) {
      return {
        allyRoster: raw.filter((p) => p.isAlly),
        enemyRoster: raw.filter((p) => !p.isAlly)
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
  }, [isInGame, leagueStatus.liveRoster, leagueStatus.liveStats, leagueStatus.playerItems, champion.name, enemyIds, skillRec.level]);

  const effectiveMatchSec = isInGame ? liveMatchClockSec || leagueStatus.gameTime || 0 : 742;
  const elapsedSinceSync = isInGame
    ? Math.max(0, Math.min(20, effectiveMatchSec - Number(leagueStatus.gameTime || 0)))
    : 0;
  const matchIntel = useMemo(
    () => analyzeLiveMatchState([...allyRoster, ...enemyRoster], effectiveMatchSec, selectedBuild),
    [allyRoster, enemyRoster, effectiveMatchSec, selectedBuild]
  );
  const relicInfo = useMemo(
    () => (showMatchCockpit ? getHealthRelicTimerInfo(effectiveMatchSec) : null),
    [showMatchCockpit, effectiveMatchSec]
  );
  const liveEventFeed = useMemo(() => {
    const real = leagueStatus.liveEvents || [];
    if (isInGame) return [...real].reverse().slice(0, 14);
    return [
      { eventId: 4, eventName: 'Multikill', eventTime: 710, killerName: champion.name, victimName: '', killStreak: 3, turretName: '' },
      { eventId: 3, eventName: 'TurretKilled', eventTime: 645, killerName: champion.name, victimName: '', killStreak: 0, turretName: 'Wieża zewnętrzna' },
      { eventId: 2, eventName: 'Ace', eventTime: 530, killerName: champion.name, victimName: '', killStreak: 0, turretName: '' },
      { eventId: 1, eventName: 'FirstBlood', eventTime: 78, killerName: champion.name, victimName: '', killStreak: 0, turretName: '' }
    ];
  }, [isInGame, leagueStatus.liveEvents, champion.name]);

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

  const topQuickAugs = useMemo(
    () => rankedAugments.filter((a) => !a.isPicked).slice(0, 6),
    [rankedAugments]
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
  if (!isChampSelect && !showMatchCockpit) {
    const pgChamp = postGameSummary ? getChampionById(postGameSummary.championId) : null;
    const pgLearned =
      postGameSummary && personalProfile?.byChampion?.[postGameSummary.championId]
        ? personalProfile.byChampion[postGameSummary.championId]
        : null;
    const pgWr =
      pgLearned && pgLearned.ratedGames > 0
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

        {/* COMPACT PERSONAL LEARNING SUMMARY CARD */}
        {personalProfile && personalProfile.totalGames > 0 && (
          <div className="card-surface" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Brain size={16} color="var(--cyan)" />
              <div>
                <div style={{ fontSize: 13, fontWeight: 700 }}>
                  Uczenie z Twoich meczów ({personalProfile.totalGames}{' '}
                  {personalProfile.totalGames === 1 ? 'mecz' : 'mecze'})
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-2)', marginTop: 1 }}>
                  {personalProfile.dominantStyle
                    ? `Dominujący styl: ${personalProfile.dominantStyle.label} (${personalProfile.dominantStyle.pct}%)`
                    : 'Analiza preferowanych buildów i kart aktywna'}
                  {personalProfile.overallWinrate != null
                    ? ` · Winrate: ${personalProfile.overallWinrate}%`
                    : ''}
                </div>
              </div>
            </div>
            <button type="button" className="btn btn-xs" onClick={() => onOpenTab('history')}>
              Pełna analiza w Historii →
            </button>
          </div>
        )}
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
      <div className="tab-view-enter" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* CINEMATIC FADE-TO-CARBON LOBBY HERO BANNER (UPDATES LIVE WHEN CHANGING SKIN!) */}
        <div className="champ-hero-banner compact-hero">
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
                      Tier {champion.aramkit.tier} · {champion.aramkit.winRate}% WR
                    </span>
                  )}
                  {equippedSkin && equippedSkin.skinNum > 0 && (
                    <span style={{ fontSize: 11, color: 'var(--text-2)' }}>· {equippedSkin.name}</span>
                  )}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 2 }}>
                  Aktywny build: <strong style={{ color: 'var(--text-1)' }}>{selectedBuild.name}</strong>
                  {' · '}Max: <strong style={{ color: 'var(--cyan)' }}>{skillRec.priority.join(' › ')}</strong>
                </div>
              </div>
            </div>
            {learnedBuildInfo && (
              <span className="learned-pill">
                <Brain size={11} /> Twój styl: {learnedBuildInfo.build.name} (
                {learnedBuildInfo.winrate != null
                  ? `${learnedBuildInfo.winrate}% WR`
                  : `${learnedBuildInfo.games}G`}
                )
              </span>
            )}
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
          onLockIn={onLockIn}
          onSelectSkin={onSelectSkin}
          onSetSpells={onSetSpells}
        />

        {/* COMPACT BUILD PICKER RIGHT INSIDE LOBBY */}
        <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <img src={champion.icon} alt="" style={{ width: 26, height: 26, borderRadius: 6 }} />
              <span style={{ fontSize: 13.5, fontWeight: 700 }}>
                Wybierz build dla {champion.name}
              </span>
              {learnedBuildInfo && (
                <span className="learned-pill">
                  <Brain size={11} /> Twój styl: {learnedBuildInfo.build.name} (
                  {learnedBuildInfo.winrate != null
                    ? `${learnedBuildInfo.winrate}% WR`
                    : `${learnedBuildInfo.games}G`}
                  )
                </span>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {onOpenBuildEditor && (
                <button type="button" className="btn btn-xs" onClick={onOpenBuildEditor}>
                  <Pencil size={11} /> Własny build
                </button>
              )}
              <span style={{ fontSize: 11.5, color: 'var(--text-3)' }}>
                Max: <strong style={{ color: 'var(--text-1)' }}>{skillRec.priority.join(' › ')}</strong>
              </span>
            </div>
          </div>

          <div className="vodka-preset-strip">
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

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-3)', marginRight: 4 }}>
              Core:
            </span>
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
      </div>
    );
  }

  // =========================================================================
  // PHASE C: LIVE IN-GAME MATCH COCKPIT (5v5 ROSTER + WEAKNESSES + QUICK SEARCH + CARDS)
  // =========================================================================
  const st = leagueStatus.liveStats || {};
  const ownedSet = new Set((leagueStatus.playerItems || []).map(String));
  const hasAnyTier2Boots = Array.from(ownedSet).some((id) => TIER2_BOOTS_IDS.has(id));

  return (
    <div className="tab-view-enter" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* TOP QUICK SEARCH BAR + PREVIEW EXIT */}
      <div className="gra-search-header">
        <div className="search-wrap" style={{ flex: 1 }}>
          <Search size={15} className="search-icon" />
          <input
            className="search-input"
            style={{ height: 38, fontSize: 13 }}
            placeholder="Szybkie wyszukiwanie w meczu: wpisz nazwę karty, efekt (np. pszczoły, kryt, mana)..."
            value={quickSearch}
            onChange={(e) => setQuickSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setQuickSearch('')}
          />
          {quickSearch && (
            <button
              type="button"
              className="icon-btn-sm"
              style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)' }}
              onClick={() => setQuickSearch('')}
            >
              <X size={13} />
            </button>
          )}
        </div>

        {!isInGame && previewMatchLayout && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setPreviewMatchLayout(false)}
          >
            <X size={13} /> Wróć do Poczekalni
          </button>
        )}
      </div>

      {/* LIVE MATCH TELEMETRY COMMAND BANNER: MINUTE + TOTAL K/D + DOMINATING THREAT + HOW TO BEAT */}
      <div className="card-surface live-match-banner">
        <div className="live-scoreboard-strip">
          {/* LEFT: MATCH CLOCK + RELIC */}
          <div className="live-clock-group">
            <div className="live-clock-pill">
              <Clock size={14} color="var(--cyan)" />
              <span className="live-clock-val">{matchIntel.matchTimeFormatted}</span>
              <span className="live-clock-tag">{isInGame ? 'NA ŻYWO' : 'PODGLĄD'}</span>
            </div>
            {relicInfo && (
              <div className={`live-relic-chip ${relicInfo.readyNow ? 'ready' : relicInfo.spawningSoon ? 'soon' : ''}`}>
                <Heart size={12} />
                <span>
                  {relicInfo.readyNow
                    ? 'Relikt HEAL gotowy!'
                    : relicInfo.isExactFirstSpawn
                    ? `Relikt za ${relicInfo.secondsLeft}s`
                    : `Relikt ~${relicInfo.secondsLeft}s`}
                </span>
              </div>
            )}
          </div>

          {/* CENTER: TOTAL TEAM KILLS / DEATHS / ALIVE */}
          <div className="live-score-center">
            <div className="live-team-score ally">
              <span className="live-team-lbl">SOJUSZNICY</span>
              <span className="live-team-num">{matchIntel.allyKills}</span>
              <span className="live-team-sub">
                {matchIntel.allyDeaths} zg. · {matchIntel.alliesAlive} żywych
              </span>
            </div>

            <div className="live-score-vs">
              <span className={`live-diff-pill ${matchIntel.killDiff > 0 ? 'pos' : matchIntel.killDiff < 0 ? 'neg' : ''}`}>
                {matchIntel.killDiff > 0 ? `+${matchIntel.killDiff}` : matchIntel.killDiff}
              </span>
              <span style={{ fontSize: 10, color: 'var(--text-3)' }}>VS</span>
            </div>

            <div className="live-team-score enemy">
              <span className="live-team-lbl">PRZECIWNICY</span>
              <span className="live-team-num">{matchIntel.enemyKills}</span>
              <span className="live-team-sub">
                {matchIntel.enemyDeaths} zg. · {matchIntel.enemiesAlive} żywych
              </span>
            </div>
          </div>

          {/* RIGHT: ALLY LEADER */}
          {matchIntel.allyMvp && (
            <div className="live-ally-mvp">
              <Crown size={13} color="#fbbf24" />
              {matchIntel.allyMvp.champ && (
                <img src={matchIntel.allyMvp.champ.icon} alt="" className="live-mvp-mini-ava" />
              )}
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 10, color: 'var(--text-3)', fontWeight: 700 }}>TWÓJ LIDER</div>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-1)', whiteSpace: 'nowrap' }}>
                  {matchIntel.allyMvp.champ?.name || matchIntel.allyMvp.championName}{' '}
                  <span style={{ color: '#34d399', fontVariantNumeric: 'tabular-nums' }}>
                    {matchIntel.allyMvp.kills}/{matchIntel.allyMvp.deaths}/{matchIntel.allyMvp.assists}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* DOMINATING ENEMY + ACTIONABLE "HOW TO BEAT THEM" PANEL */}
        {matchIntel.dominatingEnemy && (
          <div className="live-dominating-box">
            <div className="live-dom-left">
              <div style={{ position: 'relative', flexShrink: 0 }}>
                {matchIntel.dominatingEnemy.champ && (
                  <img
                    src={matchIntel.dominatingEnemy.champ.icon}
                    alt=""
                    className="live-dom-ava"
                  />
                )}
                <span className="live-dom-flame">
                  <Flame size={10} />
                </span>
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span className="live-dom-badge">{matchIntel.dominatingEnemy.statusBadge}</span>
                  <strong style={{ fontSize: 13 }}>
                    {matchIntel.dominatingEnemy.champ?.name || matchIntel.dominatingEnemy.championName}
                  </strong>
                  <span style={{ fontSize: 12, fontWeight: 700, color: '#fca5a5', fontVariantNumeric: 'tabular-nums' }}>
                    {matchIntel.dominatingEnemy.kills}/{matchIntel.dominatingEnemy.deaths}/{matchIntel.dominatingEnemy.assists}
                  </span>
                  <span className={`enemy-build-badge tone-${matchIntel.dominatingEnemy.liveBuild.tone}`}>
                    {matchIntel.dominatingEnemy.liveBuild.fromLiveItems ? 'Build: ' : 'Styl: '}
                    {matchIntel.dominatingEnemy.liveBuild.label}
                  </span>
                </div>
                <div className="live-dom-tip">
                  <strong>Jak go łatwiej pokonać:</strong> {matchIntel.dominatingEnemy.liveBuild.howToBeat}
                </div>
              </div>
            </div>

            {matchIntel.dominatingEnemy.weakness?.counterItems?.length > 0 && (
              <div className="live-dom-counters">
                {matchIntel.dominatingEnemy.weakness.counterItems.slice(0, 2).map((it) => (
                  <div
                    key={it.key}
                    className={`item-chip-compact ${ownedSet.has(String(it.id)) ? 'owned' : ''}`}
                    title={`Kontra na ${matchIntel.dominatingEnemy.champ?.name}: ${it.namePl || it.name}`}
                  >
                    <img src={it.icon} alt="" />
                    <span>{settings.languageMode === 'en_only' ? it.name : it.namePl || it.name}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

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

      {/* COMPACT LIVE OVERVIEW: MY STATS + OWNED ITEMS + AUGMENT MILESTONES (3 / 7 / 11 / 15) */}
      <div className="gra-overview-grid">
        {/* LEFT: BUILD + LIVE GOLD + OWNED ITEMS */}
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
                  {champion.aramkit && (
                    <span className="ak-tier-pill">
                      ARAMKit {champion.aramkit.tier} · {champion.aramkit.winRate}%
                    </span>
                  )}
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

          {/* FULL LIVE COMBAT STATS PILLS */}
          <div className="gra-stat-pills">
            <span>
              KDA <strong>{st.kills ?? 0}/{st.deaths ?? 0}/{st.assists ?? 0}</strong>
            </span>
            <span>AP <strong>{st.abilityPower ?? 0}</strong></span>
            <span>AD <strong>{st.attackDamage ?? 0}</strong></span>
            <span>AS <strong>{((st.attackSpeedX100 ?? 0) / 100).toFixed(2)}</strong></span>
            <span>Haste <strong>{st.abilityHaste ?? 0}</strong></span>
            <span>Crit <strong>{st.critChance ?? 0}%</strong></span>
            <span>Arm <strong>{st.armor ?? 0}</strong></span>
            <span>MR <strong>{st.magicResist ?? 0}</strong></span>
            <span>HP <strong>{st.maxHealth ?? 0}</strong></span>
            {((st.magicPenFlat ?? 0) > 0 || (st.magicPenPct ?? 0) > 0) && (
              <span>
                MPen <strong>{st.magicPenFlat ?? 0} / {st.magicPenPct ?? 0}%</strong>
              </span>
            )}
            {((st.armorPenFlat ?? 0) > 0 || (st.armorPenPct ?? 0) > 0) && (
              <span>
                Leth/Pen <strong>{st.armorPenFlat ?? 0} / {st.armorPenPct ?? 0}%</strong>
              </span>
            )}
            {((st.omnivamp ?? 0) > 0 || (st.lifesteal ?? 0) > 0) && (
              <span>
                Vamp/LS <strong>{st.omnivamp ?? 0}% / {st.lifesteal ?? 0}%</strong>
              </span>
            )}
            <span>Tenacity <strong>{st.tenacity ?? 0}%</strong></span>
            <span>MS <strong>{st.moveSpeed ?? 0}</strong></span>
            {(st.attackRange ?? 0) > 0 && (
              <span>Zasięg <strong>{st.attackRange}</strong></span>
            )}
          </div>

          {/* OWNED ITEMS + BUILD PATH COMPACT */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {(leagueStatus.playerItems || []).length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-3)', width: 64 }}>
                  Posiadasz:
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
                <span style={{ fontSize: 10.5, fontWeight: 700, color: '#fbbf24', width: 64 }}>
                  Pod karty:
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
              <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-3)', width: 64 }}>
                Cel Core:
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

        {/* RIGHT: AUGMENT MILESTONES (3 / 7 / 11 / 15) + PICKED CARDS + QWER */}
        <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span className="section-title">Karty w meczu (Poz. 3 / 7 / 11 / 15)</span>
            <span style={{ fontSize: 11, color: 'var(--text-3)' }}>
              Max: <strong style={{ color: 'var(--text-1)' }}>{skillRec.priority.join(' › ')}</strong>
              {skillRec.unspentPoints > 0 && skillRec.nextSkill && (
                <span style={{ color: '#fbbf24', fontWeight: 800, marginLeft: 7 }}>
                  ▲ CTRL+{skillRec.nextSkill}
                </span>
              )}
            </span>
          </div>

          {/* 4 MILESTONE SLOTS */}
          <div className="milestone-slot-grid">
            {AUG_MILESTONE_LEVELS.map((reqLv, idx) => {
              const card = pickedAugObjects[idx];
              const unlocked = (skillRec.level || 0) >= reqLv;
              const isAvailableNow = unlocked && !card;
              return (
                <div
                  key={reqLv}
                  className={`milestone-card-slot ${
                    card ? 'picked' : isAvailableNow ? 'available' : ''
                  }`}
                  onClick={() => card && onTogglePick(card.id)}
                  title={
                    card
                      ? `${card.namePl || card.name} — kliknij, aby usunąć`
                      : isAvailableNow
                      ? `Odblokowano na poziomie ${reqLv} — wybierz kartę w bazie!`
                      : `Odblokuje się na poziomie ${reqLv}`
                  }
                >
                  <div className="milestone-lv-tag">
                    Poz. {reqLv} {card ? '✓' : isAvailableNow ? '🔓' : ''}
                  </div>
                  {card ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                      {card.icon && (
                        <img
                          src={card.icon}
                          alt=""
                          style={{ width: 20, height: 20, borderRadius: 4, flexShrink: 0 }}
                        />
                      )}
                      <span className="milestone-card-name">{card.namePl || card.name}</span>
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

          {/* STAT CAP ALERTS & QUICK COUNTERS */}
          {augmentMilestone?.statAlerts?.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {augmentMilestone.statAlerts.map((al, i) => (
                <span key={i} className={`milestone-pill ${al.tone === 'warn' ? 'alert' : 'done'}`}>
                  {al.text}
                </span>
              ))}
            </div>
          )}

          {quickCounters.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', paddingTop: 4, borderTop: '1px solid var(--border-1)' }}>
              <ShieldAlert size={13} color="#f87171" />
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-2)' }}>Kontry:</span>
              {quickCounters.slice(0, 2).map((c) => (
                <div key={c.id} className="inline-counter-pill">
                  <span style={{ fontSize: 10.5, fontWeight: 600 }}>{c.title}:</span>
                  {c.items.slice(0, 2).map((it) => (
                    <span key={it.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10.5 }}>
                      <img src={it.icon} alt="" style={{ width: 15, height: 15, borderRadius: 3 }} />
                      {settings.languageMode === 'en_only' ? it.name : it.namePl || it.name}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 5v5 TEAM VS ENEMY MATCHUP ROSTER WITH CLICKABLE ENEMY WEAKNESSES */}
      <div className="gra-roster-grid">
        {/* ALLY TEAM */}
        <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <span className="section-title">
              <Users size={14} color="#34d399" /> Twoja Drużyna ({allyRoster.length})
            </span>
            <span style={{ fontSize: 10.5, color: 'var(--text-3)' }}>
              Kliknij gracza → sprawdź buildy
              {teamCompAnalysis && teamCompAnalysis.teamSize >= 2
                ? ` · ${teamCompAnalysis.apCount} AP · ${teamCompAnalysis.adCount} AD · ${teamCompAnalysis.tankCount} Tank`
                : ''}
            </span>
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
                  className={`roster-row clickable ${p.isMe ? 'me' : ''}`}
                  onClick={() => setInspectedPlayer(p)}
                  title={`Kliknij, aby zobaczyć możliwe buildy dla ${ch ? ch.name : p.championName}`}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 135 }}>
                    <div style={{ position: 'relative' }}>
                      {ch && (
                        <img
                          src={ch.icon}
                          alt=""
                          style={{
                            width: 30,
                            height: 30,
                            borderRadius: 7,
                            opacity: p.isDead ? 0.45 : 1
                          }}
                        />
                      )}
                      <span className="roster-lv-badge">{p.level}</span>
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                        <span>{ch ? ch.name : p.championName}</span>
                        {p.isMe && <span className="roster-me-tag">TY</span>}
                        {p.isDead && (
                          <span className="roster-respawn-pill" title="Czas do odrodzenia">
                            <Skull size={10} /> {respawnLeft > 0 ? `${respawnLeft}s` : 'Martwy'}
                          </span>
                        )}
                        {(p.summonerSpell1 || p.summonerSpell2) && (
                          <span className="roster-spell-pill">
                            {[p.summonerSpell1, p.summonerSpell2].filter(Boolean).join(' · ')}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 10.5, color: 'var(--text-3)', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                          {p.kills}/{p.deaths}/{p.assists} · {p.creepScore} CS
                        </span>
                        {aramUrl && (
                          <a
                            href={aramUrl}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            title={`Sprawdź profil ${p.riotId} na playaram.gg`}
                            style={{
                              color: 'var(--cyan)',
                              textDecoration: 'none',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 2,
                              fontWeight: 600
                            }}
                          >
                            <span>{p.riotId}</span>
                            <ExternalLink size={9.5} />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="roster-items-strip">
                    {(p.items || []).slice(0, 6).map((iid, i2) => (
                      <img
                        key={`${iid}-${i2}`}
                        src={itemIconUrl(iid)}
                        alt=""
                        title={itemLabel(iid, settings.languageMode)}
                        className="roster-item-ico"
                      />
                    ))}
                    <span className="roster-builds-btn">Buildy</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* ENEMY TEAM WITH WEAKNESS INSPECTOR & PLAYARAM.GG PROFILES */}
        <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <span className="section-title">
              <Swords size={14} color="#f87171" /> Przeciwnicy i Słabości ({enemyRoster.length})
            </span>
            <span style={{ fontSize: 10.5, color: 'var(--text-3)' }}>
              Kliknij nick → playaram.gg · kliknij wiersz → słabości
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {enemyRoster.map((p, idx) => {
              const ch = findChampionByName(p.championName) || getChampionById(p.championName);
              const weak = ch ? getEnemyWeaknessProfile(ch, p.items || [], selectedBuild) : null;
              const aramUrl = buildPlayAramUrl(p.riotId, region);
              const rowKey = `${p.championName}-${idx}`;
              const isOpen = expandedEnemyKey === rowKey;

              return (
                <div key={rowKey} className={`roster-enemy-wrap ${isOpen ? 'open' : ''}`}>
                  <div
                    className="roster-row enemy"
                    style={{ cursor: 'pointer' }}
                    onClick={() => setExpandedEnemyKey(isOpen ? null : rowKey)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 135 }}>
                      <div style={{ position: 'relative' }}>
                        {ch && (
                          <img
                            src={ch.icon}
                            alt=""
                            style={{
                              width: 30,
                              height: 30,
                              borderRadius: 7,
                              opacity: p.isDead ? 0.45 : 1
                            }}
                          />
                        )}
                        <span className="roster-lv-badge">{p.level}</span>
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                          <span>{ch ? ch.name : p.championName}</span>
                          {weak?.liveBuild && (
                            <span
                              className={`enemy-build-badge tone-${weak.liveBuild.tone} ${weak.liveBuild.isOffMeta ? 'offmeta' : ''}`}
                              title={
                                weak.liveBuild.fromLiveItems
                                  ? `Wykryto na podstawie przedmiotów: ${weak.liveBuild.label}`
                                  : `Domyślny styl: ${weak.liveBuild.label}`
                              }
                            >
                              {weak.liveBuild.label}
                            </span>
                          )}
                          {weak?.aramkit && (
                            <span className="roster-ak-tag">{weak.aramkit.tier}</span>
                          )}
                          {p.isDead && (
                            <span className="roster-respawn-pill" title="Dokładny czas do odrodzenia">
                              <Skull size={10} />{' '}
                              {Math.max(0, Math.ceil(Number(p.respawnTimer || 0) - elapsedSinceSync)) > 0
                                ? `${Math.max(0, Math.ceil(Number(p.respawnTimer || 0) - elapsedSinceSync))}s`
                                : 'Martwy'}
                            </span>
                          )}
                          {(p.summonerSpell1 || p.summonerSpell2) && (
                            <span className="roster-spell-pill">
                              {[p.summonerSpell1, p.summonerSpell2].filter(Boolean).join(' · ')}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-3)', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                            {p.kills}/{p.deaths}/{p.assists} · {p.creepScore} CS
                          </span>
                          {aramUrl && (
                            <a
                              href={aramUrl}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              title={`Sprawdź statystyki ${p.riotId} na playaram.gg`}
                              style={{
                                color: 'var(--cyan)',
                                textDecoration: 'none',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 2,
                                fontWeight: 600
                              }}
                            >
                              <span>{p.riotId}</span>
                              <ExternalLink size={9.5} />
                            </a>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* WEAKNESS TAGS */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, flex: 1 }}>
                      {weak &&
                        weak.weaknesses.slice(0, 2).map((w, wi) => (
                          <span key={wi} className={`weakness-pill tone-${w.tone}`}>
                            {w.tag}
                          </span>
                        ))}
                    </div>

                    <div className="roster-items-strip">
                      {(p.items || []).slice(0, 6).map((iid, i2) => (
                        <img
                          key={`${iid}-${i2}`}
                          src={itemIconUrl(iid)}
                          alt=""
                          title={itemLabel(iid, settings.languageMode)}
                          className="roster-item-ico"
                        />
                      ))}
                      <button
                        type="button"
                        className="roster-builds-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          setInspectedPlayer(p);
                        }}
                        title={`Zobacz możliwe buildy dla ${ch ? ch.name : p.championName}`}
                      >
                        Buildy
                      </button>
                      {isOpen ? (
                        <ChevronUp size={13} color="var(--text-3)" />
                      ) : (
                        <ChevronDown size={13} color="var(--text-3)" />
                      )}
                    </div>
                  </div>

                  {/* EXPANDED ENEMY WEAKNESS DETAIL */}
                  {isOpen && weak && (
                    <div className="enemy-weakness-drawer">
                      {weak.liveBuild && (
                        <div style={{ fontSize: 11.5, color: 'var(--text-1)', lineHeight: 1.42, marginBottom: 5, padding: '5px 8px', borderRadius: 6, background: 'var(--bg-1)', borderLeft: '2px solid var(--cyan)' }}>
                          <strong>Jak pokonać ({weak.liveBuild.label}):</strong> {weak.liveBuild.howToBeat}
                        </div>
                      )}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {weak.weaknesses.map((w, wi) => (
                          <div key={wi} style={{ fontSize: 11.5, color: 'var(--text-2)', lineHeight: 1.4 }}>
                            <strong style={{ color: 'var(--text-1)' }}>• {w.tag}:</strong> {w.detail}
                          </div>
                        ))}
                      </div>
                      {weak.counterItems.length > 0 && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 6, paddingTop: 6, borderTop: '1px solid var(--border-1)' }}>
                          <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-3)' }}>
                            Kup na niego:
                          </span>
                          {weak.counterItems.map((it) => (
                            <div key={it.key} className="item-chip-compact">
                              <img src={it.icon} alt="" />
                              <span>{settings.languageMode === 'en_only' ? it.name : it.namePl || it.name}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* LIVE COMBAT EVENT FEED (FIRST BLOOD, MULTIKILLS, ACE, TURRETS, INHIBS) */}
      {liveEventFeed.length > 0 && (
        <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span className="section-title">
              <Activity size={14} color="var(--cyan)" /> Live Feed zdarzeń ({liveEventFeed.length})
            </span>
            <span style={{ fontSize: 11, color: 'var(--text-3)' }}>
              First Blood · Multikille · Ace · Wieże · Inhibitory
            </span>
          </div>
          <div className="live-feed-list">
            {liveEventFeed.map((ev, i) => {
              let badge = 'ZABÓJSTWO';
              let tone = 'kill';
              let desc = `${ev.killerName || 'Gracz'} wyeliminował ${ev.victimName || 'przeciwnika'}`;
              if (ev.eventName === 'FirstBlood') {
                badge = 'FIRST BLOOD';
                tone = 'fb';
                desc = `${ev.killerName || 'Gracz'} zdobył Pierwszą Krew!`;
              } else if (ev.eventName === 'Multikill') {
                const ks = Number(ev.killStreak || 2);
                badge = ks >= 5 ? 'PENTA KILL!' : ks === 4 ? 'QUADRA KILL' : ks === 3 ? 'TRIPLE KILL' : 'DOUBLE KILL';
                tone = ks >= 4 ? 'penta' : 'multi';
                desc = `${ev.killerName || 'Gracz'} — seria ${ks} zabójstw!`;
              } else if (ev.eventName === 'Ace') {
                badge = 'ACE!';
                tone = 'ace';
                desc = `As! Cała drużyna wyeliminowana (${ev.killerName || 'Zespół'})`;
              } else if (ev.eventName === 'TurretKilled' || ev.eventName === 'FirstBrick') {
                badge = ev.eventName === 'FirstBrick' ? '1. WIEŻA' : 'WIEŻA';
                tone = 'obj';
                desc = `${ev.killerName || 'Drużyna'} zniszczył wieżę`;
              } else if (ev.eventName === 'InhibKilled') {
                badge = 'INHIBITOR';
                tone = 'obj';
                desc = `${ev.killerName || 'Drużyna'} zniszczył inhibitor!`;
              }
              return (
                <div key={`${ev.eventId}-${i}`} className={`live-feed-row tone-${tone}`}>
                  <span className="live-feed-time">{formatDuration(ev.eventTime)}</span>
                  <span className={`live-feed-badge tone-${tone}`}>{badge}</span>
                  <span className="live-feed-desc">{desc}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* COMPACT TOP 4 RECOMMENDED CARDS */}
      <div className="card-surface">
        <div className="section-head" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="section-title">
              Najlepsze karty do polowania ({selectedBuild.name})
            </span>
            {(liveEnemyProfile || matchIntel.liveEnemyProfile) && (
              <span className="live-adapt-pill">
                <TrendingUp size={11} />
                Dopasowane pod buildy wrogów (
                {[
                  (liveEnemyProfile || matchIntel.liveEnemyProfile).hpTankCount > 0
                    ? `${(liveEnemyProfile || matchIntel.liveEnemyProfile).hpTankCount}× Tank`
                    : null,
                  (liveEnemyProfile || matchIntel.liveEnemyProfile).apBurstCount > 0
                    ? `${(liveEnemyProfile || matchIntel.liveEnemyProfile).apBurstCount}× AP`
                    : null,
                  (liveEnemyProfile || matchIntel.liveEnemyProfile).adCritCount +
                    (liveEnemyProfile || matchIntel.liveEnemyProfile).lethalityCount >
                  0
                    ? `${
                        (liveEnemyProfile || matchIntel.liveEnemyProfile).adCritCount +
                        (liveEnemyProfile || matchIntel.liveEnemyProfile).lethalityCount
                      }× AD`
                    : null
                ]
                  .filter(Boolean)
                  .join(' · ') || 'Mix'}
                )
              </span>
            )}
          </div>
          <button type="button" className="btn btn-xs" onClick={() => onOpenTab('cards')}>
            Wszystkie karty →
          </button>
        </div>
        <div className="aug-grid aug-grid-hunt">
          {topQuickAugs.map((a) => (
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
