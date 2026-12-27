import React, { useRef, useState } from 'react';
import {
  RotateCcw,
  Monitor,
  Sliders,
  ShieldCheck,
  Volume2,
  Keyboard,
  Download,
  Upload,
  Crosshair,
  ChevronDown,
  ChevronUp,
  ScanLine,
  Palette,
  Check,
  RefreshCw,
  ArrowDownToLine,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { DEFAULT_SETTINGS } from '../data/defaultSettings';
import { ACCENT_PRESETS, UI_SKINS, normalizeUiSkin } from '../engine/themeAccents';
import { rustBridge } from '../bridge';
import { matchAugmentFromText } from '../engine/recommender';
import { getPatchMismatchInfo } from '../utils/ddragon';

export { DEFAULT_SETTINGS };

function ToggleRow({ title, desc, checked, onChange }) {
  return (
    <div className="setting-toggle-row">
      <div>
        <div className="setting-toggle-title">{title}</div>
        {desc && <div className="setting-toggle-desc">{desc}</div>}
      </div>
      <button
        type="button"
        onClick={() => onChange(!checked)}
        className={`vodka-switch ${checked ? 'on' : ''}`}
      >
        <span className="vodka-switch-knob" />
      </button>
    </div>
  );
}

export default function SettingsTab({
  settings,
  favoritesByChamp = {},
  rankedAugments = [],
  lolHudInfo = null,
  clientPatch = null,
  matchPhase = 'offline',
  onToast,
  onToggleRiskAutomation,
  onAutoCalibrateSkillHud,
  onImportBackup,
  onUpdateSettings,
  onResetSettings,
  onForceExportItemSet,
  itemSetStatus,
  favoritesCount = 0,
  onTogglePreview,
  previewActive
}) {
  const importInputRef = useRef(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [ocrDiag, setOcrDiag] = useState(null);
  const [ocrTesting, setOcrTesting] = useState(false);
  const [updateInfo, setUpdateInfo] = useState(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);

  const isMatchBusy = ['champ_select', 'game_start', 'loading', 'in_game', 'reconnect'].includes(
    matchPhase
  );

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const res = await rustBridge.checkForUpdate();
      setUpdateInfo(res);
      if (res?.message && onToast) onToast(res.message);
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleInstallUpdate = async () => {
    if (!updateInfo?.updateAvailable || !updateInfo?.hasVerifiedChecksum || isMatchBusy) return;
    setInstallingUpdate(true);
    try {
      const res = await rustBridge.installUpdate();
      if (res?.message && onToast) onToast(res.message);
      if (!res?.ok) setInstallingUpdate(false);
    } catch (_) {
      setInstallingUpdate(false);
    }
  };

  const set = (key, val) => onUpdateSettings({ ...settings, [key]: val });

  const handleResetHudLayout = () => {
    onUpdateSettings({
      ...settings,
      hudScale: DEFAULT_SETTINGS.hudScale,
      crestBottomPct: DEFAULT_SETTINGS.crestBottomPct,
      crestOpacity: DEFAULT_SETTINGS.crestOpacity,
      crestCompact: false,
      capsulePos: DEFAULT_SETTINGS.capsulePos,
      capsuleOffsetX: 0,
      capsuleOffsetY: 0,
      capsuleCompact: false,
      skillOverlayStyle: DEFAULT_SETTINGS.skillOverlayStyle,
      skillOverlayMode: DEFAULT_SETTINGS.skillOverlayMode,
      skillSlotCenterXPct: DEFAULT_SETTINGS.skillSlotCenterXPct,
      skillSlotBottomPct: DEFAULT_SETTINGS.skillSlotBottomPct,
      skillSlotScale: 100,
      skillNudgeXPct: 0,
      skillNudgeYPct: 0,
      skillNudgeScale: 0,
      skillHudBottomPct: DEFAULT_SETTINGS.skillHudBottomPct
    });
  };

  const handleTestOcr = async () => {
    setOcrTesting(true);
    try {
      const res = await rustBridge.scanScreenCards();
      if (!res || !res.ok) {
        setOcrDiag({
          ok: false,
          summary: res?.error || 'Błąd skanowania ekranu (sprawdź czy LoL jest widoczny).'
        });
      } else {
        const clusters = res.clusters || [];
        const matched = clusters
          .map((c) => {
            const m = matchAugmentFromText(c.text, rankedAugments);
            return {
              raw: c.text,
              matched: m ? `${m.augment.namePl || m.augment.name} (${Math.round(m.confidence * 100)}%)` : 'brak dopasowania'
            };
          });
        setOcrDiag({
          ok: true,
          summary:
            clusters.length === 0
              ? `Ekran ${res.screenWidth}×${res.screenHeight}: nie wykryto tekstu kart (otwórz karty w grze i przetestuj ponownie).`
              : `Ekran ${res.screenWidth}×${res.screenHeight} · Wykryto ${clusters.length} tekstów:`,
          items: matched
        });
      }
    } catch (e) {
      setOcrDiag({ ok: false, summary: String(e) });
    } finally {
      setOcrTesting(false);
    }
  };

  const handleExportBackup = () => {
    const payload = {
      app: 'ChaosHUD',
      version: 4,
      exportedAt: new Date().toISOString(),
      settings,
      favorites: favoritesByChamp
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chaoshud-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImportFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        if (onImportBackup && (parsed.settings || parsed.favorites)) {
          onImportBackup(parsed);
        }
      } catch (_) {}
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const skillStyle = settings.skillOverlayStyle || 'slot_border';
  const synergyMode = settings.itemSynergyMode || 'hover';
  const scanSpeed = settings.scanSpeed || 'balanced';
  const activeSkin = normalizeUiSkin(settings.uiSkin);

  return (
    <div className="tab-view-enter" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* VISUAL UI SKIN & APPEARANCE STUDIO */}
      <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
        <div className="section-head" style={{ marginBottom: 0 }}>
          <span className="section-title">
            <Palette size={14} /> Styl i Wygląd Aplikacji
          </span>
          <span style={{ fontSize: 11.5, color: 'var(--text-3)' }}>
            Zmiana układu i kolorystyki na żywo · zapisywana automatycznie
          </span>
        </div>

        <div className="skin-picker-grid">
          {UI_SKINS.map((skin) => {
            const isSelected = activeSkin === skin.id;
            return (
              <button
                key={skin.id}
                type="button"
                data-skin={skin.id}
                className={`skin-preview-card ${isSelected ? 'active' : ''}`}
                onClick={() => set('uiSkin', skin.id)}
              >
                <div className={`skin-mini-stage stage-${skin.id}`} aria-hidden="true">
                  {skin.id === 'atelier' && (
                    <>
                      <div className="sm-rail">
                        <span className="sm-brand-dot" />
                        <span className="sm-nav-line active" />
                        <span className="sm-nav-line" />
                        <span className="sm-nav-line" />
                        <span className="sm-avatar" />
                      </div>
                      <div className="sm-body">
                        <div className="sm-subbar" />
                        <div className="sm-grid-2">
                          <div className="sm-card" />
                          <div className="sm-card" />
                        </div>
                        <div className="sm-footer" />
                      </div>
                    </>
                  )}
                  {skin.id === 'classic' && (
                    <>
                      <div className="sm-topbar">
                        <span className="sm-slant active" />
                        <span className="sm-slant" />
                        <span className="sm-slant" />
                      </div>
                      <div className="sm-body">
                        <div className="sm-grid-2">
                          <div className="sm-card" />
                          <div className="sm-card" />
                        </div>
                      </div>
                      <div className="sm-footer">
                        <span className="sm-slant cta" />
                      </div>
                    </>
                  )}
                  {skin.id === 'porcelain' && (
                    <>
                      <div className="sm-topbar light">
                        <span className="sm-pill active" />
                        <span className="sm-pill" />
                        <span className="sm-pill" />
                      </div>
                      <div className="sm-paper-sheet">
                        <div className="sm-grid-2">
                          <div className="sm-card light" />
                          <div className="sm-card light" />
                        </div>
                      </div>
                    </>
                  )}
                  {skin.id === 'obsidian' && (
                    <>
                      <div className="sm-topbar oled">
                        <span className="sm-pill active" />
                        <span className="sm-pill" />
                      </div>
                      <div className="sm-oled-split">
                        <div className="sm-bento">
                          <div className="sm-card oled active-edge" />
                          <div className="sm-card oled" />
                        </div>
                        <div className="sm-dock">
                          <span className="sm-dock-line active" />
                          <span className="sm-dock-line" />
                          <span className="sm-dock-slot" />
                          <span className="sm-dock-slot" />
                        </div>
                      </div>
                    </>
                  )}
                </div>

                <div className="skin-preview-meta">
                  <div className="skin-preview-head">
                    <span className="skin-preview-name">{skin.name}</span>
                    <span className={`skin-preview-badge ${isSelected ? 'active' : ''}`}>
                      {isSelected ? (
                        <>
                          <Check size={10} /> Aktywny
                        </>
                      ) : (
                        skin.badge
                      )}
                    </span>
                  </div>
                  <div className="skin-preview-tag">{skin.tag}</div>
                  <div className="skin-preview-desc">{skin.desc}</div>
                </div>
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, paddingTop: 6, borderTop: '1px solid var(--border-1)' }}>
          <span className="setting-group-label" style={{ marginBottom: 0 }}>
            Kolor akcentu (działa z każdym stylem)
          </span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {ACCENT_PRESETS.map((preset) => {
              const active = (settings.accentTheme || 'champion') === preset.id;
              const swatchHex =
                preset.id === 'custom'
                  ? settings.customAccentHex || '#38bdf8'
                  : activeSkin === 'porcelain'
                  ? preset.lightHex || preset.hex
                  : preset.hex;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`pill-btn ${active ? 'active' : ''}`}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  onClick={() => set('accentTheme', preset.id)}
                >
                  <span
                    className={`accent-swatch-dot ${
                      preset.id === 'champion' || preset.id === 'argb' ? 'auto' : ''
                    }`}
                    style={swatchHex ? { background: swatchHex } : undefined}
                  />
                  {preset.label}
                </button>
              );
            })}
            {(settings.accentTheme || 'champion') === 'custom' && (
              <label
                className="custom-color-picker-chip"
                title="Wybierz dowolny własny kolor akcentu HEX"
              >
                <input
                  type="color"
                  value={settings.customAccentHex || '#38bdf8'}
                  onChange={(e) => set('customAccentHex', e.target.value)}
                />
                <span>{(settings.customAccentHex || '#38bdf8').toUpperCase()}</span>
              </label>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, paddingTop: 6, borderTop: '1px solid var(--border-1)' }}>
          <span className="setting-group-label" style={{ marginBottom: 0 }}>
            Gęstość interfejsu
          </span>
          <div style={{ display: 'flex', gap: 6 }}>
            {[
              ['comfortable', 'Komfortowy (Domyślny)'],
              ['compact', 'Kompaktowy (Więcej danych)']
            ].map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`pill-btn ${(settings.uiDensity || 'comfortable') === val ? 'active' : ''}`}
                onClick={() => set('uiDensity', val)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* SMART IN-APP AUTO-UPDATER (GITHUB RELEASES + SHA-256 VERIFICATION) */}
      <div className="card-surface updater-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="updater-icon-badge">
              {updateInfo?.updateAvailable ? (
                <ArrowDownToLine size={16} />
              ) : updateInfo?.ok ? (
                <CheckCircle2 size={16} />
              ) : (
                <RefreshCw size={16} />
              )}
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 13.5, fontWeight: 700 }}>
                  Aktualizacje ChaosHUD
                </span>
                <span className="party-region-pill">
                  v{updateInfo?.currentVersion || '0.6.0'}
                </span>
                {updateInfo?.updateAvailable && (
                  <span className="updater-new-pill">
                    Dostępna: v{updateInfo.latestVersion}
                  </span>
                )}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 2 }}>
                {updateInfo?.message ||
                  'Sprawdza oficjalne wydania na GitHub z weryfikacją sumy kontrolnej SHA-256 (nigdy nie restartuje w trakcie meczu).'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-xs"
              disabled={checkingUpdate || installingUpdate}
              onClick={handleCheckUpdate}
            >
              <RefreshCw size={12} className={checkingUpdate ? 'spin-ico' : ''} />
              {checkingUpdate ? 'Sprawdzanie...' : 'Sprawdź aktualizacje'}
            </button>

            {updateInfo?.updateAvailable && updateInfo?.hasVerifiedChecksum && (
              <button
                type="button"
                className="btn btn-xs btn-cyan"
                disabled={installingUpdate || isMatchBusy}
                onClick={handleInstallUpdate}
                title={
                  isMatchBusy
                    ? 'Zakończ obecny mecz, aby bezpiecznie zainstalować aktualizację'
                    : 'Pobierz, zweryfikuj SHA-256 i uruchom nową wersję'
                }
              >
                <ArrowDownToLine size={12} />
                {installingUpdate
                  ? 'Pobieranie i weryfikacja...'
                  : isMatchBusy
                  ? 'Dostępne po meczu'
                  : `Zainstaluj v${updateInfo.latestVersion}`}
              </button>
            )}
            {updateInfo?.updateAvailable && !updateInfo?.hasVerifiedChecksum && updateInfo?.releaseUrl && (
              <a
                href={updateInfo.releaseUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-xs btn-cyan"
              >
                Otwórz GitHub Release
              </a>
            )}
          </div>
        </div>

        {updateInfo?.updateAvailable && (
          <div className="updater-notes-box">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-2)' }}>
                Co nowego w v{updateInfo.latestVersion}
                {updateInfo.assetSizeBytes
                  ? ` (${(updateInfo.assetSizeBytes / (1024 * 1024)).toFixed(1)} MB)`
                  : ''}
                :
              </span>
              <span style={{ fontSize: 10.5, display: 'inline-flex', alignItems: 'center', gap: 4, color: updateInfo.hasVerifiedChecksum ? 'var(--mint)' : '#fbbf24' }}>
                {updateInfo.hasVerifiedChecksum ? <CheckCircle2 size={11} /> : <AlertCircle size={11} />}
                {updateInfo.hasVerifiedChecksum ? 'SHA-256 zweryfikowany' : 'Brak sumy kontrolnej SHA-256'}
              </span>
            </div>
            <pre className="updater-notes-text">
              {(updateInfo.releaseNotes || 'Nowa wersja ChaosHUD dostępna do pobrania.').slice(0, 480)}
            </pre>
          </div>
        )}
      </div>

      {/* PRIMARY 2-COLUMN CLEAN SETTINGS */}
      <div className="settings-two-col">
        {/* LEFT: OVERLAY & QWER (ESSENTIALS ONLY) */}
        <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="section-head" style={{ marginBottom: 0 }}>
            <span className="section-title">
              <Sliders size={14} /> Nakładka w grze (HUD)
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className={`btn btn-xs ${previewActive ? 'btn-cyan' : ''}`}
                onClick={onTogglePreview}
              >
                <Monitor size={12} />
                {previewActive ? 'Zamknij podgląd' : 'Edytuj pozycje HUD'}
              </button>
              <button type="button" className="btn btn-xs" onClick={handleResetHudLayout}>
                <RotateCcw size={11} /> Układ
              </button>
            </div>
          </div>

          <div className="setting-hint-box" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <span>
              Kliknij <strong>„Edytuj pozycje HUD”</strong>, aby przeciągać pasek i dostroić ramkę Q/W/E/R (±0.1%) na ekranie gry.
            </span>
            {((settings.skillNudgeXPct || 0) !== 0 ||
              (settings.skillNudgeYPct || 0) !== 0 ||
              (settings.skillNudgeScale || 0) !== 0) && (
              <button
                type="button"
                className="btn btn-xs"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    skillNudgeXPct: 0,
                    skillNudgeYPct: 0,
                    skillNudgeScale: 0
                  })
                }
              >
                <RotateCcw size={10} /> Zeruj korektę QWER ({(settings.skillNudgeXPct || 0).toFixed(1)}% / {(settings.skillNudgeYPct || 0).toFixed(1)}%)
              </button>
            )}
          </div>

          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 7, flexWrap: 'wrap' }}>
              <span className="setting-group-label" style={{ marginBottom: 0 }}>
                Podświetlenie levelowania Q / W / E / R
              </span>
              {onAutoCalibrateSkillHud && (
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={onAutoCalibrateSkillHud}
                  title="Odczytaj GlobalScale z pliku PersistedSettings.json League of Legends i dopasuj ramkę Q/W/E/R"
                >
                  <Crosshair size={11} />
                  {lolHudInfo?.found
                    ? `Auto-kalibruj z LoL (HUD ${lolHudInfo.globalScalePct}%)`
                    : 'Auto-kalibruj z LoL'}
                </button>
              )}
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {[
                ['slot_border', 'Obramówka skilla'],
                ['arrow_glow', 'Tylko strzałka'],
                ['bar', 'Pasek QWER']
              ].map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`pill-btn ${skillStyle === val ? 'active' : ''}`}
                  onClick={() => set('skillOverlayStyle', val)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <ToggleRow
              title="Auto-kalibracja Q/W/E/R z ustawień LoL (GlobalScale)"
              desc={
                lolHudInfo?.found
                  ? `Wykryto LoL GlobalScale = ${lolHudInfo.globalScalePct}% (${lolHudInfo.width}×${lolHudInfo.height}).`
                  : 'Odczytuje rozmiar HUD z PersistedSettings.json gry.'
              }
              checked={settings.autoCalibrateSkillHud !== false}
              onChange={(v) => {
                if (v && onAutoCalibrateSkillHud) onAutoCalibrateSkillHud();
                else set('autoCalibrateSkillHud', v);
              }}
            />
            <ToggleRow
              title="Szacowany postęp poziomu (%) do Poz. 7 / 11 / 15"
              desc="Pokazuje w nakładce ~% paska XP, żebyś wiedział kiedy poczekać na nową kartę."
              checked={settings.showLevelProgressHud !== false}
              onChange={(v) => set('showLevelProgressHud', v)}
            />
            <ToggleRow
              title="Timer Reliktu Leczenia (Heal) na HUD"
              desc="Pokazuje odliczanie w nakładce do następnego Reliktu Zdrowia na Howling Abyss (3:00, potem co 90 s)."
              checked={settings.showHealthRelicTimer !== false}
              onChange={(v) => set('showHealthRelicTimer', v)}
            />
            <ToggleRow
              title="Alerty Power-Spike wrogów i przewagi (5v2 / ACE)"
              desc="Dyskretne powiadomienia o Stalowym Sercu, Anty-Heal, 2+ Pancerz/MR i timerze powrotu wrogów."
              checked={settings.showPowerSpikeAlerts !== false}
              onChange={(v) => set('showPowerSpikeAlerts', v)}
            />
          </div>

          <div>
            <div className="setting-group-label">Tryb Wydajności i Limit FPS animacji</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {[
                ['eco_30', 'Eco (30 FPS · 0% w tle)'],
                ['ultra_eco', 'Ultra Eco (Brak animacji)'],
                ['smooth_60', 'Płynny (60 FPS)']
              ].map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`pill-btn ${(settings.perfMode || 'eco_30') === val ? 'active' : ''}`}
                  onClick={() => set('perfMode', val)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 5 }}>
              Gdy grasz w LoL lub okno jest w tle, wszystkie animacje aplikacji pauzują się do 0% CPU/GPU.
            </div>
          </div>

          <div>
            <ToggleRow
              title="Płynne animacje interfejsu i nakładki (80+ FPS GPU)"
              desc="Płynny pasek zakładek, kaskadowe pojawianie kart, połysk KUP! i animacje powiadomień."
              checked={settings.enableUiAnimations !== false}
              onChange={(v) => set('enableUiAnimations', v)}
            />
            <ToggleRow
              title="Holograficzny połysk 3D na kartach (Prismatic / MUST / ★)"
              desc="Delikatny refleks świetlny i lekkie przechylenie 3D po najechaniu myszką w zakładce KARTY."
              checked={settings.enableCardFoil !== false}
              onChange={(v) => set('enableCardFoil', v)}
            />
          </div>

          <div>
            <div className="setting-group-label">Efekt VFX dla ★ Ulubionych kart</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {[
                ['gold_crown', 'Złota Korona'],
                ['prismatic_crystal', 'Kryształ Prismatic'],
                ['minimal_glow', 'Subtelny Blask'],
                ['off', 'Wyłączone']
              ].map(([val, label]) => {
                const active =
                  val === 'off'
                    ? settings.showFavoriteVfx === false
                    : settings.showFavoriteVfx !== false &&
                      (settings.favoriteVfxStyle || 'gold_crown') === val;
                return (
                  <button
                    key={val}
                    type="button"
                    className={`pill-btn ${active ? 'active' : ''}`}
                    onClick={() =>
                      val === 'off'
                        ? set('showFavoriteVfx', false)
                        : onUpdateSettings({
                            ...settings,
                            showFavoriteVfx: true,
                            favoriteVfxStyle: val
                          })
                    }
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="setting-group-label">Pozycja paska informacji</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {[
                ['top-left', 'Lewy górny'],
                ['top-center', 'Środek góra'],
                ['top-right', 'Prawy górny'],
                ['bottom-left', 'Lewy dolny'],
                ['hidden', 'Ukryty']
              ].map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`pill-btn ${settings.capsulePos === val ? 'active' : ''}`}
                  onClick={() => set('capsulePos', val)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 5 }}>
              <span style={{ color: 'var(--text-2)' }}>Skala nakładki</span>
              <span style={{ fontWeight: 700 }}>{settings.hudScale}%</span>
            </div>
            <input
              type="range"
              min={75}
              max={120}
              step={5}
              value={settings.hudScale}
              onChange={(e) => set('hudScale', Number(e.target.value))}
              className="clean-slider"
            />
          </div>
        </div>

        {/* RIGHT: AUTOMATION, LEARNING, AUDIO & LANGUAGE */}
        <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="section-head" style={{ marginBottom: 0 }}>
            <span className="section-title">
              <ShieldCheck size={14} /> Automatyzacja i Uczenie
            </span>
          </div>

          <div>
            <ToggleRow
              title="Uczenie na podstawie Twoich meczów"
              desc="Zapamiętuje realnie budowane itemy, buildy i karty z wysokim winrate."
              checked={settings.enablePersonalLearning !== false}
              onChange={(v) => set('enablePersonalLearning', v)}
            />
            <ToggleRow
              title="Auto-przełączanie na zakładkę GRA"
              desc="Przełącza okno na GRA, gdy zacznie się lobby lub mecz."
              checked={settings.autoSwitchToGameTab !== false}
              onChange={(v) => set('autoSwitchToGameTab', v)}
            />
            <ToggleRow
              title="Auto-Akceptuj znaleziony mecz (Na własną odpowiedzialność)"
              desc="Automatycznie akceptuje okno gotowości przez LCU. Wymaga potwierdzenia wyboru."
              checked={Boolean(settings.autoAcceptMatch)}
              onChange={(v) =>
                onToggleRiskAutomation
                  ? onToggleRiskAutomation('autoAcceptMatch', v)
                  : set('autoAcceptMatch', v)
              }
            />
            <ToggleRow
              title="Auto-Wybór ulubionych postaci w Lobby (Na własną odpowiedzialność)"
              desc="Automatycznie zabiera najwyższą dostępną postać ★ z kart lub ławki (tylko Mayhem 2400/2450). Wymaga potwierdzenia wyboru."
              checked={Boolean(settings.autoPickFavorites)}
              onChange={(v) =>
                onToggleRiskAutomation
                  ? onToggleRiskAutomation('autoPickFavorites', v)
                  : set('autoPickFavorites', v)
              }
            />
            <ToggleRow
              title="Auto-czary w Lobby (Błysk + Śnieżka / Mana)"
              desc="Ustawia Błysk na wybranym klawiszu i dobiera Śnieżkę lub Przejrzystość (na manę) raz na zmianę postaci."
              checked={settings.autoSetLobbySpells !== false}
              onChange={(v) => set('autoSetLobbySpells', v)}
            />
            {settings.autoSetLobbySpells !== false && (
              <div className="spell-pref-subrow">
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ fontSize: 11.5, color: 'var(--text-3)' }}>Błysk:</span>
                  {['F', 'D'].map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      className={`pill-btn ${(settings.flashSlot || 'F') === slot ? 'active' : ''}`}
                      style={{ padding: '2px 9px', fontSize: 11 }}
                      onClick={() => set('flashSlot', slot)}
                    >
                      Klawisz {slot}
                    </button>
                  ))}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 11.5, color: 'var(--text-3)' }}>
                    Klawisz {(settings.flashSlot || 'F') === 'F' ? 'D' : 'F'}:
                  </span>
                  {[
                    ['snowball_clarity', 'Śnieżka / Mana (Auto)'],
                    ['snowball_only', 'Zawsze Śnieżka'],
                    ['clarity_only', 'Przejrzystość (Mana)']
                  ].map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`pill-btn ${(settings.secondarySpellMode || 'snowball_clarity') === val ? 'active' : ''}`}
                      style={{ padding: '2px 9px', fontSize: 11 }}
                      onClick={() => set('secondarySpellMode', val)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <ToggleRow
              title="Auto-zapisywanie wybranych kart w meczu"
              checked={settings.autoRecordCards !== false}
              onChange={(v) => set('autoRecordCards', v)}
            />
            <ToggleRow
              title="Eksport buildów do ZESTAWY w sklepie LoL"
              checked={settings.autoExportItemSet}
              onChange={(v) => set('autoExportItemSet', v)}
            />
            <ToggleRow
              title="Dźwięki i fanfara dla ★ Ulubionych kart"
              checked={Boolean(settings.soundEffects)}
              onChange={(v) => set('soundEffects', v)}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Volume2 size={13} color="var(--text-3)" />
              <span style={{ fontSize: 12, color: 'var(--text-2)' }}>Język nazw:</span>
            </div>
            <div style={{ display: 'flex', gap: 5 }}>
              {[
                ['pl_dual', 'PL + EN'],
                ['pl_only', 'Polski'],
                ['en_only', 'English']
              ].map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`pill-btn ${settings.languageMode === val ? 'active' : ''}`}
                  onClick={() => set('languageMode', val)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* SHORTCUTS + BACKUP + COLLAPSIBLE ADVANCED PANEL */}
      <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <span className="section-title">
              <Keyboard size={14} /> Skróty
            </span>
            {[
              ['Alt+M', 'HUD'],
              ['Alt+T', 'Taktyka'],
              ['Alt+A', 'Wczytaj karty'],
              ['Alt+S', 'Skan kart'],
              ['Alt+B', 'Zmień build'],
              ['Alt+H', 'QWER'],
              ['Ctrl+K', 'Bohater']
            ].map(([k, lbl]) => (
              <span key={k} className="shortcut-inline-chip">
                <strong>{k}</strong> {lbl}
              </span>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-xs" onClick={onForceExportItemSet}>
              Eksportuj ZESTAWY LoL
            </button>
            <button type="button" className="btn btn-xs" onClick={handleExportBackup}>
              <Download size={12} /> Kopia (.json)
            </button>
            <button
              type="button"
              className="btn btn-xs"
              onClick={() => importInputRef.current?.click()}
            >
              <Upload size={12} /> Importuj
            </button>
            <button
              type="button"
              className="btn btn-xs"
              onClick={() => setShowAdvanced((v) => !v)}
            >
              {showAdvanced ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              Zaawansowane i Diagnostyka OCR
            </button>
          </div>
        </div>

        <input
          ref={importInputRef}
          type="file"
          accept="application/json"
          style={{ display: 'none' }}
          onChange={handleImportFile}
        />

        {showAdvanced && (
          <div className="advanced-settings-drawer">
            <div className="settings-two-col">
              {/* PRECISION CALIBRATION SLIDERS */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                <div className="setting-group-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Crosshair size={12} /> Precyzyjna kalibracja nakładki
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <div className="slider-label-row">
                      <span>Wysokość kart</span>
                      <strong>{(settings.crestBottomPct || 82.6).toFixed(1)}%</strong>
                    </div>
                    <input
                      type="range"
                      min={76}
                      max={90}
                      step={0.2}
                      value={settings.crestBottomPct || 82.6}
                      onChange={(e) => set('crestBottomPct', Number(e.target.value))}
                      className="clean-slider"
                    />
                  </div>
                  <div>
                    <div className="slider-label-row">
                      <span>Krycie tła</span>
                      <strong>{settings.crestOpacity}%</strong>
                    </div>
                    <input
                      type="range"
                      min={65}
                      max={100}
                      step={1}
                      value={settings.crestOpacity}
                      onChange={(e) => set('crestOpacity', Number(e.target.value))}
                      className="clean-slider"
                    />
                  </div>
                  <div>
                    <div className="slider-label-row">
                      <span>QWER Pozycja X</span>
                      <strong>{(settings.skillSlotCenterXPct ?? 46.35).toFixed(1)}%</strong>
                    </div>
                    <input
                      type="range"
                      min={36}
                      max={56}
                      step={0.15}
                      value={settings.skillSlotCenterXPct ?? 46.35}
                      onChange={(e) => set('skillSlotCenterXPct', Number(e.target.value))}
                      className="clean-slider"
                    />
                  </div>
                  <div>
                    <div className="slider-label-row">
                      <span>QWER Pozycja Y</span>
                      <strong>{(settings.skillSlotBottomPct ?? 4.5).toFixed(1)}%</strong>
                    </div>
                    <input
                      type="range"
                      min={1.5}
                      max={14}
                      step={0.15}
                      value={settings.skillSlotBottomPct ?? 4.5}
                      onChange={(e) => set('skillSlotBottomPct', Number(e.target.value))}
                      className="clean-slider"
                    />
                  </div>
                </div>

                <ToggleRow
                  title="Tryb Mini dla paska w rogu"
                  checked={Boolean(settings.capsuleCompact)}
                  onChange={(v) => set('capsuleCompact', v)}
                />
                <ToggleRow
                  title="Kompaktowe 1-linijkowe plakietki kart"
                  checked={Boolean(settings.crestCompact)}
                  onChange={(v) => set('crestCompact', v)}
                />
                <ToggleRow
                  title="Wskaźnik zakupu (KUP!) w nakładce"
                  checked={settings.showBuyInHud !== false}
                  onChange={(v) => set('showBuyInHud', v)}
                />
                <ToggleRow
                  title="Przepuszczaj prawy klik przez nakładkę (Blokada PPM)"
                  checked={settings.blockRightClick !== false}
                  onChange={(v) => set('blockRightClick', v)}
                />
              </div>

              {/* OCR DIAGNOSTICS & EXTRA CONTROLS */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                <div>
                  <div className="setting-group-label">Synergia z itemami & Szybkość skanu OCR</div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {[
                      ['hover', 'Itemy: Hover'],
                      ['always', 'Itemy: Zawsze'],
                      ['hidden', 'Itemy: Ukryte']
                    ].map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        className={`pill-btn ${synergyMode === val ? 'active' : ''}`}
                        onClick={() => set('itemSynergyMode', val)}
                      >
                        {label}
                      </button>
                    ))}
                    {[
                      ['eco', 'OCR: Eco'],
                      ['balanced', 'OCR: Balans'],
                      ['fast', 'OCR: Szybki']
                    ].map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        className={`pill-btn ${scanSpeed === val ? 'active' : ''}`}
                        onClick={() => set('scanSpeed', val)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="setting-group-label">Kiedy pokazywać podświetlenie QWER</div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {[
                      ['on_levelup', 'Gdy masz punkt'],
                      ['always', 'Zawsze'],
                      ['hidden', 'Ukryte']
                    ].map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        className={`pill-btn ${(settings.skillOverlayMode || 'on_levelup') === val ? 'active' : ''}`}
                        onClick={() => set('skillOverlayMode', val)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="ocr-diag-box" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 700 }}>Ścieżka folderu League of Legends (opcjonalnie)</span>
                    <span style={{ fontSize: 10.5, color: 'var(--text-3)' }}>
                      {(() => {
                        const pi = getPatchMismatchInfo(clientPatch);
                        return pi.clientShort
                          ? `Baza kart: ${pi.dataPatch} · Klient: ${pi.clientShort}`
                          : `Baza kart: Patch ${pi.dataPatch}`;
                      })()}
                    </span>
                  </div>
                  <input
                    type="text"
                    className="search-input"
                    style={{ paddingLeft: 10, fontSize: 11.5 }}
                    placeholder="Auto (RiotClientInstalls.json + dyski C:–Z:) — np. F:\Riot Games\League of Legends"
                    value={settings.lolInstallPath || ''}
                    onChange={(e) => set('lolInstallPath', e.target.value)}
                  />
                </div>

                {/* 1-CLICK LIVE OCR DIAGNOSTIC TOOL */}
                <div className="ocr-diag-box">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 700 }}>Diagnostyka skanera OCR</span>
                    <button
                      type="button"
                      className="btn btn-xs btn-cyan"
                      disabled={ocrTesting}
                      onClick={handleTestOcr}
                    >
                      <ScanLine size={12} /> {ocrTesting ? 'Skanowanie...' : 'Testuj OCR teraz'}
                    </button>
                  </div>
                  {ocrDiag && (
                    <div style={{ fontSize: 11.5, color: ocrDiag.ok ? 'var(--text-2)' : '#fca5a5', marginTop: 6 }}>
                      <div>{ocrDiag.summary}</div>
                      {ocrDiag.items && ocrDiag.items.length > 0 && (
                        <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 3 }}>
                          {ocrDiag.items.map((it, i) => (
                            <div key={i} style={{ fontSize: 11, color: 'var(--text-1)' }}>
                              • „{it.raw}” → <strong style={{ color: '#34d399' }}>{it.matched}</strong>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 6, borderTop: '1px solid var(--border-1)' }}>
                  <span style={{ fontSize: 11.5, color: 'var(--text-3)' }}>
                    Ulubione karty: <strong style={{ color: 'var(--text-1)' }}>{favoritesCount}</strong>
                    {itemSetStatus?.ok ? ` · Zestawy LoL: ✓` : ''}
                  </span>
                  <button type="button" className="btn btn-xs btn-danger" onClick={onResetSettings}>
                    <RotateCcw size={11} /> Resetuj wszystko
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
