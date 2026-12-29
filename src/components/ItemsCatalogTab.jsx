import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  X,
  Plus,
  Sparkles,
  Package,
  Download,
  Star,
  RotateCcw,
  GitFork,
  Zap
} from 'lucide-react';
import { ALL_ITEMS, ALL_AUGMENTS, getItemByNumericId } from '../engine/recommender';
import {
  ITEM_CATEGORIES,
  ITEM_BASIC_CATEGORIES,
  ITEM_EFFECT_CATEGORIES,
  getItemCategories
} from '../engine/itemCatalog';
import { onIconError } from '../utils/ddragon';
import LolStatIcon from './LolStatIcon';
import { Card, Badge, Button, Input, Tooltip, TooltipTrigger, TooltipContent } from './ui';
import { cn } from '../lib/utils';

const CAT_ICON = {
  ap: 'ap',
  ad: 'ad',
  crit: 'crit',
  as_onhit: 'as',
  lethality: 'lethality',
  armor_pen: 'lethality',
  magic_pen: 'mpen',
  ult_haste: 'ah',
  burn: 'ap',
  hp: 'hp',
  armor: 'armor',
  mr: 'mr',
  haste: 'ah',
  mana: 'mana',
  lifesteal: 'lifesteal',
  omnivamp: 'omnivamp',
  heal_shield: 'heal',
  anti_heal: 'grievous',
  anti_shield: 'lethality',
  tenacity: 'tenacity',
  mayhem: 'gold',
  ms: 'ms',
  boots: 'ms',
  shield_supp: 'heal'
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

const STAT_MATCHERS = [
  { re: /^(\d+%?)\s*(?:pkt\.\s*)?(?:obrażeń od ataku|attack damage)/i, stat: 'ad', short: 'AD' },
  { re: /^(\d+%?)\s*(?:pkt\.\s*)?(?:mocy umiejętności|ability power)/i, stat: 'ap', short: 'AP' },
  { re: /^(\d+%?)\s*(?:pkt\.\s*)?(?:zdrowia|health)(?!\s*(?:bazowej|regen))/i, stat: 'hp', short: 'HP' },
  { re: /^(\d+%?)\s*(?:prędkości ataku|attack speed)/i, stat: 'as', short: 'AS' },
  { re: /^(\d+%?)\s*(?:jedn\.\s*)?(?:przyspieszenia umiejętności|ability haste)/i, stat: 'ah', short: 'AH' },
  { re: /^(\d+%?)\s*(?:pkt\.\s*)?(?:pancerza|armor)(?!\s*pen)/i, stat: 'armor', short: 'Pancerz' },
  { re: /^(\d+%?)\s*(?:pkt\.\s*)?(?:odporności na magię|magic resist)/i, stat: 'mr', short: 'MR' },
  { re: /^(\d+%?)\s*(?:szansy na trafienie krytyczne|critical strike)/i, stat: 'crit', short: 'Krytyk' },
  { re: /^(\d+%?)\s*(?:pkt\.\s*)?(?:prędkości ruchu|move(?:ment)? speed)/i, stat: 'ms', short: 'MS' },
  { re: /^(\d+%?)\s*(?:pkt\.\s*)?(?:destrukcji|lethality)/i, stat: 'lethality', short: 'Lethality' },
  { re: /^(\d+%?)\s*(?:przebicia pancerza|armor pen)/i, stat: 'lethality', short: 'Armor Pen' },
  { re: /^(\d+%?)\s*(?:pkt\.\s*)?(?:przebicia odporności na magię|magic pen)/i, stat: 'mpen', short: 'Magic Pen' },
  { re: /^(\d+%?)\s*(?:kradzieży życia|life steal)/i, stat: 'lifesteal', short: 'Kradzież życia' },
  { re: /^(\d+%?)\s*(?:wszechwampiryzmu|omnivamp)/i, stat: 'omnivamp', short: 'Omnivamp' },
  { re: /^(\d+%?)\s*(?:pkt\.\s*)?(?:many|mana)/i, stat: 'mana', short: 'Mana' },
  { re: /^(\d+%?)\s*(?:podstawowej|bazowej)\s*regeneracji\s*many/i, stat: 'mana', short: 'Regen many' },
  { re: /^(\d+%?)\s*(?:siły leczenia i tarcz|heal and shield)/i, stat: 'heal', short: 'Lecz./Tarcze' },
  { re: /^(\d+%?)\s*(?:podstawowej|bazowej)\s*regeneracji\s*zdrowia/i, stat: 'heal', short: 'Regen HP' },
  { re: /^(\d+%?)\s*(?:nieustępliwości|tenacity)/i, stat: 'tenacity', short: 'Tenacity' }
];

/**
 * Bulletproof parser aligned with v0.69.0 repaired `items.json`:
 * splits ONLY on top-level ` · ` blocks (`Biernie — Title: body` / `Użycie — Title: body`),
 * NEVER on inline words inside a sentence!
 */
export function parseItemDescription(plainDesc) {
  const raw = String(plainDesc || '').trim();
  if (!raw) return { stats: [], effects: [], fallbackText: '' };

  const tokens = raw.split(/\s*·\s*/).map((t) => t.trim()).filter(Boolean);
  const stats = [];
  const effects = [];

  for (const tok of tokens) {
    const effMatch = tok.match(/^(Biernie|Użycie|Passive|Active)(?:\s*[—–-]\s*([^:]+?))?\s*:\s*(.+)$/i);
    if (effMatch) {
      const kind = /użycie|active/i.test(effMatch[1]) ? 'Użycie' : 'Biernie';
      const title = (effMatch[2] || '').trim();
      const body = (effMatch[3] || '').trim();
      if (body && body !== '.') {
        effects.push({ kind, title, body });
      }
      continue;
    }

    if (effects.length === 0) {
      let matched = null;
      for (const m of STAT_MATCHERS) {
        const hit = tok.match(m.re);
        if (hit) {
          matched = { stat: m.stat, value: hit[1], label: m.short };
          break;
        }
      }
      if (matched) {
        stats.push(matched);
        continue;
      }
    }

    if (tok.length >= 4 && tok !== '.') {
      effects.push({ kind: 'Efekt', title: '', body: tok });
    }
  }

  return {
    stats,
    effects,
    fallbackText: stats.length === 0 && effects.length === 0 ? raw : ''
  };
}

function catBadgeVariant(cid) {
  if (cid === 'ult_haste') return 'splus';
  if (cid === 'magic_pen') return 's';
  if (cid === 'lethality' || cid === 'armor_pen') return 'warning';
  if (cid === 'anti_heal' || cid === 'anti_shield') return 'danger';
  if (cid === 'mayhem') return 'accent';
  if (cid === 'heal_shield' || cid === 'lifesteal' || cid === 'tenacity') return 'success';
  return 'default';
}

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

  const resetAllFilters = () => {
    setSearch('');
    setSelectedCats([]);
    setCatMatchMode('AND');
    setPriceRange('ALL');
    setOnlyFav(false);
  };

  const hasActiveFilters =
    Boolean(search.trim()) || selectedCats.length > 0 || priceRange !== 'ALL' || onlyFav;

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

  const parsedDesc = useMemo(
    () => parseItemDescription(activeItem?.plainDesc || ''),
    [activeItem?.plainDesc]
  );

  const recipeItems = useMemo(() => {
    if (!activeItem?.from?.length) return [];
    const seen = new Map();
    for (const rawId of activeItem.from) {
      const it = getItemByNumericId(rawId);
      if (!it) continue;
      if (seen.has(it.key)) {
        seen.get(it.key).count += 1;
      } else {
        seen.set(it.key, { item: it, count: 1 });
      }
    }
    return [...seen.values()];
  }, [activeItem]);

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
    <div className="tab-view-enter flex flex-col gap-3 pb-4" data-qa="items-root">
      {/* ENCYCLOPEDIA FILTER TOOLBAR */}
      <Card className="flex flex-col gap-2.5 p-3.5 bg-[rgba(14,15,20,0.9)] border-[var(--ch-border-mid)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Package size={15} className="text-[var(--ch-accent)] shrink-0" />
            <h2 className="m-0 text-[15px] font-extrabold text-[var(--ch-fg)]">Przedmioty</h2>
            <Badge variant="default" data-qa="items-count-badge">
              {filtered.length}
            </Badge>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex h-[24px] items-center gap-1 rounded-[7px] border border-solid border-[var(--ch-border)] bg-transparent px-2 text-[10.5px] font-bold text-[var(--ch-muted)] hover:border-[var(--ch-border-strong)] hover:text-[var(--ch-fg)] cursor-pointer"
              >
                <RotateCcw size={10} /> Resetuj
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-[220px]">
              <Search
                size={13}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--ch-muted)]"
              />
              <Input
                data-qa="items-search-input"
                className="h-[30px] pl-8 pr-7 text-[12px]"
                placeholder="Szukaj nazwy lub efektu..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button
                  type="button"
                  aria-label="Wyczyść wyszukiwanie"
                  onClick={() => setSearch('')}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-md border-0 bg-transparent text-[var(--ch-muted)] hover:bg-[var(--ch-elevated)] hover:text-[var(--ch-fg)] cursor-pointer"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <select
              className="h-[30px] rounded-[8px] border border-solid border-[var(--ch-border-mid)] bg-[var(--ch-surface)] px-2 text-[11.5px] font-semibold text-[var(--ch-fg)] outline-none cursor-pointer"
              value={priceRange}
              onChange={(e) => setPriceRange(e.target.value)}
            >
              {PRICE_RANGES.map(([id, lbl]) => (
                <option key={id} value={id}>
                  {lbl}
                </option>
              ))}
            </select>

            <select
              className="h-[30px] rounded-[8px] border border-solid border-[var(--ch-border-mid)] bg-[var(--ch-surface)] px-2 text-[11.5px] font-semibold text-[var(--ch-fg)] outline-none cursor-pointer"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              {SORT_OPTIONS.map(([id, lbl]) => (
                <option key={id} value={id}>
                  {lbl}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setOnlyFav((v) => !v)}
              className={cn(
                'inline-flex h-[30px] items-center gap-1 rounded-[8px] border border-solid px-2.5 text-[11.5px] font-bold cursor-pointer transition-colors',
                onlyFav
                  ? 'border-[#fbbf24]/60 bg-[#fbbf24]/15 text-[#fde68a]'
                  : 'border-[var(--ch-border)] bg-[var(--ch-surface)] text-[var(--ch-secondary)] hover:border-[var(--ch-border-strong)]'
              )}
            >
              <Star size={12} color="#fbbf24" fill={onlyFav ? '#fbbf24' : 'none'} />
              <span className="tabular-nums">{favSet.size}</span>
            </button>

            {onForceExportItemSet && (
              <Button variant="secondary" size="sm" className="h-[30px]" onClick={onForceExportItemSet}>
                <Download size={12} /> {itemSetStatus?.ok ? 'LoL ✓' : 'Eksportuj'}
              </Button>
            )}
          </div>
        </div>

        {/* ROW 1: BASIC STATS */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[10px] font-extrabold uppercase tracking-[0.06em] text-[var(--ch-muted)]">
            Statystyki:
          </span>
          <button
            type="button"
            onClick={() => setSelectedCats([])}
            className={cn(
              'inline-flex h-[25px] items-center rounded-[7px] border border-solid px-2 text-[11px] font-bold cursor-pointer transition-colors',
              selectedCats.length === 0
                ? 'border-[var(--ch-accent-border)] bg-[var(--ch-accent-soft)] text-[var(--ch-accent)]'
                : 'border-[var(--ch-border)] bg-[var(--ch-surface)] text-[var(--ch-secondary)] hover:border-[var(--ch-border-strong)] hover:text-[var(--ch-fg)]'
            )}
          >
            Wszystkie
          </button>
          {ITEM_BASIC_CATEGORIES.map((c) => {
            const active = selectedCats.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                data-qa={`item-cat-${c.id}`}
                onClick={() => toggleCat(c.id)}
                className={cn(
                  'inline-flex h-[25px] items-center gap-1 rounded-[7px] border border-solid px-2 text-[11px] font-semibold cursor-pointer transition-colors',
                  active
                    ? 'border-[var(--ch-accent-border)] bg-[var(--ch-accent-soft)] text-[var(--ch-accent)] font-bold'
                    : 'border-[var(--ch-border)] bg-[var(--ch-surface)] text-[var(--ch-secondary)] hover:border-[var(--ch-border-strong)] hover:text-[var(--ch-fg)]'
                )}
              >
                <LolStatIcon stat={CAT_ICON[c.id] || 'gold'} size={12} />
                <span>{c.label}</span>
              </button>
            );
          })}
        </div>

        {/* ROW 2: SPECIALIST EFFECTS (incl. Ultimate Ability Haste, Magic Pen vs Lethality vs Armor Pen) */}
        <div className="flex flex-wrap items-center gap-1.5 border-0 border-t border-solid border-[var(--ch-border)] pt-2">
          <span className="mr-1 inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-[0.06em] text-[var(--ch-muted)]">
            <Zap size={10} className="text-[var(--ch-accent)]" /> Efekty:
          </span>
          {ITEM_EFFECT_CATEGORIES.map((c) => {
            const active = selectedCats.includes(c.id);
            const isHighlight = c.id === 'ult_haste' || c.id === 'mayhem';
            return (
              <button
                key={c.id}
                type="button"
                data-qa={`item-cat-${c.id}`}
                onClick={() => toggleCat(c.id)}
                className={cn(
                  'inline-flex h-[25px] items-center gap-1 rounded-[7px] border border-solid px-2 text-[11px] font-semibold cursor-pointer transition-colors',
                  active
                    ? 'border-[var(--ch-accent-border)] bg-[var(--ch-accent-soft)] text-[var(--ch-accent)] font-bold'
                    : isHighlight
                    ? 'border-[rgba(252,211,77,0.34)] bg-[rgba(120,53,15,0.14)] text-[#fde68a] hover:border-[rgba(252,211,77,0.62)]'
                    : 'border-[var(--ch-border)] bg-[var(--ch-surface)] text-[var(--ch-secondary)] hover:border-[var(--ch-border-strong)] hover:text-[var(--ch-fg)]'
                )}
              >
                <LolStatIcon stat={CAT_ICON[c.id] || 'gold'} size={12} />
                <span>{c.label}</span>
              </button>
            );
          })}
          {selectedCats.length > 1 && (
            <button
              type="button"
              onClick={() => setCatMatchMode((m) => (m === 'AND' ? 'OR' : 'AND'))}
              className="ml-auto inline-flex h-[25px] items-center rounded-[7px] border border-solid border-[var(--ch-border-strong)] bg-[var(--ch-elevated)] px-2 text-[10.5px] font-extrabold text-[var(--ch-fg)] cursor-pointer"
            >
              Łączenie: {catMatchMode === 'AND' ? 'I (wszystkie)' : 'LUB (dowolny)'}
            </button>
          )}
        </div>
      </Card>

      {/* 2-COLUMN WORKBENCH: ITEM GRID + ENCYCLOPEDIA DETAIL INSPECTOR */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-3.5 items-start">
        {/* LEFT: ITEMS GRID */}
        <Card className="p-3 bg-[rgba(14,15,20,0.86)] min-w-0">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-1.5 py-14 text-center text-[var(--ch-muted)]">
              <Package size={20} className="opacity-50" />
              <span className="text-[13px] font-bold text-[var(--ch-fg)]">
                Brak przedmiotów dla wybranych filtrów
              </span>
              <span className="text-[12px]">
                Zmień frazę lub kliknij „Resetuj”, aby pokazać pełny katalog.
              </span>
            </div>
          ) : (
            <div
              data-qa="items-grid"
              className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-2"
            >
              {filtered.map((it) => {
                const isSel = activeItem?.key === it.key;
                const isFav = favSet.has(it.key);
                const isUlt = it.categories.includes('ult_haste');
                return (
                  <button
                    key={it.key}
                    type="button"
                    data-qa={`item-tile-${it.key}`}
                    onClick={() => setActiveKey(it.key)}
                    className={cn(
                      'flex flex-col items-center gap-1.5 rounded-[10px] border-[1.5px] border-solid p-2.5 text-center cursor-pointer transition-colors min-w-0 box-border',
                      isSel
                        ? 'border-[var(--ch-accent)] bg-[var(--ch-elevated)]'
                        : 'border-[var(--ch-border)] bg-[var(--ch-surface)] hover:border-[var(--ch-border-strong)]'
                    )}
                  >
                    <div className="relative">
                      <img
                        src={it.icon}
                        alt={labelFor(it)}
                        loading="lazy"
                        onError={onIconError}
                        className="h-11 w-11 rounded-[9px] border border-solid border-[var(--ch-border-mid)] object-cover block"
                      />
                      {isFav && (
                        <span className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#0c0d12] border border-solid border-[#fbbf24]/60">
                          <Star size={9} color="#fbbf24" fill="#fbbf24" />
                        </span>
                      )}
                      {it.isMayhemExclusive && (
                        <span className="absolute -left-1.5 -bottom-1 rounded-[4px] bg-[var(--ch-accent)] px-1 text-[8px] font-black text-[#111214] leading-[13px]">
                          M
                        </span>
                      )}
                    </div>
                    <span className="w-full truncate text-[11px] font-bold text-[var(--ch-fg)] leading-tight">
                      {labelFor(it)}
                    </span>
                    <div className="flex items-center gap-1">
                      <span className="text-[10.5px] font-bold text-[#fde68a] tabular-nums leading-none">
                        {it.gold || 0}g
                      </span>
                      {isUlt && (
                        <span className="rounded-[4px] bg-[rgba(252,211,77,0.18)] px-1 text-[8.5px] font-black text-[#fde68a] leading-[13px]">
                          ULT
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        {/* RIGHT: STICKY DETAIL ENCYCLOPEDIA CARD */}
        <Card
          data-qa="item-inspector"
          className="lg:sticky lg:top-0 flex flex-col gap-3 p-4 bg-[rgba(14,15,20,0.92)] border-[var(--ch-border-mid)] min-w-0"
        >
          {activeItem ? (
            <>
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={activeItem.icon}
                  alt={labelFor(activeItem)}
                  onError={onIconError}
                  className="h-[52px] w-[52px] rounded-[12px] border border-solid border-[var(--ch-border-strong)] object-cover shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <h3 className="m-0 text-[16px] font-black text-[var(--ch-fg)] leading-tight truncate">
                    {labelFor(activeItem)}
                  </h3>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11.5px] text-[var(--ch-muted)]">
                    <span>{activeItem.name}</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 font-extrabold text-[#fde68a] tabular-nums">
                      <LolStatIcon stat="gold" size={12} />
                      {activeItem.gold || 0}g
                    </span>
                    {activeItem.isMayhemExclusive && <Badge variant="accent">Mayhem</Badge>}
                  </div>
                </div>
              </div>

              {/* ACCURATE CATEGORY BADGES (NEVER Lethality on AP!) */}
              {activeItem.categories?.length > 0 && (
                <div className="flex flex-wrap gap-1.5" data-qa="item-inspector-tags">
                  {activeItem.categories
                    .filter((cid) => cid !== 'components' && cid !== 'shield_supp')
                    .map((cid) => {
                      const cat = ITEM_CATEGORIES.find((x) => x.id === cid);
                      if (!cat) return null;
                      return (
                        <Badge
                          key={cid}
                          variant={catBadgeVariant(cid)}
                          className="h-[22px] gap-1 px-2 text-[10.5px]"
                        >
                          <LolStatIcon stat={CAT_ICON[cid] || 'gold'} size={11} />
                          {cat.label}
                        </Badge>
                      );
                    })}
                </div>
              )}

              {/* STAT GRID */}
              {parsedDesc.stats.length > 0 && (
                <div className="grid grid-cols-2 gap-1.5">
                  {parsedDesc.stats.map((st, si) => (
                    <div
                      key={`${st.stat}-${si}`}
                      className="flex items-center gap-2 rounded-[8px] border border-solid border-[var(--ch-border)] bg-[var(--ch-surface)] px-2.5 py-1.5 min-w-0"
                    >
                      <LolStatIcon stat={st.stat} size={14} />
                      <span className="text-[12.5px] font-black text-[var(--ch-fg)] tabular-nums shrink-0">
                        {st.value}
                      </span>
                      <span className="truncate text-[10.5px] font-semibold text-[var(--ch-muted)]">
                        {st.label}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* CLEAN PASSIVE / ACTIVE EFFECT CARDS */}
              {parsedDesc.effects.length > 0 && (
                <div className="flex flex-col gap-2" data-qa="item-effects-list">
                  {parsedDesc.effects.map((ef, ei) => (
                    <div
                      key={ei}
                      className="flex flex-col gap-1 rounded-[10px] border border-solid border-[var(--ch-border-mid)] bg-[rgba(8,9,13,0.72)] p-2.5"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          variant={ef.kind === 'Użycie' ? 'warning' : 'accent'}
                          className="rounded-[5px] px-1.5 py-[1.5px] text-[9.5px] font-black uppercase tracking-[0.04em]"
                        >
                          {ef.kind}
                        </Badge>
                        {ef.title && (
                          <strong className="text-[12.5px] font-extrabold text-[var(--ch-fg)]">
                            {ef.title}
                          </strong>
                        )}
                      </div>
                      <p className="m-0 text-[12px] leading-[1.48] text-[var(--ch-secondary)]">
                        {ef.body}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {parsedDesc.fallbackText && (
                <div className="rounded-[10px] border border-solid border-[var(--ch-border)] bg-[var(--ch-surface)] p-2.5 text-[12px] leading-relaxed text-[var(--ch-secondary)]">
                  {parsedDesc.fallbackText}
                </div>
              )}

              {/* BUILD RECIPE / COMPONENTS */}
              {recipeItems.length > 0 && (
                <div className="flex flex-col gap-1.5 border-0 border-t border-solid border-[var(--ch-border)] pt-2.5">
                  <span className="flex items-center gap-1 text-[10.5px] font-extrabold uppercase tracking-[0.06em] text-[var(--ch-muted)]">
                    <GitFork size={11} /> Składniki przepisu
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {recipeItems.map(({ item: comp, count }) => (
                      <Tooltip key={comp.key}>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            onClick={() => {
                              resetAllFilters();
                              setActiveKey(comp.key);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-[8px] border border-solid border-[var(--ch-border)] bg-[var(--ch-surface)] px-2 py-1 text-[11px] font-semibold text-[var(--ch-fg)] hover:border-[var(--ch-accent-border)] cursor-pointer"
                          >
                            <img
                              src={comp.icon}
                              alt={labelFor(comp)}
                              onError={onIconError}
                              className="h-5 w-5 rounded-[5px] object-cover shrink-0"
                            />
                            <span className="max-w-[115px] truncate">{labelFor(comp)}</span>
                            {count > 1 && (
                              <span className="text-[10px] font-black text-[var(--ch-accent)]">
                                ×{count}
                              </span>
                            )}
                          </button>
                        </TooltipTrigger>
                        <TooltipContent>
                          <span>
                            {labelFor(comp)} ({comp.gold || 0}g) — kliknij, aby otworzyć
                          </span>
                        </TooltipContent>
                      </Tooltip>
                    ))}
                  </div>
                </div>
              )}

              {/* SYNERGY AUGMENTS */}
              {synergyAugments.length > 0 && (
                <div className="flex flex-col gap-1.5 border-0 border-t border-solid border-[var(--ch-border)] pt-2.5">
                  <span className="flex items-center gap-1 text-[10.5px] font-extrabold uppercase tracking-[0.06em] text-[var(--ch-muted)]">
                    <Sparkles size={11} /> Synergiczne karty
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {synergyAugments.map((aug) => (
                      <Badge key={aug.id} variant="default" className="h-[22px] text-[10.5px]">
                        {languageMode === 'en_only' ? aug.name : aug.namePl || aug.name}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              {/* ACTIONS */}
              <div className="flex items-center gap-2 border-0 border-t border-solid border-[var(--ch-border)] pt-2.5">
                {onAddItemToCustomBuild && (
                  <Button
                    variant="primary"
                    size="md"
                    className="flex-1"
                    onClick={() => onAddItemToCustomBuild(activeItem.key)}
                    title={`Dodaj do buildu ${selectedBuild?.name || champion?.name || ''}`}
                  >
                    <Plus size={13} /> Do buildu ({champion?.name})
                  </Button>
                )}
                {onToggleFavoriteItem && (
                  <Button
                    variant={favSet.has(activeItem.key) ? 'primary' : 'secondary'}
                    size="icon"
                    className="h-[32px] w-[32px]"
                    onClick={() => onToggleFavoriteItem(activeItem.key)}
                    aria-label="Dodaj / usuń z ulubionych"
                  >
                    <Star
                      size={13}
                      fill={favSet.has(activeItem.key) ? 'currentColor' : 'none'}
                    />
                  </Button>
                )}
              </div>
            </>
          ) : (
            <div className="text-[12px] text-[var(--ch-muted)]">
              Kliknij przedmiot po lewej, aby zobaczyć pełne statystyki i opis.
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export default React.memo(ItemsCatalogTab);
