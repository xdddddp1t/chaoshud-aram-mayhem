import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { RefreshCw, ExternalLink, Shield, Users, Sparkles, Award, ChevronDown, ChevronUp, ShieldAlert } from 'lucide-react';
import { rustBridge } from '../bridge';
import { getChampionByKey, getCounterRecommendations } from '../engine/recommender';
import { getProfileIconUrl, getSpellIconUrl, onIconError } from '../utils/ddragon';

const TIER_META = {
  CHALLENGER: { label: 'Challenger', c1: '#38bdf8', c2: '#f59e0b', gem: '#fef08a' },
  GRANDMASTER: { label: 'Grandmaster', c1: '#f43f5e', c2: '#991b1b', gem: '#fda4af' },
  MASTER: { label: 'Master', c1: '#c084fc', c2: '#6b21a8', gem: '#f3e8ff' },
  DIAMOND: { label: 'Diamond', c1: '#60a5fa', c2: '#1d4ed8', gem: '#dbeafe' },
  EMERALD: { label: 'Emerald', c1: '#34d399', c2: '#047857', gem: '#d1fae5' },
  PLATINUM: { label: 'Platinum', c1: '#2dd4bf', c2: '#0f766e', gem: '#ccfbf1' },
  GOLD: { label: 'Gold', c1: '#fbbf24', c2: '#b45309', gem: '#fef3c7' },
  SILVER: { label: 'Silver', c1: '#cbd5e1', c2: '#475569', gem: '#f8fafc' },
  BRONZE: { label: 'Bronze', c1: '#d97706', c2: '#78350f', gem: '#fde68a' },
  IRON: { label: 'Iron', c1: '#71717a', c2: '#27272a', gem: '#d4d4d8' },
  UNRANKED: { label: 'Unranked', c1: '#52525b', c2: '#27272a', gem: '#71717a' }
};

function RankShieldMini({ tier = 'UNRANKED', size = 26 }) {
  const key = String(tier || 'UNRANKED').toUpperCase();
  const meta = TIER_META[key] || TIER_META.UNRANKED;
  const gid = `sc_${key}_${size}`;
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="4" y1="3" x2="32" y2="33" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={meta.c1} />
          <stop offset="100%" stopColor={meta.c2} />
        </linearGradient>
      </defs>
      <path
        d="M18 3L31 9.5V19.5C31 26.8 24.8 31.8 18 34C11.2 31.8 5 26.8 5 19.5V9.5L18 3Z"
        fill={`url(#${gid})`}
        fillOpacity="0.24"
        stroke={`url(#${gid})`}
        strokeWidth="2.2"
      />
      <polygon points="18,11 22.5,18 18,25 13.5,18" fill={meta.gem} />
    </svg>
  );
}

function CircularGauge({ pct = 0, label = '', sub = '', color = '#10b981' }) {
  const clamped = Math.max(0, Math.min(100, Number(pct || 0)));
  const r = 19;
  const circ = 2 * Math.PI * r;
  const offset = circ - (clamped / 100) * circ;
  return (
    <div className="scout-gauge">
      <svg width="48" height="48" viewBox="0 0 48 48">
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="3.5"
        />
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          transform="rotate(-90 24 24)"
        />
        <text
          x="24"
          y="23"
          textAnchor="middle"
          fill="#fafafa"
          fontSize="10.5"
          fontWeight="800"
        >
          {label}
        </text>
        <text
          x="24"
          y="33"
          textAnchor="middle"
          fill="#8c8c9a"
          fontSize="7.5"
          fontWeight="600"
        >
          {sub}
        </text>
      </svg>
    </div>
  );
}

function formatMasteryPts(pts) {
  const n = Number(pts || 0);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(n);
}

function buildPlayAramUrl(riotId, region = 'eune') {
  const raw = String(riotId || '').trim();
  const idx = raw.indexOf('#');
  if (idx <= 0 || idx >= raw.length - 1) return null;
  const g = raw.slice(0, idx).trim();
  const t = raw.slice(idx + 1).trim();
  if (!g || !t) return null;
  return `https://playaram.gg/en/profile/${encodeURIComponent(String(region || 'eune').toLowerCase())}/${encodeURIComponent(g)}%23${encodeURIComponent(t)}`;
}

const DEMO_SCOUT_PLAYERS = [
  {
    puuid: 'd1', summonerId: 1, riotId: 'ChaosCarry#EUNE', summonerName: 'ChaosCarry', profileIconId: 4026,
    summonerLevel: 412, teamId: 100, isAlly: true, isMe: true, championKey: 54, spell1Id: 4, spell2Id: 32,
    soloTier: 'DIAMOND', soloDivision: 'II', soloLp: 68, soloWins: 94, soloLosses: 71,
    flexTier: 'EMERALD', flexDivision: 'I', masteryLevel: 18, masteryPoints: 184000, topMasteryKeys: [54, 103, 99],
    recentGames: 8, recentWins: 6, recentAvgKills: 9.4, recentAvgDeaths: 5.1, recentAvgAssists: 17.8,
    tags: [{ label: 'Weteran postaci', tone: 'good' }, { label: 'Wysokie KDA', tone: 'good' }, { label: 'Seria wygranych', tone: 'good' }]
  },
  {
    puuid: 'd2', summonerId: 2, riotId: 'ArcaneLux#PL', summonerName: 'ArcaneLux', profileIconId: 588,
    summonerLevel: 289, teamId: 100, isAlly: true, isMe: false, championKey: 99, spell1Id: 4, spell2Id: 13,
    soloTier: 'EMERALD', soloDivision: 'I', soloLp: 42, soloWins: 61, soloLosses: 55,
    flexTier: 'UNRANKED', flexDivision: '', masteryLevel: 31, masteryPoints: 342000, topMasteryKeys: [99, 147, 25],
    recentGames: 6, recentWins: 4, recentAvgKills: 11.2, recentAvgDeaths: 4.8, recentAvgAssists: 16.5,
    tags: [{ label: 'OTP / Main', tone: 'good' }, { label: 'Agresywny Carry', tone: 'good' }]
  },
  {
    puuid: 'd3', summonerId: 3, riotId: 'HookMaster#EUNE', summonerName: 'HookMaster', profileIconId: 774,
    summonerLevel: 620, teamId: 100, isAlly: true, isMe: false, championKey: 412, spell1Id: 4, spell2Id: 32,
    soloTier: 'MASTER', soloDivision: 'I', soloLp: 145, soloWins: 112, soloLosses: 88,
    flexTier: 'DIAMOND', flexDivision: 'III', masteryLevel: 44, masteryPoints: 510000, topMasteryKeys: [412, 111, 53],
    recentGames: 7, recentWins: 5, recentAvgKills: 3.8, recentAvgDeaths: 5.4, recentAvgAssists: 23.4,
    tags: [{ label: 'OTP / Main', tone: 'good' }, { label: 'Teamplayer', tone: 'info' }, { label: 'Wysoka ranga', tone: 'info' }]
  },
  {
    puuid: 'd4', summonerId: 4, riotId: 'JinxRocket#777', summonerName: 'JinxRocket', profileIconId: 5367,
    summonerLevel: 154, teamId: 100, isAlly: true, isMe: false, championKey: 222, spell1Id: 4, spell2Id: 7,
    soloTier: 'PLATINUM', soloDivision: 'II', soloLp: 19, soloWins: 38, soloLosses: 41,
    flexTier: 'UNRANKED', flexDivision: '', masteryLevel: 7, masteryPoints: 46000, topMasteryKeys: [222, 51, 145],
    recentGames: 5, recentWins: 2, recentAvgKills: 10.6, recentAvgDeaths: 8.9, recentAvgAssists: 10.2,
    tags: [{ label: 'Agresywny Carry', tone: 'good' }]
  },
  {
    puuid: 'd5', summonerId: 5, riotId: 'FrostBraum#EUNE', summonerName: 'FrostBraum', profileIconId: 682,
    summonerLevel: 95, teamId: 100, isAlly: true, isMe: false, championKey: 201, spell1Id: 4, spell2Id: 32,
    soloTier: 'GOLD', soloDivision: 'I', soloLp: 80, soloWins: 24, soloLosses: 22,
    flexTier: 'UNRANKED', flexDivision: '', masteryLevel: 2, masteryPoints: 1800, topMasteryKeys: [89, 12, 201],
    recentGames: 4, recentWins: 1, recentAvgKills: 2.1, recentAvgDeaths: 9.8, recentAvgAssists: 14.0,
    tags: [{ label: 'Nowy na postaci', tone: 'warn' }, { label: 'Rozgrzewka', tone: 'warn' }]
  },
  {
    puuid: 'e1', summonerId: 6, riotId: 'VoidBurn#EUNE', summonerName: 'VoidBurn', profileIconId: 3587,
    summonerLevel: 540, teamId: 200, isAlly: false, isMe: false, championKey: 90, spell1Id: 4, spell2Id: 13,
    soloTier: 'DIAMOND', soloDivision: 'I', soloLp: 91, soloWins: 130, soloLosses: 92,
    flexTier: 'DIAMOND', flexDivision: 'II', masteryLevel: 29, masteryPoints: 290000, topMasteryKeys: [90, 63, 134],
    recentGames: 8, recentWins: 6, recentAvgKills: 9.1, recentAvgDeaths: 4.5, recentAvgAssists: 15.2,
    tags: [{ label: 'OTP / Main', tone: 'good' }, { label: 'Mocny Winrate', tone: 'good' }, { label: 'Wysoka ranga', tone: 'info' }]
  },
  {
    puuid: 'e2', summonerId: 7, riotId: 'ShadowZed#99', summonerName: 'ShadowZed', profileIconId: 4401,
    summonerLevel: 310, teamId: 200, isAlly: false, isMe: false, championKey: 238, spell1Id: 4, spell2Id: 32,
    soloTier: 'EMERALD', soloDivision: 'II', soloLp: 55, soloWins: 77, soloLosses: 74,
    flexTier: 'UNRANKED', flexDivision: '', masteryLevel: 22, masteryPoints: 215000, topMasteryKeys: [238, 157, 777],
    recentGames: 7, recentWins: 4, recentAvgKills: 13.4, recentAvgDeaths: 9.9, recentAvgAssists: 7.4,
    tags: [{ label: 'Weteran postaci', tone: 'good' }, { label: 'Agresywny Carry', tone: 'good' }, { label: 'Często ginie', tone: 'bad' }]
  },
  {
    puuid: 'e3', summonerId: 8, riotId: 'HealBot#EUNE', summonerName: 'HealBot', profileIconId: 3156,
    summonerLevel: 218, teamId: 200, isAlly: false, isMe: false, championKey: 16, spell1Id: 4, spell2Id: 13,
    soloTier: 'PLATINUM', soloDivision: 'I', soloLp: 73, soloWins: 49, soloLosses: 38,
    flexTier: 'GOLD', flexDivision: 'I', masteryLevel: 14, masteryPoints: 112000, topMasteryKeys: [16, 37, 267],
    recentGames: 5, recentWins: 4, recentAvgKills: 1.8, recentAvgDeaths: 3.4, recentAvgAssists: 26.2,
    tags: [{ label: 'Weteran postaci', tone: 'good' }, { label: 'Wysokie KDA', tone: 'good' }, { label: 'Teamplayer', tone: 'info' }]
  },
  {
    puuid: 'e4', summonerId: 9, riotId: 'MundoGoes#EUNE', summonerName: 'MundoGoes', profileIconId: 4512,
    summonerLevel: 180, teamId: 200, isAlly: false, isMe: false, championKey: 36, spell1Id: 4, spell2Id: 32,
    soloTier: 'GOLD', soloDivision: 'II', soloLp: 30, soloWins: 31, soloLosses: 34,
    flexTier: 'UNRANKED', flexDivision: '', masteryLevel: 6, masteryPoints: 38000, topMasteryKeys: [36, 14, 86],
    recentGames: 0, recentWins: 0, recentAvgKills: 0, recentAvgDeaths: 0, recentAvgAssists: 0,
    tags: []
  },
  {
    puuid: 'e5', summonerId: 10, riotId: 'SnipeCait#PL', summonerName: 'SnipeCait', profileIconId: 4901,
    summonerLevel: 41, teamId: 200, isAlly: false, isMe: false, championKey: 51, spell1Id: 4, spell2Id: 7,
    soloTier: 'UNRANKED', soloDivision: '', soloLp: 0, soloWins: 0, soloLosses: 0,
    flexTier: 'UNRANKED', flexDivision: '', masteryLevel: 1, masteryPoints: 900, topMasteryKeys: [51],
    recentGames: 4, recentWins: 1, recentAvgKills: 6.2, recentAvgDeaths: 10.1, recentAvgAssists: 8.5,
    tags: [{ label: 'Nowy na postaci', tone: 'warn' }, { label: 'Niski poziom', tone: 'warn' }, { label: 'Często ginie', tone: 'bad' }]
  }
];

function ScoutCard({ player, region, onInspectChampion }) {
  const [expanded, setExpanded] = useState(false);
  const champ = player.championKey > 0 ? getChampionByKey(player.championKey) : null;
  const tierKey = String(player.soloTier || 'UNRANKED').toUpperCase();
  const tierMeta = TIER_META[tierKey] || TIER_META.UNRANKED;
  const soloTotal = (player.soloWins || 0) + (player.soloLosses || 0);
  // Hide WR under 5 games so 0% WR never misleads on tiny samples!
  const hasRealSoloWr = (player.soloLosses || 0) > 0 && soloTotal >= 5;
  const soloWr = hasRealSoloWr ? Math.round((player.soloWins / soloTotal) * 100) : null;
  const recentWr =
    (player.recentGames || 0) >= 5 ? Math.round((player.recentWins / player.recentGames) * 100) : null;
  const wrColor = (v) => (v == null ? '#71717a' : v >= 55 ? '#10b981' : v >= 48 ? '#38bdf8' : '#f43f5e');
  const playUrl = buildPlayAramUrl(player.riotId, region);
  const s1Url = player.spell1Id > 0 ? getSpellIconUrl(player.spell1Id) : null;
  const s2Url = player.spell2Id > 0 ? getSpellIconUrl(player.spell2Id) : null;
  const primaryTag = player.tags && player.tags.length > 0 ? player.tags[0] : null;

  return (
    <div
      className={`scout-card scout-card-compact ${player.isAlly ? 'ally' : 'enemy'} ${player.isMe ? 'me' : ''} ${expanded ? 'is-open' : ''}`}
      onClick={() => setExpanded((v) => !v)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setExpanded((v) => !v);
        }
      }}
      title="Kliknij, aby rozwinąć KDA i tagi"
    >
      {/* COMPACT ALWAYS-VISIBLE SUMMARY: Portrait + Name + Rank + Verdict Tag */}
      <div className="scout-compact-head">
        <div
          className="scout-compact-champ"
          onClick={(e) => {
            if (champ && onInspectChampion) {
              e.stopPropagation();
              onInspectChampion(champ);
            }
          }}
          title={champ ? `Podgląd builda: ${champ.name}` : undefined}
        >
          {champ ? (
            <img
              src={champ.icon}
              alt={champ.name}
              loading="lazy"
              onError={onIconError}
              className="scout-champ-img"
            />
          ) : (
            <div className="scout-champ-img scout-champ-placeholder">?</div>
          )}
        </div>

        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="scout-name-row">
            <span className="scout-name" title={player.riotId}>
              {player.summonerName}
            </span>
            {player.isMe && <span className="scout-me-pill">TY</span>}
          </div>
          <div className="scout-compact-sub">
            <RankShieldMini tier={tierKey} size={15} />
            <span style={{ color: tierMeta.c1, fontWeight: 700 }}>
              {tierKey === 'UNRANKED'
                ? 'Unranked'
                : `${tierMeta.label}${player.soloDivision ? ` ${player.soloDivision}` : ''}`}
            </span>
            {soloWr != null && <span style={{ color: 'var(--text-3)' }}>· {soloWr}%</span>}
          </div>
        </div>

        <span className="scout-expand-chevron" aria-hidden="true">
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </span>
      </div>

      {/* MAX 1 COLORED VERDICT BADGE UPFRONT */}
      <div className="scout-verdict-row">
        <span className="scout-champ-label">{champ?.name || 'Wybieranie...'}</span>
        {primaryTag && (
          <span className={`scout-tag ${primaryTag.tone || 'info'}`}>{primaryTag.label}</span>
        )}
      </div>

      {/* DETAILS (KDA, WR GAUGES, MASTERY, SPELLS, ALL TAGS) ON CLICK */}
      {expanded && (
        <div className="scout-details-drawer" onClick={(e) => e.stopPropagation()}>
          <div className="scout-details-meta">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {(s1Url || s2Url) && (
                <div className="scout-spells-col">
                  {s1Url && <img src={s1Url} alt="" loading="lazy" onError={onIconError} />}
                  {s2Url && <img src={s2Url} alt="" loading="lazy" onError={onIconError} />}
                </div>
              )}
              <span className="scout-mastery-line">
                {player.masteryLevel > 0
                  ? `M${player.masteryLevel} · ${formatMasteryPts(player.masteryPoints)}`
                  : 'Maestria —'}
              </span>
            </div>
            {playUrl && (
              <a
                href={playUrl}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => {
                  e.preventDefault();
                  rustBridge.openExternalUrl(playUrl);
                }}
                className="scout-ext-link"
                title={`Otwórz ${player.riotId} na playaram.gg`}
              >
                playaram <ExternalLink size={11} />
              </a>
            )}
          </div>

          <div className="scout-gauges-row">
            <CircularGauge
              pct={recentWr ?? 0}
              label={recentWr != null ? `${recentWr}%` : '—'}
              sub={(player.recentGames || 0) >= 5 ? `${player.recentGames} ARAM` : 'ARAM'}
              color={wrColor(recentWr)}
            />
            <CircularGauge
              pct={soloWr != null ? soloWr : 0}
              label={soloWr != null ? `${soloWr}%` : '—'}
              sub={hasRealSoloWr ? `${soloTotal} gier` : 'Ranked'}
              color={wrColor(soloWr)}
            />
            <div className="scout-kda-mini">
              <div className="scout-kda-vals">
                {player.recentGames > 0 ? (
                  <>
                    <span style={{ color: '#34d399' }}>{player.recentAvgKills}</span>
                    <span>/</span>
                    <span style={{ color: '#fb7185' }}>{player.recentAvgDeaths}</span>
                    <span>/</span>
                    <span style={{ color: '#fbbf24' }}>{player.recentAvgAssists}</span>
                  </>
                ) : (
                  <span style={{ color: 'var(--text-3)' }}>Brak KDA</span>
                )}
              </div>
              {Array.isArray(player.topMasteryKeys) && player.topMasteryKeys.length > 0 && (
                <div className="scout-top-champs">
                  {player.topMasteryKeys.slice(0, 3).map((ck) => {
                    const c = getChampionByKey(ck);
                    return c ? (
                      <img
                        key={ck}
                        src={c.icon}
                        alt={c.name}
                        loading="lazy"
                        onError={onIconError}
                        title={`Top maestria: ${c.name}`}
                      />
                    ) : null;
                  })}
                </div>
              )}
            </div>
          </div>

          {player.tags && player.tags.length > 1 && (
            <div className="scout-tags-row">
              {player.tags.slice(1).map((t, i) => (
                <span key={i} className={`scout-tag ${t.tone || 'info'}`}>
                  {t.label}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ScoutingPanel({
  leagueStatus,
  selectedBuild = null,
  languageMode = 'pl_en',
  region = 'eune',
  developerMode = false,
  embedded = false,
  onInspectChampion
}) {
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [lastFetchedGameKey, setLastFetchedGameKey] = useState('');

  const phase = leagueStatus?.phase || 'offline';
  const canScoutLive = ['champ_select', 'game_start', 'loading', 'in_game', 'reconnect'].includes(
    phase
  );
  const activeGameKey = `${phase}_${leagueStatus?.gameId || 0}_${(leagueStatus?.liveRoster || []).length}_${(leagueStatus?.allyChampionKeys || []).join(',')}`;

  const runScout = useCallback(async () => {
    if (!rustBridge.isDesktop) return;
    setLoading(true);
    try {
      const res = await rustBridge.fetchMatchScouting();
      setPayload(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!rustBridge.isDesktop || !canScoutLive) return;
    if (lastFetchedGameKey === activeGameKey) return;
    setLastFetchedGameKey(activeGameKey);
    runScout();
  }, [canScoutLive, activeGameKey, lastFetchedGameKey, runScout]);

  // Clear stale Scouting payload as soon as match ends or LoL client disconnects/restarts
  useEffect(() => {
    if (demoMode) return;
    if (!leagueStatus?.connected || !canScoutLive) {
      setPayload(null);
      setLastFetchedGameKey('');
    }
  }, [leagueStatus?.connected, canScoutLive, demoMode]);

  const players = demoMode
    ? DEMO_SCOUT_PLAYERS
    : Array.isArray(payload?.players)
    ? payload.players
    : [];

  const allies = players.filter((p) => p.isAlly);
  const enemies = players.filter((p) => !p.isAlly);

  // Automatic Counter Verdict from enemy team composition (upfront!)
  const { counters, counterItems } = useMemo(() => {
    const enemyChampIds = enemies
      .map((p) => getChampionByKey(p.championKey)?.id)
      .filter(Boolean);
    if (enemyChampIds.length === 0) return { counters: [], counterItems: [] };
    const recs = getCounterRecommendations(enemyChampIds, selectedBuild);
    const seen = new Set();
    const flat = [];
    for (const r of recs) {
      for (const it of r.items || []) {
        if (!seen.has(it.key)) {
          seen.add(it.key);
          flat.push(it);
          if (flat.length >= 4) break;
        }
      }
      if (flat.length >= 4) break;
    }
    return { counters: recs, counterItems: flat };
  }, [enemies, selectedBuild]);

  const topVerdict = counters[0] || null;

  return (
    <div className="tab-view-enter" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="card-surface" style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Users size={16} style={{ color: 'var(--cyan)' }} />
            <span style={{ fontSize: 14, fontWeight: 750 }}>Skauting 5v5 i Kontry</span>
            {players.length > 0 && (
              <span style={{ fontSize: 12, color: 'var(--text-3)' }}>
                Kliknij kartę gracza po KDA i tagi
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {developerMode && (
              <button
                type="button"
                className={`pill-btn ${demoMode ? 'active' : ''}`}
                onClick={() => setDemoMode((v) => !v)}
              >
                <Sparkles size={12} style={{ marginRight: 4 }} />
                {demoMode ? 'Ukryj Demo' : 'Demo 5v5'}
              </button>
            )}
            <button
              type="button"
              className="btn btn-xs btn-cyan"
              onClick={runScout}
              disabled={loading || !canScoutLive}
            >
              <RefreshCw size={12} className={loading ? 'spin-icon' : ''} />
              {loading ? 'Skan...' : 'Odśwież'}
            </button>
            {embedded && (
              <button
                type="button"
                className="btn btn-xs"
                onClick={() => setCollapsed((v) => !v)}
                title={collapsed ? 'Rozwiń skauting' : 'Zwiń skauting'}
              >
                {collapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
              </button>
            )}
          </div>
        </div>

        {/* VERDICT & COUNTERS ALWAYS UPFRONT */}
        {(topVerdict || counterItems.length > 0) && (
          <div className="scout-verdict-strip">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flexWrap: 'wrap' }}>
              <ShieldAlert size={15} color="#fb7185" style={{ flexShrink: 0 }} />
              <span className="scout-verdict-title">
                {topVerdict ? topVerdict.title : 'Rekomendowane kontry'}
              </span>
              {counters.slice(1, 3).map((c, idx) => (
                <span key={idx} className="scout-verdict-sub">
                  · {c.title}
                </span>
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              {counterItems.map((it) => {
                const iname = languageMode === 'en_only' ? it.name : it.namePl || it.name;
                return (
                  <div key={it.key} className="item-chip-compact" title={`${iname} (${it.gold}g)`}>
                    <img src={it.icon} alt={iname} loading="lazy" onError={onIconError} />
                    <span>{iname}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {!collapsed && (
        players.length === 0 ? (
          !embedded && (
            <div className="card-surface" style={{ textAlign: 'center', padding: '28px 20px' }}>
              <Shield size={24} style={{ color: 'var(--text-3)', marginBottom: 8 }} />
              <div style={{ fontSize: 13.5, fontWeight: 700 }}>
                {loading
                  ? 'Pobieranie danych 5v5 z klienta LoL...'
                  : 'Skauting 5v5 uruchomi się automatycznie podczas ładowania i gry'}
              </div>
            </div>
          )
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {enemies.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div className="scout-team-label enemy">
                  <Shield size={13} /> PRZECIWNICY ({enemies.length})
                </div>
                <div className="scout-grid-5">
                  {enemies.map((p) => (
                    <ScoutCard
                      key={p.puuid || p.summonerId}
                      player={p}
                      region={region}
                      onInspectChampion={onInspectChampion}
                    />
                  ))}
                </div>
              </div>
            )}

            {allies.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div className="scout-team-label ally">
                  <Award size={13} /> TWOJA DRUŻYNA ({allies.length})
                </div>
                <div className="scout-grid-5">
                  {allies.map((p) => (
                    <ScoutCard
                      key={p.puuid || p.summonerId}
                      player={p}
                      region={region}
                      onInspectChampion={onInspectChampion}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )
      )}
    </div>
  );
}

export default React.memo(ScoutingPanel);
