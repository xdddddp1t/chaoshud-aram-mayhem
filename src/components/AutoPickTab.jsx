import React, { useState, useMemo } from 'react';
import { Search, ArrowUp, ArrowDown, X, Zap, Star } from 'lucide-react';
import { ALL_CHAMPIONS, getChampionByKey } from '../engine/recommender';
import { Card, Badge, Button, Input } from './ui';
import { cn } from '../lib/utils';

export default function AutoPickTab({
  favoriteChampionKeys = [],
  autoPickFavorites = true,
  autoAcceptMatch = false,
  onUpdateFavorites,
  onToggleAutoPick,
  onToggleAutoAccept
}) {
  const [search, setSearch] = useState('');

  const favChamps = useMemo(
    () => favoriteChampionKeys.map((k) => getChampionByKey(k)).filter(Boolean),
    [favoriteChampionKeys]
  );

  const favKeySet = useMemo(() => new Set(favoriteChampionKeys.map(Number)), [favoriteChampionKeys]);

  const filteredChamps = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return ALL_CHAMPIONS;
    return ALL_CHAMPIONS.filter((c) => c.name.toLowerCase().includes(q));
  }, [search]);

  const toggleFav = (champKey) => {
    const k = Number(champKey);
    if (favKeySet.has(k)) {
      onUpdateFavorites(favoriteChampionKeys.filter((x) => Number(x) !== k));
    } else {
      onUpdateFavorites([...favoriteChampionKeys, k]);
    }
  };

  const movePriority = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= favoriteChampionKeys.length) return;
    const next = [...favoriteChampionKeys];
    const tmp = next[idx];
    next[idx] = next[target];
    next[target] = tmp;
    onUpdateFavorites(next);
  };

  return (
    <div className="flex flex-col gap-3.5 tab-view-enter">
      {/* TOP AUTOMATION TOGGLES */}
      <Card className="p-3.5 flex flex-col gap-3 border-[var(--ch-border)] bg-[var(--ch-card)]">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="min-w-0 flex-1 basis-[260px]">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[15px] font-extrabold text-[var(--ch-fg)] tracking-[-0.01em]">
                Auto-Wybór Ulubionych Postaci w Lobby
              </span>
              <Badge variant="warning" className="text-[10.5px]">
                Na własną odpowiedzialność
              </Badge>
            </div>
            <p className="m-0 mt-1 text-[12px] leading-[1.45] text-[var(--ch-muted)]">
              Gdy jedna z poniższych postaci pojawi się w ofertach lub na ławce, aplikacja wybierze ją automatycznie zgodnie z kolejnością priorytetu.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-[10px] border border-solid border-[var(--ch-border)] bg-[rgba(0,0,0,0.28)] shrink-0">
            <button
              type="button"
              onClick={() => onToggleAutoPick(!autoPickFavorites)}
              className={cn(
                'inline-flex items-center gap-1.5 h-[30px] px-3 rounded-[7px] text-[12px] font-bold cursor-pointer border-0 transition-colors',
                autoPickFavorites
                  ? 'bg-[var(--ch-accent)] text-[var(--ch-accent-fg)]'
                  : 'bg-transparent text-[var(--ch-secondary)] hover:text-[var(--ch-fg)]'
              )}
            >
              <Zap size={12} /> Auto-Wybór: {autoPickFavorites ? 'Wł.' : 'Wył.'}
            </button>
            <button
              type="button"
              onClick={() => onToggleAutoAccept(!autoAcceptMatch)}
              className={cn(
                'inline-flex items-center gap-1.5 h-[30px] px-3 rounded-[7px] text-[12px] font-bold cursor-pointer border-0 transition-colors',
                autoAcceptMatch
                  ? 'bg-[var(--ch-accent)] text-[var(--ch-accent-fg)]'
                  : 'bg-transparent text-[var(--ch-secondary)] hover:text-[var(--ch-fg)]'
              )}
            >
              Auto-Akceptuj: {autoAcceptMatch ? 'Wł.' : 'Wył.'}
            </button>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-[310px_minmax(0,1fr)] gap-3.5 items-start">
        {/* LEFT: ORDERED PRIORITY LIST */}
        <Card className="p-3.5 flex flex-col gap-2.5 border-[var(--ch-border)] bg-[var(--ch-card)]">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.06em] text-[var(--ch-muted)]">
              <Star size={13} className="text-[var(--ch-accent)]" /> Priorytet ulubionych ({favChamps.length})
            </span>
            {favChamps.length > 0 && (
              <Button
                variant="danger"
                size="sm"
                className="h-[26px] px-2.5 text-[11px]"
                onClick={() => onUpdateFavorites([])}
              >
                Wyczyść
              </Button>
            )}
          </div>

          {favChamps.length === 0 ? (
            <div className="text-[12px] leading-relaxed text-[var(--ch-muted)] py-2">
              Kliknij postacie po prawej, aby dodać je na listę priorytetów. Postać #1 ma najwyższy priorytet.
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {favChamps.map((c, idx) => (
                <div
                  key={c.key}
                  className="flex items-center gap-2.5 rounded-[10px] border border-solid border-[var(--ch-border)] bg-[var(--ch-surface)] px-2.5 py-2"
                >
                  <span
                    className={cn(
                      'w-[22px] h-[22px] rounded-[6px] text-[11px] font-extrabold inline-flex items-center justify-center shrink-0 tabular-nums',
                      idx === 0
                        ? 'bg-[var(--ch-accent)] text-[var(--ch-accent-fg)]'
                        : 'bg-[var(--ch-card)] text-[var(--ch-secondary)]'
                    )}
                  >
                    {idx + 1}
                  </span>
                  <img
                    src={c.icon}
                    alt={c.name}
                    className="w-7 h-7 rounded-[7px] object-cover border border-solid border-[var(--ch-border-strong)] shrink-0"
                  />
                  <span className="text-[13px] font-bold flex-1 truncate text-[var(--ch-fg)]">
                    {c.name}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => movePriority(idx, -1)}
                      title="Wyższy priorytet"
                      className="w-6 h-6 rounded-[6px] border border-solid border-[var(--ch-border)] bg-[var(--ch-card)] text-[var(--ch-secondary)] hover:text-[var(--ch-fg)] hover:border-[var(--ch-border-strong)] inline-flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                    >
                      <ArrowUp size={11} />
                    </button>
                    <button
                      type="button"
                      disabled={idx === favChamps.length - 1}
                      onClick={() => movePriority(idx, 1)}
                      title="Niższy priorytet"
                      className="w-6 h-6 rounded-[6px] border border-solid border-[var(--ch-border)] bg-[var(--ch-card)] text-[var(--ch-secondary)] hover:text-[var(--ch-fg)] hover:border-[var(--ch-border-strong)] inline-flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                    >
                      <ArrowDown size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleFav(c.key)}
                      title="Usuń z ulubionych"
                      className="w-6 h-6 rounded-[6px] border border-solid border-[rgba(248,113,113,0.3)] bg-[rgba(248,113,113,0.1)] text-[#fca5a5] hover:bg-[rgba(248,113,113,0.2)] inline-flex items-center justify-center cursor-pointer"
                    >
                      <X size={11} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* RIGHT: CHAMPION PICKER GRID */}
        <Card className="p-3.5 flex flex-col gap-3 border-[var(--ch-border)] bg-[var(--ch-card)]">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="text-[11px] font-extrabold uppercase tracking-[0.06em] text-[var(--ch-muted)]">
              Dodaj postacie do ulubionych ({filteredChamps.length})
            </span>
            <div className="relative w-[220px]">
              <Search
                size={13}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--ch-muted)]"
              />
              <Input
                placeholder="Szukaj bohatera..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-[32px] pl-8 pr-7 text-[12px]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 border-0 bg-transparent text-[var(--ch-muted)] hover:text-[var(--ch-fg)] cursor-pointer p-0.5"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-[repeat(auto-fill,minmax(74px,1fr))] gap-1.5 max-h-[450px] overflow-y-auto pr-1">
            {filteredChamps.map((c) => {
              const rank = favoriteChampionKeys.findIndex((k) => Number(k) === Number(c.key));
              const isFav = rank >= 0;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggleFav(c.key)}
                  className={cn(
                    'relative flex flex-col items-center gap-1 rounded-[10px] border border-solid p-1.5 cursor-pointer transition-colors min-w-0',
                    isFav
                      ? 'border-[var(--ch-accent)] bg-[rgba(var(--ch-accent-rgb),0.14)]'
                      : 'border-[var(--ch-border)] bg-[var(--ch-surface)] hover:border-[var(--ch-border-strong)] hover:bg-[var(--ch-hover)]'
                  )}
                >
                  {isFav && (
                    <span className="absolute top-1 right-1 rounded-[5px] bg-[var(--ch-accent)] text-[var(--ch-accent-fg)] text-[9.5px] font-black px-1 leading-[15px] tabular-nums">
                      #{rank + 1}
                    </span>
                  )}
                  <img
                    src={c.icon}
                    alt={c.name}
                    loading="lazy"
                    className="w-11 h-11 rounded-[8px] object-cover block"
                  />
                  <span className="max-w-full truncate text-[10.5px] font-bold text-[var(--ch-fg)]">
                    {c.name}
                  </span>
                </button>
              );
            })}
          </div>
        </Card>
      </div>
    </div>
  );
}
