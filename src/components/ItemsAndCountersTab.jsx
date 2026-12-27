import React, { useState } from 'react';
import { Search, Shuffle, X, Check } from 'lucide-react';
import {
  ALL_CHAMPIONS,
  getCounterRecommendations
} from '../engine/recommender';

export default function ItemsAndCountersTab({
  champion,
  selectedBuild,
  enemyIds,
  enemyItemIds = [],
  playerItemIds = [],
  onSetEnemyIds,
  languageMode = 'pl_dual'
}) {
  const [enemySearch, setEnemySearch] = useState('');
  const counters = getCounterRecommendations(enemyIds, selectedBuild, enemyItemIds);
  const ownedSet = new Set((playerItemIds || []).map(String));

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
  ).slice(0, 24);

  return (
    <div className="tab-view-enter" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* COMPACT 5-ENEMY PICKER */}
      <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <span className="section-title">Przeciwnicy ({enemyIds.length}/5) · Build: {selectedBuild.name}</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-xs" onClick={randomEnemies}>
              <Shuffle size={11} /> Losuj
            </button>
            {enemyIds.length > 0 && (
              <button type="button" className="btn btn-xs btn-danger" onClick={() => onSetEnemyIds([])}>
                <X size={11} /> Wyczyść
              </button>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {enemyIds.map((eid) => {
            const ec = ALL_CHAMPIONS.find((c) => c.id === eid);
            if (!ec) return null;
            return (
              <button
                key={eid}
                type="button"
                className="item-chip-compact"
                onClick={() => toggleEnemy(eid)}
                title="Kliknij, aby usunąć"
                style={{ cursor: 'pointer' }}
              >
                <img src={ec.icon} alt={ec.name} />
                <span>{ec.name}</span>
                <X size={11} color="var(--text-3)" />
              </button>
            );
          })}
          <div className="search-wrap" style={{ width: 190 }}>
            <Search size={13} className="search-icon" />
            <input
              className="search-input"
              style={{ height: 30, fontSize: 12 }}
              placeholder="Dodaj wroga..."
              value={enemySearch}
              onChange={(e) => setEnemySearch(e.target.value)}
            />
          </div>
        </div>

        {enemySearch.trim().length > 0 && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {filteredEnemies.slice(0, 12).map((c) => {
              const active = enemyIds.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`item-chip-compact ${active ? 'owned' : ''}`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => {
                    toggleEnemy(c.id);
                    setEnemySearch('');
                  }}
                >
                  <img src={c.icon} alt={c.name} />
                  <span>{c.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* MINIMAL, ACTIONABLE COUNTERS ONLY */}
      <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <span className="section-title">Co kupić na ten skład</span>

        {counters.length === 0 ? (
          <div style={{ fontSize: 12, color: 'var(--text-3)' }}>
            Brak wymaganych kontr dla tego składu.
          </div>
        ) : (
          <div className="minimal-counters-grid">
            {counters.map((c) => (
              <div key={c.id} className={`minimal-counter-row ${c.priority === 'HIGH' ? 'high' : ''}`}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                    <strong style={{ fontSize: 12.5 }}>{c.title}</strong>
                    <div style={{ display: 'flex', gap: 3 }}>
                      {c.enemies.slice(0, 4).map((e) => (
                        <img
                          key={e.id}
                          src={e.icon}
                          alt={e.name}
                          title={e.name}
                          style={{ width: 18, height: 18, borderRadius: 4 }}
                        />
                      ))}
                    </div>
                  </div>
                  <span className={`priority-badge priority-${c.priority}`}>
                    {c.priority === 'HIGH' ? 'Priorytet' : 'Opcja'}
                  </span>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {c.items.slice(0, 3).map((it) => {
                    const dispName = languageMode === 'en_only' ? it.name : it.namePl || it.name;
                    const owned = ownedSet.has(String(it.id));
                    return (
                      <div key={it.key} className={`item-chip-compact ${owned ? 'owned' : ''}`}>
                        <img src={it.icon} alt={dispName} />
                        <span>{dispName}</span>
                        {owned && <Check size={10} color="#34d399" />}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
