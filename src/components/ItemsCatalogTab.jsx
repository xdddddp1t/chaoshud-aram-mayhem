import React, { useState, useMemo } from 'react';
import {
  Search,
  SlidersHorizontal,
  X,
  Plus,
  Sparkles,
  Package,
  Download,
  Scale,
  Star
} from 'lucide-react';
import { ALL_ITEMS, ALL_AUGMENTS } from '../engine/recommender';
import { ITEM_CATEGORIES, getItemCategories } from '../engine/itemCatalog';
import { onIconError } from '../utils/ddragon';
import LolStatIcon from './LolStatIcon';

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

const PRICE_RANGES = [
  { id: 'ALL', label: 'Cena: Wszystkie' },
  { id: 'COMP', label: '≤ 1400g' },
  { id: 'MID', label: '1401–2700g' },
  { id: 'CORE', label: '2701–3100g' },
  { id: 'EXP', label: '3101g+' }
];

const SORT_OPTIONS = [
  { id: 'price_desc', label: 'Cena ↓' },
  { id: 'price_asc', label: 'Cena ↑' },
  { id: 'name', label: 'Nazwa A–Z' }
];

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
  const [search, setSearch] = useState('');
  const [selectedCats, setSelectedCats] = useState([]);
  const [catMatchMode, setCatMatchMode] = useState('AND');
  const [priceRange, setPriceRange] = useState('ALL');
  const [sortBy, setSortBy] = useState('price_desc');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [hideGuardian, setHideGuardian] = useState(true);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [activeItemKey, setActiveItemKey] = useState(null);
  const [compareItemKey, setCompareItemKey] = useState(null);

  const favSet = useMemo(() => new Set(favoriteItemKeys || []), [favoriteItemKeys]);

  const enrichedItems = useMemo(
    () =>
      ALL_ITEMS.map((it) => ({
        ...it,
        categories: getItemCategories(it)
      })),
    []
  );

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
      if (sortBy === 'name') {
        const na = languageMode === 'en_only' ? a.name : a.namePl || a.name;
        const nb = languageMode === 'en_only' ? b.name : b.namePl || b.name;
        return na.localeCompare(nb, 'pl');
      }
      return (b.gold || 0) - (a.gold || 0) || (a.namePl || a.name || '').localeCompare(b.namePl || b.name || '', 'pl');
    });

    return list;
  }, [enrichedItems, hideGuardian, onlyFavorites, favSet, priceRange, selectedCats, catMatchMode, search, sortBy, languageMode]);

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
  const activeFilterCount = selectedCats.length + (!hideGuardian ? 1 : 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* SINGLE COMPACT TOP BAR + COLLAPSIBLE CATEGORIES DRAWER */}
      <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '12px 16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, marginRight: 4 }}>
            <Package size={16} color="var(--cyan)" />
            <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-1)' }}>Przedmioty</span>
            <span style={{ fontSize: 12, color: 'var(--text-3)' }}>({filteredItems.length})</span>
          </div>

          <div className="search-wrap" style={{ flex: 1, minWidth: 190 }}>
            <Search size={14} className="search-icon" />
            <input
              className="search-input"
              style={{ height: 34, fontSize: 12 }}
              placeholder="Szukaj przedmiotu..."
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

          <select
            className="clean-select"
            style={{ height: 34, fontSize: 12 }}
            value={priceRange}
            onChange={(e) => setPriceRange(e.target.value)}
          >
            {PRICE_RANGES.map((pr) => (
              <option key={pr.id} value={pr.id}>
                {pr.label}
              </option>
            ))}
          </select>

          <select
            className="clean-select"
            style={{ height: 34, fontSize: 12 }}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            className={`pill-btn ${onlyFavorites ? 'active' : ''}`}
            style={{ height: 34, padding: '0 11px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
            onClick={() => setOnlyFavorites((v) => !v)}
          >
            <Star size={12} color="#fbbf24" fill={onlyFavorites ? '#fbbf24' : 'none'} /> ({favSet.size})
          </button>

          <button
            type="button"
            className={`pill-btn ${filtersOpen || activeFilterCount > 0 ? 'active' : ''}`}
            style={{ height: 34, padding: '0 12px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 6 }}
            onClick={() => setFiltersOpen((v) => !v)}
          >
            <SlidersHorizontal size={13} />
            <span>Filtry{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
          </button>

          {onForceExportItemSet && (
            <button type="button" className="btn btn-xs" style={{ height: 34 }} onClick={onForceExportItemSet}>
              <Download size={12} />
              {itemSetStatus?.ok ? 'LoL ✓' : 'Eksportuj'}
            </button>
          )}
        </div>

        {/* COLLAPSIBLE CATEGORIES DRAWER */}
        {filtersOpen && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 10, borderTop: '1px solid var(--border-1)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`pill-btn ${catMatchMode === 'AND' ? 'active' : ''}`}
                  style={{ fontSize: 12, padding: '4px 10px' }}
                  onClick={() => setCatMatchMode('AND')}
                >
                  Wszystkie (I)
                </button>
                <button
                  type="button"
                  className={`pill-btn ${catMatchMode === 'OR' ? 'active' : ''}`}
                  style={{ fontSize: 12, padding: '4px 10px' }}
                  onClick={() => setCatMatchMode('OR')}
                >
                  Dowolna (LUB)
                </button>
                <button
                  type="button"
                  className={`pill-btn ${hideGuardian ? 'active' : ''}`}
                  style={{ fontSize: 12, padding: '4px 10px' }}
                  onClick={() => setHideGuardian((v) => !v)}
                >
                  Ukryj Guardian
                </button>
              </div>
              {selectedCats.length > 0 && (
                <button
                  type="button"
                  className="btn btn-xs btn-danger"
                  onClick={() => setSelectedCats([])}
                >
                  <X size={12} /> Wyczyść ({selectedCats.length})
                </button>
              )}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {ITEM_CATEGORIES.map((c) => {
                const active = selectedCats.includes(c.id);
                const statKey = CAT_TO_STAT_ICON[c.id] || 'gold';
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={`pill-btn ${active ? 'active' : ''}`}
                    style={{ fontSize: 12, padding: '4px 10px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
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
        )}
      </div>

      {/* CLEAN 2-COLUMN SPLIT: CATALOG GRID + STICKY INSPECTOR (NO TIER LIST, NO WR%) */}
      <div className="cards-studio-split">
        <div className="card-surface">
          {filteredItems.length === 0 ? (
            <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-3)', fontSize: 13 }}>
              Brak przedmiotów dla wybranych filtrów.
            </div>
          ) : (
            <div className="cards-clean-grid">
              {filteredItems.map((it) => {
                const isSel = activeItem?.key === it.key;
                const isFav = favSet.has(it.key);
                return (
                  <div
                    key={it.key}
                    role="button"
                    tabIndex={0}
                    title={it.plainDesc || labelFor(it)}
                    className={`card-clean-row ${isSel ? 'selected' : ''}`}
                    onClick={() => setActiveItemKey(it.key)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setActiveItemKey(it.key);
                      }
                    }}
                  >
                    {it.icon && (
                      <img
                        src={it.icon}
                        alt=""
                        loading="lazy"
                        onError={onIconError}
                        className="card-clean-ico"
                      />
                    )}
                    <div className="card-clean-info">
                      <div className="card-clean-name">
                        <span>{labelFor(it)}</span>
                      </div>
                      <div className="card-clean-meta">
                        <span style={{ color: '#fbbf24', fontWeight: 700 }}>{it.gold || 0}g</span>
                      </div>
                    </div>
                    {onToggleFavoriteItem && (
                      <button
                        type="button"
                        className={`fav-star-btn ${isFav ? 'is-fav' : ''}`}
                        title={isFav ? 'Usuń z ulubionych' : 'Dodaj do ulubionych'}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavoriteItem(it.key);
                        }}
                      >
                        <Star size={13} fill={isFav ? 'currentColor' : 'none'} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* STICKY ITEM INSPECTOR + 2-ITEM COMPARATOR */}
        <div className="card-surface cards-inspector-sticky" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {activeItem ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                {activeItem.icon && (
                  <img
                    src={activeItem.icon}
                    alt={labelFor(activeItem)}
                    loading="lazy"
                    onError={onIconError}
                    style={{ width: 48, height: 48, borderRadius: 10, border: '1px solid var(--border-2)', flexShrink: 0 }}
                  />
                )}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-1)' }}>
                    {labelFor(activeItem)}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>
                    {activeItem.name} · <strong style={{ color: '#fbbf24' }}>{activeItem.gold || 0}g</strong>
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
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12 }}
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
                    fontSize: 12.5,
                    color: 'var(--text-2)',
                    lineHeight: 1.5,
                    padding: '10px 12px',
                    borderRadius: 9,
                    background: 'var(--bg-0)',
                    border: '1px solid var(--border-1)'
                  }}
                >
                  {activeItem.plainDesc}
                </div>
              )}

              {itemSynergyAugments.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div className="setting-group-label" style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
                    <Sparkles size={12} color="var(--cyan)" /> Synergiczne karty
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
                    {favSet.has(activeItem.key) ? 'Ulubiony' : 'Ulubione'}
                  </button>
                )}
                {onAddItemToCustomBuild && (
                  <button
                    type="button"
                    className="btn btn-sm btn-cyan"
                    onClick={() => onAddItemToCustomBuild(activeItem.key)}
                    title={`Dodaj ${labelFor(activeItem)} do buildu ${selectedBuild?.name || ''}`}
                  >
                    <Plus size={12} /> Do buildu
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
                  {compareItemKey === activeItem.key ? 'Anuluj' : 'Porównaj'}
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
                    <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--cyan)', textTransform: 'uppercase' }}>
                      Porównanie A vs B
                    </span>
                    <button type="button" className="icon-btn-sm" onClick={() => setCompareItemKey(null)}>
                      <X size={12} />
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
                            <img
                              src={item.icon}
                              alt=""
                              loading="lazy"
                              onError={onIconError}
                              style={{ width: 24, height: 24, borderRadius: 5 }}
                            />
                          )}
                          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-1)' }}>
                            {labelFor(item)}
                          </span>
                        </div>
                        <div style={{ fontSize: 12, color: '#fbbf24', fontWeight: 700, marginTop: 5 }}>
                          {item.gold || 0}g
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div style={{ fontSize: 12.5, color: 'var(--text-3)' }}>
              Wybierz przedmiot z listy.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default React.memo(ItemsCatalogTab);
