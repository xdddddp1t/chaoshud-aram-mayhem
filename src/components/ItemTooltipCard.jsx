import React, { useMemo } from 'react';
import LolStatIcon from './LolStatIcon';
import { parseItemDescription, tokenizeEffectText } from '../utils/itemFormat';
import { onIconError } from '../utils/ddragon';
import { TooltipContent } from './ui/Tooltip';

const TOKEN_CLASS = {
  magic: 'text-[#93c5fd] font-semibold',
  physical: 'text-[#fdba74] font-semibold',
  true: 'text-[#f8fafc] font-bold',
  heal: 'text-[#6ee7b7] font-semibold',
  num: 'text-[#fde68a] font-semibold tabular-nums',
  plain: ''
};

export function HighlightedEffectText({ text, className = '' }) {
  const parts = useMemo(() => tokenizeEffectText(text), [text]);
  return (
    <span className={className}>
      {parts.map((p, i) =>
        p.kind === 'plain' ? (
          <React.Fragment key={i}>{p.text}</React.Fragment>
        ) : (
          <span key={i} className={TOKEN_CLASS[p.kind] || ''}>
            {p.text}
          </span>
        )
      )}
    </span>
  );
}

/**
 * League of Legends in-game shop inspired item tooltip card (`v0.69.3`).
 * Renders header (icon, name, category, gold coin), 2-column LoL stat icons grid,
 * and separated passive/active blocks with damage-type highlighting.
 */
export function ItemTooltipCard({ item, name, tagLabel }) {
  const parsed = useMemo(() => parseItemDescription(item?.plainDesc || ''), [item?.plainDesc]);
  if (!item) return null;
  const displayName = name || item.namePl || item.name || 'Przedmiot';

  return (
    <div className="w-[322px] max-w-[min(340px,88vw)] rounded-[12px] border border-solid border-[rgba(230,200,138,0.28)] bg-[rgba(12,13,18,0.97)] p-3 shadow-[0_14px_38px_rgba(0,0,0,0.68),0_0_0_1px_rgba(255,255,255,0.04)_inset] text-left box-border">
      {/* HEADER: Icon + Name + Tag Pill + Gold Coin Price */}
      <div className="flex items-start gap-2.5">
        {item.icon && (
          <img
            src={item.icon}
            alt=""
            onError={onIconError}
            className="h-9 w-9 rounded-[8px] border border-solid border-[rgba(230,200,138,0.38)] object-cover shrink-0 bg-[#14161e]"
          />
        )}
        <div className="min-w-0 flex-1 flex flex-col gap-1">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[13px] font-extrabold leading-tight text-[#f4f5f7] break-words">
              {displayName}
            </span>
            {Number(item.gold) > 0 && (
              <span className="inline-flex items-center gap-1 rounded-[6px] bg-[rgba(251,191,36,0.12)] border border-solid border-[rgba(251,191,36,0.26)] px-1.5 py-[2px] text-[11px] font-extrabold text-[#fbbf24] tabular-nums shrink-0 leading-none">
                <LolStatIcon stat="gold" size={11} />
                {item.gold}g
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {tagLabel && (
              <span className="inline-flex items-center rounded-[5px] bg-[rgba(var(--accent-rgb,230,200,138),0.14)] border border-solid border-[rgba(var(--accent-rgb,230,200,138),0.32)] px-1.5 py-[1px] text-[9.5px] font-bold text-[var(--accent,#e6c88a)] leading-tight">
                {tagLabel}
              </span>
            )}
            {item.isMayhemExclusive && (
              <span className="inline-flex items-center rounded-[5px] bg-[rgba(192,132,252,0.15)] border border-solid border-[rgba(192,132,252,0.35)] px-1.5 py-[1px] text-[9.5px] font-bold text-[#d8b4fe] leading-tight">
                ARAM: Mayhem
              </span>
            )}
          </div>
        </div>
      </div>

      {/* STATS GRID (2 columns with pre-tinted LoL stat PNG icons!) */}
      {parsed.stats.length > 0 && (
        <div className="mt-2.5 grid grid-cols-2 gap-x-2.5 gap-y-1.5 border-0 border-t border-solid border-[rgba(255,255,255,0.08)] pt-2.5">
          {parsed.stats.map((st, idx) => (
            <div
              key={`${st.stat}-${idx}`}
              className="flex items-center gap-1.5 rounded-[7px] bg-[rgba(255,255,255,0.04)] px-2 py-1 min-w-0"
            >
              <LolStatIcon stat={st.stat} size={14} />
              <span className="text-[12px] font-black text-[#f8fafc] tabular-nums shrink-0 leading-none">
                {st.value}
              </span>
              <span className="truncate text-[10.5px] font-semibold text-[#a1a7b3] leading-none">
                {st.label}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* PASSIVES & ACTIVES (separated readable blocks) */}
      {parsed.effects.length > 0 && (
        <div className="mt-2.5 flex flex-col gap-1.5 border-0 border-t border-solid border-[rgba(255,255,255,0.08)] pt-2.5">
          {parsed.effects.map((ef, idx) => {
            const isActive = ef.kind === 'Użycie';
            return (
              <div
                key={idx}
                className="flex flex-col gap-0.5 rounded-[8px] bg-[rgba(255,255,255,0.03)] px-2.5 py-1.5 border border-solid border-[rgba(255,255,255,0.06)]"
              >
                <div className="flex flex-wrap items-center gap-1.5 leading-snug">
                  <span
                    className={
                      isActive
                        ? 'text-[9.5px] font-black uppercase tracking-[0.04em] text-[#fbbf24]'
                        : 'text-[9.5px] font-black uppercase tracking-[0.04em] text-[var(--accent,#e6c88a)]'
                    }
                  >
                    {ef.kind}
                    {ef.title ? ' —' : ''}
                  </span>
                  {ef.title && (
                    <span className="text-[11.5px] font-extrabold text-[#f4f5f7]">
                      {ef.title}
                    </span>
                  )}
                </div>
                <p className="m-0 text-[11px] font-normal leading-[1.45] text-[#cbd5e1]">
                  <HighlightedEffectText text={ef.body} />
                </p>
              </div>
            );
          })}
        </div>
      )}

      {parsed.fallbackText && (
        <div className="mt-2.5 border-0 border-t border-solid border-[rgba(255,255,255,0.08)] pt-2 text-[11px] font-normal leading-[1.45] text-[#cbd5e1]">
          <HighlightedEffectText text={parsed.fallbackText} />
        </div>
      )}
    </div>
  );
}

/**
 * Convenience Radix TooltipContent wrapper styled transparently so `ItemTooltipCard` owns its glass surface.
 */
export function ItemTooltipContent({ item, name, tagLabel, sideOffset = 8 }) {
  return (
    <TooltipContent
      sideOffset={sideOffset}
      collisionPadding={10}
      className="max-w-none p-0 bg-transparent border-0 shadow-none rounded-[12px]"
    >
      <ItemTooltipCard item={item} name={name} tagLabel={tagLabel} />
    </TooltipContent>
  );
}

export default ItemTooltipCard;
