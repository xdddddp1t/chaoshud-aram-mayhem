import React from 'react';
import { Sparkles, Check, Plus, Star } from 'lucide-react';
import { Badge, Button, Popover, PopoverTrigger, PopoverContent } from './ui';
import { cn } from '../lib/utils';

const RARITY_BORDER = {
  Prismatic: 'border-[rgba(216,180,254,0.45)]',
  Gold: 'border-[rgba(251,191,36,0.38)]',
  Silver: 'border-[rgba(148,163,184,0.34)]'
};

const RARITY_PILL = {
  Prismatic: 'bg-[rgba(192,132,252,0.16)] text-[#e9d5ff] border-[rgba(192,132,252,0.38)]',
  Gold: 'bg-[rgba(251,191,36,0.14)] text-[#fde68a] border-[rgba(251,191,36,0.34)]',
  Silver: 'bg-[rgba(148,163,184,0.14)] text-[#e2e8f0] border-[rgba(148,163,184,0.32)]'
};

const tierVariant = (raw) => {
  const t = raw === 'MUST HAVE' ? 'S+' : raw || 'D';
  return t === 'S+' ? 'splus' : t === 'S' ? 's' : t === 'A' ? 'a' : t === 'B' ? 'b' : t === 'C' ? 'c' : 'd';
};

const AugmentCard = React.memo(function AugmentCard({
  augment,
  onTogglePick,
  onToggleFavorite,
  compact = false,
  highlightBest = false,
  languageMode = 'pl_dual',
  itemSynergyMode = 'hover',
  isCompareSelected = false
}) {
  if (!augment || augment.id == null) return null;

  const primaryName =
    languageMode === 'en_only' ? augment.name : augment.namePl || augment.name;
  const secondaryName =
    languageMode === 'pl_dual' && augment.namePl && augment.namePl !== augment.name
      ? augment.name
      : null;
  const descText =
    languageMode === 'en_only'
      ? augment.description
      : augment.descPl || augment.description;

  const synItems = (augment.resolvedSynergyItems || []).slice(0, 4);
  const hasPrevSynergy = augment.activeSynergies && augment.activeSynergies.length > 0;
  const hasHoverExtras = (synItems.length > 0 && itemSynergyMode !== 'hidden') || Boolean(augment.notes);
  const rarity = augment.tier || 'Gold';
  const dynTier = augment.dynamicTier === 'MUST HAVE' ? 'S+' : augment.dynamicTier || 'B';

  return (
    <div
      data-rarity={rarity}
      className={cn(
        'flex flex-col gap-2 rounded-[12px] border border-solid bg-[var(--ch-card)] min-w-0 transition-colors',
        compact ? 'p-2.5' : 'p-3',
        highlightBest
          ? 'border-[rgba(var(--ch-accent-rgb),0.75)] shadow-[0_0_16px_rgba(var(--ch-accent-rgb),0.16)]'
          : augment.isFavorite
          ? 'border-[rgba(251,191,36,0.62)]'
          : augment.isPicked
          ? 'border-[rgba(52,211,153,0.58)]'
          : isCompareSelected
          ? 'border-[var(--ch-accent)]'
          : RARITY_BORDER[rarity] || 'border-[var(--ch-border)]'
      )}
    >
      {/* HEADER */}
      <div className="flex items-start gap-2.5 min-w-0">
        {augment.icon && (
          <img
            src={augment.icon}
            alt={primaryName}
            loading="lazy"
            className={cn(
              'rounded-[9px] border border-solid border-[rgba(255,255,255,0.14)] object-cover shrink-0 bg-[#12141b]',
              compact ? 'w-[34px] h-[34px]' : 'w-10 h-10'
            )}
          />
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-1.5">
            <div className="min-w-0">
              <div className="text-[13px] font-extrabold text-[var(--ch-fg)] leading-tight break-words">
                {primaryName}
              </div>
              {secondaryName && (
                <div className="text-[10.5px] text-[var(--ch-muted)] truncate">{secondaryName}</div>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {onToggleFavorite && (
                <button
                  type="button"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    try {
                      onToggleFavorite(augment.id);
                    } catch (err) {
                      console.error('[ChaosHub] favorite toggle failed', err);
                    }
                  }}
                  title={augment.isFavorite ? 'Usuń z ulubionych' : 'Dodaj do ulubionych dla tej postaci'}
                  className={cn(
                    'w-6 h-6 rounded-[6px] border border-solid inline-flex items-center justify-center cursor-pointer transition-colors',
                    augment.isFavorite
                      ? 'border-[rgba(251,191,36,0.55)] bg-[rgba(251,191,36,0.16)] text-[#fbbf24]'
                      : 'border-[var(--ch-border)] bg-[var(--ch-surface)] text-[var(--ch-muted)] hover:text-[#fbbf24]'
                  )}
                >
                  <Star
                    size={12}
                    fill={augment.isFavorite ? '#fbbf24' : 'none'}
                    color={augment.isFavorite ? '#fbbf24' : 'currentColor'}
                  />
                </button>
              )}
              <Badge variant={tierVariant(dynTier)} className="px-1.5 py-[1px] text-[10.5px] font-black">
                {dynTier}
              </Badge>
              <span className="text-[11.5px] font-extrabold text-[var(--ch-secondary)] tabular-nums">
                {augment.score}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 mt-1 flex-wrap">
            <span
              className={cn(
                'inline-flex items-center rounded-[5px] border border-solid px-1.5 py-[1px] text-[9.5px] font-bold leading-tight',
                RARITY_PILL[rarity] || RARITY_PILL.Gold
              )}
            >
              {rarity}
            </span>
            {augment.isFavorite && (
              <span className="inline-flex items-center rounded-[5px] border border-solid border-[rgba(251,191,36,0.4)] bg-[rgba(251,191,36,0.14)] px-1.5 py-[1px] text-[9.5px] font-bold text-[#fde68a] leading-tight">
                Ulubiona
              </span>
            )}
            {highlightBest && (
              <span className="inline-flex items-center rounded-[5px] border border-solid border-[rgba(var(--ch-accent-rgb),0.45)] bg-[rgba(var(--ch-accent-rgb),0.16)] px-1.5 py-[1px] text-[9.5px] font-bold text-[var(--ch-accent)] leading-tight">
                Najlepsza
              </span>
            )}
            {augment.confidence?.level === 'LOW' && (
              <span
                title={`Mała próbka danych (szac. ~${augment.confidence.sampleEst || 0} gier) — ostrożniejsza pewność`}
                className="inline-flex items-center rounded-full border border-solid border-[rgba(245,158,11,0.35)] bg-[rgba(245,158,11,0.14)] px-1.5 py-[1px] text-[9.5px] font-semibold text-[#fbbf24] leading-tight"
              >
                Mała próba
              </span>
            )}
          </div>
        </div>
      </div>

      {/* VERIFIED CARD-TO-CARD SYNERGY */}
      {hasPrevSynergy && augment.activeSynergies?.[0] && (
        <div className="rounded-[8px] border border-solid border-[rgba(52,211,153,0.32)] bg-[rgba(16,185,129,0.09)] px-2.5 py-1.5 text-[11px] leading-snug text-[#6ee7b7]">
          <div className="flex items-center gap-1.5 font-bold">
            <Sparkles size={11} className="text-[#34d399] shrink-0" />
            <span>
              {typeof augment.activeSynergies[0] === 'string'
                ? augment.activeSynergies[0]
                : augment.activeSynergies[0]?.label || augment.activeSynergies[0]?.name || 'Synergia'}
              {augment.activeSynergies[0]?.partners
                ? ` · z: ${augment.activeSynergies[0].partners}`
                : ''}
            </span>
          </div>
          {augment.activeSynergies[0]?.why && (
            <div className="text-[10.5px] text-[#a7f3d0] opacity-90 mt-0.5">
              {augment.activeSynergies[0].why}
            </div>
          )}
        </div>
      )}

      {/* DESCRIPTION */}
      <div
        title={descText}
        className="text-[11.5px] leading-[1.42] text-[var(--ch-secondary)] line-clamp-3"
      >
        {descText}
      </div>

      {/* INLINE SYNERGY ITEMS */}
      {itemSynergyMode === 'always' && hasHoverExtras && (
        <div className="flex flex-col gap-1.5 rounded-[8px] border border-solid border-[var(--ch-border)] bg-[rgba(0,0,0,0.22)] p-2">
          {synItems.length > 0 && (
            <>
              <div className="text-[10px] font-extrabold uppercase tracking-[0.05em] text-[var(--ch-muted)]">
                Dobra z przedmiotami:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {synItems.map((it) => {
                  const iname = languageMode === 'en_only' ? it.name : it.namePl || it.name;
                  const hi = it.owned || it.inBuild;
                  return (
                    <div
                      key={it.key}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-[6px] border border-solid px-1.5 py-0.5 text-[10.5px] font-semibold',
                        hi
                          ? 'border-[rgba(var(--ch-accent-rgb),0.45)] bg-[rgba(var(--ch-accent-rgb),0.14)] text-[var(--ch-fg)]'
                          : 'border-[var(--ch-border)] bg-[var(--ch-surface)] text-[var(--ch-secondary)]'
                      )}
                    >
                      <img src={it.icon} alt={iname} loading="lazy" className="w-4 h-4 rounded-[3px] object-cover" />
                      <span>{iname}</span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
          {augment.notes && (
            <div className="text-[10.5px] leading-snug text-[var(--ch-secondary)]">
              <strong className="text-[var(--ch-fg)]">Notatka:</strong> {augment.notes}
            </div>
          )}
        </div>
      )}

      {augment.reasons && augment.reasons[0] && (
        <div
          title={augment.reasons[0]}
          className={cn(
            'text-[11px] font-semibold truncate',
            !augment.isFavorite && augment.score < 54 ? 'text-[#fca5a5]' : 'text-[var(--ch-accent)]'
          )}
        >
          {augment.reasons[0]}
        </div>
      )}

      {/* FOOTER */}
      <div className="flex items-center justify-between gap-2 pt-1.5 mt-auto border-0 border-t border-solid border-[var(--ch-border)]">
        <span className="text-[10.5px] font-semibold text-[var(--ch-muted)] truncate">
          {augment.aramkit
            ? `ARAMKit ${augment.aramkit.tier} · ${augment.aramkit.winRate}% WR`
            : rarity}
        </span>

        <div className="flex items-center gap-1.5 shrink-0">
          {itemSynergyMode === 'hover' && hasHoverExtras && (
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  onClick={(e) => e.stopPropagation()}
                  className="h-[24px] px-2 rounded-[6px] border border-solid border-[var(--ch-border)] bg-[var(--ch-surface)] text-[10.5px] font-bold text-[var(--ch-secondary)] hover:text-[var(--ch-fg)] hover:border-[var(--ch-border-strong)] cursor-pointer"
                >
                  {synItems.length > 0 ? `Itemy (${synItems.length})` : 'Info'}
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-[260px] p-2.5 flex flex-col gap-2">
                {synItems.length > 0 && (
                  <>
                    <div className="text-[10px] font-extrabold uppercase tracking-[0.05em] text-[var(--ch-muted)]">
                      Dobra z przedmiotami:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {synItems.map((it) => {
                        const iname = languageMode === 'en_only' ? it.name : it.namePl || it.name;
                        const hi = it.owned || it.inBuild;
                        return (
                          <div
                            key={it.key}
                            className={cn(
                              'inline-flex items-center gap-1 rounded-[6px] border border-solid px-1.5 py-0.5 text-[10.5px] font-semibold',
                              hi
                                ? 'border-[rgba(var(--ch-accent-rgb),0.45)] bg-[rgba(var(--ch-accent-rgb),0.14)] text-[var(--ch-fg)]'
                                : 'border-[var(--ch-border)] bg-[var(--ch-surface)] text-[var(--ch-secondary)]'
                            )}
                          >
                            <img src={it.icon} alt={iname} loading="lazy" className="w-4 h-4 rounded-[3px] object-cover" />
                            <span>{iname}</span>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
                {augment.notes && (
                  <div className="text-[11px] leading-snug text-[var(--ch-secondary)]">
                    <strong className="text-[var(--ch-fg)]">Notatka:</strong> {augment.notes}
                  </div>
                )}
                {(augment.aramkit || (augment.stages && augment.stages.length > 0)) && (
                  <div className="flex items-center gap-2 text-[10.5px] text-[var(--ch-muted)] pt-1.5 border-0 border-t border-solid border-[var(--ch-border)]">
                    {augment.aramkit && (
                      <span>
                        ARAMKit:{' '}
                        <strong className="text-[var(--ch-fg)]">
                          {augment.aramkit.tier} · {augment.aramkit.winRate}% WR
                        </strong>
                      </span>
                    )}
                    {augment.stages && augment.stages.length > 0 && (
                      <span>Rundy: {augment.stages.join(', ')}</span>
                    )}
                  </div>
                )}
              </PopoverContent>
            </Popover>
          )}

          {onTogglePick && (
            <Button
              variant={augment.isPicked ? 'primary' : 'secondary'}
              size="sm"
              className="h-[26px] px-2"
              onClick={(ev) => {
                ev.stopPropagation();
                try {
                  onTogglePick(augment.id);
                } catch (err) {
                  console.error('[ChaosHub] card pick failed', err);
                }
              }}
              title="Dodaj testowo do slotu (w grze zapisuje się automatycznie)"
            >
              {augment.isPicked ? <Check size={11} /> : <Plus size={11} />}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
});

export default AugmentCard;
