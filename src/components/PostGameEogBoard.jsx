import React, { useState, useMemo } from 'react';
import { Swords, Shield, Heart, Sparkles, Coins, Trophy } from 'lucide-react';
import { getChampionByKey, getItemByNumericId } from '../engine/recommender';
import { getItemIconUrl } from '../utils/ddragon';

const METRICS = [
  { id: 'damageToChamps', label: 'Obrażenia', color: '#f87171', icon: Swords },
  { id: 'damageTaken', label: 'Otrzymane', color: '#38bdf8', icon: Shield },
  { id: 'healShield', label: 'Heal / Tarcze', color: '#34d399', icon: Heart },
  { id: 'ccTime', label: 'CC (s)', color: '#c084fc', icon: Sparkles },
  { id: 'goldEarned', label: 'Złoto', color: '#fbbf24', icon: Coins }
];

function metricValue(p, metricId) {
  if (metricId === 'healShield') {
    return Number(p.totalHeal || 0) + Number(p.totalShielded || 0);
  }
  return Number(p[metricId] || 0);
}

function fmtNum(v, metricId) {
  if (metricId === 'ccTime') return `${v}s`;
  if (v >= 1000) return `${(v / 1000).toFixed(1)}k`;
  return String(v);
}

function multiKillBadge(n) {
  if (n >= 5) return 'PENTA!';
  if (n === 4) return 'QUADRA';
  if (n === 3) return 'TRIPLE';
  return null;
}

export default function PostGameEogBoard({
  players = [],
  localTeamId = 100,
  languageMode = 'pl_dual'
}) {
  const [metric, setMetric] = useState('damageToChamps');

  const { allies, enemies, maxVal } = useMemo(() => {
    const a = [];
    const e = [];
    let mx = 1;
    for (const p of players || []) {
      const val = metricValue(p, metric);
      if (val > mx) mx = val;
      const pTeam = Number(p.teamId);
      const lTeam = Number(localTeamId || 100);
      if (p.isLocal || (Number.isFinite(pTeam) && pTeam === lTeam)) a.push(p);
      else e.push(p);
    }
    const sorter = (x, y) => metricValue(y, metric) - metricValue(x, metric);
    a.sort(sorter);
    e.sort(sorter);
    return { allies: a, enemies: e, maxVal: mx };
  }, [players, localTeamId, metric]);

  if (!players || players.length === 0) return null;

  const activeMetricMeta = METRICS.find((m) => m.id === metric) || METRICS[0];

  const renderTeamBlock = (title, list, isAllyTeam) => (
    <div className="eog-team-col">
      <div className={`eog-team-head ${isAllyTeam ? 'ally' : 'enemy'}`}>
        <span>{title}</span>
        <span>
          {list.reduce((s, p) => s + Number(p.kills || 0), 0)} /{' '}
          {list.reduce((s, p) => s + Number(p.deaths || 0), 0)} /{' '}
          {list.reduce((s, p) => s + Number(p.assists || 0), 0)}
        </span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        {list.map((p, idx) => {
          const ch = getChampionByKey(p.championKey);
          const val = metricValue(p, metric);
          const pct = Math.max(3, Math.round((val / maxVal) * 100));
          const mk = multiKillBadge(Number(p.largestMultiKill || 0));
          return (
            <div key={`${p.riotId || p.summonerName}-${idx}`} className={`eog-player-row ${p.isLocal ? 'me' : ''}`}>
              <div className="eog-p-ident">
                {ch && <img src={ch.icon} alt={ch.name} className="eog-p-ava" />}
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span className="eog-p-name" title={p.riotId}>
                      {p.summonerName}
                    </span>
                    {p.isLocal && <span className="roster-me-tag">TY</span>}
                    {mk && <span className="eog-mk-tag">{mk}</span>}
                  </div>
                  <div style={{ fontSize: 10.5, color: 'var(--text-3)', fontVariantNumeric: 'tabular-nums' }}>
                    {p.kills}/{p.deaths}/{p.assists} · {p.cs} CS
                  </div>
                </div>
              </div>

              <div className="eog-bar-col">
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                  <span style={{ color: activeMetricMeta.color }}>{fmtNum(val, metric)}</span>
                  <span style={{ color: 'var(--text-3)', fontWeight: 500 }}>
                    {(Number(p.goldEarned || 0) / 1000).toFixed(1)}k g
                  </span>
                </div>
                <div className="eog-bar-track">
                  <div
                    className="eog-bar-fill"
                    style={{ width: `${pct}%`, background: activeMetricMeta.color }}
                  />
                </div>
              </div>

              <div className="eog-items-strip">
                {(p.items || [])
                  .filter((iid) => Number(iid) > 0 && Number(iid) !== 2052)
                  .slice(0, 6)
                  .map((iid, ii) => {
                  const known = getItemByNumericId(iid);
                  const nm = known
                    ? languageMode === 'en_only'
                      ? known.name
                      : known.namePl || known.name
                    : `#${iid}`;
                  return (
                    <img
                      key={`${iid}-${ii}`}
                      src={getItemIconUrl(iid, known?.icon || null)}
                      alt=""
                      title={nm}
                      className="roster-item-ico"
                    />
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="eog-board-wrap">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: 'var(--text-1)' }}>
          <Trophy size={13} color="#fbbf24" /> Pełne statystyki po meczu (10 graczy — EOG)
        </span>
        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
          {METRICS.map((m) => {
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                type="button"
                className={`pill-btn ${metric === m.id ? 'active' : ''}`}
                style={{ fontSize: 10.5, padding: '2px 8px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                onClick={() => setMetric(m.id)}
              >
                <Icon size={10.5} /> {m.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="eog-teams-grid">
        {renderTeamBlock('Twoja Drużyna', allies, true)}
        {renderTeamBlock('Przeciwnicy', enemies, false)}
      </div>
    </div>
  );
}
