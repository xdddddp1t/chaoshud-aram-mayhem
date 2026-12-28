import React, { useMemo, useState } from 'react';
import {
  Trash2,
  RefreshCw,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Camera,
  RotateCcw,
  Brain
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

function formatMatchDate(ts) {
  if (!ts) return '';
  try {
    const d = new Date(ts);
    return d.toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  } catch (_) {
    return '';
  }
}

function MatchHistoryTab({
  history = [],
  learningEnabled = true,
  summonerInfo = { riotId: '', region: 'eune' },
  syncingHistory = false,
  onSyncLcuHistory,
  onToggleLearning,
  onDeleteEntry,
  onClearHistory,
  onLoadRun,
  languageMode = 'pl_dual',
  onToast
}) {
  const [filterChamp, setFilterChamp] = useState('ALL');
  const [expandedId, setExpandedId] = useState(null);

  const stats = useMemo(() => {
    const total = history.length;
    let wins = 0;
    let rated = 0;
    let k = 0;
    let d = 0;
    let a = 0;
    const champCounts = {};

    for (const h of history) {
      if (h.result === 'Win') {
        wins++;
        rated++;
      } else if (h.result === 'Lose') {
        rated++;
      }
      k += Number(h.kills || 0);
      d += Number(h.deaths || 0);
      a += Number(h.assists || 0);
      if (h.championId) champCounts[h.championId] = (champCounts[h.championId] || 0) + 1;
    }

    const winrate = rated > 0 ? Math.round((wins / rated) * 100) : null;
    const avgKda = total > 0 ? ((k + a) / Math.max(1, d)).toFixed(2) : '—';
    const topChampId = Object.entries(champCounts).sort((x, y) => y[1] - x[1])[0]?.[0] || null;
    return { total, wins, losses: rated - wins, winrate, avgKda, topChampId };
  }, [history]);

  const uniqueChamps = useMemo(() => {
    const ids = Array.from(new Set(history.map((h) => h.championId).filter(Boolean)));
    return ids
      .map((id) => getChampionById(id))
      .filter(Boolean)
      .sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  }, [history]);

  const filtered = useMemo(() => {
    if (filterChamp === 'ALL') return history;
    return history.filter((h) => h.championId === filterChamp);
  }, [history, filterChamp]);

  const topChamp = stats.topChampId ? getChampionById(stats.topChampId) : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* COMPACT TOP KPI & CONTROLS STRIP */}
      <div className="mh-kpi-strip">
        <div className="mh-kpi-group">
          <div className="mh-kpi-stat">
            <span className="mh-kpi-val">{stats.total}</span>
            <span className="mh-kpi-lbl">Mecze</span>
          </div>
          <div className="mh-kpi-stat">
            <span
              className="mh-kpi-val"
              style={{
                color:
                  stats.winrate == null
                    ? 'var(--text-1)'
                    : stats.winrate >= 52
                    ? 'var(--mint)'
                    : stats.winrate <= 45
                    ? 'var(--danger)'
                    : 'var(--text-1)'
              }}
            >
              {stats.winrate != null ? `${stats.winrate}%` : '—'}
            </span>
            <span className="mh-kpi-lbl">
              Winrate ({stats.wins}W–{stats.losses}L)
            </span>
          </div>
          <div className="mh-kpi-stat">
            <span className="mh-kpi-val">{stats.avgKda}</span>
            <span className="mh-kpi-lbl">Śr. KDA</span>
          </div>
          {topChamp && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingLeft: 6, borderLeft: '1px solid var(--border-1)' }}>
              <img
                src={topChamp.icon}
                alt={topChamp.name}
                style={{ width: 28, height: 28, borderRadius: 7, border: '1px solid var(--border-2)' }}
              />
              <div className="mh-kpi-stat">
                <span className="mh-kpi-val" style={{ fontSize: 13 }}>{topChamp.name}</span>
                <span className="mh-kpi-lbl">Najczęstsza</span>
              </div>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
          <select
            className="clean-select"
            style={{ height: 32, fontSize: 12 }}
            value={filterChamp}
            onChange={(e) => setFilterChamp(e.target.value)}
            aria-label="Filtruj bohatera"
          >
            <option value="ALL">Wszyscy bohaterowie ({history.length})</option>
            {uniqueChamps.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          {onSyncLcuHistory && (
            <button
              type="button"
              className="v31-btn primary"
              disabled={syncingHistory}
              onClick={() => onSyncLcuHistory(false)}
              title="Pobierz historię ARAM: Mayhem z klienta LoL"
            >
              <RefreshCw size={12} className={syncingHistory ? 'spin-ico' : ''} />
              {syncingHistory ? 'Synchronizacja...' : 'Synchronizuj'}
            </button>
          )}

          {onToggleLearning && (
            <button
              type="button"
              className={`v31-btn ${learningEnabled ? 'primary' : ''}`}
              onClick={() => onToggleLearning(!learningEnabled)}
              title={learningEnabled ? 'Uczenie stylu z meczów: Włączone' : 'Uczenie stylu: Wyłączone'}
            >
              <Brain size={12} />
            </button>
          )}

          <button
            type="button"
            className="v31-btn"
            onClick={() =>
              rustBridge.openExternalUrl(
                summonerInfo?.riotId
                  ? `https://playaram.gg/en/profile/${summonerInfo?.region || 'eune'}/${encodeURIComponent(summonerInfo.riotId)}`
                  : 'https://playaram.gg/'
              )
            }
            title="Otwórz pełny profil na playaram.gg"
          >
            <ExternalLink size={12} />
          </button>

          {history.length > 0 && onClearHistory && (
            <button
              type="button"
              className="v31-btn danger"
              onClick={onClearHistory}
              title="Wyczyść lokalną historię"
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
      </div>

      {/* COMPACT 1-LINE MATCH LIST */}
      {filtered.length === 0 ? (
        <div className="v31-card v31-muted" style={{ padding: 34, textAlign: 'center', fontSize: 13 }}>
          Brak zapisanych meczów ARAM: Mayhem. Rozegraj mecz lub kliknij <strong>Synchronizuj</strong> przy otwartym kliencie LoL.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {filtered.map((entry, idx) => {
            const rowKey = entry.id || `${entry.gameId || 'm'}-${idx}`;
            const champ = getChampionById(entry.championId);
            const isWin = entry.result === 'Win';
            const isLose = entry.result === 'Lose';
            const isOpen = expandedId === rowKey;
            const items = (entry.finalItems || [])
              .map(Number)
              .filter((id) => id > 0 && id !== 2052)
              .slice(0, 6);
            const augs = (entry.pickedAugmentIds || [])
              .map((aid) => AUG_BY_ID[aid])
              .filter(Boolean);

            return (
              <div key={rowKey} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div
                  role="button"
                  tabIndex={0}
                  className="v31-mh-row"
                  onClick={() => setExpandedId((prev) => (prev === rowKey ? null : rowKey))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setExpandedId((prev) => (prev === rowKey ? null : rowKey));
                    }
                  }}
                >
                  <span className={`mh-res-bar ${isWin ? 'win' : isLose ? 'lose' : ''}`} />
                  {champ?.icon ? (
                    <img
                      src={champ.icon}
                      alt={champ.name}
                      loading="lazy"
                      style={{ width: 32, height: 32, borderRadius: 8, border: '1px solid var(--border-2)' }}
                    />
                  ) : (
                    <div style={{ width: 32, height: 32, borderRadius: 8, background: 'var(--bg-2)' }} />
                  )}

                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-1)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {champ?.name || entry.championId || 'Bohater'}
                      </span>
                      <span
                        className={`history-res-badge ${isWin ? 'win' : 'lose'}`}
                        style={{ fontSize: 9.5, padding: '1px 5px' }}
                      >
                        {isWin ? 'W' : isLose ? 'L' : '—'}
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {entry.buildName ? `${entry.buildName} · ` : ''}
                      {formatMatchDate(entry.playedAt || entry.timestamp)}
                    </div>
                  </div>

                  <div style={{ fontSize: 12.5, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: 'var(--text-1)', textAlign: 'center' }}>
                    {entry.kills ?? 0}/<span style={{ color: 'var(--danger)' }}>{entry.deaths ?? 0}</span>/{entry.assists ?? 0}
                  </div>

                  <div style={{ fontSize: 11.5, color: 'var(--text-3)', fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}>
                    {entry.duration > 0 ? formatDuration(entry.duration) : '—'}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                    {augs.slice(0, 3).map((aug) =>
                      aug.icon ? (
                        <img
                          key={aug.id}
                          src={aug.icon}
                          alt=""
                          title={languageMode === 'en_only' ? aug.name : aug.namePl || aug.name}
                          loading="lazy"
                          style={{ width: 20, height: 20, borderRadius: 5, border: '1px solid var(--border-2)' }}
                        />
                      ) : null
                    )}
                  </div>

                  <div className="roster-items-strip">
                    {Array.from({ length: 6 }, (_, si) => {
                      const iid = items[si];
                      if (!iid) return <span key={si} className="roster-slot-empty" />;
                      const known = getItemByNumericId(iid);
                      return (
                        <img
                          key={`${iid}-${si}`}
                          src={getItemIconUrl(iid, known?.icon || null)}
                          alt=""
                          loading="lazy"
                          title={languageMode === 'en_only' ? known?.name || '' : known?.namePl || known?.name || ''}
                          className="roster-item-ico"
                          style={{ width: 23, height: 23 }}
                        />
                      );
                    })}
                  </div>

                  <span style={{ color: 'var(--text-3)', display: 'inline-flex', justifyContent: 'center' }}>
                    {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </span>
                </div>

                {/* EXPANDABLE COMPACT DETAIL DRAWER */}
                {isOpen && (
                  <div
                    className="v31-card"
                    style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}
                  >
                    <div className="v31-row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                      <div className="v31-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                        {augs.length > 0 ? (
                          augs.map((aug) => (
                            <span key={aug.id} className="v31-chip" style={{ height: 24, fontSize: 11.5 }}>
                              {languageMode === 'en_only' ? aug.name : aug.namePl || aug.name}
                            </span>
                          ))
                        ) : (
                          <span className="v31-muted">Brak zapisanych kart dla tego meczu</span>
                        )}
                      </div>

                      <div className="v31-row" style={{ gap: 6 }}>
                        <button
                          type="button"
                          className="v31-btn primary"
                          style={{ height: 28, padding: '0 10px', fontSize: 11.5 }}
                          onClick={async () => {
                            const res = await copyMatchSummaryCardPng(entry, languageMode);
                            if (onToast && res?.message) onToast(res.message);
                          }}
                        >
                          <Camera size={11} /> Karta PNG
                        </button>
                        {onLoadRun && (
                          <button
                            type="button"
                            className="v31-btn"
                            style={{ height: 28, padding: '0 10px', fontSize: 11.5 }}
                            onClick={() => onLoadRun(entry)}
                          >
                            <RotateCcw size={11} /> Wczytaj do planera
                          </button>
                        )}
                        {onDeleteEntry && (
                          <button
                            type="button"
                            className="v31-btn danger"
                            style={{ height: 28, padding: '0 8px' }}
                            onClick={() => onDeleteEntry(entry.id)}
                          >
                            <Trash2 size={11} />
                          </button>
                        )}
                      </div>
                    </div>

                    {entry.eogStats && <PostGameEogBoard eogStats={entry.eogStats} />}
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

export default React.memo(MatchHistoryTab);
