import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Sparkles,
  Check,
  Monitor,
  Palette,
  Zap,
  Crosshair,
  ChevronRight,
  ChevronLeft,
  MessageSquare,
  Sliders
} from 'lucide-react';
import BrandLogo from './BrandLogo';
import { ACCENT_PRESETS, SURFACE_PRESETS } from '../engine/themeAccents';
import { getDdragonVersion } from '../utils/ddragon';

export const WINDOW_SIZE_PRESETS = [
  { id: '1024x576', label: '1024 × 576 (Kompaktowy)', w: 1024, h: 576 },
  { id: '1280x720', label: '1280 × 720 (Zalecany HD)', w: 1280, h: 720 },
  { id: '1320x840', label: '1320 × 840 (Klasyczny)', w: 1320, h: 840 },
  { id: '1600x900', label: '1600 × 900 (Duży)', w: 1600, h: 900 },
  { id: '1920x1080', label: '1920 × 1080 (Full HD)', w: 1920, h: 1080 }
];

const STEPS = [
  { id: 0, label: 'Wygląd i Okno', icon: Palette },
  { id: 1, label: 'Czary i HUD', icon: Crosshair },
  { id: 2, label: 'Opcje dodatkowe', icon: Sliders }
];

export default function OnboardingModal({
  settings,
  onApplyAndFinish,
  onResizeWindow,
  onAutoCalibrateSkillHud
}) {
  const [step, setStep] = useState(0);
  const [surfacePreset, setSurfacePreset] = useState(settings.surfacePreset || 'elevated_slate');
  const [accentTheme, setAccentTheme] = useState(settings.accentTheme || 'champion');
  const [windowSize, setWindowSize] = useState(settings.windowSize || '1280x720');
  const [flashSlot, setFlashSlot] = useState(settings.flashSlot || 'F');
  const [secondarySpellMode, setSecondarySpellMode] = useState(
    settings.secondarySpellMode || 'snowball_clarity'
  );
  const [skillOverlayStyle, setSkillOverlayStyle] = useState(
    settings.skillOverlayStyle || 'slot_border'
  );
  const [languageMode, setLanguageMode] = useState(settings.languageMode || 'pl_en');
  const [autoSetLobbySpells, setAutoSetLobbySpells] = useState(
    settings.autoSetLobbySpells !== false
  );
  const [discordRpcEnabled, setDiscordRpcEnabled] = useState(Boolean(settings.discordRpcEnabled));
  const [communityStatsConsent, setCommunityStatsConsent] = useState(
    Boolean(settings.communityStatsConsent)
  );
  const [calibratedNow, setCalibratedNow] = useState(false);

  const ver = getDdragonVersion();
  const flashImg = `https://ddragon.leagueoflegends.com/cdn/${ver}/img/spell/SummonerFlash.png`;
  const snowImg = `https://ddragon.leagueoflegends.com/cdn/${ver}/img/spell/SummonerSnowball.png`;

  const handleSizePick = (id) => {
    setWindowSize(id);
    const preset = WINDOW_SIZE_PRESETS.find((p) => p.id === id);
    if (preset && onResizeWindow) onResizeWindow(preset.w, preset.h);
  };

  const handleCalibrate = async () => {
    if (onAutoCalibrateSkillHud) {
      await onAutoCalibrateSkillHud();
      setCalibratedNow(true);
    }
  };

  const finish = () => {
    onApplyAndFinish({
      surfacePreset,
      accentTheme,
      windowSize,
      flashSlot,
      secondarySpellMode,
      skillOverlayStyle,
      languageMode,
      autoSetLobbySpells,
      discordRpcEnabled,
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
        background: 'rgba(7, 9, 14, 0.80)',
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
          padding: 20,
          borderRadius: 16,
          background: 'var(--bg-1)',
          border: '1px solid color-mix(in srgb, var(--cyan) 42%, var(--border-2))',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.72)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* HEADER */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
            <BrandLogo size={34} />
            <div>
              <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-1)' }}>
                Witaj w ChaosHub
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-3)' }}>
                Szybka konfiguracja startowa · krok {step + 1} z {STEPS.length}
              </div>
            </div>
          </div>

          {/* 3-STEP INDICATOR PILLS */}
          <div className="onboarding-stepper" role="tablist" aria-label="Kroki konfiguracji">
            {STEPS.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`onboarding-step-dot ${step === s.id ? 'active' : step > s.id ? 'done' : ''}`}
                onClick={() => setStep(s.id)}
                title={s.label}
              >
                {step > s.id ? <Check size={10} /> : s.id + 1}
              </button>
            ))}
          </div>
        </div>

        {/* STEP BODY (1 SCREEN PER STEP, ZERO SCROLL AT 1280x720) */}
        <div key={step} className="onboarding-step-pane">
          {step === 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="onboarding-step-card">
                <div className="onboarding-step-head">
                  <Palette size={13} color="var(--cyan)" /> Motyw powierzchni
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 7 }}>
                  {SURFACE_PRESETS.filter((p) => p.id !== 'custom').map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className={`pill-btn ${surfacePreset === preset.id ? 'active' : ''}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '7px 10px',
                        fontSize: 12,
                        justifyContent: 'flex-start'
                      }}
                      onClick={() => setSurfacePreset(preset.id)}
                    >
                      <span
                        style={{
                          width: 14,
                          height: 14,
                          borderRadius: 4,
                          background: preset.canvas,
                          border: `2px solid ${preset.borderStrong}`,
                          flexShrink: 0
                        }}
                      />
                      <span>{preset.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="onboarding-step-card">
                <div className="onboarding-step-head">
                  <Sparkles size={13} color="var(--cyan)" /> Kolor akcentu aplikacji i HUD
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {ACCENT_PRESETS.filter((p) => p.id !== 'custom' && p.id !== 'argb').map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className={`pill-btn ${accentTheme === preset.id ? 'active' : ''}`}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5 }}
                      onClick={() => setAccentTheme(preset.id)}
                    >
                      <span
                        className={`accent-swatch-dot ${preset.id === 'champion' ? 'auto' : ''}`}
                        style={preset.hex ? { background: preset.hex } : undefined}
                      />
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="onboarding-step-card">
                <div className="onboarding-step-head">
                  <Monitor size={13} color="var(--cyan)" /> Rozmiar okna aplikacji
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {WINDOW_SIZE_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`pill-btn ${windowSize === p.id ? 'active' : ''}`}
                      style={{ fontSize: 11.5, padding: '5px 10px' }}
                      onClick={() => handleSizePick(p.id)}
                    >
                      {p.id === '1280x720' ? '1280 × 720 (Zalecany)' : p.id.replace('x', ' × ')}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="onboarding-step-card">
                <div className="onboarding-step-head">
                  <Zap size={13} color="var(--cyan)" /> Klawisz Błysku (Flash) i drugi czar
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
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '6px 12px', fontSize: 12 }}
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
                      style={{ fontSize: 11, padding: '4px 9px' }}
                      onClick={() => setSecondarySpellMode(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="onboarding-step-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
                  <div className="onboarding-step-head" style={{ marginBottom: 0 }}>
                    <Crosshair size={13} color="var(--cyan)" /> Podświetlenie Q / W / E / R w grze
                  </div>
                  {onAutoCalibrateSkillHud && (
                    <button
                      type="button"
                      className="btn btn-xs btn-cyan"
                      onClick={handleCalibrate}
                    >
                      <Crosshair size={11} />
                      {calibratedNow ? 'Skalibrowano ✓' : 'Dopasuj do LoL'}
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {[
                    ['slot_border', 'Obramówka na slocie'],
                    ['arrow_glow', 'Strzałka nad klawiszem'],
                    ['bar', 'Pasek QWER']
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`pill-btn ${skillOverlayStyle === id ? 'active' : ''}`}
                      style={{ fontSize: 11.5, padding: '5px 10px' }}
                      onClick={() => setSkillOverlayStyle(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="onboarding-step-card">
                <div className="onboarding-step-head">
                  <Monitor size={13} color="var(--cyan)" /> Język nazw kart i przedmiotów
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {[
                    ['pl_en', 'PL + EN (Zalecany)'],
                    ['pl_only', 'Tylko Polski'],
                    ['en_only', 'English']
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`pill-btn ${languageMode === id ? 'active' : ''}`}
                      style={{ fontSize: 11.5, padding: '5px 10px' }}
                      onClick={() => setLanguageMode(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="onboarding-step-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <div className="onboarding-step-head" style={{ marginBottom: 2 }}>
                    <Zap size={13} color="var(--cyan)" /> Auto-Czary w lobby ARAM: Mayhem
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-3)' }}>
                    Automatycznie ustawia Błysk + Śnieżkę/Manę na wybranym klawiszu po wejściu do wyboru bohatera.
                  </div>
                </div>
                <button
                  type="button"
                  className={`vodka-switch ${autoSetLobbySpells ? 'on' : ''}`}
                  onClick={() => setAutoSetLobbySpells((v) => !v)}
                  aria-label="Przełącz Auto-Czary"
                >
                  <span className="vodka-switch-knob" />
                </button>
              </div>

              <div className="onboarding-step-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <div className="onboarding-step-head" style={{ marginBottom: 2 }}>
                    <MessageSquare size={13} color="#818cf8" /> Status aktywności na Discordzie (Rich Presence)
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-3)' }}>
                    Pokazuje znajomym aktualną fazę gry, bohatera i statystyki KDA podczas meczu.
                  </div>
                </div>
                <button
                  type="button"
                  className={`vodka-switch ${discordRpcEnabled ? 'on' : ''}`}
                  onClick={() => setDiscordRpcEnabled((v) => !v)}
                  aria-label="Przełącz Discord Rich Presence"
                >
                  <span className="vodka-switch-knob" />
                </button>
              </div>

              <div className="onboarding-step-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <div className="onboarding-step-head" style={{ marginBottom: 2 }}>
                    <Sparkles size={13} color="var(--cyan)" /> Anonimowe statystyki społeczności (Supabase)
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-3)' }}>
                    Opcjonalne zliczanie pickrate/winrate kart i itemów — zero nicku, PUUID ani adresu IP.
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
          )}
        </div>

        {/* FOOTER NAVIGATION */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 18 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="btn btn-xs"
              onClick={() => onApplyAndFinish({ onboardingDone: true })}
            >
              Pomiń
            </button>
            {step > 0 && (
              <button
                type="button"
                className="btn btn-xs"
                onClick={() => setStep((s) => Math.max(0, s - 1))}
              >
                <ChevronLeft size={13} /> Wstecz
              </button>
            )}
          </div>

          {step < STEPS.length - 1 ? (
            <button
              type="button"
              className="btn btn-cyan"
              onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
            >
              Dalej <ChevronRight size={14} />
            </button>
          ) : (
            <button type="button" className="btn btn-cyan" onClick={finish}>
              <Check size={14} /> Gotowe, uruchom ChaosHub
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
