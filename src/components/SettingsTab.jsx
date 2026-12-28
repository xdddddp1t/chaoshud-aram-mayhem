import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  Palette,
  Monitor,
  Zap,
  Sliders,
  RefreshCw,
  Terminal,
  RotateCcw,
  Check,
  Sparkles,
  ArrowLeftRight,
  Crosshair,
  EyeOff,
  ArrowDownToLine,
  CheckCircle2,
  AlertCircle,
  Download,
  Upload,
  LogIn,
  LogOut,
  ScanLine,
  Crown,
  X
} from 'lucide-react';
import { DEFAULT_SETTINGS } from '../data/defaultSettings';
import { ACCENT_PRESETS, SURFACE_PRESETS } from '../engine/themeAccents';
import { rustBridge } from '../bridge';
import { matchAugmentFromText } from '../engine/recommender';
import { getDdragonVersion } from '../utils/ddragon';
import { APP_VERSION } from '../utils/appVersion';
import { WINDOW_SIZE_PRESETS } from './OnboardingModal';
import BrandLogo from './BrandLogo';

export { DEFAULT_SETTINGS };

const MD_SAFE_HREF = /^(https?:\/\/|mailto:)/i;

function renderInlineMarkdown(text, keyPrefix = 'md') {
  const src = String(text ?? '');
  const parts = [];
  let i = 0;
  let k = 0;
  const nextKey = () => `${keyPrefix}-${k++}`;

  while (i < src.length) {
    const rest = src.slice(i);
    if (rest.startsWith('`')) {
      const m = rest.match(/^(`+)/);
      const n = m ? m[1].length : 1;
      const delim = '`'.repeat(n);
      let from = n;
      let end = -1;
      while (from < rest.length) {
        const idx = rest.indexOf(delim, from);
        if (idx === -1) break;
        if (!(idx > n && rest[idx - 1] === '`') && rest[idx + n] !== '`') {
          end = idx;
          break;
        }
        from = idx + 1;
      }
      if (end > n) {
        let body = rest.slice(n, end);
        if (body.length >= 2 && body.startsWith(' ') && body.endsWith(' ') && body.trim()) {
          body = body.slice(1, -1);
        }
        parts.push(
          <code key={nextKey()} className="updater-md-code">
            {body}
          </code>
        );
        i += end + n;
        continue;
      }
    }
    if (rest.startsWith('**')) {
      const end = src.indexOf('**', i + 2);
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
        <a key={kid} className="updater-md-link" href={link[2]} target="_blank" rel="noreferrer">
          {renderInlineMarkdown(link[1], kid)}
        </a>
      );
      i += link[0].length;
      continue;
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

function ReleaseNotesView({ markdown }) {
  const lines = String(markdown || 'Nowa wersja ChaosHub dostępna do pobrania.')
    .replace(/\r\n/g, '\n')
    .split('\n');
  const nodes = [];
  let i = 0;

  const splitRow = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  const isTable = (l) => {
    const t = l.trim();
    return t.startsWith('|') && t.includes('|', 1);
  };
  const isSep = (l) => splitRow(l).every((c) => /^:?-{3,}:?$/.test(c));

  while (i < lines.length) {
    const t = lines[i].trim();
    if (!t) {
      i++;
      continue;
    }
    const h = t.match(/^(#{1,5})\s+(.+)$/);
    if (h) {
      nodes.push(
        <div key={`h-${i}`} className={`updater-md-h${h[1].length}`}>
          {renderInlineMarkdown(h[2], `h-${i}`)}
        </div>
      );
      i++;
      continue;
    }
    if (isTable(t)) {
      const rows = [];
      const start = i;
      while (i < lines.length && isTable(lines[i])) {
        if (!isSep(lines[i])) rows.push(splitRow(lines[i]));
        i++;
      }
      if (rows.length > 0) {
        const [head, ...body] = rows;
        nodes.push(
          <div key={`t-${start}`} className="updater-md-table-wrap">
            <table className="updater-md-table">
              <thead>
                <tr>
                  {head.map((c, ci) => (
                    <th key={ci}>{renderInlineMarkdown(c, `th-${start}-${ci}`)}</th>
                  ))}
                </tr>
              </thead>
              {body.length > 0 && (
                <tbody>
                  {body.map((r, ri) => (
                    <tr key={ri}>
                      {r.map((c, ci) => (
                        <td key={ci}>{renderInlineMarkdown(c, `td-${start}-${ri}-${ci}`)}</td>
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
    if (/^[-*•]\s+/.test(t)) {
      nodes.push(
        <div key={`b-${i}`} className="updater-md-item bullet">
          <span className="updater-md-dot">•</span>
          <span>{renderInlineMarkdown(t.replace(/^[-*•]\s+/, ''), `b-${i}`)}</span>
        </div>
      );
      i++;
      continue;
    }
    nodes.push(
      <p key={`p-${i}`} className="updater-md-p">
        {renderInlineMarkdown(t, `p-${i}`)}
      </p>
    );
    i++;
  }
  return <div className="updater-notes-md">{nodes}</div>;
}

function SegControl({ value, options, onChange }) {
  return (
    <div className="v31-seg">
      {options.map(([id, label]) => (
        <button
          key={String(id)}
          type="button"
          className={`v31-seg-btn ${value === id ? 'active' : ''}`}
          onClick={() => onChange(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function SwitchBtn({ on, onToggle, label }) {
  return (
    <button
      type="button"
      className={`v31-switch ${on ? 'on' : ''}`}
      onClick={onToggle}
      aria-pressed={Boolean(on)}
      aria-label={label}
    >
      <span />
    </button>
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
  onTogglePreview,
  previewActive,
  requestedCategory = null
}) {
  const paneRef = useRef(null);
  const importRef = useRef(null);
  const [activeCat, setActiveCat] = useState('appearance');
  const [lastHonorMode, setLastHonorMode] = useState(
    settings.autoHonorMode && settings.autoHonorMode !== 'off'
      ? settings.autoHonorMode
      : 'friends_then_mvp'
  );
  const [updateInfo, setUpdateInfo] = useState(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [updateProgress, setUpdateProgress] = useState(null);
  const [discordStatus, setDiscordStatus] = useState(null);
  const [metaSyncing, setMetaSyncing] = useState(false);
  const [ocrDiag, setOcrDiag] = useState(null);
  const [ocrTesting, setOcrTesting] = useState(false);
  const [releaseHistory, setReleaseHistory] = useState([]);
  const [loadingReleases, setLoadingReleases] = useState(false);
  const [rollbackTarget, setRollbackTarget] = useState(null);
  const [lolFriendsList, setLolFriendsList] = useState([]);
  const [loadingFriendsList, setLoadingFriendsList] = useState(false);

  const loadFriendsForTrusted = useCallback(async () => {
    if (!rustBridge.isDesktop) return;
    setLoadingFriendsList(true);
    try {
      const list = await rustBridge.getOnlineFriends();
      if (Array.isArray(list)) setLolFriendsList(list);
    } catch (_) {
    } finally {
      setLoadingFriendsList(false);
    }
  }, []);

  useEffect(() => {
    if (activeCat === 'automation' && rustBridge.isDesktop && lolFriendsList.length === 0) {
      loadFriendsForTrusted();
    }
  }, [activeCat, lolFriendsList.length, loadFriendsForTrusted]);

  const toggleTrustedPuuid = (puuid, label) => {
    if (!puuid) return;
    const cur = Array.isArray(settings.trustedFriendPuuids) ? settings.trustedFriendPuuids : [];
    const curLabels = { ...(settings.trustedFriendLabels || {}) };
    const exists = cur.includes(puuid);
    const next = exists ? cur.filter((p) => p !== puuid) : [...cur, puuid];
    if (exists) {
      delete curLabels[puuid];
    } else if (label) {
      curLabels[puuid] = label;
    }
    onUpdateSettings({
      ...settings,
      trustedFriendPuuids: next,
      trustedFriendLabels: curLabels
    });
  };

  const selectCategory = (id) => {
    setActiveCat(id);
    if (paneRef.current) paneRef.current.scrollTop = 0;
    const scroller = document.querySelector('.main-scroll');
    if (scroller) scroller.scrollTop = 0;
  };

  useEffect(() => {
    if (!requestedCategory?.cat) return;
    const mapped = requestedCategory.cat === 'integrations' ? 'automation' : requestedCategory.cat;
    selectCategory(mapped);
  }, [requestedCategory]);

  useEffect(() => {
    if (!rustBridge.isDesktop) return;
    rustBridge.getDiscordRpcStatus().then((st) => st && setDiscordStatus(st));
    const off = rustBridge.onUpdaterProgress((ev) => {
      if (!ev) return;
      setUpdateProgress(ev);
      if (ev.phase === 'error') setInstallingUpdate(false);
    });
    return () => {
      off && off();
    };
  }, []);

  const [savedFlash, setSavedFlash] = useState(false);
  const savedTimerRef = useRef(null);

  const set = (key, val) => {
    onUpdateSettings((prev) => ({ ...(prev || settings), [key]: val }));
    setSavedFlash(true);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => setSavedFlash(false), 1800);
  };
  const setRisk = (key, val) => {
    if (val && val !== 'off' && !settings.riskAutomationAccepted && onToggleRiskAutomation) {
      onToggleRiskAutomation(key, val);
    } else {
      set(key, val);
    }
  };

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

  const handleCheckUpdate = async () => {
    if (!rustBridge.isDesktop || checkingUpdate) return;
    setCheckingUpdate(true);
    try {
      const includeBeta = Boolean(settings.developerMode && settings.betaUpdateChannel);
      const res = await rustBridge.checkForUpdate(includeBeta);
      setUpdateInfo(res);
      if (res?.message && onToast) onToast(res.message);
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleLoadReleaseHistory = async () => {
    if (loadingReleases) return;
    setLoadingReleases(true);
    try {
      const includeBeta = Boolean(settings.developerMode && settings.betaUpdateChannel);
      const res = await rustBridge.listReleaseHistory(includeBeta);
      if (res?.ok && Array.isArray(res.releases)) {
        setReleaseHistory(res.releases);
      } else if (res?.message && onToast) {
        onToast(res.message);
      }
    } finally {
      setLoadingReleases(false);
    }
  };

  const handleConfirmRollback = async (rel) => {
    if (!rel?.tag || installingUpdate) return;
    setRollbackTarget(null);
    setInstallingUpdate(true);
    setUpdateProgress({ phase: 'starting', pct: 5, message: `Pobieranie ${rel.tag} (weryfikacja SHA-256)...` });
    try {
      const includeBeta = Boolean(settings.developerMode && settings.betaUpdateChannel);
      const res = await rustBridge.installSpecificRelease(
        rel.tag,
        Boolean(settings.allowUpdateInMatch),
        includeBeta
      );
      if (res?.message && onToast) onToast(res.message);
      if (!res?.ok) setInstallingUpdate(false);
    } catch {
      setInstallingUpdate(false);
    }
  };

  const [confirmInMatchUpdate, setConfirmInMatchUpdate] = useState(false);

  const handleInstallUpdate = async (forceAllowInMatch = false) => {
    if (!rustBridge.isDesktop || installingUpdate || !updateInfo?.updateAvailable) return;
    if (isMatchBusy && !forceAllowInMatch) {
      setConfirmInMatchUpdate(true);
      return;
    }
    setConfirmInMatchUpdate(false);
    setInstallingUpdate(true);
    setUpdateProgress({ phase: 'starting', pct: 4, message: 'Przygotowywanie aktualizacji...' });
    try {
      const res = await rustBridge.installUpdate(Boolean(isMatchBusy && (settings.allowUpdateInMatch || forceAllowInMatch)));
      if (res?.message && onToast) onToast(res.message);
      if (!res?.ok) setInstallingUpdate(false);
    } catch {
      setInstallingUpdate(false);
    }
  };

  const handleExportBackup = () => {
    const payload = {
      version: APP_VERSION,
      exportedAt: new Date().toISOString(),
      settings,
      favorites: favoritesByChamp
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chaoshub-backup-v${APP_VERSION}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onToast && onToast('Wyeksportowano kopię ustawień!');
  };

  const handleImportFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        if (onImportBackup && (parsed.settings || parsed.favorites)) onImportBackup(parsed);
      } catch {}
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleTestOcr = async () => {
    if (!rustBridge.isDesktop || ocrTesting) return;
    setOcrTesting(true);
    try {
      const res = await rustBridge.scanScreenCards();
      const items = (res?.slots || []).map((s) => ({
        raw: s.rawText || '',
        matched: matchAugmentFromText(s.rawText || '', rankedAugments)?.namePl || '—'
      }));
      setOcrDiag({ ok: res?.ok, items, ms: res?.elapsedMs || 0 });
    } finally {
      setOcrTesting(false);
    }
  };

  const isMatchBusy = ['champ_select', 'loading', 'game_start', 'in_game'].includes(matchPhase);
  const honorOn = (settings.autoHonorMode || 'off') !== 'off';
  const curHonorMode = honorOn ? settings.autoHonorMode : lastHonorMode;
  const curAnim = settings.enableUiAnimations === false ? 'eco' : settings.animationLevel || 'full';
  const skillStyle = settings.skillOverlayStyle || 'slot_border';

  const navItems = [
    ['appearance', 'Wygląd', Palette],
    ['hud', 'Nakładka HUD', Monitor],
    ['automation', 'Automatyzacja', Zap],
    ['owner', 'Pokój & Owner', Crown],
    ['advanced', 'Zaawansowane', Sliders],
    ['updates', 'Aktualizacje', RefreshCw],
    ...(settings.developerMode ? [['developer', 'Deweloper', Terminal]] : [])
  ];

  const ver = getDdragonVersion();
  const flashOnF = (settings.flashSlot || 'F') === 'F';
  const secMode = settings.secondarySpellMode || 'snowball_clarity';
  const flashImg = `https://ddragon.leagueoflegends.com/cdn/${ver}/img/spell/SummonerFlash.png`;
  const secImg =
    secMode === 'clarity_only'
      ? `https://ddragon.leagueoflegends.com/cdn/${ver}/img/spell/SummonerMana.png`
      : `https://ddragon.leagueoflegends.com/cdn/${ver}/img/spell/SummonerSnowball.png`;

  return (
    <div className="v31-settings tab-view-enter">
      {/* FIXED TOP-ANCHORED LEFT MENU (180PX, ZERO SCROLL JUMP) */}
      <aside className="v31-settings-nav" role="tablist" aria-label="Kategorie ustawień">
        {navItems.map(([id, label, IconComp]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeCat === id}
            className={`v31-nav-item ${activeCat === id ? 'active' : ''}`}
            onClick={() => selectCategory(id)}
          >
            <IconComp size={15} />
            <span>{label}</span>
          </button>
        ))}
        <div
          className={`v41-settings-saved-pill ${savedFlash ? 'flash' : ''}`}
          title="Wszystkie ustawienia zapisują się automatycznie na dysku i przed zamknięciem aplikacji"
        >
          <CheckCircle2 size={12} />
          <span>{savedFlash ? 'Zapisano!' : 'Auto-zapis OK'}</span>
        </div>
      </aside>

      {/* INDEPENDENTLY SCROLLABLE RIGHT PANE (RESETS SCROLLTOP ON TAB SWITCH) */}
      <div ref={paneRef} className="v31-settings-pane">
        {/* 1. WYGLĄD */}
        {activeCat === 'appearance' && (
          <>
            <div className="v31-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="v31-row-between">
                <span className="v31-title" style={{ fontSize: 14.5 }}>Motyw bazowy</span>
                <button
                  type="button"
                  className="v31-btn"
                  style={{ height: 28 }}
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      surfacePreset: 'cinematic',
                      surfaceStyle: 'obsidian_pure',
                      accentTheme: 'white',
                      borderStyle: 'hairline',
                      uiRadius: 'balanced',
                      uiDensity: 'comfortable',
                      uiScale: 100,
                      animationLevel: 'full',
                      enableUiAnimations: true,
                      toneBrightness: 100,
                      toneContrast: 100
                    })
                  }
                >
                  <RotateCcw size={12} /> Domyślne
                </button>
              </div>
              <div className="v31-theme-grid">
                {SURFACE_PRESETS.filter((p) => p.id !== 'custom').map((pr) => {
                  const active = (settings.surfacePreset || 'cinematic') === pr.id;
                  return (
                    <button
                      key={pr.id}
                      type="button"
                      className={`v31-theme-card ${active ? 'active' : ''}`}
                      onClick={() =>
                        onUpdateSettings({
                          ...settings,
                          surfacePreset: pr.id,
                          surfaceStyle: 'obsidian_pure',
                          toneBrightness: 100,
                          toneContrast: 100
                        })
                      }
                    >
                      <div className="v31-theme-preview" style={{ background: pr.canvas }}>
                        <span style={{ flex: 1, height: 14, borderRadius: 4, background: pr.card, border: '1px solid rgba(255,255,255,0.1)' }} />
                        <span style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--accent, #f2f3f5)' }} />
                      </div>
                      <div className="v31-row-between" style={{ gap: 4 }}>
                        <span style={{ fontSize: 12.5, fontWeight: 700 }}>{pr.name}</span>
                        {active && <Check size={13} />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="v31-setting-row">
              <span className="v31-setting-title">Kolor akcentu</span>
              <div className="v31-row" style={{ gap: 6 }}>
                {ACCENT_PRESETS.filter((p) => p.id !== 'argb').map((preset) => {
                  const active = (settings.accentTheme || 'white') === preset.id;
                  const hex = preset.id === 'custom' ? settings.customAccentHex || '#f2f3f5' : preset.hex;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`v31-chip ${active ? 'active' : ''}`}
                      onClick={() => set('accentTheme', preset.id)}
                    >
                      <span
                        className={`accent-swatch-dot ${preset.id === 'champion' ? 'auto' : ''}`}
                        style={hex ? { background: hex } : undefined}
                      />
                      <span>{preset.id === 'champion' ? 'Auto' : preset.label.split(' ')[0]}</span>
                    </button>
                  );
                })}
                {(settings.accentTheme || 'white') === 'custom' && (
                  <label className="custom-color-picker-chip">
                    <input
                      type="color"
                      value={settings.customAccentHex || '#f2f3f5'}
                      onChange={(e) => set('customAccentHex', e.target.value)}
                    />
                    <span>{(settings.customAccentHex || '#f2f3f5').toUpperCase()}</span>
                  </label>
                )}
              </div>
            </div>

            <div className="v31-setting-row">
              <span className="v31-setting-title">Rozmiar okna (16:9)</span>
              <div className="v31-row">
                <SegControl
                  value={settings.windowSize === '1152x648' ? '1152x648' : '1280x720'}
                  options={[
                    ['1280x720', 'HD · 1280×720'],
                    ['1152x648', 'Klasyczny · 1152×648']
                  ]}
                  onChange={(id) => {
                    set('windowSize', id);
                    const p = WINDOW_SIZE_PRESETS.find((x) => x.id === id);
                    if (p && onResizeWindow) onResizeWindow(p.w, p.h);
                  }}
                />
                {onOpenOnboarding && (
                  <button type="button" className="v31-btn" onClick={onOpenOnboarding}>
                    <Sparkles size={12} /> Kreator
                  </button>
                )}
              </div>
            </div>

            <div className="v31-setting-row">
              <span className="v31-setting-title">Ramki i karty</span>
              <SegControl
                value={settings.borderStyle || 'hairline'}
                options={[
                  ['hairline', 'Hairline'],
                  ['soft', 'Miękkie'],
                  ['strong', 'Wyraźne']
                ]}
                onChange={(v) => set('borderStyle', v)}
              />
            </div>

            <div className="v31-setting-row">
              <span className="v31-setting-title">Zaokrąglenia</span>
              <SegControl
                value={settings.uiRadius || 'balanced'}
                options={[
                  ['sharp', '4 px'],
                  ['balanced', '8 px'],
                  ['soft', '12 px']
                ]}
                onChange={(v) => set('uiRadius', v)}
              />
            </div>

            <div className="v31-setting-row">
              <span className="v31-setting-title">Gęstość i Skala UI</span>
              <div className="v31-row">
                <SegControl
                  value={settings.uiDensity || 'comfortable'}
                  options={[
                    ['comfortable', 'Komfortowa'],
                    ['compact', 'Kompaktowa']
                  ]}
                  onChange={(v) => set('uiDensity', v)}
                />
                <SegControl
                  value={Number(settings.uiScale || 100)}
                  options={[
                    [90, '90%'],
                    [100, '100%'],
                    [110, '110%']
                  ]}
                  onChange={(v) => set('uiScale', v)}
                />
              </div>
            </div>

            <div className="v31-setting-row">
              <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                <span className="v31-setting-title">Animacje i efekty</span>
                <div className="v31-muted" style={{ fontSize: 11.5, marginTop: 2, lineHeight: 1.35 }}>
                  Wydajność: automatyczna pauza w trayu i po zminimalizowaniu (0% CPU w tle).
                  {typeof window !== 'undefined' &&
                    window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches && (
                      <span style={{ color: '#fbbf24', display: 'block', marginTop: 2 }}>
                        System Windows ma wyłączone animacje — tryb Pełne/Subtelne w ChaosHub nadpisuje to ustawienie.
                      </span>
                    )}
                </div>
              </div>
              <SegControl
                value={curAnim}
                options={[
                  ['full', 'Pełne'],
                  ['subtle', 'Subtelne'],
                  ['eco', 'Eco (brak)']
                ]}
                onChange={(id) =>
                  onUpdateSettings((prev) => ({
                    ...(prev || settings),
                    animationLevel: id,
                    enableUiAnimations: id !== 'eco'
                  }))
                }
              />
            </div>
          </>
        )}

        {/* 2. NAKŁADKA HUD */}
        {activeCat === 'hud' && (
          <div className="v31-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="v31-row-between">
              <span className="v31-title" style={{ fontSize: 14.5 }}>
                <Monitor size={15} /> Nakładka HUD w grze
              </span>
              <div className="v31-row">
                {onAutoCalibrateSkillHud && (
                  <button type="button" className="v31-btn" onClick={onAutoCalibrateSkillHud}>
                    <Crosshair size={12} />
                    {lolHudInfo?.found ? `Dopasuj (${lolHudInfo.globalScalePct}%)` : 'Dopasuj do LoL'}
                  </button>
                )}
                {(settings.developerMode || previewActive) && (
                  <button
                    type="button"
                    className={`v31-btn ${previewActive ? 'primary' : ''}`}
                    onClick={onTogglePreview}
                  >
                    <Monitor size={12} />
                    {previewActive ? 'Zamknij podgląd' : 'Podgląd na pulpicie'}
                  </button>
                )}
                <button
                  type="button"
                  className="v31-btn"
                  title="Resetuj układ HUD"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      hudScale: 100,
                      capsulePos: 'top-left',
                      skillOverlayStyle: 'slot_border',
                      skillSlotCenterXPct: 46.3,
                      skillSlotBottomPct: 5.2,
                      skillNudgeXPct: 0,
                      skillNudgeYPct: 0,
                      skillNudgeScale: 0
                    })
                  }
                >
                  <RotateCcw size={12} />
                </button>
              </div>
            </div>

            <div className="v31-hud-grid">
              <div className="hud-sim-monitor">
                <div className="hud-sim-lane-glow" aria-hidden="true" />
                {[
                  ['top-left', 'Lewy górny'],
                  ['top-center', 'Środek góra'],
                  ['top-right', 'Prawy górny'],
                  ['bottom-left', 'Lewy dolny']
                ].map(([posKey, posLabel]) => {
                  const here = (settings.capsulePos || 'top-left') === posKey;
                  return (
                    <button
                      key={posKey}
                      type="button"
                      className={`hud-sim-corner pos-${posKey} ${here ? 'active' : ''}`}
                      onClick={() => set('capsulePos', posKey)}
                    >
                      {here ? (
                        <span className="hud-sim-capsule-live">
                          <span className="hud-sim-cap-dot" />
                          <strong>Morgana</strong>
                          <span style={{ color: '#f3c48f' }}>1390g</span>
                          <span style={{ color: '#6ee7b7' }}>Poz.14</span>
                        </span>
                      ) : (
                        <span className="hud-sim-corner-hint">+ {posLabel}</span>
                      )}
                    </button>
                  );
                })}

                <div
                  className="hud-sim-cards-row"
                  style={{ transform: `translate(-50%, -50%) scale(${(settings.hudScale || 100) / 100})` }}
                >
                  {[
                    { name: 'Piekielny', tier: 'S+', badge: '#1 TOP', rarity: 'prismatic', best: true },
                    { name: 'Erozja', tier: 'S', badge: '84', rarity: 'gold', best: false },
                    { name: 'Brylant', tier: 'B', badge: '⚡ HACK → PRISM', rarity: 'gold', hacked: true }
                  ].map((c) => (
                    <div key={c.name} className={`hud-sim-aug-card rarity-${c.rarity} ${c.best ? 'best' : ''}`}>
                      <span className={`hud-sim-tier ${c.best ? 'must' : ''}`}>{c.tier}</span>
                      <span className="hud-sim-aug-name">{c.name}</span>
                      <span
                        style={{
                          fontSize: 8.5,
                          fontWeight: 800,
                          marginTop: 2,
                          color: c.hacked ? '#67e8f9' : c.best ? '#fde68a' : '#a1a1aa'
                        }}
                      >
                        {c.badge}
                      </span>
                    </div>
                  ))}
                </div>
                <div
                  style={{
                    position: 'absolute',
                    top: 34,
                    left: '50%',
                    transform: 'translateX(-50%)',
                    fontSize: 9.5,
                    fontWeight: 800,
                    padding: '2px 8px',
                    borderRadius: 99,
                    background: 'rgba(6, 182, 212, 0.2)',
                    border: '1px solid rgba(34, 211, 238, 0.5)',
                    color: '#67e8f9',
                    pointerEvents: 'none'
                  }}
                >
                  COMMAND LINE · 3/4 KARTY · EV v0.42
                </div>

                <div className="hud-sim-qwer-dock">
                  <div className="hud-sim-qwer-slots">
                    {['Q', 'W', 'E', 'R'].map((k) => (
                      <div key={k} className={`hud-sim-slot ${k === 'W' ? 'is-target' : ''}`}>
                        {k === 'W' && skillStyle === 'slot_border' && (
                          <div className="hud-sim-lime-frame">
                            <span className="hud-sim-lime-pip">▲ W</span>
                          </div>
                        )}
                        {k === 'W' && skillStyle === 'arrow_glow' && (
                          <span className="hud-sim-lime-pip arrow-only">▲ W</span>
                        )}
                        <span>{k}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  className={`hud-sim-minimap ${settings.showHealthRelicTimer !== false ? 'on' : ''}`}
                  onClick={() => set('showHealthRelicTimer', settings.showHealthRelicTimer === false)}
                  title="Kliknij minimapę, aby włączyć/wyłączyć timery heali"
                >
                  <span className="hud-sim-bridge-line" />
                  {settings.showHealthRelicTimer !== false && (
                    <>
                      <span className="hud-sim-relic r1">1:14</span>
                      <span className="hud-sim-relic r2">✓</span>
                      <span className="hud-sim-relic r3 soon">0:09</span>
                      <span className="hud-sim-relic r4">0:42</span>
                    </>
                  )}
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
                <div>
                  <div className="v31-label" style={{ marginBottom: 6 }}>Podświetlenie Q / W / E / R</div>
                  <SegControl
                    value={skillStyle}
                    options={[
                      ['slot_border', 'Obramówka'],
                      ['arrow_glow', 'Strzałka'],
                      ['bar', 'Pasek']
                    ]}
                    onChange={(v) => set('skillOverlayStyle', v)}
                  />
                </div>

                <div>
                  <div className="v31-row-between" style={{ marginBottom: 6 }}>
                    <span className="v31-label">Skala kart</span>
                    <strong style={{ fontSize: 12, color: 'var(--text-1)' }}>{settings.hudScale || 100}%</strong>
                  </div>
                  <input
                    type="range"
                    min={75}
                    max={120}
                    step={5}
                    value={settings.hudScale || 100}
                    onChange={(e) => set('hudScale', Number(e.target.value))}
                    className="clean-slider"
                  />
                </div>

                <div className="v31-row-between">
                  <span className="v31-label">Pasek informacji</span>
                  <button
                    type="button"
                    className={`v31-chip ${settings.capsulePos === 'hidden' ? 'active' : ''}`}
                    onClick={() => set('capsulePos', settings.capsulePos === 'hidden' ? 'top-left' : 'hidden')}
                  >
                    <EyeOff size={12} />
                    {settings.capsulePos === 'hidden' ? 'Ukryty' : 'Ukryj'}
                  </button>
                </div>

                <div className="v31-row-between">
                  <span className="v31-label">Język nazw</span>
                  <SegControl
                    value={settings.languageMode || 'pl_dual'}
                    options={[
                      ['pl_dual', 'PL + EN'],
                      ['pl_only', 'Polski'],
                      ['en_only', 'English']
                    ]}
                    onChange={(v) => set('languageMode', v)}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 3. AUTOMATYZACJA (1-ROW AUTO-SPELLS + INDEPENDENT AUTO-HONOR + MODULES + DISCORD) */}
        {activeCat === 'automation' && (
          <>
            <div className="v31-setting-row">
              <div className="v31-row" style={{ gap: 10 }}>
                <SwitchBtn
                  on={settings.autoSetLobbySpells !== false}
                  onToggle={() => set('autoSetLobbySpells', settings.autoSetLobbySpells === false)}
                  label="Auto-Czary"
                />
                <span className="v31-setting-title">Auto-Czary w Lobby</span>
              </div>

              <div className={`v31-row ${settings.autoSetLobbySpells === false ? 'v31-dim' : ''}`}>
                <span className="v31-spell-mini">
                  <img src={flashOnF ? secImg : flashImg} alt="D" />
                  <kbd>D</kbd>
                </span>
                <button
                  type="button"
                  className="v31-btn"
                  style={{ height: 28, padding: '0 8px' }}
                  onClick={() => set('flashSlot', flashOnF ? 'D' : 'F')}
                  title="Zamień D ⇄ F"
                >
                  <ArrowLeftRight size={13} />
                </button>
                <span className="v31-spell-mini">
                  <img src={flashOnF ? flashImg : secImg} alt="F" />
                  <kbd>F</kbd>
                </span>
              </div>

              <div className={settings.autoSetLobbySpells === false ? 'v31-dim' : ''}>
                <SegControl
                  value={secMode}
                  options={[
                    ['snowball_clarity', 'Auto'],
                    ['snowball_only', 'Śnieżka'],
                    ['clarity_only', 'Mana']
                  ]}
                  onChange={(v) => set('secondarySpellMode', v)}
                />
              </div>
            </div>

            <div className="v31-setting-row">
              <div className="v31-row" style={{ gap: 10 }}>
                <SwitchBtn
                  on={honorOn}
                  onToggle={() => setRisk('autoHonorMode', honorOn ? 'off' : curHonorMode)}
                  label="Auto-Honorka"
                />
                <span className="v31-setting-title">Auto-Honorka po meczu</span>
              </div>

              <div className={!honorOn ? 'v31-dim' : ''}>
                <SegControl
                  value={honorOn ? curHonorMode : ''}
                  options={[
                    ['friends_then_mvp', 'Znajomi → MVP'],
                    ['friends_only', 'Tylko Znajomi'],
                    ['mvp_only', 'Tylko MVP']
                  ]}
                  onChange={(v) => {
                    setLastHonorMode(v);
                    setRisk('autoHonorMode', v);
                  }}
                />
              </div>
            </div>

            {[
              ['autoRecordCards', 'Auto-zapis kart', settings.autoRecordCards !== false, () => set('autoRecordCards', settings.autoRecordCards === false)],
              ['autoExportItemSet', 'Eksport zestawów przedmiotów do LoL', Boolean(settings.autoExportItemSet), () => set('autoExportItemSet', !settings.autoExportItemSet)],
              ['enableNotifications', 'Powiadomienia faz meczu', settings.enableNotifications !== false, () => set('enableNotifications', settings.enableNotifications === false)],
              ['showHealthRelicTimer', 'Timery reliktów leczenia (minimapa)', settings.showHealthRelicTimer !== false, () => set('showHealthRelicTimer', settings.showHealthRelicTimer === false)]
            ].map(([k, title, on, toggle]) => (
              <div key={k} className="v31-setting-row">
                <span className="v31-setting-title">{title}</span>
                <SwitchBtn on={on} onToggle={toggle} label={title} />
              </div>
            ))}

            {/* TRUSTED FRIENDS: AUTO-INVITE & AUTO-JOIN */}
            <div className="v31-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="v31-row-between">
                <div>
                  <div className="v31-setting-title">Zaufani znajomi — Auto-Zaproszenie i Auto-Dołączenie</div>
                  <div className="v31-setting-sub">
                    Działa wyłącznie poza kolejką, wyborem postaci i grą (maks. 1 zaproszenie na sesję pokoju).
                  </div>
                </div>
                <button
                  type="button"
                  className="v31-btn"
                  disabled={loadingFriendsList || !rustBridge.isDesktop}
                  onClick={loadFriendsForTrusted}
                  title="Odśwież listę znajomych online z klienta LoL"
                >
                  <RefreshCw size={12} className={loadingFriendsList ? 'spin-ico' : ''} />
                  Znajomi
                </button>
              </div>

              <div className="v31-row-between" style={{ paddingTop: 8, borderTop: '1px solid var(--border-1)' }}>
                <div>
                  <div className="v31-setting-title" style={{ fontSize: 12.5 }}>Auto-Zaproszenie do otwartego lobby</div>
                  <div className="v31-setting-sub">Gdy zaufany znajomy pojawi się online w LoL i masz otwarte lobby ARAM: Mayhem.</div>
                </div>
                <SwitchBtn
                  on={Boolean(settings.autoInviteTrustedFriends)}
                  onToggle={() => set('autoInviteTrustedFriends', !settings.autoInviteTrustedFriends)}
                  label="Auto-Zaproszenie zaufanych znajomych"
                />
              </div>

              <div className="v31-row-between" style={{ paddingTop: 8, borderTop: '1px solid var(--border-1)' }}>
                <div>
                  <div className="v31-setting-title" style={{ fontSize: 12.5 }}>Auto-Dołączenie do zaproszeń</div>
                  <div className="v31-setting-sub">Automatycznie akceptuje zaproszenie do pokoju od wybranego zaufanego znajomego.</div>
                </div>
                <SwitchBtn
                  on={Boolean(settings.autoJoinTrustedFriends)}
                  onToggle={() => set('autoJoinTrustedFriends', !settings.autoJoinTrustedFriends)}
                  label="Auto-Dołączenie do zaufanych znajomych"
                />
              </div>

              {(() => {
                const trustedList = Array.isArray(settings.trustedFriendPuuids) ? settings.trustedFriendPuuids : [];
                const labelsMap = settings.trustedFriendLabels || {};
                const friendMap = new Map(lolFriendsList.filter((f) => f.puuid).map((f) => [f.puuid, f]));
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 7, paddingTop: 8, borderTop: '1px solid var(--border-1)' }}>
                    <span className="v31-label">Wybrani zaufani znajomi ({trustedList.length})</span>
                    {trustedList.length > 0 ? (
                      <div className="v31-row" style={{ gap: 6 }}>
                        {trustedList.map((puuid) => {
                          const liveF = friendMap.get(puuid);
                          const lbl = liveF?.gameName || labelsMap[puuid] || `Znajomy (${puuid.slice(0, 6)})`;
                          return (
                            <button
                              key={puuid}
                              type="button"
                              className="v31-chip active"
                              style={{ height: 26, fontSize: 11.5 }}
                              title="Kliknij, aby usunąć z listy zaufanych"
                              onClick={() => toggleTrustedPuuid(puuid, lbl)}
                            >
                              ★ {lbl} <X size={11} />
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <span className="v31-muted" style={{ fontSize: 11.5 }}>
                        Brak wybranych znajomych — kliknij znajomego poniżej lub gwiazdkę w Lobby.
                      </span>
                    )}

                    {lolFriendsList.length > 0 && (
                      <div className="v31-row" style={{ gap: 5, marginTop: 2 }}>
                        {lolFriendsList
                          .filter((f) => f.puuid && !trustedList.includes(f.puuid))
                          .slice(0, 12)
                          .map((f) => (
                            <button
                              key={f.puuid}
                              type="button"
                              className="v31-chip"
                              style={{ height: 25, fontSize: 11.5 }}
                              title={`Dodaj ${f.gameName} do zaufanych`}
                              onClick={() => toggleTrustedPuuid(f.puuid, f.gameName)}
                            >
                              + {f.gameName}
                            </button>
                          ))}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* DISCORD RPC CARD */}
            <div className="v31-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="v31-row-between">
                <div>
                  <div className="v31-setting-title">Discord Rich Presence</div>
                  <div className="v31-setting-sub">
                    {discordStatus?.connected ? 'Połączono z Discord' : 'Status aktywności ARAM: Mayhem'}
                  </div>
                </div>
                <div className="v31-row">
                  {settings.discordUser ? (
                    <button type="button" className="v31-btn" onClick={onDiscordLogout}>
                      <LogOut size={12} /> {settings.discordUser.globalName || settings.discordUser.username}
                    </button>
                  ) : (
                    onDiscordLogin && (
                      <button type="button" className="v31-btn" disabled={discordLoggingIn} onClick={onDiscordLogin}>
                        <LogIn size={12} /> {discordLoggingIn ? 'Logowanie...' : 'Zaloguj Discord'}
                      </button>
                    )
                  )}
                  <SwitchBtn
                    on={Boolean(settings.discordRpcEnabled)}
                    onToggle={() => applyDiscordRpc({ discordRpcEnabled: !settings.discordRpcEnabled })}
                    label="Discord RPC"
                  />
                </div>
              </div>
              {settings.discordRpcEnabled && (
                <div className="v31-row" style={{ paddingTop: 8, borderTop: '1px solid var(--border-1)' }}>
                  <button
                    type="button"
                    className={`v31-chip ${settings.discordShowChampion !== false ? 'active' : ''}`}
                    onClick={() => applyDiscordRpc({ discordShowChampion: settings.discordShowChampion === false })}
                  >
                    Pokazuj bohatera
                  </button>
                  <button
                    type="button"
                    className={`v31-chip ${settings.discordShowKda !== false ? 'active' : ''}`}
                    onClick={() => applyDiscordRpc({ discordShowKda: settings.discordShowKda === false })}
                  >
                    Pokazuj KDA i czas
                  </button>
                </div>
              )}
            </div>
          </>
        )}

        {/* 4. ZAAWANSOWANE (OPTIONAL AUTO-PICK/ACCEPT + 3 SEPARATE ROWS: FPS HUD / ITEMY HUD / TRYB OCR) */}
        {activeCat === 'advanced' && (
          <>
            <div className="v31-setting-row">
              <div>
                <div className="v31-setting-title">Auto-Akceptuj mecz</div>
                <div className="v31-setting-sub">Opcjonalne (na własną odpowiedzialność)</div>
              </div>
              <SwitchBtn
                on={Boolean(settings.autoAcceptMatch)}
                onToggle={() => setRisk('autoAcceptMatch', !settings.autoAcceptMatch)}
                label="Auto-Akceptuj"
              />
            </div>

            <div className="v31-setting-row">
              <div>
                <div className="v31-setting-title">Auto-Pick ulubionych</div>
                <div className="v31-setting-sub">Opcjonalne (wyłącznie ARAM: Mayhem)</div>
              </div>
              <SwitchBtn
                on={Boolean(settings.autoPickFavorites)}
                onToggle={() => setRisk('autoPickFavorites', !settings.autoPickFavorites)}
                label="Auto-Pick"
              />
            </div>

            <div className="v31-setting-row">
              <span className="v31-setting-title">Szybki powrót do lobby po meczu</span>
              <SwitchBtn
                on={Boolean(settings.fastReturnToLobby)}
                onToggle={() => setRisk('fastReturnToLobby', !settings.fastReturnToLobby)}
                label="Szybki powrót do lobby"
              />
            </div>

            <div className="v31-setting-row">
              <span className="v31-setting-title">FPS HUD</span>
              <SegControl
                value={settings.perfMode || 'eco_30'}
                options={[
                  ['ultra_eco', 'Ultra Eco'],
                  ['eco_30', 'Eco 30'],
                  ['smooth_60', '60 FPS']
                ]}
                onChange={(v) => set('perfMode', v)}
              />
            </div>

            <div className="v31-setting-row">
              <span className="v31-setting-title">Itemy HUD</span>
              <SegControl
                value={settings.itemSynergyMode || 'hover'}
                options={[
                  ['hover', 'Po najechaniu'],
                  ['always', 'Zawsze'],
                  ['hidden', 'Ukryte']
                ]}
                onChange={(v) => set('itemSynergyMode', v)}
              />
            </div>

            <div className="v31-setting-row">
              <span className="v31-setting-title">Tryb OCR</span>
              <SegControl
                value={settings.scanSpeed || 'balanced'}
                options={[
                  ['eco', 'Oszczędny'],
                  ['balanced', 'Zrównoważony'],
                  ['fast', 'Szybki']
                ]}
                onChange={(v) => set('scanSpeed', v)}
              />
            </div>

            <div className="v31-setting-row">
              <span className="v31-setting-title">Widoczność podświetlenia Q / W / E / R</span>
              <SegControl
                value={settings.skillOverlayMode || 'on_levelup'}
                options={[
                  ['on_levelup', 'Przy awansie'],
                  ['always', 'Zawsze'],
                  ['hidden', 'Ukryte']
                ]}
                onChange={(v) => set('skillOverlayMode', v)}
              />
            </div>

            <div className="v31-setting-row">
              <span className="v31-setting-title">Dźwięki i Uczenie stylu</span>
              <div className="v31-row">
                <button
                  type="button"
                  className={`v31-chip ${settings.soundEffects !== false ? 'active' : ''}`}
                  onClick={() => set('soundEffects', settings.soundEffects === false)}
                >
                  Dźwięki
                </button>
                <button
                  type="button"
                  className={`v31-chip ${settings.enablePersonalLearning !== false ? 'active' : ''}`}
                  onClick={() => set('enablePersonalLearning', settings.enablePersonalLearning === false)}
                >
                  Uczenie stylu
                </button>
                <button
                  type="button"
                  className={`v31-chip ${Boolean(settings.communityStatsConsent) ? 'active' : ''}`}
                  onClick={() => set('communityStatsConsent', !settings.communityStatsConsent)}
                >
                  Meta społeczności
                </button>
                <button
                  type="button"
                  className="v31-btn"
                  disabled={metaSyncing || !rustBridge.isDesktop}
                  onClick={async () => {
                    setMetaSyncing(true);
                    try {
                      const res = await rustBridge.fetchCommunityMetaStats(clientPatch || '16.24');
                      if (res?.message && onToast) onToast(res.message);
                    } finally {
                      setMetaSyncing(false);
                    }
                  }}
                >
                  <RefreshCw size={12} className={metaSyncing ? 'spin-ico' : ''} /> Meta
                </button>
              </div>
            </div>

            <div className="v31-setting-row">
              <span className="v31-setting-title">Kopia zapasowa i Reset</span>
              <div className="v31-row">
                <button type="button" className="v31-btn" onClick={handleExportBackup}>
                  <Download size={12} /> Eksport
                </button>
                <button type="button" className="v31-btn" onClick={() => importRef.current?.click()}>
                  <Upload size={12} /> Import
                </button>
                <input
                  ref={importRef}
                  type="file"
                  accept="application/json"
                  style={{ display: 'none' }}
                  onChange={handleImportFile}
                />
                {onResetSettings && (
                  <button type="button" className="v31-btn danger" onClick={onResetSettings}>
                    <RotateCcw size={12} /> Resetuj
                  </button>
                )}
              </div>
            </div>
          </>
        )}

        {/* 5. AKTUALIZACJE (1-LINE UPDATER + MARKDOWN CHANGELOG + LEGAL) */}
        {activeCat === 'updates' && (
          <>
            <div className="v31-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="v31-row-between">
                <div className="v31-row">
                  <BrandLogo size={24} />
                  <span className="v31-setting-title">ChaosHub</span>
                  <span className="v31-chip" style={{ height: 24, fontSize: 11.5 }}>
                    v{updateInfo?.currentVersion || APP_VERSION}
                  </span>
                  {updateInfo?.updateAvailable ? (
                    <span className="updater-new-pill">Nowa: v{updateInfo.latestVersion}</span>
                  ) : updateInfo?.message ? (
                    <span className="v31-muted">{updateInfo.message}</span>
                  ) : null}
                </div>

                <div className="v31-row">
                  <button
                    type="button"
                    className="v31-btn"
                    disabled={checkingUpdate || installingUpdate}
                    onClick={handleCheckUpdate}
                  >
                    <RefreshCw size={12} className={checkingUpdate ? 'spin-ico' : ''} />
                    {checkingUpdate ? 'Sprawdzam...' : 'Sprawdź'}
                  </button>
                  {updateInfo?.updateAvailable && updateInfo?.hasVerifiedChecksum && (
                    <button
                      type="button"
                      className="v31-btn primary"
                      disabled={installingUpdate || (isMatchBusy && !settings.allowUpdateInMatch)}
                      onClick={() => handleInstallUpdate(false)}
                    >
                      <ArrowDownToLine size={12} />
                      {installingUpdate
                        ? 'Pobieram...'
                        : isMatchBusy && !settings.allowUpdateInMatch
                        ? 'Zablokowane w meczu'
                        : `Zainstaluj v${updateInfo.latestVersion}`}
                    </button>
                  )}
                  {updateInfo?.updateAvailable && !updateInfo?.hasVerifiedChecksum && updateInfo?.releaseUrl && (
                    <button
                      type="button"
                      className="v31-btn primary"
                      onClick={() => rustBridge.openExternalUrl(updateInfo.releaseUrl)}
                    >
                      GitHub ↗
                    </button>
                  )}
                </div>
              </div>

              <div
                className="v31-row-between"
                style={{ paddingTop: 10, borderTop: '1px solid var(--border-1)', gap: 14, flexWrap: 'nowrap' }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                  <span className="v31-setting-title">Pozwalaj na aktualizacje w trakcie meczu</span>
                  <span className="v31-muted" style={{ fontSize: 12, lineHeight: 1.4 }}>
                    Odblokowuje instalację nowej wersji podczas gry (nakładka zrestartuje się na ok. 3 s, nie przerywając meczu).
                  </span>
                </div>
                <SwitchBtn
                  on={Boolean(settings.allowUpdateInMatch)}
                  onToggle={() => set('allowUpdateInMatch', !settings.allowUpdateInMatch)}
                  label="Pozwalaj na aktualizacje w trakcie meczu"
                />
              </div>

              {confirmInMatchUpdate && (
                <div
                  className="v31-card"
                  style={{
                    background: 'rgba(245, 158, 11, 0.1)',
                    borderColor: 'rgba(245, 158, 11, 0.45)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '10px 12px'
                  }}
                >
                  <span style={{ fontSize: 12, color: '#fde68a', lineHeight: 1.4 }}>
                    Jesteś w trakcie meczu — instalacja zrestartuje ChaosHub na ok. 3 sekundy (gra w LoL działa dalej). Kontynuować?
                  </span>
                  <div className="v31-row" style={{ flexShrink: 0 }}>
                    <button type="button" className="v31-btn" onClick={() => setConfirmInMatchUpdate(false)}>
                      Anuluj
                    </button>
                    <button type="button" className="v31-btn primary" onClick={() => handleInstallUpdate(true)}>
                      Zainstaluj teraz
                    </button>
                  </div>
                </div>
              )}

              {updateInfo?.updateAvailable && (
                <div className="updater-notes-box">
                  <div className="v31-row-between" style={{ marginBottom: 8 }}>
                    <span className="v31-setting-title">Zmiany w v{updateInfo.latestVersion}</span>
                    <span className="v31-muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      {updateInfo.hasVerifiedChecksum ? <CheckCircle2 size={12} color="#6ee7b7" /> : <AlertCircle size={12} color="#fbbf24" />}
                      {updateInfo.hasVerifiedChecksum ? 'SHA-256 OK' : 'Brak SHA-256'}
                    </span>
                  </div>
                  <ReleaseNotesView markdown={updateInfo.releaseNotes} />
                </div>
              )}
            </div>

            <div className="v31-card v31-muted" style={{ lineHeight: 1.5 }}>
              ChaosHub isn&apos;t endorsed by Riot Games and doesn&apos;t reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
            </div>
          </>
        )}

        {/* 6. DEWELOPER (HIDDEN UNLESS 5× CLICK UNLOCKED) */}
        {settings.developerMode && activeCat === 'developer' && (
          <>
            <div className="v31-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="v31-row-between">
                <span className="v31-title" style={{ color: '#fcd34d', fontSize: 14.5 }}>
                  <Terminal size={15} /> Tryb Dewelopera
                </span>
                <button
                  type="button"
                  className="v31-btn danger"
                  onClick={() => {
                    set('developerMode', false);
                    selectCategory('appearance');
                  }}
                >
                  Ukryj Tryb Dewelopera
                </button>
              </div>
              <div className="v31-row">
                <button type="button" className="v31-btn" disabled={ocrTesting} onClick={handleTestOcr}>
                  <ScanLine size={12} /> {ocrTesting ? 'Skanowanie...' : 'Testuj OCR kart'}
                </button>
                {ocrDiag && (
                  <span className="v31-muted">
                    {ocrDiag.ok ? `OK (${ocrDiag.ms} ms, ${ocrDiag.items.length} slotów)` : 'Brak wykrytych kart'}
                  </span>
                )}
              </div>

              <div
                className="v31-row-between"
                style={{ paddingTop: 10, borderTop: '1px solid var(--border-1)', gap: 14, flexWrap: 'nowrap' }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                  <span className="v31-setting-title">Kanał Beta (pre-release)</span>
                  <span className="v31-muted" style={{ fontSize: 12 }}>
                    Pozwala sprawdzać i pobierać testowe wydania pre-release z GitHuba (zwykli użytkownicy widzą tylko stabilne).
                  </span>
                </div>
                <SwitchBtn
                  on={Boolean(settings.betaUpdateChannel)}
                  onToggle={() => set('betaUpdateChannel', !settings.betaUpdateChannel)}
                  label="Kanał Beta (pre-release)"
                />
              </div>
            </div>

            <div className="v31-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="v31-row-between">
                <div>
                  <div className="v31-setting-title">Historia wersji / Rollback (SHA-256)</div>
                  <div className="v31-setting-sub">
                    Cofnij lub przełącz się na dowolne z ostatnich 8 wydań GitHub Releases (każdy plik weryfikowany SHA-256).
                  </div>
                </div>
                <button
                  type="button"
                  className="v31-btn"
                  disabled={loadingReleases}
                  onClick={handleLoadReleaseHistory}
                >
                  <RefreshCw size={12} className={loadingReleases ? 'spin-ico' : ''} />
                  {loadingReleases ? 'Wczytuję...' : 'Wczytaj wersje'}
                </button>
              </div>

              {rollbackTarget && (
                <div
                  className="v31-card"
                  style={{
                    background: 'rgba(245, 158, 11, 0.1)',
                    borderColor: 'rgba(245, 158, 11, 0.45)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '10px 12px'
                  }}
                >
                  <span style={{ fontSize: 12, color: '#fde68a' }}>
                    Zainstalować <strong>{rollbackTarget.tag}</strong>? ChaosHub zweryfikuje SHA-256 i zrestartuje się na ok. 3 s.
                  </span>
                  <div className="v31-row" style={{ flexShrink: 0 }}>
                    <button type="button" className="v31-btn" onClick={() => setRollbackTarget(null)}>
                      Anuluj
                    </button>
                    <button type="button" className="v31-btn primary" onClick={() => handleConfirmRollback(rollbackTarget)}>
                      Potwierdź
                    </button>
                  </div>
                </div>
              )}

              {releaseHistory.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {releaseHistory.map((rel) => {
                    const sizeMb = rel.assetSizeBytes ? `${(rel.assetSizeBytes / (1024 * 1024)).toFixed(2)} MB` : '';
                    const dt = rel.publishedAt ? rel.publishedAt.slice(0, 10) : '';
                    return (
                      <div key={rel.tag} className="v31-setting-row" style={{ padding: '8px 10px' }}>
                        <div className="v31-row" style={{ gap: 8 }}>
                          <strong style={{ fontSize: 13, color: 'var(--text-1)' }}>{rel.tag}</strong>
                          {rel.isCurrent && (
                            <span className="v31-chip active" style={{ height: 20, fontSize: 10.5 }}>Obecna</span>
                          )}
                          <span
                            className="v31-chip"
                            style={{
                              height: 20,
                              fontSize: 10.5,
                              color: rel.prerelease ? '#fde68a' : '#6ee7b7'
                            }}
                          >
                            {rel.prerelease ? 'Beta' : 'Stabilna'}
                          </span>
                          <span className="v31-muted" style={{ fontSize: 11.5 }}>
                            {[dt, sizeMb].filter(Boolean).join(' · ')}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="v31-btn"
                          style={{ height: 28, fontSize: 11.5 }}
                          disabled={rel.isCurrent || !rel.hasExe || installingUpdate}
                          onClick={() => setRollbackTarget(rel)}
                        >
                          <ArrowDownToLine size={11} />
                          {rel.isCurrent ? 'Aktywna' : 'Cofnij / Zainstaluj'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <span className="v31-muted" style={{ fontSize: 12 }}>
                  Kliknij „Wczytaj wersje”, aby pobrać listę ostatnich wydań z GitHuba.
                </span>
              )}
            </div>
          </>
        )}
        {/* 3b. POKÓJ & OWNER (v0.42 UNIFORM CONTROLS) */}
        {activeCat === 'owner' && (
          <>
            <div className="v31-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <div className="v31-title" style={{ fontSize: 14.5 }}>Ustawienia Ownera pokoju</div>
                <div className="v31-muted" style={{ fontSize: 12, marginTop: 2 }}>
                  Domyślne zasady dla automatycznie tworzonego pokoju ChaosHub po założeniu lobby w LoLu.
                </div>
              </div>
            </div>

            <div className="v31-setting-row">
              <div>
                <span className="v31-setting-title">Domyślny limit miejsc w pokoju</span>
                <div className="v31-muted" style={{ fontSize: 11.5 }}>Maksymalna liczba graczy w zsynchronizowanym pokoju</div>
              </div>
              <SegControl
                value={Number(settings.ownerDefaultMaxSlots || 5)}
                options={[
                  [2, '2'],
                  [3, '3'],
                  [4, '4'],
                  [5, '5']
                ]}
                onChange={(n) => set('ownerDefaultMaxSlots', n)}
              />
            </div>

            {[
              [
                'ownerDefaultEveryoneCanStart',
                'Wszyscy w pokoju mogą odpalać kolejkę',
                'Domyślnie włącza uprawnienie „Wspólny Lider” dla znajomych w Twoim lobby',
                true
              ],
              [
                'ownerAutoLockRoom',
                'Blokuj pokój po zapełnieniu slotów',
                'Automatycznie zamyka dołączanie po osiągnięciu limitu graczy',
                false
              ],
              [
                'ownerAllowMemberPings',
                'Odbieraj pingi gotowości z pokoju',
                'Wyświetla baner i powiadomienie, gdy znajomy kliknie Ping w lobby',
                true
              ],
              [
                'ownerPingSound',
                'Dźwięk przy odbiorze Pingu',
                'Krótki sygnał dźwiękowy po otrzymaniu pingu w pokoju',
                true
              ],
              [
                'ownerAllowBuildShare',
                'Przyjmuj udostępnione buildy z party',
                'Pokazuje powiadomienie z przyciskiem 1-kliknięcia „Zastosuj build” od znajomych',
                true
              ]
            ].map(([key, title, desc, defVal]) => {
              const isOn = settings[key] !== undefined ? Boolean(settings[key]) : defVal;
              return (
                <div key={key} className="v31-setting-row">
                  <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                    <span className="v31-setting-title">{title}</span>
                    <div className="v31-muted" style={{ fontSize: 11.5 }}>{desc}</div>
                  </div>
                  <SegControl
                    value={isOn ? 'on' : 'off'}
                    options={[
                      ['on', 'Włączone'],
                      ['off', 'Wyłączone']
                    ]}
                    onChange={(v) => set(key, v === 'on')}
                  />
                </div>
              );
            })}
          </>
        )}

      </div>

      {/* UPDATE PROGRESS MODAL (VARIANT B — ZERO CYAN BORDER) */}
      {installingUpdate && updateProgress && (
        <div className="v31-modal-backdrop" style={{ zIndex: 9999 }}>
          <div className="v31-modal sm" style={{ padding: 20, gap: 14 }} onClick={(e) => e.stopPropagation()}>
            <div className="v31-row" style={{ gap: 11 }}>
              <BrandLogo size={32} />
              <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-1)' }}>
                Aktualizacja ChaosHub {updateInfo?.latestVersion ? `v${updateInfo.latestVersion}` : ''}
              </div>
            </div>
            <div className="v31-update-track">
              <div
                className="v31-update-fill"
                style={{ width: `${Math.max(4, Math.min(100, Number(updateProgress.pct || 0)))}%` }}
              />
            </div>
            <div className="v31-row-between" style={{ fontSize: 12 }}>
              <span className="v31-muted">{updateProgress.message}</span>
              <strong style={{ color: 'var(--accent, #f2f3f5)' }}>{updateProgress.pct || 0}%</strong>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default React.memo(SettingsTab);
