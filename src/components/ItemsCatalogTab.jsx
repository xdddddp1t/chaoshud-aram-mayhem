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
  Scale
} from 'lucide-react';
import { ALL_ITEMS, ALL_AUGMENTS } from '../engine/recommender';
import { ITEM_CATEGORIES, getItemCategories } from '../engine/itemCatalog';
import LolStatIcon from './LolStatIcon';

const CAT_TO_STAT_ICON = {
  ap: 'ap',
  ad: 'ad',
  as: 'as',
  crit: 'crit',
  lethality: 'lethality',
  mpen: 'mpen',
  hp: 'hp',
  armor: 'armor',
  mr: 'mr',
  ah: 'ah',
  mana: 'mana',
  lifesteal: 'lifesteal',
  shield_supp: 'heal',
  boots: 'ms',
  antiheal: 'grievous',
  burn: 'ap'
};

const TIER_RANK = { S: 5, A: 4, B: 3, C: 2, D: 1 };

const PRICE_RANGES = [
  { id: 'ALL', label: 'Każda cena' },
  { id: 'COMP', label: '≤ 1400g' },
  { id: 'MID', label: '1401–2700g' },
  { id: 'CORE', label: '2701–3100g' },
  { id: 'EXP', label: '3101g+' }
];

const SORT_OPTIONS = [
  { id: 'tier', label: 'Tier ARAMKit' },
  { id: 'wr', label: 'Winrate % ↓' },
  { id: 'pick', label: 'Popularność % ↓' },
  { id: 'price_asc', label: 'Cena ↑' },
  { id: 'price_desc', label: 'Cena ↓' },
  { id: 'name', label: 'Nazwa A–Z' }
];

export default function ItemsCatalogTab({
  champion,
  selectedBuild,
  languageMode = 'pl_dual',
  onAddItemToCustomBuild,
  onForceExportItemSet,
  itemSetStatus
}) {
  const [search, setSearch] = useState('');
  const [selectedCats, setSelectedCats] = useState([]);
  const [catMatchMode, setCatMatchMode] = useState('AND'); // 'AND' (all selected) | 'OR' (any selected)
  const [priceRange, setPriceRange] = useState('ALL');
  const [sortBy, setSortBy] = useState('tier');
  const [hideGuardian, setHideGuardian] = useState(true);
  const [activeItemKey, setActiveItemKey] = useState(null);
  const [compareItemKey, setCompareItemKey] = useState(null);

  const enrichedItems = useMemo(() => {
    return ALL_ITEMS.map((it) => ({
      ...it,
      categories: getItemCategories(it)
    }));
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
      // Default: ARAMKit tier -> winrate -> gold
      const ta = TIER_RANK[a.aramkit?.tier] || 0;
      const tb = TIER_RANK[b.aramkit?.tier] || 0;
      if (tb !== ta) return tb - ta;
      return (b.aramkit?.winRate || 0) - (a.aramkit?.winRate || 0) || (b.gold || 0) - (a.gold || 0);
    });

    return list;
  }, [enrichedItems, hideGuardian, priceRange, selectedCats, catMatchMode, search, sortBy, languageMode]);

  const visibleTotalCount = useMemo(
    () =>
      hideGuardian
        ? enrichedItems.filter((it) => !String(it.key || '').startsWith('guardian_s_')).length
        : enrichedItems.length,
    [enrichedItems, hideGuardian]
  );

  const activeItem = useMemo(
    () =>
      filteredItems.find((x) => x.key === activeItemKey) ||
      filteredItems[0] ||
      null,
    [filteredItems, activeItemKey]
  );

  const compareItem = useMemo(
    () => (compareItemKey ? enrichedItems.find((x) => x.key === compareItemKey) || null : null),
    [enrichedItems, compareItemKey]
  );

  // Cross-reference matching Augments that directly synergize with the inspected item!
  const itemSynergyAugments = useMemo(() => {
    if (!activeItem) return [];
    const k = activeItem.key;
    const itemMtags = new Set(activeItem.mechanicTags || []);
    return ALL_AUGMENTS.filter((a) => {
      if (Array.isArray(a.synergyItems) && a.synergyItems.includes(k)) return true;
      return false;
    })
      .concat(
        ALL_AUGMENTS.filter((a) => {
          if (Array.isArray(a.synergyItems) && a.synergyItems.includes(k)) return false;
          const m = a.mechanicTags || [];
          return m.filter((t) => itemMtags.has(t)).length >= 2;
        }).slice(0, 6)
      )
      .slice(0, 10);
  }, [activeItem]);

  const labelFor = (it) =>
    languageMode === 'en_only' ? it.name : it.namePl || it.name;

  return (
    <div className="tab-view-enter" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* HEADER + SEARCH + SORT */}
      <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h1 className="vodka-page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Package size={18} color="var(--cyan)" />
              Encyklopedia Przedmiotów
              <span className="vodka-page-sub">· {filteredItems.length} / {visibleTotalCount}</span>
            </h1>
            <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>
              Zaznacz jedną lub wiele kategorii naraz (np. AP + Haste + HP), sortuj po Winrate / cenie i dodawaj itemy wprost do własnego builda.
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
            {onForceExportItemSet && (
              <button type="button" className="btn btn-xs" onClick={onForceExportItemSet}>
                <Download size={12} />
                {itemSetStatus?.ok ? 'ZESTAWY LoL ✓' : 'Eksportuj ZESTAWY LoL'}
              </button>
            )}
            <button
              type="button"
              className={`pill-btn ${hideGuardian ? 'active' : ''}`}
              onClick={() => setHideGuardian((v) => !v)}
            >
              Ukryj Guardian
            </button>
          </div>
        </div>

        {/* SEARCH + PRICE + SORT ROW */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div className="search-wrap" style={{ flex: 1, minWidth: 220 }}>
            <Search size={14} className="search-icon" />
            <input
              className="search-input"
              placeholder="Szukaj przedmiotu po nazwie PL / EN lub cesze..."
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

        {/* MULTI-CATEGORY FILTER CHIPS */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 9, borderTop: '1px solid var(--border-1)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', paddingRight: 4 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 700, color: 'var(--text-3)' }}>
              <SlidersHorizontal size={12} /> Kategorie (kliknij wiele naraz):
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`pill-btn ${catMatchMode === 'AND' ? 'active' : ''}`}
                style={{ fontSize: 11, padding: '3px 10px' }}
                onClick={() => setCatMatchMode('AND')}
                title="Przedmiot musi spełniać WSZYSTKIE zaznaczone kategorie naraz"
              >
                Wszystkie (I)
              </button>
              <button
                type="button"
                className={`pill-btn ${catMatchMode === 'OR' ? 'active' : ''}`}
                style={{ fontSize: 11, padding: '3px 10px' }}
                onClick={() => setCatMatchMode('OR')}
                title="Przedmiot spełnia DOWOLNĄ z zaznaczonych kategorii"
              >
                Dowolna (LUB)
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
              const statKey = CAT_TO_STAT_ICON[c.id];
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`pill-btn ${active ? 'active' : ''}`}
                  style={{ fontSize: 11, padding: '4px 10px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  onClick={() => toggleCat(c.id)}
                >
                  {statKey && <LolStatIcon stat={statKey} size={14} />}
                  {c.label} <span style={{ opacity: 0.65 }}>({catCounts[c.id] || 0})</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* MAIN SPLIT: ITEM GRID + INSPECTOR DRAWER */}
      <div className="items-catalog-split">
        <div className="card-surface items-catalog-grid-wrap">
          {filteredItems.length === 0 ? (
            <div style={{ padding: 30, textAlign: 'center', color: 'var(--text-3)', fontSize: 13 }}>
              Brak przedmiotów pasujących do wybranych filtrów. Spróbuj zmienić tryb na <strong>Dowolna (LUB)</strong> lub wyczyść część kategorii.
            </div>
          ) : (
            <div className="items-catalog-grid">
              {filteredItems.map((it) => {
                const isSelected = activeItem?.key === it.key;
                return (
                  <button
                    key={it.key}
                    type="button"
                    className={`item-catalog-card ${isSelected ? 'selected' : ''}`}
                    onClick={() => setActiveItemKey(it.key)}
                  >
                    <img src={it.icon} alt={labelFor(it)} className="item-catalog-ico" loading="lazy" />
                    <div style={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
                      <div className="item-catalog-title">{labelFor(it)}</div>
                      <div className="item-catalog-meta">
                        <span style={{ color: '#fbbf24', fontWeight: 700 }}>{it.gold}g</span>
                        {it.aramkit && (
                          <span className="roster-ak-tag">
                            {it.aramkit.tier} · {it.aramkit.winRate}%
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT INSPECTOR */}
        {activeItem && (
          <div className="card-surface items-catalog-inspector">
            <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
              <img
                src={activeItem.icon}
                alt={labelFor(activeItem)}
                style={{ width: 48, height: 48, borderRadius: 10, border: '1px solid var(--border-2)' }}
              />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-1)' }}>
                  {labelFor(activeItem)}
                </div>
                {languageMode !== 'en_only' && activeItem.namePl && activeItem.namePl !== activeItem.name && (
                  <div style={{ fontSize: 11.5, color: 'var(--text-3)' }}>{activeItem.name}</div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                  <span style={{ fontSize: 13, fontWeight: 800, color: '#fbbf24' }}>
                    {activeItem.gold} złota
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--text-3)' }}>ID #{activeItem.id}</span>
                  <button
                    type="button"
                    className={`pill-btn ${compareItemKey === activeItem.key ? 'active' : ''}`}
                    style={{ marginLeft: 'auto', fontSize: 10.5, padding: '2px 8px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    onClick={() =>
                      setCompareItemKey((prev) => (prev === activeItem.key ? null : activeItem.key))
                    }
                    title="Przypnij przedmiot A, a następnie kliknij drugi z listy, aby porównać je obok siebie"
                  >
                    <Scale size={11} />
                    {compareItemKey === activeItem.key ? 'Przypięto (A)' : 'Porównaj'}
                  </button>
                </div>
              </div>
            </div>

            {/* SIDE-BY-SIDE 2-ITEM COMPARATOR */}
            {compareItem && compareItem.key !== activeItem.key && (
              <div className="compare-dock-box">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--cyan)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Scale size={12} /> Porównanie: A vs B
                  </span>
                  <button
                    type="button"
                    className="icon-btn-sm"
                    onClick={() => setCompareItemKey(null)}
                    title="Zamknij porównanie"
                  >
                    <X size={11} />
                  </button>
                </div>
                <div className="compare-two-cols">
                  {[compareItem, activeItem].map((ci, idx) => {
                    const other = idx === 0 ? activeItem : compareItem;
                    const goldDiff = (ci.gold || 0) - (other.gold || 0);
                    const wrDiff = Number(((ci.aramkit?.winRate || 0) - (other.aramkit?.winRate || 0)).toFixed(1));
                    return (
                      <div key={ci.key} className="compare-col-card">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 6 }}>
                          <img src={ci.icon} alt="" style={{ width: 26, height: 26, borderRadius: 6 }} />
                          <div style={{ fontSize: 11.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {labelFor(ci)}
                          </div>
                        </div>
                        <div className="compare-metric-row">
                          <span>Cena</span>
                          <strong style={{ color: goldDiff < 0 ? '#34d399' : goldDiff > 0 ? '#fbbf24' : 'var(--text-1)' }}>
                            {ci.gold}g {goldDiff !== 0 ? `(${goldDiff > 0 ? '+' : ''}${goldDiff})` : ''}
                          </strong>
                        </div>
                        <div className="compare-metric-row">
                          <span>Winrate</span>
                          <strong style={{ color: wrDiff > 0 ? '#34d399' : wrDiff < 0 ? '#f87171' : 'var(--text-1)' }}>
                            {ci.aramkit?.winRate ? `${ci.aramkit.winRate}%` : '—'}
                            {ci.aramkit?.winRate && other.aramkit?.winRate && wrDiff !== 0
                              ? ` (${wrDiff > 0 ? '+' : ''}${wrDiff}%)`
                              : ''}
                          </strong>
                        </div>
                        <div className="compare-metric-row">
                          <span>Tier</span>
                          <strong>{ci.aramkit?.tier || '—'}</strong>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3, marginTop: 5 }}>
                          {ci.categories.slice(0, 4).map((cid) => {
                            const m = ITEM_CATEGORIES.find((x) => x.id === cid);
                            return (
                              <span key={cid} style={{ fontSize: 9.5, padding: '1px 5px', borderRadius: 4, background: 'var(--bg-3)', color: 'var(--text-2)' }}>
                                {m?.label || cid}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeItem.aramkit && (
              <div className="item-inspector-stats">
                <div>
                  <span className="item-insp-lbl">Tier ARAM</span>
                  <strong className="item-insp-val">{activeItem.aramkit.tier}</strong>
                </div>
                <div>
                  <span className="item-insp-lbl">Winrate</span>
                  <strong className="item-insp-val" style={{ color: '#34d399' }}>
                    {activeItem.aramkit.winRate}%
                  </strong>
                </div>
                <div>
                  <span className="item-insp-lbl">Pickrate</span>
                  <strong className="item-insp-val">{activeItem.aramkit.pickRate}%</strong>
                </div>
              </div>
            )}

            <div>
              <div className="setting-group-label">Kategorie</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {activeItem.categories.map((cid) => {
                  const meta = ITEM_CATEGORIES.find((x) => x.id === cid);
                  return (
                    <span key={cid} className="party-region-pill">
                      {meta ? meta.label : cid}
                    </span>
                  );
                })}
              </div>
            </div>

            {onAddItemToCustomBuild && champion && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 8, borderTop: '1px solid var(--border-1)' }}>
                <div className="setting-group-label" style={{ marginBottom: 0 }}>
                  Dodaj do builda: {champion.name} ({selectedBuild?.name})
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-xs btn-cyan"
                    onClick={() => onAddItemToCustomBuild(activeItem.key, 'core')}
                  >
                    <Plus size={11} /> Do Core
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() => onAddItemToCustomBuild(activeItem.key, 'situational')}
                  >
                    <Plus size={11} /> Do Sytuacyjnych
                  </button>
                </div>
              </div>
            )}

            {itemSynergyAugments.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 8, borderTop: '1px solid var(--border-1)' }}>
                <div className="setting-group-label" style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 0 }}>
                  <Sparkles size={12} color="var(--cyan)" /> Najlepsze karty pod ten przedmiot ({itemSynergyAugments.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 240, overflowY: 'auto' }}>
                  {itemSynergyAugments.map((aug) => (
                    <div key={aug.id} className="item-insp-aug-row">
                      {aug.icon && <img src={aug.icon} alt="" />}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-1)' }}>
                          {languageMode === 'en_only' ? aug.name : aug.namePl || aug.name}
                        </div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-3)' }}>
                          {aug.tier}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
