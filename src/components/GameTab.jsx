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
  ExternalLink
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
  formatDuration
} from '../engine/matchHelpers';
import LobbyControlsPanel from './LobbyControlsPanel';
import AugmentCard from './AugmentCard';

const DDRAGON_VER = '16.24.1';
const AUG_MILESTONE_LEVELS = [3, 7, 11, 15];

function itemIconUrl(numId) {
  const known = getItemByNumericId(numId);
  if (known && known.icon) return known.icon;
  return `https://ddragon.leagueoflegends.com/cdn/${DDRAGON_VER}/img/item/${numId}.png`;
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
  postGameSummary = null,
  onDismissPostGame,
  onPlayAgain,
  skillRec,
  teamCompAnalysis,
  personalProfile,
  leagueStatus,
  region = 'eune',
  settings,
  onUpdateSettings,
  onTogglePick,
  onToggleFavorite,
  onAcceptMatch,
  onDeclineMatch,
  onToggleQueue,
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
  const [quickSearch, setQuickSearch] = useState('');
  const [expandedEnemyKey, setExpandedEnemyKey] = useState(null);

  const phase = leagueStatus.phase || 'offline';
  const isInGame = phase === 'in_game';
  const isChampSelect = phase === 'champ_select';
  const isReadyCheck = Boolean(leagueStatus.readyCheckActive);
  const isInQueue = Boolean(leagueStatus.inQueue);
  const showMatchCockpit = isInGame || previewMatchLayout;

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
      return {
        championName: ec ? ec.name : eid,
        summonerName: `Wróg #${idx + 1}`,
        isAlly: false,
        isMe: false,
        level: skillRec.level || 7,
        kills: 0,
        deaths: 0,
        assists: 0,
        creepScore: 0,
        isDead: false,
        items: []
      };
    });
    return { allyRoster: mockAllies, enemyRoster: mockEnemies };
  }, [isInGame, leagueStatus.liveRoster, leagueStatus.liveStats, leagueStatus.playerItems, champion.name, enemyIds, skillRec.level]);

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
    () => rankedAugments.filter((a) => !a.isPicked).slice(0, 4),
    [rankedAugments]
  );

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
          </div>
        )}

        <div className="gra-queue-hero">
          <div className="gra-queue-status-row">
            <span
              className={`dot ${
                isReadyCheck || isInQueue ? 'live' : leagueStatus.connected ? 'lobby' : ''
              }`}
            />
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-2)' }}>
              {isReadyCheck
                ? 'ZNALEZIONO MECZ!'
                : isInQueue
                ? `SZUKANIE MECZU · ${formatDuration(leagueStatus.queueTime)}`
                : leagueStatus.connected
                ? 'Połączono z klientem League of Legends'
                : 'Oczekiwanie na uruchomienie klienta League of Legends'}
            </span>
          </div>

          <h1 className="gra-queue-title">
            {isReadyCheck
              ? 'Gotowy na ARAM: Mayhem?'
              : isInQueue
              ? 'Trwa wyszukiwanie meczu...'
              : 'Rozpocznij grę'}
          </h1>

          <p className="gra-queue-sub">
            {isReadyCheck
              ? leagueStatus.readyCheckResponse === 'Accepted'
                ? 'Zaakceptowano — oczekiwanie na pozostałych graczy...'
                : 'Zatwierdź gotowość bezpośrednio z aplikacji.'
              : isInQueue
              ? 'Po znalezieniu lobby automatycznie pojawią się karty wyboru bohatera, skład drużyny i Twoje ulubione wybory.'
              : 'Gdy wejdziesz do lobby, ten widok zamieni się w panel wyboru bohatera, a w trakcie meczu — w pełną tablicę 5v5 ze słabościami wrogów i kartami.'}
          </p>

          <div className="gra-queue-actions">
            {isReadyCheck ? (
              leagueStatus.readyCheckResponse !== 'Accepted' && (
                <>
                  <button
                    type="button"
                    className="vodka-cta-btn"
                    style={{ height: 46, padding: '0 32px' }}
                    onClick={onAcceptMatch}
                  >
                    <span>✓ AKCEPTUJ MECZ</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger"
                    style={{ height: 46, padding: '0 20px' }}
                    onClick={onDeclineMatch}
                  >
                    <X size={15} /> Odrzuć
                  </button>
                </>
              )
            ) : isInQueue ? (
              <button
                type="button"
                className="btn btn-danger"
                style={{ height: 46, padding: '0 28px', fontSize: 13.5, fontWeight: 700 }}
                onClick={() => onToggleQueue(false)}
              >
                <Square size={14} /> Anuluj wyszukiwanie ({formatDuration(leagueStatus.queueTime)})
              </button>
            ) : (
              <button
                type="button"
                className="vodka-cta-btn"
                style={{ height: 48, padding: '0 34px' }}
                disabled={!leagueStatus.connected}
                onClick={() => onToggleQueue(true)}
                title={
                  leagueStatus.connected
                    ? 'Rozpocznij wyszukiwanie meczu w kliencie LoL'
                    : 'Uruchom klienta League of Legends i wejdź do pokoju ARAM: Mayhem'
                }
              >
                <span>▶ SZUKAJ MECZU</span>
              </button>
            )}
          </div>

          {/* QUICK AUTOMATION TOGGLES */}
          <div className="gra-queue-toggles">
            <button
              type="button"
              className={`pill-btn ${settings.autoAcceptMatch ? 'active' : ''}`}
              onClick={() =>
                onUpdateSettings({ ...settings, autoAcceptMatch: !settings.autoAcceptMatch })
              }
            >
              <Zap size={12} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5 }} />
              Auto-Accept: {settings.autoAcceptMatch ? 'Wł.' : 'Wył.'}
            </button>
            <button
              type="button"
              className={`pill-btn ${settings.autoPickFavorites ? 'active' : ''}`}
              onClick={() =>
                onUpdateSettings({ ...settings, autoPickFavorites: !settings.autoPickFavorites })
              }
            >
              <Star size={12} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5 }} />
              Auto-Pick ({(settings.favoriteChampionKeys || []).length}):{' '}
              {settings.autoPickFavorites ? 'Wł.' : 'Wył.'}
            </button>
            <button
              type="button"
              className="pill-btn"
              onClick={() => setPreviewMatchLayout(true)}
            >
              <Eye size={12} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5 }} />
              Podgląd widoku meczu
            </button>
          </div>
        </div>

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
          onToggleAutoAccept={(v) => onUpdateSettings({ ...settings, autoAcceptMatch: v })}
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
            <span style={{ fontSize: 11.5, color: 'var(--text-3)' }}>
              Max: <strong style={{ color: 'var(--text-1)' }}>{skillRec.priority.join(' › ')}</strong>
            </span>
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
            <X size={13} /> Wróć do Szukania meczu
          </button>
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

          {/* LIVE STATS PILLS */}
          <div className="gra-stat-pills">
            <span>
              KDA <strong>{st.kills ?? 0}/{st.deaths ?? 0}/{st.assists ?? 0}</strong>
            </span>
            <span>AP <strong>{st.abilityPower ?? 0}</strong></span>
            <span>AD <strong>{st.attackDamage ?? 0}</strong></span>
            <span>Haste <strong>{st.abilityHaste ?? 0}</strong></span>
            <span>Crit <strong>{st.critChance ?? 0}%</strong></span>
            <span>Arm <strong>{st.armor ?? 0}</strong></span>
            <span>MR <strong>{st.magicResist ?? 0}</strong></span>
            <span>HP <strong>{st.maxHealth ?? 0}</strong></span>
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
                  const owned = ownedSet.has(String(it.id));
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
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span className="section-title">
              <Users size={14} color="#34d399" /> Twoja Drużyna ({allyRoster.length})
            </span>
            {teamCompAnalysis && teamCompAnalysis.teamSize >= 2 && (
              <span style={{ fontSize: 11, color: 'var(--text-3)' }}>
                {teamCompAnalysis.apCount} AP · {teamCompAnalysis.adCount} AD · {teamCompAnalysis.tankCount} Tank
              </span>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {allyRoster.map((p, idx) => {
              const ch = findChampionByName(p.championName) || getChampionById(p.championName);
              const aramUrl = buildPlayAramUrl(p.riotId, region);
              return (
                <div key={`${p.championName}-${idx}`} className={`roster-row ${p.isMe ? 'me' : ''}`}>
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
                      <div style={{ fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span>{ch ? ch.name : p.championName}</span>
                        {p.isMe && <span className="roster-me-tag">TY</span>}
                        {p.isDead && <Skull size={11} color="#f87171" />}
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
                        <div style={{ fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                          <span>{ch ? ch.name : p.championName}</span>
                          {weak?.aramkit && (
                            <span className="roster-ak-tag">{weak.aramkit.tier}</span>
                          )}
                          {p.isDead && <Skull size={11} color="#f87171" />}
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

      {/* COMPACT TOP 4 RECOMMENDED CARDS */}
      <div className="card-surface">
        <div className="section-head" style={{ marginBottom: 10 }}>
          <span className="section-title">
            Najlepsze karty do polowania ({selectedBuild.name})
          </span>
          <button type="button" className="btn btn-xs" onClick={() => onOpenTab('cards')}>
            Wszystkie karty →
          </button>
        </div>
        <div className="aug-grid">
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
    </div>
  );
});

export default GameTab;
