import React, { useRef, useState, useEffect } from 'react';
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
  AlertCircle,
  ArrowLeftRight,
  Zap,
  Star,
  Package,
  Sparkles,
  EyeOff,
  Bell,
  MessageSquare,
  Terminal,
  LogIn,
  LogOut
} from 'lucide-react';
import { DEFAULT_SETTINGS } from '../data/defaultSettings';
import { ACCENT_PRESETS, SURFACE_PRESETS, SURFACE_STYLES } from '../engine/themeAccents';
import { rustBridge } from '../bridge';
import { matchAugmentFromText } from '../engine/recommender';
import { getPatchMismatchInfo, getDdragonVersion, getChampionIconUrl } from '../utils/ddragon';
import { APP_VERSION } from '../utils/appVersion';
import { WINDOW_SIZE_PRESETS } from './OnboardingModal';
import BrandLogo from './BrandLogo';

export { DEFAULT_SETTINGS };

const MD_SAFE_HREF = /^(https?:\/\/|mailto:)/i;

function findMarkdownCloser(src, from, marker) {
  let i = from;
  while (i < src.length) {
    if (src[i] === '`') {
      const end = src.indexOf('`', i + 1);
      if (end === -1) return -1;
      i = end + 1;
      continue;
    }
    if (marker === '*' && src.startsWith('**', i)) {
      i += 2;
      continue;
    }
    if (src.startsWith(marker, i)) return i;
    i += 1;
  }
  return -1;
}

function renderInlineMarkdown(text, keyPrefix = 'md') {
  const src = String(text ?? '');
  const parts = [];
  let i = 0;
  let k = 0;
  const nextKey = () => `${keyPrefix}-${k++}`;

  while (i < src.length) {
    const rest = src.slice(i);

    if (rest.startsWith('`')) {
      const end = rest.indexOf('`', 1);
      if (end > 1) {
        parts.push(
          <code key={nextKey()} className="updater-md-code">
            {rest.slice(1, end)}
          </code>
        );
        i += end + 1;
        continue;
      }
    }

    if (rest.startsWith('**')) {
      const end = findMarkdownCloser(src, i + 2, '**');
      if (end !== -1) {
        const kid = nextKey();
        parts.push(
          <strong key={kid} className="updater-md-strong">
            {renderInlineMarkdown(src.slice(i + 2, end), kid)}
          </strong>
        );
        i = end + 2;
        continue;
      }
    }

    const link = rest.match(/^\[([^\]\n]+)\]\(([^)\s]+)\)/);
    if (link && MD_SAFE_HREF.test(link[2])) {
      const kid = nextKey();
      parts.push(
        <a
          key={kid}
          className="updater-md-link"
          href={link[2]}
          target="_blank"
          rel="noreferrer"
        >
          {renderInlineMarkdown(link[1], kid)}
        </a>
      );
      i += link[0].length;
      continue;
    }

    if (rest.startsWith('*') && !rest.startsWith('**')) {
      const end = findMarkdownCloser(src, i + 1, '*');
      if (end !== -1) {
        const kid = nextKey();
        parts.push(
          <em key={kid} className="updater-md-em">
            {renderInlineMarkdown(src.slice(i + 1, end), kid)}
          </em>
        );
        i = end + 1;
        continue;
      }
    }

    const nextSpec = rest.slice(1).search(/[`*\[]/);
    if (nextSpec === -1) {
      parts.push(rest);
      break;
    }
    parts.push(rest.slice(0, nextSpec + 1));
    i += nextSpec + 1;
  }

  return parts;
}

function splitMdRow(line) {
  let cells = line.trim();
  if (cells.startsWith('|')) cells = cells.slice(1);
  if (cells.endsWith('|')) cells = cells.slice(0, -1);
  return cells.split('|').map((c) => c.trim());
}

function isMdSeparatorRow(line) {
  const cells = splitMdRow(line);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function isMdTableRow(line) {
  const t = line.trim();
  return t.startsWith('|') && t.includes('|', 1);
}

function ReleaseNotesView({ markdown }) {
  const raw = String(markdown || 'Nowa wersja ChaosHub dostępna do pobrania.').replace(/\r\n/g, '\n');
  const lines = raw.split('\n');
  const nodes = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    const heading = trimmed.match(/^(#{1,5})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      nodes.push(
        <div key={`h-${i}`} className={`updater-md-h${level}`}>
          {renderInlineMarkdown(heading[2], `h-${i}`)}
        </div>
      );
      i += 1;
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      nodes.push(<hr key={`hr-${i}`} className="updater-md-hr" />);
      i += 1;
      continue;
    }

    if (trimmed.startsWith('>')) {
      const quoteLines = [];
      const start = i;
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      nodes.push(
        <blockquote key={`q-${start}`} className="updater-md-quote">
          {quoteLines.map((q, qi) => (
            <p key={qi} className="updater-md-p">
              {renderInlineMarkdown(q, `q-${start}-${qi}`)}
            </p>
          ))}
        </blockquote>
      );
      continue;
    }

    if (isMdTableRow(trimmed)) {
      const rows = [];
      const start = i;
      while (i < lines.length && isMdTableRow(lines[i].trim())) {
        if (!isMdSeparatorRow(lines[i].trim())) rows.push(splitMdRow(lines[i]));
        i += 1;
      }
      if (rows.length > 0) {
        const [head, ...body] = rows;
        nodes.push(
          <table key={`t-${start}`} className="updater-md-table">
            <thead>
              <tr>
                {head.map((cell, ci) => (
                  <th key={ci}>{renderInlineMarkdown(cell, `th-${start}-${ci}`)}</th>
                ))}
              </tr>
            </thead>
            {body.length > 0 && (
              <tbody>
                {body.map((row, ri) => (
                  <tr key={ri}>
                    {row.map((cell, ci) => (
                      <td key={ci}>{renderInlineMarkdown(cell, `td-${start}-${ri}-${ci}`)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            )}
          </table>
        );
      }
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const m = trimmed.match(/^(\d+\.)\s+(.*)$/);
      nodes.push(
        <div key={`n-${i}`} className="updater-md-item numbered">
          <span className="updater-md-num">{m[1]}</span>
          <span>{renderInlineMarkdown(m[2], `n-${i}`)}</span>
        </div>
      );
      i += 1;
      continue;
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      nodes.push(
        <div key={`b-${i}`} className="updater-md-item bullet">
          <span className="updater-md-dot">•</span>
          <span>{renderInlineMarkdown(trimmed.replace(/^[-*•]\s+/, ''), `b-${i}`)}</span>
        </div>
      );
      i += 1;
      continue;
    }

    nodes.push(
      <p key={`p-${i}`} className="updater-md-p">
        {renderInlineMarkdown(trimmed, `p-${i}`)}
      </p>
    );
    i += 1;
  }

  return <div className="updater-notes-md">{nodes}</div>;
}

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

function SettingsTab({
  settings,
  favoritesByChamp = {},
  rankedAugments = [],
  lolHudInfo = null,
  clientPatch = null,
  matchPhase = 'offline',
  onToast,
  onTestNotification,
  onResizeWindow,
  onDiscordLogin,
  onDiscordLogout,
  discordLoggingIn = false,
  onOpenOnboarding,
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
  const [updateProgress, setUpdateProgress] = useState(null);
  const [discordStatus, setDiscordStatus] = useState(null);
  const [metaSyncing, setMetaSyncing] = useState(false);
  const [metaSummary, setMetaSummary] = useState(null);
  const [activeCat, setActiveCat] = useState('all');
  const showCat = (id) => activeCat === 'all' || activeCat === id;

  useEffect(() => {
    if (!rustBridge.isDesktop) return;
    const off = rustBridge.onUpdaterProgress((ev) => {
      if (!ev) return;
      setUpdateProgress(ev);
      if (ev.phase === 'error') {
        setInstallingUpdate(false);
      }
    });
    return () => {
      off && off();
    };
  }, []);

  const handleSyncCommunityMeta = async () => {
    if (!rustBridge.isDesktop) return;
    setMetaSyncing(true);
    try {
      const res = await rustBridge.fetchCommunityMetaStats(clientPatch || '16.24');
      setMetaSummary(res);
      if (res?.message && onToast) onToast(res.message);
    } finally {
      setMetaSyncing(false);
    }
  };

  useEffect(() => {
    if (!rustBridge.isDesktop) return;
    let alive = true;
    const pollRpc = () => {
      rustBridge.getDiscordRpcStatus().then((st) => {
        if (alive && st) setDiscordStatus(st);
      });
    };
    pollRpc();
    const id = setInterval(() => {
      if (!document.hidden && settings.discordRpcEnabled) pollRpc();
    }, 5000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [settings.discordRpcEnabled]);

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
    setUpdateProgress({
      phase: 'download',
      received: 0,
      total: updateInfo.assetSizeBytes || 0,
      pct: 5,
      message: `Inicjalizacja pobierania ChaosHub v${updateInfo.latestVersion}...`
    });
    try {
      const res = await rustBridge.installUpdate();
      if (res?.message && onToast) onToast(res.message);
      if (!res?.ok) {
        setInstallingUpdate(false);
        setUpdateProgress(null);
      }
    } catch (_) {
      setInstallingUpdate(false);
      setUpdateProgress(null);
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
        const matched = clusters.map((c) => {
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
              ? `Ekran ${res.screenWidth}×${res.screenHeight}: nie wykryto tekstu kart.`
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
      app: 'ChaosHub',
      version: 5,
      exportedAt: new Date().toISOString(),
      settings,
      favorites: favoritesByChamp
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chaoshub-backup-${new Date().toISOString().slice(0, 10)}.json`;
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
  const surfaceStyle = settings.surfaceStyle || 'obsidian_glow';

  const applyDiscordRpc = (patch) => {
    const next = { ...settings, ...patch };
    onUpdateSettings(next);
    if (rustBridge.isDesktop) {
      rustBridge
        .setDiscordRpcConfig(
          Boolean(next.discordRpcEnabled),
          next.discordAppId || '',
          next.discordShowKda !== false,
          next.discordShowChampion !== false
        )
        .then((st) => st && setDiscordStatus(st));
    }
  };

  return (
    <div className="tab-view-enter" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* STICKY CATEGORY NAVIGATION (v0.21.0) */}
      <div className="settings-cat-nav" role="tablist" aria-label="Kategorie ustawień">
        {[
          ['all', 'Wszystko'],
          ['appearance', 'Wygląd i Kolory'],
          ['hud', 'Nakładka HUD'],
          ['automation', 'Automatyzacja'],
          ['integrations', 'Discord i Dane'],
          ['updates', 'Aktualizacje']
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeCat === id}
            className={`settings-cat-pill ${activeCat === id ? 'active' : ''}`}
            onClick={() => setActiveCat(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 1. GITHUB AUTO-UPDATER WITH FORMATTED CHANGELOG */}
      {showCat('updates') && (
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
                <span style={{ fontSize: 13.5, fontWeight: 700 }}>Aktualizacje ChaosHub</span>
                <span className="party-region-pill">v{updateInfo?.currentVersion || APP_VERSION}</span>
                {updateInfo?.updateAvailable && (
                  <span className="updater-new-pill">Nowa: v{updateInfo.latestVersion}</span>
                )}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 2 }}>
                {updateInfo?.message ||
                  'Pobiera wydania bezpośrednio z GitHub z weryfikacją SHA-256.'}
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
              >
                <ArrowDownToLine size={12} />
                {installingUpdate
                  ? 'Pobieranie...'
                  : isMatchBusy
                  ? 'Dostępne po meczu'
                  : `Zainstaluj v${updateInfo.latestVersion}`}
              </button>
            )}
            {updateInfo?.updateAvailable && !updateInfo?.hasVerifiedChecksum && updateInfo?.releaseUrl && (
              <button
                type="button"
                onClick={() => rustBridge.openExternalUrl(updateInfo.releaseUrl)}
                className="btn btn-xs btn-cyan"
              >
                Otwórz GitHub Release
              </button>
            )}
          </div>
        </div>

        {updateInfo?.updateAvailable && (
          <div className="updater-notes-box">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-1)' }}>
                Co nowego w v{updateInfo.latestVersion}
                {updateInfo.assetSizeBytes
                  ? ` (${(updateInfo.assetSizeBytes / (1024 * 1024)).toFixed(1)} MB)`
                  : ''}
              </span>
              <span style={{ fontSize: 10.5, display: 'inline-flex', alignItems: 'center', gap: 4, color: updateInfo.hasVerifiedChecksum ? 'var(--mint)' : '#fbbf24' }}>
                {updateInfo.hasVerifiedChecksum ? <CheckCircle2 size={11} /> : <AlertCircle size={11} />}
                {updateInfo.hasVerifiedChecksum ? 'SHA-256 zweryfikowany' : 'Brak sumy SHA-256'}
              </span>
            </div>
            <ReleaseNotesView markdown={updateInfo.releaseNotes} />
          </div>
        )}
      </div>
      )}

      {/* 2. CHAOSHUB OBSIDIAN BLACK PERSONALIZATION (USER-CHOSEN COLORS + ZERO BLUR!) */}
      {showCat('appearance') && (
      <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
        <div className="section-head" style={{ marginBottom: 0 }}>
          <span className="section-title">
            <Palette size={14} color="var(--cyan)" /> Edytor Kolorów i Wyglądu Aplikacji
          </span>
          <button
            type="button"
            className="btn btn-xs"
            onClick={() =>
              onUpdateSettings({
                ...settings,
                surfacePreset: 'elevated_slate',
                surfaceStyle: 'obsidian_glow',
                customCanvasHex: '#0f131c',
                customCardHex: '#171c28',
                toneBrightness: 100,
                toneContrast: 100
              })
            }
          >
            <RotateCcw size={11} /> Domyślne kolory
          </button>
        </div>

        {/* SURFACE BRIGHTNESS / PALETTE PRESETS */}
        <div className="theme-preset-grid">
          {SURFACE_PRESETS.map((pr) => {
            const active = (settings.surfacePreset || 'elevated_slate') === pr.id;
            const c0 = pr.id === 'custom' ? settings.customCanvasHex || pr.canvas : pr.canvas;
            const c1 = pr.id === 'custom' ? settings.customCardHex || pr.card : pr.card;
            return (
              <button
                key={pr.id}
                type="button"
                className={`theme-preset-btn ${active ? 'active' : ''}`}
                onClick={() => set('surfacePreset', pr.id)}
              >
                <div className="theme-preset-swatch" style={{ background: c0 }}>
                  <span style={{ flex: 1, height: 14, borderRadius: 4, background: c1, border: '1px solid rgba(255,255,255,0.12)' }} />
                  <span style={{ width: 12, height: 12, borderRadius: '50%', background: 'var(--cyan)' }} />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                  <span style={{ fontSize: 12, fontWeight: 700 }}>{pr.name}</span>
                  {active && <Check size={12} color="var(--cyan)" />}
                </div>
              </button>
            );
          })}
        </div>

        {/* CUSTOM COLOR PICKERS + BRIGHTNESS & CONTRAST SLIDERS */}
        <div className="theme-color-pickers">
          <div className="theme-color-well">
            <div>
              <div style={{ fontSize: 11.5, fontWeight: 700 }}>Kolor tła</div>
              <div style={{ fontSize: 10.5, color: 'var(--text-3)' }}>
                {(settings.customCanvasHex || '#0f131c').toUpperCase()}
              </div>
            </div>
            <input
              type="color"
              value={settings.customCanvasHex || '#0f131c'}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  surfacePreset: 'custom',
                  customCanvasHex: e.target.value
                })
              }
            />
          </div>

          <div className="theme-color-well">
            <div>
              <div style={{ fontSize: 11.5, fontWeight: 700 }}>Kolor paneli / kart</div>
              <div style={{ fontSize: 10.5, color: 'var(--text-3)' }}>
                {(settings.customCardHex || '#171c28').toUpperCase()}
              </div>
            </div>
            <input
              type="color"
              value={settings.customCardHex || '#171c28'}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  surfacePreset: 'custom',
                  customCardHex: e.target.value
                })
              }
            />
          </div>

          <div className="theme-color-well" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 5 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
              <span style={{ fontWeight: 700 }}>Jasność interfejsu</span>
              <span style={{ color: 'var(--cyan)', fontWeight: 800 }}>{settings.toneBrightness ?? 100}%</span>
            </div>
            <input
              type="range"
              className="clean-slider"
              min={85}
              max={115}
              value={settings.toneBrightness ?? 100}
              onChange={(e) => set('toneBrightness', Number(e.target.value))}
            />
          </div>

          <div className="theme-color-well" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 5 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
              <span style={{ fontWeight: 700 }}>Kontrast</span>
              <span style={{ color: 'var(--cyan)', fontWeight: 800 }}>{settings.toneContrast ?? 100}%</span>
            </div>
            <input
              type="range"
              className="clean-slider"
              min={90}
              max={115}
              value={settings.toneContrast ?? 100}
              onChange={(e) => set('toneContrast', Number(e.target.value))}
            />
          </div>
        </div>

        {/* BACKGROUND TEXTURE STYLE */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, paddingTop: 8, borderTop: '1px solid var(--border-1)' }}>
          <span className="setting-group-label" style={{ marginBottom: 0 }}>Efekt tła</span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {SURFACE_STYLES.map((surf) => (
              <button
                key={surf.id}
                type="button"
                className={`pill-btn ${surfaceStyle === surf.id ? 'active' : ''}`}
                onClick={() => set('surfaceStyle', surf.id)}
              >
                {surf.name}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, paddingTop: 8, borderTop: '1px solid var(--border-1)' }}>
          <span className="setting-group-label" style={{ marginBottom: 0 }}>Kolor akcentu</span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {ACCENT_PRESETS.map((preset) => {
              const active = (settings.accentTheme || 'champion') === preset.id;
              const swatchHex =
                preset.id === 'custom'
                  ? settings.customAccentHex || '#10b981'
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
              <label className="custom-color-picker-chip" title="Wybierz dowolny własny kolor HEX">
                <input
                  type="color"
                  value={settings.customAccentHex || '#10b981'}
                  onChange={(e) => set('customAccentHex', e.target.value)}
                />
                <span>{(settings.customAccentHex || '#10b981').toUpperCase()}</span>
              </label>
            )}
          </div>
        </div>

        {/* LOL-STYLE WINDOW SIZE PRESET DROPDOWN (INSTANT LIVE RESIZE!) + ONBOARDING */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, paddingTop: 8, borderTop: '1px solid var(--border-1)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span className="setting-group-label" style={{ marginBottom: 0 }}>Rozmiar okna</span>
            <select
              className="clean-select"
              style={{ minWidth: 195 }}
              value={settings.windowSize || '1320x840'}
              onChange={(e) => {
                const val = e.target.value;
                set('windowSize', val);
                const preset = WINDOW_SIZE_PRESETS.find((p) => p.id === val);
                if (preset && onResizeWindow) onResizeWindow(preset.w, preset.h);
              }}
            >
              {WINDOW_SIZE_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
            {onTestNotification && (
              <button
                type="button"
                className="btn btn-xs"
                onClick={onTestNotification}
                title="Pokaż przykładowe powiadomienie w prawym górnym rogu"
              >
                <Bell size={11} /> Testuj powiadomienie
              </button>
            )}
            {onOpenOnboarding && (
              <button type="button" className="btn btn-xs" onClick={onOpenOnboarding}>
                <Sparkles size={11} /> Kreator startowy
              </button>
            )}
          </div>
        </div>
      </div>
      )}

      {/* 3. INTERACTIVE LIVE HUD MONITOR STUDIO (CLICK CORNERS, LIVE QWER PREVIEW, REAL-TIME SCALE!) */}
      {showCat('hud') && (
      <div className="card-surface hud-studio-card">
        <div className="section-head" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <span className="section-title">
              <Monitor size={15} color="var(--cyan)" /> Interaktywne Studio Nakładki (HUD)
            </span>
            <span style={{ fontSize: 11, color: 'var(--text-3)' }}>
              Kliknij róg ekranu, aby przestawić pasek · kliknij styl Q/W/E/R na żywo
            </span>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {onAutoCalibrateSkillHud && (
              <button type="button" className="btn btn-xs" onClick={onAutoCalibrateSkillHud}>
                <Crosshair size={11} />
                {lolHudInfo?.found
                  ? `Dopasuj do LoL (${lolHudInfo.globalScalePct}%)`
                  : 'Dopasuj do LoL'}
              </button>
            )}
            <button
              type="button"
              className={`btn btn-xs ${previewActive ? 'btn-cyan' : ''}`}
              onClick={onTogglePreview}
            >
              <Monitor size={12} />
              {previewActive ? 'Zamknij podgląd na ekranie' : 'Podgląd na pulpicie'}
            </button>
            <button type="button" className="btn btn-xs" onClick={handleResetHudLayout} title="Resetuj układ HUD">
              <RotateCcw size={11} />
            </button>
          </div>
        </div>

        <div className="hud-studio-layout">
          {/* LEFT: LIVE MINIATURE LEAGUE OF LEGENDS MONITOR */}
          <div className="hud-sim-monitor">
            <div className="hud-sim-lane-glow" aria-hidden="true" />

            {/* 4 CLICKABLE CAPSULE CORNER ZONES */}
            {[
              ['top-left', 'Lewy górny'],
              ['top-center', 'Środek góra'],
              ['top-right', 'Prawy górny'],
              ['bottom-left', 'Lewy dolny']
            ].map(([posKey, posLabel]) => {
              const isHere = (settings.capsulePos || 'top-left') === posKey;
              return (
                <button
                  key={posKey}
                  type="button"
                  className={`hud-sim-corner pos-${posKey} ${isHere ? 'active' : ''}`}
                  onClick={() => set('capsulePos', posKey)}
                  title={`Przenieś pasek informacji tutaj: ${posLabel}`}
                >
                  {isHere ? (
                    <span className="hud-sim-capsule-live">
                      <span className="hud-sim-cap-dot" />
                      <strong>Brand</strong>
                      <span style={{ color: '#fbbf24' }}>1420g</span>
                      <span style={{ color: '#86efac' }}>Poz.7</span>
                    </span>
                  ) : (
                    <span className="hud-sim-corner-hint">+ {posLabel}</span>
                  )}
                </button>
              );
            })}

            {/* LIVE SCALING 3 AUGMENT CARDS PREVIEW */}
            <div
              className="hud-sim-cards-row"
              style={{ transform: `translate(-50%, -50%) scale(${(settings.hudScale || 100) / 100})` }}
            >
              {[
                { name: 'Piekielny', tier: 'S+', rarity: 'prismatic', best: true },
                { name: 'Erozja', tier: 'S', rarity: 'gold', best: false },
                { name: 'Brylantowa', tier: 'A', rarity: 'silver', best: false }
              ].map((c) => (
                <div key={c.name} className={`hud-sim-aug-card rarity-${c.rarity} ${c.best ? 'best' : ''}`}>
                  <span className={`hud-sim-tier ${c.best ? 'must' : ''}`}>{c.tier}</span>
                  <span className="hud-sim-aug-name">{c.name}</span>
                </div>
              ))}
            </div>

            {/* LIVE INTERACTIVE Q/W/E/R ACTION BAR */}
            <div className="hud-sim-qwer-dock">
              {skillStyle === 'bar' && (
                <div className="hud-sim-qwer-bar-strip">
                  <span className="hud-sim-bar-tag">CTRL+W</span>
                  <span>R › W › E › Q</span>
                </div>
              )}
              <div className="hud-sim-qwer-slots">
                {['Q', 'W', 'E', 'R'].map((k) => {
                  const isTarget = k === 'W';
                  return (
                    <div key={k} className={`hud-sim-slot ${isTarget ? 'is-target' : ''}`}>
                      {isTarget && skillStyle === 'slot_border' && (
                        <div className="hud-sim-lime-frame">
                          <span className="hud-sim-lime-pip">▲ W</span>
                        </div>
                      )}
                      {isTarget && skillStyle === 'arrow_glow' && (
                        <span className="hud-sim-lime-pip arrow-only">▲ W</span>
                      )}
                      <span>{k}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* LIVE MINIATURE ARAM MINIMAP WITH 4 RELIC TIMERS */}
            <button
              type="button"
              className={`hud-sim-minimap ${settings.showHealthRelicTimer !== false ? 'on' : ''}`}
              onClick={() => set('showHealthRelicTimer', settings.showHealthRelicTimer === false)}
              title="Kliknij minimapę, aby włączyć/wyłączyć 4 timery leczenia"
            >
              <span className="hud-sim-bridge-line" />
              {settings.showHealthRelicTimer !== false && (
                <>
                  <span className="hud-sim-relic r1">1:18</span>
                  <span className="hud-sim-relic r2">0:42</span>
                  <span className="hud-sim-relic r3 soon">0:09</span>
                  <span className="hud-sim-relic r4">1:24</span>
                </>
              )}
            </button>
          </div>

          {/* RIGHT: DIRECT TACTILE HUD CONTROLS */}
          <div className="hud-studio-controls">
            <div>
              <div className="setting-group-label">Styl podświetlenia Q / W / E / R</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {[
                  ['slot_border', 'Obramówka'],
                  ['arrow_glow', 'Strzałka'],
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
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
                <span className="setting-group-label" style={{ marginBottom: 0 }}>Skala kart w grze</span>
                <strong style={{ color: 'var(--cyan)', fontVariantNumeric: 'tabular-nums' }}>
                  {settings.hudScale}%
                </strong>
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

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <span className="setting-group-label" style={{ marginBottom: 0 }}>Pasek informacji</span>
              <button
                type="button"
                className={`pill-btn ${settings.capsulePos === 'hidden' ? 'active' : ''}`}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                onClick={() =>
                  set('capsulePos', settings.capsulePos === 'hidden' ? 'top-left' : 'hidden')
                }
              >
                <EyeOff size={11} />
                {settings.capsulePos === 'hidden' ? 'Ukryty (kliknij, aby pokazać)' : 'Ukryj pasek'}
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, paddingTop: 8, borderTop: '1px solid var(--border-1)' }}>
              <span style={{ fontSize: 12, color: 'var(--text-2)', fontWeight: 600 }}>Język nazw:</span>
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
      </div>
      )}

      {/* 4. VISUAL SUMMONER SPELL SWAPPER + INTERACTIVE FEATURE TILES */}
      {showCat('automation') && (
      <div className="settings-two-col">
        {/* LEFT: VISUAL F <-> D SUMMONER SPELL KEYCAP SWAPPER */}
        <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span className="section-title">
              <Sparkles size={14} color="var(--cyan)" /> Auto-Czary w Lobby
            </span>
            <button
              type="button"
              onClick={() => set('autoSetLobbySpells', settings.autoSetLobbySpells === false)}
              className={`vodka-switch ${settings.autoSetLobbySpells !== false ? 'on' : ''}`}
            >
              <span className="vodka-switch-knob" />
            </button>
          </div>

          {(() => {
            const ver = getDdragonVersion();
            const flashOnF = (settings.flashSlot || 'F') === 'F';
            const secMode = settings.secondarySpellMode || 'snowball_clarity';
            const flashImg = `https://ddragon.leagueoflegends.com/cdn/${ver}/img/spell/SummonerFlash.png`;
            const secImg =
              secMode === 'clarity_only'
                ? `https://ddragon.leagueoflegends.com/cdn/${ver}/img/spell/SummonerMana.png`
                : `https://ddragon.leagueoflegends.com/cdn/${ver}/img/spell/SummonerSnowball.png`;
            const secLabel =
              secMode === 'clarity_only'
                ? 'Mana'
                : secMode === 'snowball_only'
                ? 'Śnieżka'
                : 'Śnieżka / Mana';
            const dSpell = flashOnF ? { img: secImg, name: secLabel } : { img: flashImg, name: 'Błysk' };
            const fSpell = flashOnF ? { img: flashImg, name: 'Błysk' } : { img: secImg, name: secLabel };
            return (
              <div className={`spell-swapper-stage ${settings.autoSetLobbySpells === false ? 'dimmed' : ''}`}>
                <div className="spell-keycap-card">
                  <div className="spell-keycap-img-wrap">
                    <img src={dSpell.img} alt={dSpell.name} />
                    <span className="spell-keycap-badge">D</span>
                  </div>
                  <span className="spell-keycap-name">{dSpell.name}</span>
                </div>

                <button
                  type="button"
                  className="spell-swap-btn"
                  onClick={() => set('flashSlot', flashOnF ? 'D' : 'F')}
                  title="Zamień miejscami klawisze D i F"
                >
                  <ArrowLeftRight size={15} />
                  <span>Zamień D ⇄ F</span>
                </button>

                <div className="spell-keycap-card">
                  <div className="spell-keycap-img-wrap">
                    <img src={fSpell.img} alt={fSpell.name} />
                    <span className="spell-keycap-badge">F</span>
                  </div>
                  <span className="spell-keycap-name">{fSpell.name}</span>
                </div>
              </div>
            );
          })()}

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
            <span style={{ fontSize: 11.5, color: 'var(--text-3)' }}>Drugi czar:</span>
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
              {[
                ['snowball_clarity', 'Śnieżka / Mana'],
                ['snowball_only', 'Zawsze Śnieżka'],
                ['clarity_only', 'Zawsze Mana']
              ].map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`pill-btn ${(settings.secondarySpellMode || 'snowball_clarity') === val ? 'active' : ''}`}
                  style={{ padding: '4px 10px', fontSize: 11 }}
                  onClick={() => set('secondarySpellMode', val)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT: TACTILE INTERACTIVE FEATURE TILES (ZERO BORING TEXT WALL!) */}
        <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
          <span className="section-title">
            <ShieldCheck size={14} color="var(--cyan)" /> Moduły i Automatyzacja
          </span>

          <div className="feature-tiles-grid">
            {[
              {
                key: 'autoAcceptMatch',
                title: 'Auto-Akceptuj',
                sub: 'Na własną odpowiedzialność',
                icon: Zap,
                on: Boolean(settings.autoAcceptMatch),
                toggle: () =>
                  onToggleRiskAutomation
                    ? onToggleRiskAutomation('autoAcceptMatch', !settings.autoAcceptMatch)
                    : set('autoAcceptMatch', !settings.autoAcceptMatch)
              },
              {
                key: 'autoPickFavorites',
                title: 'Auto-Pick',
                sub: 'Na własną odpowiedzialność',
                icon: Star,
                on: Boolean(settings.autoPickFavorites),
                toggle: () =>
                  onToggleRiskAutomation
                    ? onToggleRiskAutomation('autoPickFavorites', !settings.autoPickFavorites)
                    : set('autoPickFavorites', !settings.autoPickFavorites)
              },
              {
                key: 'autoRecordCards',
                title: 'Auto-zapis kart',
                sub: 'Śledzi wybrane Augmenty',
                icon: Sparkles,
                on: settings.autoRecordCards !== false,
                toggle: () => set('autoRecordCards', settings.autoRecordCards === false)
              },
              {
                key: 'autoExportItemSet',
                title: 'Zestawy w sklepie',
                sub: 'Eksport buildów do LoL',
                icon: Package,
                on: Boolean(settings.autoExportItemSet),
                toggle: () => set('autoExportItemSet', !settings.autoExportItemSet)
              },
              {
                key: 'enableNotifications',
                title: 'Powiadomienia',
                sub: 'Bannery zamiast skakania kart',
                icon: Bell,
                on: settings.enableNotifications !== false,
                toggle: () => set('enableNotifications', settings.enableNotifications === false)
              },
              {
                key: 'showHealthRelicTimer',
                title: 'Timery leczenia',
                sub: '4 punkty na minimapie',
                icon: Monitor,
                on: settings.showHealthRelicTimer !== false,
                toggle: () => set('showHealthRelicTimer', settings.showHealthRelicTimer === false)
              }
            ].map((ft) => {
              const IconC = ft.icon;
              return (
                <button
                  key={ft.key}
                  type="button"
                  className={`feature-tile-btn ${ft.on ? 'on' : ''}`}
                  onClick={ft.toggle}
                >
                  <div className="feature-tile-top">
                    <span className="feature-tile-ico">
                      <IconC size={14} />
                    </span>
                    <span className={`feature-tile-dot ${ft.on ? 'on' : ''}`} />
                  </div>
                  <div className="feature-tile-title">{ft.title}</div>
                  <div className="feature-tile-sub">{ft.sub}</div>
                </button>
              );
            })}
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
              paddingTop: 10,
              borderTop: '1px solid var(--border-1)'
            }}
          >
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-1)' }}>
                Auto-Honorka po meczu
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-3)' }}>
                Automatycznie honoruje znajomych z party lub MVP drużyny (na własną odpowiedzialność)
              </div>
            </div>
            <select
              className="clean-select"
              style={{ minWidth: 190 }}
              value={settings.autoHonorMode || 'off'}
              onChange={(e) => {
                const nextMode = e.target.value;
                if (nextMode !== 'off' && !settings.riskAutomationAccepted && onToggleRiskAutomation) {
                  onToggleRiskAutomation('autoHonorMode', nextMode);
                } else {
                  set('autoHonorMode', nextMode);
                }
              }}
            >
              <option value="off">Wyłączona (ręcznie)</option>
              <option value="friends_then_mvp">Znajomi → potem MVP</option>
              <option value="friends_only">Tylko znajomi z lobby</option>
              <option value="mvp_only">MVP drużyny (najlepsze KDA)</option>
            </select>
          </div>
        </div>
      </div>
      )}

      {/* 4A-BIS. OPT-IN ANONYMOUS COMMUNITY META STATS (SUPABASE) */}
      {showCat('integrations') && (
      <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 750, color: 'var(--text-1)' }}>
              Statystyki Społeczności (Pickrate kart, Winrate, Itemy · Supabase)
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 2 }}>
              Dobrowolna zgoda (opt-in): po meczu wysyła wyłącznie anonimowe liczniki (patch, bohater, W/L, KDA, itemy, karty) i pobiera żywe winrate społeczności.
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="btn btn-xs"
              disabled={metaSyncing}
              onClick={handleSyncCommunityMeta}
            >
              <RefreshCw size={11} className={metaSyncing ? 'spin-ico' : ''} />
              {metaSyncing ? 'Pobieranie...' : 'Odśwież meta'}
            </button>
            <button
              type="button"
              className={`vodka-switch ${settings.communityStatsConsent ? 'on' : ''}`}
              onClick={() => set('communityStatsConsent', !settings.communityStatsConsent)}
              aria-label="Zgoda na anonimowe statystyki społeczności"
            >
              <span className="vodka-switch-knob" />
            </button>
          </div>
        </div>
        {metaSummary && (
          <div style={{ fontSize: 11.5, color: metaSummary.ok ? 'var(--mint)' : 'var(--text-3)' }}>
            {metaSummary.message}
          </div>
        )}
      </div>
      )}

      {/* 4B. DISCORD ACCOUNT (OAUTH2) & LIVE RICH PRESENCE PREVIEW */}
      {showCat('integrations') && (
      <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <MessageSquare size={15} color="#818cf8" />
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 13.5, fontWeight: 700 }}>
                  Discord · Status Aktywności (ARAM: Mayhem)
                </span>
                <span
                  className="party-region-pill"
                  style={{
                    color: discordStatus?.connected ? '#34d399' : 'var(--text-3)',
                    borderColor: discordStatus?.connected ? 'rgba(52,211,153,0.4)' : undefined
                  }}
                >
                  {settings.discordRpcEnabled
                    ? discordStatus?.connected
                      ? 'Połączono z Discord'
                      : 'Oczekuje na Discord'
                    : 'Wyłączone'}
                </span>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 2 }}>
                Wyświetla znajomym na Discordzie aktualną fazę gry (Lobby / Mecz), bohatera, czas i statystyki KDA.
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {settings.discordUser ? (
              <div className="discord-user-chip">
                <img src={settings.discordUser.avatarUrl} alt="" />
                <span>{settings.discordUser.globalName || settings.discordUser.username}</span>
                {onDiscordLogout && (
                  <button
                    type="button"
                    className="icon-btn-sm"
                    onClick={onDiscordLogout}
                    title="Wyloguj z Discorda"
                  >
                    <LogOut size={11} />
                  </button>
                )}
              </div>
            ) : (
              onDiscordLogin && (
                <button
                  type="button"
                  className="btn btn-xs discord-login-btn"
                  disabled={discordLoggingIn}
                  onClick={onDiscordLogin}
                >
                  <LogIn size={12} />
                  {discordLoggingIn ? 'Otwieranie Discord...' : 'Zaloguj przez Discord'}
                </button>
              )
            )}
            <button
              type="button"
              onClick={() => applyDiscordRpc({ discordRpcEnabled: !settings.discordRpcEnabled })}
              className={`vodka-switch ${settings.discordRpcEnabled ? 'on' : ''}`}
            >
              <span className="vodka-switch-knob" />
            </button>
          </div>
        </div>

        <div className="discord-rpc-studio-grid">
          {/* LIVE MINIATURE DISCORD ACTIVITY CARD PREVIEW */}
          <div className={`discord-rpc-preview ${settings.discordRpcEnabled ? '' : 'dimmed'}`}>
            <div className="discord-rpc-preview-head">PODGLĄD AKTYWNOŚCI NA DISCORDZIE</div>
            <div className="discord-rpc-preview-body">
              <div className="discord-rpc-logo-tile">
                {settings.discordShowChampion !== false ? (
                  <>
                    <img
                      src={getChampionIconUrl('Malphite')}
                      alt="Malphite"
                      style={{ width: 54, height: 54, borderRadius: 10, objectFit: 'cover', display: 'block' }}
                    />
                    <span className="discord-rpc-small-badge" title="ChaosHub">
                      <BrandLogo size={14} />
                    </span>
                  </>
                ) : (
                  <BrandLogo size={38} />
                )}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text-1)' }}>ChaosHub</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-2)', marginTop: 1 }}>
                  {settings.discordShowChampion !== false
                    ? 'ARAM: Mayhem · Malphite'
                    : 'ARAM: Mayhem · W meczu'}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 1 }}>
                  {settings.discordShowKda !== false ? 'KDA 7/2/16' : 'W trakcie rozgrywki'}
                </div>
                <div style={{ fontSize: 10.5, color: 'var(--mint)', marginTop: 3, fontWeight: 600 }}>
                  11:42 upłynęło
                </div>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, justifyContent: 'center' }}>
            <ToggleRow
              title="Pokazuj nazwę bohatera"
              desc="Np. ARAM: Mayhem · Malphite"
              checked={settings.discordShowChampion !== false}
              onChange={(v) => applyDiscordRpc({ discordShowChampion: v })}
            />
            <ToggleRow
              title="Pokazuj statystyki KDA i czas"
              desc="Np. KDA 7/2/16 + licznik minut meczu"
              checked={settings.discordShowKda !== false}
              onChange={(v) => applyDiscordRpc({ discordShowKda: v })}
            />
          </div>
        </div>
      </div>
      )}

      {/* 5. SHORTCUTS + COLLAPSIBLE ADVANCED PANEL */}
      {showCat('automation') && (
      <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span className="section-title">
              <Keyboard size={14} /> Skróty
            </span>
            {[
              ['Alt+M', 'HUD'],
              ['Alt+T', 'Taktyka'],
              ['Alt+A', 'Wczytaj karty'],
              ['Alt+S', 'Skan kart'],
              ['Alt+B', 'Build'],
              ['Ctrl+K', 'Postać']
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
            <button
              type="button"
              className="btn btn-xs"
              onClick={() => setShowAdvanced((v) => !v)}
            >
              {showAdvanced ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              Zaawansowane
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
              {/* PRECISION CALIBRATION & HUD TOGGLES */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="setting-group-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Crosshair size={12} /> Kalibracja i detale HUD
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
                      <strong>{(settings.skillSlotCenterXPct ?? 46.18).toFixed(1)}%</strong>
                    </div>
                    <input
                      type="range"
                      min={36}
                      max={56}
                      step={0.15}
                      value={settings.skillSlotCenterXPct ?? 46.18}
                      onChange={(e) => set('skillSlotCenterXPct', Number(e.target.value))}
                      className="clean-slider"
                    />
                  </div>
                  <div>
                    <div className="slider-label-row">
                      <span>QWER Pozycja Y</span>
                      <strong>{(settings.skillSlotBottomPct ?? 5.26).toFixed(1)}%</strong>
                    </div>
                    <input
                      type="range"
                      min={1.5}
                      max={14}
                      step={0.15}
                      value={settings.skillSlotBottomPct ?? 5.26}
                      onChange={(e) => set('skillSlotBottomPct', Number(e.target.value))}
                      className="clean-slider"
                    />
                  </div>
                </div>

                <ToggleRow
                  title="Uczenie na podstawie Twoich meczów"
                  checked={settings.enablePersonalLearning !== false}
                  onChange={(v) => set('enablePersonalLearning', v)}
                />
                <ToggleRow
                  title="Dźwięki rzadkich wydarzeń"
                  desc="Ulubiona postać w lobby, najlepsza karta (S+ / ★) lub znaleziony mecz"
                  checked={settings.soundEffects !== false}
                  onChange={(v) => set('soundEffects', v)}
                />
                <ToggleRow
                  title="Auto-przełączanie na zakładkę GRA (zamiast powiadomień)"
                  checked={Boolean(settings.autoSwitchToGameTab)}
                  onChange={(v) => set('autoSwitchToGameTab', v)}
                />
                <ToggleRow
                  title="Postęp poziomu (%) do Poz. 7 / 11 / 15"
                  checked={settings.showLevelProgressHud !== false}
                  onChange={(v) => set('showLevelProgressHud', v)}
                />
                <ToggleRow
                  title="Przepuszczaj prawy klik przez nakładkę (PPM)"
                  checked={settings.blockRightClick !== false}
                  onChange={(v) => set('blockRightClick', v)}
                />
                <ToggleRow
                  title="Animacje interfejsu"
                  checked={settings.enableUiAnimations !== false}
                  onChange={(v) => set('enableUiAnimations', v)}
                />
              </div>

              {/* OCR DIAGNOSTICS, PERFORMANCE, BACKUP & RESET */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div>
                  <div className="setting-group-label">Wydajność, Itemy i OCR</div>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                    {[
                      ['eco_30', 'FPS: 30 Eco'],
                      ['ultra_eco', 'FPS: Brak'],
                      ['smooth_60', 'FPS: 60']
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
                  <div className="setting-group-label">Kiedy pokazywać QWER</div>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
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
                    <span style={{ fontSize: 12, fontWeight: 700 }}>Ścieżka League of Legends</span>
                    <span style={{ fontSize: 10.5, color: 'var(--text-3)' }}>
                      {(() => {
                        const pi = getPatchMismatchInfo(clientPatch);
                        return pi.clientShort
                          ? `Baza: ${pi.dataPatch} · LoL: ${pi.clientShort}`
                          : `Patch ${pi.dataPatch}`;
                      })()}
                    </span>
                  </div>
                  <input
                    type="text"
                    className="search-input"
                    style={{ paddingLeft: 10, fontSize: 11.5 }}
                    placeholder="Auto — np. E:\Riot\Riot Games\League of Legends"
                    value={settings.lolInstallPath || ''}
                    onChange={(e) => set('lolInstallPath', e.target.value)}
                  />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, paddingTop: 6, borderTop: '1px solid var(--border-1)' }}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="btn btn-xs" onClick={handleExportBackup}>
                      <Download size={11} /> Kopia (.json)
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs"
                      onClick={() => importInputRef.current?.click()}
                    >
                      <Upload size={11} /> Importuj
                    </button>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 11, color: 'var(--text-3)' }}>
                      ★ {favoritesCount} {itemSetStatus?.ok ? '· Zestawy ✓' : ''}
                    </span>
                    <button type="button" className="btn btn-xs btn-danger" onClick={onResetSettings}>
                      <RotateCcw size={11} /> Resetuj
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
      )}

      {/* 6. HIDDEN DEVELOPER SETTINGS (ONLY VISIBLE WHEN UNLOCKED VIA 5× CLICK ON VERSION PILL!) */}
      {settings.developerMode && (
        <div
          className="card-surface"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 11,
            borderColor: 'rgba(251, 191, 36, 0.35)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <span className="section-title" style={{ color: '#fbbf24' }}>
              <Terminal size={14} /> Ustawienia Dewelopera (Ukryte · Beta)
            </span>
            <button
              type="button"
              className="btn btn-xs btn-danger"
              onClick={() => {
                set('developerMode', false);
                onToast && onToast('Wyłączono Tryb Dewelopera (ukryto opcje beta i podglądy)');
              }}
            >
              Wyłącz Tryb Dewelopera
            </button>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-3)' }}>
            Aktywny tryb dewelopera włącza przyciski <strong>Podgląd meczu</strong>,{' '}
            <strong>Podgląd Honoru</strong> (w poczekalni GRA), <strong>Podgląd Demo 5v5</strong> (w Skautingu) oraz diagnostykę OCR. Zwykli użytkownicy nie widzą tych funkcji.
          </div>

          <div className="ocr-diag-box">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 700 }}>Diagnostyka skanera OCR (Beta)</span>
              <button
                type="button"
                className="btn btn-xs btn-cyan"
                disabled={ocrTesting}
                onClick={handleTestOcr}
              >
                <ScanLine size={12} /> {ocrTesting ? 'Skanowanie...' : 'Testuj OCR'}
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
        </div>
      )}

      {/* 7. OFFICIAL RIOT GAMES LEGAL JIBBER JABBER */}
      <div className="card-surface" style={{ padding: '12px 16px' }}>
        <div style={{ fontSize: 10.5, color: 'var(--text-3)', lineHeight: 1.5 }}>
          ChaosHub isn&apos;t endorsed by Riot Games and doesn&apos;t reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
        </div>
      </div>

      {/* SLEEK NATIVE IN-APP UPDATE PROGRESS MODAL (REPLACES BLACK POWERSHELL WINDOW!) */}
      {installingUpdate && updateProgress && (
        <div className="champ-modal-backdrop" style={{ zIndex: 9999 }}>
          <div className="update-progress-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
              <BrandLogo size={34} />
              <div>
                <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-1)' }}>
                  Aktualizacja ChaosHub {updateInfo?.latestVersion ? `v${updateInfo.latestVersion}` : ''}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 1 }}>
                  Automatyczna weryfikacja SHA-256 i cichy restart w tle
                </div>
              </div>
            </div>

            <div className="update-progress-track">
              <div
                className="update-progress-fill"
                style={{ width: `${Math.max(4, Math.min(100, Number(updateProgress.pct || 0)))}%` }}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12 }}>
              <span style={{ color: 'var(--text-2)' }}>{updateProgress.message}</span>
              <span style={{ fontWeight: 800, color: 'var(--cyan)', fontVariantNumeric: 'tabular-nums' }}>
                {updateProgress.pct || 0}%
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default React.memo(SettingsTab);
