import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, MessageSquare } from 'lucide-react';
import BrandLogo from './BrandLogo';
import { applyThemeToDocument } from '../engine/themeAccents';
import { getDdragonVersion } from '../utils/ddragon';
import { rustBridge } from '../bridge';

export const WINDOW_SIZE_PRESETS = [
  { id: '1280x720', label: 'HD · 1280 × 720 (16:9)', w: 1280, h: 720 },
  { id: '1152x648', label: 'Klasyczny · 1152 × 648 (16:9)', w: 1152, h: 648 }
];

const THEME_OPTIONS = [
  { id: 'cinematic', label: 'Cinematic' },
  { id: 'oled_black', label: 'OLED' },
  { id: 'slate', label: 'Slate' },
  { id: 'outbound', label: 'Outbound' }
];

const ACCENT_SWATCHES = [
  { id: 'white', label: 'Biały', hex: '#f2f3f5' },
  { id: 'sky', label: 'Błękit', hex: '#7da2ff' },
  { id: 'emerald', label: 'Szmaragd', hex: '#6ee7b7' },
  { id: 'amethyst', label: 'Fiolet', hex: '#c4b5fd' },
  { id: 'hextech', label: 'Złoto', hex: '#f3c48f' }
];

const SIZE_OPTIONS = [
  { id: '1280x720', label: 'HD · 1280×720' },
  { id: '1152x648', label: 'Klasyczny · 1152×648' }
];

export default function OnboardingModal({
  settings,
  onApplyAndFinish,
  onResizeWindow,
  onAutoCalibrateSkillHud,
  onDiscordLogin,
  discordLoggingIn = false
}) {
  // ALL HOOKS UNCONDITIONALLY AT TOP
  const [step, setStep] = useState(1); // 1: Loading, 2: Discord (optional), 3: Quick setup
  const [loadPct, setLoadPct] = useState(18);
  const [loadLabel, setLoadLabel] = useState('');

  const [surfacePreset, setSurfacePreset] = useState(settings?.surfacePreset || 'cinematic');
  const [accentTheme, setAccentTheme] = useState(settings?.accentTheme || 'white');
  const [windowSize, setWindowSize] = useState(
    settings?.windowSize === '1152x648' ? '1152x648' : '1280x720'
  );
  const [hudScale, setHudScale] = useState(
    Math.max(80, Math.min(130, Number(settings?.hudScale || 100)))
  );

  const shortPatch = String(getDdragonVersion() || '16.24.1')
    .split('.')
    .slice(0, 2)
    .join('.');

  // Step 1 animated asset preparation -> auto-advances cleanly to Step 2
  useEffect(() => {
    if (step !== 1) return;
    const stages = [
      [18, `Wczytywanie bohaterów (${shortPatch})...`],
      [48, 'Indeksowanie kart ARAM: Mayhem...'],
      [78, 'Pobieranie ikon przedmiotów...'],
      [100, 'Gotowe!']
    ];
    let idx = 0;
    setLoadPct(stages[0][0]);
    setLoadLabel(stages[0][1]);

    const id = setInterval(() => {
      idx += 1;
      if (idx < stages.length) {
        setLoadPct(stages[idx][0]);
        setLoadLabel(stages[idx][1]);
      } else {
        clearInterval(id);
        setStep(2);
      }
    }, 450);

    return () => clearInterval(id);
  }, [step, shortPatch]);

  // Live preview of Theme & Accent inside Onboarding
  useEffect(() => {
    applyThemeToDocument(
      {
        ...settings,
        surfacePreset,
        accentTheme
      },
      null,
      true
    );
  }, [surfacePreset, accentTheme, settings]);

  const handleSizePick = (id) => {
    setWindowSize(id);
    const preset = WINDOW_SIZE_PRESETS.find((p) => p.id === id);
    if (preset && onResizeWindow) onResizeWindow(preset.w, preset.h);
  };

  const handleDiscordClick = async () => {
    if (settings?.discordUser) {
      setStep(3);
      return;
    }
    if (onDiscordLogin && rustBridge.isDesktop) {
      await onDiscordLogin();
      setStep(3);
    } else {
      setStep(3);
    }
  };

  const finish = () => {
    if (onAutoCalibrateSkillHud && rustBridge.isDesktop) {
      onAutoCalibrateSkillHud().catch(() => {});
    }
    onApplyAndFinish({
      surfacePreset,
      accentTheme,
      windowSize,
      hudScale,
      onboardingDone: true
    });
  };

  const renderDots = () => (
    <div className="v31-ob-dots" aria-label="Kroki konfiguracji">
      {[1, 2, 3].map((n) => (
        <button
          key={n}
          type="button"
          className={step === n ? 'on' : ''}
          aria-label={`Krok ${n}`}
          onClick={() => setStep(n)}
        />
      ))}
    </div>
  );

  const discordUser = settings?.discordUser || null;

  return createPortal(
    <div className="v31-ob-backdrop" role="dialog" aria-modal="true" aria-label="Pierwsze uruchomienie ChaosHub">
      <div className="v31-ob-ambient" aria-hidden="true" />

      {/* STEP 1: ANIMATED LOADING SCREEN */}
      {step === 1 && (
        <section key="ob-s1" className="v31-ob-step">
          <div className="v31-ob-logo-ring">
            <BrandLogo size={48} />
          </div>
          <div className="v31-ob-load-title">ChaosHub</div>
          <div className="v31-ob-load-sub">{loadLabel || `Wczytywanie bohaterów (${shortPatch})...`}</div>
          <div className="v31-ob-load-track" aria-hidden="true">
            <div className="v31-ob-load-fill" style={{ width: `${loadPct}%` }} />
          </div>
          <button
            type="button"
            className="v31-ob-btn-skip"
            style={{ marginTop: 24 }}
            onClick={() => setStep(2)}
          >
            Przejdź dalej ›
          </button>
        </section>
      )}

      {/* STEP 2: OPTIONAL DISCORD CONNECTION */}
      {step === 2 && (
        <section key="ob-s2" className="v31-ob-step">
          <div className="v31-ob-panel">
            {renderDots()}
            <div className="v31-ob-dc-badge">
              {discordUser?.avatarUrl ? (
                <img
                  src={discordUser.avatarUrl}
                  alt={discordUser.globalName || discordUser.username}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                <MessageSquare size={26} />
              )}
            </div>
            <h2>{discordUser ? `Połączono: ${discordUser.globalName || discordUser.username}` : 'Połącz Discord'}</h2>
            <p>
              {discordUser
                ? 'Twój avatar z Discorda i status aktywności ARAM: Mayhem są gotowe do działania.'
                : 'Opcjonalnie — użyj swojego avatara, statusu aktywności i wspólnego pokoju ze znajomymi.'}
            </p>
            <button
              type="button"
              className={`v31-ob-btn-main ${discordUser ? '' : 'v31-ob-btn-dc'}`}
              disabled={discordLoggingIn}
              onClick={handleDiscordClick}
            >
              {discordUser ? (
                <>
                  <Check size={15} /> Kontynuuj
                </>
              ) : discordLoggingIn ? (
                'Łączenie z Discordem...'
              ) : (
                'Połącz konto Discord'
              )}
            </button>
            <button type="button" className="v31-ob-btn-skip" onClick={() => setStep(3)}>
              Pomiń na teraz
            </button>
          </div>
        </section>
      )}

      {/* STEP 3: SIMPLIFIED QUICK SETTINGS + LIVE HUD SCALE PREVIEW */}
      {step === 3 && (
        <section key="ob-s3" className="v31-ob-step">
          <div className="v31-ob-setup">
            <div className="v31-ob-setup-head">
              <div>
                <h2>Dostosuj pod siebie</h2>
                <span style={{ fontSize: 12, color: 'var(--text-3)' }}>
                  Wszystko zmienisz później w Ustawieniach
                </span>
              </div>
              {renderDots()}
            </div>

            <div className="v31-ob-sgrid">
              <div className="v31-ob-rows">
                <div className="v31-ob-srow">
                  <div>
                    <strong>Motyw</strong>
                    <small>Wybierz klimat tła</small>
                  </div>
                  <div className="v31-seg">
                    {THEME_OPTIONS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        className={surfacePreset === t.id ? 'active' : ''}
                        onClick={() => setSurfacePreset(t.id)}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="v31-ob-srow">
                  <div>
                    <strong>Kolor akcentu</strong>
                    <small>Domyślnie czysty biały</small>
                  </div>
                  <div className="v31-ob-sws">
                    {ACCENT_SWATCHES.map((sw) => (
                      <button
                        key={sw.id}
                        type="button"
                        className={`v31-ob-sw ${accentTheme === sw.id ? 'on' : ''}`}
                        style={{ background: sw.hex }}
                        title={sw.label}
                        aria-label={sw.label}
                        onClick={() => setAccentTheme(sw.id)}
                      />
                    ))}
                  </div>
                </div>

                <div className="v31-ob-srow">
                  <div>
                    <strong>Rozmiar okna</strong>
                    <small>Tylko 2 tryby 16:9</small>
                  </div>
                  <div className="v31-seg">
                    {SIZE_OPTIONS.map((sz) => (
                      <button
                        key={sz.id}
                        type="button"
                        className={windowSize === sz.id ? 'active' : ''}
                        onClick={() => handleSizePick(sz.id)}
                      >
                        {sz.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="v31-ob-cal-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                  <strong style={{ color: 'var(--text-1)' }}>Skala nakładki</strong>
                  <span style={{ color: 'var(--text-3)', fontVariantNumeric: 'tabular-nums' }}>
                    {hudScale}%
                  </span>
                </div>
                <div className="v31-ob-cal-screen">
                  <div
                    className="v31-ob-cal-hud"
                    style={{ transform: `scale(${hudScale / 100})` }}
                  >
                    S+ · Piekielny
                  </div>
                </div>
                <input
                  type="range"
                  min={80}
                  max={130}
                  step={5}
                  value={hudScale}
                  aria-label="Skala nakładki HUD"
                  onChange={(e) => setHudScale(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="v31-ob-foot">
              <button type="button" className="v31-ob-btn-skip" onClick={() => setStep(2)}>
                ‹ Wróć
              </button>
              <button
                type="button"
                className="v31-ob-btn-main"
                style={{ width: 200 }}
                onClick={finish}
              >
                Gotowe — startuj
              </button>
            </div>
          </div>
        </section>
      )}
    </div>,
    document.body
  );
}
