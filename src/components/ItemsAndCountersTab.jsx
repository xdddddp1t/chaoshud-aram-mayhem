import React, { useState, useMemo } from 'react';
import { Search, Shuffle, X, Swords, Check, Pencil } from 'lucide-react';
import {
  ALL_CHAMPIONS,
  getItem,
  getBuildsForChampion,
  getCounterRecommendations
} from '../engine/recommender';
import { getEnemyWeaknessProfile, TIER2_BOOTS_IDS } from '../engine/matchHelpers';

function ItemRow({ label, itemKeys, ownedSet, hasAnyTier2Boots, languageMode }) {
  const items = (itemKeys || []).map((k) => getItem(k)).filter(Boolean);
  if (items.length === 0) return null;
  return (
    <div style={{ marginBottom: 14 }}>
      <div
        style={{
          fontSize: 11.5,
          fontWeight: 500,
          color: 'var(--text-muted)',
          marginBottom: 7
        }}
      >
        {label}
      </div>
      <div className="item-row">
        {items.map((it) => {
          const dispName = languageMode === 'en_only' ? it.name : it.namePl || it.name;
          const isBoot = TIER2_BOOTS_IDS.has(String(it.id));
          const owned = Boolean(
            ownedSet && (ownedSet.has(String(it.id)) || (isBoot && hasAnyTier2Boots))
          );
          return (
            <div
              key={it.key}
              className={`item-chip ${owned ? 'owned' : ''}`}
              title={owned ? `${it.name} — już kupiony!` : it.name}
            >
              <img src={it.icon} alt={dispName} />
              <div>
                <div className="item-chip-name">{dispName}</div>
                <div className="item-chip-gold">{owned ? '✓ Kupiony' : `${it.gold}g`}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function ItemsAndCountersTab({
  champion,
  selectedBuild,
  onSelectBuild,
  customBuilds = null,
  onOpenBuildEditor = null,
  enemyIds,
  enemyItemIds = [],
  playerItemIds = [],
  onSetEnemyIds,
  languageMode = 'pl_dual'
}) {
  const [enemySearch, setEnemySearch] = useState('');
  const { preferred } = getBuildsForChampion(champion, customBuilds);
  const counters = getCounterRecommendations(enemyIds, selectedBuild, enemyItemIds);
  const ownedSet = new Set((playerItemIds || []).map(String));
  const hasAnyTier2Boots = Array.from(ownedSet).some((id) => TIER2_BOOTS_IDS.has(id));

  const enemyProfiles = useMemo(
    () =>
      (enemyIds || [])
        .map((eid) => {
          const ec = ALL_CHAMPIONS.find((c) => c.id === eid);
          if (!ec) return null;
          return {
            champ: ec,
            profile: getEnemyWeaknessProfile(ec, [], selectedBuild)
          };
        })
        .filter(Boolean),
    [enemyIds, selectedBuild]
  );

  const toggleEnemy = (cid) => {
    if (enemyIds.includes(cid)) {
      onSetEnemyIds(enemyIds.filter((id) => id !== cid));
    } else if (enemyIds.length < 5) {
      onSetEnemyIds([...enemyIds, cid]);
    }
  };

  const randomEnemies = () => {
    const pool = ALL_CHAMPIONS.filter((c) => c.id !== champion.id);
    const chosen = [];
    while (chosen.length < 5 && pool.length > 0) {
      const idx = Math.floor(Math.random() * pool.length);
      chosen.push(pool.splice(idx, 1)[0].id);
    }
    onSetEnemyIds(chosen);
  };

  const filteredEnemies = ALL_CHAMPIONS.filter((c) =>
    c.name.toLowerCase().includes(enemySearch.trim().toLowerCase())
  ).slice(0, 30);

  return (
    <div className="counters-two-col">
      <div className="panel">
        <div className="panel-header">
          <div className="panel-title">Ścieżka przedmiotów — {selectedBuild.name}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {onOpenBuildEditor && (
              <button type="button" className="btn btn-xs" onClick={onOpenBuildEditor}>
                <Pencil size={11} /> Edytuj build
              </button>
            )}
            <span className="build-badge">{selectedBuild.badge}</span>
          </div>
        </div>

        <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 14, lineHeight: 1.5 }}>
          {selectedBuild.desc || selectedBuild.description}
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 18 }}>
          {preferred.map((b) => (
            <button
              key={b.id}
              className={`pill-btn ${b.id === selectedBuild.id ? 'active' : ''}`}
              onClick={() => onSelectBuild(b.id)}
            >
              {b.name}
            </button>
          ))}
        </div>

        <ItemRow label="Start (Komponent 1. przedmiotu)" itemKeys={selectedBuild.starter} ownedSet={ownedSet} hasAnyTier2Boots={hasAnyTier2Boots} languageMode={languageMode} />
        <ItemRow label="Główne przedmioty (Core)" itemKeys={selectedBuild.core} ownedSet={ownedSet} hasAnyTier2Boots={hasAnyTier2Boots} languageMode={languageMode} />
        <ItemRow label="Buty (po 1. przedmiocie)" itemKeys={selectedBuild.boots} ownedSet={ownedSet} hasAnyTier2Boots={hasAnyTier2Boots} languageMode={languageMode} />
        <ItemRow label="Sytuacyjne" itemKeys={selectedBuild.situational} ownedSet={ownedSet} hasAnyTier2Boots={hasAnyTier2Boots} languageMode={languageMode} />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
        <div className="panel">
          <div className="panel-header">
            <div className="panel-title">Drużyna przeciwna ({enemyIds.length}/5)</div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button className="btn btn-sm" onClick={randomEnemies}>
                <Shuffle size={12} /> Losuj 5
              </button>
              {enemyIds.length > 0 && (
                <button className="btn btn-sm btn-danger" onClick={() => onSetEnemyIds([])}>
                  <X size={12} /> Wyczyść
                </button>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', marginBottom: 12 }}>
            {enemyIds.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                W trakcie meczu przeciwnicy wczytają się automatycznie z klienta gry.
              </div>
            ) : (
              enemyIds.map((eid) => {
                const ec = ALL_CHAMPIONS.find((c) => c.id === eid);
                if (!ec) return null;
                return (
                  <div
                    key={eid}
                    onClick={() => toggleEnemy(eid)}
                    title="Kliknij, aby usunąć"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '4px 9px 4px 4px',
                      borderRadius: 8,
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-default)',
                      cursor: 'pointer'
                    }}
                  >
                    <img src={ec.icon} alt={ec.name} className="champ-avatar-sm" />
                    <span style={{ fontSize: 12, fontWeight: 500 }}>{ec.name}</span>
                    <X size={12} color="var(--text-muted)" />
                  </div>
                );
              })
            )}
          </div>

          <div className="search-wrap" style={{ marginBottom: 10 }}>
            <Search size={14} className="search-icon" />
            <input
              className="search-input"
              placeholder="Dodaj przeciwnika..."
              value={enemySearch}
              onChange={(e) => setEnemySearch(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 4 }}>
            {filteredEnemies.map((c) => {
              const active = enemyIds.includes(c.id);
              return (
                <div
                  key={c.id}
                  onClick={() => toggleEnemy(c.id)}
                  style={{
                    flexShrink: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 4,
                    padding: 6,
                    width: 58,
                    borderRadius: 9,
                    cursor: 'pointer',
                    background: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    border: active ? '1px solid var(--accent-border)' : '1px solid transparent'
                  }}
                >
                  <img src={c.icon} alt={c.name} style={{ width: 34, height: 34, borderRadius: 7 }} />
                  <span
                    style={{
                      fontSize: 10.5,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      width: '100%',
                      textAlign: 'center',
                      color: 'var(--text-secondary)'
                    }}
                  >
                    {c.name}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div className="panel-title">Polecane przedmioty kontrujące</div>
          </div>

          {counters.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Wybierz przeciwników powyżej, aby zobaczyć polecane kontry.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {counters.map((c) => (
                <div key={c.id} className={`counter-card ${c.priority}`}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                      <span style={{ fontSize: 13.5, fontWeight: 600 }}>{c.title}</span>
                      {c.liveDetected && (
                        <span className="live-detect-pill">ITEMY WROGA NA ŻYWO</span>
                      )}
                    </div>
                    <span className={`priority-badge priority-${c.priority}`}>
                      {c.priority === 'HIGH' ? 'Ważne' : 'Opcjonalnie'}
                    </span>
                  </div>

                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{c.reason}</div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Na:</span>
                    {c.enemies.map((e) => (
                      <span
                        key={e.id}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 11,
                          padding: '2px 7px',
                          borderRadius: 5,
                          background: 'rgba(255,255,255,0.04)'
                        }}
                      >
                        <img src={e.icon} alt={e.name} style={{ width: 16, height: 16, borderRadius: 4 }} />
                        {e.name}
                      </span>
                    ))}
                  </div>

                  <div className="item-row" style={{ marginTop: 2 }}>
                    {c.items.map((it) => {
                      const dispName = languageMode === 'en_only' ? it.name : it.namePl || it.name;
                      const owned = ownedSet.has(String(it.id));
                      return (
                        <div key={it.key} className={`item-chip ${owned ? 'owned' : ''}`}>
                          <img src={it.icon} alt={dispName} />
                          <div>
                            <div className="item-chip-name">{dispName}</div>
                            <div className="item-chip-gold">{owned ? '✓ Kupiony' : `${it.gold}g`}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* EXPANDED 1v1 PER-ENEMY WEAKNESS & COUNTER BREAKDOWN */}
        {enemyProfiles.length > 0 && (
          <div className="panel">
            <div className="panel-header">
              <div className="panel-title">
                <Swords size={14} color="#f87171" /> Analiza przeciwników 1v1 — Słabości i kontry
              </div>
            </div>
            <div className="enemy-1v1-grid">
              {enemyProfiles.map(({ champ: ec, profile: wp }) => (
                <div key={ec.id} className="enemy-1v1-card">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <img src={ec.icon} alt={ec.name} style={{ width: 30, height: 30, borderRadius: 7 }} />
                      <div>
                        <div style={{ fontSize: 12.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                          {ec.name}
                          {wp?.aramkit && (
                            <span className="roster-ak-tag">
                              {wp.aramkit.tier} · {wp.aramkit.winRate}%
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 3 }}>
                          {(wp?.weaknesses || []).slice(0, 3).map((w, wi) => (
                            <span key={wi} className={`weakness-pill tone-${w.tone}`} title={w.detail}>
                              {w.tag}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  {wp?.counterItems && wp.counterItems.length > 0 && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', paddingTop: 6, borderTop: '1px solid var(--border-1)' }}>
                      <span style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--text-3)' }}>Kontra:</span>
                      {wp.counterItems.map((it) => {
                        const disp = languageMode === 'en_only' ? it.name : it.namePl || it.name;
                        const owned = ownedSet.has(String(it.id));
                        return (
                          <span key={it.key} className={`item-chip-compact ${owned ? 'owned' : ''}`}>
                            <img src={it.icon} alt="" />
                            <span>{disp}</span>
                            {owned && <Check size={10} color="#34d399" />}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
