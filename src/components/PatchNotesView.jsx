import React, { useState, useMemo } from 'react';
import { ExternalLink, Sparkles, Shield, Swords, Flame, Heart, Layers, ShoppingBag } from 'lucide-react';
import { rustBridge } from '../bridge';
import { ALL_AUGMENTS, getChampionById } from '../engine/recommender';
import { onIconError } from '../utils/ddragon';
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
          <div className="patch-visual-stack">
            {withIcons.slice(0, 3).map(({ nm, aug }) => (
              <img
                key={nm}
                src={aug.icon}
                alt={nm}
                title={aug.namePl || aug.name}
                className="patch-aug-ico"
                loading="lazy"
                onError={onIconError}
              />
            ))}
          </div>
        );
      }
      return (
        <div className="patch-sys-ico">
          <Sparkles size={18} color="var(--cyan)" />
        </div>
      );
    }

    if (Array.isArray(item.championIds) && item.championIds.length > 0) {
      const champs = item.championIds.map((id) => getChampionById(id)).filter(Boolean);
      return (
        <div className="patch-champ-strip">
          {champs.map((c) => (
            <img
              key={c.id}
              src={c.icon}
              alt={c.name}
              title={c.name}
              className="patch-champ-ava"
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
      <div className="patch-sys-ico">
        <SysIcon size={18} color="var(--cyan)" />
      </div>
    );
  };

  return (
    <div className="tab-view-enter" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* COMPACT 1-LINE HEADER (VARIANT B) */}
      <div className="v31-card v31-row-between" style={{ padding: '12px 16px', flexWrap: 'wrap', gap: 10 }}>
        <div className="v31-row" style={{ gap: 9, minWidth: 0 }}>
          <Flame size={16} color="var(--accent, #f2f3f5)" style={{ flexShrink: 0 }} />
          <h1 className="v31-title" style={{ fontSize: 15.5, margin: 0 }}>
            Patch Notes · ARAM &amp; Mayhem
          </h1>
          <span className="v31-chip" style={{ height: 24, fontSize: 11.5 }}>
            {clientPatch || ARAM_PATCH_NOTES.patch}
          </span>
        </div>

        <div className="v31-row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {[
            { id: 'all', label: 'Wszystko' },
            { id: 'augments', label: 'Karty' },
            { id: 'champions', label: 'Bohaterowie' },
            { id: 'items', label: 'Przedmioty' }
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              className={`v31-chip ${filter === f.id ? 'active' : ''}`}
              style={{ height: 28, fontSize: 12 }}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
          <button
            type="button"
            className="v31-btn primary"
            style={{ height: 28, fontSize: 12 }}
            onClick={() => rustBridge.openExternalUrl(ARAM_PATCH_NOTES.riotUrl)}
          >
            Riot <ExternalLink size={12} />
          </button>
        </div>
      </div>

      {visibleSections.map((sec) => {
        const IconComp = sec.icon === 'sparkles' ? Sparkles : sec.icon === 'swords' ? Swords : Shield;
        return (
          <section key={sec.id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="v31-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <IconComp size={14} color="var(--accent, #f2f3f5)" />
              <span>{sec.title}</span>
            </div>
            <div className="v31-patch-grid">
              {sec.items.map((item, idx) => (
                <div key={idx} className="v31-patch-card">
                  <div className="patch-card-top">
                    {renderLeadingVisual(item)}
                    <div className="patch-card-head-text">
                      <div className="v31-row-between" style={{ gap: 8 }}>
                        <span className="patch-card-title">{item.name}</span>
                        <span className={`patch-tag ${item.kind}`}>{item.badge}</span>
                      </div>
                      {Array.isArray(item.diffs) && item.diffs.length > 0 && (
                        <div className="patch-diff-row">
                          {item.diffs.map((d, di) => (
                            <span key={di} className={`patch-diff-pill tone-${d.tone || 'neutral'}`}>
                              {d.label}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  <p className="patch-card-detail">{item.detail}</p>
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export default React.memo(PatchNotesView);
