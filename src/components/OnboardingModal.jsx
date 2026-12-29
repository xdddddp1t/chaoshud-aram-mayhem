import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, MessageSquare } from 'lucide-react';
import BrandLogo from './BrandLogo';
import { Button } from './ui';
import { applyThemeToDocument } from '../engine/themeAccents';
import { getDdragonVersion } from '../utils/ddragon';
import { rustBridge } from '../bridge';
import { cn } from '../lib/utils';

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
    <div className="flex items-center justify-center gap-2" aria-label="Kroki konfiguracji">
      {[1, 2, 3].map((n) => (
        <button
          key={n}
          type="button"
          aria-label={`Krok ${n}`}
          onClick={() => setStep(n)}
          className={cn(
            'h-[7px] rounded-full border-0 p-0 cursor-pointer transition-all',
            step === n
              ? 'w-[22px] bg-[var(--ch-accent)]'
              : 'w-[7px] bg-white/20 hover:bg-white/35'
          )}
        />
      ))}
    </div>
  );

  const discordUser = settings?.discordUser || null;

  return createPortal(
    <div
      className="ch-ui-portal fixed inset-0 z-[9990] flex items-center justify-center overflow-hidden bg-[var(--ch-canvas)] text-[var(--ch-fg)] font-[var(--ch-font-sans)]"
      role="dialog"
      aria-modal="true"
      aria-label="Pierwsze uruchomienie ChaosHub"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 68% 58% at 50% 28%, rgba(var(--ch-accent-rgb), 0.16) 0%, transparent 62%), radial-gradient(ellipse 55% 45% at 85% 88%, rgba(125, 162, 255, 0.1) 0%, transparent 60%)'
        }}
      />

      {/* STEP 1: ANIMATED LOADING SCREEN */}
      {step === 1 && (
        <section
          key="ob-s1"
          className="relative z-10 flex flex-col items-center justify-center px-6 text-center"
        >
          <div className="w-[88px] h-[88px] rounded-[24px] border border-solid border-[var(--ch-border-strong)] bg-[var(--ch-surface)] shadow-ch-dialog flex items-center justify-center mb-5">
            <BrandLogo size={48} />
          </div>
          <div className="text-[28px] font-black tracking-tight text-[var(--ch-fg)]">
            ChaosHub
          </div>
          <div className="text-[13px] text-[var(--ch-muted)] mt-1.5 min-h-[20px]">
            {loadLabel || `Wczytywanie bohaterów (${shortPatch})...`}
          </div>
          <div
            aria-hidden="true"
            className="w-[260px] h-[5px] rounded-full bg-white/10 overflow-hidden mt-5"
          >
            <div
              className="h-full rounded-full bg-[var(--ch-accent)] transition-[width] duration-300"
              style={{ width: `${loadPct}%` }}
            />
          </div>
          <button
            type="button"
            className="mt-6 border-0 bg-transparent text-[12px] font-semibold text-[var(--ch-muted)] hover:text-[var(--ch-fg)] cursor-pointer transition-colors"
            onClick={() => setStep(2)}
          >
            Przejdź dalej ›
          </button>
        </section>
      )}

      {/* STEP 2: OPTIONAL DISCORD CONNECTION */}
      {step === 2 && (
        <section key="ob-s2" className="relative z-10 w-[min(420px,calc(100vw-32px))]">
          <div className="flex flex-col items-center gap-3.5 rounded-[18px] border border-solid border-[var(--ch-border-strong)] bg-[var(--ch-surface)] px-7 py-7 text-center shadow-ch-dialog box-border">
            {renderDots()}
            <div className="w-[62px] h-[62px] rounded-full border border-solid border-[#5865f2]/50 bg-[#5865f2]/18 text-[#c7d2fe] flex items-center justify-center overflow-hidden mt-1">
              {discordUser?.avatarUrl ? (
                <img
                  src={discordUser.avatarUrl}
                  alt={discordUser.globalName || discordUser.username}
                  className="w-full h-full object-cover"
                />
              ) : (
                <MessageSquare size={26} />
              )}
            </div>
            <h2 className="m-0 text-[19px] font-extrabold text-[var(--ch-fg)]">
              {discordUser
                ? `Połączono: ${discordUser.globalName || discordUser.username}`
                : 'Połącz Discord'}
            </h2>
            <p className="m-0 text-[12.5px] leading-relaxed text-[var(--ch-secondary)] max-w-[320px]">
              {discordUser
                ? 'Twój avatar z Discorda i status aktywności ARAM: Mayhem są gotowe do działania.'
                : 'Opcjonalnie — użyj swojego avatara, statusu aktywności i wspólnego pokoju ze znajomymi.'}
            </p>
            <Button
              variant={discordUser ? 'primary' : 'secondary'}
              className={cn(
                'w-full h-[38px] text-[13px] font-bold mt-1',
                !discordUser &&
                  'bg-[#5865f2] text-white border-transparent hover:bg-[#4752c4]'
              )}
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
            </Button>
            <button
              type="button"
              className="border-0 bg-transparent text-[12px] font-semibold text-[var(--ch-muted)] hover:text-[var(--ch-fg)] cursor-pointer transition-colors"
              onClick={() => setStep(3)}
            >
              Pomiń na teraz
            </button>
          </div>
        </section>
      )}

      {/* STEP 3: SIMPLIFIED QUICK SETTINGS + LIVE HUD SCALE PREVIEW */}
      {step === 3 && (
        <section key="ob-s3" className="relative z-10 w-[min(780px,calc(100vw-32px))]">
          <div className="flex flex-col gap-4 rounded-[18px] border border-solid border-[var(--ch-border-strong)] bg-[var(--ch-surface)] p-6 shadow-ch-dialog box-border">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="m-0 text-[18px] font-extrabold text-[var(--ch-fg)]">
                  Dostosuj pod siebie
                </h2>
                <span className="text-[12px] text-[var(--ch-muted)]">
                  Wszystko zmienisz później w Ustawieniach
                </span>
              </div>
              {renderDots()}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] gap-4 items-stretch">
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-3 rounded-[12px] border border-solid border-[var(--ch-border)] bg-[var(--ch-canvas)] px-3.5 py-3 flex-wrap">
                  <div className="flex flex-col gap-0.5">
                    <strong className="text-[12.5px] font-bold text-[var(--ch-fg)]">Motyw</strong>
                    <small className="text-[11px] text-[var(--ch-muted)]">Wybierz klimat tła</small>
                  </div>
                  <div className="inline-flex items-center gap-0.5 rounded-[8px] border border-solid border-[var(--ch-border)] bg-[var(--ch-surface)] p-[3px]">
                    {THEME_OPTIONS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSurfacePreset(t.id)}
                        className={cn(
                          'h-[26px] px-2.5 rounded-[6px] border-0 text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap',
                          surfacePreset === t.id
                            ? 'bg-[var(--ch-accent)] text-[var(--ch-accent-fg)]'
                            : 'bg-transparent text-[var(--ch-secondary)] hover:text-[var(--ch-fg)]'
                        )}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-[12px] border border-solid border-[var(--ch-border)] bg-[var(--ch-canvas)] px-3.5 py-3">
                  <div className="flex flex-col gap-0.5">
                    <strong className="text-[12.5px] font-bold text-[var(--ch-fg)]">Kolor akcentu</strong>
                    <small className="text-[11px] text-[var(--ch-muted)]">Domyślnie czysty biały</small>
                  </div>
                  <div className="flex items-center gap-2">
                    {ACCENT_SWATCHES.map((sw) => (
                      <button
                        key={sw.id}
                        type="button"
                        title={sw.label}
                        aria-label={sw.label}
                        onClick={() => setAccentTheme(sw.id)}
                        className={cn(
                          'w-[24px] h-[24px] rounded-full cursor-pointer transition-transform border-2 border-solid',
                          accentTheme === sw.id
                            ? 'border-[var(--ch-fg)] scale-110 shadow-[0_0_0_2px_rgba(0,0,0,0.65)]'
                            : 'border-white/20 hover:scale-105'
                        )}
                        style={{ background: sw.hex }}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-[12px] border border-solid border-[var(--ch-border)] bg-[var(--ch-canvas)] px-3.5 py-3 flex-wrap">
                  <div className="flex flex-col gap-0.5">
                    <strong className="text-[12.5px] font-bold text-[var(--ch-fg)]">Rozmiar okna</strong>
                    <small className="text-[11px] text-[var(--ch-muted)]">Tylko 2 tryby 16:9</small>
                  </div>
                  <div className="inline-flex items-center gap-0.5 rounded-[8px] border border-solid border-[var(--ch-border)] bg-[var(--ch-surface)] p-[3px]">
                    {SIZE_OPTIONS.map((sz) => (
                      <button
                        key={sz.id}
                        type="button"
                        onClick={() => handleSizePick(sz.id)}
                        className={cn(
                          'h-[26px] px-2.5 rounded-[6px] border-0 text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap',
                          windowSize === sz.id
                            ? 'bg-[var(--ch-accent)] text-[var(--ch-accent-fg)]'
                            : 'bg-transparent text-[var(--ch-secondary)] hover:text-[var(--ch-fg)]'
                        )}
                      >
                        {sz.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-col justify-between gap-3 rounded-[12px] border border-solid border-[var(--ch-border)] bg-[var(--ch-canvas)] p-3.5">
                <div className="flex items-center justify-between text-[12px]">
                  <strong className="text-[var(--ch-fg)] font-bold">Skala nakładki</strong>
                  <span className="text-[var(--ch-muted)] tabular-nums font-bold">
                    {hudScale}%
                  </span>
                </div>
                <div
                  className="relative h-[108px] rounded-[10px] border border-solid border-white/10 overflow-hidden flex items-center justify-center"
                  style={{
                    background:
                      'radial-gradient(circle at 50% 35%, rgba(var(--ch-accent-rgb), 0.16), transparent 65%), #090b0f'
                  }}
                >
                  <div
                    className="px-3.5 py-2 rounded-[9px] border border-solid border-[var(--ch-accent-border)] bg-[#14171f]/95 text-[var(--ch-accent)] text-[12.5px] font-extrabold shadow-[0_8px_22px_rgba(0,0,0,0.6)] transition-transform"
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
                  className="ch-range"
                  style={{ '--range-pct': `${((hudScale - 80) / 50) * 100}%` }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-2 border-0 border-t border-solid border-[var(--ch-border)]">
              <button
                type="button"
                className="border-0 bg-transparent text-[12.5px] font-semibold text-[var(--ch-muted)] hover:text-[var(--ch-fg)] cursor-pointer transition-colors"
                onClick={() => setStep(2)}
              >
                ‹ Wróć
              </button>
              <Button variant="primary" className="w-[200px] h-[36px] text-[13px]" onClick={finish}>
                Gotowe — startuj
              </Button>
            </div>
          </div>
        </section>
      )}
    </div>,
    document.body
  );
}
