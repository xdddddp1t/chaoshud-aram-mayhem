import React, { useState, useMemo, useEffect } from 'react';
import { Search, SlidersHorizontal, Star, Check, Plus, X, Sparkles } from 'lucide-react';
import { onIconError } from '../utils/ddragon';
import { Card, Badge, Button, Input } from './ui';
import { cn } from '../lib/utils';

const TIERS = ['S+', 'S', 'A', 'B', 'C', 'D'];
const RARITIES = [
  ['ALL', 'Wszystkie'],
  ['Prismatic', 'Pryzmatyczna'],
  ['Gold', 'Złota'],
  ['Silver', 'Srebrna']
];

const tierOf = (raw) => (raw === 'MUST HAVE' ? 'S+' : raw || 'D');
const tierVariant = (t) =>
  t === 'S+' ? 'splus' : t === 'S' ? 's' : t === 'A' ? 'a' : t === 'B' ? 'b' : t === 'C' ? 'c' : 'd';

function TierListTab({
  champion,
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
    <div className="flex flex-col gap-3 tab-view-enter">
      {/* TOP BAR: SEARCH + COLLAPSIBLE FILTERS */}
      <Card className="px-4 py-3 flex flex-col gap-2.5 border-[var(--ch-border)] bg-[var(--ch-card)]">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Sparkles size={15} className="text-[var(--ch-accent)] shrink-0" />
            <span className="text-[15px] font-extrabold text-[var(--ch-fg)]">
              Karty · {champion?.name || 'Bohater'}
            </span>
            <span className="text-[12px] font-semibold text-[var(--ch-muted)] tabular-nums">
              ({filtered.length})
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 w-[225px] h-[32px] rounded-ch-ctrl border border-solid border-[var(--ch-border-mid)] bg-[var(--ch-canvas)] px-2.5 box-border focus-within:border-[var(--ch-accent)]">
              <Search
                size={13}
                className="pointer-events-none text-[var(--ch-muted)] shrink-0"
              />
              <input
                type="text"
                placeholder="Szukaj karty..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setVisibleLimit(60);
                }}
                className="flex-1 min-w-0 h-full border-0 bg-transparent p-0 text-[12px] leading-none text-[var(--ch-fg)] placeholder:text-[var(--ch-muted)] outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="border-0 bg-transparent text-[var(--ch-muted)] hover:text-[var(--ch-fg)] cursor-pointer p-0 flex items-center shrink-0"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <button
              type="button"
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen((v) => !v)}
              className={cn(
                'inline-flex items-center gap-1.5 h-[32px] px-3 rounded-[8px] border border-solid text-[12px] font-bold cursor-pointer transition-colors',
                filtersOpen || activeFilters > 0
                  ? 'border-[var(--ch-accent)] bg-[rgba(var(--ch-accent-rgb),0.14)] text-[var(--ch-fg)]'
                  : 'border-[var(--ch-border)] bg-[var(--ch-surface)] text-[var(--ch-secondary)] hover:text-[var(--ch-fg)]'
              )}
            >
              <SlidersHorizontal size={13} />
              <span>Filtry{activeFilters > 0 ? ` (${activeFilters})` : ''}</span>
            </button>
          </div>
        </div>

        {filtersOpen && (
          <div className="flex flex-col gap-2 pt-2.5 border-0 border-t border-solid border-[var(--ch-border)]">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setTierFilter('ALL')}
                className={cn(
                  'h-[28px] px-2.5 rounded-[7px] border border-solid text-[11.5px] font-bold cursor-pointer',
                  tierFilter === 'ALL'
                    ? 'border-[var(--ch-accent)] bg-[var(--ch-accent)] text-[var(--ch-accent-fg)]'
                    : 'border-[var(--ch-border)] bg-[var(--ch-surface)] text-[var(--ch-secondary)]'
                )}
              >
                Wszystkie
              </button>
              {TIERS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTierFilter(t)}
                  className={cn(
                    'h-[28px] px-2.5 rounded-[7px] border border-solid text-[11.5px] font-bold cursor-pointer',
                    tierFilter === t
                      ? 'border-[var(--ch-accent)] bg-[var(--ch-accent)] text-[var(--ch-accent-fg)]'
                      : 'border-[var(--ch-border)] bg-[var(--ch-surface)] text-[var(--ch-secondary)]'
                  )}
                >
                  {t}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setOnlyFav((v) => !v)}
                className={cn(
                  'inline-flex items-center gap-1 h-[28px] px-2.5 rounded-[7px] border border-solid text-[11.5px] font-bold cursor-pointer',
                  onlyFav
                    ? 'border-[#fbbf24] bg-[rgba(251,191,36,0.16)] text-[#fde68a]'
                    : 'border-[var(--ch-border)] bg-[var(--ch-surface)] text-[var(--ch-secondary)]'
                )}
              >
                <Star size={12} color="#fbbf24" fill={onlyFav ? '#fbbf24' : 'none'} /> Ulubione
              </button>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {RARITIES.map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRarityFilter(id)}
                  className={cn(
                    'h-[28px] px-2.5 rounded-[7px] border border-solid text-[11.5px] font-bold cursor-pointer',
                    rarityFilter === id
                      ? 'border-[var(--ch-accent)] bg-[rgba(var(--ch-accent-rgb),0.18)] text-[var(--ch-fg)]'
                      : 'border-[var(--ch-border)] bg-[var(--ch-surface)] text-[var(--ch-secondary)]'
                  )}
                >
                  {lbl}
                </button>
              ))}
              {activeFilters > 0 && (
                <Button
                  variant="danger"
                  size="sm"
                  className="h-[28px] px-2.5 text-[11.5px]"
                  onClick={() => {
                    setTierFilter('ALL');
                    setRarityFilter('ALL');
                    setOnlyFav(false);
                  }}
                >
                  <X size={12} /> Reset
                </Button>
              )}
            </div>
          </div>
        )}
      </Card>

      {/* 2-COLUMN WORKBENCH: TIER LANES + RIGHT INSPECTOR */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_310px] gap-3 items-start">
        <div className="flex flex-col gap-2.5 min-w-0">
          {filtered.length === 0 ? (
            <Card className="p-7 text-center text-[12.5px] text-[var(--ch-muted)] border-[var(--ch-border)] bg-[var(--ch-card)]">
              Brak kart pasujących do filtrów.
            </Card>
          ) : (
            <>
              {TIERS.map((tier) => {
                const list = visible.filter((a) => tierOf(a.dynamicTier) === tier);
                if (list.length === 0) return null;
                return (
                  <Card
                    key={tier}
                    className="p-2.5 flex flex-col gap-2 border-[var(--ch-border)] bg-[var(--ch-card)]"
                  >
                    <div className="flex items-center gap-2 px-0.5">
                      <Badge variant={tierVariant(tier)} className="min-w-[34px] justify-center font-black">
                        {tier}
                      </Badge>
                      <span className="text-[11px] font-bold text-[var(--ch-muted)] tabular-nums">
                        {list.length}
                      </span>
                    </div>
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(78px,1fr))] gap-1.5">
                      {list.map((aug) => {
                        const isSel = selected?.id === aug.id;
                        return (
                          <button
                            key={aug.id}
                            type="button"
                            onClick={() => setSelectedId(aug.id)}
                            title={nameFor(aug)}
                            className={cn(
                              'flex flex-col items-center gap-1 rounded-[9px] border border-solid p-1.5 cursor-pointer transition-colors min-w-0',
                              isSel
                                ? 'border-[var(--ch-accent)] bg-[rgba(var(--ch-accent-rgb),0.15)]'
                                : aug.isPicked
                                ? 'border-[rgba(52,211,153,0.5)] bg-[rgba(52,211,153,0.08)]'
                                : 'border-[var(--ch-border)] bg-[var(--ch-surface)] hover:border-[var(--ch-border-strong)] hover:bg-[var(--ch-hover)]'
                            )}
                          >
                            <div className="relative w-10 h-10 shrink-0">
                              {aug.icon ? (
                                <img
                                  src={aug.icon}
                                  alt={nameFor(aug)}
                                  loading="lazy"
                                  onError={onIconError}
                                  className="w-10 h-10 rounded-[8px] object-cover border border-solid border-[rgba(255,255,255,0.12)] block"
                                />
                              ) : (
                                <span className="w-10 h-10 rounded-[8px] bg-[var(--ch-card)] inline-flex items-center justify-center text-[var(--ch-muted)]">
                                  ?
                                </span>
                              )}
                              {aug.isFavorite && (
                                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#0b0e14] border border-solid border-[#fbbf24]/70 inline-flex items-center justify-center">
                                  <Star size={9} color="#fbbf24" fill="#fbbf24" />
                                </span>
                              )}
                              {aug.isPicked && (
                                <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-[#10b981] text-[#052e16] inline-flex items-center justify-center">
                                  <Check size={9} strokeWidth={3} />
                                </span>
                              )}
                            </div>
                            <span className="w-full truncate text-center text-[10.5px] font-bold text-[var(--ch-fg)] leading-tight">
                              {nameFor(aug)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </Card>
                );
              })}

              {filtered.length > visibleLimit && (
                <div className="flex justify-center pt-1">
                  <Button variant="secondary" onClick={() => setVisibleLimit((v) => v + 60)}>
                    Pokaż więcej (+{Math.min(60, filtered.length - visibleLimit)})
                  </Button>
                </div>
              )}
            </>
          )}
        </div>

        {/* RIGHT INSPECTOR PANEL */}
        <Card className="p-3.5 flex flex-col gap-3 lg:sticky lg:top-2 border-[var(--ch-border)] bg-[var(--ch-card)]">
          {selected ? (
            <>
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={selected.icon}
                  alt={nameFor(selected)}
                  onError={onIconError}
                  className="w-12 h-12 rounded-[11px] border border-solid border-[var(--ch-border-strong)] object-cover shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-black text-[var(--ch-fg)] leading-tight break-words">
                    {nameFor(selected)}
                  </div>
                  <div className="flex items-center gap-1.5 mt-1">
                    <Badge
                      variant={tierVariant(tierOf(selected.dynamicTier))}
                      className="min-w-[32px] justify-center font-black"
                    >
                      {tierOf(selected.dynamicTier)}
                    </Badge>
                    <span className="text-[11.5px] font-semibold text-[var(--ch-muted)]">
                      {selected.tier}
                    </span>
                    <span className="text-[11.5px] font-bold text-[var(--ch-secondary)] tabular-nums ml-auto">
                      {selected.score} pkt
                    </span>
                  </div>
                </div>
              </div>

              {descFor(selected) && (
                <div className="rounded-[10px] border border-solid border-[var(--ch-border)] bg-[rgba(0,0,0,0.24)] p-2.5 text-[12px] leading-[1.48] text-[var(--ch-secondary)]">
                  {descFor(selected)}
                </div>
              )}

              {selected.activeSynergies?.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-[10.5px] font-extrabold uppercase tracking-[0.06em] text-[var(--ch-muted)]">
                    Synergie
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {selected.activeSynergies.slice(0, 4).map((syn, i) => (
                      <Badge key={i} variant="success" className="text-[10.5px]">
                        {typeof syn === 'string' ? syn : syn.label || syn.name}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2 pt-2 border-0 border-t border-solid border-[var(--ch-border)]">
                {onTogglePick && (
                  <Button
                    variant={selected.isPicked ? 'primary' : 'secondary'}
                    className="flex-1 justify-center"
                    onClick={() => onTogglePick(selected.id)}
                  >
                    {selected.isPicked ? <Check size={13} /> : <Plus size={13} />}
                    {selected.isPicked ? 'Wybrana w meczu' : 'Wybierz w meczu'}
                  </Button>
                )}
                {onToggleFavorite && (
                  <Button
                    variant={selected.isFavorite ? 'primary' : 'secondary'}
                    size="icon"
                    className="h-[34px] w-[34px] shrink-0"
                    onClick={() => onToggleFavorite(selected.id)}
                    title="Dodaj / usuń z ulubionych"
                  >
                    <Star size={13} fill={selected.isFavorite ? 'currentColor' : 'none'} />
                  </Button>
                )}
              </div>
            </>
          ) : (
            <div className="text-[12px] text-[var(--ch-muted)]">
              Wybierz kartę po lewej, aby zobaczyć szczegóły.
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export default React.memo(TierListTab);
