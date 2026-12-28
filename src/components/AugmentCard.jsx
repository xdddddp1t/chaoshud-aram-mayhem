import React from 'react';
import { Sparkles, Check, Plus, Star } from 'lucide-react';

const AugmentCard = React.memo(function AugmentCard({
  augment,
  onTogglePick,
  onToggleFavorite,
  compact = false,
  highlightBest = false,
  languageMode = 'pl_dual',
  itemSynergyMode = 'hover',
  isCompareSelected = false,
  onToggleCompare = null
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
  const tierCssKey = augment.dynamicTier === 'S+' || augment.dynamicTier === 'MUST HAVE' ? 'splus' : augment.dynamicTier;

  return (
    <div
      data-rarity={augment.tier || 'Gold'}
      className={[
        'aug-card',
        'v43-aug-card',
        compact ? 'compact' : '',
        augment.isPicked ? 'picked' : '',
        augment.isFavorite ? 'fav-glow' : '',
        highlightBest ? 'best-glow' : '',
        augment.isMustHave ? 'must-vfx' : '',
        augment.tier === 'Prismatic' ? 'prismatic-vfx' : '',
        hasPrevSynergy ? 'combo-vfx' : '',
        isCompareSelected ? 'compare-selected' : ''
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
                  onClick={(ev) => {
                    ev.stopPropagation();
                    try {
                      onToggleFavorite(augment.id);
                    } catch (err) {
                      console.error('[ChaosHub] favorite toggle failed', err);
                    }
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
                {augment.dynamicTier === 'MUST HAVE' ? 'S+' : augment.dynamicTier}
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

          <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 4, flexWrap: 'wrap' }}>
            <span className={`rarity-pill rarity-${augment.tier}`}>{augment.tier}</span>
            {augment.isFavorite && <span className="fav-pill">Ulubiona</span>}
            {highlightBest && <span className="must-pill">Najlepsza</span>}
            {augment.confidence?.level === 'LOW' && (
              <span
                title={`Mała próbka danych (szac. ~${augment.confidence.sampleEst || 0} gier) — ostrożniejsza pewność`}
                style={{
                  fontSize: 10,
                  fontWeight: 600,
                  padding: '1px 6px',
                  borderRadius: 99,
                  background: 'rgba(245, 158, 11, 0.14)',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                  color: '#fbbf24'
                }}
              >
                Mała próba
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ONLY REAL MECHANICALLY VERIFIED SYNERGIES WITH PREVIOUS CARDS */}
      {hasPrevSynergy && augment.activeSynergies?.[0] && (
        <div className="synergy-box">
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
            <Sparkles size={11} color="#34d399" style={{ flexShrink: 0 }} />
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
              className={`v31-btn ${augment.isPicked ? 'primary' : ''}`}
              style={{ height: 26, padding: '0 8px' }}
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
            </button>
          )}
        </div>
      </div>
    </div>
  );
});

export default AugmentCard;
