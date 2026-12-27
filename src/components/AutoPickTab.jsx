import React, { useState, useMemo } from 'react';
import { Search, ArrowUp, ArrowDown, X, Zap, Star } from 'lucide-react';
import { ALL_CHAMPIONS, getChampionByKey } from '../engine/recommender';

export default function AutoPickTab({
  favoriteChampionKeys = [],
  autoPickFavorites = true,
  autoAcceptMatch = false,
  onUpdateFavorites,
  onToggleAutoPick,
  onToggleAutoAccept
}) {
  const [search, setSearch] = useState('');

  const favChamps = useMemo(
    () => favoriteChampionKeys.map((k) => getChampionByKey(k)).filter(Boolean),
    [favoriteChampionKeys]
  );

  const favKeySet = useMemo(() => new Set(favoriteChampionKeys.map(Number)), [favoriteChampionKeys]);

  const filteredChamps = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return ALL_CHAMPIONS;
    return ALL_CHAMPIONS.filter((c) => c.name.toLowerCase().includes(q));
  }, [search]);

  const toggleFav = (champKey) => {
    const k = Number(champKey);
    if (favKeySet.has(k)) {
      onUpdateFavorites(favoriteChampionKeys.filter((x) => Number(x) !== k));
    } else {
      onUpdateFavorites([...favoriteChampionKeys, k]);
    }
  };

  const movePriority = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= favoriteChampionKeys.length) return;
    const next = [...favoriteChampionKeys];
    const tmp = next[idx];
    next[idx] = next[target];
    next[target] = tmp;
    onUpdateFavorites(next);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* TOP AUTOMATION TOGGLES */}
      <div
        className="card-surface"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 14
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-1)' }}>
              Auto-Wybór Ulubionych Postaci w Lobby
            </span>
            <span className="risk-warn-pill">Na własną odpowiedzialność</span>
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--text-2)', marginTop: 3 }}>
            Gdy jedna z poniższych postaci pojawi się w Twoich pierwszych kartach lub na ławce (Dostępni Bohaterowie), aplikacja zabierze ją automatycznie zgodnie z kolejnością priorytetu (pomijając zablokowane/nieposiadane postacie). Włączenie wymaga potwierdzenia ryzyka.
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
          <button
            className={`btn ${autoPickFavorites ? 'btn-cyan' : ''}`}
            onClick={() => onToggleAutoPick(!autoPickFavorites)}
          >
            <Zap size={14} />
            Auto-Wybór: {autoPickFavorites ? 'Włączony' : 'Wyłączony'}
          </button>
          <button
            className={`btn ${autoAcceptMatch ? 'btn-cyan' : ''}`}
            onClick={() => onToggleAutoAccept(!autoAcceptMatch)}
          >
            Auto-Akceptuj Mecz: {autoAcceptMatch ? 'Wł.' : 'Wył.'}
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '340px 1fr', gap: 16, alignItems: 'start' }}>
        {/* LEFT: ORDERED PRIORITY LIST */}
        <div className="card-surface">
          <div className="section-head">
            <span className="section-title">
              <Star size={14} color="#22d3ee" /> Priorytet ulubionych ({favChamps.length})
            </span>
            {favChamps.length > 0 && (
              <button className="btn btn-xs btn-danger" onClick={() => onUpdateFavorites([])}>
                Wyczyść
              </button>
            )}
          </div>

          {favChamps.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--text-3)', lineHeight: 1.55, padding: '8px 0' }}>
              Kliknij dowolne postacie po prawej stronie, aby dodać je na listę priorytetów. Postać #1 ma najwyższy priorytet — jeśli pojawi się na ławce, aplikacja natychmiast zamieni ją za słabszy wybór.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {favChamps.map((c, idx) => (
                <div
                  key={c.key}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '7px 9px',
                    borderRadius: 10,
                    background: 'var(--bg-2)',
                    border: '1px solid var(--border-1)'
                  }}
                >
                  <span
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      background: idx === 0 ? 'var(--cyan)' : 'var(--bg-3)',
                      color: idx === 0 ? '#061018' : 'var(--text-2)',
                      fontSize: 11,
                      fontWeight: 800,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}
                  >
                    {idx + 1}
                  </span>
                  <img
                    src={c.icon}
                    alt={c.name}
                    style={{ width: 30, height: 30, borderRadius: 7, objectFit: 'cover' }}
                  />
                  <span style={{ fontSize: 13, fontWeight: 600, flex: 1 }}>{c.name}</span>
                  <div style={{ display: 'flex', gap: 3 }}>
                    <button
                      className="icon-btn-sm"
                      disabled={idx === 0}
                      onClick={() => movePriority(idx, -1)}
                      title="Wyższy priorytet"
                    >
                      <ArrowUp size={12} />
                    </button>
                    <button
                      className="icon-btn-sm"
                      disabled={idx === favChamps.length - 1}
                      onClick={() => movePriority(idx, 1)}
                      title="Niższy priorytet"
                    >
                      <ArrowDown size={12} />
                    </button>
                    <button
                      className="icon-btn-sm"
                      onClick={() => toggleFav(c.key)}
                      title="Usuń z ulubionych"
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* RIGHT: CHAMPION PICKER GRID */}
        <div className="card-surface">
          <div className="section-head">
            <span className="section-title">Dodaj postacie do ulubionych</span>
            <div className="search-wrap" style={{ maxWidth: 260 }}>
              <Search size={14} className="search-icon" />
              <input
                className="search-input"
                placeholder="Szukaj bohatera..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(68px, 1fr))',
              gap: 7,
              maxHeight: 470,
              overflowY: 'auto',
              paddingRight: 4
            }}
          >
            {filteredChamps.map((c) => {
              const rank = favoriteChampionKeys.findIndex((k) => Number(k) === Number(c.key));
              const isFav = rank >= 0;
              return (
                <div
                  key={c.id}
                  onClick={() => toggleFav(c.key)}
                  className={`champ-tile ${isFav ? 'selected' : ''}`}
                  style={{ position: 'relative' }}
                >
                  {isFav && (
                    <span
                      style={{
                        position: 'absolute',
                        top: 3,
                        right: 3,
                        background: 'var(--cyan)',
                        color: '#061018',
                        fontSize: 9.5,
                        fontWeight: 800,
                        borderRadius: 5,
                        padding: '0 4px',
                        lineHeight: '15px'
                      }}
                    >
                      #{rank + 1}
                    </span>
                  )}
                  <img src={c.icon} alt={c.name} loading="lazy" />
                  <span>{c.name}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
