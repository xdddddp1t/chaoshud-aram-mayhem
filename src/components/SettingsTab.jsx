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
      const tickMatch = rest.match(/^(`+)/);
      const tickCount = tickMatch ? tickMatch[1].length : 1;
      const delim = '`'.repeat(tickCount);
      let searchFrom = tickCount;
      let end = -1;
      while (searchFrom < rest.length) {
        const idx = rest.indexOf(delim, searchFrom);
        if (idx === -1) break;
        const prevIsTick = idx > tickCount && rest[idx - 1] === '`';
        const nextIsTick = rest[idx + tickCount] === '`';
        if (!prevIsTick && !nextIsTick) {
          end = idx;
          break;
        }
        searchFrom = idx + 1;
      }
      if (end > tickCount) {
        let codeBody = rest.slice(tickCount, end);
        if (
          codeBody.length >= 2 &&
          codeBody.startsWith(' ') &&
          codeBody.endsWith(' ') &&
          codeBody.trim().length > 0
        ) {
          codeBody = codeBody.slice(1, -1);
        }
        parts.push(
          <code key={nextKey()} className="updater-md-code">
            {codeBody}
          </code>
        );
        i += end + tickCount;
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
          <div key={`t-${start}`} className="updater-md-table-wrap">
            <table className="updater-md-table">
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
          </div>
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
  previewActive,
  requestedCategory = null
}) {
  const importInputRef = useRef(null);
  const [ocrDiag, setOcrDiag] = useState(null);
  const [ocrTesting, setOcrTesting] = useState(false);
  const [updateInfo, setUpdateInfo] = useState(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [updateProgress, setUpdateProgress] = useState(null);
  const [discordStatus, setDiscordStatus] = useState(null);
  const [metaSyncing, setMetaSyncing] = useState(false);
  const [metaSummary, setMetaSummary] = useState(null);
  const [activeCat, setActiveCat] = useState('appearance');
  const [lastHonorMode, setLastHonorMode] = useState(
    settings.autoHonorMode && settings.autoHonorMode !== 'off'
      ? settings.autoHonorMode
      : 'friends_then_mvp'
  );
  const showCat = (id) => activeCat === id;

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

  useEffect(() => {
    if (requestedCategory?.cat) {
      setActiveCat(requestedCategory.cat);
    }
  }, [requestedCategory]);

  const navItems = [
    ['appearance', 'Wygląd', Palette],
    ['hud', 'Nakładka HUD', Monitor],
    ['automation', 'Automatyzacja', Zap],
    ['integrations', 'Discord & Dane', MessageSquare],
    ['advanced', 'Zaawansowane', Sliders],
    ['updates', 'Aktualizacje', RefreshCw],
    ...(settings.developerMode ? [['developer', 'Deweloper', Terminal]] : [])
  ];

  const honorEnabled = (settings.autoHonorMode || 'off') !== 'off';
  const curHonorMode = honorEnabled ? settings.autoHonorMode : lastHonorMode;

  return (
    <div className="tab-view-enter settings-shell-v2">
      {/* LEFT CATEGORY SIDEBAR (~180PX) */}
      <aside className="settings-sidebar card-surface" role="tablist" aria-label="Kategorie ustawień">
        {navItems.map(([id, label, IconComp]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeCat === id}
            className={`settings-side-btn ${activeCat === id ? 'active' : ''}`}
            onClick={() => setActiveCat(id)}
          >
            <IconComp size={15} />
            <span>{label}</span>
          </button>
        ))}
      </aside>

      {/* RIGHT CONTENT PANE */}
      <div className="settings-content-col">
      {/* 1. COMPACT 1-LINE GITHUB AUTO-UPDATER */}
      {showCat('updates') && (
      <div className="card-surface updater-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="updater-one-line">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0, flexWrap: 'wrap' }}>
            <div className="updater-icon-badge" style={{ width: 30, height: 30 }}>
              {updateInfo?.updateAvailable ? (
                <ArrowDownToLine size={15} />
              ) : updateInfo?.ok ? (
                <CheckCircle2 size={15} />
              ) : (
                <RefreshCw size={15} />
              )}
            </div>
            <span style={{ fontSize: 13.5, fontWeight: 750 }}>ChaosHub</span>
            <span className="party-region-pill">v{updateInfo?.currentVersion || APP_VERSION}</span>
            {updateInfo?.updateAvailable ? (
              <span className="updater-new-pill">Nowa: v{updateInfo.latestVersion}</span>
            ) : updateInfo?.message ? (
              <span style={{ fontSize: 12, color: 'var(--text-3)' }}>{updateInfo.message}</span>
            ) : null}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
            <button
              type="button"
              className="btn btn-xs"
              disabled={checkingUpdate || installingUpdate}
              onClick={handleCheckUpdate}
            >
              <RefreshCw size={12} className={checkingUpdate ? 'spin-ico' : ''} />
              {checkingUpdate ? 'Sprawdzam...' : 'Sprawdź'}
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
                  ? 'Pobieram...'
                  : isMatchBusy
                  ? 'Po meczu'
                  : `Zainstaluj v${updateInfo.latestVersion}`}
              </button>
            )}
            {updateInfo?.updateAvailable && !updateInfo?.hasVerifiedChecksum && updateInfo?.releaseUrl && (
              <button
                type="button"
                onClick={() => rustBridge.openExternalUrl(updateInfo.releaseUrl)}
                className="btn btn-xs btn-cyan"
              >
                GitHub ↗
              </button>
            )}
          </div>
        </div>

        {updateInfo?.updateAvailable && (
          <div className="updater-notes-box">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
              <span style={{ fontSize: 12.5, fontWeight: 750, color: 'var(--text-1)' }}>
                Zmiany w v{updateInfo.latestVersion}
                {updateInfo.assetSizeBytes
                  ? ` · ${(updateInfo.assetSizeBytes / (1024 * 1024)).toFixed(1)} MB`
                  : ''}
              </span>
              <span style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4, color: updateInfo.hasVerifiedChecksum ? 'var(--mint)' : '#fbbf24' }}>
                {updateInfo.hasVerifiedChecksum ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
                {updateInfo.hasVerifiedChecksum ? 'SHA-256 OK' : 'Brak SHA-256'}
              </span>
            </div>
            <ReleaseNotesView markdown={updateInfo.releaseNotes} />
          </div>
        )}
      </div>
      )}

      {/* 2. WYGLĄD — 4 CURATED THEMES + 1-ROW ACCENT SWATCHES + WINDOW SIZE */}
      {showCat('appearance') && (
      <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="section-head" style={{ marginBottom: 0 }}>
          <span className="section-title">
            <Palette size={15} color="var(--cyan)" /> Wygląd aplikacji
          </span>
          <button
            type="button"
            className="btn btn-xs"
            onClick={() =>
              onUpdateSettings({
                ...settings,
                surfacePreset: 'elevated_slate',
                surfaceStyle: 'obsidian_glow',
                accentTheme: 'champion',
                toneBrightness: 100,
                toneContrast: 100
              })
            }
          >
            <RotateCcw size={12} /> Domyślne
          </button>
        </div>

        {/* 4 CURATED HIGH-CONTRAST THEMES */}
        <div>
          <div className="setting-group-label" style={{ marginBottom: 8 }}>Motyw</div>
          <div className="theme-preset-grid theme-grid-4">
            {SURFACE_PRESETS.filter((pr) => pr.id !== 'custom').map((pr) => {
              const active = (settings.surfacePreset || 'elevated_slate') === pr.id;
              return (
                <button
                  key={pr.id}
                  type="button"
                  className={`theme-preset-btn ${active ? 'active' : ''}`}
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      surfacePreset: pr.id,
                      surfaceStyle: 'obsidian_glow',
                      toneBrightness: 100,
                      toneContrast: 100
                    })
                  }
                >
                  <div className="theme-preset-swatch" style={{ background: pr.canvas }}>
                    <span style={{ flex: 1, height: 16, borderRadius: 4, background: pr.card, border: '1px solid rgba(255,255,255,0.12)' }} />
                    <span style={{ width: 12, height: 12, borderRadius: '50%', background: 'var(--cyan)' }} />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 700 }}>{pr.name.replace(' (Domyślny)', '')}</span>
                    {active && <Check size={13} color="var(--cyan)" />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 1-ROW ACCENT SWATCHES (NO CPU-HEAVY ARGB) */}
        <div className="settings-inline-row">
          <span className="setting-group-label" style={{ marginBottom: 0 }}>Akcent</span>
          <div className="accent-swatch-row">
            {ACCENT_PRESETS.filter((p) => p.id !== 'argb').map((preset) => {
              const active = (settings.accentTheme || 'champion') === preset.id;
              const swatchHex =
                preset.id === 'custom'
                  ? settings.customAccentHex || '#10b981'
                  : preset.hex;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`pill-btn accent-swatch-pill ${active ? 'active' : ''}`}
                  title={preset.label}
                  onClick={() => set('accentTheme', preset.id)}
                >
                  <span
                    className={`accent-swatch-dot ${preset.id === 'champion' ? 'auto' : ''}`}
                    style={swatchHex ? { background: swatchHex } : undefined}
                  />
                  <span>{preset.id === 'champion' ? 'Auto' : preset.label.split(' ')[0]}</span>
                </button>
              );
            })}
            {(settings.accentTheme || 'champion') === 'custom' && (
              <label className="custom-color-picker-chip" title="Własny kolor HEX">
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

        {/* WINDOW SIZE */}
        <div className="settings-inline-row">
          <span className="setting-group-label" style={{ marginBottom: 0 }}>Rozmiar okna</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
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
            {onOpenOnboarding && (
              <button type="button" className="btn btn-xs" onClick={onOpenOnboarding}>
                <Sparkles size={12} /> Kreator
              </button>
            )}
          </div>
        </div>
      </div>
      )}

      {/* 3. COMPACT LIVE HUD MONITOR STUDIO */}
      {showCat('hud') && (
      <div className="card-surface hud-studio-card">
        <div className="section-head" style={{ marginBottom: 0 }}>
          <span className="section-title">
            <Monitor size={15} color="var(--cyan)" /> Nakładka HUD
          </span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {onAutoCalibrateSkillHud && (
              <button type="button" className="btn btn-xs" onClick={onAutoCalibrateSkillHud}>
                <Crosshair size={12} />
                {lolHudInfo?.found
                  ? `Dopasuj (${lolHudInfo.globalScalePct}%)`
                  : 'Dopasuj do LoL'}
              </button>
            )}
            {(settings.developerMode || previewActive) && (
              <button
                type="button"
                className={`btn btn-xs ${previewActive ? 'btn-cyan' : ''}`}
                onClick={onTogglePreview}
              >
                <Monitor size={12} />
                {previewActive ? 'Zamknij podgląd na ekranie' : 'Podgląd na pulpicie'}
              </button>
            )}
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

      {/* 4. AUTOMATYZACJA — COMPACT 1-ROW AUTO-SPELLS + INDEPENDENT AUTO-HONOR + TILES */}
      {showCat('automation') && (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* 4A. AUTO-CZARY IN ONE SLEEK ROW (~58PX) */}
        <div className="card-surface auto-spells-row-v2">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              onClick={() => set('autoSetLobbySpells', settings.autoSetLobbySpells === false)}
              className={`vodka-switch ${settings.autoSetLobbySpells !== false ? 'on' : ''}`}
              aria-label="Przełącz Auto-Czary"
            >
              <span className="vodka-switch-knob" />
            </button>
            <span style={{ fontSize: 13, fontWeight: 750, color: 'var(--text-1)', whiteSpace: 'nowrap' }}>
              Auto-Czary
            </span>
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
            const dImg = flashOnF ? secImg : flashImg;
            const fImg = flashOnF ? flashImg : secImg;
            return (
              <div className={`auto-spells-inline-keys ${settings.autoSetLobbySpells === false ? 'dimmed' : ''}`}>
                <span className="auto-spell-mini" title="Klawisz D">
                  <img src={dImg} alt="D" />
                  <kbd>D</kbd>
                </span>
                <button
                  type="button"
                  className="btn btn-xs"
                  style={{ height: 28, padding: '0 8px' }}
                  onClick={() => set('flashSlot', flashOnF ? 'D' : 'F')}
                  title="Zamień D ⇄ F"
                >
                  <ArrowLeftRight size={13} />
                </button>
                <span className="auto-spell-mini" title="Klawisz F">
                  <img src={fImg} alt="F" />
                  <kbd>F</kbd>
                </span>
              </div>
            );
          })()}

          <div className={`auto-spells-mode-group ${settings.autoSetLobbySpells === false ? 'dimmed' : ''}`}>
            {[
              ['snowball_clarity', 'Auto'],
              ['snowball_only', 'Śnieżka'],
              ['clarity_only', 'Mana']
            ].map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`pill-btn ${(settings.secondarySpellMode || 'snowball_clarity') === val ? 'active' : ''}`}
                style={{ padding: '4px 10px', fontSize: 12 }}
                onClick={() => set('secondarySpellMode', val)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* 4B. FEATURE TILES GRID (SAFE MODULES — RISK AUTOMATIONS LIVE IN ZAAWANSOWANE!) */}
        <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span className="section-title">
            <ShieldCheck size={14} color="var(--cyan)" /> Moduły
          </span>

          <div className="feature-tiles-grid">
            {[
              {
                key: 'autoRecordCards',
                title: 'Auto-zapis kart',
                sub: 'Wybrane Augmenty',
                icon: Sparkles,
                on: settings.autoRecordCards !== false,
                toggle: () => set('autoRecordCards', settings.autoRecordCards === false)
              },
              {
                key: 'autoExportItemSet',
                title: 'Zestawy w sklepie',
                sub: 'Eksport do LoL',
                icon: Package,
                on: Boolean(settings.autoExportItemSet),
                toggle: () => set('autoExportItemSet', !settings.autoExportItemSet)
              },
              {
                key: 'enableNotifications',
                title: 'Powiadomienia',
                sub: 'Bannery faz meczu',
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

      {/* 4C. LOL ITEM SETS EXPORT & DATA SYNC (IN DISCORD & DANE) */}
      {showCat('integrations') && (
      <div className="card-surface" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontSize: 13.5, fontWeight: 750, color: 'var(--text-1)', display: 'flex', alignItems: 'center', gap: 7 }}>
            <Package size={14} color="var(--cyan)" /> Zestawy przedmiotów w sklepie LoL
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 2 }}>
            Zapisuje rekomendowane buildy ARAM: Mayhem bezpośrednio do folderu klienta League of Legends.
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {itemSetStatus?.ok && (
            <span className="party-region-pill" style={{ color: '#34d399', borderColor: 'rgba(52,211,153,0.4)' }}>
              Zestawy ✓
            </span>
          )}
          <button type="button" className="btn btn-xs btn-cyan" onClick={onForceExportItemSet}>
            <Download size={12} /> Eksportuj ZESTAWY LoL
          </button>
        </div>
      </div>
      )}

      {/* 5A. KEYBOARD SHORTCUTS (IN AUTOMATION) */}
      {showCat('automation') && (
      <div className="card-surface" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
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
        <button
          type="button"
          className="btn btn-xs"
          onClick={() => setActiveCat('advanced')}
        >
          <Sliders size={12} /> Zaawansowane →
        </button>
      </div>
      )}

      {/* 5B. DEDICATED ZAAWANSOWANE TAB (AUTO-PICK, AUTO-ACCEPT, AUTO-HONOR + CALIBRATION + 3 SEPARATE PERF ROWS) */}
      {showCat('advanced') && (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <input
          ref={importInputRef}
          type="file"
          accept="application/json"
          style={{ display: 'none' }}
          onChange={handleImportFile}
        />

        {/* RISK AUTOMATIONS GROUPED TOGETHER: AUTO-ACCEPT, AUTO-PICK, AUTO-HONOR */}
        <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <span className="section-title">
              <Zap size={14} color="#fbbf24" /> Automatyzacja klienta (na własną odpowiedzialność)
            </span>
            <span style={{ fontSize: 11, color: 'var(--text-3)' }}>
              Opcje wymagają jednorazowego potwierdzenia
            </span>
          </div>

          <ToggleRow
            title="Auto-Akceptuj mecz"
            desc="Automatycznie akceptuje znalezioną kolejkę ARAM: Mayhem."
            checked={Boolean(settings.autoAcceptMatch)}
            onChange={() =>
              onToggleRiskAutomation
                ? onToggleRiskAutomation('autoAcceptMatch', !settings.autoAcceptMatch)
                : set('autoAcceptMatch', !settings.autoAcceptMatch)
            }
          />
          <ToggleRow
            title="Auto-Pick ulubionych bohaterów"
            desc="Automatycznie wybiera lub podmienia z ławki bohatera oznaczonego gwiazdką (tylko kolejka 2400)."
            checked={Boolean(settings.autoPickFavorites)}
            onChange={() =>
              onToggleRiskAutomation
                ? onToggleRiskAutomation('autoPickFavorites', !settings.autoPickFavorites)
                : set('autoPickFavorites', !settings.autoPickFavorites)
            }
          />

          <div className="auto-honor-row-v2" style={{ padding: '8px 0 2px', borderTop: '1px solid var(--border-1)', minHeight: 42 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button
                type="button"
                className={`vodka-switch ${honorEnabled ? 'on' : ''}`}
                aria-label="Przełącz Auto-Honorkę"
                onClick={() => {
                  if (honorEnabled) {
                    set('autoHonorMode', 'off');
                  } else {
                    const targetMode = curHonorMode || 'friends_then_mvp';
                    if (!settings.riskAutomationAccepted && onToggleRiskAutomation) {
                      onToggleRiskAutomation('autoHonorMode', targetMode);
                    } else {
                      set('autoHonorMode', targetMode);
                    }
                  }
                }}
              >
                <span className="vodka-switch-knob" />
              </button>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-1)', whiteSpace: 'nowrap' }}>
                Auto-Honorka
              </span>
            </div>

            <div className={`auto-spells-mode-group ${!honorEnabled ? 'dimmed' : ''}`}>
              {[
                ['friends_then_mvp', 'Znajomi → MVP'],
                ['friends_only', 'Tylko Znajomi'],
                ['mvp_only', 'Tylko MVP']
              ].map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`pill-btn ${curHonorMode === val && honorEnabled ? 'active' : ''}`}
                  style={{ padding: '4px 10px', fontSize: 12 }}
                  onClick={() => {
                    setLastHonorMode(val);
                    if (!settings.riskAutomationAccepted && onToggleRiskAutomation) {
                      onToggleRiskAutomation('autoHonorMode', val);
                    } else {
                      set('autoHonorMode', val);
                    }
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ borderTop: '1px solid var(--border-1)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <ToggleRow
              title="Szybki powrót do lobby po meczu (Skip Honor + Play Again)"
              desc="Po zakończeniu meczu automatycznie pomija ekran honoru (po ewentualnej Auto-Honorce) i wraca do poczekalni (raz na mecz)."
              checked={Boolean(settings.fastReturnToLobby)}
              onChange={() =>
                onToggleRiskAutomation
                  ? onToggleRiskAutomation('fastReturnToLobby', !settings.fastReturnToLobby)
                  : set('fastReturnToLobby', !settings.fastReturnToLobby)
              }
            />
            <ToggleRow
              title={`Auto-Zapraszanie zaufanych znajomych (${(settings.trustedFriendPuuids || []).length})`}
              desc="Zaprasza dostępnych zaufanych znajomych (oznaczonych tarczą na liście Online) raz na sesję poczekalni."
              checked={Boolean(settings.autoInviteTrustedFriends)}
              onChange={() =>
                onToggleRiskAutomation
                  ? onToggleRiskAutomation('autoInviteTrustedFriends', !settings.autoInviteTrustedFriends)
                  : set('autoInviteTrustedFriends', !settings.autoInviteTrustedFriends)
              }
            />
            <ToggleRow
              title="Auto-Dołączanie do zaufanych znajomych"
              desc="Automatycznie akceptuje zaproszenia do pokoju od zaufanych znajomych (tylko poza kolejką i grą)."
              checked={Boolean(settings.autoJoinTrustedFriends)}
              onChange={() =>
                onToggleRiskAutomation
                  ? onToggleRiskAutomation('autoJoinTrustedFriends', !settings.autoJoinTrustedFriends)
                  : set('autoJoinTrustedFriends', !settings.autoJoinTrustedFriends)
              }
            />
          </div>
        </div>

        {/* PRECISION CALIBRATION & PERFORMANCE (3 SEPARATE ROWS) */}
        <div className="card-surface">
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
                    <strong>{(settings.skillSlotCenterXPct ?? 46.3).toFixed(1)}%</strong>
                  </div>
                  <input
                    type="range"
                    min={36}
                    max={56}
                    step={0.15}
                    value={settings.skillSlotCenterXPct ?? 46.3}
                    onChange={(e) => set('skillSlotCenterXPct', Number(e.target.value))}
                    className="clean-slider"
                  />
                </div>
                <div>
                  <div className="slider-label-row">
                    <span>QWER Pozycja Y</span>
                    <strong>{(settings.skillSlotBottomPct ?? 5.2).toFixed(1)}%</strong>
                  </div>
                  <input
                    type="range"
                    min={1.5}
                    max={14}
                    step={0.15}
                    value={settings.skillSlotBottomPct ?? 5.2}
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

            {/* 3 SEPARATE PERFORMANCE/HUD/OCR ROWS + PATH + BACKUP */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="setting-group-label">Wydajność, Itemy i OCR</div>

              <div className="adv-pill-row">
                <span className="adv-pill-row-label">FPS HUD</span>
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                  {[
                    ['eco_30', '30 Eco'],
                    ['ultra_eco', 'Brak'],
                    ['smooth_60', '60']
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
              </div>

              <div className="adv-pill-row">
                <span className="adv-pill-row-label">Itemy HUD</span>
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                  {[
                    ['hover', 'Hover'],
                    ['always', 'Zawsze'],
                    ['hidden', 'Ukryte']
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
                </div>
              </div>

              <div className="adv-pill-row">
                <span className="adv-pill-row-label">Tryb OCR</span>
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                  {[
                    ['eco', 'Eco'],
                    ['balanced', 'Balans'],
                    ['fast', 'Szybki']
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

              <div className="adv-pill-row">
                <span className="adv-pill-row-label">QWER HUD</span>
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
      </div>
      )}

      {/* 6. HIDDEN DEVELOPER SETTINGS (ONLY UNDER DEVELOPER CATEGORY) */}
      {settings.developerMode && showCat('developer') && (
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

      {/* 7. OFFICIAL RIOT GAMES LEGAL JIBBER JABBER (IN UPDATES TAB) */}
      {showCat('updates') && (
        <div className="card-surface" style={{ padding: '12px 16px' }}>
          <div style={{ fontSize: 12, color: 'var(--text-3)', lineHeight: 1.5 }}>
            ChaosHub isn&apos;t endorsed by Riot Games and doesn&apos;t reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
          </div>
        </div>
      )}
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
