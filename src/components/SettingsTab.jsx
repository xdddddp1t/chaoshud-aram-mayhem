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
import { Card, Badge, Button, Dialog, DialogContent, DialogTitle } from './ui';
import { playSoftNotify } from '../engine/sfx';
import { isVerifiedDevRank } from '../utils/rankUtils';
import { cn } from '../lib/utils';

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
          <code
            key={nextKey()}
            className="rounded-[4px] bg-white/[0.08] px-1 py-[1px] font-mono text-[11px] text-[var(--ch-fg)]"
          >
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
          <strong key={kid} className="font-bold text-[var(--ch-fg)]">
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
          href={link[2]}
          target="_blank"
          rel="noreferrer"
          className="text-[var(--ch-accent)] hover:underline"
        >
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
      const level = h[1].length;
      nodes.push(
        <div
          key={`h-${i}`}
          className={cn(
            'font-extrabold text-[var(--ch-fg)] mt-2 mb-1',
            level <= 2 ? 'text-[13px]' : 'text-[12px]'
          )}
        >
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
          <div key={`t-${start}`} className="overflow-x-auto my-1.5 rounded-[8px] border border-solid border-[var(--ch-border)]">
            <table className="w-full border-collapse text-[11.5px]">
              <thead>
                <tr className="bg-white/[0.04]">
                  {head.map((c, ci) => (
                    <th
                      key={ci}
                      className="text-left px-2.5 py-1.5 font-bold text-[var(--ch-fg)] border-0 border-b border-solid border-[var(--ch-border)]"
                    >
                      {renderInlineMarkdown(c, `th-${start}-${ci}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              {body.length > 0 && (
                <tbody>
                  {body.map((r, ri) => (
                    <tr key={ri}>
                      {r.map((c, ci) => (
                        <td
                          key={ci}
                          className="px-2.5 py-1.5 text-[var(--ch-secondary)] border-0 border-b border-solid border-[var(--ch-border)] last:border-b-0"
                        >
                          {renderInlineMarkdown(c, `td-${start}-${ri}-${ci}`)}
                        </td>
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
        <div key={`b-${i}`} className="flex items-start gap-2 text-[12px] text-[var(--ch-secondary)] leading-relaxed my-0.5">
          <span className="text-[var(--ch-accent)] font-bold shrink-0">•</span>
          <span>{renderInlineMarkdown(t.replace(/^[-*•]\s+/, ''), `b-${i}`)}</span>
        </div>
      );
      i++;
      continue;
    }
    nodes.push(
      <p key={`p-${i}`} className="m-0 my-1 text-[12px] text-[var(--ch-secondary)] leading-relaxed">
        {renderInlineMarkdown(t, `p-${i}`)}
      </p>
    );
    i++;
  }
  return <div className="flex flex-col gap-0.5">{nodes}</div>;
}

function SegControl({ value, options, onChange }) {
  return (
    <div className="inline-flex items-center gap-0.5 rounded-[9px] border border-solid border-[var(--ch-border)] bg-[var(--ch-canvas)] p-[3px] box-border flex-wrap">
      {options.map(([id, label]) => (
        <button
          key={String(id)}
          type="button"
          onClick={() => onChange(id)}
          className={cn(
            'h-[26px] px-2.5 rounded-[6px] border-0 text-[11.5px] font-bold cursor-pointer transition-colors whitespace-nowrap',
            value === id
              ? 'bg-[var(--ch-accent)] text-[var(--ch-accent-fg)]'
              : 'bg-transparent text-[var(--ch-secondary)] hover:text-[var(--ch-fg)]'
          )}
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
      role="switch"
      aria-checked={Boolean(on)}
      aria-label={label}
      onClick={onToggle}
      className={cn(
        'relative inline-flex items-center w-[42px] h-[24px] rounded-full border border-solid p-0 cursor-pointer transition-colors shrink-0 box-border',
        on
          ? 'border-[var(--ch-accent)] bg-[var(--ch-accent)]'
          : 'border-[var(--ch-border-strong)] bg-white/[0.12]'
      )}
    >
      <span
        data-switch-knob="true"
        className={cn(
          'block w-[16px] h-[16px] rounded-full shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-transform duration-150',
          on
            ? 'translate-x-[21px] bg-[var(--ch-accent-fg)]'
            : 'translate-x-[3px] bg-white/90'
        )}
      />
    </button>
  );
}

function SettingRow({ children, className }) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-3 flex-wrap rounded-ch-card border border-solid border-[var(--ch-border)] bg-[var(--ch-card)] px-4 py-3 box-border',
        className
      )}
    >
      {children}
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
  onSetSimPartySize = null,
  verifiedRank = 'free'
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
  const skillStyle = settings.skillOverlayStyle || 'slot_border';

  const isDevAuthorized =
    Boolean(settings.developerMode) || isVerifiedDevRank(verifiedRank);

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

  const chipClass = (active) =>
    cn(
      'inline-flex items-center justify-center gap-1.5 h-[28px] px-2.5 rounded-[8px] border border-solid text-[11.5px] font-bold cursor-pointer transition-colors whitespace-nowrap',
      active
        ? 'border-[var(--ch-accent)] bg-[var(--ch-accent)] text-[var(--ch-accent-fg)]'
        : 'border-[var(--ch-border-mid)] bg-[var(--ch-elevated)] text-[var(--ch-secondary)] hover:text-[var(--ch-fg)] hover:border-[var(--ch-border-strong)]'
    );

  return (
    <div className="tab-view-enter grid grid-cols-1 md:grid-cols-[184px_minmax(0,1fr)] gap-3.5 items-start h-[calc(100vh-110px)] min-h-0 overflow-hidden box-border">
      {/* FIXED TOP-ANCHORED LEFT MENU */}
      <aside
        role="tablist"
        aria-label="Kategorie ustawień"
        className="rounded-ch-card border border-solid border-[var(--ch-border)] bg-[var(--ch-card)] p-2 flex flex-col gap-1 self-start box-border"
      >
        {navItems.map(([id, label, IconComp]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeCat === id}
            onClick={() => selectCategory(id)}
            className={cn(
              'w-full h-[36px] px-2.5 rounded-[9px] border-0 text-[12.5px] flex items-center gap-2.5 cursor-pointer text-left transition-colors',
              activeCat === id
                ? 'bg-[var(--ch-accent)] text-[var(--ch-accent-fg)] font-extrabold'
                : 'bg-transparent text-[var(--ch-secondary)] font-semibold hover:bg-[var(--ch-elevated)] hover:text-[var(--ch-fg)]'
            )}
          >
            <IconComp size={15} className="shrink-0" />
            <span className="truncate">{label}</span>
          </button>
        ))}

        <div
          title="Wszystkie ustawienia zapisują się automatycznie na dysku i przed zamknięciem aplikacji"
          className={cn(
            'mt-1.5 flex items-center gap-1.5 rounded-[8px] border border-solid px-2.5 py-1.5 text-[11px] font-bold transition-colors',
            savedFlash
              ? 'border-[#34d399]/60 bg-[#10b981]/18 text-[#6ee7b7]'
              : 'border-[var(--ch-border)] bg-[var(--ch-canvas)] text-[var(--ch-muted)]'
          )}
        >
          <CheckCircle2 size={12} className="shrink-0" />
          <span>{savedFlash ? 'Zapisano!' : 'Auto-zapis OK'}</span>
        </div>
      </aside>

      {/* INDEPENDENTLY SCROLLABLE RIGHT PANE */}
      <div
        ref={paneRef}
        className="flex flex-col gap-2.5 min-w-0 min-h-0 h-full overflow-y-auto pr-1 pb-4 box-border"
      >
        {/* 1. WYGLĄD (1:1 z v0.69.3) */}
        {activeCat === 'appearance' && (
          <>
            <Card className="p-3.5 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 text-[13.5px] font-extrabold text-[var(--ch-fg)]">
                  <Palette size={14} className="text-[var(--ch-accent)]" /> Gotowe motywy
                </span>
                <span className="text-[11px] text-[var(--ch-muted)]">
                  1 klik ustawia tło, karty, akcent i klimat Lobby
                </span>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                {THEME_BUNDLES.map((b) => {
                  const isActive =
                    (settings.surfacePreset || 'cinematic') === b.surfacePreset &&
                    (settings.accentTheme || 'white') === b.accentTheme;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      aria-label={`Motyw ${b.name}`}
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
                      className="flex flex-col gap-1.5 p-1.5 rounded-[10px] border border-solid cursor-pointer text-left transition-all box-border"
                      style={{
                        borderWidth: isActive ? '1.5px' : '1px',
                        borderColor: isActive ? b.accent : 'var(--ch-border-mid)',
                        background: isActive
                          ? `linear-gradient(180deg, ${b.card}, ${b.canvas})`
                          : 'rgba(255,255,255,0.025)',
                        boxShadow: isActive
                          ? `0 0 0 1px ${b.accent}44, 0 6px 18px rgba(0,0,0,0.36)`
                          : 'none'
                      }}
                    >
                      <div
                        className="relative h-[38px] rounded-[7px] overflow-hidden p-1.5 flex flex-col justify-between box-border"
                        style={{
                          background: `radial-gradient(circle at 80% 10%, ${b.accent}38, transparent 58%), ${b.canvas}`,
                          border: '1px solid rgba(255,255,255,0.08)'
                        }}
                      >
                        <div className="flex items-center justify-between">
                          <span className="w-[22px] h-[4px] rounded-full bg-white/30" />
                          <span
                            className="w-[8px] h-[8px] rounded-full"
                            style={{ background: b.accent }}
                          />
                        </div>
                        <div className="flex gap-1 items-center">
                          <span
                            className="flex-1 h-[14px] rounded-[4px]"
                            style={{
                              background: b.card,
                              border: '1px solid rgba(255,255,255,0.08)'
                            }}
                          />
                          <span
                            className="w-[22px] h-[14px] rounded-[4px]"
                            style={{ background: b.accent }}
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-1 min-w-0">
                        <div className="min-w-0">
                          <div className="text-[12px] font-extrabold text-[var(--ch-fg)] truncate">
                            {b.name}
                          </div>
                          <div className="text-[10px] text-[var(--ch-muted)] truncate">
                            {b.tag}
                          </div>
                        </div>
                        {isActive && (
                          <span
                            className="w-[17px] h-[17px] rounded-full inline-flex items-center justify-center shrink-0"
                            style={{ background: b.accent, color: '#0b0e14' }}
                          >
                            <Check size={11} strokeWidth={3} />
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </Card>

            {/* 2. TŁO ZAKŁADKI GRA / LOBBY + POWIERZCHNIA */}
            <Card className="p-3.5 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[13.5px] font-extrabold text-[var(--ch-fg)]">
                  Tło zakładki Gra / Lobby
                </span>
                <span className="text-[11.5px] text-[var(--ch-muted)]">
                  Pełne tło edge-to-edge
                </span>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {[
                  ['spirit_blossom', 'Spirit Blossom'],
                  ['theme_gradient', 'Gradient z motywu'],
                  ['custom', 'Własna tapeta']
                ].map(([mode, lbl]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => set('lobbyBgMode', mode)}
                    className={cn(
                      chipClass((settings.lobbyBgMode || 'spirit_blossom') === mode),
                      'h-[30px] px-3'
                    )}
                  >
                    {lbl}
                  </button>
                ))}
                <label className="inline-flex items-center justify-center gap-1.5 h-[30px] px-3 rounded-ch-ctrl border border-solid border-[var(--ch-border-mid)] bg-[var(--ch-elevated)] text-[12px] font-semibold text-[var(--ch-fg)] hover:bg-[var(--ch-subtle)] cursor-pointer transition-colors">
                  <Upload size={12} /> Wybierz obrazek
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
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
                  <Button
                    variant="secondary"
                    size="sm"
                    className="h-[30px]"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        lobbyBgMode: 'spirit_blossom',
                        customLobbyBgDataUrl: ''
                      })
                    }
                  >
                    <X size={12} /> Usuń tapetę
                  </Button>
                )}
              </div>

              <div className="flex items-center justify-between gap-4 pt-2 border-0 border-t border-solid border-[var(--ch-border)]">
                <span className="text-[12.5px] font-bold text-[var(--ch-fg)] whitespace-nowrap">
                  Widoczność tła Lobby
                </span>
                <div className="flex items-center gap-2.5 flex-1 max-w-[320px]">
                  <input
                    type="range"
                    min={40}
                    max={100}
                    step={2}
                    value={Number(settings.lobbyBgOpacity ?? 78)}
                    onChange={(e) => set('lobbyBgOpacity', Number(e.target.value))}
                    className="ch-range flex-1"
                    style={{ '--range-pct': `${((Number(settings.lobbyBgOpacity ?? 78) - 40) / 60) * 100}%` }}
                  />
                  <span className="text-[12px] font-extrabold text-[var(--ch-fg)] min-w-[36px] text-right tabular-nums">
                    {Number(settings.lobbyBgOpacity ?? 78)}%
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 border-0 border-t border-solid border-[var(--ch-border)] flex-wrap">
                <span className="text-[12.5px] font-bold text-[var(--ch-fg)]">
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

              <div className="flex items-center justify-between gap-3 pt-2 border-0 border-t border-solid border-[var(--ch-border)] flex-wrap">
                <span className="text-[12.5px] font-bold text-[var(--ch-fg)]">
                  Własne kolory tła i kart
                </span>
                <div className="flex items-center gap-3 flex-wrap">
                  <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--ch-secondary)] cursor-pointer">
                    <span>Tło</span>
                    <span
                      className="relative w-[22px] h-[22px] rounded-[6px] border border-solid border-white/30 overflow-hidden inline-block shrink-0"
                      style={{ background: settings.customCanvasHex || '#111214' }}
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
                        className="absolute -inset-1 w-8 h-8 opacity-0 cursor-pointer"
                      />
                    </span>
                    <span className="tabular-nums">{settings.customCanvasHex || '#111214'}</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--ch-secondary)] cursor-pointer">
                    <span>Karty</span>
                    <span
                      className="relative w-[22px] h-[22px] rounded-[6px] border border-solid border-white/30 overflow-hidden inline-block shrink-0"
                      style={{ background: settings.customCardHex || '#1e1f22' }}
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
                        className="absolute -inset-1 w-8 h-8 opacity-0 cursor-pointer"
                      />
                    </span>
                    <span className="tabular-nums">{settings.customCardHex || '#1e1f22'}</span>
                  </label>
                  {(settings.surfacePreset || 'cinematic') === 'custom' && (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="h-[26px] text-[11px]"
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
                    </Button>
                  )}
                </div>
              </div>
            </Card>

            {/* 3. KOLOR AKCENTU (APLIKACJA + RAMKA QWER) */}
            <Card className="p-3.5 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[13px] font-extrabold text-[var(--ch-fg)]">
                  Kolor akcentu (aplikacja + QWER)
                </span>
                <span className="text-[11px] text-[var(--ch-muted)]">
                  Natychmiastowy efekt w UI i nakładce
                </span>
              </div>
              <div className="flex items-center gap-1 flex-wrap">
                {ACCENT_PRESETS.map((a) => {
                  const active = (settings.accentTheme || 'white') === a.id;
                  const lbl = a.label || a.name || a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      title={lbl}
                      aria-label={lbl}
                      onClick={() => set('accentTheme', a.id)}
                      className={cn(chipClass(active), 'h-[26px] gap-1 px-2 text-[11px]')}
                    >
                      <span
                        className="w-[11px] h-[11px] rounded-full inline-block shrink-0"
                        style={{
                          background:
                            a.hex ||
                            (a.id === 'custom'
                              ? settings.customAccentHex || '#e6c88a'
                              : 'linear-gradient(135deg, #e6c88a, #f472b6)'),
                          border: active
                            ? '1.5px solid rgba(0,0,0,0.45)'
                            : '1px solid rgba(255,255,255,0.28)'
                        }}
                      />
                      <span>{lbl}</span>
                    </button>
                  );
                })}
                {(settings.accentTheme || 'white') === 'custom' && (
                  <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--ch-secondary)] cursor-pointer ml-1">
                    <input
                      type="color"
                      value={settings.customAccentHex || '#e6c88a'}
                      onChange={(e) => set('customAccentHex', e.target.value)}
                      className="w-7 h-6 border-0 bg-transparent cursor-pointer p-0"
                    />
                    <span className="tabular-nums">{settings.customAccentHex || '#e6c88a'}</span>
                  </label>
                )}
              </div>
            </Card>
          </>
        )}

        {/* 2. NAKŁADKA HUD */}
        {activeCat === 'hud' && (
          <Card className="p-4 flex flex-col gap-3.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 text-[14.5px] font-extrabold text-[var(--ch-fg)]">
                <Monitor size={15} className="text-[var(--ch-accent)]" /> Nakładka HUD w grze
              </span>
              <div className="flex items-center gap-1.5 flex-wrap">
                {onAutoCalibrateSkillHud && (() => {
                  const scalePct = Number.isFinite(lolHudInfo?.globalScalePct)
                    ? Math.round(lolHudInfo.globalScalePct)
                    : Number.isFinite(lolHudInfo?.globalScale)
                    ? Math.round(lolHudInfo.globalScale * 100)
                    : null;
                  return (
                    <Button variant="secondary" size="sm" onClick={onAutoCalibrateSkillHud}>
                      <Crosshair size={12} />
                      {lolHudInfo?.found && scalePct != null ? `Dopasuj (${scalePct}%)` : 'Dopasuj do LoL'}
                    </Button>
                  );
                })()}
                {(settings.developerMode || previewActive) && (
                  <Button
                    variant={previewActive ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={onTogglePreview}
                  >
                    <Monitor size={12} />
                    {previewActive ? 'Zamknij podgląd' : 'Podgląd na pulpicie'}
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="icon"
                  className="w-[28px] h-[26px]"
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
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.9fr)] gap-4 items-center">
              {/* LIVE HUD MONITOR PREVIEW */}
              <div
                className="relative h-[228px] rounded-[12px] border border-solid border-[var(--ch-border-strong)] overflow-hidden"
                style={{
                  background:
                    'radial-gradient(ellipse 70% 55% at 50% 42%, rgba(var(--ch-accent-rgb), 0.14), transparent 70%), linear-gradient(180deg, #0b111c 0%, #090b10 100%)'
                }}
              >
                <div
                  className="absolute left-1/2 top-[34%] flex items-stretch gap-2 origin-center transition-transform"
                  style={{
                    transform: `translate(-50%, -50%) scale(${(settings.hudScale || 100) / 100})`
                  }}
                >
                  {[
                    { name: 'Piekielny Przewodnik', tier: 'S+', score: '94/100', sub: 'Pasywka + Erozja', best: true },
                    { name: 'Erozja', tier: 'S', score: '86/100', sub: 'Combo: Podpalenie' },
                    { name: 'Brylant', tier: 'C', score: '51/100', sub: '↻ REROLL', reroll: true }
                  ].map((c) => (
                    <div
                      key={c.name}
                      className="w-[104px] rounded-[9px] border border-solid p-2 flex flex-col gap-1 items-center text-center shadow-[0_8px_22px_rgba(0,0,0,0.65)]"
                      style={{
                        borderColor: c.best
                          ? 'var(--ch-accent)'
                          : c.reroll
                          ? 'rgba(244,63,94,0.45)'
                          : 'rgba(200,170,110,0.32)',
                        background: c.best
                          ? 'linear-gradient(180deg, rgba(32,26,17,0.96), rgba(16,14,11,0.96))'
                          : 'rgba(18,16,14,0.92)'
                      }}
                    >
                      <span
                        className="rounded-[5px] px-1.5 py-[2px] text-[8.5px] font-black leading-none"
                        style={{
                          color: c.best ? 'var(--ch-accent-fg)' : c.reroll ? '#fda4af' : 'var(--ch-accent)',
                          background: c.best ? 'var(--ch-accent)' : 'rgba(230,200,138,0.14)'
                        }}
                      >
                        {c.tier} · {c.score}
                      </span>
                      <span className="text-[10px] font-bold text-[#f0e6d2] leading-tight">
                        {c.name}
                      </span>
                      <span
                        className="text-[8.5px] font-bold mt-auto"
                        style={{ color: c.reroll ? '#fda4af' : 'var(--ch-accent)' }}
                      >
                        {c.sub}
                      </span>
                    </div>
                  ))}
                </div>

                {/* QWER DOCK PREVIEW */}
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-[10px] border border-solid border-white/10 bg-black/75 px-3 py-2 flex items-center gap-1.5">
                  {['Q', 'W', 'E', 'R'].map((k) => {
                    const isTarget = k === 'W';
                    return (
                      <div
                        key={k}
                        className={cn(
                          'relative w-[34px] h-[34px] rounded-[7px] border border-solid flex items-center justify-center text-[12px] font-black',
                          isTarget
                            ? 'border-[var(--ch-accent)] bg-white/[0.08] text-[var(--ch-accent)]'
                            : 'border-white/15 bg-white/[0.04] text-white/60'
                        )}
                      >
                        {isTarget && skillStyle === 'slot_border' && (
                          <div className="absolute -inset-[2px] rounded-[8px] border-2 border-solid border-[var(--ch-accent)] shadow-[0_0_12px_rgba(var(--ch-accent-rgb),0.5)] pointer-events-none">
                            <span className="absolute -top-[18px] left-1/2 -translate-x-1/2 rounded-[4px] bg-[var(--ch-accent)] px-1 py-[1px] text-[8.5px] font-black text-[var(--ch-accent-fg)] whitespace-nowrap leading-none">
                              ▲ W
                            </span>
                          </div>
                        )}
                        {isTarget && skillStyle === 'arrow_glow' && (
                          <span className="absolute -top-[20px] left-1/2 -translate-x-1/2 rounded-[4px] border border-solid border-[var(--ch-accent)] bg-[#0a0b10] px-1 py-[1px] text-[8.5px] font-black text-[var(--ch-accent)] whitespace-nowrap leading-none">
                            ▲ W
                          </span>
                        )}
                        {isTarget && skillStyle === 'bar' && (
                          <span className="absolute -bottom-[5px] inset-x-0 h-[3px] rounded-full bg-[var(--ch-accent)] shadow-[0_0_8px_rgba(var(--ch-accent-rgb),0.7)]" />
                        )}
                        <span>{k}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-3 min-w-0">
                <div>
                  <div className="text-[11.5px] font-extrabold uppercase tracking-[0.05em] text-[var(--ch-muted)] mb-1.5">
                    Podświetlenie Q / W / E / R
                  </div>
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
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11.5px] font-extrabold uppercase tracking-[0.05em] text-[var(--ch-muted)]">
                      Skala kart
                    </span>
                    <strong className="text-[12px] text-[var(--ch-fg)] tabular-nums">
                      {settings.hudScale || 100}%
                    </strong>
                  </div>
                  <input
                    type="range"
                    min={75}
                    max={120}
                    step={5}
                    value={settings.hudScale || 100}
                    onChange={(e) => set('hudScale', Number(e.target.value))}
                    className="ch-range"
                    style={{ '--range-pct': `${((Number(settings.hudScale || 100) - 75) / 45) * 100}%` }}
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11.5px] font-extrabold uppercase tracking-[0.05em] text-[var(--ch-muted)]">
                    Pasek informacji
                  </span>
                  <button
                    type="button"
                    className={chipClass(settings.capsulePos === 'hidden')}
                    onClick={() => set('capsulePos', settings.capsulePos === 'hidden' ? 'top-left' : 'hidden')}
                  >
                    <EyeOff size={12} />
                    {settings.capsulePos === 'hidden' ? 'Ukryty' : 'Ukryj'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11.5px] font-extrabold uppercase tracking-[0.05em] text-[var(--ch-muted)]">
                    Język nazw
                  </span>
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

                <div className="flex items-center justify-between gap-2 pt-1 border-0 border-t border-solid border-[var(--ch-border)]">
                  <span className="text-[11.5px] font-bold text-[var(--ch-fg)]">
                    Wyróżniaj najwyższą ocenę (złota ramka / ★)
                  </span>
                  <SwitchBtn
                    on={settings.highlightTopCard !== false}
                    onToggle={() => set('highlightTopCard', settings.highlightTopCard === false)}
                    label="Wyróżniaj najwyższą ocenę"
                  />
                </div>
              </div>
            </div>
          </Card>
        )}

        {/* 3. AUTOMATYZACJA */}
        {activeCat === 'automation' && (
          <>
            {[
              ['autoRecordCards', 'Auto-zapis kart', settings.autoRecordCards !== false, () => set('autoRecordCards', settings.autoRecordCards === false)],
              ['autoExportItemSet', 'Eksport zestawów przedmiotów do LoL', Boolean(settings.autoExportItemSet), () => set('autoExportItemSet', !settings.autoExportItemSet)],
              ['enableNotifications', 'Powiadomienia faz meczu', settings.enableNotifications !== false, () => set('enableNotifications', settings.enableNotifications === false)]
            ].map(([k, title, on, toggle]) => (
              <SettingRow key={k}>
                <span className="text-[13px] font-bold text-[var(--ch-fg)]">{title}</span>
                <SwitchBtn on={on} onToggle={toggle} label={title} />
              </SettingRow>
            ))}

            <Card className="p-4 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <div className="text-[13px] font-bold text-[var(--ch-fg)]">
                    Discord Rich Presence
                  </div>
                  <div className="text-[11.5px] text-[var(--ch-muted)] mt-0.5">
                    {discordStatus?.connected ? 'Połączono z Discord' : 'Status aktywności ARAM: Mayhem'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {settings.discordUser ? (
                    <Button variant="secondary" size="sm" onClick={onDiscordLogout}>
                      <LogOut size={12} /> {settings.discordUser.globalName || settings.discordUser.username}
                    </Button>
                  ) : (
                    onDiscordLogin && (
                      <Button variant="secondary" size="sm" disabled={discordLoggingIn} onClick={onDiscordLogin}>
                        <LogIn size={12} /> {discordLoggingIn ? 'Logowanie...' : 'Zaloguj Discord'}
                      </Button>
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
                <div className="flex items-center gap-2 pt-2.5 border-0 border-t border-solid border-[var(--ch-border)] flex-wrap">
                  <button
                    type="button"
                    className={chipClass(settings.discordShowChampion !== false)}
                    onClick={() => applyDiscordRpc({ discordShowChampion: settings.discordShowChampion === false })}
                  >
                    Pokazuj bohatera
                  </button>
                  <button
                    type="button"
                    className={chipClass(settings.discordShowKda !== false)}
                    onClick={() => applyDiscordRpc({ discordShowKda: settings.discordShowKda === false })}
                  >
                    Pokazuj KDA i czas
                  </button>
                </div>
              )}
            </Card>
          </>
        )}

        {/* 4. POKÓJ & OWNER */}
        {activeCat === 'owner' && (
          <>
            <SettingRow>
              <span className="text-[13px] font-bold text-[var(--ch-fg)]">
                Limit miejsc w pokoju
              </span>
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
            </SettingRow>

            {[
              ['ownerDefaultEveryoneCanStart', 'Wspólny Lider (każdy uruchamia kolejkę)', true],
              ['ownerAutoLockRoom', 'Auto-blokada po zapełnieniu slotów', false],
              ['ownerAllowMemberPings', 'Odbieraj pingi gotowości z pokoju', true],
              ['ownerPingSound', 'Dźwięk przy odbiorze Pingu', true],
              ['ownerAllowBuildShare', 'Przyjmuj udostępnione buildy z party', true]
            ].map(([key, title, defVal]) => {
              const isOn = settings[key] !== undefined ? Boolean(settings[key]) : defVal;
              return (
                <SettingRow key={key}>
                  <span className="text-[13px] font-bold text-[var(--ch-fg)]">{title}</span>
                  <SwitchBtn on={isOn} onToggle={() => set(key, !isOn)} label={title} />
                </SettingRow>
              );
            })}

            <Card className="p-4 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[13px] font-bold text-[var(--ch-fg)]">
                  Zaufani znajomi (Auto-Zaproszenie / Dołączenie)
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={loadingFriendsList || !rustBridge.isDesktop}
                  onClick={loadFriendsForTrusted}
                >
                  <RefreshCw size={12} className={loadingFriendsList ? 'ch-spin' : ''} />
                  Odśwież
                </Button>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-[10px] border border-solid border-[var(--ch-border)] bg-[var(--ch-canvas)] px-3.5 py-2.5">
                <span className="text-[12.5px] font-semibold text-[var(--ch-fg)]">
                  Auto-Zaproszenie do otwartego lobby
                </span>
                <SwitchBtn
                  on={Boolean(settings.autoInviteTrustedFriends)}
                  onToggle={() => set('autoInviteTrustedFriends', !settings.autoInviteTrustedFriends)}
                  label="Auto-Zaproszenie"
                />
              </div>

              <div className="flex items-center justify-between gap-3 rounded-[10px] border border-solid border-[var(--ch-border)] bg-[var(--ch-canvas)] px-3.5 py-2.5">
                <span className="text-[12.5px] font-semibold text-[var(--ch-fg)]">
                  Auto-Dołączenie do zaproszeń
                </span>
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
                  <div className="flex flex-col gap-2 pt-2.5 border-0 border-t border-solid border-[var(--ch-border)]">
                    <span className="text-[11px] font-extrabold uppercase tracking-[0.05em] text-[var(--ch-muted)]">
                      Wybrani zaufani znajomi ({trustedList.length})
                    </span>
                    {trustedList.length > 0 ? (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {trustedList.map((puuid) => {
                          const liveF = friendMap.get(puuid);
                          const lbl = liveF?.gameName || labelsMap[puuid] || `Znajomy (${puuid.slice(0, 6)})`;
                          return (
                            <button
                              key={puuid}
                              type="button"
                              className={cn(chipClass(true), 'h-[26px]')}
                              title="Kliknij, aby usunąć z listy zaufanych"
                              onClick={() => toggleTrustedPuuid(puuid, lbl)}
                            >
                              ★ {lbl} <X size={11} />
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <span className="text-[11.5px] text-[var(--ch-muted)]">
                        Brak wybranych znajomych — kliknij znajomego poniżej lub tarczę w Lobby.
                      </span>
                    )}

                    {lolFriendsList.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {lolFriendsList
                          .filter((f) => f.puuid && !trustedList.includes(f.puuid))
                          .slice(0, 12)
                          .map((f) => (
                            <button
                              key={f.puuid}
                              type="button"
                              className={cn(chipClass(false), 'h-[25px]')}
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
            </Card>
          </>
        )}

        {/* 5. ZAAWANSOWANE */}
        {activeCat === 'advanced' && (
          <>
            <SettingRow>
              <div>
                <div className="text-[13px] font-bold text-[var(--ch-fg)]">Auto-Akceptuj mecz</div>
                <div className="text-[11.5px] text-[var(--ch-muted)] mt-0.5">Opcjonalne (na własną odpowiedzialność)</div>
              </div>
              <SwitchBtn
                on={Boolean(settings.autoAcceptMatch)}
                onToggle={() => setRisk('autoAcceptMatch', !settings.autoAcceptMatch)}
                label="Auto-Akceptuj"
              />
            </SettingRow>

            <SettingRow>
              <div>
                <div className="text-[13px] font-bold text-[var(--ch-fg)]">Auto-Pick ulubionych</div>
                <div className="text-[11.5px] text-[var(--ch-muted)] mt-0.5">Opcjonalne (wyłącznie ARAM: Mayhem)</div>
              </div>
              <SwitchBtn
                on={Boolean(settings.autoPickFavorites)}
                onToggle={() => setRisk('autoPickFavorites', !settings.autoPickFavorites)}
                label="Auto-Pick"
              />
            </SettingRow>

            <SettingRow>
              <span className="text-[13px] font-bold text-[var(--ch-fg)]">
                Szybki powrót do lobby po meczu
              </span>
              <SwitchBtn
                on={Boolean(settings.fastReturnToLobby)}
                onToggle={() => setRisk('fastReturnToLobby', !settings.fastReturnToLobby)}
                label="Szybki powrót do lobby"
              />
            </SettingRow>

            <SettingRow>
              <span className="text-[13px] font-bold text-[var(--ch-fg)]">FPS HUD</span>
              <SegControl
                value={settings.perfMode || 'eco_30'}
                options={[
                  ['ultra_eco', 'Ultra Eco'],
                  ['eco_30', 'Eco 30'],
                  ['smooth_60', '60 FPS']
                ]}
                onChange={(v) => set('perfMode', v)}
              />
            </SettingRow>

            <SettingRow>
              <span className="text-[13px] font-bold text-[var(--ch-fg)]">Itemy HUD</span>
              <SegControl
                value={settings.itemSynergyMode || 'hover'}
                options={[
                  ['hover', 'Po najechaniu'],
                  ['always', 'Zawsze'],
                  ['hidden', 'Ukryte']
                ]}
                onChange={(v) => set('itemSynergyMode', v)}
              />
            </SettingRow>

            <SettingRow>
              <span className="text-[13px] font-bold text-[var(--ch-fg)]">Tryb OCR</span>
              <SegControl
                value={settings.scanSpeed || 'balanced'}
                options={[
                  ['eco', 'Oszczędny'],
                  ['balanced', 'Zrównoważony'],
                  ['fast', 'Szybki']
                ]}
                onChange={(v) => set('scanSpeed', v)}
              />
            </SettingRow>

            <SettingRow>
              <span className="text-[13px] font-bold text-[var(--ch-fg)]">
                Widoczność podświetlenia Q / W / E / R
              </span>
              <SegControl
                value={settings.skillOverlayMode || 'on_levelup'}
                options={[
                  ['on_levelup', 'Przy awansie'],
                  ['always', 'Zawsze'],
                  ['hidden', 'Ukryte']
                ]}
                onChange={(v) => set('skillOverlayMode', v)}
              />
            </SettingRow>

            <SettingRow>
              <span className="text-[13px] font-bold text-[var(--ch-fg)]">
                Dźwięki i Uczenie stylu
              </span>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  className={chipClass(settings.soundEffects !== false)}
                  onClick={() => set('soundEffects', settings.soundEffects === false)}
                >
                  Dźwięki
                </button>
                <button
                  type="button"
                  className={chipClass(settings.enablePersonalLearning !== false)}
                  onClick={() => set('enablePersonalLearning', settings.enablePersonalLearning === false)}
                >
                  Uczenie stylu
                </button>
                <button
                  type="button"
                  className={chipClass(Boolean(settings.communityStatsConsent))}
                  onClick={() => set('communityStatsConsent', !settings.communityStatsConsent)}
                >
                  Meta społeczności
                </button>
                <Button
                  variant="secondary"
                  size="sm"
                  className="h-[28px]"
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
                  <RefreshCw size={12} className={metaSyncing ? 'ch-spin' : ''} /> Meta
                </Button>
              </div>
            </SettingRow>

            <SettingRow>
              <span className="text-[13px] font-bold text-[var(--ch-fg)]">
                Rozmiar okna (16:9)
              </span>
              <div className="flex items-center gap-2 flex-wrap">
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
                  <Button variant="secondary" size="sm" className="h-[32px]" onClick={onOpenOnboarding}>
                    <Sparkles size={12} /> Kreator
                  </Button>
                )}
              </div>
            </SettingRow>

            <SettingRow>
              <span className="text-[13px] font-bold text-[var(--ch-fg)]">
                Kopia zapasowa i Reset
              </span>
              <div className="flex items-center gap-1.5 flex-wrap">
                <Button variant="secondary" size="sm" className="h-[30px]" onClick={handleExportBackup}>
                  <Download size={12} /> Eksport
                </Button>
                <Button variant="secondary" size="sm" className="h-[30px]" onClick={() => importRef.current?.click()}>
                  <Upload size={12} /> Import
                </Button>
                <input
                  ref={importRef}
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={handleImportFile}
                />
                {onResetSettings && (
                  <Button variant="danger" size="sm" className="h-[30px]" onClick={onResetSettings}>
                    <RotateCcw size={12} /> Resetuj
                  </Button>
                )}
              </div>
            </SettingRow>
          </>
        )}

        {/* 6. AKTUALIZACJE */}
        {activeCat === 'updates' && (
          <>
            <Card className="p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <BrandLogo size={24} />
                  <span className="text-[13.5px] font-bold text-[var(--ch-fg)]">ChaosHub</span>
                  <Badge variant="default" className="h-[22px] text-[11px]">
                    v{updateInfo?.currentVersion || APP_VERSION}
                  </Badge>
                  {updateInfo?.updateAvailable ? (
                    <Badge variant="warning" className="h-[22px] text-[11px]">
                      Nowa: v{updateInfo.latestVersion}
                    </Badge>
                  ) : updateInfo?.message ? (
                    <span className="text-[12px] text-[var(--ch-muted)]">{updateInfo.message}</span>
                  ) : null}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="h-[30px]"
                    disabled={checkingUpdate || installingUpdate}
                    onClick={handleCheckUpdate}
                  >
                    <RefreshCw size={12} className={checkingUpdate ? 'ch-spin' : ''} />
                    {checkingUpdate ? 'Sprawdzam...' : 'Sprawdź'}
                  </Button>
                  {updateInfo?.updateAvailable && updateInfo?.hasVerifiedChecksum && (
                    <Button
                      variant="primary"
                      size="sm"
                      className="h-[30px]"
                      disabled={installingUpdate || (isMatchBusy && !settings.allowUpdateInMatch)}
                      onClick={() => handleInstallUpdate(false)}
                    >
                      <ArrowDownToLine size={12} />
                      {installingUpdate
                        ? 'Pobieram...'
                        : isMatchBusy && !settings.allowUpdateInMatch
                        ? 'Zablokowane w meczu'
                        : `Zainstaluj v${updateInfo.latestVersion}`}
                    </Button>
                  )}
                  {updateInfo?.updateAvailable && !updateInfo?.hasVerifiedChecksum && updateInfo?.releaseUrl && (
                    <Button
                      variant="primary"
                      size="sm"
                      className="h-[30px]"
                      onClick={() => rustBridge.openExternalUrl(updateInfo.releaseUrl)}
                    >
                      GitHub ↗
                    </Button>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 pt-2.5 border-0 border-t border-solid border-[var(--ch-border)]">
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="text-[13px] font-bold text-[var(--ch-fg)]">
                    Automatyczne aktualizacje (Auto-Update)
                  </span>
                  <span className="text-[12px] text-[var(--ch-muted)] leading-snug">
                    Automatycznie pobiera i instaluje nowe zweryfikowane wersje ChaosHub (SHA-256) poza meczem — nigdy nie przerywa gry ani Champ Select.
                  </span>
                </div>
                <SwitchBtn
                  on={Boolean(settings.autoUpdate)}
                  onToggle={() => set('autoUpdate', !settings.autoUpdate)}
                  label="Automatyczne aktualizacje (Auto-Update)"
                />
              </div>

              <div className="flex items-center justify-between gap-4 pt-2.5 border-0 border-t border-solid border-[var(--ch-border)]">
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="text-[13px] font-bold text-[var(--ch-fg)]">
                    Pozwalaj na aktualizacje w trakcie meczu
                  </span>
                  <span className="text-[12px] text-[var(--ch-muted)] leading-snug">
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
                <div className="flex items-center justify-between gap-3 flex-wrap rounded-[10px] border border-solid border-[#fbbf24]/45 bg-[#f59e0b]/10 p-3">
                  <span className="text-[12px] text-[#fde68a] leading-snug">
                    Jesteś w trakcie meczu — instalacja zrestartuje ChaosHub na ok. 3 sekundy (gra w LoL działa dalej). Kontynuować?
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button variant="secondary" size="sm" onClick={() => setConfirmInMatchUpdate(false)}>
                      Anuluj
                    </Button>
                    <Button variant="primary" size="sm" onClick={() => handleInstallUpdate(true)}>
                      Zainstaluj teraz
                    </Button>
                  </div>
                </div>
              )}

              {updateInfo?.updateAvailable && (
                <div className="rounded-[10px] border border-solid border-[var(--ch-border)] bg-[var(--ch-canvas)] p-3">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[12.5px] font-bold text-[var(--ch-fg)]">
                      Zmiany w v{updateInfo.latestVersion}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11.5px] text-[var(--ch-muted)]">
                      {updateInfo.hasVerifiedChecksum ? (
                        <CheckCircle2 size={12} color="#6ee7b7" />
                      ) : (
                        <AlertCircle size={12} color="#fbbf24" />
                      )}
                      {updateInfo.hasVerifiedChecksum ? 'SHA-256 OK' : 'Brak SHA-256'}
                    </span>
                  </div>
                  <ReleaseNotesView markdown={updateInfo.releaseNotes} />
                </div>
              )}
            </Card>

            <Card className="p-4 text-[12px] leading-relaxed text-[var(--ch-muted)]">
              ChaosHub isn&apos;t endorsed by Riot Games and doesn&apos;t reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
            </Card>
          </>
        )}

        {/* 7. DEWELOPER */}
        {isDevAuthorized && activeCat === 'developer' && (
          <>
            <Card className="p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 text-[14.5px] font-extrabold text-[#fcd34d]">
                  <Terminal size={15} /> Panel Dewelopera (DEV)
                </span>
                {settings.developerMode && (
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      set('developerMode', false);
                      selectCategory('appearance');
                    }}
                  >
                    Ukryj Tryb Dewelopera
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <Badge variant="default" className="h-[22px] text-[11px]">Faza LCU: {matchPhase}</Badge>
                <Badge variant="default" className="h-[22px] text-[11px]">Patch: {clientPatch || '—'}</Badge>
                <Badge variant="default" className="h-[22px] text-[11px]">DDragon: {ver}</Badge>
                <Badge variant="default" className="h-[22px] text-[11px]">Wersja: v{APP_VERSION}</Badge>
              </div>

              <div className="flex items-center justify-between gap-3 flex-wrap rounded-[10px] border border-solid border-[var(--ch-border)] bg-[var(--ch-canvas)] px-3.5 py-2.5">
                <span className="text-[12.5px] font-bold text-[var(--ch-fg)]">
                  Symulator Lobby (sloty graczy)
                </span>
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

              <div className="flex items-center gap-2 flex-wrap">
                {onTogglePreview && (
                  <Button
                    variant={previewActive ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={onTogglePreview}
                  >
                    <Monitor size={12} /> {previewActive ? 'Zamknij Symulator HUD' : 'Symulator HUD'}
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    playSoftNotify(true, false, settings.soundVolume);
                    if (onTestNotification) onTestNotification();
                  }}
                >
                  <Sparkles size={12} /> Test powiadomienia + dźwięku
                </Button>
                <Button variant="secondary" size="sm" disabled={ocrTesting} onClick={handleTestOcr}>
                  <ScanLine size={12} /> {ocrTesting ? 'Skanowanie...' : 'Testuj pHash / OCR'}
                </Button>
                {ocrDiag && (
                  <span className="text-[11.5px] text-[var(--ch-muted)]">
                    {ocrDiag.ok ? `OK (${ocrDiag.ms} ms, ${ocrDiag.items.length} slotów)` : 'Brak wykrytych kart'}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between gap-4 pt-2.5 border-0 border-t border-solid border-[var(--ch-border)]">
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="text-[13px] font-bold text-[var(--ch-fg)]">
                    Kanał Beta (pre-release)
                  </span>
                  <span className="text-[12px] text-[var(--ch-muted)]">
                    Testowe wydania pre-release z GitHuba.
                  </span>
                </div>
                <SwitchBtn
                  on={Boolean(settings.betaUpdateChannel)}
                  onToggle={() => set('betaUpdateChannel', !settings.betaUpdateChannel)}
                  label="Kanał Beta (pre-release)"
                />
              </div>
            </Card>

            <Card className="p-4 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <div className="text-[13px] font-bold text-[var(--ch-fg)]">
                    Historia wersji / Rollback (SHA-256)
                  </div>
                  <div className="text-[11.5px] text-[var(--ch-muted)] mt-0.5">
                    Cofnij lub przełącz się na dowolne z ostatnich 8 wydań GitHub Releases (każdy plik weryfikowany SHA-256).
                  </div>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={loadingReleases}
                  onClick={handleLoadReleaseHistory}
                >
                  <RefreshCw size={12} className={loadingReleases ? 'ch-spin' : ''} />
                  {loadingReleases ? 'Wczytuję...' : 'Wczytaj wersje'}
                </Button>
              </div>

              {rollbackTarget && (
                <div className="flex items-center justify-between gap-3 flex-wrap rounded-[10px] border border-solid border-[#fbbf24]/45 bg-[#f59e0b]/10 p-3">
                  <span className="text-[12px] text-[#fde68a]">
                    Zainstalować <strong>{rollbackTarget.tag}</strong>? ChaosHub zweryfikuje SHA-256 i zrestartuje się na ok. 3 s.
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button variant="secondary" size="sm" onClick={() => setRollbackTarget(null)}>
                      Anuluj
                    </Button>
                    <Button variant="primary" size="sm" onClick={() => handleConfirmRollback(rollbackTarget)}>
                      Potwierdź
                    </Button>
                  </div>
                </div>
              )}

              {releaseHistory.length > 0 ? (
                <div className="flex flex-col gap-1.5">
                  {releaseHistory.map((rel) => {
                    const sizeMb = rel.assetSizeBytes ? `${(rel.assetSizeBytes / (1024 * 1024)).toFixed(2)} MB` : '';
                    const dt = rel.publishedAt ? rel.publishedAt.slice(0, 10) : '';
                    return (
                      <div
                        key={rel.tag}
                        className="flex items-center justify-between gap-2 flex-wrap rounded-[10px] border border-solid border-[var(--ch-border)] bg-[var(--ch-canvas)] px-3 py-2"
                      >
                        <div className="flex items-center gap-2 flex-wrap">
                          <strong className="text-[13px] text-[var(--ch-fg)]">{rel.tag}</strong>
                          {rel.isCurrent && (
                            <Badge variant="accent" className="h-[20px] text-[10.5px]">Obecna</Badge>
                          )}
                          <Badge
                            variant={rel.prerelease ? 'warning' : 'success'}
                            className="h-[20px] text-[10.5px]"
                          >
                            {rel.prerelease ? 'Beta' : 'Stabilna'}
                          </Badge>
                          <span className="text-[11.5px] text-[var(--ch-muted)] tabular-nums">
                            {[dt, sizeMb].filter(Boolean).join(' · ')}
                          </span>
                        </div>
                        <Button
                          variant="secondary"
                          size="sm"
                          className="h-[28px] text-[11.5px]"
                          disabled={rel.isCurrent || !rel.hasExe || installingUpdate}
                          onClick={() => setRollbackTarget(rel)}
                        >
                          <ArrowDownToLine size={11} />
                          {rel.isCurrent ? 'Aktywna' : 'Cofnij / Zainstaluj'}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <span className="text-[12px] text-[var(--ch-muted)]">
                  Kliknij „Wczytaj wersje”, aby pobrać listę ostatnich wydań z GitHuba.
                </span>
              )}
            </Card>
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
          <div className="w-full h-[6px] rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--ch-accent)] transition-[width] duration-200"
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
