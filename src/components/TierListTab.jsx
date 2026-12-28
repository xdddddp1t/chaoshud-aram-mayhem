import React, { useState, useMemo } from 'react';
import { Search, Star, Check, Plus, Scale, X, Sparkles, SlidersHorizontal } from 'lucide-react';
import { onIconError } from '../utils/ddragon';

const TIER_VIEWS = [
  { id: 'S+', label: 'S+', tiers: ['S+'] },
  { id: 'S', label: 'S', tiers: ['S'] },
  { id: 'A', label: 'A', tiers: ['A'] },
  { id: 'B', label: 'B', tiers: ['B'] },
  { id: 'C', label: 'C', tiers: ['C'] },
  { id: 'D', label: 'D', tiers: ['D'] },
  { id: 'ALL', label: 'Wszystkie', tiers: ['S+', 'S', 'A', 'B', 'C', 'D'] }
];

const RARITY_COLORS = {
  Prismatic: '#c084fc',
  Gold: '#fbbf24',
  Silver: '#94a3b8'
};

const RARITY_PL = {
  Prismatic: 'Pryzmatyczna',
  Gold: 'Złota',
  Silver: 'Srebrna'
};

function tierClassFor(tier) {
  if (tier === 'S+' || tier === 'MUST HAVE') return 'tier-splus';
  return `tier-${String(tier || 'd').toLowerCase()}`;
}

function tierLabelFor(tier) {
  return tier === 'MUST HAVE' ? 'S+' : tier || 'D';
}

function TierListTab({
  champion,
  selectedBuild,
  rankedAugments,
  onTogglePick,
  onToggleFavorite,
  languageMode = 'pl_dual'
}) {
  const [tierView, setTierView] = useState('ALL');
  const [rarityFilter, setRarityFilter] = useState('ALL');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(48);
  const [inspectedId, setInspectedId] = useState(null);
  const [compareId, setCompareId] = useState(null);
  const activeFilterCount =
    (tierView !== 'ALL' ? 1 : 0) + (rarityFilter !== 'ALL' ? 1 : 0) + (onlyFavorites ? 1 : 0);

  const countsByView = useMemo(() => {
    const out = { 'S+': 0, S: 0, A: 0, B: 0, C: 0, D: 0, ALL: 0, FAV: 0 };
    for (const a of rankedAugments) {
      if (rarityFilter !== 'ALL' && a.tier !== rarityFilter) continue;
      out.ALL++;
      if (a.isFavorite) out.FAV++;
      const t = tierLabelFor(a.dynamicTier);
      if (out[t] !== undefined) out[t]++;
    }
    return out;
  }, [rankedAugments, rarityFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const activeTierSet = new Set(
      (TIER_VIEWS.find((v) => v.id === tierView) || TIER_VIEWS[0]).tiers
    );
    return rankedAugments.filter((a) => {
      if (rarityFilter !== 'ALL' && a.tier !== rarityFilter) return false;
      if (onlyFavorites && !a.isFavorite) return false;
      const t = tierLabelFor(a.dynamicTier);
      if (!q && !onlyFavorites && !activeTierSet.has(t)) return false;
      if (q) {
        const hay = `${a.name || ''} ${a.namePl || ''} ${a.descPl || ''} ${a.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rankedAugments, rarityFilter, onlyFavorites, tierView, search]);

  const visibleList = useMemo(
    () => filtered.slice(0, visibleLimit),
    [filtered, visibleLimit]
  );

  const inspectedAug = useMemo(
    () =>
      (inspectedId ? rankedAugments.find((a) => a.id === inspectedId) : null) ||
      filtered[0] ||
      rankedAugments[0] ||
      null,
    [inspectedId, filtered, rankedAugments]
  );

  const compareAug = useMemo(
    () => (compareId ? rankedAugments.find((a) => a.id === compareId) || null : null),
    [compareId, rankedAugments]
  );

  const nameFor = (a) => (languageMode === 'en_only' ? a.name : a.namePl || a.name);
  const descFor = (a) => (languageMode === 'en_only' ? a.description : a.descPl || a.description);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
      {/* CLEAN COMPACT HEADER — ALL CARDS IMMEDIATELY, FILTERS COLLAPSED BY DEFAULT */}
      <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '12px 16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-1)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={15} color="var(--cyan)" />
            <span>Karty · {champion?.name || 'Bohater'}</span>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-3)' }}>
              ({filtered.length})
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div className="search-wrap" style={{ width: 240 }}>
              <Search size={13} className="search-icon" />
              <input
                className="search-input"
                style={{ height: 34, fontSize: 12 }}
                placeholder="Szukaj karty..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setVisibleLimit(48);
                }}
              />
              {search && (
                <button
                  type="button"
                  className="icon-btn-sm"
                  style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)' }}
                  onClick={() => setSearch('')}
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <button
              type="button"
              className={`pill-btn ${filtersOpen || activeFilterCount > 0 ? 'active' : ''}`}
              style={{ height: 34, padding: '0 12px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 6 }}
              onClick={() => setFiltersOpen((v) => !v)}
            >
              <SlidersHorizontal size={13} />
              <span>Filtry{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
            </button>
          </div>
        </div>

        {/* EXPANDABLE FILTER DRAWER (HIDDEN BY DEFAULT) */}
        {filtersOpen && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', paddingTop: 10, borderTop: '1px solid var(--border-1)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
              {TIER_VIEWS.map((tv) => (
                <button
                  key={tv.id}
                  type="button"
                  className={`pill-btn ${!onlyFavorites && !search.trim() && tierView === tv.id ? 'active' : ''}`}
                  style={{
                    fontSize: 12,
                    padding: '4px 10px',
                    fontWeight: tv.id === 'S+' ? 800 : 650,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5
                  }}
                  onClick={() => {
                    setOnlyFavorites(false);
                    setTierView(tv.id);
                    setVisibleLimit(48);
                  }}
                >
                  <span>{tv.label}</span>
                  <span style={{ opacity: 0.65 }}>({countsByView[tv.id] || 0})</span>
                </button>
              ))}
              <button
                type="button"
                className={`pill-btn ${onlyFavorites ? 'active' : ''}`}
                style={{ fontSize: 12, padding: '4px 10px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                onClick={() => {
                  setOnlyFavorites((v) => !v);
                  setVisibleLimit(48);
                }}
              >
                <Star size={12} color="#fbbf24" fill={onlyFavorites ? '#fbbf24' : 'none'} /> Ulubione ({countsByView.FAV})
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
              {['ALL', 'Prismatic', 'Gold', 'Silver'].map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`pill-btn ${rarityFilter === r ? 'active' : ''}`}
                  style={{ fontSize: 12, padding: '4px 10px' }}
                  onClick={() => {
                    setRarityFilter(r);
                    setVisibleLimit(48);
                  }}
                >
                  {r === 'ALL' ? 'Wszystkie' : RARITY_PL[r]}
                </button>
              ))}
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  className="btn btn-xs btn-danger"
                  onClick={() => {
                    setTierView('ALL');
                    setRarityFilter('ALL');
                    setOnlyFavorites(false);
                  }}
                >
                  <X size={11} /> Reset
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* CLEAN 2-COLUMN WORKBENCH: SCANNABLE TIER LIST + STICKY INSPECTOR */}
      <div className="cards-studio-split">
        <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filtered.length === 0 ? (
            <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-3)', fontSize: 13 }}>
              Brak kart pasujących do wybranego filtru.
            </div>
          ) : (
            <>
              <div className="cards-clean-grid">
                {visibleList.map((aug) => {
                  const isSel = inspectedAug?.id === aug.id;
                  const isComp = compareId === aug.id;
                  const tLbl = tierLabelFor(aug.dynamicTier);
                  const tCls = tierClassFor(aug.dynamicTier);
                  return (
                    <div
                      key={aug.id}
                      role="button"
                      tabIndex={0}
                      className={`card-clean-row ${isSel ? 'selected' : ''} ${aug.isPicked ? 'picked' : ''} ${isComp ? 'comparing' : ''}`}
                      onClick={() => setInspectedId(aug.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setInspectedId(aug.id);
                        }
                      }}
                    >
                      <span
                        className="card-clean-rarity"
                        style={{ background: RARITY_COLORS[aug.tier] || '#94a3b8' }}
                        title={RARITY_PL[aug.tier] || aug.tier}
                      />
                      {aug.icon ? (
                        <img
                          src={aug.icon}
                          alt=""
                          loading="lazy"
                          onError={onIconError}
                          className="card-clean-ico"
                        />
                      ) : (
                        <span className="card-clean-ico fallback">?</span>
                      )}

                      <div className="card-clean-info">
                        <div className="card-clean-name">
                          <span>{nameFor(aug)}</span>
                          {aug.isFavorite && (
                            <Star
                              size={12}
                              color="#fbbf24"
                              fill="#fbbf24"
                              style={{ flexShrink: 0 }}
                              aria-label="Ulubiona karta"
                            />
                          )}
                        </div>
                        <div className="card-clean-meta">
                          <span>{aug.score} pkt</span>
                          {aug.aramkit?.winRate ? <span>· {aug.aramkit.winRate}% WR</span> : null}
                          {aug.activeSynergies?.length > 0 && (
                            <span style={{ color: 'var(--cyan)', fontWeight: 700 }}>· COMBO</span>
                          )}
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                        <button
                          type="button"
                          className={`fav-star-btn ${aug.isFavorite ? 'is-fav' : ''}`}
                          title={aug.isFavorite ? 'Usuń z ulubionych' : 'Dodaj do ulubionych ★'}
                          onClick={(e) => {
                            e.stopPropagation();
                            try {
                              if (typeof onToggleFavorite === 'function') onToggleFavorite(aug.id);
                            } catch (err) {
                              console.error('[ChaosHub] favorite click error', err);
                            }
                          }}
                        >
                          <Star size={13} fill={aug.isFavorite ? 'currentColor' : 'none'} />
                        </button>
                        <span className={`tier-badge ${tCls}`}>{tLbl}</span>
                        <button
                          type="button"
                          className={`icon-btn-sm ${aug.isPicked ? 'btn-cyan' : ''}`}
                          title={aug.isPicked ? 'Usuń z wybranych w meczu' : 'Oznacz jako wybraną w meczu'}
                          onClick={(e) => {
                            e.stopPropagation();
                            try {
                              if (typeof onTogglePick === 'function') onTogglePick(aug.id);
                            } catch (err) {
                              console.error('[ChaosHub] pick click error', err);
                            }
                          }}
                        >
                          {aug.isPicked ? <Check size={12} /> : <Plus size={12} />}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {filtered.length > visibleLimit && (
                <div style={{ display: 'flex', justifyContent: 'center', gap: 8, paddingTop: 4 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setVisibleLimit((v) => v + 48)}
                  >
                    Pokaż więcej (+{Math.min(48, filtered.length - visibleLimit)})
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setVisibleLimit(filtered.length)}
                  >
                    Wszystkie ({filtered.length})
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* STICKY RIGHT INSPECTOR + 2-CARD COMPARATOR */}
        <div className="card-surface cards-inspector-sticky" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {inspectedAug ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                {inspectedAug.icon && (
                  <img
                    src={inspectedAug.icon}
                    alt={nameFor(inspectedAug)}
                    loading="lazy"
                    onError={onIconError}
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: 11,
                      border: `1.5px solid ${RARITY_COLORS[inspectedAug.tier] || 'var(--border-2)'}`,
                      background: 'var(--bg-0)',
                      flexShrink: 0
                    }}
                  />
                )}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-1)' }}>
                      {nameFor(inspectedAug)}
                    </span>
                    <span className={`tier-badge ${tierClassFor(inspectedAug.dynamicTier)}`}>
                      {tierLabelFor(inspectedAug.dynamicTier)}
                    </span>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 2 }}>
                    {inspectedAug.name} · {RARITY_PL[inspectedAug.tier] || inspectedAug.tier} ·{' '}
                    <strong style={{ color: 'var(--text-1)' }}>{inspectedAug.score} pkt</strong>
                    {inspectedAug.aramkit?.winRate ? ` · ${inspectedAug.aramkit.winRate}% WR` : ''}
                  </div>
                </div>
              </div>

              <div
                style={{
                  fontSize: 12.5,
                  color: 'var(--text-2)',
                  lineHeight: 1.55,
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'var(--bg-0)',
                  border: '1px solid var(--border-1)'
                }}
              >
                {descFor(inspectedAug)}
              </div>

              {inspectedAug.reasons?.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div className="setting-group-label">Dlaczego dla {champion?.name}</div>
                  {inspectedAug.reasons.slice(0, 3).map((r, i) => (
                    <div key={i} style={{ fontSize: 12, color: 'var(--text-2)', display: 'flex', gap: 6 }}>
                      <span style={{ color: 'var(--cyan)', fontWeight: 800 }}>•</span>
                      <span>{r}</span>
                    </div>
                  ))}
                </div>
              )}

              {inspectedAug.activeSynergies?.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {inspectedAug.activeSynergies.map((syn, i) => {
                    const label =
                      typeof syn === 'string'
                        ? syn
                        : syn?.label || syn?.name || syn?.id || 'Synergia';
                    const partners = typeof syn === 'object' && syn?.partners ? ` · ${syn.partners}` : '';
                    const tip = typeof syn === 'object' && syn?.why ? syn.why : label;
                    return (
                      <span key={syn?.id || i} className="cyan-chip" title={tip}>
                        Combo: {label}
                        {partners}
                      </span>
                    );
                  })}
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, paddingTop: 6, borderTop: '1px solid var(--border-1)' }}>
                <button
                  type="button"
                  className={`btn btn-sm ${inspectedAug.isFavorite ? 'btn-cyan' : ''}`}
                  onClick={() => {
                    try {
                      if (typeof onToggleFavorite === 'function') onToggleFavorite(inspectedAug.id);
                    } catch (err) {
                      console.error('[ChaosHub] inspector favorite error', err);
                    }
                  }}
                >
                  <Star size={12} fill={inspectedAug.isFavorite ? 'currentColor' : 'none'} />
                  {inspectedAug.isFavorite ? 'W ulubionych' : 'Dodaj ★'}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${inspectedAug.isPicked ? 'btn-cyan' : ''}`}
                  onClick={() => {
                    try {
                      if (typeof onTogglePick === 'function') onTogglePick(inspectedAug.id);
                    } catch (err) {
                      console.error('[ChaosHub] inspector pick error', err);
                    }
                  }}
                >
                  {inspectedAug.isPicked ? <Check size={12} /> : <Plus size={12} />}
                  {inspectedAug.isPicked ? 'Wybrana' : 'Oznacz w meczu'}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${compareId === inspectedAug.id ? 'btn-cyan' : ''}`}
                  onClick={() =>
                    setCompareId((prev) => (prev === inspectedAug.id ? null : inspectedAug.id))
                  }
                >
                  <Scale size={12} />
                  {compareId === inspectedAug.id ? 'Anuluj porównanie' : 'Porównaj (A vs B)'}
                </button>
              </div>

              {compareAug && compareAug.id !== inspectedAug.id && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'var(--bg-0)',
                    border: '1px solid var(--cyan-border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--cyan)', textTransform: 'uppercase' }}>
                      Porównanie Kart: A vs B
                    </span>
                    <button type="button" className="icon-btn-sm" onClick={() => setCompareId(null)}>
                      <X size={11} />
                    </button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    {[compareAug, inspectedAug].map((item, idx) => (
                      <div
                        key={item.id}
                        style={{
                          padding: '8px 9px',
                          borderRadius: 8,
                          background: 'var(--bg-2)',
                          border:
                            item.score >= (idx === 0 ? inspectedAug.score : compareAug.score)
                              ? '1px solid var(--cyan)'
                              : '1px solid var(--border-1)'
                        }}
                      >
                        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-1)' }}>
                          {nameFor(item)}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                          <span className={`tier-badge ${tierClassFor(item.dynamicTier)}`}>
                            {tierLabelFor(item.dynamicTier)}
                          </span>
                          <span style={{ fontSize: 11.5, fontWeight: 800 }}>{item.score} pkt</span>
                        </div>
                        {item.aramkit?.winRate ? (
                          <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 3 }}>
                            WR: {item.aramkit.winRate}%
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div style={{ fontSize: 12.5, color: 'var(--text-3)' }}>
              Wybierz kartę z listy po lewej, aby zobaczyć jej szczegóły.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default React.memo(TierListTab);
