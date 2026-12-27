import React, { useMemo, useState } from 'react';
import {
  Trophy,
  Clock,
  Trash2,
  RotateCcw,
  BookmarkPlus,
  Sparkles,
  Play,
  Brain,
  RefreshCw,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Camera
} from 'lucide-react';
import {
  ALL_AUGMENTS,
  getChampionById,
  getItemByNumericId
} from '../engine/recommender';
import { formatDuration } from '../engine/matchHelpers';
import { getItemIconUrl } from '../utils/ddragon';
import { copyMatchSummaryCardPng } from '../utils/matchSummaryPng';
import { rustBridge } from '../bridge';
import PostGameEogBoard from './PostGameEogBoard';

const AUG_BY_ID = Object.fromEntries(ALL_AUGMENTS.map((a) => [a.id, a]));

export default function MatchHistoryTab({
  history = [],
  personalProfile = null,
  learningEnabled = true,
  summonerInfo = { riotId: '', region: 'eune' },
  syncingHistory = false,
  onSyncLcuHistory,
  onToggleLearning,
  onDeleteEntry,
  onClearHistory,
  onLoadRun,
  onSaveCurrentSnapshot,
  champion,
  selectedBuild,
  pickedAugmentIds = [],
  languageMode = 'pl_dual',
  onToast
}) {
  const [filterChamp, setFilterChamp] = useState('ALL');
  const [expandedEogId, setExpandedEogId] = useState(null);

  const stats = useMemo(() => {
    const total = history.length;
    const withResult = history.filter((h) => h.result === 'Win' || h.result === 'Lose');
    const wins = withResult.filter((h) => h.result === 'Win').length;
    const winrate = withResult.length > 0 ? Math.round((wins / withResult.length) * 100) : null;

    let k = 0;
    let d = 0;
    let a = 0;
    const champCounts = {};
    const augStats = {};

    for (const h of history) {
      k += Number(h.kills || 0);
      d += Number(h.deaths || 0);
      a += Number(h.assists || 0);
      if (h.championId) champCounts[h.championId] = (champCounts[h.championId] || 0) + 1;
      for (const aid of h.pickedAugmentIds || []) {
        if (!augStats[aid]) augStats[aid] = { count: 0, wins: 0 };
        augStats[aid].count++;
        if (h.result === 'Win') augStats[aid].wins++;
      }
    }

    const avgKda = total > 0 ? ((k + a) / Math.max(1, d)).toFixed(2) : '—';
    const topChampId = Object.entries(champCounts).sort((x, y) => y[1] - x[1])[0]?.[0] || null;
    const topAugs = Object.entries(augStats)
      .sort((x, y) => y[1].count - x[1].count || y[1].wins - x[1].wins)
      .slice(0, 6)
      .map(([aid, st]) => ({ aug: AUG_BY_ID[aid], ...st }))
      .filter((x) => x.aug);

    return { total, wins, withResultCount: withResult.length, winrate, avgKda, topChampId, topAugs };
  }, [history]);

  const uniqueChamps = useMemo(() => {
    const ids = Array.from(new Set(history.map((h) => h.championId).filter(Boolean)));
    return ids.map((id) => getChampionById(id)).filter(Boolean);
  }, [history]);

  const filtered = useMemo(() => {
    if (filterChamp === 'ALL') return history;
    return history.filter((h) => h.championId === filterChamp);
  }, [history, filterChamp]);

  const topChamp = stats.topChampId ? getChampionById(stats.topChampId) : null;

  return (
    <div className="tab-view-enter" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* HEADER */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10
        }}
      >
        <div>
          <h1 className="vodka-page-title">
            Historia i Uczenie Stylu <span className="vodka-page-sub">· ARAM: Mayhem</span>
          </h1>
          <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>
            Aplikacja analizuje Twoje zagrane mecze, wybrane buildy, przedmioty i karty — i automatycznie dostosowuje rekomendacje.
          </div>
        </div>

        <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
          {onSyncLcuHistory && (
            <button
              type="button"
              className="btn btn-cyan"
              disabled={syncingHistory}
              onClick={() => onSyncLcuHistory(false)}
              title="Pobierz ostatnie 20 meczów ARAM / Mayhem bezpośrednio z klienta League of Legends"
            >
              <RefreshCw size={13} className={syncingHistory ? 'spin-ico' : ''} />
              {syncingHistory ? 'Synchronizacja...' : 'Synchronizuj z LoL'}
            </button>
          )}
          {summonerInfo?.riotId ? (
            <button
              type="button"
              className="btn"
              onClick={() =>
                rustBridge.openExternalUrl(
                  `https://playaram.gg/en/profile/${summonerInfo?.region || 'eune'}/${encodeURIComponent(
                    summonerInfo.riotId
                  )}`
                )
              }
              title={`Otwórz profil ${summonerInfo.riotId} na playaram.gg`}
            >
              <ExternalLink size={13} /> playaram.gg ({summonerInfo.riotId})
            </button>
          ) : (
            <button
              type="button"
              className="btn"
              onClick={() => rustBridge.openExternalUrl('https://playaram.gg/')}
              title="Otwórz playaram.gg"
            >
              <ExternalLink size={13} /> playaram.gg
            </button>
          )}
          {onToggleLearning && (
            <button
              type="button"
              className={`btn ${learningEnabled ? 'btn-cyan' : ''}`}
              onClick={() => onToggleLearning(!learningEnabled)}
            >
              <Brain size={13} /> Uczenie: {learningEnabled ? 'Włączone' : 'Wyłączone'}
            </button>
          )}
          <button
            type="button"
            className="btn"
            onClick={onSaveCurrentSnapshot}
            title={`Zapisz aktualny zestaw (${champion.name} · ${selectedBuild.name} · ${pickedAugmentIds.length} kart)`}
          >
            <BookmarkPlus size={13} /> Zapisz obecny run
          </button>
          {history.length > 0 && (
            <button type="button" className="btn btn-danger" onClick={onClearHistory}>
              <RotateCcw size={13} /> Wyczyść
            </button>
          )}
        </div>
      </div>

      {/* KPI STRIP */}
      <div className="history-kpi-grid">
        <div className="history-kpi-card">
          <span className="history-kpi-label">Przeanalizowane mecze</span>
          <span className="history-kpi-val">{stats.total}</span>
        </div>
        <div className="history-kpi-card">
          <span className="history-kpi-label">Winrate</span>
          <span
            className="history-kpi-val"
            style={{
              color:
                stats.winrate == null
                  ? 'var(--text-2)'
                  : stats.winrate >= 50
                  ? '#34d399'
                  : '#f87171'
            }}
          >
            {stats.winrate != null ? `${stats.winrate}%` : '—'}
          </span>
          {stats.withResultCount > 0 && (
            <span className="history-kpi-sub">
              {stats.wins}W / {stats.withResultCount - stats.wins}L
            </span>
          )}
        </div>
        <div className="history-kpi-card">
          <span className="history-kpi-label">Dominujący styl</span>
          <span style={{ fontSize: 14, fontWeight: 700, marginTop: 3 }}>
            {personalProfile?.dominantStyle ? personalProfile.dominantStyle.label : '—'}
          </span>
          {personalProfile?.dominantStyle && (
            <span className="history-kpi-sub">{personalProfile.dominantStyle.pct}% Twoich gier</span>
          )}
        </div>
        <div className="history-kpi-card">
          <span className="history-kpi-label">Najczęstsza postać</span>
          {topChamp ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginTop: 2 }}>
              <img
                src={topChamp.icon}
                alt={topChamp.name}
                style={{ width: 22, height: 22, borderRadius: 5 }}
              />
              <span style={{ fontSize: 15, fontWeight: 700 }}>{topChamp.name}</span>
              <span style={{ fontSize: 11, color: 'var(--text-3)' }}>KDA {stats.avgKda}</span>
            </div>
          ) : (
            <span className="history-kpi-val">—</span>
          )}
        </div>
      </div>

      {/* LEARNED MATCHUP STATS & PERSONAL COACHING INSIGHTS */}
      {personalProfile &&
        ((personalProfile.matchupStats && personalProfile.matchupStats.length > 0) ||
          (personalProfile.insights && personalProfile.insights.length > 0)) && (
          <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="section-head" style={{ marginBottom: 0 }}>
              <span className="section-title">
                <Brain size={14} color="var(--cyan)" />
                Wnioski i skuteczność przeciwko kompozycjom wroga
              </span>
            </div>

            {personalProfile.matchupStats && personalProfile.matchupStats.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {personalProfile.matchupStats.map((ms) => (
                  <div
                    key={ms.key}
                    style={{
                      padding: '6px 10px',
                      borderRadius: 8,
                      background: 'var(--bg-2)',
                      border: '1px solid var(--border-1)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: 11.5
                    }}
                  >
                    <span style={{ color: 'var(--text-2)' }}>{ms.label}:</span>
                    <strong style={{ color: ms.winrate >= 50 ? '#34d399' : '#f87171' }}>
                      {ms.winrate}% WR
                    </strong>
                    <span style={{ fontSize: 10.5, color: 'var(--text-3)' }}>
                      ({ms.wins}W/{ms.games - ms.wins}L)
                    </span>
                  </div>
                ))}
              </div>
            )}

            {personalProfile.insights && personalProfile.insights.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {personalProfile.insights.map((tip, i) => (
                  <div key={i} style={{ fontSize: 12, color: 'var(--text-2)', lineHeight: 1.45 }}>
                    • {tip}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

      {/* LEARNED PER-CHAMPION PROFILE BREAKDOWN */}
      {personalProfile && personalProfile.topChampions && personalProfile.topChampions.length > 0 && (
        <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="section-head" style={{ marginBottom: 0 }}>
            <span className="section-title">
              <Brain size={14} color="var(--cyan)" />
              Wyuczone buildy i itemy na Twoich postaciach
            </span>
            <span style={{ fontSize: 11, color: 'var(--text-3)' }}>
              Automatycznie preferowane przy wyborze tych bohaterów
            </span>
          </div>

          <div className="learned-champs-grid">
            {personalProfile.topChampions.map((entry) => (
              <div key={entry.championId} className="learned-champ-box">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <img
                      src={entry.champ.icon}
                      alt=""
                      style={{ width: 30, height: 30, borderRadius: 7 }}
                    />
                    <div>
                      <div style={{ fontSize: 12.5, fontWeight: 700 }}>{entry.champ.name}</div>
                      <div style={{ fontSize: 10.5, color: 'var(--text-3)' }}>
                        {entry.games}G · KDA {entry.avgKda}
                        {entry.winrate != null ? ` · ${entry.winrate}% WR` : ''}
                      </div>
                    </div>
                  </div>
                  {entry.preferredBuild && (
                    <span className="learned-pill">★ {entry.preferredBuild.buildName}</span>
                  )}
                </div>

                {entry.topItems && entry.topItems.length > 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', marginTop: 6 }}>
                    <span style={{ fontSize: 10, color: 'var(--text-3)' }}>Twoje itemy:</span>
                    {entry.topItems.slice(0, 5).map((ti) => {
                      const it = getItemByNumericId(ti.itemId);
                      const ico = getItemIconUrl(ti.itemId, it?.icon || null);
                      const lbl = it
                        ? languageMode === 'en_only'
                          ? it.name
                          : it.namePl || it.name
                        : `#${ti.itemId}`;
                      return (
                        <img
                          key={ti.itemId}
                          src={ico}
                          alt=""
                          title={`${lbl} (${ti.games}x)`}
                          style={{ width: 20, height: 20, borderRadius: 4, border: '1px solid var(--border-2)' }}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* BEST PERFORMING AUGMENTS */}
      {stats.topAugs.length > 0 && (
        <div className="card-surface" style={{ padding: '10px 14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 600,
                color: 'var(--text-2)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5
              }}
            >
              <Sparkles size={13} color="var(--cyan)" />
              Twoje najczęstsze karty:
            </span>
            {stats.topAugs.map(({ aug, count, wins }) => (
              <span key={aug.id} className="fav-tag-chip">
                {aug.icon && <img src={aug.icon} alt="" />}
                <span>{languageMode === 'en_only' ? aug.name : aug.namePl || aug.name}</span>
                <span style={{ fontSize: 10.5, color: 'var(--text-3)' }}>
                  ×{count}
                  {wins > 0 ? ` (${wins}W)` : ''}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* CHAMPION FILTER PILLS */}
      {uniqueChamps.length > 1 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`pill-btn ${filterChamp === 'ALL' ? 'active' : ''}`}
            onClick={() => setFilterChamp('ALL')}
          >
            Wszystkie ({history.length})
          </button>
          {uniqueChamps.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`pill-btn ${filterChamp === c.id ? 'active' : ''}`}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
              onClick={() => setFilterChamp(c.id)}
            >
              <img src={c.icon} alt="" style={{ width: 15, height: 15, borderRadius: 4 }} />
              {c.name}
            </button>
          ))}
        </div>
      )}

      {/* MATCH LIST */}
      {filtered.length === 0 ? (
        <div className="card-surface" style={{ textAlign: 'center', padding: 34 }}>
          <Trophy size={26} color="var(--text-3)" style={{ marginBottom: 8 }} />
          <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-1)' }}>
            Brak zapisanych meczów
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 4 }}>
            Zagraj mecz ARAM: Mayhem lub kliknij „Zapisz obecny run”, aby aplikacja zaczęła uczyć się Twojego stylu.
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {filtered.map((entry) => {
            const c = getChampionById(entry.championId);
            const augs = (entry.pickedAugmentIds || [])
              .map((aid) => AUG_BY_ID[aid])
              .filter(Boolean);
            const finalItems = (entry.finalItems || []).filter((id) => id > 0 && id !== 2052);
            const dt = entry.playedAt
              ? new Date(entry.playedAt).toLocaleString('pl-PL', {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit'
                })
              : '';
            const resClass =
              entry.result === 'Win' ? 'win' : entry.result === 'Lose' ? 'lose' : 'saved';

            const hasEog = Array.isArray(entry.eogPlayers) && entry.eogPlayers.length > 0;
            const eogOpen = expandedEogId === entry.id;

            return (
              <div key={entry.id} style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
              <div className={`history-row ${resClass}`}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 185 }}>
                  <img
                    src={c.icon}
                    alt={c.name}
                    style={{ width: 40, height: 40, borderRadius: 8, flexShrink: 0 }}
                  />
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontSize: 13.5, fontWeight: 700 }}>{c.name}</span>
                      <span className={`history-res-badge ${resClass}`}>
                        {entry.result === 'Win'
                          ? 'WYGRANA'
                          : entry.result === 'Lose'
                          ? 'PORAŻKA'
                          : 'ZAPISANY'}
                      </span>
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-2)', marginTop: 1 }}>
                      {entry.buildName || entry.buildId}
                    </div>
                    <div
                      style={{
                        fontSize: 10.5,
                        color: 'var(--text-3)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        marginTop: 2
                      }}
                    >
                      <span>{dt}</span>
                      {entry.duration > 0 && (
                        <>
                          <span>·</span>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            <Clock size={10} /> {formatDuration(entry.duration)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* K/D/A + FINAL ITEMS */}
                <div style={{ minWidth: 82, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-1)' }}>
                    {entry.kills ?? 0} /{' '}
                    <span style={{ color: '#f87171' }}>{entry.deaths ?? 0}</span> /{' '}
                    {entry.assists ?? 0}
                  </div>
                  {finalItems.length > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'center', gap: 2, marginTop: 3 }}>
                      {finalItems.slice(0, 6).map((iid, idx) => (
                        <img
                          key={`${iid}-${idx}`}
                          src={getItemIconUrl(iid, getItemByNumericId(iid)?.icon || null)}
                          alt=""
                          style={{ width: 16, height: 16, borderRadius: 3 }}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {/* AUGMENTS PICKED */}
                <div style={{ flex: 1, display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {augs.length === 0 ? (
                    <span style={{ fontSize: 11.5, color: 'var(--text-3)' }}>Brak zapisanych kart</span>
                  ) : (
                    augs.map((a) => (
                      <span key={a.id} className="history-aug-chip">
                        {a.icon && <img src={a.icon} alt="" />}
                        <span>{languageMode === 'en_only' ? a.name : a.namePl || a.name}</span>
                      </span>
                    ))
                  )}
                </div>

                {/* ACTIONS */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                  {hasEog && (
                    <button
                      type="button"
                      className={`btn btn-xs ${eogOpen ? 'btn-cyan' : ''}`}
                      onClick={() => setExpandedEogId(eogOpen ? null : entry.id)}
                      title="Pokaż pełne statystyki 10 graczy (EOG)"
                    >
                      {eogOpen ? <ChevronUp size={11} /> : <ChevronDown size={11} />} EOG
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={async () => {
                      const res = await copyMatchSummaryCardPng(entry, languageMode);
                      if (onToast && res?.message) onToast(res.message);
                    }}
                    title="Wygeneruj Kartę Podsumowania Meczu PNG i skopiuj do schowka (Ctrl+V na Discorda)"
                  >
                    <Camera size={11} /> PNG
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() => onLoadRun(entry)}
                    title="Wczytaj postać, build i karty z tego meczu"
                  >
                    <Play size={10} /> Wczytaj
                  </button>
                  <button
                    type="button"
                    className="icon-btn-sm"
                    onClick={() => onDeleteEntry(entry.id)}
                    title="Usuń z historii"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
              {hasEog && eogOpen && (
                <div className="card-surface" style={{ marginTop: 6 }}>
                  <PostGameEogBoard
                    players={entry.eogPlayers}
                    localTeamId={entry.localTeamId || 100}
                    languageMode={languageMode}
                  />
                </div>
              )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
