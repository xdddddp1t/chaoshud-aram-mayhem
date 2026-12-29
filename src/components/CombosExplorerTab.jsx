import React, { useState, useMemo } from 'react';
import { Search, X, Sparkles, Star, Plus, Check, Target, Flame } from 'lucide-react';
import { getExploreCombos } from '../engine/matchHelpers';
import { getChampionById } from '../engine/recommender';
import { onIconError } from '../utils/ddragon';
import {
  Card,
  Badge,
  Button,
  Input,
  Tooltip,
  TooltipTrigger,
  TooltipContent
} from './ui';
import { cn } from '../lib/utils';

function getComboTier(combo) {
  const s = Number(combo?.champFitScore || 0);
  const b = Number(combo?.bonus || 0);
  if (s >= 84 || (s >= 78 && b >= 24)) return { label: 'S+', variant: 'splus' };
  if (s >= 72 || b >= 22) return { label: 'S', variant: 's' };
  return { label: 'A', variant: 'a' };
}

function rarityChipClasses(tier, isPicked, isFavorite) {
  const base =
    tier === 'Prismatic'
      ? 'border-[rgba(192,132,252,0.48)] bg-[rgba(88,28,135,0.2)]'
      : tier === 'Gold'
      ? 'border-[rgba(251,191,36,0.42)] bg-[rgba(120,53,15,0.18)]'
      : 'border-[rgba(148,163,184,0.34)] bg-[rgba(30,35,44,0.52)]';
  return cn(
    'inline-flex items-center gap-1.5 rounded-[8px] border border-solid pl-1.5 pr-1 py-1 min-w-0 max-w-full transition-colors box-border',
    base,
    isPicked && 'ring-1 ring-[#34d399]/75 border-[#34d399]/60',
    isFavorite && !isPicked && 'ring-1 ring-[#fbbf24]/60'
  );
}

export default function CombosExplorerTab({
  champion,
  rankedAugments,
  pickedAugmentIds = [],
  onTogglePick,
  onToggleFavorite,
  onHuntCombo,
  languageMode = 'pl_dual'
}) {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'ready' | 'champ'
  const [tierFilter, setTierFilter] = useState('ALL'); // 'ALL' | 'S+' | 'S' | 'A'

  const combos = useMemo(
    () =>
      getExploreCombos(rankedAugments, pickedAugmentIds).map((c) => {
        const aList = Array.isArray(c.aAugs) ? c.aAugs : [];
        const bList = Array.isArray(c.bAugs) ? c.bAugs : [];
        const champIds = [];
        const seen = new Set();
        for (const aug of [...aList, ...bList]) {
          for (const cid of aug?.bestUsers || []) {
            if (!seen.has(cid) && champIds.length < 5) {
              const ch = getChampionById(cid);
              if (ch && ch.id === cid) {
                seen.add(cid);
                champIds.push(ch);
              }
            }
          }
        }
        return {
          ...c,
          comboTier: getComboTier(c),
          topChamps: champIds
        };
      }),
    [rankedAugments, pickedAugmentIds]
  );

  const readyCount = useMemo(
    () => combos.filter((c) => c.status === 'ready' || c.status === 'completed').length,
    [combos]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return combos.filter((c) => {
      if (filterMode === 'ready' && c.status === 'available') return false;
      if (filterMode === 'champ' && c.champFitScore < 72) return false;
      if (tierFilter !== 'ALL' && c.comboTier.label !== tierFilter) return false;
      if (!q) return true;
      if (c.label.toLowerCase().includes(q) || (c.whyPl || '').toLowerCase().includes(q)) {
        return true;
      }
      if (c.topChamps.some((ch) => ch.name.toLowerCase().includes(q))) {
        return true;
      }
      const aList = Array.isArray(c.aAugs) ? c.aAugs : [];
      const bList = Array.isArray(c.bAugs) ? c.bAugs : [];
      return [...aList, ...bList].some(
        (a) =>
          (a?.name || '').toLowerCase().includes(q) ||
          (a?.namePl || '').toLowerCase().includes(q)
      );
    });
  }, [combos, search, filterMode, tierFilter]);

  const renderAugChip = (aug) => {
    const disp = languageMode === 'en_only' ? aug.name : aug.namePl || aug.name;
    return (
      <Tooltip key={aug.id}>
        <TooltipTrigger asChild>
          <div className={rarityChipClasses(aug.tier, aug.isPicked, aug.isFavorite)}>
            {aug.icon && (
              <img
                src={aug.icon}
                alt={disp}
                loading="lazy"
                onError={onIconError}
                className="h-6 w-6 rounded-[6px] object-cover shrink-0"
              />
            )}
            <span className="truncate text-[11.5px] font-bold text-[var(--ch-fg)] max-w-[148px]">
              {disp}
            </span>
            <span className="rounded-[5px] bg-black/45 px-1.5 py-[1px] text-[10px] font-extrabold text-[var(--ch-secondary)] tabular-nums shrink-0">
              {aug.score}
            </span>
            {onToggleFavorite && (
              <button
                type="button"
                aria-label={aug.isFavorite ? 'Usuń z ulubionych' : 'Dodaj do ulubionych'}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFavorite(aug.id);
                }}
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border-0 bg-transparent text-[var(--ch-muted)] hover:bg-white/10 cursor-pointer"
              >
                <Star
                  size={11}
                  fill={aug.isFavorite ? '#fbbf24' : 'none'}
                  color={aug.isFavorite ? '#fbbf24' : 'currentColor'}
                />
              </button>
            )}
            {onTogglePick && (
              <button
                type="button"
                aria-label={aug.isPicked ? 'Usuń z meczu' : 'Dodaj testowo do slotu'}
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePick(aug.id);
                }}
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border-0 bg-transparent text-[var(--ch-muted)] hover:bg-white/10 cursor-pointer"
              >
                {aug.isPicked ? <Check size={11} color="#34d399" /> : <Plus size={11} />}
              </button>
            )}
          </div>
        </TooltipTrigger>
        <TooltipContent>
          <div className="flex flex-col gap-1">
            <span className="font-bold text-[var(--ch-fg)]">
              {disp} · {aug.dynamicTier || 'S'} ({aug.score} pkt)
            </span>
            <span className="text-[10.5px] text-[var(--ch-accent)]">{aug.tier}</span>
            {(aug.descPl || aug.description) && (
              <span className="text-[11px] font-normal text-[var(--ch-secondary)] leading-snug">
                {aug.descPl || aug.description}
              </span>
            )}
          </div>
        </TooltipContent>
      </Tooltip>
    );
  };

  return (
    <div className="tab-view-enter flex flex-col gap-3.5 pb-4" data-qa="combos-root">
      {/* MODERN FILTER TOOLBAR */}
      <Card className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 bg-[rgba(14,15,20,0.86)]">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
          <div className="relative flex-1 max-w-[290px] min-w-[180px]">
            <Search
              size={13}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--ch-muted)]"
            />
            <Input
              className="h-[32px] pl-8 pr-7 text-[12px]"
              placeholder="Szukaj kombo, karty lub postaci..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                aria-label="Wyczyść wyszukiwanie"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-md border-0 bg-transparent text-[var(--ch-muted)] hover:bg-[var(--ch-elevated)] hover:text-[var(--ch-fg)] cursor-pointer"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              ['all', `Wszystkie (${combos.length})`],
              ['champ', `Pod ${champion.name}`],
              ['ready', `Aktywne (${readyCount})`]
            ].map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilterMode(id)}
                className={cn(
                  'inline-flex h-[28px] items-center gap-1 rounded-[8px] border border-solid px-2.5 text-[11.5px] font-bold cursor-pointer transition-colors',
                  filterMode === id
                    ? 'border-[var(--ch-accent-border)] bg-[var(--ch-accent-soft)] text-[var(--ch-accent)]'
                    : 'border-[var(--ch-border)] bg-[var(--ch-surface)] text-[var(--ch-secondary)] hover:border-[var(--ch-border-strong)] hover:text-[var(--ch-fg)]'
                )}
              >
                {id === 'ready' && <Sparkles size={11} />}
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {['ALL', 'S+', 'S', 'A'].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTierFilter(t)}
              className={cn(
                'h-[26px] rounded-[7px] border border-solid px-2 text-[11px] font-black cursor-pointer transition-colors',
                tierFilter === t
                  ? 'border-[var(--ch-accent-border)] bg-[var(--ch-accent-soft)] text-[var(--ch-accent)]'
                  : 'border-[var(--ch-border)] bg-transparent text-[var(--ch-muted)] hover:text-[var(--ch-fg)]'
              )}
            >
              {t === 'ALL' ? 'Wszystkie tiery' : t}
            </button>
          ))}
          <Badge variant="default" className="ml-1">
            {filtered.length}
          </Badge>
        </div>
      </Card>

      {/* COMBO GRID */}
      {filtered.length === 0 ? (
        <Card className="flex flex-col items-center justify-center gap-1.5 py-12 px-6 text-center text-[var(--ch-muted)]">
          <Sparkles size={20} className="opacity-50" />
          <span className="text-[13px] font-bold text-[var(--ch-fg)]">
            Brak pasujących kombinacji
          </span>
          <span className="text-[12px]">
            Zmień wyszukiwanie lub wyłącz filtr tieru / postaci.
          </span>
        </Card>
      ) : (
        <div
          data-qa="combos-grid"
          className="grid grid-cols-1 xl:grid-cols-2 gap-3"
        >
          {filtered.map((c) => {
            const aList = Array.isArray(c.aAugs) ? c.aAugs : [];
            const bList = Array.isArray(c.bAugs) ? c.bAugs : [];
            const topA = aList[0] || null;
            const topB = bList[0] || null;
            const isHunting = Boolean(topA?.isFavorite && topB?.isFavorite);

            return (
              <Card
                key={c.id}
                className={cn(
                  'flex flex-col gap-3 p-4 bg-[rgba(14,15,20,0.88)] transition-colors hover:border-[var(--ch-border-strong)] min-w-0 overflow-hidden',
                  c.status === 'completed' && 'border-[rgba(52,211,153,0.58)] bg-[rgba(6,78,59,0.14)]',
                  c.status === 'ready' && 'border-[rgba(251,191,36,0.58)] bg-[rgba(120,53,15,0.12)]'
                )}
              >
                {/* HEADER */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Badge
                      variant={c.comboTier.variant}
                      className="h-[22px] min-w-[28px] text-[11px]"
                    >
                      {c.comboTier.label}
                    </Badge>
                    <h3 className="m-0 text-[14.5px] font-extrabold text-[var(--ch-fg)] leading-tight truncate">
                      {c.label}
                    </h3>
                    {c.status === 'completed' && (
                      <Badge variant="success">AKTYWNE!</Badge>
                    )}
                    {c.status === 'ready' && (
                      <Badge variant="warning">1/2 · POLUJ</Badge>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <Badge variant="default" className="gap-1">
                      <Flame size={10} className="text-[var(--ch-accent)]" />
                      Fit {c.champFitScore}
                    </Badge>
                    {onHuntCombo && topA && topB && (
                      <Button
                        variant={isHunting ? 'primary' : 'secondary'}
                        size="sm"
                        className="h-[26px] px-2.5 text-[11px]"
                        onClick={() => onHuntCombo(c, isHunting)}
                      >
                        <Target size={11} />
                        {isHunting ? 'Polujesz ✓' : 'Poluj'}
                      </Button>
                    )}
                  </div>
                </div>

                {/* SYNERGY MECHANIC */}
                {c.whyPl && (
                  <p className="m-0 text-[12px] leading-[1.45] text-[var(--ch-secondary)]">
                    {c.whyPl}
                  </p>
                )}

                {/* CARD A + CARD B PAIRING (Horizontal on 1-col, compact stacked on 2-col -> ZERO overflow & half height!) */}
                <div className="flex flex-col md:flex-row xl:flex-col items-stretch md:items-start xl:items-stretch gap-2 rounded-[10px] border border-solid border-[var(--ch-border)] bg-[rgba(8,9,13,0.6)] p-2.5 min-w-0 overflow-hidden">
                  <div className="flex flex-col gap-1.5 min-w-0 md:shrink-0 md:max-w-[40%] xl:max-w-full">
                    <span className="text-[10px] font-extrabold uppercase tracking-[0.06em] text-[var(--ch-muted)]">
                      Karta A
                    </span>
                    <div className="flex flex-wrap gap-1.5 min-w-0">{aList.map(renderAugChip)}</div>
                  </div>

                  <div className="flex items-center justify-center gap-2 md:pt-5 xl:pt-0 xl:justify-start shrink-0">
                    <span className="h-[1px] flex-1 bg-[var(--ch-border)] md:hidden xl:block" />
                    <span className="flex h-5 w-5 items-center justify-center rounded-full border border-solid border-[var(--ch-accent-border)] bg-[var(--ch-accent-soft)] text-[12px] font-black text-[var(--ch-accent)] leading-none shrink-0">
                      +
                    </span>
                    <span className="h-[1px] flex-1 bg-[var(--ch-border)] md:hidden xl:block" />
                  </div>

                  <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                    <span className="text-[10px] font-extrabold uppercase tracking-[0.06em] text-[var(--ch-muted)]">
                      Karta B
                    </span>
                    <div className="flex flex-wrap gap-1.5 min-w-0">{bList.map(renderAugChip)}</div>
                  </div>
                </div>

                {/* FOOTER: BEST CHAMPIONS */}
                {c.topChamps.length > 0 && (
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-[10.5px] font-bold uppercase tracking-[0.05em] text-[var(--ch-muted)]">
                      Najlepsi bohaterowie
                    </span>
                    <div className="flex items-center gap-1.5">
                      {c.topChamps.map((ch) => (
                        <Tooltip key={ch.id}>
                          <TooltipTrigger asChild>
                            <img
                              src={ch.icon}
                              alt={ch.name}
                              loading="lazy"
                              onError={onIconError}
                              className="h-6 w-6 rounded-full border border-solid border-[var(--ch-border-strong)] object-cover block"
                            />
                          </TooltipTrigger>
                          <TooltipContent>
                            <span>{ch.name}</span>
                          </TooltipContent>
                        </Tooltip>
                      ))}
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
