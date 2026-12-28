import React, { useState, useMemo, useEffect } from 'react';
import { Search, X, Plus, Sparkles, Package, Download, Star } from 'lucide-react';
import { ALL_ITEMS, ALL_AUGMENTS } from '../engine/recommender';
import { ITEM_CATEGORIES, getItemCategories } from '../engine/itemCatalog';
import { onIconError } from '../utils/ddragon';
import LolStatIcon from './LolStatIcon';

const CAT_ICON = {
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
  boots: 'ms'
};

const PRICE_RANGES = [
  ['ALL', 'Cena: Wszystkie'],
  ['COMP', '≤ 1400g'],
  ['MID', '1401–2700g'],
  ['CORE', '2701–3100g'],
  ['EXP', '3101g+']
];

const SORT_OPTIONS = [
  ['price_desc', 'Cena ↓'],
  ['price_asc', 'Cena ↑'],
  ['name', 'Nazwa A–Z']
];

function ItemsCatalogTab({
  champion,
  selectedBuild,
  languageMode = 'pl_dual',
  favoriteItemKeys = [],
  onToggleFavoriteItem,
  onAddItemToCustomBuild,
  onForceExportItemSet,
  itemSetStatus,
  resetSeq = 0
}) {
  const [search, setSearch] = useState('');
  const [selectedCats, setSelectedCats] = useState([]);
  const [catMatchMode, setCatMatchMode] = useState('AND');
  const [priceRange, setPriceRange] = useState('ALL');
  const [sortBy, setSortBy] = useState('price_desc');
  const [onlyFav, setOnlyFav] = useState(false);
  const [activeKey, setActiveKey] = useState(null);

  // Cleanly reset Baza -> Przedmioty filters & active detail panel when a match finishes
  useEffect(() => {
    if (!resetSeq) return;
    setSearch('');
    setSelectedCats([]);
    setCatMatchMode('AND');
    setPriceRange('ALL');
    setSortBy('price_desc');
    setOnlyFav(false);
    setActiveKey(null);
  }, [resetSeq]);

  const favSet = useMemo(() => new Set(favoriteItemKeys || []), [favoriteItemKeys]);
  const labelFor = (it) => (languageMode === 'en_only' ? it.name : it.namePl || it.name);

  const enriched = useMemo(
    () =>
      ALL_ITEMS.filter((it) => !String(it.key || '').startsWith('guardian_s_')).map((it) => ({
        ...it,
        categories: getItemCategories(it)
      })),
    []
  );

  const toggleCat = (cid) =>
    setSelectedCats((prev) => (prev.includes(cid) ? prev.filter((x) => x !== cid) : [...prev, cid]));

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = enriched.filter((it) => {
      if (onlyFav && !favSet.has(it.key)) return false;
      const g = Number(it.gold || 0);
      if (priceRange === 'COMP' && g > 1400) return false;
      if (priceRange === 'MID' && (g <= 1400 || g > 2700)) return false;
      if (priceRange === 'CORE' && (g <= 2700 || g > 3100)) return false;
      if (priceRange === 'EXP' && g <= 3100) return false;
      if (selectedCats.length > 0) {
        const ok =
          catMatchMode === 'AND'
            ? selectedCats.every((c) => it.categories.includes(c))
            : selectedCats.some((c) => it.categories.includes(c));
        if (!ok) return false;
      }
      if (q) {
        const hay = `${it.name || ''} ${it.namePl || ''} ${it.plainDesc || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'price_asc') return (a.gold || 0) - (b.gold || 0);
      if (sortBy === 'name') return labelFor(a).localeCompare(labelFor(b), 'pl');
      return (b.gold || 0) - (a.gold || 0) || labelFor(a).localeCompare(labelFor(b), 'pl');
    });
    return list;
  }, [enriched, onlyFav, favSet, priceRange, selectedCats, catMatchMode, search, sortBy, languageMode]);

  const activeItem = useMemo(
    () => filtered.find((x) => x.key === activeKey) || filtered[0] || null,
    [filtered, activeKey]
  );

  const synergyAugments = useMemo(() => {
    if (!activeItem) return [];
    const k = activeItem.key;
    const mtags = new Set(activeItem.mechanicTags || []);
    return ALL_AUGMENTS.filter(
      (a) =>
        (Array.isArray(a.synergyItems) && a.synergyItems.includes(k)) ||
        (a.mechanicTags || []).filter((t) => mtags.has(t)).length >= 2
    ).slice(0, 6);
  }, [activeItem]);

  return (
    <div className="v31-page tab-view-enter">
      {/* CLEAN TOP BAR + VISIBLE CATEGORY FILTER CHIPS (NO TIER LIST, NO WR%) */}
      <div className="v31-card" style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '12px 16px' }}>
        <div className="v31-row-between">
          <div className="v31-row">
            <Package size={15} color="var(--accent, #f2f3f5)" />
            <span className="v31-title" style={{ fontSize: 15 }}>Przedmioty</span>
            <span className="v31-muted">({filtered.length})</span>
          </div>

          <div className="v31-row">
            <div className="v31-search" style={{ width: 200 }}>
              <Search size={13} />
              <input
                placeholder="Szukaj przedmiotu..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button type="button" className="v31-search-clear" onClick={() => setSearch('')}>
                  <X size={12} />
                </button>
              )}
            </div>

            <select className="v31-select" value={priceRange} onChange={(e) => setPriceRange(e.target.value)}>
              {PRICE_RANGES.map(([id, lbl]) => (
                <option key={id} value={id}>{lbl}</option>
              ))}
            </select>

            <select className="v31-select" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              {SORT_OPTIONS.map(([id, lbl]) => (
                <option key={id} value={id}>{lbl}</option>
              ))}
            </select>

            <button
              type="button"
              className={`v31-chip ${onlyFav ? 'active' : ''}`}
              onClick={() => setOnlyFav((v) => !v)}
            >
              <Star size={12} color="#fbbf24" fill={onlyFav ? '#fbbf24' : 'none'} /> ({favSet.size})
            </button>

            {onForceExportItemSet && (
              <button type="button" className="v31-btn" onClick={onForceExportItemSet}>
                <Download size={12} /> {itemSetStatus?.ok ? 'LoL ✓' : 'Eksportuj'}
              </button>
            )}
          </div>
        </div>

        <div className="v31-filter-bar" style={{ justifyContent: 'flex-start', gap: 6 }}>
          <button
            type="button"
            className={`v31-chip ${selectedCats.length === 0 ? 'active' : ''}`}
            onClick={() => setSelectedCats([])}
          >
            Wszystkie
          </button>
          {ITEM_CATEGORIES.filter((c) => c.id !== 'components').map((c) => (
            <button
              key={c.id}
              type="button"
              className={`v31-chip ${selectedCats.includes(c.id) ? 'active' : ''}`}
              onClick={() => toggleCat(c.id)}
            >
              <LolStatIcon stat={CAT_ICON[c.id] || 'gold'} size={13} />
              <span>{c.label}</span>
            </button>
          ))}
          {selectedCats.length > 1 && (
            <button
              type="button"
              className="v31-chip"
              onClick={() => setCatMatchMode((m) => (m === 'AND' ? 'OR' : 'AND'))}
            >
              Tryb: {catMatchMode === 'AND' ? 'I' : 'LUB'}
            </button>
          )}
        </div>
      </div>

      {/* 2-COLUMN WORKBENCH: 4-COL 54PX ICON GRID + 316PX RIGHT DESCRIPTION PANEL */}
      <div className="v31-split">
        <div className="v31-card" style={{ padding: 14 }}>
          {filtered.length === 0 ? (
            <div className="v31-muted" style={{ textAlign: 'center', padding: 28 }}>
              Brak przedmiotów dla wybranych filtrów.
            </div>
          ) : (
            <div className="v31-items-grid">
              {filtered.map((it) => {
                const isSel = activeItem?.key === it.key;
                const isFav = favSet.has(it.key);
                return (
                  <button
                    key={it.key}
                    type="button"
                    className={`v31-tile ${isSel ? 'selected' : ''}`}
                    onClick={() => setActiveKey(it.key)}
                    title={it.plainDesc || labelFor(it)}
                  >
                    <div className="v31-tile-ico">
                      {it.icon && <img src={it.icon} alt="" loading="lazy" onError={onIconError} />}
                      {isFav && (
                        <span className="v31-tile-badge">
                          <Star size={10} color="#fbbf24" fill="#fbbf24" />
                        </span>
                      )}
                    </div>
                    <span className="v31-tile-name">{labelFor(it)}</span>
                    <span className="v31-tile-gold">{it.gold || 0}g</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <aside className="v31-inspector">
          {activeItem ? (
            <>
              <div className="v31-row" style={{ gap: 12, flexWrap: 'nowrap' }}>
                {activeItem.icon && (
                  <img
                    src={activeItem.icon}
                    alt={labelFor(activeItem)}
                    onError={onIconError}
                    style={{ width: 46, height: 46, borderRadius: 11, border: '1px solid var(--border-2)', flexShrink: 0 }}
                  />
                )}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-1)' }}>
                    {labelFor(activeItem)}
                  </div>
                  <div className="v31-muted" style={{ marginTop: 2 }}>
                    {activeItem.name} · <strong style={{ color: '#f3c48f' }}>{activeItem.gold || 0}g</strong>
                  </div>
                </div>
              </div>

              {activeItem.categories?.length > 0 && (
                <div className="v31-row" style={{ gap: 5 }}>
                  {activeItem.categories.map((cid) => {
                    const cat = ITEM_CATEGORIES.find((x) => x.id === cid);
                    return cat ? (
                      <span key={cid} className="v31-chip" style={{ height: 24, fontSize: 11 }}>
                        <LolStatIcon stat={CAT_ICON[cid] || 'gold'} size={12} /> {cat.label}
                      </span>
                    ) : null;
                  })}
                </div>
              )}

              {activeItem.plainDesc && <div className="v31-desc-box">{activeItem.plainDesc}</div>}

              {synergyAugments.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <span className="v31-label">
                    <Sparkles size={11} style={{ verticalAlign: '-1px', marginRight: 4 }} />
                    Synergiczne karty
                  </span>
                  <div className="v31-row" style={{ gap: 5 }}>
                    {synergyAugments.map((aug) => (
                      <span key={aug.id} className="v31-chip" style={{ height: 24, fontSize: 11 }}>
                        {languageMode === 'en_only' ? aug.name : aug.namePl || aug.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="v31-row" style={{ paddingTop: 6, borderTop: '1px solid var(--border-1)' }}>
                {onAddItemToCustomBuild && (
                  <button
                    type="button"
                    className="v31-btn primary"
                    style={{ flex: 1, justifyContent: 'center' }}
                    onClick={() => onAddItemToCustomBuild(activeItem.key)}
                    title={`Dodaj do buildu ${selectedBuild?.name || champion?.name || ''}`}
                  >
                    <Plus size={13} /> Do buildu ({champion?.name})
                  </button>
                )}
                {onToggleFavoriteItem && (
                  <button
                    type="button"
                    className={`v31-btn ${favSet.has(activeItem.key) ? 'primary' : ''}`}
                    onClick={() => onToggleFavoriteItem(activeItem.key)}
                    title="Dodaj / usuń z ulubionych"
                  >
                    <Star size={13} fill={favSet.has(activeItem.key) ? 'currentColor' : 'none'} />
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="v31-muted">Kliknij przedmiot po lewej, aby zobaczyć opis.</div>
          )}
        </aside>
      </div>
    </div>
  );
}

export default React.memo(ItemsCatalogTab);
