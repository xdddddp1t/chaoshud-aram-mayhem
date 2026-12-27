import React, { useRef, useCallback } from 'react';
import { Sparkles, Check, Plus, Star } from 'lucide-react';

const AugmentCard = React.memo(function AugmentCard({
  augment,
  onTogglePick,
  onToggleFavorite,
  compact = false,
  highlightBest = false,
  languageMode = 'pl_dual',
  itemSynergyMode = 'hover'
}) {
  const cardRef = useRef(null);
  const rafRef = useRef(0);
  const lastFoilTsRef = useRef(0);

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
  const tierCssKey = augment.dynamicTier === 'MUST HAVE' ? 'MUST' : augment.dynamicTier;

  // Smooth interactive 3D tilt + specular foil on every Augment Card (strongest on Prismatic / MUST / Fav!)
  const isFoilCard = true;
  const isRareFoil =
    augment.tier === 'Prismatic' || Boolean(augment.isMustHave) || Boolean(augment.isFavorite);

  const handleMouseMove = useCallback(
    (e) => {
      if (!isFoilCard || !cardRef.current) return;
      if (document.documentElement.classList.contains('no-card-foil')) return;
      const minGap = document.documentElement.classList.contains('fps-cap-30') ? 33 : 16;
      const now = performance.now();
      if (now - lastFoilTsRef.current < minGap) return;
      lastFoilTsRef.current = now;
      const clientX = e.clientX;
      const clientY = e.clientY;
      if (rafRef.current) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0;
        const el = cardRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const px = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        const py = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
        const tx = ((px - 0.5) * 2).toFixed(3);
        const ty = ((py - 0.5) * 2).toFixed(3);
        el.style.setProperty('--foil-x', `${(px * 100).toFixed(1)}%`);
        el.style.setProperty('--foil-y', `${(py * 100).toFixed(1)}%`);
        el.style.setProperty('--tilt-x', tx);
        el.style.setProperty('--tilt-y', ty);
      });
    },
    [isFoilCard]
  );

  const handleMouseLeave = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    const el = cardRef.current;
    if (!el) return;
    el.style.removeProperty('--tilt-x');
    el.style.removeProperty('--tilt-y');
    el.style.removeProperty('--foil-x');
    el.style.removeProperty('--foil-y');
  }, []);

  return (
    <div
      ref={cardRef}
      onMouseMove={isFoilCard ? handleMouseMove : undefined}
      onMouseLeave={isFoilCard ? handleMouseLeave : undefined}
      className={[
        'aug-card',
        isFoilCard ? 'foil-card' : '',
        isRareFoil ? 'foil-rare' : 'foil-soft',
        compact ? 'compact' : '',
        augment.isPicked ? 'picked' : '',
        augment.isFavorite ? 'fav-glow' : '',
        highlightBest ? 'best-glow' : '',
        augment.isMustHave ? 'must-vfx' : '',
        augment.tier === 'Prismatic' ? 'prismatic-vfx' : '',
        hasPrevSynergy ? 'combo-vfx' : ''
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="aug-header">
        {augment.icon && (
          <img
            src={augment.icon}
            alt={primaryName}
            className="aug-icon"
            style={compact ? { width: 34, height: 34 } : undefined}
            loading="lazy"
          />
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="aug-title-row">
            <div style={{ minWidth: 0 }}>
              <div className="aug-name">{primaryName}</div>
              {secondaryName && (
                <div style={{ fontSize: 10.5, color: 'var(--text-3)' }}>{secondaryName}</div>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
              {onToggleFavorite && (
                <button
                  type="button"
                  className={`star-btn ${augment.isFavorite ? 'active' : ''}`}
                  onClick={() => {
                    onToggleFavorite(augment.id);
                  }}
                  title={augment.isFavorite ? 'Usuń z ulubionych' : 'Dodaj do ulubionych dla tej postaci'}
                >
                  <Star
                    size={13}
                    fill={augment.isFavorite ? '#fbbf24' : 'none'}
                    color={augment.isFavorite ? '#fbbf24' : 'currentColor'}
                  />
                </button>
              )}
              <span className={`tier-badge tier-${tierCssKey}`}>
                {augment.dynamicTier === 'MUST HAVE' ? 'MUST' : augment.dynamicTier}
              </span>
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 700,
                  color: 'var(--text-2)',
                  fontVariantNumeric: 'tabular-nums'
                }}
              >
                {augment.score}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 4 }}>
            <span className={`rarity-pill rarity-${augment.tier}`}>{augment.tier}</span>
            {augment.isFavorite && <span className="fav-pill">Ulubiona</span>}
            {highlightBest && <span className="must-pill">Najlepsza</span>}
          </div>
        </div>
      </div>

      {/* ONLY REAL MECHANICALLY VERIFIED SYNERGIES WITH PREVIOUS CARDS */}
      {hasPrevSynergy && (
        <div className="synergy-box">
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
            <Sparkles size={11} color="#34d399" style={{ flexShrink: 0 }} />
            <span>
              {augment.activeSynergies[0].label}
              {augment.activeSynergies[0].partners
                ? ` · z: ${augment.activeSynergies[0].partners}`
                : ''}
            </span>
          </div>
          {augment.activeSynergies[0].why && (
            <div style={{ fontSize: 11, color: '#a7f3d0', opacity: 0.88, marginTop: 2 }}>
              {augment.activeSynergies[0].why}
            </div>
          )}
        </div>
      )}

      {/* ALWAYS VISIBLE POLISH DESCRIPTION — NEVER COVERED ON HOVER! */}
      <div className="aug-desc-compact" title={descText}>
        {descText}
      </div>

      {/* INLINE MODE ONLY: SHOW ITEMS DIRECTLY UNDER DESCRIPTION */}
      {itemSynergyMode === 'always' && hasHoverExtras && (
        <div className="aug-items-inline">
          {synItems.length > 0 && (
            <>
              <div className="aug-items-label">Dobra z przedmiotami:</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {synItems.map((it) => {
                  const iname = languageMode === 'en_only' ? it.name : it.namePl || it.name;
                  const hi = it.owned || it.inBuild;
                  return (
                    <div key={it.key} className={`aug-item-pill ${hi ? 'in-build' : ''}`}>
                      <img src={it.icon} alt={iname} loading="lazy" />
                      <span>{iname}</span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
          {augment.notes && (
            <div className="aug-note-hover">
              <strong>Notatka:</strong> {augment.notes}
            </div>
          )}
        </div>
      )}

      {augment.reasons && augment.reasons[0] && (
        <div
          className={`aug-reason-line ${!augment.isFavorite && augment.score < 54 ? 'warn' : ''}`}
          title={augment.reasons[0]}
        >
          {augment.reasons[0]}
        </div>
      )}

      <div className="aug-footer">
        <span className="aug-footer-meta">
          {augment.aramkit
            ? `ARAMKit ${augment.aramkit.tier} · ${augment.aramkit.winRate}% WR`
            : augment.tier}
        </span>

        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
          {/* HOVER TRIGGER ANCHORED ONLY ON THE "Itemy" PILL SO CARD DESCRIPTION IS NEVER BLOCKED! */}
          {itemSynergyMode === 'hover' && hasHoverExtras && (
            <div className="items-popover-anchor">
              <span className="hover-items-hint">
                {synItems.length > 0 ? `Itemy (${synItems.length})` : 'Info'}
              </span>
              <div className="aug-items-hover-drawer">
                {synItems.length > 0 && (
                  <>
                    <div className="aug-items-label">Dobra z przedmiotami:</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                      {synItems.map((it) => {
                        const iname =
                          languageMode === 'en_only' ? it.name : it.namePl || it.name;
                        const hi = it.owned || it.inBuild;
                        return (
                          <div key={it.key} className={`aug-item-pill ${hi ? 'in-build' : ''}`}>
                            <img src={it.icon} alt={iname} loading="lazy" />
                            <span>{iname}</span>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
                {augment.notes && (
                  <div className="aug-note-hover">
                    <strong>Notatka:</strong> {augment.notes}
                  </div>
                )}
                {(augment.aramkit || (augment.stages && augment.stages.length > 0)) && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: 10.5,
                      color: 'var(--text-3)',
                      paddingTop: 5,
                      borderTop: '1px solid var(--border-1)'
                    }}
                  >
                    {augment.aramkit && (
                      <span>
                        ARAMKit:{' '}
                        <strong style={{ color: 'var(--text-1)' }}>
                          {augment.aramkit.tier} · {augment.aramkit.winRate}% WR
                        </strong>
                      </span>
                    )}
                    {augment.stages && augment.stages.length > 0 && (
                      <span>Rundy: {augment.stages.join(', ')}</span>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {onTogglePick && (
            <button
              type="button"
              className={`btn btn-xs ${augment.isPicked ? 'btn-cyan' : ''}`}
              onClick={() => onTogglePick(augment.id)}
              title="Dodaj testowo do slotu (w grze zapisuje się automatycznie)"
            >
              {augment.isPicked ? <Check size={11} /> : <Plus size={11} />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
});

export default AugmentCard;
