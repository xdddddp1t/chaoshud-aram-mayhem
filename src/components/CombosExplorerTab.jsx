import React, { useState, useMemo } from 'react';
import { Search, Sparkles, Star, Plus, Check, Flame, Target } from 'lucide-react';
import { getExploreCombos } from '../engine/matchHelpers';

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

  const combos = useMemo(
    () => getExploreCombos(rankedAugments, pickedAugmentIds),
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
      if (!q) return true;
      if (c.label.toLowerCase().includes(q) || (c.whyPl || '').toLowerCase().includes(q)) {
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
  }, [combos, search, filterMode]);

  const renderAugChip = (aug) => {
    const disp = languageMode === 'en_only' ? aug.name : aug.namePl || aug.name;
    return (
      <div
        key={aug.id}
        data-rarity={aug.tier || 'Gold'}
        className={`v31-combo-pill v43-combo-chip ${aug.isPicked ? 'picked' : ''} ${
          aug.isFavorite ? 'fav' : ''
        }`}
        title={`${disp} (${aug.tier || 'Gold'} · ${aug.dynamicTier} · ${aug.score} pkt)`}
      >
        {aug.icon && <img src={aug.icon} alt="" loading="lazy" />}
        <span className="combo-aug-name">{disp}</span>
        <span className="combo-aug-score">{aug.score}</span>
        {onToggleFavorite && (
          <button
            type="button"
            className="combo-mini-btn"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(aug.id);
            }}
            title={aug.isFavorite ? 'Usuń z ulubionych' : 'Dodaj do ulubionych'}
          >
            <Star
              size={10}
              fill={aug.isFavorite ? '#fbbf24' : 'none'}
              color={aug.isFavorite ? '#fbbf24' : '#71717a'}
            />
          </button>
        )}
        {onTogglePick && (
          <button
            type="button"
            className="combo-mini-btn"
            onClick={(e) => {
              e.stopPropagation();
              onTogglePick(aug.id);
            }}
            title={aug.isPicked ? 'Usuń z meczu' : 'Dodaj testowo do slotu'}
          >
            {aug.isPicked ? <Check size={10} color="#34d399" /> : <Plus size={10} />}
          </button>
        )}
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="v31-toolbar">
        <div className="v31-search" style={{ maxWidth: 280 }}>
          <Search size={14} className="v31-search-ico" />
          <input
            placeholder="Szukaj kombo lub karty..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <button
          type="button"
          className={`v31-chip ${filterMode === 'all' ? 'active' : ''}`}
          onClick={() => setFilterMode('all')}
        >
          Wszystkie ({combos.length})
        </button>
        <button
          type="button"
          className={`v31-chip ${filterMode === 'champ' ? 'active' : ''}`}
          onClick={() => setFilterMode('champ')}
        >
          Najlepsze pod {champion.name}
        </button>
        <button
          type="button"
          className={`v31-chip ${filterMode === 'ready' ? 'active' : ''}`}
          onClick={() => setFilterMode('ready')}
        >
          <Sparkles size={12} />
          Aktywne w meczu ({readyCount})
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="v31-card v31-muted" style={{ textAlign: 'center', padding: 28 }}>
          Brak pasujących kombinacji dla obecnego filtra.
        </div>
      ) : (
        <div className="v31-combo-grid">
          {filtered.map((c) => {
            const aList = Array.isArray(c.aAugs) ? c.aAugs : [];
            const bList = Array.isArray(c.bAugs) ? c.bAugs : [];
            const topA = aList[0] || null;
            const topB = bList[0] || null;
            const isHunting = Boolean(topA?.isFavorite && topB?.isFavorite);
            return (
              <div
                key={c.id}
                className={`v31-combo-card ${c.status === 'completed' ? 'completed' : c.status === 'ready' ? 'ready' : ''}`}
              >
                <div className="v31-row-between">
                  <div className="v31-row" style={{ gap: 7, minWidth: 0 }}>
                    <Flame
                      size={14}
                      color={
                        c.status === 'completed'
                          ? '#6ee7b7'
                          : c.status === 'ready'
                          ? '#fbbf24'
                          : 'var(--accent, #f2f3f5)'
                      }
                      style={{ flexShrink: 0 }}
                    />
                    <span className="combo-card-title">{c.label}</span>
                  </div>

                  <div className="v31-row" style={{ gap: 6, flexShrink: 0 }}>
                    {onHuntCombo && topA && topB && (
                      <button
                        type="button"
                        className={`v31-btn ${isHunting ? 'primary' : ''}`}
                        style={{ height: 26, padding: '0 9px', fontSize: 11 }}
                        onClick={() => onHuntCombo(c, isHunting)}
                        title={
                          isHunting
                            ? 'Przestań polować na to combo (odznacza gwiazdki)'
                            : `Zaznacz ★ ${topA.namePl || topA.name} + ${topB.namePl || topB.name}, żeby obie zaświeciły się w grze!`
                        }
                      >
                        <Target size={11} />
                        {isHunting ? 'Polujesz ✓' : 'Poluj na Combo'}
                      </button>
                    )}
                    {c.status === 'completed' && (
                      <span className="combo-status-pill done">AKTYWNE!</span>
                    )}
                    {c.status === 'ready' && (
                      <span className="combo-status-pill ready">MASZ 1/2 — POLUJ!</span>
                    )}
                    <span className="combo-fit-pill" title={`Dopasowanie pod ${champion.name}`}>
                      Fit {c.champFitScore}
                    </span>
                  </div>
                </div>

                <div className="combo-card-why">{c.whyPl}</div>

                <div className="combo-pair-row">
                  <div className="combo-side">
                    <span className="combo-side-label">Karta A</span>
                    <div className="combo-side-list">{aList.map(renderAugChip)}</div>
                  </div>
                  <span className="combo-plus-sep">+</span>
                  <div className="combo-side">
                    <span className="combo-side-label">Karta B</span>
                    <div className="combo-side-list">{bList.map(renderAugChip)}</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
