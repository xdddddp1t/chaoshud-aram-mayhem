import React, { useState, useMemo } from 'react';
import { ExternalLink, Sparkles, Shield, Swords, Flame, Heart, Layers, ShoppingBag } from 'lucide-react';
import { Card, Badge, Button } from './ui';
import { rustBridge } from '../bridge';
import { ALL_AUGMENTS, getChampionById } from '../engine/recommender';
import { onIconError } from '../utils/ddragon';
import { cn } from '../lib/utils';
import ARAM_PATCH_NOTES from '../data/patchNotes.json';

function findAugmentByName(name) {
  const target = String(name || '').trim().toLowerCase();
  if (!target) return null;
  return (
    ALL_AUGMENTS.find(
      (a) =>
        (a.name || '').toLowerCase() === target ||
        (a.namePl || '').toLowerCase() === target
    ) ||
    ALL_AUGMENTS.find(
      (a) =>
        (a.name || '').toLowerCase().includes(target) ||
        (a.namePl || '').toLowerCase().includes(target)
    ) ||
    null
  );
}

function getKindVariant(kind) {
  if (kind === 'buff') return 'success';
  if (kind === 'nerf') return 'danger';
  if (kind === 'new') return 'warning';
  if (kind === 'adjust') return 'accent';
  return 'default';
}

function getToneClasses(tone) {
  if (tone === 'buff') return 'bg-[rgba(16,185,129,0.14)] text-[#6ee7b7] border-[rgba(52,211,153,0.34)]';
  if (tone === 'nerf') return 'bg-[rgba(239,68,68,0.15)] text-[#fca5a5] border-[rgba(248,113,113,0.34)]';
  if (tone === 'new') return 'bg-[rgba(245,158,11,0.15)] text-[#fde68a] border-[rgba(251,191,36,0.34)]';
  return 'bg-[var(--ch-elevated)] text-[var(--ch-secondary)] border-[var(--ch-border-mid)]';
}

function PatchNotesView({ clientPatch }) {
  const [filter, setFilter] = useState('all');

  const augmentIconMap = useMemo(() => {
    const map = {};
    for (const sec of ARAM_PATCH_NOTES.sections) {
      for (const it of sec.items) {
        for (const nm of it.augmentNames || []) {
          if (!map[nm]) {
            map[nm] = findAugmentByName(nm);
          }
        }
      }
    }
    return map;
  }, []);

  const visibleSections =
    filter === 'all'
      ? ARAM_PATCH_NOTES.sections
      : ARAM_PATCH_NOTES.sections.filter((s) => s.id === filter);

  const renderLeadingVisual = (item) => {
    if (Array.isArray(item.augmentNames) && item.augmentNames.length > 0) {
      const resolved = item.augmentNames.map((nm) => ({ nm, aug: augmentIconMap[nm] }));
      const withIcons = resolved.filter((x) => x.aug?.icon);
      if (withIcons.length > 0) {
        return (
          <div className="flex items-center -space-x-1.5 shrink-0">
            {withIcons.slice(0, 3).map(({ nm, aug }) => (
              <img
                key={nm}
                src={aug.icon}
                alt={nm}
                title={aug.namePl || aug.name}
                className="w-[34px] h-[34px] rounded-[9px] object-cover border border-solid border-[var(--ch-border-strong)] bg-[var(--ch-canvas)]"
                loading="lazy"
                onError={onIconError}
              />
            ))}
          </div>
        );
      }
      return (
        <div className="w-[36px] h-[36px] rounded-[10px] border border-solid border-[var(--ch-border-mid)] bg-[var(--ch-canvas)] flex items-center justify-center shrink-0 text-[var(--ch-accent)]">
          <Sparkles size={18} />
        </div>
      );
    }

    if (Array.isArray(item.championIds) && item.championIds.length > 0) {
      const champs = item.championIds.map((id) => getChampionById(id)).filter(Boolean);
      return (
        <div className="flex items-center gap-1 flex-wrap max-w-[110px] shrink-0">
          {champs.map((c) => (
            <img
              key={c.id}
              src={c.icon}
              alt={c.name}
              title={c.name}
              className="w-[30px] h-[30px] rounded-[8px] object-cover border border-solid border-[var(--ch-border-mid)]"
              loading="lazy"
              onError={onIconError}
            />
          ))}
        </div>
      );
    }

    const SysIcon =
      item.sysIcon === 'heart' ? Heart : item.sysIcon === 'layers' ? Layers : ShoppingBag;
    return (
      <div className="w-[36px] h-[36px] rounded-[10px] border border-solid border-[var(--ch-border-mid)] bg-[var(--ch-canvas)] flex items-center justify-center shrink-0 text-[var(--ch-accent)]">
        <SysIcon size={18} />
      </div>
    );
  };

  return (
    <div className="tab-view-enter flex flex-col gap-3.5 pb-4">
      {/* COMPACT 1-LINE HEADER */}
      <Card className="px-4 py-3 flex items-center justify-between gap-2.5 flex-wrap">
        <div className="flex items-center gap-2.5 min-w-0">
          <Flame size={16} className="text-[var(--ch-accent)] shrink-0" />
          <h1 className="m-0 text-[15.5px] font-extrabold text-[var(--ch-fg)] truncate">
            Patch Notes · ARAM &amp; Mayhem
          </h1>
          <Badge variant="default" className="h-[22px] px-2.5 text-[11px]">
            {clientPatch || ARAM_PATCH_NOTES.patch}
          </Badge>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {[
            { id: 'all', label: 'Wszystko' },
            { id: 'augments', label: 'Karty' },
            { id: 'champions', label: 'Bohaterowie' },
            { id: 'items', label: 'Przedmioty' }
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={cn(
                'h-[28px] px-2.5 rounded-[8px] border border-solid text-[12px] font-bold cursor-pointer transition-colors',
                filter === f.id
                  ? 'border-[var(--ch-accent)] bg-[var(--ch-accent)] text-[var(--ch-accent-fg)]'
                  : 'border-[var(--ch-border-mid)] bg-[var(--ch-elevated)] text-[var(--ch-secondary)] hover:text-[var(--ch-fg)] hover:border-[var(--ch-border-strong)]'
              )}
            >
              {f.label}
            </button>
          ))}
          <Button
            variant="primary"
            size="sm"
            className="h-[28px] px-3 text-[12px]"
            onClick={() => rustBridge.openExternalUrl(ARAM_PATCH_NOTES.riotUrl)}
          >
            Riot <ExternalLink size={12} />
          </Button>
        </div>
      </Card>

      {visibleSections.map((sec) => {
        const IconComp = sec.icon === 'sparkles' ? Sparkles : sec.icon === 'swords' ? Swords : Shield;
        return (
          <section key={sec.id} className="flex flex-col gap-2">
            <div className="inline-flex items-center gap-1.5 text-[11.5px] font-extrabold uppercase tracking-[0.06em] text-[var(--ch-muted)] px-0.5">
              <IconComp size={14} className="text-[var(--ch-accent)]" />
              <span>{sec.title}</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {sec.items.map((item, idx) => (
                <Card
                  key={idx}
                  className="p-3.5 flex flex-col gap-2.5 transition-colors hover:border-[var(--ch-border-mid)]"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    {renderLeadingVisual(item)}
                    <div className="min-w-0 flex-1 flex flex-col gap-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[13px] font-bold text-[var(--ch-fg)] leading-snug">
                          {item.name}
                        </span>
                        <Badge variant={getKindVariant(item.kind)} className="shrink-0 text-[10px] px-2 py-[2px]">
                          {item.badge}
                        </Badge>
                      </div>
                      {Array.isArray(item.diffs) && item.diffs.length > 0 && (
                        <div className="flex items-center gap-1 flex-wrap mt-0.5">
                          {item.diffs.map((d, di) => (
                            <span
                              key={di}
                              className={cn(
                                'inline-flex items-center rounded-[5px] border border-solid px-1.5 py-[2px] text-[10.5px] font-bold tabular-nums leading-none',
                                getToneClasses(d.tone)
                              )}
                            >
                              {d.label}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  <p className="m-0 text-[12px] leading-relaxed text-[var(--ch-secondary)]">
                    {item.detail}
                  </p>
                </Card>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export default React.memo(PatchNotesView);
