import React, { useState, useMemo, useEffect } from 'react';
import { Search, SlidersHorizontal, Star, Check, Plus, X, Sparkles } from 'lucide-react';
import { onIconError } from '../utils/ddragon';

const TIERS = ['S+', 'S', 'A', 'B', 'C', 'D'];
const RARITIES = [
  ['ALL', 'Wszystkie'],
  ['Prismatic', 'Pryzmatyczna'],
  ['Gold', 'Złota'],
  ['Silver', 'Srebrna']
];

const tierOf = (raw) => (raw === 'MUST HAVE' ? 'S+' : raw || 'D');
const tierKey = (t) => t.replace('+', 'plus').toLowerCase();

function TierListTab({
  champion,
  selectedBuild,
  rankedAugments = [],
  onTogglePick,
  onToggleFavorite,
  languageMode = 'pl_dual',
  resetSeq = 0
}) {
  const [search, setSearch] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [tierFilter, setTierFilter] = useState('ALL');
  const [rarityFilter, setRarityFilter] = useState('ALL');
  const [onlyFav, setOnlyFav] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [selectedId, setSelectedId] = useState(null);

  // Cleanly reset Baza -> Karty filters & selection when a match finishes
  useEffect(() => {
    if (!resetSeq) return;
    setSearch('');
    setFiltersOpen(false);
    setTierFilter('ALL');
    setRarityFilter('ALL');
    setOnlyFav(false);
    setVisibleLimit(60);
    setSelectedId(null);
  }, [resetSeq]);

  const nameFor = (a) => (languageMode === 'en_only' ? a.name : a.namePl || a.name);
  const descFor = (a) => (languageMode === 'en_only' ? a.description : a.descPl || a.description);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rankedAugments.filter((a) => {
      if (rarityFilter !== 'ALL' && a.tier !== rarityFilter) return false;
      if (onlyFav && !a.isFavorite) return false;
      if (tierFilter !== 'ALL' && tierOf(a.dynamicTier) !== tierFilter) return false;
      if (q) {
        const hay = `${a.name || ''} ${a.namePl || ''} ${a.descPl || ''} ${a.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rankedAugments, rarityFilter, onlyFav, tierFilter, search]);

  const visible = useMemo(() => filtered.slice(0, visibleLimit), [filtered, visibleLimit]);
  const selected = useMemo(
    () => (selectedId ? rankedAugments.find((a) => a.id === selectedId) : null) || visible[0] || null,
    [selectedId, rankedAugments, visible]
  );

  const activeFilters =
    (tierFilter !== 'ALL' ? 1 : 0) + (rarityFilter !== 'ALL' ? 1 : 0) + (onlyFav ? 1 : 0);

  return (
    <div className="v31-page tab-view-enter">
      {/* CLEAN TOP BAR: SEARCH + COLLAPSED FILTRY */}
      <div className="v31-card" style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '12px 16px' }}>
        <div className="v31-row-between">
          <div className="v31-row">
            <Sparkles size={15} color="var(--accent, #f2f3f5)" />
            <span className="v31-title" style={{ fontSize: 15 }}>
              Karty · {champion?.name || 'Bohater'}
            </span>
            <span className="v31-muted">({filtered.length})</span>
          </div>

          <div className="v31-row">
            <div className="v31-search" style={{ width: 230 }}>
              <Search size={13} />
              <input
                placeholder="Szukaj karty..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setVisibleLimit(60);
                }}
              />
              {search && (
                <button type="button" className="v31-search-clear" onClick={() => setSearch('')}>
                  <X size={12} />
                </button>
              )}
            </div>

            <button
              type="button"
              className={`v31-chip ${filtersOpen || activeFilters > 0 ? 'active' : ''}`}
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen((v) => !v)}
            >
              <SlidersHorizontal size={13} />
              <span>Filtry{activeFilters > 0 ? ` (${activeFilters})` : ''}</span>
            </button>
          </div>
        </div>

        {filtersOpen && (
          <div className="v31-filter-bar">
            <div className="v31-row">
              <button
                type="button"
                className={`v31-chip ${tierFilter === 'ALL' ? 'active' : ''}`}
                onClick={() => setTierFilter('ALL')}
              >
                Wszystkie
              </button>
              {TIERS.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`v31-chip ${tierFilter === t ? 'active' : ''}`}
                  onClick={() => setTierFilter(t)}
                >
                  {t}
                </button>
              ))}
              <button
                type="button"
                className={`v31-chip ${onlyFav ? 'active' : ''}`}
                onClick={() => setOnlyFav((v) => !v)}
              >
                <Star size={12} color="#fbbf24" fill={onlyFav ? '#fbbf24' : 'none'} /> Ulubione
              </button>
            </div>

            <div className="v31-row">
              {RARITIES.map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  className={`v31-chip ${rarityFilter === id ? 'active' : ''}`}
                  onClick={() => setRarityFilter(id)}
                >
                  {lbl}
                </button>
              ))}
              {activeFilters > 0 && (
                <button
                  type="button"
                  className="v31-btn danger"
                  style={{ height: 28 }}
                  onClick={() => {
                    setTierFilter('ALL');
                    setRarityFilter('ALL');
                    setOnlyFav(false);
                  }}
                >
                  <X size={12} /> Reset
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 2-COLUMN WORKBENCH: TIER LIST LANES + LIGHTWEIGHT RIGHT INSPECTOR */}
      <div className="v31-split">
        <div className="v31-lanes">
          {filtered.length === 0 ? (
            <div className="v31-card v31-muted" style={{ textAlign: 'center', padding: 28 }}>
              Brak kart pasujących do filtrów.
            </div>
          ) : (
            <>
              {TIERS.map((tier) => {
                const list = visible.filter((a) => tierOf(a.dynamicTier) === tier);
                if (list.length === 0) return null;
                return (
                  <div key={tier} className="v31-lane">
                    <div className="v31-lane-head">
                      <span className={`v31-tier-pill t-${tierKey(tier)}`}>{tier}</span>
                      <span className="v31-muted" style={{ fontSize: 11 }}>{list.length}</span>
                    </div>
                    <div className="v31-icon-grid">
                      {list.map((aug) => {
                        const isSel = selected?.id === aug.id;
                        return (
                          <button
                            key={aug.id}
                            type="button"
                            className={`v31-tile ${isSel ? 'selected' : ''} ${aug.isPicked ? 'picked' : ''}`}
                            onClick={() => setSelectedId(aug.id)}
                            title={nameFor(aug)}
                          >
                            <div className="v31-tile-ico">
                              {aug.icon ? (
                                <img src={aug.icon} alt={nameFor(aug)} loading="lazy" onError={onIconError} />
                              ) : (
                                <span>?</span>
                              )}
                              {aug.isFavorite && (
                                <span className="v31-tile-badge">
                                  <Star size={10} color="#fbbf24" fill="#fbbf24" />
                                </span>
                              )}
                              {aug.isPicked && (
                                <span className="v31-tile-badge ok">
                                  <Check size={10} />
                                </span>
                              )}
                            </div>
                            <span className="v31-tile-name">{nameFor(aug)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {filtered.length > visibleLimit && (
                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <button
                    type="button"
                    className="v31-btn"
                    onClick={() => setVisibleLimit((v) => v + 60)}
                  >
                    Pokaż więcej (+{Math.min(60, filtered.length - visibleLimit)})
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* RIGHT INSPECTOR PANEL */}
        <aside className="v31-inspector">
          {selected ? (
            <>
              <div className="v31-row" style={{ gap: 12, flexWrap: 'nowrap' }}>
                <img
                  src={selected.icon}
                  alt={nameFor(selected)}
                  onError={onIconError}
                  style={{ width: 48, height: 48, borderRadius: 11, border: '1px solid var(--border-2)', flexShrink: 0 }}
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-1)' }}>
                    {nameFor(selected)}
                  </div>
                  <div className="v31-row" style={{ marginTop: 4, gap: 6 }}>
                    <span className={`v31-tier-pill t-${tierKey(tierOf(selected.dynamicTier))}`} style={{ height: 22, minWidth: 32, fontSize: 11.5 }}>
                      {tierOf(selected.dynamicTier)}
                    </span>
                    <span className="v31-muted">{selected.tier}</span>
                  </div>
                </div>
              </div>

              {descFor(selected) && <div className="v31-desc-box">{descFor(selected)}</div>}

              {selected.activeSynergies?.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <span className="v31-label">Synergie</span>
                  <div className="v31-row" style={{ gap: 5 }}>
                    {selected.activeSynergies.slice(0, 4).map((syn, i) => (
                      <span key={i} className="v31-chip" style={{ height: 24, fontSize: 11 }}>
                        {typeof syn === 'string' ? syn : syn.label || syn.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="v31-row" style={{ paddingTop: 6, borderTop: '1px solid var(--border-1)' }}>
                {onTogglePick && (
                  <button
                    type="button"
                    className={`v31-btn ${selected.isPicked ? 'primary' : ''}`}
                    style={{ flex: 1, justifyContent: 'center' }}
                    onClick={() => onTogglePick(selected.id)}
                  >
                    {selected.isPicked ? <Check size={13} /> : <Plus size={13} />}
                    {selected.isPicked ? 'Wybrana w meczu' : 'Wybierz w meczu'}
                  </button>
                )}
                {onToggleFavorite && (
                  <button
                    type="button"
                    className={`v31-btn ${selected.isFavorite ? 'primary' : ''}`}
                    onClick={() => onToggleFavorite(selected.id)}
                    title="Dodaj / usuń z ulubionych"
                  >
                    <Star size={13} fill={selected.isFavorite ? 'currentColor' : 'none'} />
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="v31-muted">Wybierz kartę po lewej, aby zobaczyć szczegóły.</div>
          )}
        </aside>
      </div>
    </div>
  );
}

export default React.memo(TierListTab);
