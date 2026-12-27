import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Sparkles, Check, Monitor, Palette, Zap } from 'lucide-react';
import BrandLogo from './BrandLogo';
import { ACCENT_PRESETS } from '../engine/themeAccents';
import { getDdragonVersion } from '../utils/ddragon';

export const WINDOW_SIZE_PRESETS = [
  { id: '1024x576', label: '1024 × 576 (Kompaktowy)', w: 1024, h: 576 },
  { id: '1280x720', label: '1280 × 720 (HD)', w: 1280, h: 720 },
  { id: '1320x840', label: '1320 × 840 (Domyślny)', w: 1320, h: 840 },
  { id: '1600x900', label: '1600 × 900 (Duży)', w: 1600, h: 900 },
  { id: '1920x1080', label: '1920 × 1080 (Full HD)', w: 1920, h: 1080 }
];

export default function OnboardingModal({ settings, onApplyAndFinish, onResizeWindow }) {
  const [flashSlot, setFlashSlot] = useState(settings.flashSlot || 'F');
  const [secondarySpellMode, setSecondarySpellMode] = useState(
    settings.secondarySpellMode || 'snowball_clarity'
  );
  const [accentTheme, setAccentTheme] = useState(settings.accentTheme || 'champion');
  const [windowSize, setWindowSize] = useState(settings.windowSize || '1320x840');
  const [communityStatsConsent, setCommunityStatsConsent] = useState(
    Boolean(settings.communityStatsConsent)
  );

  const ver = getDdragonVersion();
  const flashImg = `https://ddragon.leagueoflegends.com/cdn/${ver}/img/spell/SummonerFlash.png`;
  const snowImg = `https://ddragon.leagueoflegends.com/cdn/${ver}/img/spell/SummonerSnowball.png`;

  const handleSizePick = (id) => {
    setWindowSize(id);
    const preset = WINDOW_SIZE_PRESETS.find((p) => p.id === id);
    if (preset && onResizeWindow) onResizeWindow(preset.w, preset.h);
  };

  const finish = () => {
    onApplyAndFinish({
      flashSlot,
      secondarySpellMode,
      accentTheme,
      windowSize,
      communityStatsConsent,
      onboardingDone: true
    });
  };

  return createPortal(
    <div
      className="champ-modal-backdrop"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9850,
        background: 'rgba(3, 3, 6, 0.78)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16
      }}
      onClick={() => onApplyAndFinish({ onboardingDone: true })}
    >
      <div
        className="champ-modal onboarding-modal-box"
        style={{
          maxWidth: 540,
          width: '92vw',
          padding: 22,
          borderRadius: 16,
          background: 'var(--bg-1)',
          border: '1px solid color-mix(in srgb, var(--cyan) 42%, var(--border-2))',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.72)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <BrandLogo size={36} />
          <div>
            <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--text-1)' }}>
              Witaj w ChaosHub — ARAM: Mayhem
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-3)' }}>
              Szybka konfiguracja (10 sekund) — wszystko zmienisz później w Opcjach.
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* 1. FLASH KEY */}
          <div className="onboarding-step-card">
            <div className="onboarding-step-head">
              <Zap size={13} color="var(--cyan)" /> 1. Na którym klawiszu masz Błysk (Flash)?
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {[
                ['F', 'Błysk na F (Śnieżka na D)'],
                ['D', 'Błysk na D (Śnieżka na F)']
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`pill-btn ${flashSlot === key ? 'active' : ''}`}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '6px 12px' }}
                  onClick={() => setFlashSlot(key)}
                >
                  <img
                    src={key === 'F' ? flashImg : snowImg}
                    alt=""
                    style={{ width: 18, height: 18, borderRadius: 4 }}
                  />
                  {label}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
              {[
                ['snowball_clarity', 'Śnieżka / Mana (auto)'],
                ['snowball_only', 'Zawsze Śnieżka'],
                ['clarity_only', 'Zawsze Mana']
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`pill-btn ${secondarySpellMode === id ? 'active' : ''}`}
                  style={{ fontSize: 11, padding: '3px 9px' }}
                  onClick={() => setSecondarySpellMode(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* 2. ACCENT COLOR */}
          <div className="onboarding-step-card">
            <div className="onboarding-step-head">
              <Palette size={13} color="var(--cyan)" /> 2. Kolor akcentu aplikacji i nakładki
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {ACCENT_PRESETS.filter((p) => p.id !== 'custom').map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`pill-btn ${accentTheme === preset.id ? 'active' : ''}`}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5 }}
                  onClick={() => setAccentTheme(preset.id)}
                >
                  <span
                    className={`accent-swatch-dot ${
                      preset.id === 'champion' || preset.id === 'argb' ? 'auto' : ''
                    }`}
                    style={preset.hex ? { background: preset.hex } : undefined}
                  />
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* 3. WINDOW SIZE */}
          <div className="onboarding-step-card">
            <div className="onboarding-step-head">
              <Monitor size={13} color="var(--cyan)" /> 3. Rozmiar okna aplikacji
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {WINDOW_SIZE_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`pill-btn ${windowSize === p.id ? 'active' : ''}`}
                  style={{ fontSize: 11.5, padding: '4px 10px' }}
                  onClick={() => handleSizePick(p.id)}
                >
                  {p.id.replace('x', ' × ')}
                </button>
              ))}
            </div>
          </div>

          {/* 4. OPTIONAL ANONYMOUS COMMUNITY STATS CONSENT */}
          <div className="onboarding-step-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <div className="onboarding-step-head" style={{ marginBottom: 3 }}>
                  <Sparkles size={13} color="var(--cyan)" /> 4. Statystyki społeczności (opcjonalne)
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-3)', lineHeight: 1.4 }}>
                  Włącz pobieranie i anonimowe zliczanie pickrate/winrate kart i itemów przez Supabase (bez nicku i IP).
                </div>
              </div>
              <button
                type="button"
                className={`vodka-switch ${communityStatsConsent ? 'on' : ''}`}
                onClick={() => setCommunityStatsConsent((v) => !v)}
                aria-label="Zgoda na anonimowe statystyki społeczności"
              >
                <span className="vodka-switch-knob" />
              </button>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 18 }}>
          <button
            type="button"
            className="btn btn-xs"
            onClick={() => onApplyAndFinish({ onboardingDone: true })}
          >
            Pomiń
          </button>
          <button type="button" className="btn btn-cyan" onClick={finish}>
            <Check size={14} /> Gotowe, uruchom ChaosHub
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
