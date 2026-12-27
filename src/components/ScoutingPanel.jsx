import React, { useState, useEffect, useCallback } from 'react';
import { RefreshCw, ExternalLink, Shield, Users, Sparkles, Award } from 'lucide-react';
import { rustBridge } from '../bridge';
import { getChampionByKey } from '../engine/recommender';
import { getProfileIconUrl, getSpellIconUrl } from '../utils/ddragon';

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
  const champ = player.championKey > 0 ? getChampionByKey(player.championKey) : null;
  const tierKey = String(player.soloTier || 'UNRANKED').toUpperCase();
  const tierMeta = TIER_META[tierKey] || TIER_META.UNRANKED;
  const soloTotal = (player.soloWins || 0) + (player.soloLosses || 0);
  // Riot LCU omits `losses` (returns 0) for non-local accounts — NEVER render a fake 100% WR!
  const hasRealSoloWr = (player.soloLosses || 0) > 0 && soloTotal > 0;
  const soloWr = hasRealSoloWr ? Math.round((player.soloWins / soloTotal) * 100) : null;
  const recentWr =
    player.recentGames > 0 ? Math.round((player.recentWins / player.recentGames) * 100) : null;
  const wrColor = (v) => (v == null ? '#71717a' : v >= 55 ? '#10b981' : v >= 48 ? '#38bdf8' : '#f43f5e');
  const playUrl = buildPlayAramUrl(player.riotId, region);
  const s1Url = player.spell1Id > 0 ? getSpellIconUrl(player.spell1Id) : null;
  const s2Url = player.spell2Id > 0 ? getSpellIconUrl(player.spell2Id) : null;

  return (
    <div className={`scout-card ${player.isAlly ? 'ally' : 'enemy'} ${player.isMe ? 'me' : ''}`}>
      {/* Header: Icon + Riot ID + Level */}
      <div className="scout-card-head">
        <img
          src={getProfileIconUrl(player.profileIconId)}
          alt={player.summonerName}
          className="scout-ava"
        />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="scout-name-row">
            <span className="scout-name" title={player.riotId}>
              {player.summonerName}
            </span>
            {player.isMe && <span className="scout-me-pill">TY</span>}
          </div>
          <div className="scout-lvl">
            {player.summonerLevel > 0 ? `Poz. ${player.summonerLevel}` : 'LCU'}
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
                <ExternalLink size={10} />
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Mid row: Champion + Spells + Mastery | Ranked Emblem + LP */}
      <div className="scout-mid-grid">
        <div
          className="scout-champ-box"
          onClick={() => champ && onInspectChampion && onInspectChampion(champ)}
          title={champ ? `Kliknij, aby zobaczyć buildy dla ${champ.name}` : undefined}
          style={{ cursor: champ && onInspectChampion ? 'pointer' : 'default' }}
        >
          {champ ? (
            <img src={champ.icon} alt={champ.name} className="scout-champ-img" />
          ) : (
            <div className="scout-champ-img scout-champ-placeholder">?</div>
          )}
          {(s1Url || s2Url) && (
            <div className="scout-spells-col">
              {s1Url && <img src={s1Url} alt="" />}
              {s2Url && <img src={s2Url} alt="" />}
            </div>
          )}
          <div style={{ minWidth: 0 }}>
            <div className="scout-champ-name">{champ?.name || 'Wybieranie...'}</div>
            <div className="scout-mastery-line">
              {player.masteryLevel > 0
                ? `M${player.masteryLevel} · ${formatMasteryPts(player.masteryPoints)}`
                : 'Poziom M —'}
            </div>
          </div>
        </div>

        <div className="scout-rank-box">
          <RankShieldMini tier={tierKey} size={24} />
          <div style={{ minWidth: 0 }}>
            <div className="scout-rank-title" style={{ color: tierMeta.c1 }}>
              {tierKey === 'UNRANKED'
                ? 'Unranked'
                : `${tierMeta.label}${player.soloDivision ? ` ${player.soloDivision}` : ''}`}
            </div>
            <div className="scout-rank-sub">
              {tierKey !== 'UNRANKED'
                ? `${player.soloLp} LP${soloWr != null ? ` · ${soloWr}%` : ''}`
                : player.flexTier && player.flexTier !== 'UNRANKED'
                ? `Flex: ${player.flexTier}`
                : 'Solo/Duo'}
            </div>
          </div>
        </div>
      </div>

      {/* Gauges row: Recent ARAM WR + Ranked WR / Top Mastery */}
      <div className="scout-gauges-row">
        <CircularGauge
          pct={recentWr ?? 0}
          label={recentWr != null ? `${recentWr}%` : '—'}
          sub={player.recentGames > 0 ? `${player.recentGames} ARAM` : 'ARAM'}
          color={wrColor(recentWr)}
        />
        <CircularGauge
          pct={soloWr != null ? soloWr : player.soloWins > 0 ? 55 : 0}
          label={soloWr != null ? `${soloWr}%` : player.soloWins > 0 ? `${player.soloWins}W` : '—'}
          sub={hasRealSoloWr ? `${soloTotal} gier` : player.soloWins > 0 ? 'Wygrane' : 'Ranked'}
          color={soloWr != null ? wrColor(soloWr) : player.soloWins > 0 ? '#38bdf8' : '#71717a'}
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
                  <img key={ck} src={c.icon} alt={c.name} title={`Top maestria: ${c.name}`} />
                ) : null;
              })}
            </div>
          )}
        </div>
      </div>

      {/* ARAM Behavioral Tags */}
      <div className="scout-tags-row">
        {player.tags && player.tags.length > 0 ? (
          player.tags.map((t, i) => (
            <span key={i} className={`scout-tag ${t.tone || 'info'}`}>
              {t.label}
            </span>
          ))
        ) : (
          <span className="scout-tag muted">Lokalny LCU</span>
        )}
      </div>
    </div>
  );
}

function ScoutingPanel({
  leagueStatus,
  region = 'eune',
  developerMode = false,
  onInspectChampion
}) {
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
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

  // Auto-run scouting ONCE per match/loading screen when entering Champ Select / Loading / In-Game
  useEffect(() => {
    if (!rustBridge.isDesktop || !canScoutLive) return;
    if (lastFetchedGameKey === activeGameKey) return;
    setLastFetchedGameKey(activeGameKey);
    runScout();
  }, [canScoutLive, activeGameKey, lastFetchedGameKey, runScout]);

  const players = demoMode
    ? DEMO_SCOUT_PLAYERS
    : Array.isArray(payload?.players)
    ? payload.players
    : [];

  const allies = players.filter((p) => p.isAlly);
  const enemies = players.filter((p) => !p.isAlly);

  return (
    <div className="tab-view-enter" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card-surface" style={{ padding: '14px 18px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Users size={16} style={{ color: 'var(--cyan)' }} />
            <div>
              <div style={{ fontSize: 14, fontWeight: 700 }}>
                Skauting 5v5 · ARAM: Mayhem
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-3)' }}>
                Ranga Solo/Duo, maestria postaci i tagi ARAM pobierane 100% lokalnie z LCU (zero zewnętrznych serwerów).
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {developerMode && (
              <button
                type="button"
                className={`pill-btn ${demoMode ? 'active' : ''}`}
                onClick={() => setDemoMode((v) => !v)}
              >
                <Sparkles size={12} style={{ marginRight: 5 }} />
                {demoMode ? 'Ukryj Demo 5v5' : 'Podgląd Demo (Dev)'}
              </button>
            )}
            <button
              type="button"
              className="btn btn-xs btn-cyan"
              onClick={runScout}
              disabled={loading || !canScoutLive}
            >
              <RefreshCw size={12} className={loading ? 'spin-icon' : ''} />
              {loading ? 'Skanowanie...' : 'Odśwież skauting'}
            </button>
          </div>
        </div>
      </div>

      {players.length === 0 ? (
        <div className="card-surface" style={{ textAlign: 'center', padding: '38px 20px' }}>
          <Shield size={28} style={{ color: 'var(--text-3)', marginBottom: 10 }} />
          <div style={{ fontSize: 14.5, fontWeight: 700, marginBottom: 6 }}>
            {loading
              ? 'Pobieranie rang i maestrii z klienta LoL...'
              : 'Skauting 5v5 uruchomi się automatycznie w Wyborze Bohatera i podczas ładowania meczu'}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-3)', maxWidth: 480, margin: '0 auto' }}>
            ChaosHub odpytuje wyłącznie Twój lokalny klient League of Legends (LCU) raz na mecz — zero obciążenia CPU i zero przesyłania danych.
          </div>
        </div>
      ) : (
        <>
          {allies.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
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

          {enemies.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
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
        </>
      )}
    </div>
  );
}

export default React.memo(ScoutingPanel);
