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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* TOP AUTOMATION TOGGLES (v0.42 UNIFORM DESIGN) */}
      <div className="v31-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="v31-row-between" style={{ flexWrap: 'wrap', gap: 12 }}>
          <div style={{ minWidth: 0, flex: '1 1 260px' }}>
            <div className="v31-row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <span className="v31-title" style={{ fontSize: 15 }}>
                Auto-Wybór Ulubionych Postaci w Lobby
              </span>
              <span className="risk-warn-pill">Na własną odpowiedzialność</span>
            </div>
            <div className="v31-muted" style={{ marginTop: 4, lineHeight: 1.45 }}>
              Gdy jedna z poniższych postaci pojawi się w ofertach lub na ławce, aplikacja wybierze ją automatycznie zgodnie z kolejnością priorytetu.
            </div>
          </div>

          <div className="v31-row" style={{ gap: 8, flexShrink: 0, flexWrap: 'wrap' }}>
            <div className="v31-seg">
              <button
                type="button"
                className={`v31-seg-btn ${autoPickFavorites ? 'active' : ''}`}
                onClick={() => onToggleAutoPick(!autoPickFavorites)}
              >
                <Zap size={12} /> Auto-Wybór: {autoPickFavorites ? 'Wł.' : 'Wył.'}
              </button>
              <button
                type="button"
                className={`v31-seg-btn ${autoAcceptMatch ? 'active' : ''}`}
                onClick={() => onToggleAutoAccept(!autoAcceptMatch)}
              >
                Auto-Akceptuj: {autoAcceptMatch ? 'Wł.' : 'Wył.'}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="v31-autopick-grid">
        {/* LEFT: ORDERED PRIORITY LIST */}
        <div className="v31-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="v31-row-between">
            <span className="v31-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Star size={13} color="var(--accent, #f2f3f5)" /> Priorytet ulubionych ({favChamps.length})
            </span>
            {favChamps.length > 0 && (
              <button
                type="button"
                className="v31-btn danger"
                style={{ height: 26, padding: '0 9px', fontSize: 11 }}
                onClick={() => onUpdateFavorites([])}
              >
                Wyczyść
              </button>
            )}
          </div>

          {favChamps.length === 0 ? (
            <div className="v31-muted" style={{ lineHeight: 1.5, padding: '6px 0' }}>
              Kliknij postacie po prawej, aby dodać je na listę priorytetów. Postać #1 ma najwyższy priorytet.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {favChamps.map((c, idx) => (
                <div key={c.key} className="v31-top-champ-row">
                  <span
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      background: idx === 0 ? 'var(--accent, #f2f3f5)' : 'var(--bg-1, #1e1f22)',
                      color: idx === 0 ? 'var(--accent-ink, #111214)' : 'var(--text-2)',
                      fontSize: 11,
                      fontWeight: 800,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}
                  >
                    {idx + 1}
                  </span>
                  <img src={c.icon} alt={c.name} />
                  <span style={{ fontSize: 13, fontWeight: 650, flex: 1, color: 'var(--text-1)' }}>
                    {c.name}
                  </span>
                  <div className="v31-row" style={{ gap: 3 }}>
                    <button
                      type="button"
                      className="v31-cs-swap-btn"
                      style={{ width: 24, height: 24 }}
                      disabled={idx === 0}
                      onClick={() => movePriority(idx, -1)}
                      title="Wyższy priorytet"
                    >
                      <ArrowUp size={11} />
                    </button>
                    <button
                      type="button"
                      className="v31-cs-swap-btn"
                      style={{ width: 24, height: 24 }}
                      disabled={idx === favChamps.length - 1}
                      onClick={() => movePriority(idx, 1)}
                      title="Niższy priorytet"
                    >
                      <ArrowDown size={11} />
                    </button>
                    <button
                      type="button"
                      className="v31-cs-swap-btn danger"
                      style={{ width: 24, height: 24 }}
                      onClick={() => toggleFav(c.key)}
                      title="Usuń z ulubionych"
                    >
                      <X size={11} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* RIGHT: CHAMPION PICKER GRID */}
        <div className="v31-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="v31-row-between" style={{ flexWrap: 'wrap' }}>
            <span className="v31-label">Dodaj postacie do ulubionych</span>
            <div className="v31-search" style={{ maxWidth: 240 }}>
              <Search size={13} className="v31-search-ico" />
              <input
                placeholder="Szukaj bohatera..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(72px, 1fr))',
              gap: 7,
              maxHeight: 450,
              overflowY: 'auto',
              paddingRight: 4
            }}
          >
            {filteredChamps.map((c) => {
              const rank = favoriteChampionKeys.findIndex((k) => Number(k) === Number(c.key));
              const isFav = rank >= 0;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggleFav(c.key)}
                  className={`v31-autopick-tile ${isFav ? 'selected' : ''}`}
                >
                  {isFav && (
                    <span
                      style={{
                        position: 'absolute',
                        top: 3,
                        right: 3,
                        background: 'var(--accent, #f2f3f5)',
                        color: 'var(--accent-ink, #111214)',
                        fontSize: 9.5,
                        fontWeight: 850,
                        borderRadius: 5,
                        padding: '0 4px',
                        lineHeight: '15px'
                      }}
                    >
                      #{rank + 1}
                    </span>
                  )}
                  <img src={c.icon} alt={c.name} loading="lazy" />
                  <span style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {c.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
