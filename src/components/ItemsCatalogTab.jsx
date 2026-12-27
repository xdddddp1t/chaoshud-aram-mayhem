import React, { useState, useMemo } from 'react';
import {
  Search,
  SlidersHorizontal,
  X,
  Plus,
  Sparkles,
  ArrowUpDown,
  Package,
  Download,
  Scale,
  Star,
  LayoutGrid,
  ListOrdered
} from 'lucide-react';
import { ALL_ITEMS, ALL_AUGMENTS } from '../engine/recommender';
import { ITEM_CATEGORIES, getItemCategories } from '../engine/itemCatalog';
import LolStatIcon from './LolStatIcon';

// 100% mapped to all 17 categories in itemCatalog.js -> ZERO missing icons!
const CAT_TO_STAT_ICON = {
  ap: 'ap',
  ad: 'ad',
  crit: 'crit',
  as_onhit: 'as',
  pen_lethality: 'lethality',
  burn: 'ap',
  hp: 'hp',
  armor: 'armor',
  mr: 'mr',
  haste: 'ah',
  mana: 'mana',
  heal_vamp: 'omnivamp',
  anti_heal: 'grievous',
  shield_supp: 'heal',
  ms: 'ms',
  boots: 'ms',
  components: 'gold'
};

const TIER_ORDER = ['S+', 'S', 'A', 'B', 'C', 'D'];
const TIER_RANK = { 'S+': 6, S: 5, A: 4, B: 3, C: 2, D: 1 };

const PRICE_RANGES = [
  { id: 'ALL', label: 'Każda cena' },
  { id: 'COMP', label: '≤ 1400g' },
  { id: 'MID', label: '1401–2700g' },
  { id: 'CORE', label: '2701–3100g' },
  { id: 'EXP', label: '3101g+' }
];

const SORT_OPTIONS = [
  { id: 'tier', label: 'Tier S+ → D' },
  { id: 'wr', label: 'Winrate % ↓' },
  { id: 'pick', label: 'Popularność % ↓' },
  { id: 'price_asc', label: 'Cena ↑' },
  { id: 'price_desc', label: 'Cena ↓' },
  { id: 'name', label: 'Nazwa A–Z' }
];

function itemTierClass(tier) {
  if (tier === 'S+') return 'tier-splus';
  return `tier-${String(tier || 'd').toLowerCase()}`;
}

function assignItemTiers(items) {
  const sCandidates = items
    .filter((it) => !String(it.key || '').startsWith('guardian_s_') && it.aramkit?.tier === 'S')
    .sort(
      (a, b) =>
        (b.aramkit?.winRate || 0) - (a.aramkit?.winRate || 0) ||
        (b.aramkit?.pickRate || 0) - (a.aramkit?.pickRate || 0)
    );
  const sPlusKeys = new Set(sCandidates.slice(0, 5).map((it) => it.key));

  return items.map((it) => {
    const rawTier = it.aramkit?.tier || (Number(it.gold || 0) <= 1400 ? 'C' : 'B');
    const effectiveTier = sPlusKeys.has(it.key) ? 'S+' : rawTier;
    return {
      ...it,
      effectiveTier
    };
  });
}

function ItemsCatalogTab({
  champion,
  selectedBuild,
  languageMode = 'pl_dual',
  favoriteItemKeys = [],
  onToggleFavoriteItem,
  onAddItemToCustomBuild,
  onForceExportItemSet,
  itemSetStatus
}) {
  const [viewMode, setViewMode] = useState('tierlist'); // 'tierlist' | 'catalog'
  const [search, setSearch] = useState('');
  const [selectedCats, setSelectedCats] = useState([]);
  const [catMatchMode, setCatMatchMode] = useState('AND');
  const [priceRange, setPriceRange] = useState('ALL');
  const [sortBy, setSortBy] = useState('tier');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [hideGuardian, setHideGuardian] = useState(true);
  const [activeItemKey, setActiveItemKey] = useState(null);
  const [compareItemKey, setCompareItemKey] = useState(null);

  const favSet = useMemo(() => new Set(favoriteItemKeys || []), [favoriteItemKeys]);

  const enrichedItems = useMemo(() => {
    const withCats = ALL_ITEMS.map((it) => ({
      ...it,
      categories: getItemCategories(it)
    }));
    return assignItemTiers(withCats);
  }, []);

  const catCounts = useMemo(() => {
    const counts = {};
    for (const c of ITEM_CATEGORIES) counts[c.id] = 0;
    for (const it of enrichedItems) {
      if (hideGuardian && String(it.key || '').startsWith('guardian_s_')) continue;
      for (const cid of it.categories) {
        counts[cid] = (counts[cid] || 0) + 1;
      }
    }
    return counts;
  }, [enrichedItems, hideGuardian]);

  const toggleCat = (cid) => {
    setSelectedCats((prev) =>
      prev.includes(cid) ? prev.filter((x) => x !== cid) : [...prev, cid]
    );
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = enrichedItems.filter((it) => {
      if (hideGuardian && String(it.key || '').startsWith('guardian_s_')) return false;
      if (onlyFavorites && !favSet.has(it.key)) return false;
      const g = Number(it.gold || 0);
      if (priceRange === 'COMP' && g > 1400) return false;
      if (priceRange === 'MID' && (g <= 1400 || g > 2700)) return false;
      if (priceRange === 'CORE' && (g <= 2700 || g > 3100)) return false;
      if (priceRange === 'EXP' && g <= 3100) return false;

      if (selectedCats.length > 0) {
        if (catMatchMode === 'AND') {
          if (!selectedCats.every((c) => it.categories.includes(c))) return false;
        } else {
          if (!selectedCats.some((c) => it.categories.includes(c))) return false;
        }
      }

      if (q) {
        const hay = `${it.name || ''} ${it.namePl || ''} ${it.key || ''} ${(it.mechanicTags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'price_asc') return (a.gold || 0) - (b.gold || 0);
      if (sortBy === 'price_desc') return (b.gold || 0) - (a.gold || 0);
      if (sortBy === 'wr') return (b.aramkit?.winRate || 0) - (a.aramkit?.winRate || 0);
      if (sortBy === 'pick') return (b.aramkit?.pickRate || 0) - (a.aramkit?.pickRate || 0);
      if (sortBy === 'name') {
        const na = languageMode === 'en_only' ? a.name : a.namePl || a.name;
        const nb = languageMode === 'en_only' ? b.name : b.namePl || b.name;
        return na.localeCompare(nb, 'pl');
      }
      const ta = TIER_RANK[a.effectiveTier] || 0;
      const tb = TIER_RANK[b.effectiveTier] || 0;
      if (tb !== ta) return tb - ta;
      return (b.aramkit?.winRate || 0) - (a.aramkit?.winRate || 0) || (b.gold || 0) - (a.gold || 0);
    });

    return list;
  }, [enrichedItems, hideGuardian, onlyFavorites, favSet, priceRange, selectedCats, catMatchMode, search, sortBy, languageMode]);

  const itemsByTier = useMemo(() => {
    const groups = { 'S+': [], S: [], A: [], B: [], C: [], D: [] };
    for (const it of filteredItems) {
      const t = groups[it.effectiveTier] ? it.effectiveTier : 'D';
      groups[t].push(it);
    }
    return groups;
  }, [filteredItems]);

  const visibleTotalCount = useMemo(
    () =>
      hideGuardian
        ? enrichedItems.filter((it) => !String(it.key || '').startsWith('guardian_s_')).length
        : enrichedItems.length,
    [enrichedItems, hideGuardian]
  );

  const activeItem = useMemo(
    () => filteredItems.find((x) => x.key === activeItemKey) || filteredItems[0] || null,
    [filteredItems, activeItemKey]
  );

  const compareItem = useMemo(
    () => (compareItemKey ? enrichedItems.find((x) => x.key === compareItemKey) || null : null),
    [enrichedItems, compareItemKey]
  );

  const itemSynergyAugments = useMemo(() => {
    if (!activeItem) return [];
    const k = activeItem.key;
    const itemMtags = new Set(activeItem.mechanicTags || []);
    return ALL_AUGMENTS.filter((a) => Array.isArray(a.synergyItems) && a.synergyItems.includes(k))
      .concat(
        ALL_AUGMENTS.filter((a) => {
          if (Array.isArray(a.synergyItems) && a.synergyItems.includes(k)) return false;
          const m = a.mechanicTags || [];
          return m.filter((t) => itemMtags.has(t)).length >= 2;
        }).slice(0, 6)
      )
      .slice(0, 8);
  }, [activeItem]);

  const labelFor = (it) => (languageMode === 'en_only' ? it.name : it.namePl || it.name);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
      {/* HEADER + MODE SWITCHER + FILTERS */}
      <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h1 className="vodka-page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Package size={17} color="var(--cyan)" />
              Przedmioty · Tier Lista S+..D
              <span className="vodka-page-sub">· {filteredItems.length} / {visibleTotalCount}</span>
            </h1>
            <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>
              Przeglądaj przedmioty w tierach S+ / S / A / B / C / D, filtruj po kategoriach z ikonami LoL i dodawaj ulubione ★.
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`pill-btn ${viewMode === 'tierlist' ? 'active' : ''}`}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
              onClick={() => setViewMode('tierlist')}
            >
              <ListOrdered size={12} /> Tier Lista
            </button>
            <button
              type="button"
              className={`pill-btn ${viewMode === 'catalog' ? 'active' : ''}`}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
              onClick={() => setViewMode('catalog')}
            >
              <LayoutGrid size={12} /> Katalog
            </button>
            <button
              type="button"
              className={`pill-btn ${onlyFavorites ? 'active' : ''}`}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
              onClick={() => setOnlyFavorites((v) => !v)}
            >
              <Star size={11} color="#fbbf24" fill={onlyFavorites ? '#fbbf24' : 'none'} /> Ulubione ({favSet.size})
            </button>
            {onForceExportItemSet && (
              <button type="button" className="btn btn-xs" onClick={onForceExportItemSet}>
                <Download size={12} />
                {itemSetStatus?.ok ? 'Zestawy LoL ✓' : 'Eksportuj LoL'}
              </button>
            )}
          </div>
        </div>

        {/* SEARCH + PRICE + SORT */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div className="search-wrap" style={{ flex: 1, minWidth: 210 }}>
            <Search size={14} className="search-icon" />
            <input
              className="search-input"
              placeholder="Szukaj przedmiotu PL / EN..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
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

          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
            {PRICE_RANGES.map((pr) => (
              <button
                key={pr.id}
                type="button"
                className={`pill-btn ${priceRange === pr.id ? 'active' : ''}`}
                style={{ fontSize: 11, padding: '4px 9px' }}
                onClick={() => setPriceRange(pr.id)}
              >
                {pr.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <ArrowUpDown size={13} color="var(--text-3)" />
            <select
              className="clean-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* ALL 17 CATEGORIES — EVERY SINGLE ONE HAS ITS 1:1 OFFICIAL LOL ICON! */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 9, borderTop: '1px solid var(--border-1)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 700, color: 'var(--text-3)' }}>
              <SlidersHorizontal size={12} /> Kategorie (kliknij wiele naraz):
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`pill-btn ${catMatchMode === 'AND' ? 'active' : ''}`}
                style={{ fontSize: 11, padding: '3px 10px' }}
                onClick={() => setCatMatchMode('AND')}
              >
                Wszystkie (I)
              </button>
              <button
                type="button"
                className={`pill-btn ${catMatchMode === 'OR' ? 'active' : ''}`}
                style={{ fontSize: 11, padding: '3px 10px' }}
                onClick={() => setCatMatchMode('OR')}
              >
                Dowolna (LUB)
              </button>
              <button
                type="button"
                className={`pill-btn ${hideGuardian ? 'active' : ''}`}
                style={{ fontSize: 11, padding: '3px 10px' }}
                onClick={() => setHideGuardian((v) => !v)}
              >
                Ukryj Guardian
              </button>
              {selectedCats.length > 0 && (
                <button
                  type="button"
                  className="btn btn-xs btn-danger"
                  onClick={() => setSelectedCats([])}
                >
                  <X size={11} /> Wyczyść ({selectedCats.length})
                </button>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            {ITEM_CATEGORIES.map((c) => {
              const active = selectedCats.includes(c.id);
              const statKey = CAT_TO_STAT_ICON[c.id] || 'gold';
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`pill-btn ${active ? 'active' : ''}`}
                  style={{ fontSize: 11, padding: '4px 10px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  onClick={() => toggleCat(c.id)}
                >
                  <LolStatIcon stat={statKey} size={14} />
                  <span>{c.label}</span>
                  <span style={{ opacity: 0.65 }}>({catCounts[c.id] || 0})</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* MAIN 2-COLUMN SPLIT: TIER BOARD / CATALOG + STICKY INSPECTOR */}
      <div className="cards-studio-split">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filteredItems.length === 0 ? (
            <div className="card-surface" style={{ padding: 28, textAlign: 'center', color: 'var(--text-3)', fontSize: 13 }}>
              Brak przedmiotów spełniających wybrane filtry.
            </div>
          ) : viewMode === 'tierlist' ? (
            <div className="item-tier-board">
              {TIER_ORDER.map((tier) => {
                const list = itemsByTier[tier] || [];
                if (!list.length) return null;
                return (
                  <div key={tier} className="item-tier-lane">
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, paddingTop: 2 }}>
                      <span className={`tier-badge ${itemTierClass(tier)}`} style={{ minWidth: 46, height: 30, fontSize: 13, letterSpacing: '0.03em' }}>
                        {tier}
                      </span>
                      <span style={{ fontSize: 10, color: 'var(--text-3)', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{list.length}</span>
                    </div>

                    <div className="item-tier-cells">
                      {list.map((it) => {
                        const isSel = activeItem?.key === it.key;
                        const isFav = favSet.has(it.key);
                        return (
                          <div
                            key={it.key}
                            role="button"
                            tabIndex={0}
                            className={`item-tier-cell ${isSel ? 'active' : ''}`}
                            onClick={() => setActiveItemKey(it.key)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setActiveItemKey(it.key);
                              }
                            }}
                          >
                            {it.icon && <img src={it.icon} alt="" loading="lazy" />}
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-1)', whiteSpace: 'nowrap', maxWidth: 138, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {labelFor(it)}
                              </div>
                              <div style={{ fontSize: 10, color: 'var(--text-3)', fontVariantNumeric: 'tabular-nums' }}>
                                {it.gold ? `${it.gold}g` : ''}
                                {it.aramkit?.winRate ? ` · ${it.aramkit.winRate}%` : ''}
                              </div>
                            </div>
                            {onToggleFavoriteItem && (
                              <button
                                type="button"
                                className={`fav-star-btn ${isFav ? 'is-fav' : ''}`}
                                style={{ width: 22, height: 22 }}
                                title={isFav ? 'Usuń z ulubionych' : 'Dodaj do ulubionych ★'}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleFavoriteItem(it.key);
                                }}
                              >
                                <Star size={11} fill={isFav ? 'currentColor' : 'none'} />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="card-surface">
              <div className="cards-clean-grid">
                {filteredItems.map((it) => {
                  const isSel = activeItem?.key === it.key;
                  const isFav = favSet.has(it.key);
                  return (
                    <div
                      key={it.key}
                      role="button"
                      tabIndex={0}
                      className={`card-clean-row ${isSel ? 'selected' : ''}`}
                      onClick={() => setActiveItemKey(it.key)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setActiveItemKey(it.key);
                        }
                      }}
                    >
                      {it.icon && <img src={it.icon} alt="" loading="lazy" className="card-clean-ico" />}
                      <div className="card-clean-info">
                        <div className="card-clean-name">
                          <span>{labelFor(it)}</span>
                          {isFav && <Star size={11} color="#fbbf24" fill="#fbbf24" />}
                        </div>
                        <div className="card-clean-meta">
                          <span>{it.gold || 0}g</span>
                          {it.aramkit?.winRate ? <span>· {it.aramkit.winRate}% WR</span> : null}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                        {onToggleFavoriteItem && (
                          <button
                            type="button"
                            className={`fav-star-btn ${isFav ? 'is-fav' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleFavoriteItem(it.key);
                            }}
                          >
                            <Star size={12} fill={isFav ? 'currentColor' : 'none'} />
                          </button>
                        )}
                        <span className={`tier-badge ${itemTierClass(it.effectiveTier)}`}>
                          {it.effectiveTier}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* STICKY ITEM INSPECTOR + 2-ITEM COMPARATOR */}
        <div className="card-surface cards-inspector-sticky" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {activeItem ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                {activeItem.icon && (
                  <img
                    src={activeItem.icon}
                    alt={labelFor(activeItem)}
                    style={{ width: 48, height: 48, borderRadius: 10, border: '1px solid var(--border-2)', flexShrink: 0 }}
                  />
                )}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-1)' }}>
                      {labelFor(activeItem)}
                    </span>
                    <span className={`tier-badge ${itemTierClass(activeItem.effectiveTier)}`}>
                      {activeItem.effectiveTier}
                    </span>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 2 }}>
                    {activeItem.name} · <strong style={{ color: '#fbbf24' }}>{activeItem.gold || 0}g</strong>
                    {activeItem.aramkit?.winRate ? ` · ${activeItem.aramkit.winRate}% WR` : ''}
                    {activeItem.aramkit?.pickRate ? ` · ${activeItem.aramkit.pickRate}% PR` : ''}
                  </div>
                </div>
              </div>

              {activeItem.categories?.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {activeItem.categories.map((cid) => {
                    const cat = ITEM_CATEGORIES.find((x) => x.id === cid);
                    if (!cat) return null;
                    return (
                      <span
                        key={cid}
                        className="pill-tag"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                      >
                        <LolStatIcon stat={CAT_TO_STAT_ICON[cid] || 'gold'} size={12} />
                        {cat.label}
                      </span>
                    );
                  })}
                </div>
              )}

              {activeItem.plainDesc && (
                <div
                  style={{
                    fontSize: 12,
                    color: 'var(--text-2)',
                    lineHeight: 1.5,
                    padding: '9px 11px',
                    borderRadius: 9,
                    background: 'var(--bg-0)',
                    border: '1px solid var(--border-1)'
                  }}
                >
                  {activeItem.plainDesc}
                </div>
              )}

              {itemSynergyAugments.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div className="setting-group-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <Sparkles size={11} color="var(--cyan)" /> Synergiczne karty Mayhem
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                    {itemSynergyAugments.map((aug) => (
                      <span key={aug.id} className="cyan-chip">
                        {languageMode === 'en_only' ? aug.name : aug.namePl || aug.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, paddingTop: 6, borderTop: '1px solid var(--border-1)' }}>
                {onToggleFavoriteItem && (
                  <button
                    type="button"
                    className={`btn btn-sm ${favSet.has(activeItem.key) ? 'btn-cyan' : ''}`}
                    onClick={() => onToggleFavoriteItem(activeItem.key)}
                  >
                    <Star size={12} fill={favSet.has(activeItem.key) ? 'currentColor' : 'none'} />
                    {favSet.has(activeItem.key) ? 'W ulubionych' : 'Dodaj ★'}
                  </button>
                )}
                {onAddItemToCustomBuild && (
                  <button
                    type="button"
                    className="btn btn-sm btn-cyan"
                    onClick={() => onAddItemToCustomBuild(activeItem.key)}
                    title={`Dodaj ${labelFor(activeItem)} do buildu ${selectedBuild?.name || ''}`}
                  >
                    <Plus size={12} /> Do buildu ({champion?.name})
                  </button>
                )}
                <button
                  type="button"
                  className={`btn btn-sm ${compareItemKey === activeItem.key ? 'btn-cyan' : ''}`}
                  onClick={() =>
                    setCompareItemKey((prev) => (prev === activeItem.key ? null : activeItem.key))
                  }
                >
                  <Scale size={12} />
                  {compareItemKey === activeItem.key ? 'Anuluj porównanie' : 'Porównaj (A vs B)'}
                </button>
              </div>

              {compareItem && compareItem.key !== activeItem.key && (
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
                      Porównanie: A vs B
                    </span>
                    <button type="button" className="icon-btn-sm" onClick={() => setCompareItemKey(null)}>
                      <X size={11} />
                    </button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    {[compareItem, activeItem].map((item) => (
                      <div
                        key={item.key}
                        style={{
                          padding: '8px 9px',
                          borderRadius: 8,
                          background: 'var(--bg-2)',
                          border: '1px solid var(--border-1)'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          {item.icon && (
                            <img src={item.icon} alt="" style={{ width: 22, height: 22, borderRadius: 5 }} />
                          )}
                          <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-1)' }}>
                            {labelFor(item)}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 5 }}>
                          <span className={`tier-badge ${itemTierClass(item.effectiveTier)}`}>
                            {item.effectiveTier}
                          </span>
                          <span style={{ fontSize: 11, color: '#fbbf24', fontWeight: 700 }}>
                            {item.gold || 0}g
                          </span>
                        </div>
                        {item.aramkit?.winRate ? (
                          <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 3 }}>
                            WR: {item.aramkit.winRate}% · PR: {item.aramkit.pickRate || '—'}%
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
              Kliknij przedmiot po lewej, aby zobaczyć szczegóły i synergie kart.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default React.memo(ItemsCatalogTab);
