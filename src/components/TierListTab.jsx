import React, { useState, useMemo } from 'react';
import { Search, Star, Check, Plus, Scale, X, Sparkles } from 'lucide-react';

const TIER_VIEWS = [
  { id: 'TOP', label: 'Najlepsze (MUST + S)', tiers: ['MUST HAVE', 'S'] },
  { id: 'A', label: 'Tier A', tiers: ['A'] },
  { id: 'B', label: 'Tier B', tiers: ['B'] },
  { id: 'LOW', label: 'Niższe (C / D)', tiers: ['C', 'D'] },
  { id: 'ALL', label: 'Wszystkie tiery', tiers: ['MUST HAVE', 'S', 'A', 'B', 'C', 'D'] }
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

function TierListTab({
  champion,
  selectedBuild,
  rankedAugments,
  onTogglePick,
  onToggleFavorite,
  languageMode = 'pl_dual'
}) {
  const [tierView, setTierView] = useState('TOP');
  const [rarityFilter, setRarityFilter] = useState('ALL');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [search, setSearch] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(36);
  const [inspectedId, setInspectedId] = useState(null);
  const [compareId, setCompareId] = useState(null);

  const countsByView = useMemo(() => {
    const out = { TOP: 0, A: 0, B: 0, LOW: 0, ALL: 0, FAV: 0 };
    for (const a of rankedAugments) {
      if (rarityFilter !== 'ALL' && a.tier !== rarityFilter) continue;
      out.ALL++;
      if (a.isFavorite) out.FAV++;
      if (a.dynamicTier === 'MUST HAVE' || a.dynamicTier === 'S') out.TOP++;
      else if (a.dynamicTier === 'A') out.A++;
      else if (a.dynamicTier === 'B') out.B++;
      else out.LOW++;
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
      // When typing a search query, search across ALL tiers automatically so user never misses a card
      if (!q && !onlyFavorites && !activeTierSet.has(a.dynamicTier)) return false;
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
      {/* CLEAN FILTER HEADER */}
      <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-1)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sparkles size={15} color="var(--cyan)" />
              Tier Lista Kart · {champion?.name || 'Bohater'}
              <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-3)' }}>
                ({selectedBuild?.name || 'Build'})
              </span>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 2 }}>
              Domyślnie wyświetlane są wyłącznie topowe karty (MUST + S) — kliknij kartę, aby zobaczyć pełny opis i porównać.
            </div>
          </div>

          <div className="search-wrap" style={{ width: 250 }}>
            <Search size={13} className="search-icon" />
            <input
              className="search-input"
              style={{ height: 34, fontSize: 12 }}
              placeholder="Szukaj wśród wszystkich kart..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setVisibleLimit(36);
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
        </div>

        {/* TIER FOCUS PILLS + RARITY FILTER */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', paddingTop: 8, borderTop: '1px solid var(--border-1)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
            {TIER_VIEWS.map((tv) => (
              <button
                key={tv.id}
                type="button"
                className={`pill-btn ${!onlyFavorites && !search.trim() && tierView === tv.id ? 'active' : ''}`}
                style={{ fontSize: 11.5, padding: '4px 10px' }}
                onClick={() => {
                  setOnlyFavorites(false);
                  setTierView(tv.id);
                  setVisibleLimit(36);
                }}
              >
                {tv.label} <span style={{ opacity: 0.65 }}>({countsByView[tv.id] || 0})</span>
              </button>
            ))}
            <button
              type="button"
              className={`pill-btn ${onlyFavorites ? 'active' : ''}`}
              style={{ fontSize: 11.5, padding: '4px 10px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
              onClick={() => {
                setOnlyFavorites((v) => !v);
                setVisibleLimit(36);
              }}
            >
              <Star size={11} fill={onlyFavorites ? 'currentColor' : 'none'} /> Ulubione ({countsByView.FAV})
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            {['ALL', 'Prismatic', 'Gold', 'Silver'].map((r) => (
              <button
                key={r}
                type="button"
                className={`pill-btn ${rarityFilter === r ? 'active' : ''}`}
                style={{ fontSize: 11, padding: '3px 9px' }}
                onClick={() => {
                  setRarityFilter(r);
                  setVisibleLimit(36);
                }}
              >
                {r === 'ALL' ? 'Każda rzadkość' : RARITY_PL[r]}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* CLEAN 2-COLUMN WORKBENCH: SCANNABLE LIST + DEDICATED INSPECTOR & COMPARATOR */}
      <div className="cards-studio-split">
        <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filtered.length === 0 ? (
            <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-3)', fontSize: 13 }}>
              Brak kart pasujących do filtra. Spróbuj wybrać inną zakładkę tieru lub wyczyścić wyszukiwanie.
            </div>
          ) : (
            <>
              <div className="cards-clean-grid">
                {visibleList.map((aug) => {
                  const isSel = inspectedAug?.id === aug.id;
                  const isComp = compareId === aug.id;
                  const tierKey = aug.dynamicTier === 'MUST HAVE' ? 'MUST' : aug.dynamicTier;
                  const rColor = RARITY_COLORS[aug.tier] || '#94a3b8';
                  return (
                    <div
                      key={aug.id}
                      className={`card-clean-row ${isSel ? 'selected' : ''} ${aug.isPicked ? 'picked' : ''} ${isComp ? 'compared' : ''}`}
                      onClick={() => setInspectedId(aug.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setInspectedId(aug.id);
                        }
                      }}
                    >
                      <span className="card-rarity-strip" style={{ background: rColor }} />
                      {aug.icon && (
                        <img src={aug.icon} alt="" className="card-clean-ico" loading="lazy" decoding="async" />
                      )}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="card-clean-name">
                          {aug.isFavorite && <Star size={11} fill="#fbbf24" color="#fbbf24" style={{ flexShrink: 0 }} />}
                          <span>{nameFor(aug)}</span>
                        </div>
                        <div className="card-clean-sub">
                          <span style={{ color: rColor }}>{RARITY_PL[aug.tier] || aug.tier}</span>
                          <span>·</span>
                          <span>{aug.score} pkt</span>
                          {aug.aramkit?.winRate ? (
                            <>
                              <span>·</span>
                              <span style={{ color: '#34d399' }}>{aug.aramkit.winRate}% WR</span>
                            </>
                          ) : null}
                        </div>
                      </div>
                      <span className={`tier-badge tier-${tierKey}`} style={{ fontSize: 10, padding: '2px 7px' }}>
                        {tierKey}
                      </span>
                      <button
                        type="button"
                        className={`icon-btn-sm ${aug.isPicked ? 'active-pick' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onTogglePick && onTogglePick(aug.id);
                        }}
                        title={aug.isPicked ? 'Usuń z wybranych w meczu' : 'Dodaj do wybranych w meczu'}
                      >
                        {aug.isPicked ? <Check size={12} /> : <Plus size={12} />}
                      </button>
                    </div>
                  );
                })}
              </div>

              {filtered.length > visibleLimit && (
                <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 4 }}>
                  <button
                    type="button"
                    className="btn btn-xs btn-cyan"
                    onClick={() => setVisibleLimit((prev) => prev + 36)}
                  >
                    Pokaż więcej kart ({filtered.length - visibleLimit} pozostało)
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* RIGHT STICKY INSPECTOR + 2-CARD COMPARATOR */}
        {inspectedAug && (
          <div className="card-surface cards-studio-inspector">
            <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
              {inspectedAug.icon && (
                <img
                  src={inspectedAug.icon}
                  alt=""
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 11,
                    border: `1.5px solid ${RARITY_COLORS[inspectedAug.tier] || 'var(--border-2)'}`,
                    flexShrink: 0
                  }}
                />
              )}
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-1)', lineHeight: 1.25 }}>
                  {nameFor(inspectedAug)}
                </div>
                {languageMode !== 'en_only' && inspectedAug.namePl && inspectedAug.namePl !== inspectedAug.name && (
                  <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 1 }}>
                    {inspectedAug.name}
                  </div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 5, flexWrap: 'wrap' }}>
                  <span
                    className={`tier-badge tier-${inspectedAug.dynamicTier === 'MUST HAVE' ? 'MUST' : inspectedAug.dynamicTier}`}
                    style={{ fontSize: 10.5, padding: '2px 8px' }}
                  >
                    {inspectedAug.dynamicTier}
                  </span>
                  <span style={{ fontSize: 11, fontWeight: 700, color: RARITY_COLORS[inspectedAug.tier] }}>
                    {RARITY_PL[inspectedAug.tier] || inspectedAug.tier}
                  </span>
                  <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--cyan)' }}>
                    {inspectedAug.score} pkt
                  </span>
                </div>
              </div>
            </div>

            {/* QUICK ACTIONS ROW */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`btn btn-xs ${inspectedAug.isPicked ? 'btn-cyan' : ''}`}
                onClick={() => onTogglePick && onTogglePick(inspectedAug.id)}
              >
                {inspectedAug.isPicked ? <Check size={12} /> : <Plus size={12} />}
                {inspectedAug.isPicked ? 'Wybrana' : 'Dodaj do meczu'}
              </button>
              <button
                type="button"
                className={`btn btn-xs ${inspectedAug.isFavorite ? 'btn-cyan' : ''}`}
                onClick={() => onToggleFavorite && onToggleFavorite(inspectedAug.id)}
              >
                <Star size={12} fill={inspectedAug.isFavorite ? 'currentColor' : 'none'} />
                {inspectedAug.isFavorite ? 'Ulubiona' : 'Do ulubionych'}
              </button>
              <button
                type="button"
                className={`btn btn-xs ${compareId === inspectedAug.id ? 'btn-cyan' : ''}`}
                onClick={() =>
                  setCompareId((prev) => (prev === inspectedAug.id ? null : inspectedAug.id))
                }
                title="Przypnij jako Kartę A i kliknij inną kartę, aby porównać je obok siebie"
              >
                <Scale size={12} />
                {compareId === inspectedAug.id ? 'Przypięto (A)' : 'Porównaj'}
              </button>
            </div>

            {/* FULL DESCRIPTION */}
            <div className="card-inspector-desc">{descFor(inspectedAug)}</div>

            {/* WHY IT FITS CURRENT CHAMPION */}
            {Array.isArray(inspectedAug.reasons) && inspectedAug.reasons.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div className="setting-group-label" style={{ marginBottom: 0 }}>
                  Dlaczego pod {champion?.name}:
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {inspectedAug.reasons.slice(0, 5).map((r, idx) => (
                    <span key={idx} className="party-region-pill" style={{ fontSize: 10.5 }}>
                      {r}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* SYNERGY ITEMS */}
            {Array.isArray(inspectedAug.resolvedSynergyItems) && inspectedAug.resolvedSynergyItems.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 8, borderTop: '1px solid var(--border-1)' }}>
                <div className="setting-group-label" style={{ marginBottom: 0 }}>
                  Przedmioty synergiczne:
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {inspectedAug.resolvedSynergyItems.slice(0, 5).map((it) => (
                    <div
                      key={it.key || it.id}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '3px 8px 3px 4px',
                        borderRadius: 7,
                        background: 'var(--bg-2)',
                        border: '1px solid var(--border-1)',
                        fontSize: 11,
                        color: 'var(--text-1)'
                      }}
                    >
                      {it.icon && <img src={it.icon} alt="" style={{ width: 20, height: 20, borderRadius: 4 }} />}
                      <span>{languageMode === 'en_only' ? it.name : it.namePl || it.name}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* SIDE-BY-SIDE 2-CARD COMPARATOR */}
            {compareAug && compareAug.id !== inspectedAug.id && (
              <div className="compare-dock-box">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--cyan)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Scale size={12} /> Porównanie Kart: A vs B
                  </span>
                  <button
                    type="button"
                    className="icon-btn-sm"
                    onClick={() => setCompareId(null)}
                    title="Zamknij porównanie"
                  >
                    <X size={11} />
                  </button>
                </div>
                <div className="compare-two-cols">
                  {[compareAug, inspectedAug].map((ca, idx) => {
                    const other = idx === 0 ? inspectedAug : compareAug;
                    const scoreDiff = (ca.score || 0) - (other.score || 0);
                    const wrDiff = Number(((ca.aramkit?.winRate || 0) - (other.aramkit?.winRate || 0)).toFixed(1));
                    return (
                      <div key={ca.id} className="compare-col-card">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 6 }}>
                          {ca.icon && <img src={ca.icon} alt="" style={{ width: 24, height: 24, borderRadius: 5 }} />}
                          <div style={{ fontSize: 11.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {nameFor(ca)}
                          </div>
                        </div>
                        <div className="compare-metric-row">
                          <span>Ocena</span>
                          <strong style={{ color: scoreDiff > 0 ? '#34d399' : scoreDiff < 0 ? '#f87171' : 'var(--text-1)' }}>
                            {ca.score} pkt {scoreDiff !== 0 ? `(${scoreDiff > 0 ? '+' : ''}${scoreDiff})` : ''}
                          </strong>
                        </div>
                        <div className="compare-metric-row">
                          <span>Tier</span>
                          <strong>{ca.dynamicTier}</strong>
                        </div>
                        <div className="compare-metric-row">
                          <span>Rzadkość</span>
                          <strong style={{ color: RARITY_COLORS[ca.tier] }}>{RARITY_PL[ca.tier] || ca.tier}</strong>
                        </div>
                        <div className="compare-metric-row">
                          <span>Winrate</span>
                          <strong style={{ color: wrDiff > 0 ? '#34d399' : wrDiff < 0 ? '#f87171' : 'var(--text-1)' }}>
                            {ca.aramkit?.winRate ? `${ca.aramkit.winRate}%` : '—'}
                          </strong>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default React.memo(TierListTab);
