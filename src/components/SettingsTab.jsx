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
import {
  ACCENT_PRESETS,
  SURFACE_PRESETS,
  THEME_BUNDLES
} from '../engine/themeAccents';
import { rustBridge } from '../bridge';
import { computeSkillHudCalibration } from '../engine/levelEstimator';
import { matchAugmentFromText } from '../engine/recommender';
import { getDdragonVersion } from '../utils/ddragon';
import { APP_VERSION } from '../utils/appVersion';
import { WINDOW_SIZE_PRESETS } from './OnboardingModal';
import BrandLogo from './BrandLogo';
import { Dialog, DialogContent, DialogTitle } from './ui';
import { playSoftNotify } from '../engine/sfx';

const DEV_DISCORD_ID = '852669917454139482';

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
  requestedCategory = null,
  onTestNotification = null,
  simPartySize = 0,
  onSetSimPartySize = null
}) {
  const paneRef = useRef(null);
  const importRef = useRef(null);
  const [activeCat, setActiveCat] = useState('appearance');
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
  const curAnim = settings.enableUiAnimations === false ? 'eco' : settings.animationLevel || 'full';
  const skillStyle = settings.skillOverlayStyle || 'slot_border';

  const isDevAuthorized =
    Boolean(settings.developerMode) ||
    String(settings?.discordUser?.id || '').trim() === DEV_DISCORD_ID;

  const navItems = [
    ['appearance', 'Wygląd', Palette],
    ['hud', 'Nakładka HUD', Monitor],
    ['automation', 'Automatyzacja', Zap],
    ['owner', 'Pokój & Owner', Crown],
    ['advanced', 'Zaawansowane', Sliders],
    ['updates', 'Aktualizacje', RefreshCw],
    ...(isDevAuthorized ? [['developer', 'Deweloper', Terminal]] : [])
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
        {/* 1. WYGLĄD (v0.69.3: 1-klikowe Motywy, Tło Lobby / własna tapeta, Kolory tła i akcentu) */}
        {activeCat === 'appearance' && (
          <>
            {/* 1. GOTOWE MOTYWY (8 kompletnych presetów 1-klik!) */}
            <div className="v31-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="v31-row-between">
                <span className="v31-title" style={{ fontSize: 14 }}>
                  <Palette size={14} /> Gotowe motywy
                </span>
                <span className="v31-muted" style={{ fontSize: 11.5 }}>
                  1 klik ustawia tło, karty, akcent i klimat Lobby
                </span>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                  gap: 9
                }}
              >
                {THEME_BUNDLES.map((b) => {
                  const isActive =
                    (settings.surfacePreset || 'cinematic') === b.surfacePreset &&
                    (settings.accentTheme || 'white') === b.accentTheme;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          ...settings,
                          surfacePreset: b.surfacePreset,
                          accentTheme: b.accentTheme,
                          lobbyBgMode: b.lobbyBgMode,
                          customCanvasHex: b.canvas,
                          customCardHex: b.card
                        })
                      }
                      aria-label={`Motyw ${b.name}`}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 7,
                        padding: 8,
                        borderRadius: 10,
                        border: isActive
                          ? `1.5px solid ${b.accent}`
                          : '1px solid var(--border-2)',
                        background: isActive
                          ? `linear-gradient(180deg, ${b.card}, ${b.canvas})`
                          : 'rgba(255,255,255,0.025)',
                        boxShadow: isActive ? `0 0 0 1px ${b.accent}44, 0 6px 18px rgba(0,0,0,0.36)` : 'none',
                        cursor: 'pointer',
                        textAlign: 'left',
                        transition: 'border-color 0.14s ease, transform 0.14s ease'
                      }}
                    >
                      {/* Miniature app window swatch */}
                      <div
                        style={{
                          position: 'relative',
                          height: 44,
                          borderRadius: 7,
                          background: `radial-gradient(circle at 80% 10%, ${b.accent}38, transparent 58%), ${b.canvas}`,
                          border: '1px solid rgba(255,255,255,0.08)',
                          overflow: 'hidden',
                          padding: 6,
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <span style={{ width: 22, height: 4, borderRadius: 99, background: 'rgba(255,255,255,0.28)' }} />
                          <span style={{ width: 8, height: 8, borderRadius: 99, background: b.accent }} />
                        </div>
                        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                          <span style={{ flex: 1, height: 14, borderRadius: 4, background: b.card, border: '1px solid rgba(255,255,255,0.08)' }} />
                          <span style={{ width: 22, height: 14, borderRadius: 4, background: b.accent }} />
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text-1)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {b.name}
                          </div>
                          <div style={{ fontSize: 10, color: 'var(--text-3)' }}>{b.tag}</div>
                        </div>
                        {isActive && (
                          <span
                            style={{
                              width: 17,
                              height: 17,
                              borderRadius: 99,
                              background: b.accent,
                              color: '#0b0e14',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0
                            }}
                          >
                            <Check size={11} strokeWidth={3} />
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. TŁO ZAKŁADKI GRA / LOBBY + POWIERZCHNIA */}
            <div className="v31-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="v31-row-between">
                <span className="v31-title" style={{ fontSize: 13.5 }}>Tło zakładki Gra / Lobby</span>
                <span className="v31-muted" style={{ fontSize: 11.5 }}>Pełne tło edge-to-edge</span>
              </div>
              <div className="v31-row" style={{ gap: 7, flexWrap: 'wrap' }}>
                {[
                  ['spirit_blossom', 'Spirit Blossom'],
                  ['theme_gradient', 'Gradient z motywu'],
                  ['custom', 'Własna tapeta']
                ].map(([mode, lbl]) => (
                  <button
                    key={mode}
                    type="button"
                    className={`v31-chip ${(settings.lobbyBgMode || 'spirit_blossom') === mode ? 'active' : ''}`}
                    style={{ height: 30, padding: '0 11px' }}
                    onClick={() => set('lobbyBgMode', mode)}
                  >
                    {lbl}
                  </button>
                ))}
                <label className="v31-btn" style={{ cursor: 'pointer', height: 30 }}>
                  <Upload size={12} /> Wybierz obrazek
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        const img = new Image();
                        img.onload = () => {
                          const maxW = 1440;
                          const maxH = 810;
                          const scale = Math.min(1, maxW / img.width, maxH / img.height);
                          const tw = Math.max(320, Math.round(img.width * scale));
                          const th = Math.max(180, Math.round(img.height * scale));
                          const canvas = document.createElement('canvas');
                          canvas.width = tw;
                          canvas.height = th;
                          const ctx = canvas.getContext('2d');
                          if (!ctx) return;
                          ctx.drawImage(img, 0, 0, tw, th);
                          let dataUrl = canvas.toDataURL('image/webp', 0.8);
                          if (!dataUrl.startsWith('data:image/webp') || dataUrl.length > 1_400_000) {
                            dataUrl = canvas.toDataURL('image/jpeg', 0.78);
                          }
                          if (dataUrl.length > 1_800_000) {
                            onToast && onToast('Obrazek jest zbyt duży — wybierz mniejszy plik JPG/PNG/WebP.');
                            return;
                          }
                          onUpdateSettings({
                            ...settings,
                            lobbyBgMode: 'custom',
                            customLobbyBgDataUrl: dataUrl
                          });
                          onToast && onToast('Zapisano własną tapetę Lobby (lokalnie, offline)!');
                        };
                        img.src = String(reader.result || '');
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>
                {settings.customLobbyBgDataUrl && (
                  <button
                    type="button"
                    className="v31-btn"
                    style={{ height: 30 }}
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        lobbyBgMode: 'spirit_blossom',
                        customLobbyBgDataUrl: ''
                      })
                    }
                  >
                    <X size={12} /> Usuń tapetę
                  </button>
                )}
              </div>

              <div className="v31-row-between" style={{ gap: 14, paddingTop: 6, borderTop: '1px solid var(--border-1)' }}>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-1)', whiteSpace: 'nowrap' }}>
                  Widoczność tła Lobby
                </span>
                <div className="v31-row" style={{ flex: 1, maxWidth: 320, gap: 10 }}>
                  <input
                    type="range"
                    min={40}
                    max={100}
                    step={2}
                    value={Number(settings.lobbyBgOpacity ?? 78)}
                    onChange={(e) => set('lobbyBgOpacity', Number(e.target.value))}
                    style={{ flex: 1, accentColor: 'var(--accent, #e6c88a)', cursor: 'pointer' }}
                  />
                  <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text-1)', minWidth: 36, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                    {Number(settings.lobbyBgOpacity ?? 78)}%
                  </span>
                </div>
              </div>

              <div className="v31-row-between" style={{ gap: 10, paddingTop: 6, borderTop: '1px solid var(--border-1)' }}>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-1)' }}>
                  Styl powierzchni aplikacji
                </span>
                <SegControl
                  value={settings.surfaceStyle || 'obsidian_glow'}
                  options={[
                    ['obsidian_glow', 'Poświata'],
                    ['obsidian_grid', 'Mikrosiatka'],
                    ['obsidian_pure', 'Gładkie']
                  ]}
                  onChange={(v) => set('surfaceStyle', v)}
                />
              </div>

              {/* Własne kolory tła i kart */}
              <div className="v31-row-between" style={{ gap: 10, paddingTop: 6, borderTop: '1px solid var(--border-1)', flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-1)' }}>
                  Własne kolory tła i kart
                </span>
                <div className="v31-row" style={{ gap: 12, flexWrap: 'wrap' }}>
                  <label className="v31-row" style={{ gap: 6, fontSize: 11.5, color: 'var(--text-2)', cursor: 'pointer' }}>
                    <span>Tło</span>
                    <span
                      style={{
                        position: 'relative',
                        width: 22,
                        height: 22,
                        borderRadius: 6,
                        background: settings.customCanvasHex || '#111214',
                        border: '1px solid rgba(255,255,255,0.28)',
                        overflow: 'hidden',
                        display: 'inline-block',
                        flexShrink: 0
                      }}
                    >
                      <input
                        type="color"
                        value={settings.customCanvasHex || '#111214'}
                        onChange={(e) =>
                          onUpdateSettings({
                            ...settings,
                            surfacePreset: 'custom',
                            customCanvasHex: e.target.value
                          })
                        }
                        style={{ position: 'absolute', inset: -4, width: 32, height: 32, opacity: 0, cursor: 'pointer' }}
                      />
                    </span>
                    <span style={{ fontVariantNumeric: 'tabular-nums' }}>{settings.customCanvasHex || '#111214'}</span>
                  </label>
                  <label className="v31-row" style={{ gap: 6, fontSize: 11.5, color: 'var(--text-2)', cursor: 'pointer' }}>
                    <span>Karty</span>
                    <span
                      style={{
                        position: 'relative',
                        width: 22,
                        height: 22,
                        borderRadius: 6,
                        background: settings.customCardHex || '#1e1f22',
                        border: '1px solid rgba(255,255,255,0.28)',
                        overflow: 'hidden',
                        display: 'inline-block',
                        flexShrink: 0
                      }}
                    >
                      <input
                        type="color"
                        value={settings.customCardHex || '#1e1f22'}
                        onChange={(e) =>
                          onUpdateSettings({
                            ...settings,
                            surfacePreset: 'custom',
                            customCardHex: e.target.value
                          })
                        }
                        style={{ position: 'absolute', inset: -4, width: 32, height: 32, opacity: 0, cursor: 'pointer' }}
                      />
                    </span>
                    <span style={{ fontVariantNumeric: 'tabular-nums' }}>{settings.customCardHex || '#1e1f22'}</span>
                  </label>
                  {(settings.surfacePreset || 'cinematic') === 'custom' && (
                    <button
                      type="button"
                      className="v31-btn"
                      style={{ height: 26, fontSize: 11 }}
                      onClick={() =>
                        onUpdateSettings({
                          ...settings,
                          surfacePreset: 'cinematic',
                          customCanvasHex: SURFACE_PRESETS.find((x) => x.id === 'cinematic')?.canvas || '#111214',
                          customCardHex: SURFACE_PRESETS.find((x) => x.id === 'cinematic')?.card || '#1e1f22'
                        })
                      }
                    >
                      Resetuj do motywu
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* 3. KOLOR AKCENTU (APLIKACJA + RAMKA QWER) */}
            <div className="v31-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="v31-row-between">
                <span className="v31-title" style={{ fontSize: 13.5 }}>Kolor akcentu (aplikacja + QWER)</span>
                <span className="v31-muted" style={{ fontSize: 11.5 }}>Natychmiastowy efekt w UI i nakładce</span>
              </div>
              <div className="v31-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                {ACCENT_PRESETS.map((a) => {
                  const active = (settings.accentTheme || 'white') === a.id;
                  const lbl = a.label || a.name || a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      title={lbl}
                      aria-label={lbl}
                      className={`v31-chip ${active ? 'active' : ''}`}
                      style={{ height: 28, gap: 6, padding: '0 8.5px', fontSize: 11.5 }}
                      onClick={() => set('accentTheme', a.id)}
                    >
                      <span
                        style={{
                          width: 11,
                          height: 11,
                          borderRadius: 99,
                          background: a.hex || (a.id === 'custom' ? (settings.customAccentHex || '#e6c88a') : 'linear-gradient(135deg, #e6c88a, #f472b6)'),
                          border: active ? '1.5px solid rgba(0,0,0,0.45)' : '1px solid rgba(255,255,255,0.28)',
                          display: 'inline-block',
                          flexShrink: 0
                        }}
                      />
                      <span>{lbl}</span>
                    </button>
                  );
                })}
                {(settings.accentTheme || 'white') === 'custom' && (
                  <label className="v31-row" style={{ gap: 6, fontSize: 11.5, color: 'var(--text-2)', cursor: 'pointer' }}>
                    <input
                      type="color"
                      value={settings.customAccentHex || '#e6c88a'}
                      onChange={(e) => set('customAccentHex', e.target.value)}
                      style={{ width: 28, height: 24, border: 'none', background: 'transparent', cursor: 'pointer' }}
                    />
                    <span style={{ fontVariantNumeric: 'tabular-nums' }}>{settings.customAccentHex || '#e6c88a'}</span>
                  </label>
                )}
              </div>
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
                {onAutoCalibrateSkillHud && (() => {
                  const scalePct = Number.isFinite(lolHudInfo?.globalScalePct)
                    ? Math.round(lolHudInfo.globalScalePct)
                    : Number.isFinite(lolHudInfo?.globalScale)
                    ? Math.round(lolHudInfo.globalScale * 100)
                    : null;
                  return (
                    <button type="button" className="v31-btn" onClick={onAutoCalibrateSkillHud}>
                      <Crosshair size={12} />
                      {lolHudInfo?.found && scalePct != null ? `Dopasuj (${scalePct}%)` : 'Dopasuj do LoL'}
                    </button>
                  );
                })()}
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
                  onClick={async () => {
                    let calPatch = {
                      skillSlotCenterXPct: DEFAULT_SETTINGS.skillSlotCenterXPct,
                      skillSlotBottomPct: DEFAULT_SETTINGS.skillSlotBottomPct,
                      skillSlotScale: DEFAULT_SETTINGS.skillSlotScale
                    };
                    try {
                      const hudCfg = await rustBridge.getLolHudConfig();
                      if (hudCfg) {
                        const cal = computeSkillHudCalibration(hudCfg);
                        calPatch = {
                          skillSlotCenterXPct: cal.skillSlotCenterXPct,
                          skillSlotBottomPct: cal.skillSlotBottomPct,
                          skillSlotScale: cal.skillSlotScale
                        };
                      }
                    } catch (_) {}
                    rustBridge.resetSkillBarLock();
                    onUpdateSettings({
                      ...settings,
                      hudScale: 100,
                      capsulePos: 'top-left',
                      autoCalibrateSkillHud: true,
                      skillOverlayStyle: 'slot_border',
                      ...calPatch,
                      skillBarCache: {},
                      skillNudgeXPct: 0,
                      skillNudgeYPct: 0,
                      skillNudgeScale: 0
                    });
                  }}
                >
                  <RotateCcw size={12} />
                </button>
              </div>
            </div>

            <div className="v31-hud-grid">
              <div className="hud-sim-monitor">
                <div className="hud-sim-lane-glow" aria-hidden="true" />
                <div
                  className="hud-sim-cards-row"
                  style={{ transform: `translate(-50%, -50%) scale(${(settings.hudScale || 100) / 100})` }}
                >
                  {[
                    { name: 'Piekielny Przewodnik', tier: 'S+', score: '94/100', sub: 'Pasywka + Erozja', rarity: 'prismatic', best: true },
                    { name: 'Erozja', tier: 'S', score: '86/100', sub: 'Combo: Podpalenie', rarity: 'gold', best: false },
                    { name: 'Brylant', tier: 'C', score: '51/100', sub: '↻ REROLL', rarity: 'gold', reroll: true }
                  ].map((c) => (
                    <div
                      key={c.name}
                      className={`hud-sim-aug-card rarity-${c.rarity} ${c.best ? 'best' : ''}`}
                      style={{
                        borderColor: c.best ? 'rgba(230, 200, 138, 0.78)' : c.reroll ? 'rgba(244, 63, 94, 0.45)' : 'rgba(200, 170, 110, 0.35)',
                        background: c.best ? 'linear-gradient(180deg, rgba(32, 26, 17, 0.96), rgba(16, 14, 11, 0.96))' : 'rgba(18, 16, 14, 0.92)'
                      }}
                    >
                      <span
                        className={`hud-sim-tier ${c.best ? 'must' : ''}`}
                        style={{
                          color: c.best ? '#16120c' : c.reroll ? '#fda4af' : '#e6c88a',
                          background: c.best ? '#e6c88a' : 'rgba(230, 200, 138, 0.14)'
                        }}
                      >
                        {c.tier} · {c.score}
                      </span>
                      <span className="hud-sim-aug-name" style={{ color: '#f0e6d2' }}>{c.name}</span>
                      <span
                        style={{
                          fontSize: 8.5,
                          fontWeight: 700,
                          marginTop: 2,
                          color: c.reroll ? '#fda4af' : '#e6c88a'
                        }}
                      >
                        {c.sub}
                      </span>
                    </div>
                  ))}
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

        {/* 3. AUTOMATYZACJA (v0.67: usunięto martwe Auto-Honorka) */}
        {activeCat === 'automation' && (
          <>
            {[
              ['autoRecordCards', 'Auto-zapis kart', settings.autoRecordCards !== false, () => set('autoRecordCards', settings.autoRecordCards === false)],
              ['autoExportItemSet', 'Eksport zestawów przedmiotów do LoL', Boolean(settings.autoExportItemSet), () => set('autoExportItemSet', !settings.autoExportItemSet)],
              ['enableNotifications', 'Powiadomienia faz meczu', settings.enableNotifications !== false, () => set('enableNotifications', settings.enableNotifications === false)]
            ].map(([k, title, on, toggle]) => (
              <div key={k} className="v31-setting-row">
                <span className="v31-setting-title">{title}</span>
                <SwitchBtn on={on} onToggle={toggle} label={title} />
              </div>
            ))}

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
                  <span className="v31-setting-title">Automatyczne aktualizacje (Auto-Update)</span>
                  <span className="v31-muted" style={{ fontSize: 12, lineHeight: 1.4 }}>
                    Automatycznie pobiera i instaluje nowe zweryfikowane wersje ChaosHub (SHA-256) poza meczem — nigdy nie przerywa gry ani Champ Select.
                  </span>
                </div>
                <SwitchBtn
                  on={Boolean(settings.autoUpdate)}
                  onToggle={() => set('autoUpdate', !settings.autoUpdate)}
                  label="Automatyczne aktualizacje (Auto-Update)"
                />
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

        {/* 6. DEWELOPER (ONLY FOR DEV 852669917454139482 OR 5x CLICK UNLOCKED) */}
        {isDevAuthorized && activeCat === 'developer' && (
          <>
            <div className="v31-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="v31-row-between">
                <span className="v31-title" style={{ color: '#fcd34d', fontSize: 14.5 }}>
                  <Terminal size={15} /> Panel Dewelopera (DEV)
                </span>
                {settings.developerMode && (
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
                )}
              </div>

              {/* Live Monitor Strip */}
              <div className="v31-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                <span className="v31-chip" style={{ height: 24, fontSize: 11 }}>Faza LCU: {matchPhase}</span>
                <span className="v31-chip" style={{ height: 24, fontSize: 11 }}>Patch: {clientPatch || '—'}</span>
                <span className="v31-chip" style={{ height: 24, fontSize: 11 }}>DDragon: {ver}</span>
                <span className="v31-chip" style={{ height: 24, fontSize: 11 }}>Wersja: v{APP_VERSION}</span>
              </div>

              {/* Quick Simulators & Testers */}
              <div className="v31-setting-row" style={{ margin: 0 }}>
                <span className="v31-setting-title">Symulator Lobby (sloty graczy)</span>
                <SegControl
                  value={Number(simPartySize || 0)}
                  options={[
                    [0, 'Real'],
                    [1, '1'],
                    [2, '2'],
                    [5, '5']
                  ]}
                  onChange={(n) => onSetSimPartySize && onSetSimPartySize(n)}
                />
              </div>

              <div className="v31-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                {onTogglePreview && (
                  <button
                    type="button"
                    className={`v31-btn ${previewActive ? 'primary' : ''}`}
                    onClick={onTogglePreview}
                  >
                    <Monitor size={12} /> {previewActive ? 'Zamknij Symulator HUD' : 'Symulator HUD'}
                  </button>
                )}
                <button
                  type="button"
                  className="v31-btn"
                  onClick={() => {
                    playSoftNotify(true, false, settings.soundVolume);
                    if (onTestNotification) onTestNotification();
                  }}
                >
                  <Sparkles size={12} /> Test powiadomienia + dźwięku
                </button>
                <button type="button" className="v31-btn" disabled={ocrTesting} onClick={handleTestOcr}>
                  <ScanLine size={12} /> {ocrTesting ? 'Skanowanie...' : 'Testuj pHash / OCR'}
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
                    Testowe wydania pre-release z GitHuba.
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
        {/* 3b. POKÓJ & OWNER (v0.63 CONDENSED COMPACT TOGGLES) */}
        {activeCat === 'owner' && (
          <>
            <div className="v31-setting-row">
              <span className="v31-setting-title">Limit miejsc w pokoju</span>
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
              ['ownerDefaultEveryoneCanStart', 'Wspólny Lider (każdy uruchamia kolejkę)', true],
              ['ownerAutoLockRoom', 'Auto-blokada po zapełnieniu slotów', false],
              ['ownerAllowMemberPings', 'Odbieraj pingi gotowości z pokoju', true],
              ['ownerPingSound', 'Dźwięk przy odbiorze Pingu', true],
              ['ownerAllowBuildShare', 'Przyjmuj udostępnione buildy z party', true]
            ].map(([key, title, defVal]) => {
              const isOn = settings[key] !== undefined ? Boolean(settings[key]) : defVal;
              return (
                <div key={key} className="v31-setting-row">
                  <span className="v31-setting-title">{title}</span>
                  <SwitchBtn on={isOn} onToggle={() => set(key, !isOn)} label={title} />
                </div>
              );
            })}

            {/* TRUSTED FRIENDS: AUTO-INVITE & AUTO-JOIN */}
            <div className="v31-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className="v31-row-between">
                <span className="v31-setting-title">Zaufani znajomi (Auto-Zaproszenie / Dołączenie)</span>
                <button
                  type="button"
                  className="v31-btn"
                  disabled={loadingFriendsList || !rustBridge.isDesktop}
                  onClick={loadFriendsForTrusted}
                >
                  <RefreshCw size={12} className={loadingFriendsList ? 'spin-ico' : ''} />
                  Odśwież
                </button>
              </div>

              <div className="v31-setting-row" style={{ margin: 0 }}>
                <span className="v31-setting-title" style={{ fontSize: 12.5 }}>Auto-Zaproszenie do otwartego lobby</span>
                <SwitchBtn
                  on={Boolean(settings.autoInviteTrustedFriends)}
                  onToggle={() => set('autoInviteTrustedFriends', !settings.autoInviteTrustedFriends)}
                  label="Auto-Zaproszenie"
                />
              </div>

              <div className="v31-setting-row" style={{ margin: 0 }}>
                <span className="v31-setting-title" style={{ fontSize: 12.5 }}>Auto-Dołączenie do zaproszeń</span>
                <SwitchBtn
                  on={Boolean(settings.autoJoinTrustedFriends)}
                  onToggle={() => set('autoJoinTrustedFriends', !settings.autoJoinTrustedFriends)}
                  label="Auto-Dołączenie"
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
          </>
        )}

      </div>

      {/* UPDATE PROGRESS MODAL (RADIX DIALOG) */}
      <Dialog open={Boolean(installingUpdate && updateProgress)}>
        <DialogContent
          size="sm"
          className="p-5 flex flex-col gap-3.5"
          overlayClassName="z-[9980]"
          style={{ zIndex: 9990 }}
          aria-describedby={undefined}
          onInteractOutside={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => e.preventDefault()}
        >
          <div className="flex items-center gap-3">
            <BrandLogo size={32} />
            <DialogTitle className="text-[15px] font-extrabold text-[var(--ch-fg)]">
              Aktualizacja ChaosHub {updateInfo?.latestVersion ? `v${updateInfo.latestVersion}` : ''}
            </DialogTitle>
          </div>
          <div className="v31-update-track">
            <div
              className="v31-update-fill"
              style={{ width: `${Math.max(4, Math.min(100, Number(updateProgress?.pct || 0)))}%` }}
            />
          </div>
          <div className="flex items-center justify-between gap-2 text-[12px]">
            <span className="text-[var(--ch-muted)]">{updateProgress?.message}</span>
            <strong className="text-[var(--ch-accent)] tabular-nums">{updateProgress?.pct || 0}%</strong>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default React.memo(SettingsTab);
