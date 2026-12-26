import React, { useState, useMemo } from 'react';
import { Search, Info, LayoutGrid, List, Star } from 'lucide-react';
import { GENERAL_NOTES } from '../engine/recommender';
import AugmentCard from './AugmentCard';

const TIER_ORDER = ['MUST HAVE', 'S', 'A', 'B', 'C', 'D'];

export default function TierListTab({
  rankedAugments,
  onTogglePick,
  onToggleFavorite,
  languageMode = 'pl_dual',
  itemSynergyMode = 'hover'
}) {
  const [rarityFilter, setRarityFilter] = useState('ALL');
  const [onlyNotes, setOnlyNotes] = useState(false);
  const [search, setSearch] = useState('');
  const [compactMode, setCompactMode] = useState(true);
  const [inspectedId, setInspectedId] = useState(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rankedAugments.filter((a) => {
      if (rarityFilter !== 'ALL' && a.tier !== rarityFilter) return false;
      if (onlyNotes && !a.notes) return false;
      if (
        q &&
        !a.name.toLowerCase().includes(q) &&
        !(a.namePl || '').toLowerCase().includes(q) &&
        !(a.descPl || '').toLowerCase().includes(q) &&
        !a.description.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [rankedAugments, rarityFilter, onlyNotes, search]);

  const grouped = useMemo(() => {
    const map = Object.fromEntries(TIER_ORDER.map((t) => [t, []]));
    for (const a of filtered) {
      if (map[a.dynamicTier]) map[a.dynamicTier].push(a);
    }
    return map;
  }, [filtered]);

  const inspectedAug = useMemo(
    () => (inspectedId ? rankedAugments.find((a) => a.id === inspectedId) : null),
    [inspectedId, rankedAugments]
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="filter-bar" style={{ marginBottom: 0 }}>
        <div className="search-wrap" style={{ maxWidth: 280 }}>
          <Search size={14} className="search-icon" />
          <input
            className="search-input"
            placeholder="Szukaj karty..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {['ALL', 'Prismatic', 'Gold', 'Silver'].map((r) => (
          <button
            key={r}
            className={`pill-btn ${rarityFilter === r ? 'active' : ''}`}
            onClick={() => setRarityFilter(r)}
          >
            {r === 'ALL' ? 'Wszystkie' : r}
          </button>
        ))}

        <button
          className={`pill-btn ${onlyNotes ? 'active' : ''}`}
          onClick={() => setOnlyNotes(!onlyNotes)}
        >
          Pro-Tipy ({rankedAugments.filter((a) => a.notes).length})
        </button>

        <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
          <button
            className={`pill-btn ${compactMode ? 'active' : ''}`}
            onClick={() => setCompactMode(true)}
          >
            <LayoutGrid size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5 }} />
            Kompaktowa
          </button>
          <button
            className={`pill-btn ${!compactMode ? 'active' : ''}`}
            onClick={() => setCompactMode(false)}
          >
            <List size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5 }} />
            Karty
          </button>
        </div>
      </div>

      {compactMode && inspectedAug && (
        <div style={{ maxWidth: 540 }}>
          <AugmentCard
            augment={inspectedAug}
            onTogglePick={onTogglePick}
            onToggleFavorite={onToggleFavorite}
            languageMode={languageMode}
            itemSynergyMode={itemSynergyMode}
          />
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {TIER_ORDER.map((tier) => {
          const list = grouped[tier];
          if (!list || list.length === 0) return null;
          const isMust = tier === 'MUST HAVE';
          const tierCssKey = isMust ? 'MUST' : tier;

          if (compactMode) {
            return (
              <div
                key={tier}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '96px 1fr',
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 12,
                  overflow: 'hidden'
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 12,
                    borderRight: '1px solid var(--border-subtle)',
                    background: 'var(--bg-elevated)',
                    textAlign: 'center'
                  }}
                >
                  <span
                    className={`tier-badge tier-${tierCssKey}`}
                    style={{ fontSize: isMust ? 10.5 : 13, padding: '4px 8px' }}
                  >
                    {isMust ? 'MUST' : tier}
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 5 }}>
                    {list.length}
                  </span>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, padding: 12 }}>
                  {list.map((aug) => {
                    const selected = inspectedId === aug.id;
                    const dispName =
                      languageMode === 'en_only' ? aug.name : aug.namePl || aug.name;
                    return (
                      <div
                        key={aug.id}
                        onClick={() => setInspectedId(selected ? null : aug.id)}
                        title="Kliknij, aby zobaczyć szczegóły karty"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 7,
                          padding: '5px 10px 5px 5px',
                          borderRadius: 8,
                          background: selected ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                          border: selected
                            ? '1px solid var(--accent-border)'
                            : aug.isFavorite
                            ? '1px solid rgba(251, 191, 36, 0.4)'
                            : '1px solid var(--border-subtle)',
                          cursor: 'pointer'
                        }}
                      >
                        {aug.icon && (
                          <img
                            src={aug.icon}
                            alt=""
                            style={{ width: 26, height: 26, borderRadius: 6 }}
                            loading="lazy"
                          />
                        )}
                        <div>
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 500,
                              color: 'var(--text-primary)',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4
                            }}
                          >
                            {aug.isFavorite && (
                              <Star size={11} fill="#fbbf24" color="#fbbf24" />
                            )}
                            {dispName}
                          </div>
                          <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                            {aug.tier} · {aug.score} pkt
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          }

          return (
            <div key={tier} className="panel">
              <div className="panel-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className={`tier-badge tier-${tierCssKey}`} style={{ fontSize: 12.5, padding: '3px 10px' }}>
                    {tier}
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{list.length} kart</span>
                </div>
              </div>
              <div className="aug-grid">
                {list.map((aug) => (
                  <AugmentCard
                    key={aug.id}
                    augment={aug}
                    onTogglePick={onTogglePick}
                    onToggleFavorite={onToggleFavorite}
                    languageMode={languageMode}
                    itemSynergyMode={itemSynergyMode}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <div className="panel">
        <div className="panel-title" style={{ marginBottom: 8 }}>
          <Info size={15} color="var(--accent-light)" /> Zasady mechanik ARAM: Mayhem
        </div>
        <ul style={{ paddingLeft: 18, fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
          {GENERAL_NOTES.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
