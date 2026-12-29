import React, { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback, Suspense } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  X,
  RotateCcw,
  ChevronDown,
  Check,
  Brain,
  Sparkles,
  Target,
  Gamepad2,
  Layers,
  SlidersHorizontal,
  Pencil,
  Package,
  UserCircle,
  Minus,
  Square,
  Bell,
  LogIn,
  LogOut
} from 'lucide-react';
import {
  ALL_AUGMENTS,
  ALL_CHAMPIONS,
  getChampionById,
  getChampionByKey,
  findChampionByName,
  getBuildsForChampion,
  resolveSelectedBuild,
  getRankedAugments,
  getCounterRecommendations,
  matchAugmentFromText,
  matchAugmentFromTooltipLines,
  getItem,
  getAugmentAdaptedItems,
  buildAllRiotItemSets,
  subscribeRustRankCache
} from './engine/recommender';
import {
  syncLiveMayhemDataset,
  getCachedMayhemMeta
} from './engine/cardEngineV40';
import {
  analyzeTeamComposition,
  getNextBuyRecommendation,
  getAugmentMilestoneInfo,
  getChampionDeepProfile,
  getRecommendedLobbySpells,
  analyzeLiveMatchState,
  TIER2_BOOTS_IDS,
  detectAdaptiveBuild
} from './engine/matchHelpers';
import {
  buildPlayerLearningProfile,
  getLearnedBuildForChampion
} from './engine/playerLearner';
import {
  createInitialLevelTracker,
  updateLevelTracker,
  computeLevelProgress,
  computeSkillHudCalibration
} from './engine/levelEstimator';
import {
  applyThemeToDocument,
  normalizeUiSkin
} from './engine/themeAccents';
import { getNextSkillRecommendation } from './data/skillOrders';
import { setDdragonVersion, getPatchMismatchInfo, getProfileIconUrl, fetchChampionPassive } from './utils/ddragon';
import { APP_VERSION } from './utils/appVersion';
import { isVerifiedDev, normalizeRank } from './utils/rankUtils';
import { DEFAULT_SETTINGS } from './data/defaultSettings';
import BrandLogo from './components/BrandLogo';
import AppErrorBoundary from './components/AppErrorBoundary';
import GameTab from './components/GameTab';
import AugmentCard from './components/AugmentCard';
import BuildEditorModal from './components/BuildEditorModal';
import RiskConfirmModal from './components/RiskConfirmModal';
import OnboardingModal, { WINDOW_SIZE_PRESETS } from './components/OnboardingModal';
import BootSplash from './components/BootSplash';
import {
  Button,
  Badge,
  Card,
  TooltipProvider,
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  Popover,
  PopoverTrigger,
  PopoverContent,
  ScrollArea,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle
} from './components/ui';
import { ItemTooltipContent } from './components/ItemTooltipCard';
import { cn } from './lib/utils';
import { rustBridge } from './bridge';
import { playSoftTap, playSoftNotify, playFavoriteFanfare } from './engine/sfx';

function DiscordMarkSvg({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

// Lazy-load secondary tabs so startup is instantaneous!
const TierListTab = React.lazy(() => import('./components/TierListTab'));
const ChampionsCatalogTab = React.lazy(() => import('./components/ChampionsCatalogTab'));
const CombosExplorerTab = React.lazy(() => import('./components/CombosExplorerTab'));
const SettingsTab = React.lazy(() => import('./components/SettingsTab'));
const AutoPickTab = React.lazy(() => import('./components/AutoPickTab'));
const ItemsCatalogTab = React.lazy(() => import('./components/ItemsCatalogTab'));
const ProfileAndRunesTab = React.lazy(() => import('./components/ProfileAndRunesTab'));
const PatchNotesView = React.lazy(() => import('./components/PatchNotesView'));

const SETTINGS_KEY = 'chaoshud_settings_v6';
const LOCAL_FAV_FALLBACK_KEY = 'mayhem_favorites_fallback_v1';

function dedupeSessionMatches(list, limit = 60) {
  const map = new Map();
  for (const item of Array.isArray(list) ? list : []) {
    if (!item || typeof item !== 'object') continue;
    const key = item.gameId ? `g:${item.gameId}` : item.id || `${item.championId}_${item.playedAt}`;
    map.set(key, item);
  }
  return Array.from(map.values())
    .sort((a, b) => Number(b.playedAt || 0) - Number(a.playedAt || 0))
    .slice(0, limit);
}

function loadFallbackSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch (_) {}
  return DEFAULT_SETTINGS;
}

function formatAramModifiers(mods) {
  if (!mods) return [];
  const pills = [];
  if (mods.dmg_dealt && mods.dmg_dealt !== 1) {
    const pct = Math.round((mods.dmg_dealt - 1) * 100);
    pills.push({ label: `${pct > 0 ? '+' : ''}${pct}% dmg`, pos: pct > 0 });
  }
  if (mods.dmg_taken && mods.dmg_taken !== 1) {
    const pct = Math.round((mods.dmg_taken - 1) * 100);
    pills.push({ label: `${pct > 0 ? '+' : ''}${pct}% otrzym.`, pos: pct < 0 });
  }
  if (mods.healing && mods.healing !== 1) {
    const pct = Math.round((mods.healing - 1) * 100);
    pills.push({ label: `${pct > 0 ? '+' : ''}${pct}% lecz.`, pos: pct > 0 });
  }
  if (mods.ability_haste && mods.ability_haste !== 0) {
    pills.push({
      label: `${mods.ability_haste > 0 ? '+' : ''}${mods.ability_haste} AH`,
      pos: mods.ability_haste > 0
    });
  }
  return pills;
}

const ChampionTile = React.memo(function ChampionTile({ champ, selected, favCount, onSelect }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(champ.id)}
      className={cn(
        'relative flex flex-col items-center gap-1 rounded-[10px] border border-solid p-1.5 cursor-pointer transition-all bg-[var(--ch-canvas)] box-border',
        selected
          ? 'border-[var(--ch-accent)] bg-[var(--ch-accent-soft)] shadow-[0_0_0_1px_var(--ch-accent)]'
          : 'border-[var(--ch-border)] hover:border-[var(--ch-border-strong)] hover:bg-[var(--ch-elevated)]'
      )}
    >
      {favCount > 0 && (
        <span className="absolute top-1 right-1 rounded-[4px] bg-black/80 px-1 py-[1px] text-[9px] font-black text-[#fde68a] leading-none">
          ★{favCount}
        </span>
      )}
      <img
        src={champ.icon}
        alt={champ.name}
        loading="lazy"
        className="w-[46px] h-[46px] rounded-[8px] object-cover border border-solid border-[var(--ch-border-mid)] block"
      />
      <span className="text-[10.5px] font-semibold text-[var(--ch-fg)] truncate max-w-full">
        {champ.name}
      </span>
    </button>
  );
});

export default function App() {
  // CLEAN TOP-LEVEL TABS: 'gra' | 'baza' | 'profile' | 'patch' | 'settings'
  const [activeTab, setActiveTab] = useState('gra');
  const [lobbyResetSeq, setLobbyResetSeq] = useState(0);
  const [visitedTabs, setVisitedTabs] = useState({ gra: true });
  const [bazaSubView, setBazaSubView] = useState('champions'); // 'champions' | 'cards' | 'items'
  const [cardsSubView, setCardsSubView] = useState('tierlist'); // 'tierlist' | 'combos' | 'catalog'
  const [settingsSubView, setSettingsSubView] = useState('general');
  const [settingsNavReq, setSettingsNavReq] = useState(null); // 'general' | 'autopick'
  const [quickBuildOpen, setQuickBuildOpen] = useState(false);
  const [quickChampPickerOpen, setQuickChampPickerOpen] = useState(false);
  const [cardsCatalogFiltersOpen, setCardsCatalogFiltersOpen] = useState(false);
  const [buildEditorOpen, setBuildEditorOpen] = useState(false);
  const [riskModal, setRiskModal] = useState(null); // { key, featureLabel } | null
  const [discordPopoverOpen, setDiscordPopoverOpen] = useState(false);
  const [discordLoggingIn, setDiscordLoggingIn] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [bootSplashDone, setBootSplashDone] = useState(true);
  const [champPassive, setChampPassive] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [notificationLog, setNotificationLog] = useState([]);
  const [bellOpen, setBellOpen] = useState(false);
  const [unreadBellCount, setUnreadBellCount] = useState(0);
  const [simPartySize, setSimPartySize] = useState(0);
  const bellOpenRef = useRef(false);
  const seenInviteIdsRef = useRef(new Set());
  const devClickRef = useRef({ count: 0, lastAt: 0 });
  const activeTabRef = useRef('gra');

  const [championId, setChampionId] = useState('Malphite');
  const [buildId, setBuildId] = useState('');
  const [pickedAugmentIds, setPickedAugmentIds] = useState([]);
  const [sessionSkinNum, setSessionSkinNum] = useState(null);
  const [sessionSkinId, setSessionSkinId] = useState(null);
  const [enemyIds, setEnemyIds] = useState([]);
  const [liveScannedIds, setLiveScannedIds] = useState([]);
  const [settings, setSettings] = useState(loadFallbackSettings);
  const [configLoadedFromDisk, setConfigLoadedFromDisk] = useState(!rustBridge.isDesktop);

  const [favoritesByChamp, setFavoritesByChamp] = useState({});
  const [matchHistory, setMatchHistory] = useState([]);
  const [champSearch, setChampSearch] = useState('');
  const [augSearch, setAugSearch] = useState('');
  const [augRarity, setAugRarity] = useState('ALL');
  const [augFilter, setAugFilter] = useState('ALL');
  const [augVisibleLimit, setAugVisibleLimit] = useState(36);
  const [bazaResetSeq, setBazaResetSeq] = useState(0);

  const [overlayStatus, setOverlayStatus] = useState({
    enabled: true,
    previewMode: false,
    lolActive: false,
    visible: false
  });
  const [leagueStatus, setLeagueStatus] = useState({
    connected: false,
    phase: 'offline',
    readyCheckActive: false,
    readyCheckResponse: 'None',
    inQueue: false,
    queueTime: 0,
    championKey: null,
    championName: null,
    selectedSkinId: null,
    ownedSkins: [],
    spell1Id: 4,
    spell2Id: 32,
    enemyChampions: [],
    enemyItems: [],
    allyChampions: [],
    allyChampionKeys: [],
    liveRoster: [],
    teammates: [],
    benchEnabled: false,
    benchChampionKeys: [],
    offeredChampionKeys: [],
    rerollsRemaining: 0,
    canPickAny: false,
    gameTime: 0,
    gameResult: null,
    lastEogResult: null,
    playerItems: [],
    liveAbilities: { level: 0, q: 0, w: 0, e: 0, r: 0 },
    liveStats: {},
    liveAugmentNames: [],
    autoPickedChampKey: null
  });
  const [itemSetStatus, setItemSetStatus] = useState(null);
  const [verifiedRank, setVerifiedRank] = useState('free');
  const [toastMsg, setToastMsg] = useState(null);
  const [lolHudInfo, setLolHudInfo] = useState(null);
  const fastReturnDoneGameIdRef = useRef(null);
  const autoJoinHandledInviteIdsRef = useRef(new Set());
  const autoJoinLastAtRef = useRef(0);
  const autoInviteSessionRef = useRef({ key: '', invited: new Set(), lastAt: 0 });
  const [clockTick, setClockTick] = useState(0);
  const [champExplicitlySet, setChampExplicitlySet] = useState(false);
  const [summonerInfo, setSummonerInfo] = useState({ riotId: '', region: 'eune' });
  const [windowActive, setWindowActive] = useState(() =>
    typeof document !== 'undefined' ? !document.hidden && document.hasFocus() : true
  );
  const [hoverSync, setHoverSync] = useState({ active: false, remainingSec: 0 });
  const [liveXpPct, setLiveXpPct] = useState(null);
  const [liveMayhemMeta, setLiveMayhemMeta] = useState(() => getCachedMayhemMeta());
  const lcuHistorySyncedRef = useRef(false);
  const leagueStatusRef = useRef({ connected: false, phase: 'offline' });
  const recentNotifyRef = useRef([]);
  const hoverSyncRef = useRef({ active: false, remainingSec: 0 });
  const alertedLobbyFavsRef = useRef(new Set());

  const prevReadyRef = useRef(false);
  const prevIncomingTradeRef = useRef(null);
  const manualBuildSelectedRef = useRef(false);
  const restoredMatchKeyRef = useRef('');
  const prevPhaseRef = useRef('offline');
  const rankedAugmentsRef = useRef([]);
  const settingsRef = useRef(settings);
  const preferredBuildsRef = useRef([]);
  const selectedBuildRef = useRef(null);
  const liveRunRef = useRef(null);
  const lastLoggedRunIdRef = useRef(null);
  const lastEogGameIdRef = useRef(0);
  const championIdRef = useRef(championId);
  const pickedAugIdsRef = useRef(pickedAugmentIds);
  const liveScannedIdsRef = useRef(liveScannedIds);
  const lastAutoPickAtRef = useRef(0);
  const personalProfileRef = useRef(null);
  const autoSpelledChampRef = useRef(null);
  const levelTrackerRef = useRef(createInitialLevelTracker());
  const syncAnchorRef = useRef({ gameTime: 0, wallMs: Date.now() });
  const navRef = useRef(null);
  const navBtnRefs = useRef({});
  const [navSlider, setNavSlider] = useState({ left: 0, width: 0, top: 0, height: 0, ready: false });

  const personalProfile = useMemo(
    () => buildPlayerLearningProfile(matchHistory),
    [matchHistory]
  );

  useEffect(() => {
    personalProfileRef.current = personalProfile;
  }, [personalProfile]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    activeTabRef.current = activeTab;
    setVisitedTabs((prev) => (prev[activeTab] ? prev : { ...prev, [activeTab]: true }));
  }, [activeTab]);

  // Quietly warm up LCU Profile + Owned Icons cache once LoL connects so opening PROFIL NEVER flashes OFFLINE!
  useEffect(() => {
    if (!rustBridge.isDesktop || !leagueStatus.connected) return;
    const t = setTimeout(() => {
      import('./components/ProfileAndRunesTab')
        .then((m) => m.prefetchProfileCache && m.prefetchProfileCache())
        .catch(() => {});
    }, 1200);
    return () => clearTimeout(t);
  }, [leagueStatus.connected]);

  // Fetch official in-game Champion Passive (PL / EN) from Riot DataDragon (cached per champion)
  useEffect(() => {
    let alive = true;
    const lang = settings.languageMode === 'en_only' ? 'en_US' : 'pl_PL';
    fetchChampionPassive(championId, lang).then((res) => {
      if (alive) setChampPassive(res);
    });
    return () => {
      alive = false;
    };
  }, [championId, settings.languageMode]);

  // Global keyboard shortcuts, right-click block & background-idle window focus tracker (0% CPU when in LoL!)
  useEffect(() => {
    const blockCtx = (e) => {
      e.preventDefault();
      return false;
    };
    const syncActive = () => {
      const active = !document.hidden && document.hasFocus();
      setWindowActive((prev) => (prev === active ? prev : active));
      document.documentElement.classList.toggle('win-idle', !active);
      document.documentElement.classList.toggle('app-window-sleeping', !active);
    };
    const onKeyDown = (e) => {
      if (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && ['r', 'p'].includes(e.key.toLowerCase()))) {
        e.preventDefault();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setChampSearch('');
        setQuickBuildOpen(true);
        setQuickChampPickerOpen(true);
      } else if (e.key === 'Escape') {
        setQuickBuildOpen(false);
        setQuickChampPickerOpen(false);
        setBuildEditorOpen(false);
        setRiskModal(null);
      }
    };
    syncActive();
    window.addEventListener('contextmenu', blockCtx, { capture: true });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('focus', syncActive);
    window.addEventListener('blur', syncActive);
    document.addEventListener('visibilitychange', syncActive);
    return () => {
      window.removeEventListener('contextmenu', blockCtx, { capture: true });
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('focus', syncActive);
      window.removeEventListener('blur', syncActive);
      document.removeEventListener('visibilitychange', syncActive);
    };
  }, []);

  const dismissNotification = useCallback((nid) => {
    setNotifications((prev) => prev.filter((n) => n.id !== nid));
  }, []);

  const pushNotification = useCallback((note) => {
    const title = note.title || 'ChaosHub';
    const body = note.body || '';
    const now = Date.now();
    recentNotifyRef.current = recentNotifyRef.current.filter((n) => now - n.at < 4000);
    const dup = recentNotifyRef.current.some(
      (n) =>
        (note.dedupeKey && n.dedupeKey === note.dedupeKey) ||
        (n.title === title && n.body === body)
    );
    if (dup) return;
    recentNotifyRef.current.push({ title, body, dedupeKey: note.dedupeKey || null, at: now });
    const id = `n_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const item = {
      id,
      title,
      body,
      tone: note.tone || 'info',
      actionLabel: note.actionLabel || null,
      onAction: note.onAction || null,
      secondaryActionLabel: note.secondaryActionLabel || null,
      onSecondaryAction: note.onSecondaryAction || null
    };
    setNotifications((prev) => [item, ...prev].slice(0, 3));
    if (note.tone === 'accent' || note.actionLabel || /ping|zaprosz|build|wersj|mecz/i.test(`${title} ${body}`)) {
      setNotificationLog((prev) => [
        { ...item, ts: Date.now() },
        ...prev.filter((x) => !(x.title === title && x.body === body))
      ].slice(0, 15));
      if (!bellOpenRef.current) {
        setUnreadBellCount((c) => Math.min(99, c + 1));
      }
    }
    const ttl = note.ttlMs || (note.actionLabel ? 7500 : 3600);
    setTimeout(() => {
      setNotifications((prev) => prev.filter((n) => n.id !== id));
    }, ttl);
  }, []);

  const showToast = useCallback(
    (msg) => {
      setToastMsg(msg);
      pushNotification({ title: 'ChaosHub', body: msg, tone: 'info', ttlMs: 3600 });
    },
    [pushNotification]
  );

  // Poll LCU Party Invitations & Friend Requests every 12s (paused in-game; keeps Auto-Join alive in background when enabled!)
  useEffect(() => {
    if (!rustBridge.isDesktop || !leagueStatus.connected || leagueStatus.phase === 'in_game') return;
    let alive = true;
    const checkInvites = async () => {
      if (document.hidden && !settingsRef.current?.autoJoinTrustedFriends) return;
      try {
        const list = await rustBridge.getPendingInvites();
        if (!alive || !Array.isArray(list)) return;
        const activeIds = new Set(list.map((x) => `${x.kind}:${x.id}`));
        for (const id of [...seenInviteIdsRef.current]) {
          if (!activeIds.has(id)) seenInviteIdsRef.current.delete(id);
        }
        for (const inv of list) {
          const key = `${inv.kind}:${inv.id}`;
          const curSettings = settingsRef.current || DEFAULT_SETTINGS;
          const trustedList = Array.isArray(curSettings.trustedFriendPuuids)
            ? curSettings.trustedFriendPuuids
            : [];
          const phaseNow = leagueStatus.phase || 'offline';
          const safeAutoJoinPhase =
            (phaseNow === 'lobby' ||
              phaseNow === 'menu' ||
              phaseNow === 'offline' ||
              phaseNow === 'none') &&
            !leagueStatus.inQueue &&
            !leagueStatus.readyCheckActive;
          const alreadyInGroup = (leagueStatus.partyLobby?.members?.length || 0) >= 2;
          const isTrustedSender =
            inv.kind === 'party' &&
            Boolean(inv.fromPuuid) &&
            trustedList.includes(inv.fromPuuid);

          // Safe Trusted Friends Auto-Join (1 attempt per invitationId per session, 8s cooldown, outside queue/game)
          if (
            curSettings.autoJoinTrustedFriends &&
            isTrustedSender &&
            safeAutoJoinPhase &&
            !alreadyInGroup &&
            !autoJoinHandledInviteIdsRef.current.has(inv.id) &&
            Date.now() - autoJoinLastAtRef.current >= 8000
          ) {
            autoJoinHandledInviteIdsRef.current.add(inv.id);
            autoJoinLastAtRef.current = Date.now();
            seenInviteIdsRef.current.add(key);
            rustBridge
              .respondPartyInvite(inv.id, true)
              .then((res) => {
                if (res?.ok) {
                  showToast(`Auto-dołączono do zaufanego znajomego (${inv.fromName})!`);
                }
              })
              .catch(() => {});
            continue;
          }

          if (seenInviteIdsRef.current.has(key)) continue;
          seenInviteIdsRef.current.add(key);
          playSoftNotify(settingsRef.current?.soundEffects, false, settingsRef.current?.soundVolume);
          pushNotification({
            title: `${inv.fromName} — ${inv.kind === 'party' ? 'Zaproszenie do gry' : 'Zaproszenie do znajomych'}`,
            body: inv.detail,
            tone: 'accent',
            ttlMs: 18000,
            actionLabel: 'Akceptuj',
            onAction: async () => {
              const res =
                inv.kind === 'party'
                  ? await rustBridge.respondPartyInvite(inv.id, true)
                  : await rustBridge.respondFriendRequest(inv.id, true);
              if (res?.message) showToast(res.message);
            },
            secondaryActionLabel: 'Odrzuć',
            onSecondaryAction: async () => {
              if (inv.kind === 'party') {
                autoJoinHandledInviteIdsRef.current.add(inv.id);
              }
              const res =
                inv.kind === 'party'
                  ? await rustBridge.respondPartyInvite(inv.id, false)
                  : await rustBridge.respondFriendRequest(inv.id, false);
              if (res?.message) showToast(res.message);
            }
          });
        }
      } catch {}
    };
    checkInvites();
    const id = setInterval(() => {
      if (!document.hidden && leagueStatusRef.current?.phase !== 'in_game') checkInvites();
    }, 12000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [leagueStatus.connected, leagueStatus.phase, leagueStatus.inQueue, leagueStatus.readyCheckActive, leagueStatus.partyLobby?.members?.length, pushNotification, showToast]);

  // Safe Trusted Friends Auto-Invite (ONLY in active lobby outside queue/champ-select/in-game, max 1 per friend per lobby, 10s cooldown, max 4)
  useEffect(() => {
    if (
      !rustBridge.isDesktop ||
      !leagueStatus.connected ||
      !settings.autoInviteTrustedFriends ||
      leagueStatus.phase !== 'lobby' ||
      leagueStatus.inQueue ||
      leagueStatus.readyCheckActive ||
      !leagueStatus.partyLobby
    ) {
      return;
    }
    const trusted = Array.isArray(settings.trustedFriendPuuids) ? settings.trustedFriendPuuids : [];
    if (trusted.length === 0) return;

    const lobbyKey = `${leagueStatus.partyLobby.queueId || 0}_${leagueStatus.partyLobby.members?.find((m) => m.isLeader)?.summonerId || 0}`;
    if (autoInviteSessionRef.current.key !== lobbyKey) {
      autoInviteSessionRef.current = { key: lobbyKey, invited: new Set(), lastAt: 0 };
    }
    const memberSids = new Set((leagueStatus.partyLobby.members || []).map((m) => Number(m.summonerId)));
    if (memberSids.size >= 5) return;

    let alive = true;
    const runAutoInvite = async () => {
      if (!alive || document.hidden) return;
      const st = autoInviteSessionRef.current;
      if (st.invited.size >= 4 || Date.now() - st.lastAt < 10000) return;
      try {
        const friends = await rustBridge.getOnlineFriends();
        if (!alive || !Array.isArray(friends)) return;
        const candidate = friends.find(
          (f) =>
            f.puuid &&
            trusted.includes(f.puuid) &&
            f.availability === 'chat' &&
            f.product === 'league_of_legends' &&
            !memberSids.has(Number(f.summonerId)) &&
            !st.invited.has(f.puuid)
        );
        if (!candidate) return;
        st.invited.add(candidate.puuid);
        st.lastAt = Date.now();
        const res = await rustBridge.inviteFriend(candidate.summonerId);
        if (res?.ok) {
          showToast(`Auto-zaproszono zaufanego znajomego: ${candidate.gameName}`);
        }
      } catch {}
    };

    runAutoInvite();
    const id = setInterval(runAutoInvite, 11000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [
    leagueStatus.connected,
    leagueStatus.phase,
    leagueStatus.inQueue,
    leagueStatus.readyCheckActive,
    leagueStatus.partyLobby,
    settings.autoInviteTrustedFriends,
    settings.trustedFriendPuuids,
    showToast
  ]);

  const syncLcuMatchHistory = useCallback(
    async (silent = false) => {
      if (!rustBridge.isDesktop) return;
      try {
        const res = await rustBridge.fetchLcuMatchHistory();
        if (res?.riotId) {
          setSummonerInfo({ riotId: res.riotId, region: res.region || 'eune' });
        }
        if (res?.ok && Array.isArray(res.matches) && res.matches.length > 0) {
          setMatchHistory((prev) => {
            const incomingRecords = [];
            for (const m of res.matches) {
              const ch = getChampionByKey(m.championKey);
              if (!ch) continue;
              const inferred = getBuildsForChampion(ch, settingsRef.current?.customBuilds).preferred[0];
              const lcuRecord = {
                id: `game_${m.gameId}`,
                gameId: m.gameId,
                championId: ch.id,
                buildId: inferred?.id || '',
                buildName: inferred?.name || '',
                pickedAugmentIds: [],
                rawAugmentIds: Array.isArray(m.augmentIds) ? m.augmentIds : [],
                finalItems: Array.isArray(m.items) ? m.items : [],
                enemyIds: [],
                kills: m.kills,
                deaths: m.deaths,
                assists: m.assists,
                duration: m.duration,
                result: m.result,
                playedAt: m.playedAt || Date.now()
              };
              incomingRecords.push(lcuRecord);
            }
            const trimmed = dedupeSessionMatches([...prev, ...incomingRecords], 60);
            rustBridge.saveMatchHistory(trimmed);
            return trimmed;
          });
          if (!silent && res.message) showToast(res.message);
        } else if (!silent && res?.message) {
          showToast(res.message);
        }
      } catch (_) {
        if (!silent) showToast('Nie udało się zsynchronizować sesji z klienta LoL');
      }
    },
    [showToast]
  );

  // Auto-sync official LoL session matches once when LoL client connects (resets on disconnect/restart)!
  useEffect(() => {
    if (!leagueStatus.connected) {
      lcuHistorySyncedRef.current = false;
      return;
    }
    if (!rustBridge.isDesktop) return;
    if (lcuHistorySyncedRef.current) return;
    lcuHistorySyncedRef.current = true;
    syncLcuMatchHistory(true);
  }, [leagueStatus.connected, syncLcuMatchHistory]);

  const upsertHistoryEntry = useCallback((entry) => {
    setMatchHistory((prev) => {
      const trimmed = dedupeSessionMatches([...prev, entry], 60);
      if (rustBridge.isDesktop) {
        rustBridge.saveMatchHistory(trimmed);
      }
      return trimmed;
    });
  }, []);

  const updateSettings = useCallback((nextOrUpdater) => {
    const base = settingsRef.current || DEFAULT_SETTINGS;
    const rawNext =
      typeof nextOrUpdater === 'function' ? nextOrUpdater(base) : nextOrUpdater;
    if (!rawNext || typeof rawNext !== 'object') return;
    const merged = { ...DEFAULT_SETTINGS, ...base, ...rawNext };
    // Synchronously update ref BEFORE async state flush so rapid toggles never overwrite each other!
    settingsRef.current = merged;
    setSettings(merged);
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
    } catch (_) {}
    if (rustBridge.isDesktop) {
      rustBridge.saveAppConfig(merged).catch?.(() => {});
      rustBridge.setAutoAcceptMatch(Boolean(merged.autoAcceptMatch));
      rustBridge.setAutoPickConfig(
        Boolean(merged.autoPickFavorites),
        merged.favoriteChampionKeys || []
      );
    }
  }, []);

  // Guarantee settings are flushed to disk on window close / tray hide so changes are NEVER lost
  useEffect(() => {
    const flushSettings = () => {
      const cur = settingsRef.current;
      if (!cur) return;
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(cur));
      } catch (_) {}
      if (rustBridge.isDesktop) {
        rustBridge.saveAppConfig(cur).catch?.(() => {});
      }
    };
    const onVis = () => {
      if (document.hidden) flushSettings();
    };
    window.addEventListener('beforeunload', flushSettings);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('beforeunload', flushSettings);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  const handleToggleRiskAutomation = useCallback(
    (key, nextVal) => {
      const cur = settingsRef.current || DEFAULT_SETTINGS;
      const isOff = nextVal === false || nextVal === 'off' || !nextVal;
      if (isOff || cur.riskAutomationAccepted) {
        updateSettings({ ...cur, [key]: nextVal });
        return;
      }
      const featureLabel =
        key === 'autoPickFavorites'
          ? 'Auto-Wybór ulubionych postaci w Lobby'
          : key === 'autoHonorMode'
          ? 'Auto-Honorka po meczu (Znajomi / MVP)'
          : key === 'fastReturnToLobby'
          ? 'Szybki powrót do lobby po meczu (Skip Honor / Play Again)'
          : key === 'autoInviteTrustedFriends'
          ? 'Auto-Zapraszanie zaufanych znajomych do pokoju'
          : key === 'autoJoinTrustedFriends'
          ? 'Auto-Dołączanie do zaproszeń od zaufanych znajomych'
          : 'Auto-Akceptuj znaleziony mecz';
      setRiskModal({ key, value: nextVal, featureLabel });
    },
    [updateSettings]
  );

  const handleToggleFavoriteItem = useCallback(
    (itemKey) => {
      const cur = settingsRef.current || DEFAULT_SETTINGS;
      const list = Array.isArray(cur.favoriteItemKeys) ? cur.favoriteItemKeys : [];
      const exists = list.includes(itemKey);
      const nextList = exists ? list.filter((k) => k !== itemKey) : [...list, itemKey];
      updateSettings({ ...cur, favoriteItemKeys: nextList });
    },
    [updateSettings]
  );

  const handleResizeWindow = useCallback((w, h) => {
    if (rustBridge.isDesktop) {
      rustBridge.windowSetSize(w, h).catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!rustBridge.isDesktop) return;
    let alive = true;
    rustBridge
      .rankGetMe()
      .then((res) => {
        if (alive && res?.ok) {
          setVerifiedRank(normalizeRank(res.rank));
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const handleDiscordLogin = useCallback(async () => {
    if (!rustBridge.isDesktop || discordLoggingIn) return;
    setDiscordLoggingIn(true);
    try {
      const res = await rustBridge.discordOAuthLogin();
      if (res?.ok && res.user) {
        setVerifiedRank(normalizeRank(res.rank));
        const next = {
          ...(settingsRef.current || DEFAULT_SETTINGS),
          discordUser: res.user,
          discordRpcEnabled: true,
          discordAppId: '1586616994428493898'
        };
        updateSettings(next);
        rustBridge.setDiscordRpcConfig(
          true,
          '1586616994428493898',
          next.discordShowKda !== false,
          next.discordShowChampion !== false
        );
        showToast(res.message || `Połączono z Discordem (${res.user.globalName})`);
      } else {
        showToast(res?.message || 'Nie udało się zalogować przez Discord');
      }
    } finally {
      setDiscordLoggingIn(false);
    }
  }, [discordLoggingIn, updateSettings, showToast]);

  const handleDiscordLogout = useCallback(() => {
    const cur = settingsRef.current || DEFAULT_SETTINGS;
    setVerifiedRank('free');
    updateSettings({ ...cur, discordUser: null, discordRpcEnabled: false });
    if (rustBridge.isDesktop) {
      rustBridge.rankLogout().catch(() => {});
      rustBridge.setDiscordRpcConfig(false, '1586616994428493898', true, true);
    }
    showToast('Wylogowano z konta Discord');
  }, [updateSettings, showToast]);

  const togglePickAugment = useCallback(
    (augId) => {
      playSoftTap(settingsRef.current?.soundEffects, settingsRef.current?.soundVolume);
      setPickedAugmentIds((prev) => {
        if (prev.includes(augId)) return prev.filter((id) => id !== augId);
        // Preserve slots 1..4 (Levels 3/7/11/15) and swap slot 5 (Bonus #5) cleanly!
        if (prev.length >= 5) return [...prev.slice(0, 4), augId];
        return [...prev, augId];
      });
    },
    []
  );

  // Boot & IPC listeners
  useEffect(() => {
    if (rustBridge.isDesktop) {
      rustBridge.loadAppConfig().then(async (payload) => {
        let merged = { ...DEFAULT_SETTINGS };
        if (payload && payload.config && Object.keys(payload.config).length > 0) {
          merged = { ...DEFAULT_SETTINGS, ...payload.config };
          if ((payload.config.themeMigrationVersion || 0) < 14) {
            merged.themeMigrationVersion = 14;
            merged.autoCalibrateSkillHud = true;
            merged.uiSkin = 'obsidian';
            merged.autoSwitchToGameTab = false;
            merged.enableNotifications = true;
            merged.surfacePreset =
              payload.config.surfacePreset === 'oled_black' ||
              payload.config.surfacePreset === 'slate' ||
              payload.config.surfacePreset === 'midnight' ||
              payload.config.surfacePreset === 'outbound' ||
              payload.config.surfacePreset === 'custom'
                ? payload.config.surfacePreset
                : 'cinematic';
            if (merged.toneBrightness == null) merged.toneBrightness = 100;
            if (merged.toneContrast == null) merged.toneContrast = 100;
            if (!payload.config.discordAppId || payload.config.discordAppId === '1366471892420739154') {
              merged.discordAppId = '1586616994428493898';
            }
            if ((payload.config.themeMigrationVersion || 0) >= 10 && payload.config.onboardingDone === undefined) {
              merged.onboardingDone = true;
            }
            if (!payload.config.surfaceStyle) merged.surfaceStyle = 'obsidian_glow';
            if (!payload.config.perfMode) merged.perfMode = 'eco_30';
            if (!payload.config.skillOverlayStyle) {
              merged.skillOverlayStyle = 'slot_border';
              merged.skillOverlayMode = 'on_levelup';
            }
            if (!payload.config.accentTheme || payload.config.accentTheme === 'amethyst') {
              merged.accentTheme = 'white';
            }
            if (merged.windowSize !== '1280x720' && merged.windowSize !== '1152x648') {
              merged.windowSize = '1280x720';
            }
          }
          // Restore saved 16:9 window size preset (HD 1280x720 or Klasyczny 1152x648) on startup
          if (merged.windowSize) {
            const p = WINDOW_SIZE_PRESETS.find((x) => x.id === merged.windowSize);
            if (p) rustBridge.windowSetSize(p.w, p.h).catch(() => {});
          }
        }

        // v0.69.3 one-time UI look lock (hairline borders, 8px radius, comfortable density, 100% scale)
        if (!payload?.config?.uiLookV693) {
          merged = {
            ...merged,
            uiLookV693: true,
            borderStyle: 'hairline',
            uiRadius: 'balanced',
            uiDensity: 'comfortable',
            uiScale: 100
          };
        }

        // v0.69.1 one-time QWER calibration migration (clears stale nudges & anchors to 4.70vh/0.43vh/5.58% @ gs=0.50 -> exact 42x42px @ gs=0.10)
        if (!payload?.config?.qwerCalV691) {
          merged = {
            ...merged,
            qwerCalV68: true,
            qwerCalV681: true,
            qwerCalV69: true,
            qwerCalV691: true,
            autoCalibrateSkillHud: true,
            skillSlotCenterXPct: 45.48,
            skillSlotBottomPct: 5.58,
            skillSlotScale: 100,
            skillNudgeXPct: 0,
            skillNudgeYPct: 0,
            skillNudgeScale: 0
          };
        }

        // Auto-calibrate Q/W/E/R highlight box directly from LoL PersistedSettings.json GlobalScale!
        try {
          const hudCfg = await rustBridge.getLolHudConfig();
          if (hudCfg) {
            const cal = computeSkillHudCalibration(hudCfg);
            setLolHudInfo({ ...hudCfg, ...cal });
            if (hudCfg.found && merged.autoCalibrateSkillHud !== false) {
              merged = {
                ...merged,
                skillSlotScale: cal.skillSlotScale,
                skillSlotBottomPct: cal.skillSlotBottomPct,
                skillSlotCenterXPct: cal.skillSlotCenterXPct
              };
            }
          }
        } catch (_) {}

        rustBridge.saveAppConfig(merged);
        setSettings(merged);
        rustBridge.setAutoAcceptMatch(Boolean(merged.autoAcceptMatch));
        rustBridge.setAutoPickConfig(
          Boolean(merged.autoPickFavorites),
          merged.favoriteChampionKeys || []
        );
        setConfigLoadedFromDisk(true);
      });

      rustBridge.getOverlayState().then((st) => st && setOverlayStatus(st));
      rustBridge.getLeagueStatus().then((st) => st && handleLeagueUpdate(st));
      rustBridge.loadFavorites().then((p) => p && setFavoritesByChamp(p.favorites || {}));
      rustBridge.loadMatchHistory().then((arr) => {
        if (!Array.isArray(arr)) return;
        const cleaned = dedupeSessionMatches(arr, 60);
        setMatchHistory(cleaned);
        if (cleaned.length !== arr.length) {
          rustBridge.saveMatchHistory(cleaned);
        }
      });

      const offOverlay = rustBridge.onOverlayStatus((st) => st && setOverlayStatus(st));
      const offLeague = rustBridge.onLeagueUpdate((st) => st && handleLeagueUpdate(st));
      const offFavs = rustBridge.onFavoritesUpdated((p) => p && setFavoritesByChamp(p.favorites || {}));

      const offHudPatch = rustBridge.onHudSettingsPatch((partial) => {
        if (!partial || typeof partial !== 'object') return;
        if (partial.__switchBuildId) {
          manualBuildSelectedRef.current = true;
          setBuildId(partial.__switchBuildId);
          return;
        }
        if (partial.__togglePickAugId) {
          togglePickAugment(partial.__togglePickAugId);
          return;
        }
        updateSettings({ ...(settingsRef.current || DEFAULT_SETTINGS), ...partial });
      });

      const offAutoPick = rustBridge.onCardAutoPicked((rawText) => {
        if (!rawText || settingsRef.current?.autoRecordCards === false) return;
        const now = Date.now();
        // Debounce duplicate click/OCR bursts so a single card selection NEVER fills 2 slots!
        if (now - lastAutoPickAtRef.current < 3500) return;
        const allRanked = rankedAugmentsRef.current || [];
        const visibleIds = liveScannedIdsRef.current || [];
        // Prefer matching against currently visible 3-card offer first, then fall back to full catalog
        const offerPool =
          visibleIds.length >= 2
            ? allRanked.filter((a) => visibleIds.includes(a.id))
            : [];
        const offerMatch =
          offerPool.length > 0 ? matchAugmentFromText(rawText, offerPool) : null;
        const m =
          offerMatch && offerMatch.confidence >= 0.68
            ? offerMatch
            : matchAugmentFromText(rawText, allRanked);
        if (m && m.confidence >= 0.74 && m.augment) {
          const pickedAug = m.augment;
          if (pickedAugIdsRef.current.includes(pickedAug.id)) return;
          lastAutoPickAtRef.current = now;
          setPickedAugmentIds((prev) => {
            const clean = Array.from(new Set(prev));
            if (clean.includes(pickedAug.id)) return clean;
            // Preserve slots 1..4 (Poz. 3/7/11/15) and swap slot 5 (Bonus #5) cleanly!
            return clean.length >= 5 ? [...clean.slice(0, 4), pickedAug.id] : [...clean, pickedAug.id];
          });
          liveScannedIdsRef.current = [];
          setLiveScannedIds([]);
          playSoftTap(settingsRef.current?.soundEffects, settingsRef.current?.soundVolume);
          showToast(`Zapisano kartę: ${pickedAug.namePl || pickedAug.name}`);
        }
      });

      const offScannedDesktop = rustBridge.onCardsScanned((res) => {
        if (!res || !res.ok || !Array.isArray(res.clusters) || res.clusters.length < 2) {
          liveScannedIdsRef.current = [];
          setLiveScannedIds((prev) => (prev.length > 0 ? [] : prev));
          return;
        }
        const matchedIds = [];
        for (const c of res.clusters) {
          const m = matchAugmentFromText(c.text, rankedAugmentsRef.current, c.detectedRarity || null);
          if (m && m.confidence >= 0.72 && !matchedIds.includes(m.augment.id)) {
            matchedIds.push(m.augment.id);
          }
        }
        const nextIds = matchedIds.length >= 2 ? matchedIds : [];
        liveScannedIdsRef.current = nextIds;
        setLiveScannedIds((prev) => (prev.join(',') === nextIds.join(',') ? prev : nextIds));
      });

      const offCycleBuild = rustBridge.onHotkeyCycleBuild(() => {
        const prefs = preferredBuildsRef.current || [];
        const cur = selectedBuildRef.current;
        if (prefs.length < 2 || !cur) return;
        const idx = prefs.findIndex((b) => b.id === cur.id);
        const nextB = prefs[(idx + 1) % prefs.length];
        if (nextB) {
          manualBuildSelectedRef.current = true;
          setBuildId(nextB.id);
          playSoftTap(settingsRef.current?.soundEffects, settingsRef.current?.soundVolume);
          showToast(`Build (Alt+B): ${nextB.name}`);
        }
      });

      const offToggleSkillHud = rustBridge.onHotkeyToggleSkillHud(() => {
        const curCfg = settingsRef.current || DEFAULT_SETTINGS;
        const nextMode = curCfg.skillOverlayMode === 'hidden' ? 'on_levelup' : 'hidden';
        updateSettings({ ...curCfg, skillOverlayMode: nextMode });
        showToast(
          nextMode === 'hidden'
            ? 'Ukryto podświetlenie QWER (Alt+H)'
            : 'Włączono podświetlenie QWER (Alt+H)'
        );
      });

      const offHoverStatus = rustBridge.onHoverSyncStatus((st) => {
        if (!st) return;
        const next = { active: Boolean(st.active), remainingSec: Number(st.remainingSec || 0) };
        hoverSyncRef.current = next;
        setHoverSync(next);
      });

      const offHoverLines = rustBridge.onHoverSyncLines((lines) => {
        if (!Array.isArray(lines) || lines.length === 0) return;
        const m = matchAugmentFromTooltipLines(lines, rankedAugmentsRef.current);
        if (!m || !m.augment || m.confidence < 0.84) return;
        const aug = m.augment;
        if (pickedAugIdsRef.current.includes(aug.id)) return;
        setPickedAugmentIds((prev) => {
          const clean = Array.from(new Set(prev));
          if (clean.includes(aug.id)) return clean;
          return clean.length >= 5 ? [...clean.slice(0, 4), aug.id] : [...clean, aug.id];
        });
        playSoftNotify(settingsRef.current?.soundEffects, false, settingsRef.current?.soundVolume);
        showToast(`Wczytano kartę z gry: ${aug.namePl || aug.name}`);
        // Comfort extension: if user just captured a card with <7s left, extend to 10s for remaining icons
        if (hoverSyncRef.current.active && hoverSyncRef.current.remainingSec <= 7) {
          rustBridge.setHoverSyncMode(true, 10);
        }
      });

      const offLiveXp = rustBridge.onLiveXpPct((pct) => {
        setLiveXpPct(typeof pct === 'number' ? pct : null);
      });

      const offSkillBarLock = rustBridge.onSkillBarLock((lock) => {
        if (!lock || !lock.fullW || !lock.fullH || !Number.isFinite(lock.centerXPct)) return;
        const gsPct = Number.isFinite(lock.globalScalePct) ? Math.round(lock.globalScalePct) : 50;
        const cacheKey = `${Math.round(lock.fullW)}x${Math.round(lock.fullH)}_gs${gsPct}`;
        const cur = settingsRef.current || DEFAULT_SETTINGS;
        const prevCache = cur.skillBarCache && typeof cur.skillBarCache === 'object' ? cur.skillBarCache : {};
        updateSettings({
          ...cur,
          skillBarCache: {
            ...prevCache,
            [cacheKey]: {
              centerXPct: lock.centerXPct,
              bottomPct: lock.bottomPct,
              slotVh: lock.slotVh,
              gapVh: lock.gapVh
            }
          }
        });
      });

      return () => {
        offOverlay && offOverlay();
        offLeague && offLeague();
        offFavs && offFavs();
        offHudPatch && offHudPatch();
        offAutoPick && offAutoPick();
        offScannedDesktop && offScannedDesktop();
        offCycleBuild && offCycleBuild();
        offToggleSkillHud && offToggleSkillHud();
        offHoverStatus && offHoverStatus();
        offHoverLines && offHoverLines();
        offLiveXp && offLiveXp();
        offSkillBarLock && offSkillBarLock();
      };
    } else {
      try {
        const raw = localStorage.getItem(LOCAL_FAV_FALLBACK_KEY);
        if (raw) setFavoritesByChamp(JSON.parse(raw));
      } catch (_) {}
    }
  }, [showToast, updateSettings, togglePickAugment]);

  const handleLeagueUpdate = (st) => {
    leagueStatusRef.current = st;
    setLeagueStatus(st);
    const prevPhase = prevPhaseRef.current;
    const phaseChanged = st.phase !== prevPhase;

    if (st.readyCheckActive && !prevReadyRef.current) {
      playSoftNotify(settingsRef.current?.soundEffects, true, settingsRef.current?.soundVolume);
    }
    prevReadyRef.current = Boolean(st.readyCheckActive);

    // Non-intrusive Clickable Notifications (replaces jarring auto-tab-switching by default!)
    if (settingsRef.current?.autoSwitchToGameTab === true) {
      if (
        (phaseChanged && ['ready_check', 'champ_select', 'in_game'].includes(st.phase)) ||
        Boolean(st.honorBallot)
      ) {
        setActiveTab('gra');
      }
    } else if (settingsRef.current?.enableNotifications !== false && activeTabRef.current !== 'gra') {
      if (phaseChanged && st.phase === 'ready_check') {
        pushNotification({
          title: 'Znaleziono mecz!',
          body: 'Kolejka ARAM: Mayhem jest gotowa do akceptacji.',
          tone: 'accent',
          actionLabel: 'Otwórz GRA',
          onAction: () => setActiveTab('gra')
        });
      } else if (phaseChanged && st.phase === 'champ_select') {
        pushNotification({
          title: 'Wybór bohatera aktywny',
          body: 'Ławka, wymiany i build są gotowe w zakładce Gra.',
          tone: 'accent',
          actionLabel: 'Przejdź do Lobby',
          onAction: () => setActiveTab('gra')
        });
      } else if (phaseChanged && st.phase === 'in_game') {
        pushNotification({
          title: 'Mecz rozpoczęty!',
          body: 'Skauting 5v5, kontry i Twój build są gotowe.',
          tone: 'good',
          actionLabel: 'Pokaż Mecz',
          onAction: () => setActiveTab('gra')
        });
      }
    }

    if (st.clientPatch) {
      setDdragonVersion(st.clientPatch);
    }

    if (st.summonerProfile?.riotId) {
      setSummonerInfo((prev) =>
        prev.riotId === st.summonerProfile.riotId &&
        prev.region === (st.summonerProfile.region || 'eune')
          ? prev
          : {
              riotId: st.summonerProfile.riotId,
              region: st.summonerProfile.region || 'eune'
            }
      );
    }

    const incTrade = (st.teammates || []).find((t) => t.tradeState === 'RECEIVED');
    const incTradeId = incTrade ? incTrade.tradeId : null;
    if (
      incTradeId &&
      incTradeId !== prevIncomingTradeRef.current &&
      settingsRef.current?.tradeAlerts !== false
    ) {
      playSoftNotify(settingsRef.current?.soundEffects, true, settingsRef.current?.soundVolume);
      const tc = getChampionByKey(incTrade.championKey);
      showToast(`Propozycja wymiany: ${tc ? tc.name : 'bohater'}!`);
    }
    prevIncomingTradeRef.current = incTradeId;

    if (st.autoPickedChampKey) {
      const ac = getChampionByKey(st.autoPickedChampKey);
      if (ac) {
        playFavoriteFanfare(settingsRef.current?.soundEffects, settingsRef.current?.soundVolume);
        showToast(`Auto-wybrano ulubioną postać: ${ac.name}!`);
      }
    }

    if (st.phase !== 'champ_select') {
      alertedLobbyFavsRef.current.clear();
    } else if (!st.autoPickedChampKey && settingsRef.current?.autoPickFavorites === false) {
      const favKeys = (settingsRef.current?.favoriteChampionKeys || []).map(Number);
      if (favKeys.length > 0) {
        const favSet = new Set(favKeys);
        const pool = [
          ...(st.offeredChampionKeys || []),
          ...(st.benchChampionKeys || [])
        ].map(Number);
        const curKey = Number(st.championKey || 0);
        const newlyFound = [];
        for (const k of pool) {
          if (k > 0 && k !== curKey && favSet.has(k) && !alertedLobbyFavsRef.current.has(k)) {
            alertedLobbyFavsRef.current.add(k);
            const ch = getChampionByKey(k);
            if (ch) newlyFound.push(ch.name);
          }
        }
        if (newlyFound.length > 0) {
          playFavoriteFanfare(settingsRef.current?.soundEffects, settingsRef.current?.soundVolume);
          showToast(`★ Ulubiona postać dostępna w lobby: ${newlyFound.join(', ')}!`);
        }
      }
    }

    // 1. Track live in-game run snapshot (always carry canonical gameId so zero duplicates ever occur!)
    if (st.phase === 'in_game') {
      const stats = st.liveStats || {};
      const runKey = `${st.championName || championIdRef.current}__${(st.enemyChampions || []).slice().sort().join(',')}`;
      const existing = liveRunRef.current;
      const canonicalGameId = Number(st.gameId || existing?.gameId || 0);
      const runId =
        canonicalGameId > 0
          ? `game_${canonicalGameId}`
          : existing && existing.runKey === runKey
          ? existing.id
          : `run_${Date.now()}`;
      liveRunRef.current = {
        id: runId,
        gameId: canonicalGameId > 0 ? canonicalGameId : undefined,
        runKey,
        championId:
          (st.championName && findChampionByName(st.championName)?.id) || championIdRef.current,
        buildId: selectedBuildRef.current?.id || '',
        buildName: selectedBuildRef.current?.name || '',
        pickedAugmentIds: [...(pickedAugIdsRef.current || [])],
        finalItems: [...(st.playerItems || [])].filter((id) => id > 0 && id !== 2052),
        enemyIds: (st.enemyChampions || [])
          .map((n) => findChampionByName(n)?.id)
          .filter(Boolean),
        kills: stats.kills ?? 0,
        deaths: stats.deaths ?? 0,
        assists: stats.assists ?? 0,
        duration: st.gameTime || existing?.duration || 0,
        result: st.gameResult || existing?.result || null,
        playedAt: existing?.playedAt || Date.now(),
        logged: existing && existing.runKey === runKey ? existing.logged : false
      };
      if (st.gameResult && !liveRunRef.current.logged) {
        liveRunRef.current.logged = true;
        lastLoggedRunIdRef.current = liveRunRef.current.id;
        upsertHistoryEntry({ ...liveRunRef.current });
      }
    } else if (prevPhase === 'in_game' && st.phase !== 'in_game') {
      if (
        liveRunRef.current &&
        !liveRunRef.current.logged &&
        (liveRunRef.current.duration >= 90 || (liveRunRef.current.pickedAugmentIds || []).length > 0)
      ) {
        liveRunRef.current.logged = true;
        lastLoggedRunIdRef.current = liveRunRef.current.id;
        upsertHistoryEntry({
          ...liveRunRef.current,
          pickedAugmentIds: [...(pickedAugIdsRef.current || [])],
          buildId: selectedBuildRef.current?.id || liveRunRef.current.buildId,
          buildName: selectedBuildRef.current?.name || liveRunRef.current.buildName
        });
      }
      liveRunRef.current = null;
      setLiveScannedIds([]);
      setChampExplicitlySet(false);
      // Sync official Riot match history after game finishes so post-game summary & stats are 100% up to date!
      setTimeout(() => syncLcuMatchHistory(true), 2500);
    }

    // 2. 100% RELIABLE WIN/LOSS CAPTURE FROM LCU `eog-stats-block` AFTER MATCH ENDS!
    if (st.lastEogResult && st.lastEogResult.gameId > 0 && st.lastEogResult.gameId !== lastEogGameIdRef.current) {
      lastEogGameIdRef.current = st.lastEogResult.gameId;
      const eog = st.lastEogResult;
      const eogChamp = getChampionByKey(eog.championKey);
      const summaryEntry = {
        id: `game_${eog.gameId}`,
        gameId: eog.gameId,
        championId: eogChamp ? eogChamp.id : championIdRef.current,
        buildId: selectedBuildRef.current?.id || '',
        buildName: selectedBuildRef.current?.name || '',
        pickedAugmentIds: [...(pickedAugIdsRef.current || [])],
        finalItems: eog.items && eog.items.length > 0 ? eog.items : [],
        kills: eog.kills,
        deaths: eog.deaths,
        assists: eog.assists,
        duration: eog.duration || 0,
        result: eog.result,
        localTeamId: eog.localTeamId || 100,
        eogPlayers: Array.isArray(eog.players) ? eog.players : [],
        playedAt: Date.now()
      };
      upsertHistoryEntry(summaryEntry);
      showToast(
        `Zapisano wynik sesji: ${eog.result === 'Win' ? 'WYGRANA' : 'PORAŻKA'} (${eog.kills}/${eog.deaths}/${eog.assists})`
      );
      // Opt-in anonymous Supabase community stats submission (ZERO PII — only patch, champ, W/L, KDA, items, augments!)
      if (
        rustBridge.isDesktop &&
        settingsRef.current?.communityStatsConsent === true &&
        (eog.result === 'Win' || eog.result === 'Lose') &&
        summaryEntry.championId
      ) {
        rustBridge
          .submitCommunityMatchStats({
            patch: st.clientPatch || '16.24',
            championId: summaryEntry.championId,
            win: eog.result === 'Win',
            kills: Number(eog.kills || 0),
            deaths: Number(eog.deaths || 0),
            assists: Number(eog.assists || 0),
            items: (summaryEntry.finalItems || []).map(Number).filter((x) => x >= 1000 && x !== 2052).slice(0, 6),
            augments: (summaryEntry.pickedAugmentIds || []).slice(0, 6)
          })
          .catch(() => {});
      }
    }

    // Optional "Szybki powrót do lobby po meczu" (Skip Honor -> Play Again, strictly ONCE per gameId!)
    const postGameId = st.honorBallot?.gameId || st.lastEogResult?.gameId || 0;
    if (
      rustBridge.isDesktop &&
      settingsRef.current?.fastReturnToLobby &&
      postGameId > 0 &&
      (st.phase === 'end_of_game' || Boolean(st.honorBallot)) &&
      fastReturnDoneGameIdRef.current !== postGameId
    ) {
      fastReturnDoneGameIdRef.current = postGameId;
      setTimeout(async () => {
        try {
          if (st.honorBallot) {
            await rustBridge.skipHonor(postGameId);
          }
          await new Promise((r) => setTimeout(r, 2400));
          // Strictly return to lobby WITHOUT starting matchmaking queue!
          const res = await rustBridge.lobbyPlayAgain(false);
          if (res?.ok) {
            showToast('Wrócono do poczekalni (bez uruchamiania kolejki)');
          }
        } catch {}
      }, 600);
    }

    if (
      prevPhase === 'in_game' &&
      (st.phase === 'lobby' || st.phase === 'offline' || st.phase === 'champ_select')
    ) {
      setEnemyIds([]);
    }
    if (
      (prevPhase === 'in_game' && st.phase !== 'in_game') ||
      (prevPhase !== 'champ_select' && st.phase === 'champ_select')
    ) {
      manualBuildSelectedRef.current = false;
      restoredMatchKeyRef.current = '';
      lastAutoPickAtRef.current = 0;
      liveScannedIdsRef.current = [];
      setPickedAugmentIds([]);
      setLiveScannedIds([]);
    }
    // Reset stale Baza filters/selections & cached active-match session whenever a match or champ-select ends!
    const wasInMatchFlow =
      prevPhase === 'in_game' ||
      prevPhase === 'champ_select' ||
      prevPhase === 'end_of_game' ||
      prevPhase === 'pre_end_of_game' ||
      prevPhase === 'waiting_for_stats';
    const isNowIdleOutOfMatch =
      st.phase === 'lobby' || st.phase === 'offline' || st.phase === 'none';
    if ((prevPhase === 'in_game' && st.phase !== 'in_game') || (wasInMatchFlow && isNowIdleOutOfMatch)) {
      try {
        localStorage.removeItem('chaoshub_active_cards_v1');
      } catch (_) {}
      setChampExplicitlySet(false);
      setSessionSkinNum(null);
      setSessionSkinId(null);
      setAugSearch('');
      setAugRarity('ALL');
      setAugFilter('ALL');
      setAugVisibleLimit(36);
      setCardsCatalogFiltersOpen(false);
      if (isNowIdleOutOfMatch) {
        setChampionId(ALL_CHAMPIONS[0]?.id || 'Malphite');
        setBuildId('');
      }
      setBazaResetSeq((s) => s + 1);
    }
    prevPhaseRef.current = st.phase || 'offline';

    let detected = null;
    if (st.phase === 'in_game' && st.championName) {
      detected = findChampionByName(st.championName);
    } else if (st.phase === 'champ_select' && st.championKey) {
      detected = getChampionByKey(st.championKey);
    }

    const mappedEnemies =
      st.phase === 'in_game' && Array.isArray(st.enemyChampions) && st.enemyChampions.length > 0
        ? st.enemyChampions
            .map((n) => findChampionByName(n))
            .filter(Boolean)
            .map((c) => c.id)
        : [];
    if (mappedEnemies.length > 0) setEnemyIds(mappedEnemies);

    if (detected) {
      const { preferred } = getBuildsForChampion(detected, settingsRef.current?.customBuilds);
      let inferredBuildId = preferred.length > 0 ? preferred[0].id : '';
      if (settingsRef.current?.enablePersonalLearning !== false && personalProfileRef.current) {
        const learned = getLearnedBuildForChampion(
          personalProfileRef.current,
          detected.id,
          preferred
        );
        if (learned?.build) inferredBuildId = learned.build.id;
      }

      if (
        st.phase === 'in_game' &&
        !manualBuildSelectedRef.current &&
        Array.isArray(st.playerItems) &&
        st.playerItems.length > 0 &&
        preferred.length > 1
      ) {
        const ownedSet = new Set(st.playerItems.map(String));
        let bestScore = 0;
        for (const b of preferred) {
          let hits = 0;
          for (const k of b.core || []) {
            const it = getItem(k);
            if (it && ownedSet.has(String(it.id))) hits += 2;
          }
          for (const k of b.boots || []) {
            const it = getItem(k);
            if (it && ownedSet.has(String(it.id))) hits += 1;
          }
          if (hits > bestScore) {
            bestScore = hits;
            inferredBuildId = b.id;
          }
        }
      }

      setChampionId((prev) => {
        if (prev !== detected.id && inferredBuildId) setBuildId(inferredBuildId);
        return detected.id;
      });
      if (st.phase === 'in_game' && !manualBuildSelectedRef.current && inferredBuildId) {
        setBuildId((prev) => prev || inferredBuildId);
      }

      // Track equipped base skinNum / skinId across Champ Select -> Loading -> InProgress!
      if (st.phase === 'champ_select' || st.phase === 'in_game') {
        if (typeof st.selectedSkinNum === 'number' && Number.isFinite(st.selectedSkinNum)) {
          setSessionSkinNum(st.selectedSkinNum);
        }
        if (typeof st.selectedSkinId === 'number' && st.selectedSkinId > 0) {
          setSessionSkinId(st.selectedSkinId);
        }
      }

      // Mid-game session recovery
      if (st.phase === 'in_game') {
        const matchKey = `${detected.id}__${[...mappedEnemies].sort().join(',')}`;
        if (restoredMatchKeyRef.current !== matchKey) {
          restoredMatchKeyRef.current = matchKey;
          const tryApplyRestored = (saved) => {
            if (!saved) return false;
            const ageMs = Date.now() - Number(saved.updatedAt || 0);
            const sameMatch =
              saved.matchKey === matchKey ||
              (saved.championId === detected.id && ageMs < 60 * 60 * 1000);
            if (!sameMatch || ageMs >= 90 * 60 * 1000) return false;
            if (Array.isArray(saved.pickedAugmentIds) && saved.pickedAugmentIds.length > 0) {
              const deduped = Array.from(new Set(saved.pickedAugmentIds.filter(Boolean))).slice(0, 5);
              setPickedAugmentIds((cur) => (cur.length > 0 ? cur : deduped));
            }
            if (saved.buildId) {
              manualBuildSelectedRef.current = true;
              setBuildId(saved.buildId);
            }
            if (typeof saved.selectedSkinNum === 'number' && Number.isFinite(saved.selectedSkinNum)) {
              setSessionSkinNum((cur) => (cur != null && cur > 0 ? cur : saved.selectedSkinNum));
            }
            if (typeof saved.selectedSkinId === 'number' && saved.selectedSkinId > 0) {
              setSessionSkinId((cur) => (cur || saved.selectedSkinId));
            }
            showToast(`Przywrócono stan meczu: ${detected.name}`);
            return true;
          };

          if (rustBridge.isDesktop) {
            rustBridge.loadMatchSession().then((saved) => {
              if (leagueStatusRef.current?.phase !== 'in_game') return;
              if (!tryApplyRestored(saved)) {
                try {
                  const lsRaw = localStorage.getItem('chaoshub_active_cards_v1');
                  if (lsRaw) tryApplyRestored(JSON.parse(lsRaw));
                } catch (_) {}
              }
            });
          } else {
            try {
              const lsRaw = localStorage.getItem('chaoshub_active_cards_v1');
              if (lsRaw) tryApplyRestored(JSON.parse(lsRaw));
            } catch (_) {}
          }
        }
      }
    }
  };

  // v0.61.0 Deferred non-blocking live dataset refresh (never blocks <0.3s initial paint!)
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      if (!alive) return;
      syncLiveMayhemDataset(false).then((meta) => {
        if (alive && meta) setLiveMayhemMeta(meta);
      });
    }, 900);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);

  // rAF-coalesced state sync to lightweight Overlay window
  useEffect(() => {
    if (!rustBridge.isDesktop || !configLoadedFromDisk) return;
    const rafId = requestAnimationFrame(() => {
      rustBridge.syncAppState({
        championId,
        buildId,
        pickedAugmentIds,
        enemyIds,
        liveMayhemMeta,
        settings
      });
    });
    return () => cancelAnimationFrame(rafId);
  }, [championId, buildId, pickedAugmentIds, enemyIds, liveMayhemMeta, settings, configLoadedFromDisk]);

  useEffect(() => {
    const activeMatchPhase =
      leagueStatus.phase === 'champ_select' ||
      leagueStatus.phase === 'in_game' ||
      leagueStatus.phase === 'loading' ||
      leagueStatus.phase === 'reconnect';
    if (!activeMatchPhase) return;
    const matchKey = `${championId}__${[...enemyIds].sort().join(',')}`;
    const resolvedSkinNum =
      typeof leagueStatus.selectedSkinNum === 'number'
        ? leagueStatus.selectedSkinNum
        : sessionSkinNum;
    const resolvedSkinId =
      typeof leagueStatus.selectedSkinId === 'number' && leagueStatus.selectedSkinId > 0
        ? leagueStatus.selectedSkinId
        : sessionSkinId;
    const sessionPayload = {
      matchKey,
      championId,
      buildId,
      pickedAugmentIds: pickedAugmentIds.slice(0, 5),
      selectedSkinNum: resolvedSkinNum,
      selectedSkinId: resolvedSkinId,
      updatedAt: Date.now()
    };
    try {
      localStorage.setItem('chaoshub_active_cards_v1', JSON.stringify(sessionPayload));
    } catch (_) {}
    if (rustBridge.isDesktop) {
      rustBridge.saveMatchSession(sessionPayload);
    }
  }, [
    leagueStatus.phase,
    leagueStatus.selectedSkinNum,
    leagueStatus.selectedSkinId,
    sessionSkinNum,
    sessionSkinId,
    championId,
    buildId,
    pickedAugmentIds,
    enemyIds
  ]);

  const champion = useMemo(() => getChampionById(championId), [championId]);

  // Apply Accent Theme (static in idle -> 0% background CPU; ARGB cycles ONLY if user explicitly picked 'argb'!)
  const inLobbyOrGame =
    leagueStatus.phase === 'in_game' || leagueStatus.phase === 'champ_select';
  const useArgbIdle = !champExplicitlySet && !inLobbyOrGame;
  const perfMode = settings.perfMode || 'eco_30';
  const uiSkin = normalizeUiSkin(settings.uiSkin);

  useLayoutEffect(() => {
    applyThemeToDocument(settings, champion, useArgbIdle);
    document.documentElement.classList.remove('ui-compact');
  }, [
    settings.surfacePreset,
    settings.surfaceStyle,
    settings.customCanvasHex,
    settings.customCardHex,
    settings.toneBrightness,
    settings.toneContrast,
    settings.accentTheme,
    settings.customAccentHex,
    settings.borderStyle,
    settings.uiRadius,
    settings.uiDensity,
    settings.uiScale,
    settings.animationLevel,
    settings.enableUiAnimations,
    champion,
    useArgbIdle
  ]);

  useEffect(() => {
    const isUltraEco = perfMode === 'ultra_eco';
    document.documentElement.classList.toggle(
      'no-ui-motion',
      isUltraEco || settings.enableUiAnimations === false
    );
    document.documentElement.classList.toggle('fps-cap-30', perfMode === 'eco_30');
  }, [perfMode, settings.enableUiAnimations]);

  // Smooth Sliding Pill / Rail Indicator measurement for top 4 main nav tabs
  useLayoutEffect(() => {
    const updateSlider = () => {
      const btn = navBtnRefs.current[activeTab];
      if (!btn) {
        setNavSlider((prev) => (prev.ready ? { ...prev, ready: false } : prev));
        return;
      }
      setNavSlider({
        left: btn.offsetLeft,
        width: btn.offsetWidth,
        top: btn.offsetTop,
        height: btn.offsetHeight,
        ready: true
      });
    };
    updateSlider();
    const raf = requestAnimationFrame(updateSlider);
    window.addEventListener('resize', updateSlider);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', updateSlider);
    };
  }, [activeTab, uiSkin]);
  const currentChampFavIds = useMemo(
    () => favoritesByChamp[champion.id] || [],
    [favoritesByChamp, champion.id]
  );
  const { preferred: preferredBuilds, others: otherBuilds } = useMemo(
    () => getBuildsForChampion(champion, settings.customBuilds),
    [champion, settings.customBuilds]
  );
  const selectedBuild = useMemo(
    () => resolveSelectedBuild(champion, buildId, settings.customBuilds),
    [champion, buildId, settings.customBuilds]
  );
  const learnedBuildInfo = useMemo(
    () =>
      settings.enablePersonalLearning !== false
        ? getLearnedBuildForChampion(personalProfile, champion.id, preferredBuilds)
        : null,
    [settings.enablePersonalLearning, personalProfile, champion.id, preferredBuilds]
  );

  const playerItemsKey = (leagueStatus.playerItems || []).join(',');
  const stablePlayerItems = useMemo(
    () => (playerItemsKey ? playerItemsKey.split(',').map(Number) : []),
    [playerItemsKey]
  );
  const enemyItemsKey = (leagueStatus.enemyItems || []).join(',');
  const stableEnemyItems = useMemo(
    () => (enemyItemsKey ? enemyItemsKey.split(',').map(Number) : []),
    [enemyItemsKey]
  );

  useEffect(() => {
    preferredBuildsRef.current = preferredBuilds;
    selectedBuildRef.current = selectedBuild;
    championIdRef.current = championId;
    pickedAugIdsRef.current = pickedAugmentIds;
  }, [preferredBuilds, selectedBuild, championId, pickedAugmentIds]);

  const activeLearningProfile =
    settings.enablePersonalLearning !== false ? personalProfile : null;

  const liveEnemyProfile = useMemo(() => {
    const roster = leagueStatus.liveRoster || [];
    if (roster.length === 0) return null;
    return analyzeLiveMatchState(roster, 0, selectedBuild)?.liveEnemyProfile || null;
  }, [leagueStatus.liveRoster, selectedBuild]);

  const [rustRankTick, setRustRankTick] = useState(0);
  useEffect(() => subscribeRustRankCache(() => setRustRankTick((t) => t + 1)), []);

  const liveMatchExtras = useMemo(
    () => ({
      enemyItemIds: stableEnemyItems,
      liveStats: leagueStatus.liveStats || null
    }),
    [stableEnemyItems, leagueStatus.liveStats]
  );

  const rankedAugments = useMemo(
    () => {
      void rustRankTick;
      return getRankedAugments(
        champion,
        selectedBuild,
        pickedAugmentIds,
        stablePlayerItems,
        currentChampFavIds,
        enemyIds,
        activeLearningProfile,
        liveEnemyProfile,
        liveMayhemMeta,
        liveMatchExtras
      );
    },
    [
      rustRankTick,
      champion,
      selectedBuild,
      pickedAugmentIds,
      stablePlayerItems,
      currentChampFavIds,
      enemyIds,
      activeLearningProfile,
      liveEnemyProfile,
      liveMayhemMeta,
      liveMatchExtras
    ]
  );

  useEffect(() => {
    rankedAugmentsRef.current = rankedAugments;
  }, [rankedAugments]);

  const quickCounters = useMemo(
    () => getCounterRecommendations(enemyIds, selectedBuild, stableEnemyItems),
    [enemyIds, selectedBuild, stableEnemyItems]
  );
  const adaptedItems = useMemo(
    () => getAugmentAdaptedItems(champion, selectedBuild, pickedAugmentIds),
    [champion, selectedBuild, pickedAugmentIds]
  );
  const champDeepProfile = useMemo(
    () => getChampionDeepProfile(champion, rankedAugments, selectedBuild, settings),
    [champion, rankedAugments, selectedBuild, settings]
  );
  const liveAllyIdentifiers =
    leagueStatus.phase === 'in_game' && (leagueStatus.allyChampions || []).length > 0
      ? leagueStatus.allyChampions
      : leagueStatus.allyChampionKeys || [];
  const teamCompAnalysis = useMemo(
    () => analyzeTeamComposition(liveAllyIdentifiers, champion, preferredBuilds),
    [liveAllyIdentifiers, champion, preferredBuilds]
  );
  // Adaptive Build auto-pivot: if player didn't manually lock a build and buys off-build completed items in-game,
  // smoothly switch active build so Next Buy and Overlay stay synchronized with real purchases!
  useEffect(() => {
    if (leagueStatus.phase !== 'in_game' || manualBuildSelectedRef.current) return;
    const adaptive = detectAdaptiveBuild(preferredBuilds, selectedBuild, stablePlayerItems);
    if (adaptive && adaptive.id && adaptive.id !== selectedBuild.id) {
      setBuildId(adaptive.id);
    }
  }, [leagueStatus.phase, preferredBuilds, selectedBuild, stablePlayerItems]);

  const nextBuyInfo = useMemo(
    () =>
      getNextBuyRecommendation(
        selectedBuild,
        stablePlayerItems,
        leagueStatus.liveStats?.currentGold || 0,
        quickCounters,
        adaptedItems
      ),
    [selectedBuild, stablePlayerItems, leagueStatus.liveStats?.currentGold, quickCounters, adaptedItems]
  );
  const augmentMilestone = useMemo(
    () =>
      getAugmentMilestoneInfo(
        leagueStatus.liveAbilities?.level || 0,
        pickedAugmentIds.length,
        leagueStatus.liveStats
      ),
    [leagueStatus.liveAbilities?.level, pickedAugmentIds.length, leagueStatus.liveStats]
  );
  const skillRec = useMemo(
    () => getNextSkillRecommendation(champion.id, selectedBuild, leagueStatus.liveAbilities),
    [champion.id, selectedBuild, leagueStatus.liveAbilities]
  );

  // Desktop live Level % estimator (mirrors Overlay estimator for GRA milestone slots!)
  const isInGameNow = leagueStatus.phase === 'in_game';
  const deskMatchSig = `${champion.id}__${(enemyIds || []).slice().sort().join(',')}`;
  const myDeskRoster = useMemo(
    () => (leagueStatus.liveRoster || []).find((p) => p.isMe),
    [leagueStatus.liveRoster]
  );
  const deskTakedowns = (leagueStatus.liveStats?.kills || 0) + (leagueStatus.liveStats?.assists || 0);
  const deskCs = myDeskRoster?.creepScore || 0;

  useEffect(() => {
    syncAnchorRef.current = { gameTime: Number(leagueStatus.gameTime || 0), wallMs: Date.now() };
    levelTrackerRef.current = updateLevelTracker(levelTrackerRef.current, {
      inGame: isInGameNow,
      matchSig: deskMatchSig,
      level: leagueStatus.liveAbilities?.level || 0,
      gameTime: Number(leagueStatus.gameTime || 0),
      takedowns: deskTakedowns,
      cs: deskCs,
      isDead: Boolean(leagueStatus.liveStats?.isDead)
    });
  }, [
    isInGameNow,
    deskMatchSig,
    leagueStatus.liveAbilities?.level,
    leagueStatus.gameTime,
    deskTakedowns,
    deskCs,
    leagueStatus.liveStats?.isDead
  ]);

  // Pause 1s XP clock tick completely when not in-game, not on GRA tab, or when desktop window is minimized/hidden!
  useEffect(() => {
    if (!isInGameNow || activeTab !== 'gra' || !windowActive) return;
    const id = setInterval(() => setClockTick((t) => (t + 1) % 100000), 1500);
    return () => clearInterval(id);
  }, [isInGameNow, activeTab, windowActive]);

  useEffect(() => {
    setLiveXpPct(null);
  }, [isInGameNow, leagueStatus.liveAbilities?.level]);

  const liveMatchClockSec = useMemo(() => {
    void clockTick;
    if (!isInGameNow) return 0;
    const elapsed = Math.max(0, (Date.now() - syncAnchorRef.current.wallMs) / 1000);
    return Math.floor(Number(syncAnchorRef.current.gameTime || 0) + elapsed);
  }, [clockTick, isInGameNow]);

  const levelProgress = useMemo(() => {
    void clockTick;
    if (!isInGameNow) return null;
    const elapsed = Math.max(0, (Date.now() - syncAnchorRef.current.wallMs) / 1000);
    const est = computeLevelProgress(levelTrackerRef.current, {
      inGame: true,
      level: leagueStatus.liveAbilities?.level || 0,
      gameTime: Number(syncAnchorRef.current.gameTime || 0) + elapsed,
      takedowns: deskTakedowns,
      cs: deskCs,
      isDead: Boolean(leagueStatus.liveStats?.isDead)
    });
    if (est && typeof liveXpPct === 'number' && est.level < 18) {
      const pct = Math.max(0, Math.min(99, Math.round(liveXpPct)));
      return {
        ...est,
        pct,
        isExactPixel: true,
        waitForMilestone: est.isApproachingMilestone && pct >= 75
      };
    }
    return est;
  }, [
    clockTick,
    isInGameNow,
    leagueStatus.liveAbilities?.level,
    deskTakedowns,
    deskCs,
    leagueStatus.liveStats?.isDead,
    liveXpPct
  ]);

  const handleAutoCalibrateSkillHud = useCallback(async () => {
    playSoftTap(settingsRef.current?.soundEffects, settingsRef.current?.soundVolume);
    try {
      const hudCfg = await rustBridge.getLolHudConfig();
      const cal = computeSkillHudCalibration(hudCfg);
      setLolHudInfo({ ...hudCfg, ...cal });
      updateSettings({
        ...(settingsRef.current || DEFAULT_SETTINGS),
        autoCalibrateSkillHud: true,
        skillSlotScale: cal.skillSlotScale,
        skillSlotBottomPct: cal.skillSlotBottomPct,
        skillSlotCenterXPct: cal.skillSlotCenterXPct,
        skillNudgeXPct: 0,
        skillNudgeYPct: 0,
        skillNudgeScale: 0
      });
      showToast(
        hudCfg.found
          ? `Skalibrowano QWER pod LoL HUD ${cal.globalScalePct}% (${cal.width}×${cal.height})!`
          : `Zastosowano domyślną kalibrację QWER (${cal.width}×${cal.height})`
      );
    } catch (_) {
      showToast('Nie udało się odczytać pliku konfiguracji LoL');
    }
  }, [updateSettings, showToast]);

  // Silent auto-recalibration whenever entering a match OR opening HUD Preview/Edit mode
  // so changing LoL GlobalScale (0..100) or resolution in-game updates QWER immediately.
  const prevRecalTriggerRef = useRef({ inGame: false, preview: false });
  useEffect(() => {
    if (!rustBridge.isDesktop || !configLoadedFromDisk) return;
    const inGame = leagueStatus.phase === 'in_game';
    const preview = Boolean(overlayStatus?.previewMode);
    const prev = prevRecalTriggerRef.current;
    prevRecalTriggerRef.current = { inGame, preview };
    if (settingsRef.current?.autoCalibrateSkillHud === false) return;
    if ((inGame && !prev.inGame) || (preview && !prev.preview)) {
      rustBridge
        .getLolHudConfig()
        .then((hudCfg) => {
          if (!hudCfg?.found) return;
          const cal = computeSkillHudCalibration(hudCfg);
          setLolHudInfo({ ...hudCfg, ...cal });
          const cur = settingsRef.current || DEFAULT_SETTINGS;
          if (
            cur.skillSlotScale !== cal.skillSlotScale ||
            cur.skillSlotBottomPct !== cal.skillSlotBottomPct ||
            cur.skillSlotCenterXPct !== cal.skillSlotCenterXPct
          ) {
            updateSettings({
              ...cur,
              skillSlotScale: cal.skillSlotScale,
              skillSlotBottomPct: cal.skillSlotBottomPct,
              skillSlotCenterXPct: cal.skillSlotCenterXPct,
              skillNudgeXPct: 0,
              skillNudgeYPct: 0,
              skillNudgeScale: 0
            });
          }
        })
        .catch(() => {});
    }
  }, [leagueStatus.phase, overlayStatus?.previewMode, configLoadedFromDisk, updateSettings]);

  const handleHuntCombo = useCallback(
    async (combo, alreadyHunting) => {
      if (!combo) return;
      const topA = combo.aAugs?.[0];
      const topB = combo.bAugs?.[0];
      if (!topA || !topB) return;
      playSoftTap(settingsRef.current?.soundEffects, settingsRef.current?.soundVolume);
      const targets = [topA, topB];
      for (const aug of targets) {
        const shouldToggle = alreadyHunting ? aug.isFavorite : !aug.isFavorite;
        if (!shouldToggle) continue;
        if (rustBridge.isDesktop) {
          const payload = await rustBridge.toggleFavoriteAugment(champion.id, aug.id);
          if (payload) setFavoritesByChamp(payload.favorites || {});
        } else {
          setFavoritesByChamp((prev) => {
            const cur = prev[champion.id] || [];
            const nextList = cur.includes(aug.id)
              ? cur.filter((x) => x !== aug.id)
              : [...cur, aug.id];
            return { ...prev, [champion.id]: nextList };
          });
        }
      }
      showToast(
        alreadyHunting
          ? `Zakończono polowanie: ${combo.label}`
          : `★ Polujesz na Combo: ${topA.namePl || topA.name} + ${topB.namePl || topB.name}!`
      );
    },
    [champion.id, showToast]
  );
  const ownedItemIdSet = useMemo(() => new Set(stablePlayerItems.map(String)), [stablePlayerItems]);
  const ownedHasAnyTier2Boots = useMemo(
    () => Array.from(ownedItemIdSet).some((id) => TIER2_BOOTS_IDS.has(id)),
    [ownedItemIdSet]
  );
  const liveScannedAugments = useMemo(
    () => liveScannedIds.map((id) => rankedAugments.find((a) => a.id === id)).filter(Boolean),
    [liveScannedIds, rankedAugments]
  );

  const doExportItemSets = useCallback(() => {
    if (!rustBridge.isDesktop) return;
    const allSets = buildAllRiotItemSets(
      champion,
      selectedBuild,
      enemyIds,
      pickedAugmentIds,
      settings.customBuilds
    );
    rustBridge.exportItemSets(champion.id, allSets).then((res) => res && setItemSetStatus(res));
  }, [champion, selectedBuild, enemyIds, pickedAugmentIds, settings.customBuilds]);

  useEffect(() => {
    if (!rustBridge.isDesktop || !settings.autoExportItemSet) return;
    doExportItemSets();
  }, [doExportItemSets, settings.autoExportItemSet]);

  // One-shot automatic Lobby Summoner Spells (ONLY in ARAM queues 2400/450 — NEVER overwrite Ranked/SR spells!)
  useEffect(() => {
    if (!rustBridge.isDesktop || !configLoadedFromDisk) return;
    if (leagueStatus.phase !== 'champ_select') {
      autoSpelledChampRef.current = null;
      return;
    }
    if (
      leagueStatus.queueId != null &&
      leagueStatus.queueId !== 2400 &&
      leagueStatus.queueId !== 450
    ) {
      return;
    }
    // v0.50: Auto-czary removed completely — manual spell selection in Lobby/Champ Select remains active.
    return;
  }, [
    configLoadedFromDisk,
    leagueStatus.phase,
    leagueStatus.championKey,
    leagueStatus.spell1Id,
    leagueStatus.spell2Id,
    settings,
    champion.id,
    selectedBuild,
    showToast
  ]);

  const handleToggleFavorite = useCallback(
    async (augId) => {
      playSoftTap(settings.soundEffects, settings.soundVolume);
      if (rustBridge.isDesktop) {
        const payload = await rustBridge.toggleFavoriteAugment(champion.id, augId);
        if (payload) setFavoritesByChamp(payload.favorites || {});
      } else {
        setFavoritesByChamp((prev) => {
          const cur = prev[champion.id] || [];
          const nextList = cur.includes(augId) ? cur.filter((x) => x !== augId) : [...cur, augId];
          const nextMap = { ...prev, [champion.id]: nextList };
          try {
            localStorage.setItem(LOCAL_FAV_FALLBACK_KEY, JSON.stringify(nextMap));
          } catch (_) {}
          return nextMap;
        });
      }
    },
    [champion.id, settings.soundEffects, settings.soundVolume]
  );

  const handleSelectChampion = useCallback(
    async (cid) => {
      playSoftTap(settings.soundEffects, settings.soundVolume);
      const c = getChampionById(cid);
      setChampionId(c.id);
      setChampExplicitlySet(true);
      setQuickChampPickerOpen(false);
      const { preferred } = getBuildsForChampion(c, settings.customBuilds);
      const learned =
        settings.enablePersonalLearning !== false
          ? getLearnedBuildForChampion(personalProfile, c.id, preferred)
          : null;
      if (learned?.build) setBuildId(learned.build.id);
      else if (preferred.length > 0) setBuildId(preferred[0].id);

      if (rustBridge.isDesktop && leagueStatus.phase === 'champ_select') {
        const onBench = (leagueStatus.benchChampionKeys || []).includes(Number(c.key));
        const inOffered = (leagueStatus.offeredChampionKeys || []).includes(Number(c.key));
        if (onBench || inOffered || leagueStatus.canPickAny) {
          const res = await rustBridge.lobbyPickChampion(c.key, false);
          if (res?.message) showToast(res.message);
        }
      }
    },
    [
      settings.soundEffects,
      settings.soundVolume,
      settings.enablePersonalLearning,
      settings.customBuilds,
      personalProfile,
      leagueStatus.phase,
      leagueStatus.benchChampionKeys,
      leagueStatus.offeredChampionKeys,
      leagueStatus.canPickAny,
      showToast
    ]
  );

  const handleSelectBuild = useCallback(
    (bid) => {
      manualBuildSelectedRef.current = true;
      playSoftTap(settings.soundEffects, settings.soundVolume);
      setBuildId(bid);
    },
    [settings.soundEffects, settings.soundVolume]
  );

  const handleSaveCustomBuild = useCallback(
    (customBuild) => {
      const prevMap = settings.customBuilds || {};
      const existingList = Array.isArray(prevMap[champion.id]) ? prevMap[champion.id] : [];
      const nextList = [
        customBuild,
        ...existingList.filter((b) => b.id !== customBuild.id)
      ].slice(0, 6);
      const nextSettings = {
        ...settings,
        customBuilds: { ...prevMap, [champion.id]: nextList }
      };
      updateSettings(nextSettings);
      manualBuildSelectedRef.current = true;
      setBuildId(customBuild.id);
      setBuildEditorOpen(false);
      showToast(`Zapisano własny build: ${customBuild.name}`);
    },
    [champion.id, settings, updateSettings, showToast]
  );

  const handleDeleteCustomBuild = useCallback(
    (bid) => {
      const prevMap = settings.customBuilds || {};
      const existingList = Array.isArray(prevMap[champion.id]) ? prevMap[champion.id] : [];
      const nextList = existingList.filter((b) => b.id !== bid);
      const nextMap = { ...prevMap };
      if (nextList.length > 0) nextMap[champion.id] = nextList;
      else delete nextMap[champion.id];
      updateSettings({ ...settings, customBuilds: nextMap });
      setBuildId('');
      setBuildEditorOpen(false);
      showToast('Usunięto własny build');
    },
    [champion.id, settings, updateSettings, showToast]
  );

  const handleAddItemToCustomBuild = useCallback(
    (itemKey, section = 'core') => {
      const base = selectedBuild || {};
      const list = [...(base[section] || [])];
      if (!list.includes(itemKey)) {
        list.push(itemKey);
      }
      const customId = base.isCustom ? base.id : `custom_${champion.id}_${Date.now()}`;
      const nextBuild = {
        id: customId,
        name: base.isCustom ? base.name : `${base.name || 'Mój Build'} (Własny)`,
        badge: 'WŁASNY',
        damageType: base.damageType || 'AP',
        style: base.style || 'custom',
        description: `Twój spersonalizowany build dla ${champion.name}.`,
        isCustom: true,
        starter: [...(base.starter || [])],
        core: section === 'core' ? list.slice(0, 5) : [...(base.core || [])],
        boots: [...(base.boots || [])],
        situational: section === 'situational' ? list.slice(0, 6) : [...(base.situational || [])]
      };
      handleSaveCustomBuild(nextBuild);
    },
    [champion.id, champion.name, selectedBuild, handleSaveCustomBuild]
  );

  const runLobbyAction = useCallback(
    async (fn, ...args) => {
      const s = settingsRef.current || DEFAULT_SETTINGS;
      playSoftTap(s.soundEffects, s.soundVolume);
      const res = await fn(...args);
      if (res?.message) showToast(res.message);
      return res;
    },
    [showToast]
  );

  const handlePlayAgain = useCallback(() => runLobbyAction(() => rustBridge.lobbyPlayAgain(false)), [runLobbyAction]);
  const handleAcceptMatch = useCallback(() => runLobbyAction(() => rustBridge.lobbyRespondReadyCheck(true)), [runLobbyAction]);
  const handleDeclineMatch = useCallback(() => runLobbyAction(() => rustBridge.lobbyRespondReadyCheck(false)), [runLobbyAction]);
  const handleToggleQueue = useCallback((s) => runLobbyAction((x) => rustBridge.lobbyToggleQueue(x), s), [runLobbyAction]);

  // =========================================================================
  // PERSISTENT SHARED PARTY ROOM ("Wspólny Lider") — LIVES IN App.jsx SO IT
  // SURVIVES ALL MATCH PHASES (Lobby -> Champ Select -> InGame -> EOG -> Lobby)
  // UNTIL EVERY MEMBER EXPLICITLY LEAVES!
  // =========================================================================
  const [sharedRoom, setSharedRoom] = useState(null);
  const [sharedRoomToken, setSharedRoomToken] = useState('');
  const [sharedRoomReady, setSharedRoomReady] = useState(true);
  const [sharedRoomBusy, setSharedRoomBusy] = useState(false);
  const [sharedRoomAutoHash, setSharedRoomAutoHash] = useState('');
  const [lastRoomPing, setLastRoomPing] = useState(null);
  const lastRoomPingTimerRef = useRef(null);
  const [availableUpdateVersion, setAvailableUpdateVersion] = useState(null);
  const [pendingAutoUpdateInfo, setPendingAutoUpdateInfo] = useState(null);
  const autoUpdateAttemptedVerRef = useRef('');
  const autoUpdateDeferredToastVerRef = useRef('');
  const sharedRoomGenRef = useRef(0);
  const sharedRoomSeqRef = useRef(0);
  const sharedRoomLastBtnRef = useRef(0);
  const sharedRoomTokenRef = useRef('');
  const sharedRoomCodeRef = useRef('');
  const sharedRoomAutoHashRef = useRef('');
  const autoSyncAttemptedHashRef = useRef('');

  // Background update check (12s after boot + every 30 min while desktop app runs)
  useEffect(() => {
    if (!rustBridge.isDesktop) return;
    let alive = true;
    const runCheck = () => {
      const includeBeta = Boolean(
        settingsRef.current?.developerMode && settingsRef.current?.betaUpdateChannel
      );
      rustBridge
        .checkForUpdate(includeBeta)
        .then((res) => {
          if (!alive || !res?.ok || !res?.updateAvailable || !res?.latestVersion) return;
          setAvailableUpdateVersion(res.latestVersion);
          setPendingAutoUpdateInfo(res);
        })
        .catch(() => {});
    };
    const t = setTimeout(runCheck, 12000);
    const iv = setInterval(runCheck, 30 * 60 * 1000);
    return () => {
      alive = false;
      clearTimeout(t);
      clearInterval(iv);
    };
  }, []);

  // Safe Auto-Update executor:
  // - Hard requirement: `hasVerifiedChecksum === true` (never installs without SHA256SUMS!)
  // - Never interrupts `in_game` or `champ_select`; waits safely until returning to Lobby/idle.
  // - Max 1 automatic attempt per `latestVersion` to avoid retry loops on network error.
  useEffect(() => {
    if (!rustBridge.isDesktop || !settings.autoUpdate) return;
    if (!pendingAutoUpdateInfo?.updateAvailable || !pendingAutoUpdateInfo?.hasVerifiedChecksum) return;
    const ver = pendingAutoUpdateInfo.latestVersion;
    if (!ver || autoUpdateAttemptedVerRef.current === ver) return;

    const matchBusy =
      leagueStatus.phase === 'in_game' || leagueStatus.phase === 'champ_select';
    if (matchBusy) {
      if (autoUpdateDeferredToastVerRef.current !== ver) {
        autoUpdateDeferredToastVerRef.current = ver;
        showToast(`Nowa wersja v${ver} gotowa — zainstaluje się automatycznie po meczu.`);
      }
      return;
    }

    autoUpdateAttemptedVerRef.current = ver;
    showToast(`Auto-Update: pobieram zweryfikowaną wersję v${ver}...`);
    rustBridge.installUpdate(false).catch(() => {});
  }, [settings.autoUpdate, pendingAutoUpdateInfo, leagueStatus.phase, showToast]);

  // Pause decorative Lobby CSS animations ONLY when window is actually hidden/minimized/in tray (~0% idle CPU!)
  // Do NOT freeze animations merely when window loses focus on a 2nd monitor!
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const syncHidden = () => {
      document.documentElement.classList.toggle('ch-window-idle', Boolean(document.hidden));
    };
    syncHidden();
    document.addEventListener('visibilitychange', syncHidden);
    return () => {
      document.removeEventListener('visibilitychange', syncHidden);
      document.documentElement.classList.remove('ch-window-idle');
    };
  }, []);

  const applySharedBuildFromParty = useCallback(
    (sharedBuild) => {
      if (!sharedBuild?.championId) return;
      const targetChamp = getChampionById(sharedBuild.championId);
      const cid = targetChamp?.id || sharedBuild.championId;
      const newId = `shared_${cid}_${Date.now()}`;
      const built = {
        id: newId,
        name: String(sharedBuild.name || 'Build z party').slice(0, 40),
        badge: 'PARTY',
        damageType: 'AP',
        style: 'custom',
        description: `Build udostępniony w party dla ${targetChamp?.name || cid}.`,
        isCustom: true,
        starter: Array.isArray(sharedBuild.starter) ? sharedBuild.starter : [],
        boots: Array.isArray(sharedBuild.boots) ? sharedBuild.boots : [],
        core: Array.isArray(sharedBuild.core) ? sharedBuild.core : [],
        situational: Array.isArray(sharedBuild.situational) ? sharedBuild.situational : []
      };
      const curCfg = settingsRef.current || DEFAULT_SETTINGS;
      const existing = curCfg.customBuilds?.[cid] || [];
      const nextCustom = {
        ...(curCfg.customBuilds || {}),
        [cid]: [built, ...existing.filter((b) => b.name !== built.name)].slice(0, 6)
      };
      updateSettings({ ...curCfg, customBuilds: nextCustom });
      setChampionId(cid);
      manualBuildSelectedRef.current = true;
      setBuildId(newId);
      showToast(`Zastosowano build z party: ${built.name} (${targetChamp?.name || cid})!`);
    },
    [updateSettings, showToast]
  );

  const handleShareBuildToParty = useCallback(
    async (champObj, buildObj) => {
      const code = sharedRoomCodeRef.current;
      const tok = sharedRoomTokenRef.current;
      if (!code || !tok) {
        showToast('Wejdź do lobby ze znajomymi (Lobby Sync), aby udostępnić build.');
        return;
      }
      if (!champObj?.id || !buildObj) return;
      const payload = {
        championId: champObj.id,
        championName: champObj.name || champObj.id,
        name: buildObj.name || `Build ${champObj.name}`,
        starter: Array.isArray(buildObj.starter) ? buildObj.starter : [],
        boots: Array.isArray(buildObj.boots) ? buildObj.boots : [],
        core: Array.isArray(buildObj.core) ? buildObj.core : [],
        situational: Array.isArray(buildObj.situational) ? buildObj.situational : []
      };
      const res = await rustBridge.partyRoomShareBuild(code, tok, payload);
      if (res?.ok) {
        showToast(`Wysłano build „${payload.name}” do znajomych w party!`);
      } else {
        showToast(res?.message || 'Nie udało się wysłać buildu do party.');
      }
    },
    [showToast]
  );

  const [myBgSkinId, setMyBgSkinId] = useState(null);
  useEffect(() => {
    if (!rustBridge.isDesktop || !leagueStatus.connected) {
      setMyBgSkinId(null);
      return;
    }
    let alive = true;
    rustBridge
      .getRiotAccountDetails()
      .then((res) => {
        if (!alive) return;
        const sid = Number(res?.backgroundSkinId || 0);
        setMyBgSkinId(sid >= 1000 ? sid : null);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [leagueStatus.connected]);

  const myRoomProfile = useMemo(() => {
    const prof = leagueStatus?.summonerProfile || null;
    const rawRiot = prof?.gameName || (summonerInfo?.riotId || '').split('#')[0] || '';
    const rawDiscord = settings?.discordUser?.globalName || settings?.discordUser?.username || '';
    const rawDiscordId = settings?.discordUser?.id ? String(settings.discordUser.id).trim() : '';
    const cleanAlias = (raw, fallback) => {
      const c = String(raw || '')
        .replace(/[^A-Za-z0-9 ._-]/g, '')
        .trim()
        .slice(0, 16);
      return c || fallback;
    };
    return {
      label: cleanAlias(rawDiscord || rawRiot, 'Gracz'),
      riotName: cleanAlias(rawRiot, '') || null,
      avatarUrl: settings?.discordUser?.avatarUrl || null,
      bgSkinId: myBgSkinId,
      discordId: /^[0-9]{15,22}$/.test(rawDiscordId) ? rawDiscordId : null
    };
  }, [
    leagueStatus?.summonerProfile?.gameName,
    summonerInfo?.riotId,
    settings?.discordUser?.id,
    settings?.discordUser?.globalName,
    settings?.discordUser?.username,
    settings?.discordUser?.avatarUrl,
    myBgSkinId
  ]);
  const myRoomProfileRef = useRef(myRoomProfile);
  useEffect(() => {
    myRoomProfileRef.current = myRoomProfile;
  }, [myRoomProfile]);

  const normalizeSharedRoom = useCallback((room) => {
    if (!room) return room;
    const normKey = (v) =>
      String(v || '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
    const out = [];
    for (const rawM of Array.isArray(room.members) ? room.members : []) {
      if (!rawM) continue;
      const did = rawM.discordId ? String(rawM.discordId).trim() : null;
      const m = {
        ...rawM,
        discordId: did,
        rank: normalizeRank(rawM.rank),
        isDev: isVerifiedDev(rawM)
      };
      const mRiot = normKey(m.riotName);
      const mLbl = normKey(m.label);
      const dupIdx = out.findIndex((e) => {
        if (did && e.discordId && did === e.discordId) return true;
        if (m.puuid && e.puuid && m.puuid === e.puuid) return true;
        const eRiot = normKey(e.riotName);
        if (mRiot && eRiot && mRiot === eRiot) return true;
        const eLbl = normKey(e.label);
        if (mLbl && eLbl && mLbl === eLbl && mLbl !== 'gracz' && mLbl !== 'lider') return true;
        return false;
      });
      if (dupIdx >= 0) {
        const e = out[dupIdx];
        const mNewer =
          m.isSelf !== e.isSelf
            ? Boolean(m.isSelf)
            : (m.lastSeen || '') !== (e.lastSeen || '')
            ? String(m.lastSeen || '') > String(e.lastSeen || '')
            : Number(m.slot || 0) > Number(e.slot || 0);
        if (mNewer) {
          out[dupIdx] = {
            ...e,
            ...m,
            isLeader: Boolean(m.isLeader || e.isLeader),
            isDev: Boolean(m.isDev || e.isDev),
            discordId: m.discordId || e.discordId || null,
            avatarUrl: m.avatarUrl || e.avatarUrl || null,
            bgSkinId: m.bgSkinId || e.bgSkinId || null
          };
        } else {
          out[dupIdx] = {
            ...m,
            ...e,
            isLeader: Boolean(e.isLeader || m.isLeader),
            isDev: Boolean(e.isDev || m.isDev),
            discordId: e.discordId || m.discordId || null,
            avatarUrl: e.avatarUrl || m.avatarUrl || null,
            bgSkinId: e.bgSkinId || m.bgSkinId || null
          };
        }
      } else {
        out.push(m);
      }
    }
    out.sort((a, b) => Number(a.slot || 0) - Number(b.slot || 0));
    return { ...room, members: out };
  }, []);

  const persistRoomSession = useCallback((code, token, actionSeq, ready) => {
    try {
      if (!code || !token) {
        sessionStorage.removeItem('chaoshub_party_room_v1');
      } else {
        sessionStorage.setItem(
          'chaoshub_party_room_v1',
          JSON.stringify({ code, token, actionSeq: Number(actionSeq || 0), ready: Boolean(ready) })
        );
      }
    } catch (_) {}
  }, []);

  const applySharedRoomSnapshot = useCallback(
    (rawRoom, gen) => {
      if (!rawRoom || gen !== sharedRoomGenRef.current) return;
      const room = normalizeSharedRoom(rawRoom);
      sharedRoomCodeRef.current = room.code || '';
      setSharedRoom(room);
      const tok = sharedRoomTokenRef.current;
      const nextSeq = Number(room.actionSeq || 0);
      if (nextSeq > sharedRoomSeqRef.current) {
        sharedRoomSeqRef.current = nextSeq;
        const act = room.lastAction;
        if (act && act.bySlot !== room.mySlot) {
          if (act.type === 'ping') {
            const curCfg = settingsRef.current || DEFAULT_SETTINGS;
            if (curCfg.ownerAllowMemberPings !== false) {
              const sender = act.byLabel || `Slot #${act.bySlot}`;
              if (curCfg.ownerPingSound !== false) {
                playSoftNotify(curCfg.soundEffects, true, curCfg.soundVolume);
              }
              showToast(`🔔 Ping od ${sender} — gotowi do gry!`);
              setLastRoomPing({ bySlot: act.bySlot, byLabel: sender, ts: Date.now() });
              if (lastRoomPingTimerRef.current) clearTimeout(lastRoomPingTimerRef.current);
              lastRoomPingTimerRef.current = setTimeout(() => setLastRoomPing(null), 6500);
              pushNotification({
                title: `Ping w pokoju (${sender})`,
                body: 'Znajomy pingnął lobby — sprawdź gotowość do gry!',
                tone: 'accent',
                ttlMs: 8000
              });
            }
          } else if (act.type === 'share_build' && act.build?.championId) {
            if (settingsRef.current?.ownerAllowBuildShare !== false) {
              const sender = act.byLabel || `Slot #${act.bySlot}`;
              pushNotification({
                title: `${sender} udostępnił build (${act.build.championName || act.build.championId})`,
                body: act.build.name || 'Własny build z party',
                tone: 'accent',
                ttlMs: 22000,
                actionLabel: 'Zastosuj build',
                onAction: () => applySharedBuildFromParty(act.build)
              });
            }
          } else if (act.type === 'start_queue' || act.type === 'stop_queue') {
            const curLg = leagueStatusRef.current;
            const amLolLeader = Boolean(curLg?.partyLobby?.members?.find((m) => m.isMe)?.isLeader);
            if (amLolLeader && curLg?.phase === 'lobby') {
              handleToggleQueue(act.type === 'start_queue');
              showToast(
                act.type === 'start_queue'
                  ? `Slot #${act.bySlot} uruchomił szukanie meczu!`
                  : `Slot #${act.bySlot} anulował kolejkę.`
              );
            }
          }
        }
      }
      if (room.code && tok) {
        persistRoomSession(room.code, tok, sharedRoomSeqRef.current, sharedRoomReady);
      }
    },
    [handleToggleQueue, showToast, pushNotification, applySharedBuildFromParty, persistRoomSession, sharedRoomReady]
  );

  // Restore active Shared Party Room from sessionStorage on cold mount (if webview reloaded)
  useEffect(() => {
    if (!rustBridge.isDesktop) return;
    try {
      const raw = sessionStorage.getItem('chaoshub_party_room_v1');
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved?.code && saved?.token) {
        sharedRoomSeqRef.current = Number(saved.actionSeq || 0);
        sharedRoomTokenRef.current = saved.token;
        sharedRoomCodeRef.current = saved.code;
        setSharedRoomToken(saved.token);
        setSharedRoomReady(saved.ready !== false);
        const gen = sharedRoomGenRef.current;
        const prof = myRoomProfileRef.current;
        rustBridge
          .partyRoomPoll(saved.code, saved.token, null, prof.label, prof.avatarUrl, prof.riotName, prof.bgSkinId, prof.discordId)
          .then((res) => {
            if (gen !== sharedRoomGenRef.current) return;
            if (res?.ok && res.room) {
              applySharedRoomSnapshot(res.room, gen);
            } else if (res?.denied) {
              sharedRoomTokenRef.current = '';
              sharedRoomCodeRef.current = '';
              setSharedRoom(null);
              setSharedRoomToken('');
              persistRoomSession('', '', 0, false);
            }
          })
          .catch(() => {});
      }
    } catch (_) {}
  }, [applySharedRoomSnapshot, persistRoomSession]);

  // Single phase-aware keepalive polling loop in App.jsx:
  // - 2.0s while in Lobby / Menu / Offline (instant queue-start sync!)
  // - 15s keepalive during Champ Select / Loading / In-Game / EOG (NEVER skips on document.hidden so
  //   rooms stay 100% alive across entire 30-minute ARAM: Mayhem matches!)
  useEffect(() => {
    if (!sharedRoomCodeRef.current || !sharedRoomToken || !rustBridge.isDesktop) return;
    let alive = true;
    let timerId = null;
    const gen = sharedRoomGenRef.current;

    const tick = async () => {
      if (!alive || gen !== sharedRoomGenRef.current) return;
      const code = sharedRoomCodeRef.current;
      const tok = sharedRoomTokenRef.current;
      if (!code || !tok) return;
      const prof = myRoomProfileRef.current;
      try {
        const res = await rustBridge.partyRoomPoll(
          code,
          tok,
          null,
          prof.label,
          prof.avatarUrl,
          prof.riotName,
          prof.bgSkinId,
          prof.discordId
        );
        if (!alive || gen !== sharedRoomGenRef.current) return;
        if (res?.ok && res.room) {
          applySharedRoomSnapshot(res.room, gen);
        } else if (res?.denied) {
          sharedRoomTokenRef.current = '';
          sharedRoomCodeRef.current = '';
          setSharedRoom(null);
          setSharedRoomToken('');
          persistRoomSession('', '', 0, false);
          showToast('Pokój Wspólnego Lidera został zamknięty (wszyscy uczestnicy wyszli).');
          return;
        }
      } catch (_) {}

      if (!alive || gen !== sharedRoomGenRef.current) return;
      const phase = leagueStatusRef.current?.phase || 'offline';
      const inMatch =
        phase === 'in_game' ||
        phase === 'loading' ||
        phase === 'game_start' ||
        phase === 'reconnect' ||
        phase === 'end_of_game';
      timerId = setTimeout(tick, inMatch ? 15000 : phase === 'champ_select' ? 1600 : 1100);
    };

    timerId = setTimeout(tick, 1100);
    return () => {
      alive = false;
      if (timerId) clearTimeout(timerId);
    };
  }, [sharedRoom?.code, sharedRoomToken, applySharedRoomSnapshot, persistRoomSession, showToast]);

  const handleCreateSharedRoom = useCallback(
    async (maxSlots = 5, everyoneCanStart = true) => {
      if (sharedRoomBusy) return;
      setSharedRoomBusy(true);
      const gen = ++sharedRoomGenRef.current;
      try {
        const prof = myRoomProfileRef.current;
        const res = await rustBridge.partyRoomCreate(
          prof.label,
          maxSlots,
          everyoneCanStart,
          prof.avatarUrl,
          prof.riotName,
          prof.bgSkinId,
          prof.discordId
        );
        if (gen !== sharedRoomGenRef.current) return;
        if (res?.ok && res.room) {
          const cleanRoom = normalizeSharedRoom(res.room);
          const tok = cleanRoom.memberToken || '';
          sharedRoomSeqRef.current = Number(cleanRoom.actionSeq || 0);
          sharedRoomTokenRef.current = tok;
          sharedRoomCodeRef.current = cleanRoom.code || '';
          setSharedRoomToken(tok);
          setSharedRoomReady(true);
          setSharedRoom(cleanRoom);
          persistRoomSession(cleanRoom.code, tok, sharedRoomSeqRef.current, true);
          showToast(`Utworzono pokój Wspólnego Lidera: ${cleanRoom.code}`);
        } else {
          showToast(res?.message || 'Nie udało się utworzyć pokoju.');
        }
      } finally {
        setSharedRoomBusy(false);
      }
    },
    [sharedRoomBusy, persistRoomSession, showToast]
  );

  const handleJoinSharedRoom = useCallback(
    async (rawCode) => {
      const clean = String(rawCode || '').trim().toUpperCase();
      if (sharedRoomBusy || clean.length !== 6) {
        showToast('Wpisz 6-znakowy kod pokoju (np. CH40SH).');
        return false;
      }
      setSharedRoomBusy(true);
      const gen = ++sharedRoomGenRef.current;
      try {
        const prof = myRoomProfileRef.current;
        const res = await rustBridge.partyRoomJoin(clean, prof.label, prof.avatarUrl, prof.riotName, prof.bgSkinId, prof.discordId);
        if (gen !== sharedRoomGenRef.current) return false;
        if (res?.ok && res.room) {
          const cleanRoom = normalizeSharedRoom(res.room);
          const tok = cleanRoom.memberToken || '';
          sharedRoomSeqRef.current = Number(cleanRoom.actionSeq || 0);
          sharedRoomTokenRef.current = tok;
          sharedRoomCodeRef.current = cleanRoom.code || '';
          setSharedRoomToken(tok);
          setSharedRoomReady(false);
          setSharedRoom(cleanRoom);
          persistRoomSession(cleanRoom.code, tok, sharedRoomSeqRef.current, false);
          showToast(`Dołączono do pokoju ${cleanRoom.code} (Slot #${cleanRoom.mySlot})!`);
          return true;
        }
        showToast(res?.message || 'Nie można dołączyć do pokoju.');
        return false;
      } finally {
        setSharedRoomBusy(false);
      }
    },
    [sharedRoomBusy, persistRoomSession, showToast]
  );

  const handleSharedRoomAction = useCallback(
    async (actionType) => {
      const code = sharedRoomCodeRef.current;
      const tok = sharedRoomTokenRef.current;
      if (!code || !tok || Date.now() - sharedRoomLastBtnRef.current < 400) return;
      sharedRoomLastBtnRef.current = Date.now();
      const gen = sharedRoomGenRef.current;
      const res = await rustBridge.partyRoomAction(code, tok, actionType);
      if (gen !== sharedRoomGenRef.current) return;
      if (res?.ok && res.room) {
        applySharedRoomSnapshot(res.room, gen);
        if (actionType === 'start_queue' || actionType === 'stop_queue') {
          const curLg = leagueStatusRef.current;
          const amLolLeader = Boolean(curLg?.partyLobby?.members?.find((m) => m.isMe)?.isLeader);
          if (amLolLeader && curLg?.partyLobby) handleToggleQueue(actionType === 'start_queue');
        }
        if (actionType === 'ping') {
          const curCfg = settingsRef.current || DEFAULT_SETTINGS;
          if (curCfg.ownerPingSound !== false) {
            playSoftTap(curCfg.soundEffects, curCfg.soundVolume);
          }
          setLastRoomPing({
            bySlot: res.room.mySlot,
            byLabel: myRoomProfileRef.current?.label || 'Ty',
            ts: Date.now()
          });
          if (lastRoomPingTimerRef.current) clearTimeout(lastRoomPingTimerRef.current);
          lastRoomPingTimerRef.current = setTimeout(() => setLastRoomPing(null), 4500);
          showToast('🔔 Wysłano Ping do pokoju!');
        }
      } else if (res?.denied) {
        showToast(res?.message || 'Brak uprawnień do tej akcji.');
      }
    },
    [applySharedRoomSnapshot, handleToggleQueue, showToast]
  );

  const handleToggleSharedReady = useCallback(async () => {
    const code = sharedRoomCodeRef.current;
    const tok = sharedRoomTokenRef.current;
    if (!code || !tok) return;
    const nextReady = !sharedRoomReady;
    const gen = sharedRoomGenRef.current;
    setSharedRoomReady(nextReady);
    const prof = myRoomProfileRef.current;
    const res = await rustBridge.partyRoomPoll(
      code,
      tok,
      nextReady,
      prof.label,
      prof.avatarUrl,
      prof.riotName,
      prof.bgSkinId,
      prof.discordId
    );
    if (res?.ok && res.room) applySharedRoomSnapshot(res.room, gen);
  }, [sharedRoomReady, applySharedRoomSnapshot]);

  const handleConfigureSharedRoom = useCallback(
    async (patch) => {
      const code = sharedRoomCodeRef.current;
      const tok = sharedRoomTokenRef.current;
      if (!code || !tok || !sharedRoom?.isLeader) return;
      const gen = sharedRoomGenRef.current;
      const res = await rustBridge.partyRoomConfigure(code, tok, patch);
      if (res?.ok && res.room) applySharedRoomSnapshot(res.room, gen);
    },
    [sharedRoom?.isLeader, applySharedRoomSnapshot]
  );

  const handleLeaveSharedRoom = useCallback(async () => {
    const code = sharedRoomCodeRef.current;
    const tok = sharedRoomTokenRef.current;
    sharedRoomGenRef.current += 1;
    sharedRoomTokenRef.current = '';
    sharedRoomCodeRef.current = '';
    sharedRoomSeqRef.current = 0;
    setSharedRoom(null);
    setSharedRoomToken('');
    persistRoomSession('', '', 0, false);
    if (code && tok) {
      await rustBridge.partyRoomLeave(code, tok);
    }
    showToast('Opuszczono pokój Wspólnego Lidera.');
  }, [persistRoomSession, showToast]);

  // Auto-sync into a code-free room keyed by LCU `partyId` hash whenever in a LoL party lobby!
  // Automatically creates a room when hosting a LoL lobby and auto-joins anyone with ChaosHub who enters that lobby.
  // Includes automatic retry every 5s if initial RPC fails, and resets cleanly on lobby exit.
  const currentPartyHash = leagueStatus?.partyLobby?.partyHash || '';
  useEffect(() => {
    if (!currentPartyHash && (leagueStatus.phase === 'idle' || leagueStatus.phase === 'offline')) {
      autoSyncAttemptedHashRef.current = '';
      return;
    }
    if (!rustBridge.isDesktop || !leagueStatus.connected || !currentPartyHash) return;
    if (sharedRoomAutoHashRef.current === currentPartyHash && sharedRoomCodeRef.current && sharedRoomTokenRef.current) {
      return;
    }

    let alive = true;
    let retryTimer = null;

    const attemptSync = () => {
      if (!alive) return;
      if (sharedRoomAutoHashRef.current === currentPartyHash && sharedRoomCodeRef.current && sharedRoomTokenRef.current) {
        return;
      }
      autoSyncAttemptedHashRef.current = currentPartyHash;
      const gen = ++sharedRoomGenRef.current;
      const prof = myRoomProfileRef.current;
      const curCfg = settingsRef.current || DEFAULT_SETTINGS;
      const maxSlots = Math.max(2, Math.min(5, Number(curCfg.ownerDefaultMaxSlots || 5)));
      const everyoneStart = curCfg.ownerDefaultEveryoneCanStart !== false;
      const existingTok =
        sharedRoomAutoHashRef.current === currentPartyHash ? sharedRoomTokenRef.current : null;

      rustBridge
        .partyRoomSyncLobby(
          currentPartyHash,
          prof.label,
          maxSlots,
          everyoneStart,
          prof.avatarUrl,
          prof.riotName,
          existingTok,
          prof.bgSkinId,
          prof.discordId
        )
        .then((res) => {
          if (!alive || gen !== sharedRoomGenRef.current) return;
          if (res?.ok && res.room) {
            const cleanRoom = normalizeSharedRoom(res.room);
            const tok = cleanRoom.memberToken || existingTok || '';
            sharedRoomSeqRef.current = Number(cleanRoom.actionSeq || 0);
            sharedRoomTokenRef.current = tok;
            sharedRoomCodeRef.current = cleanRoom.code || '';
            sharedRoomAutoHashRef.current = currentPartyHash;
            setSharedRoomAutoHash(currentPartyHash);
            setSharedRoomToken(tok);
            setSharedRoomReady(true);
            setSharedRoom(cleanRoom);
            persistRoomSession(cleanRoom.code, tok, sharedRoomSeqRef.current, true);
          } else {
            autoSyncAttemptedHashRef.current = '';
            retryTimer = setTimeout(attemptSync, 5000);
          }
        })
        .catch(() => {
          if (!alive) return;
          autoSyncAttemptedHashRef.current = '';
          retryTimer = setTimeout(attemptSync, 5000);
        });
    };

    attemptSync();

    return () => {
      alive = false;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [leagueStatus.connected, leagueStatus.phase, currentPartyHash, persistRoomSession]);

  // Immediately push fresh Discord avatarUrl / Riot name to active Shared Room whenever profile updates
  useEffect(() => {
    const code = sharedRoomCodeRef.current;
    const tok = sharedRoomTokenRef.current;
    if (!rustBridge.isDesktop || !code || !tok) return;
    const gen = sharedRoomGenRef.current;
    rustBridge
      .partyRoomPoll(
        code,
        tok,
        null,
        myRoomProfile.label,
        myRoomProfile.avatarUrl,
        myRoomProfile.riotName,
        myRoomProfile.bgSkinId,
        myRoomProfile.discordId
      )
      .then((res) => {
        if (res?.ok && res.room) applySharedRoomSnapshot(res.room, gen);
      })
      .catch(() => {});
  }, [myRoomProfile.label, myRoomProfile.avatarUrl, myRoomProfile.riotName, myRoomProfile.bgSkinId, myRoomProfile.discordId, applySharedRoomSnapshot]);

  const sharedRoomCtrl = useMemo(
    () => ({
      room: sharedRoom,
      myReady: sharedRoomReady,
      busy: sharedRoomBusy,
      isAutoSynced: Boolean(sharedRoomAutoHash && sharedRoom?.code),
      lastPing: lastRoomPing,
      onCreate: handleCreateSharedRoom,
      onJoin: handleJoinSharedRoom,
      onAction: handleSharedRoomAction,
      onToggleReady: handleToggleSharedReady,
      onConfigure: handleConfigureSharedRoom,
      onLeave: handleLeaveSharedRoom
    }),
    [
      sharedRoom,
      sharedRoomReady,
      sharedRoomBusy,
      sharedRoomAutoHash,
      handleCreateSharedRoom,
      handleJoinSharedRoom,
      handleSharedRoomAction,
      handleToggleSharedReady,
      handleConfigureSharedRoom,
      handleLeaveSharedRoom
    ]
  );
  const handleCreateLobby = useCallback(() => runLobbyAction(() => rustBridge.createMayhemLobby()), [runLobbyAction]);
  const handleBenchSwap = useCallback((k) => runLobbyAction((x) => rustBridge.lobbySwapBench(x), k), [runLobbyAction]);
  const handlePickOffered = useCallback((k) => runLobbyAction((x) => rustBridge.lobbyPickChampion(x, true), k), [runLobbyAction]);
  const handleTradeAction = useCallback((tid, act) => runLobbyAction((a, b) => rustBridge.lobbyTradeAction(a, b), tid, act), [runLobbyAction]);
  const handleReroll = useCallback(() => runLobbyAction(() => rustBridge.lobbyReroll()), [runLobbyAction]);
  const handleSelectSkin = useCallback((sid) => runLobbyAction((x) => rustBridge.lobbySelectSkin(x), sid), [runLobbyAction]);
  const handleSendChat = useCallback(
    async (txt) => {
      const res = await rustBridge.sendLobbyChat(txt);
      if (res?.message) showToast(res.message);
      return res;
    },
    [showToast]
  );
  const handleSetSpells = useCallback(
    async (s1, s2) => {
      if (leagueStatus.championKey) {
        autoSpelledChampRef.current = Number(leagueStatus.championKey);
      }
      const res = await rustBridge.lobbySetSpells(s1, s2);
      if (res?.message) showToast(res.message);
    },
    [leagueStatus.championKey, showToast]
  );
  const handleOpenBuildEditor = useCallback(() => setBuildEditorOpen(true), []);
  const handleOpenOnboarding = useCallback(() => setOnboardingOpen(true), []);
  const handleOpenTabFromGame = useCallback((t) => {
    if (t === 'autopick') {
      setActiveTab('settings');
      setSettingsSubView('autopick');
    } else if (t === 'counters') {
      setActiveTab('gra');
    } else if (t === 'cards') {
      setActiveTab('baza');
      setBazaSubView('cards');
      setCardsSubView('tierlist');
    } else if (t === 'items') {
      setActiveTab('baza');
      setBazaSubView('items');
    } else if (t === 'champions') {
      setActiveTab('baza');
      setBazaSubView('champions');
    } else if (t === 'patch') {
      setActiveTab('patch');
    } else if (t === 'planner') {
      setQuickChampPickerOpen(false);
      setQuickBuildOpen(true);
    } else if (t === 'scouting') {
      setActiveTab('gra');
    } else {
      setActiveTab(t);
    }
  }, []);
  const handleInspectScoutChampion = useCallback(
    (ch) => {
      handleSelectChampion(ch.id);
      setQuickChampPickerOpen(false);
      setQuickBuildOpen(true);
    },
    [handleSelectChampion]
  );
  const handleTestNotification = useCallback(() => {
    pushNotification({
      title: 'Podgląd powiadomienia ChaosHub',
      body: 'Tak wyglądają powiadomienia o meczu, zaproszeniach i zmianach fazy.',
      tone: 'accent',
      actionLabel: 'Otwórz GRA',
      onAction: () => setActiveTab('gra')
    });
  }, [pushNotification]);
  const handleImportBackup = useCallback(
    async (data) => {
      if (data.settings) {
        updateSettings({ ...DEFAULT_SETTINGS, ...data.settings });
      }
      if (data.favorites && typeof data.favorites === 'object') {
        const res = await rustBridge.importFavorites(data.favorites);
        if (res?.favorites) setFavoritesByChamp(res.favorites);
        else setFavoritesByChamp(data.favorites);
      }
      showToast('Zaimportowano kopię ustawień i ulubionych kart!');
    },
    [updateSettings, showToast]
  );

  const effectiveLeagueStatus = useMemo(() => {
    let next = leagueStatus;
    const mergedSkinNum =
      typeof next.selectedSkinNum === 'number' && next.selectedSkinNum > 0
        ? next.selectedSkinNum
        : sessionSkinNum != null
        ? sessionSkinNum
        : next.selectedSkinNum ?? null;
    const mergedSkinId =
      typeof next.selectedSkinId === 'number' && next.selectedSkinId > 0
        ? next.selectedSkinId
        : sessionSkinId ?? next.selectedSkinId ?? null;
    if (mergedSkinNum !== next.selectedSkinNum || mergedSkinId !== next.selectedSkinId) {
      next = { ...next, selectedSkinNum: mergedSkinNum, selectedSkinId: mergedSkinId };
    }
    return next;
  }, [leagueStatus, sessionSkinNum, sessionSkinId]);

  const filteredChampions = useMemo(() => {
    const q = champSearch.trim().toLowerCase();
    if (!q) return ALL_CHAMPIONS;
    return ALL_CHAMPIONS.filter((c) => c.name.toLowerCase().includes(q));
  }, [champSearch]);

  const filteredAugments = useMemo(() => {
    const q = augSearch.trim().toLowerCase();
    return rankedAugments.filter((a) => {
      if (augRarity !== 'ALL' && a.tier !== augRarity) return false;
      if (augFilter === 'MUST' && !a.isMustHave) return false;
      if (augFilter === 'FAV' && !a.isFavorite) return false;
      if (
        q &&
        !a.name.toLowerCase().includes(q) &&
        !(a.namePl || '').toLowerCase().includes(q) &&
        !(a.descPl || '').toLowerCase().includes(q) &&
        !a.description.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [rankedAugments, augRarity, augFilter, augSearch]);

  const pickedAugObjects = useMemo(
    () => pickedAugmentIds.map((id) => rankedAugments.find((a) => a.id === id)).filter(Boolean),
    [pickedAugmentIds, rankedAugments]
  );
  const favoriteAugObjects = useMemo(
    () => rankedAugments.filter((a) => a.isFavorite),
    [rankedAugments]
  );
  const mustHaveAugObjects = useMemo(
    () => rankedAugments.filter((a) => a.isMustHave),
    [rankedAugments]
  );
  const totalFavoritesSaved = Object.values(favoritesByChamp).reduce(
    (acc, arr) => acc + (arr?.length || 0),
    0
  );
  const aramModPills = formatAramModifiers(champion.aramModifiers);

  const patchInfo = getPatchMismatchInfo(leagueStatus.clientPatch);

  const isLiveChampSync = ['champ_select', 'loading', 'game_start', 'in_game', 'reconnect'].includes(
    leagueStatus.phase
  );
  const showActiveChampChip = Boolean(
    isLiveChampSync || champExplicitlySet || activeTab === 'cards' || quickBuildOpen
  );

  const sidebarProfile = leagueStatus.summonerProfile || null;
  const sidebarRiotName =
    sidebarProfile?.gameName ||
    (summonerInfo.riotId ? summonerInfo.riotId.split('#')[0] : '') ||
    'Gracz LoL';
  const sidebarRegion = (sidebarProfile?.region || summonerInfo.region || 'eune').toUpperCase();
  const sidebarIconId = sidebarProfile?.profileIconId || 29;

  const statusHeadline =
    leagueStatus.phase === 'in_game'
      ? `W meczu · ${champion.name}${skillRec.level > 0 ? ` (Poz. ${skillRec.level})` : ''}`
      : leagueStatus.phase === 'champ_select'
      ? `Lobby · ${leagueStatus.gameMode || 'Wybór bohatera'}`
      : leagueStatus.phase === 'loading' || leagueStatus.phase === 'game_start'
      ? `Ładowanie meczu...`
      : leagueStatus.phase === 'reconnect'
      ? `Mecz w toku (Reconnect)`
      : leagueStatus.phase === 'end_of_game'
      ? `Ekran po meczu`
      : leagueStatus.readyCheckActive
      ? `Znaleziono mecz!`
      : leagueStatus.inQueue
      ? `Szukanie meczu...`
      : leagueStatus.phase === 'lobby'
      ? `Poczekalnia gry`
      : leagueStatus.connected
      ? `Klient LoL (Menu)`
      : `Gotowy do gry`;

  const handleDevModeSecretClick = () => {
    const now = Date.now();
    if (now - devClickRef.current.lastAt > 2500) {
      devClickRef.current = { count: 1, lastAt: now };
    } else {
      devClickRef.current = { count: devClickRef.current.count + 1, lastAt: now };
    }
    const cnt = devClickRef.current.count;
    if (cnt >= 5) {
      devClickRef.current = { count: 0, lastAt: 0 };
      const nextDev = !settings.developerMode;
      updateSettings({ ...settings, developerMode: nextDev });
      showToast(
        nextDev
          ? 'Odblokowano Tryb Dewelopera (Ustawienia)'
          : 'Wyłączono Tryb Dewelopera'
      );
    } else if (cnt >= 3 && !settings.developerMode) {
      showToast(`Jeszcze ${5 - cnt} kliknięcia do Trybu Dewelopera...`);
    }
  };

  const patchBadgeShort = (leagueStatus.clientPatch || '16.24')
    .split('.')
    .slice(0, 2)
    .join('.');
  const showSubnavRibbon =
    activeTab === 'baza' ||
    activeTab === 'settings' ||
    (activeTab !== 'patch' &&
      activeTab !== 'gra' &&
      (leagueStatus.phase === 'in_game' || pickedAugmentIds.length > 0));

  return (
    <TooltipProvider delayDuration={150} skipDelayDuration={300}>
    <div className="ch-shell grid grid-cols-[72px_minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] h-screen w-screen overflow-hidden text-[var(--ch-fg)] select-none box-border font-[var(--ch-font-sans)]">
      {/* INSTANT BOOT MARKER */}
      <BootSplash onDone={() => setBootSplashDone(true)} />

      {/* NON-INTRUSIVE BOTTOM-CENTER NOTIFICATION STACK */}
      {notifications.length > 0 &&
        createPortal(
          <div
            className="fixed bottom-3.5 left-1/2 -translate-x-1/2 z-[9600] flex flex-col gap-2 w-[min(410px,calc(100vw-32px))] pointer-events-none"
            role="status"
            aria-live="polite"
          >
            {notifications.map((n) => (
              <div
                key={n.id}
                className={cn(
                  'pointer-events-auto flex items-center gap-2.5 rounded-[12px] border border-solid bg-[var(--ch-surface)]/95 px-3.5 py-2.5 shadow-ch-popover box-border',
                  n.tone === 'success'
                    ? 'border-[#34d399]/50'
                    : n.tone === 'warning'
                    ? 'border-[#fbbf24]/50'
                    : n.tone === 'accent'
                    ? 'border-[var(--ch-accent-border)]'
                    : 'border-[var(--ch-border-strong)]'
                )}
              >
                <Bell size={14} className="text-[var(--ch-accent)] shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] font-extrabold text-[var(--ch-fg)] leading-tight truncate">
                    {n.title}
                  </div>
                  {n.body && (
                    <div className="text-[11.5px] text-[var(--ch-secondary)] leading-snug mt-0.5">
                      {n.body}
                    </div>
                  )}
                </div>
                {n.actionLabel && n.onAction && (
                  <Button
                    variant="primary"
                    size="sm"
                    className="h-[26px] px-2.5 text-[11px] shrink-0"
                    onClick={() => {
                      n.onAction();
                      dismissNotification(n.id);
                    }}
                  >
                    {n.actionLabel}
                  </Button>
                )}
                {n.secondaryActionLabel && n.onSecondaryAction && (
                  <Button
                    variant="danger"
                    size="sm"
                    className="h-[26px] px-2.5 text-[11px] shrink-0"
                    onClick={() => {
                      n.onSecondaryAction();
                      dismissNotification(n.id);
                    }}
                  >
                    {n.secondaryActionLabel}
                  </Button>
                )}
                <button
                  type="button"
                  className="border-0 bg-transparent text-[var(--ch-muted)] hover:text-[var(--ch-fg)] cursor-pointer p-1 flex items-center shrink-0"
                  onClick={() => dismissNotification(n.id)}
                  aria-label="Zamknij"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>,
          document.body
        )}

      {/* 1. LEFT ICON RAIL (72PX) */}
      <header
        data-tauri-drag-region
        className="col-start-1 row-start-1 row-span-2 relative z-20 flex flex-col items-center justify-between py-3 px-0 bg-[var(--ch-surface)]/80 border-0 border-r border-solid border-[var(--ch-border)] box-border"
      >
        <div className="flex flex-col items-center gap-2.5 w-full">
          <button
            type="button"
            title={`ChaosHub v${APP_VERSION} — ARAM: Mayhem`}
            onClick={() => setActiveTab('gra')}
            className="w-[44px] h-[44px] rounded-full border border-solid border-white/15 bg-white text-[#0b0d13] flex items-center justify-center p-0 cursor-pointer shadow-[0_6px_18px_rgba(0,0,0,0.45)] transition-transform hover:scale-105"
          >
            <BrandLogo size={26} />
          </button>

          <div className="w-7 h-[1px] bg-white/[0.1]" aria-hidden="true" />

          <nav className="flex flex-col items-center gap-2 w-full" ref={navRef}>
            {[
              ['gra', 'Gra', Gamepad2],
              ['baza', 'Baza', Layers],
              ['profile', 'Profil', UserCircle]
            ].map(([id, label, IconComp]) => {
              const isAct = activeTab === id;
              return (
                <Tooltip key={id}>
                  <TooltipTrigger asChild>
                    <div className="relative w-full flex items-center justify-center">
                      {isAct && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-[24px] rounded-r-full bg-[var(--ch-accent)]"
                        />
                      )}
                      <button
                        ref={(el) => {
                          navBtnRefs.current[id] = el;
                        }}
                        type="button"
                        aria-label={label}
                        onClick={() => {
                          if (id === 'gra' && activeTab === 'gra') {
                            setLobbyResetSeq((s) => s + 1);
                          } else {
                            setActiveTab(id);
                          }
                        }}
                        className={cn(
                          'w-[44px] h-[44px] border border-solid flex items-center justify-center p-0 cursor-pointer transition-all',
                          isAct
                            ? 'rounded-[14px] border-transparent bg-[var(--ch-accent)] text-[var(--ch-accent-fg)] shadow-[0_6px_16px_rgba(0,0,0,0.4)]'
                            : 'rounded-full border-white/[0.06] bg-white/[0.045] text-[var(--ch-secondary)] hover:rounded-[14px] hover:bg-white/[0.1] hover:text-[var(--ch-fg)]'
                        )}
                      >
                        <IconComp size={20} />
                      </button>
                    </div>
                  </TooltipTrigger>
                  <TooltipContent side="right">{label}</TooltipContent>
                </Tooltip>
              );
            })}
          </nav>
        </div>

        {/* BOTTOM DOCK */}
        <div className="flex flex-col items-center gap-2.5 w-full">
          <Tooltip>
            <TooltipTrigger asChild>
              <div className="relative w-full flex items-center justify-center">
                {activeTab === 'settings' && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-[24px] rounded-r-full bg-[var(--ch-accent)]"
                  />
                )}
                <button
                  type="button"
                  aria-label={availableUpdateVersion ? `Ustawienia · Nowa wersja v${availableUpdateVersion}` : 'Ustawienia'}
                  onClick={() => setActiveTab('settings')}
                  className={cn(
                    'rail-settings-btn relative w-[44px] h-[44px] border border-solid flex items-center justify-center p-0 cursor-pointer transition-all',
                    activeTab === 'settings'
                      ? 'rounded-[14px] border-transparent bg-[var(--ch-accent)] text-[var(--ch-accent-fg)] shadow-[0_6px_16px_rgba(0,0,0,0.4)]'
                      : 'rounded-full border-white/[0.06] bg-white/[0.045] text-[var(--ch-secondary)] hover:rounded-[14px] hover:bg-white/[0.1] hover:text-[var(--ch-fg)]'
                  )}
                >
                  <SlidersHorizontal size={20} />
                  {availableUpdateVersion && (
                    <span
                      aria-label={`Dostępna aktualizacja v${availableUpdateVersion}`}
                      className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-[#fbbf24] border-2 border-solid border-[var(--ch-surface)]"
                    />
                  )}
                </button>
              </div>
            </TooltipTrigger>
            <TooltipContent side="right">
              {availableUpdateVersion ? `Ustawienia · Aktualizacja v${availableUpdateVersion}` : 'Ustawienia'}
            </TooltipContent>
          </Tooltip>

          <span className="w-full h-[1px] bg-white/[0.08]" aria-hidden="true" />

          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={`Patch ARAM ${patchBadgeShort}`}
                onClick={() => setActiveTab('patch')}
                className={cn(
                  'rail-patch-badge h-[22px] px-2 rounded-[6px] border border-solid text-[10.5px] font-extrabold tabular-nums cursor-pointer transition-colors',
                  activeTab === 'patch'
                    ? 'border-[var(--ch-accent)] bg-[var(--ch-accent)] text-[var(--ch-accent-fg)]'
                    : 'border-[var(--ch-border-mid)] bg-[var(--ch-canvas)] text-[var(--ch-secondary)] hover:text-[var(--ch-fg)] hover:border-[var(--ch-border-strong)]'
                )}
              >
                {patchBadgeShort}
              </button>
            </TooltipTrigger>
            <TooltipContent side="right">Patch ARAM {patchBadgeShort}</TooltipContent>
          </Tooltip>

          <div className="relative w-[42px] h-[42px]">
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label="Profil"
                  onClick={() => setActiveTab('profile')}
                  className={cn(
                    'w-[42px] h-[42px] rounded-full border-2 border-solid p-0 overflow-hidden cursor-pointer bg-[var(--ch-canvas)] transition-colors',
                    leagueStatus.connected || settings.discordUser
                      ? 'border-[var(--ch-accent-border)] hover:border-[var(--ch-accent)]'
                      : 'border-white/[0.14] hover:border-white/30'
                  )}
                >
                  <img
                    src={settings.discordUser?.avatarUrl || getProfileIconUrl(sidebarIconId)}
                    alt={settings.discordUser?.avatarUrl ? 'Avatar' : 'LoL'}
                    className="w-full h-full object-cover block"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = getProfileIconUrl(sidebarIconId);
                    }}
                  />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">
                {settings.discordUser?.avatarUrl
                  ? `${settings.discordUser.globalName || settings.discordUser.username} · ${sidebarRiotName} (${sidebarRegion})`
                  : `Profil LoL: ${sidebarRiotName} (${sidebarRegion})`}
              </TooltipContent>
            </Tooltip>

            <button
              type="button"
              onClick={handleDevModeSecretClick}
              title={`LoL: ${statusHeadline} · v${APP_VERSION}${settings.developerMode ? ' · Tryb Dewelopera' : ''}`}
              aria-label={`Status połączenia z LoL: ${statusHeadline}`}
              className={cn(
                'rail-lol-dot-btn absolute -bottom-0.5 -right-0.5 w-[15px] h-[15px] rounded-full border-2 border-solid border-[var(--ch-canvas)] bg-[var(--ch-surface)] flex items-center justify-center p-0 cursor-pointer',
                settings.developerMode && 'ring-1 ring-[#fbbf24]'
              )}
            >
              <span
                className={cn(
                  'w-[8px] h-[8px] rounded-full block',
                  leagueStatus.phase === 'in_game' || leagueStatus.readyCheckActive
                    ? 'bg-[#34d399]'
                    : leagueStatus.connected
                    ? 'bg-[#fbbf24]'
                    : 'bg-white/35'
                )}
              />
            </button>
          </div>
        </div>
      </header>

      {/* 2. SLIM 36PX TITLEBAR + OPTIONAL SUBNAV RIBBON */}
      <div className="col-start-2 row-start-1 relative z-10 flex flex-col bg-[var(--ch-canvas)]/90 border-0 border-b border-solid border-[var(--ch-border)]">
        <header
          data-tauri-drag-region
          onDoubleClick={(e) => {
            if (e.target === e.currentTarget && rustBridge.isDesktop) {
              rustBridge.windowToggleMaximize();
            }
          }}
          className="h-[36px] px-3.5 flex items-center gap-2 box-border"
        >
          <div className="flex items-center gap-2.5 shrink-0">
            <h1 className="m-0 text-[12px] font-black uppercase tracking-[0.08em] text-[var(--ch-fg)]">
              {activeTab === 'gra'
                ? 'CHAOSHUB'
                : activeTab === 'baza'
                ? 'BAZA'
                : activeTab === 'profile'
                ? 'PROFIL'
                : activeTab === 'patch'
                ? 'PATCH ARAM'
                : 'USTAWIENIA'}
            </h1>
            <span
              title={
                patchInfo.mismatch
                  ? `Dane ${patchInfo.dataPatch} · Klient ${patchInfo.clientShort}`
                  : statusHeadline
              }
              className={cn(
                'inline-flex items-center gap-1.5 h-[22px] px-2.5 rounded-full border border-solid text-[11px] font-semibold',
                leagueStatus.phase === 'in_game' || leagueStatus.readyCheckActive
                  ? 'border-[#34d399]/40 bg-[#10b981]/12 text-[#6ee7b7]'
                  : leagueStatus.connected
                  ? 'border-[#fbbf24]/35 bg-[#f59e0b]/10 text-[#fde68a]'
                  : 'border-[var(--ch-border)] bg-white/[0.03] text-[var(--ch-secondary)]'
              )}
            >
              <span
                className={cn(
                  'w-[6px] h-[6px] rounded-full shrink-0',
                  leagueStatus.phase === 'in_game' || leagueStatus.readyCheckActive
                    ? 'bg-[#34d399]'
                    : leagueStatus.connected
                    ? 'bg-[#fbbf24]'
                    : 'bg-white/40'
                )}
              />
              <span>
                {leagueStatus.phase === 'lobby' && leagueStatus.partyLobby
                  ? `${sidebarRegion} · ${leagueStatus.partyLobby.members?.length || 1}/5`
                  : leagueStatus.phase === 'lobby'
                  ? `${sidebarRegion} · Lobby`
                  : statusHeadline}
              </span>
            </span>
          </div>

          <div className="flex-1 h-full min-w-[24px]" data-tauri-drag-region />

          <div className="flex items-center gap-1.5 shrink-0 relative">
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => {
                    setChampSearch('');
                    setQuickChampPickerOpen(!showActiveChampChip);
                    setQuickBuildOpen(true);
                  }}
                  aria-label="Szybki podgląd builda i wybór bohatera"
                  className={cn(
                    'inline-flex items-center gap-1.5 h-[26px] px-2.5 rounded-full border border-solid text-[11.5px] font-bold cursor-pointer transition-colors',
                    isLiveChampSync
                      ? 'border-[#34d399]/45 bg-[#10b981]/15 text-[#a7f3d0]'
                      : 'border-[var(--ch-border-mid)] bg-[var(--ch-surface)] text-[var(--ch-fg)] hover:border-[var(--ch-border-strong)] hover:bg-[var(--ch-elevated)]'
                  )}
                >
                  {showActiveChampChip ? (
                    <>
                      <img
                        src={champion.icon}
                        alt={champion.name}
                        className="w-[17px] h-[17px] rounded-full object-cover shrink-0"
                      />
                      <span>{champion.name}</span>
                      {isLiveChampSync && (
                        <span className="rounded-[4px] bg-[#10b981]/25 px-1 text-[9px] font-black text-[#6ee7b7]">
                          LIVE
                        </span>
                      )}
                      <ChevronDown size={12} />
                    </>
                  ) : (
                    <>
                      <Search size={12} className="text-[var(--ch-muted)]" />
                      <span>Build postaci</span>
                    </>
                  )}
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                Szybki podgląd builda i wybór bohatera
              </TooltipContent>
            </Tooltip>

            <Popover
              open={bellOpen}
              onOpenChange={(next) => {
                bellOpenRef.current = next;
                setBellOpen(next);
                if (next) setUnreadBellCount(0);
              }}
            >
              <Tooltip>
                <TooltipTrigger asChild>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      aria-label="Powiadomienia"
                      className={cn(
                        'relative w-[26px] h-[26px] rounded-[7px] border border-solid flex items-center justify-center p-0 cursor-pointer transition-colors',
                        bellOpen
                          ? 'border-[var(--ch-accent)] bg-[var(--ch-accent-soft)] text-[var(--ch-accent)]'
                          : 'border-[var(--ch-border)] bg-transparent text-[var(--ch-secondary)] hover:bg-white/[0.08] hover:text-[var(--ch-fg)]'
                      )}
                    >
                      <Bell size={13} />
                      {(unreadBellCount + (availableUpdateVersion ? 1 : 0)) > 0 && (
                        <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-1 rounded-full bg-[var(--ch-accent)] text-[var(--ch-accent-fg)] text-[9px] font-black flex items-center justify-center leading-none">
                          {unreadBellCount + (availableUpdateVersion ? 1 : 0)}
                        </span>
                      )}
                    </button>
                  </PopoverTrigger>
                </TooltipTrigger>
                <TooltipContent side="bottom">
                  {availableUpdateVersion
                    ? `Powiadomienia · Aktualizacja v${availableUpdateVersion}`
                    : 'Powiadomienia (pingi, zaproszenia, aktualizacje)'}
                </TooltipContent>
              </Tooltip>

              <PopoverContent
                align="end"
                sideOffset={8}
                className="w-[324px] p-3 flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-0 border-b border-solid border-[var(--ch-border)]">
                  <div className="flex items-center gap-2">
                    <span className="text-[12.5px] font-extrabold text-[var(--ch-fg)]">
                      Powiadomienia
                    </span>
                    {(notificationLog.length + (availableUpdateVersion ? 1 : 0)) > 0 && (
                      <Badge variant="accent" className="px-1.5 py-[1px] text-[10px]">
                        {notificationLog.length + (availableUpdateVersion ? 1 : 0)}
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {notificationLog.length > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-[22px] px-2 text-[10.5px]"
                        onClick={() => setNotificationLog([])}
                      >
                        Wyczyść
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-[22px] w-[22px]"
                      onClick={() => {
                        bellOpenRef.current = false;
                        setBellOpen(false);
                      }}
                      aria-label="Zamknij powiadomienia"
                    >
                      <X size={12} />
                    </Button>
                  </div>
                </div>

                {availableUpdateVersion && (
                  <div className="flex items-center justify-between gap-2 rounded-[10px] border border-solid border-[var(--ch-accent-border)] bg-[var(--ch-accent-soft)] p-2.5">
                    <div className="min-w-0">
                      <div className="text-[12px] font-extrabold text-[var(--ch-accent)] truncate">
                        Nowa wersja ChaosHub v{availableUpdateVersion}
                      </div>
                      <div className="text-[11px] text-[var(--ch-muted)]">
                        Kliknij, aby pobrać i zainstalować
                      </div>
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        bellOpenRef.current = false;
                        setBellOpen(false);
                        setActiveTab('settings');
                        setSettingsSubView('general');
                        setSettingsNavReq({ cat: 'updates', ts: Date.now() });
                      }}
                    >
                      Aktualizuj
                    </Button>
                  </div>
                )}

                {notificationLog.length > 0 ? (
                  <ScrollArea className="max-h-[252px]">
                    <div className="flex flex-col gap-1.5 pr-1">
                      {notificationLog.map((n) => (
                        <div
                          key={n.id}
                          className="flex items-center justify-between gap-2 rounded-[9px] border border-solid border-[var(--ch-border)] bg-white/[0.03] px-2.5 py-2"
                        >
                          <div className="min-w-0">
                            <div className="text-[12px] font-bold text-[var(--ch-fg)] truncate">
                              {n.title}
                            </div>
                            {n.body && (
                              <div className="text-[11px] text-[var(--ch-muted)] leading-snug">
                                {n.body}
                              </div>
                            )}
                          </div>
                          {n.actionLabel && n.onAction && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => {
                                n.onAction();
                                bellOpenRef.current = false;
                                setBellOpen(false);
                              }}
                            >
                              {n.actionLabel}
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  </ScrollArea>
                ) : (
                  !availableUpdateVersion && (
                    <div className="py-4 text-center text-[11.5px] text-[var(--ch-muted)]">
                      Brak nowych powiadomień.
                    </div>
                  )
                )}
              </PopoverContent>
            </Popover>

            {rustBridge.isDesktop && (settings.developerMode || overlayStatus.previewMode) && (
              <Button
                variant={overlayStatus.previewMode ? 'primary' : 'secondary'}
                size="sm"
                className="h-[26px] px-2.5 text-[11px]"
                onClick={() => rustBridge.setPreviewMode(!overlayStatus.previewMode)}
                title="Podgląd i kalibracja nakładki HUD na ekranie"
              >
                {overlayStatus.previewMode ? '■ Zamknij HUD' : '▶ Podgląd HUD'}
              </Button>
            )}

            <span className="w-[1px] h-4 bg-white/[0.1] mx-0.5" aria-hidden="true" />

            <div className="flex items-center gap-0.5">
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => rustBridge.windowMinimize()}
                    aria-label="Minimalizuj"
                    className="w-[28px] h-[26px] rounded-[6px] border-0 bg-transparent text-[var(--ch-secondary)] hover:bg-white/[0.08] hover:text-[var(--ch-fg)] flex items-center justify-center p-0 cursor-pointer transition-colors"
                  >
                    <Minus size={13} />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Minimalizuj</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => {
                      const nextSize = settings.windowSize === '1152x648' ? '1280x720' : '1152x648';
                      const [w, h] = nextSize === '1152x648' ? [1152, 648] : [1280, 720];
                      updateSettings({ windowSize: nextSize });
                      rustBridge.windowSetSize(w, h);
                    }}
                    aria-label="Przełącz rozmiar okna"
                    className="w-[28px] h-[26px] rounded-[6px] border-0 bg-transparent text-[var(--ch-secondary)] hover:bg-white/[0.08] hover:text-[var(--ch-fg)] flex items-center justify-center p-0 cursor-pointer transition-colors"
                  >
                    <Square size={11} />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom">
                  Rozmiar: 1280×720 ⇄ 1152×648
                </TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => rustBridge.windowClose()}
                    aria-label="Zamknij ChaosHub"
                    className="w-[28px] h-[26px] rounded-[6px] border-0 bg-transparent text-[var(--ch-secondary)] hover:bg-[#ef4444]/85 hover:text-white flex items-center justify-center p-0 cursor-pointer transition-colors"
                  >
                    <X size={13} />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Zamknij ChaosHub</TooltipContent>
              </Tooltip>
            </div>
          </div>
        </header>

        {showSubnavRibbon && (
          <nav
            aria-label="Widok strony"
            className="h-[38px] px-4 flex items-center justify-between gap-3 border-0 border-t border-solid border-white/[0.05] box-border"
          >
            <div className="flex items-center gap-4 h-full">
              {activeTab === 'baza' &&
                [
                  ['champions', 'Postacie'],
                  ['cards', 'Karty'],
                  ['items', 'Przedmioty']
                ].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setBazaSubView(id)}
                    className={cn(
                      'relative h-full px-1 border-0 border-b-2 border-solid bg-transparent text-[12.5px] cursor-pointer transition-colors flex items-center',
                      bazaSubView === id
                        ? 'border-[var(--ch-accent)] text-[var(--ch-fg)] font-extrabold'
                        : 'border-transparent text-[var(--ch-secondary)] font-semibold hover:text-[var(--ch-fg)]'
                    )}
                  >
                    {label}
                  </button>
                ))}

              {activeTab === 'settings' &&
                [
                  ['general', `Ustawienia (v${APP_VERSION})`],
                  ['autopick', `Auto-Pick (${(settings.favoriteChampionKeys || []).length})`]
                ].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSettingsSubView(id)}
                    className={cn(
                      'relative h-full px-1 border-0 border-b-2 border-solid bg-transparent text-[12.5px] cursor-pointer transition-colors flex items-center',
                      settingsSubView === id
                        ? 'border-[var(--ch-accent)] text-[var(--ch-fg)] font-extrabold'
                        : 'border-transparent text-[var(--ch-secondary)] font-semibold hover:text-[var(--ch-fg)]'
                    )}
                  >
                    {label}
                  </button>
                ))}
            </div>

            {activeTab !== 'baza' && (leagueStatus.phase === 'in_game' || pickedAugmentIds.length > 0) && (
              <div className="flex items-center gap-1.5">
                {(pickedAugObjects.length >= 5 ? [0, 1, 2, 3, 4] : [0, 1, 2, 3]).map((slotIdx) => {
                  const p = pickedAugObjects[slotIdx];
                  const fullName = p ? p.namePl || p.name : '';
                  return (
                    <button
                      key={slotIdx}
                      type="button"
                      onClick={() => p && togglePickAugment(p.id)}
                      title={
                        p
                          ? `${fullName} (kliknij, aby usunąć)`
                          : `Karta #${slotIdx + 1} — zapisuje się automatycznie po kliknięciu w grze`
                      }
                      className={cn(
                        'inline-flex items-center gap-1 h-[24px] px-2 rounded-[7px] border border-solid text-[11px] font-semibold cursor-pointer transition-colors max-w-[130px]',
                        p
                          ? 'border-[var(--ch-accent-border)] bg-[var(--ch-accent-soft)] text-[var(--ch-fg)]'
                          : 'border-dashed border-[var(--ch-border-mid)] bg-transparent text-[var(--ch-muted)]'
                      )}
                    >
                      {p ? (
                        <>
                          {p.icon && (
                            <img src={p.icon} alt={fullName} className="w-4 h-4 rounded-[4px] object-cover shrink-0" />
                          )}
                          <span className="truncate">{fullName}</span>
                          <X size={10} className="shrink-0 opacity-70" />
                        </>
                      ) : (
                        <span>#{slotIdx + 1}</span>
                      )}
                    </button>
                  );
                })}
                {rustBridge.isDesktop && (
                  <Button
                    variant={hoverSync.active ? 'primary' : 'secondary'}
                    size="sm"
                    className="h-[24px] px-2 text-[11px]"
                    onClick={() => {
                      playSoftTap(settings.soundEffects, settings.soundVolume);
                      rustBridge.setHoverSyncMode(!hoverSync.active, 15);
                    }}
                    title="Wczytaj posiadane karty z połowy meczu — najedź myszką na swoje ikonki w LoL-u (Alt+A)"
                  >
                    <Target size={11} />
                    <span>{hoverSync.active ? `Najedź (${hoverSync.remainingSec}s)` : 'Wczytaj (Alt+A)'}</span>
                  </Button>
                )}
                {pickedAugmentIds.length > 0 && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="w-[24px] h-[24px]"
                    onClick={() => setPickedAugmentIds([])}
                    title="Wyczyść karty z tego meczu"
                  >
                    <RotateCcw size={12} />
                  </Button>
                )}
              </div>
            )}
          </nav>
        )}
      </div>

      {/* 3. WORKSPACE */}
      <main className="main-scroll ch-main-scroll col-start-2 row-start-2 relative min-h-0 overflow-y-auto overflow-x-hidden px-5 py-3.5 box-border">
        {champion?.id && (
          <div
            className="ch-ambient-backdrop"
            aria-hidden="true"
            style={{
              backgroundImage: `url(https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${champion.id}_0.jpg)`
            }}
          />
        )}
        <div className="ch-page-wrap relative z-[1] w-full max-w-[1360px] mx-auto box-border">
          <AppErrorBoundary compact resetKey={activeTab}>
          <Suspense fallback={<div className="p-6 text-[var(--ch-muted)] text-[13px]">Wczytywanie...</div>}>
            {activeTab === 'patch' && (
              <PatchNotesView clientPatch={leagueStatus.clientPatch} />
            )}

            {/* TAB 1: GRA */}
            <div className={activeTab === 'gra' ? 'keep-pane-active' : 'keep-pane-hidden'}>
              <GameTab
                champion={champion}
                selectedBuild={selectedBuild}
                preferredBuilds={preferredBuilds}
                learnedBuildInfo={learnedBuildInfo}
                onSelectBuild={handleSelectBuild}
                pickedAugmentIds={pickedAugmentIds}
                rankedAugments={rankedAugments}
                liveScannedAugments={liveScannedAugments}
                liveMayhemMeta={liveMayhemMeta}
                enemyIds={enemyIds}
                quickCounters={quickCounters}
                adaptedItems={adaptedItems}
                nextBuyInfo={nextBuyInfo}
                augmentMilestone={augmentMilestone}
                levelProgress={levelProgress}
                liveMatchClockSec={liveMatchClockSec}
                liveEnemyProfile={liveEnemyProfile}
                skillRec={skillRec}
                teamCompAnalysis={teamCompAnalysis}
                personalProfile={personalProfile}
                leagueStatus={effectiveLeagueStatus}
                summonerInfo={summonerInfo}
                region={summonerInfo.region || 'eune'}
                settings={settings}
                onUpdateSettings={updateSettings}
                sharedRoomCtrl={sharedRoomCtrl}
                onShareBuild={handleShareBuildToParty}
                canShareToParty={Boolean(sharedRoom?.code)}
                onToggleRiskAutomation={handleToggleRiskAutomation}
                onTogglePick={togglePickAugment}
                onToggleFavorite={handleToggleFavorite}
                onAcceptMatch={handleAcceptMatch}
                onDeclineMatch={handleDeclineMatch}
                onToggleQueue={handleToggleQueue}
                onCreateLobby={handleCreateLobby}
                onSendChat={handleSendChat}
                onOpenBuildEditor={handleOpenBuildEditor}
                onToast={showToast}
                onBenchSwap={handleBenchSwap}
                onPickOffered={handlePickOffered}
                onTradeAction={handleTradeAction}
                onReroll={handleReroll}
                onSelectSkin={handleSelectSkin}
                onSetSpells={handleSetSpells}
                onOpenTab={handleOpenTabFromGame}
                onInspectChampion={handleInspectScoutChampion}
                lobbyResetSeq={lobbyResetSeq}
                simPartySize={simPartySize}
                verifiedRank={verifiedRank}
              />
            </div>

            {/* TAB 2: BAZA */}
            {visitedTabs.baza && (
              <div className={activeTab === 'baza' ? 'keep-pane-active-flex' : 'keep-pane-hidden'}>
                {bazaSubView === 'champions' && (
                  <ChampionsCatalogTab
                    activeChampion={champion}
                    customBuilds={settings.customBuilds}
                    favoritesByChamp={favoritesByChamp}
                    languageMode={settings.languageMode}
                    onSelectChampion={handleSelectChampion}
                    onSelectBuild={handleSelectBuild}
                    onToggleFavorite={handleToggleFavorite}
                    resetSeq={bazaResetSeq}
                  />
                )}

                {bazaSubView === 'cards' && (
                  <>
                    <div
                      role="tablist"
                      aria-label="Widok kart"
                      className="inline-flex items-center gap-1 self-center rounded-[10px] border border-solid border-[var(--ch-border)] bg-[var(--ch-card)] p-1"
                    >
                      {[
                        ['tierlist', 'Tier Lista'],
                        ['combos', 'Kombosy'],
                        ['catalog', `Wszystkie (${ALL_AUGMENTS.length})`]
                      ].map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          role="tab"
                          aria-selected={cardsSubView === id}
                          onClick={() => setCardsSubView(id)}
                          className={cn(
                            'h-[28px] px-3.5 rounded-[7px] border-0 text-[12px] font-bold cursor-pointer transition-colors whitespace-nowrap',
                            cardsSubView === id
                              ? 'bg-[var(--ch-accent)] text-[var(--ch-accent-fg)]'
                              : 'bg-transparent text-[var(--ch-secondary)] hover:text-[var(--ch-fg)]'
                          )}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    {cardsSubView === 'tierlist' && (
                      <TierListTab
                        champion={champion}
                        selectedBuild={selectedBuild}
                        rankedAugments={rankedAugments}
                        onTogglePick={togglePickAugment}
                        onToggleFavorite={handleToggleFavorite}
                        languageMode={settings.languageMode}
                        itemSynergyMode={settings.itemSynergyMode || 'hover'}
                        resetSeq={bazaResetSeq}
                      />
                    )}

                    {cardsSubView === 'combos' && (
                      <CombosExplorerTab
                        champion={champion}
                        rankedAugments={rankedAugments}
                        pickedAugmentIds={pickedAugmentIds}
                        onTogglePick={togglePickAugment}
                        onToggleFavorite={handleToggleFavorite}
                        onHuntCombo={handleHuntCombo}
                        languageMode={settings.languageMode}
                      />
                    )}

                    {cardsSubView === 'catalog' && (
                      <div className="flex flex-col gap-3 pb-4">
                        <Card className="px-3.5 py-2.5 flex items-center justify-between gap-2.5 flex-wrap">
                          <div className="flex items-center gap-2 flex-1 min-w-[200px] max-w-[280px] h-[32px] rounded-ch-ctrl border border-solid border-[var(--ch-border-mid)] bg-[var(--ch-canvas)] px-2.5 focus-within:border-[var(--ch-accent)]">
                            <Search size={13} className="text-[var(--ch-muted)] shrink-0" />
                            <input
                              placeholder="Szukaj karty..."
                              value={augSearch}
                              onChange={(e) => {
                                setAugSearch(e.target.value);
                                setAugVisibleLimit(36);
                              }}
                              className="flex-1 min-w-0 border-0 bg-transparent text-[12px] text-[var(--ch-fg)] placeholder:text-[var(--ch-muted)] outline-none"
                            />
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            {[
                              ['ALL', 'Wszystkie'],
                              ['Prismatic', 'Prismatic'],
                              ['Gold', 'Gold'],
                              ['Silver', 'Silver']
                            ].map(([r, lbl]) => (
                              <button
                                key={r}
                                type="button"
                                onClick={() => {
                                  setAugRarity(r);
                                  setAugVisibleLimit(36);
                                }}
                                className={cn(
                                  'h-[28px] px-2.5 rounded-[8px] border border-solid text-[11.5px] font-bold cursor-pointer transition-colors',
                                  augRarity === r
                                    ? 'border-[var(--ch-accent)] bg-[var(--ch-accent)] text-[var(--ch-accent-fg)]'
                                    : 'border-[var(--ch-border-mid)] bg-[var(--ch-elevated)] text-[var(--ch-secondary)] hover:text-[var(--ch-fg)]'
                                )}
                              >
                                {lbl}
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => setAugFilter(augFilter === 'MUST' ? 'ALL' : 'MUST')}
                              className={cn(
                                'inline-flex items-center gap-1 h-[28px] px-2.5 rounded-[8px] border border-solid text-[11.5px] font-bold cursor-pointer transition-colors',
                                augFilter === 'MUST'
                                  ? 'border-[#fbbf24] bg-[#f59e0b]/20 text-[#fde68a]'
                                  : 'border-[var(--ch-border-mid)] bg-[var(--ch-elevated)] text-[var(--ch-secondary)] hover:text-[var(--ch-fg)]'
                              )}
                            >
                              <Sparkles size={11} /> S+ ({mustHaveAugObjects.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => setAugFilter(augFilter === 'FAV' ? 'ALL' : 'FAV')}
                              className={cn(
                                'inline-flex items-center gap-1 h-[28px] px-2.5 rounded-[8px] border border-solid text-[11.5px] font-bold cursor-pointer transition-colors',
                                augFilter === 'FAV'
                                  ? 'border-[#fbbf24] bg-[#f59e0b]/20 text-[#fde68a]'
                                  : 'border-[var(--ch-border-mid)] bg-[var(--ch-elevated)] text-[var(--ch-secondary)] hover:text-[var(--ch-fg)]'
                              )}
                            >
                              ★ ({favoriteAugObjects.length})
                            </button>
                          </div>
                        </Card>

                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                          {filteredAugments.slice(0, augVisibleLimit).map((a) => (
                            <AugmentCard
                              key={a.id}
                              augment={a}
                              onTogglePick={togglePickAugment}
                              onToggleFavorite={handleToggleFavorite}
                              languageMode={settings.languageMode}
                              itemSynergyMode={settings.itemSynergyMode || 'hover'}
                            />
                          ))}
                        </div>

                        {filteredAugments.length > augVisibleLimit && (
                          <div className="flex justify-center mt-2">
                            <Button
                              variant="primary"
                              onClick={() => setAugVisibleLimit((prev) => prev + 60)}
                            >
                              Pokaż więcej ({filteredAugments.length - augVisibleLimit})
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}

                {bazaSubView === 'items' && (
                  <ItemsCatalogTab
                    champion={champion}
                    selectedBuild={selectedBuild}
                    languageMode={settings.languageMode}
                    favoriteItemKeys={settings.favoriteItemKeys || []}
                    onToggleFavoriteItem={handleToggleFavoriteItem}
                    onAddItemToCustomBuild={handleAddItemToCustomBuild}
                    onForceExportItemSet={doExportItemSets}
                    itemSetStatus={itemSetStatus}
                    resetSeq={bazaResetSeq}
                  />
                )}
              </div>
            )}

            {/* TAB 4: PROFIL */}
            {visitedTabs.profile && (
              <div className={activeTab === 'profile' ? 'keep-pane-active' : 'keep-pane-hidden'}>
                <ProfileAndRunesTab
                  champion={champion}
                  leagueConnected={leagueStatus.connected}
                  leagueProfile={leagueStatus.summonerProfile}
                  settings={settings}
                  personalProfile={personalProfile}
                  matchHistory={matchHistory}
                  summonerInfo={summonerInfo}
                  onToast={showToast}
                />
              </div>
            )}

            {/* TAB 5: OPCJE */}
            {visitedTabs.settings && (
              <div className={activeTab === 'settings' ? 'keep-pane-active' : 'keep-pane-hidden'}>
                {settingsSubView === 'general' && (
                  <SettingsTab
                    settings={settings}
                    favoritesByChamp={favoritesByChamp}
                    rankedAugments={rankedAugments}
                    lolHudInfo={lolHudInfo}
                    clientPatch={leagueStatus.clientPatch}
                    matchPhase={leagueStatus.phase}
                    onToast={showToast}
                    onTestNotification={handleTestNotification}
                    onResizeWindow={handleResizeWindow}
                    onDiscordLogin={handleDiscordLogin}
                    onDiscordLogout={handleDiscordLogout}
                    discordLoggingIn={discordLoggingIn}
                    onOpenOnboarding={handleOpenOnboarding}
                    onToggleRiskAutomation={handleToggleRiskAutomation}
                    onAutoCalibrateSkillHud={handleAutoCalibrateSkillHud}
                    onImportBackup={handleImportBackup}
                    onUpdateSettings={updateSettings}
                    onResetSettings={() => updateSettings(DEFAULT_SETTINGS)}
                    onForceExportItemSet={doExportItemSets}
                    itemSetStatus={itemSetStatus}
                    favoritesCount={totalFavoritesSaved}
                    onTogglePreview={() => rustBridge.setPreviewMode(!overlayStatus.previewMode)}
                    previewActive={overlayStatus.previewMode}
                    requestedCategory={settingsNavReq}
                    simPartySize={simPartySize}
                    onSetSimPartySize={setSimPartySize}
                    verifiedRank={verifiedRank}
                  />
                )}

                {settingsSubView === 'autopick' && (
                  <AutoPickTab
                    favoriteChampionKeys={settings.favoriteChampionKeys || []}
                    autoPickFavorites={Boolean(settings.autoPickFavorites)}
                    autoAcceptMatch={Boolean(settings.autoAcceptMatch)}
                    onUpdateFavorites={(keys) =>
                      updateSettings({ ...settings, favoriteChampionKeys: keys })
                    }
                    onToggleAutoPick={(v) => handleToggleRiskAutomation('autoPickFavorites', v)}
                    onToggleAutoAccept={(v) => handleToggleRiskAutomation('autoAcceptMatch', v)}
                  />
                )}
              </div>
            )}
          </Suspense>
          </AppErrorBoundary>
        </div>
      </main>

      {/* DISCORD RAIL POPOVER */}
      {discordPopoverOpen &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-[9690]"
              onClick={() => setDiscordPopoverOpen(false)}
            />
            <div
              className="fixed bottom-4 left-[82px] z-[9700] w-[290px] rounded-[14px] border border-solid border-[var(--ch-border-strong)] bg-[var(--ch-surface)] p-3.5 text-[var(--ch-fg)] shadow-ch-popover flex flex-col gap-3 box-border"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[var(--ch-fg)] inline-flex">
                    <DiscordMarkSvg size={17} />
                  </span>
                  <span className="text-[13.5px] font-extrabold text-[var(--ch-fg)]">Discord</span>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="w-6 h-6"
                  onClick={() => setDiscordPopoverOpen(false)}
                  aria-label="Zamknij"
                >
                  <X size={12} />
                </Button>
              </div>

              {settings.discordUser ? (
                <div className="flex items-center gap-2.5 rounded-[10px] border border-solid border-[var(--ch-border)] bg-[var(--ch-canvas)] p-2">
                  <img
                    src={settings.discordUser.avatarUrl}
                    alt=""
                    className="w-[34px] h-[34px] rounded-[9px] object-cover shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-bold text-[var(--ch-fg)] truncate">
                      {settings.discordUser.globalName || settings.discordUser.username}
                    </div>
                    <div className="text-[11px] text-[var(--ch-muted)] truncate">
                      @{settings.discordUser.username}
                    </div>
                  </div>
                  <Button
                    variant="danger"
                    size="icon"
                    className="w-[26px] h-[26px] shrink-0"
                    onClick={handleDiscordLogout}
                    title="Wyloguj"
                  >
                    <LogOut size={12} />
                  </Button>
                </div>
              ) : (
                <Button
                  variant="primary"
                  className="w-full bg-[#5865f2] text-white hover:bg-[#4752c4]"
                  disabled={discordLoggingIn}
                  onClick={handleDiscordLogin}
                >
                  <LogIn size={13} />
                  {discordLoggingIn ? 'Otwieranie przeglądarki...' : 'Zaloguj przez Discord'}
                </Button>
              )}

              <div className="flex items-center justify-between gap-2 pt-2 border-0 border-t border-solid border-[var(--ch-border)]">
                <div>
                  <div className="text-[12.5px] font-semibold text-[var(--ch-fg)]">Status w trakcie gry</div>
                  <div className="text-[11px] text-[var(--ch-muted)]">
                    Pokazuje ARAM: Mayhem, postać i KDA
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(settings.discordRpcEnabled)}
                  onClick={() => {
                    const nextOn = !settings.discordRpcEnabled;
                    updateSettings({ ...settings, discordRpcEnabled: nextOn });
                    if (rustBridge.isDesktop) {
                      rustBridge.setDiscordRpcConfig(
                        nextOn,
                        settings.discordAppId || '1586616994428493898',
                        settings.discordShowKda !== false,
                        settings.discordShowChampion !== false
                      );
                    }
                  }}
                  className={cn(
                    'relative inline-flex items-center w-[42px] h-[24px] rounded-full border border-solid p-0 cursor-pointer transition-colors shrink-0 box-border',
                    settings.discordRpcEnabled
                      ? 'border-[var(--ch-accent)] bg-[var(--ch-accent)]'
                      : 'border-[var(--ch-border-strong)] bg-white/[0.12]'
                  )}
                >
                  <span
                    className={cn(
                      'block w-[16px] h-[16px] rounded-full shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-transform duration-150',
                      settings.discordRpcEnabled
                        ? 'translate-x-[21px] bg-[var(--ch-accent-fg)]'
                        : 'translate-x-[3px] bg-white/90'
                    )}
                  />
                </button>
              </div>
            </div>
          </>,
          document.body
        )}

      {/* 3-STEP QUICK SETTINGS & HUD CALIBRATION WIZARD */}
      {bootSplashDone &&
        (onboardingOpen || (configLoadedFromDisk && settings.onboardingDone === false)) && (
          <OnboardingModal
            settings={settings}
            onResizeWindow={handleResizeWindow}
            onAutoCalibrateSkillHud={handleAutoCalibrateSkillHud}
            onDiscordLogin={handleDiscordLogin}
            discordLoggingIn={discordLoggingIn}
            onApplyAndFinish={(patch) => {
              updateSettings({ ...settings, ...patch, onboardingDone: true });
              setOnboardingOpen(false);
              showToast('Zapisano ustawienia startowe ChaosHub!');
            }}
          />
        )}

      {/* AUTOMATION RISK CONFIRMATION MODAL */}
      {riskModal && (
        <RiskConfirmModal
          featureLabel={riskModal.featureLabel}
          onConfirm={() => {
            updateSettings({
              ...settings,
              riskAutomationAccepted: true,
              [riskModal.key]: riskModal.value !== undefined ? riskModal.value : true
            });
            showToast(`Włączono (na własną odpowiedzialność): ${riskModal.featureLabel}`);
            setRiskModal(null);
          }}
          onCancel={() => setRiskModal(null)}
        />
      )}

      {/* CUSTOM BUILD EDITOR MODAL */}
      {buildEditorOpen && (
        <BuildEditorModal
          champion={champion}
          baseBuild={selectedBuild}
          languageMode={settings.languageMode}
          onSave={handleSaveCustomBuild}
          onDelete={handleDeleteCustomBuild}
          onShareBuild={handleShareBuildToParty}
          canShareToParty={Boolean(sharedRoom?.code)}
          onClose={() => setBuildEditorOpen(false)}
        />
      )}

      {/* QUICK BUILD & CHAMPION SELECTOR MODAL */}
      <Dialog
        open={quickBuildOpen}
        onOpenChange={(open) => {
          if (!open) {
            setQuickBuildOpen(false);
            setQuickChampPickerOpen(false);
          }
        }}
      >
        <DialogContent
          size="lg"
          className="w-[min(820px,94vw)] max-h-[88vh] flex flex-col"
          aria-describedby={undefined}
        >
          <DialogHeader className="px-4 py-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={champion.icon}
                alt={champion.name}
                className="w-8 h-8 rounded-[8px] object-cover border border-solid border-[var(--ch-border-mid)] shrink-0"
              />
              <div className="min-w-0">
                <DialogTitle className="flex items-center gap-2 text-[15px] font-extrabold">
                  <span>{champion.name}</span>
                  <span className="text-[12.5px] font-semibold text-[var(--ch-muted)]">
                    · {selectedBuild.name}
                  </span>
                  {isLiveChampSync && (
                    <Badge variant="success" className="text-[9.5px] px-1.5 py-[1px]">
                      LIVE
                    </Badge>
                  )}
                </DialogTitle>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                variant={quickChampPickerOpen ? 'primary' : 'secondary'}
                size="sm"
                className="h-[30px]"
                onClick={() => {
                  setChampSearch('');
                  setQuickChampPickerOpen((v) => !v);
                }}
              >
                <Search size={12} /> {quickChampPickerOpen ? 'Pokaż build' : 'Zmień postać'}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="h-[30px]"
                onClick={() => {
                  setQuickBuildOpen(false);
                  setQuickChampPickerOpen(false);
                }}
              >
                <X size={13} /> Zamknij
              </Button>
            </div>
          </DialogHeader>

          <div className="p-4 overflow-y-auto flex-1 min-h-0 flex flex-col gap-3">
            {quickChampPickerOpen ? (
              <>
                <div className="flex items-center gap-2 h-[36px] rounded-ch-ctrl border border-solid border-[var(--ch-border-mid)] bg-[var(--ch-canvas)] px-3 focus-within:border-[var(--ch-accent)] shrink-0">
                  <Search size={14} className="text-[var(--ch-muted)] shrink-0" />
                  <input
                    autoFocus
                    placeholder="Szukaj bohatera..."
                    value={champSearch}
                    onChange={(e) => setChampSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && filteredChampions.length > 0) {
                        handleSelectChampion(filteredChampions[0].id);
                      }
                    }}
                    className="flex-1 min-w-0 border-0 bg-transparent text-[13px] text-[var(--ch-fg)] placeholder:text-[var(--ch-muted)] outline-none"
                  />
                </div>
                <div className="grid grid-cols-5 sm:grid-cols-7 md:grid-cols-9 gap-1.5">
                  {filteredChampions.map((c) => (
                    <ChampionTile
                      key={c.id}
                      champ={c}
                      selected={c.id === champion.id}
                      favCount={(favoritesByChamp[c.id] || []).length}
                      onSelect={handleSelectChampion}
                    />
                  ))}
                </div>
              </>
            ) : (
              <div className="flex flex-col gap-3">
                {/* COMPACT HERO BANNER */}
                <div className="relative rounded-[14px] border border-solid border-[var(--ch-border-mid)] overflow-hidden min-h-[104px] flex items-center px-4 py-3 bg-[var(--ch-canvas)]">
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-cover bg-[center_20%] opacity-40"
                    style={{
                      backgroundImage: `url(https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${champion.id}_0.jpg)`
                    }}
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(95deg, rgba(10,12,16,0.92) 0%, rgba(10,12,16,0.68) 60%, rgba(10,12,16,0.88) 100%)'
                    }}
                  />
                  <div className="relative z-10 w-full flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={champion.icon}
                        alt={champion.name}
                        className="w-[54px] h-[54px] rounded-[12px] object-cover border-2 border-solid border-[var(--ch-border-strong)] shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[18px] font-black text-white leading-tight">
                            {champion.name}
                          </span>
                          {champion.aramkit && (
                            <Badge variant="accent" className="text-[10.5px]">
                              Tier {champion.aramkit.tier}
                            </Badge>
                          )}
                          {aramModPills.slice(0, 2).map((m, idx) => (
                            <Badge
                              key={idx}
                              variant={m.pos ? 'success' : 'danger'}
                              className="text-[10px]"
                            >
                              {m.label}
                            </Badge>
                          ))}
                        </div>
                        <div className="flex items-center gap-2 mt-1 flex-wrap text-[11.5px]">
                          {learnedBuildInfo && (
                            <Badge variant="default" className="bg-black/50 text-white/90 text-[10.5px]">
                              <Brain size={11} />{' '}
                              {learnedBuildInfo.champGames >= 5 && learnedBuildInfo.champWinrate != null
                                ? `${learnedBuildInfo.champWinrate}% WR (${learnedBuildInfo.champWins}W/${learnedBuildInfo.champGames}G)`
                                : `${learnedBuildInfo.champGames}G`}
                              {' · '}KDA {learnedBuildInfo.champAvgKda}
                            </Badge>
                          )}
                          {itemSetStatus?.ok && (
                            <span className="text-[12px] font-semibold text-[#6ee7b7]">
                              ✓ Zestawy LoL
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        variant="primary"
                        size="sm"
                        className="h-[30px]"
                        onClick={() => setBuildEditorOpen(true)}
                      >
                        <Pencil size={12} /> Własny build
                      </Button>
                      {otherBuilds.length > 0 && (
                        <select
                          value={otherBuilds.some((b) => b.id === selectedBuild.id) ? selectedBuild.id : ''}
                          onChange={(e) => e.target.value && handleSelectBuild(e.target.value)}
                          className="h-[30px] rounded-ch-ctrl border border-solid border-[var(--ch-border-mid)] bg-[var(--ch-surface)] px-2.5 text-[11.5px] font-semibold text-[var(--ch-fg)] outline-none cursor-pointer"
                        >
                          <option value="" disabled>
                            Inny styl...
                          </option>
                          {otherBuilds.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>
                </div>

                {/* BUILD PRESET STRIP */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {preferredBuilds.map((b) => {
                    const active = b.id === selectedBuild.id;
                    const isLearned = learnedBuildInfo && learnedBuildInfo.build.id === b.id;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => handleSelectBuild(b.id)}
                        className={cn(
                          'inline-flex items-center gap-1.5 h-[32px] px-3 rounded-[9px] border border-solid cursor-pointer transition-colors',
                          active
                            ? 'border-[var(--ch-accent)] bg-[var(--ch-accent)] text-[var(--ch-accent-fg)]'
                            : 'border-[var(--ch-border-mid)] bg-[var(--ch-canvas)] text-[var(--ch-secondary)] hover:text-[var(--ch-fg)] hover:border-[var(--ch-border-strong)]'
                        )}
                      >
                        <span className="text-[12.5px] font-bold">
                          {isLearned ? '★ ' : ''}
                          {b.name}
                        </span>
                        <span className="text-[10.5px] opacity-75">{b.badge || b.damageType}</span>
                      </button>
                    );
                  })}
                </div>

                {/* ITEMS & SKILL ORDER */}
                <Card className="p-3.5 flex flex-col gap-3">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {[
                      ['Core Build', selectedBuild.core || []],
                      ['Start i Buty', [...(selectedBuild.starter || []), ...(selectedBuild.boots || [])]],
                      ['Sytuacyjne', (selectedBuild.situational || []).slice(0, 4)]
                    ].map(([label, keys]) => {
                      const resolved = keys.map((k) => getItem(k)).filter(Boolean);
                      if (resolved.length === 0) return null;
                      return (
                        <div key={label} className="flex flex-col gap-1.5">
                          <div className="text-[10.5px] font-extrabold uppercase tracking-[0.06em] text-[var(--ch-muted)]">
                            {label}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {resolved.map((it) => {
                              const iname =
                                settings.languageMode === 'en_only' ? it.name : it.namePl || it.name;
                              const isBoot = TIER2_BOOTS_IDS.has(String(it.id));
                              const isOwned =
                                ownedItemIdSet.has(String(it.id)) || (isBoot && ownedHasAnyTier2Boots);
                              return (
                                <Tooltip key={it.key}>
                                  <TooltipTrigger asChild>
                                    <div
                                      className={cn(
                                        'inline-flex items-center gap-1.5 rounded-[7px] border border-solid px-1.5 py-1 text-[11px] font-semibold cursor-default',
                                        isOwned
                                          ? 'border-[#34d399]/50 bg-[#10b981]/14 text-[var(--ch-fg)]'
                                          : 'border-[var(--ch-border)] bg-[var(--ch-canvas)] text-[var(--ch-fg)]'
                                      )}
                                    >
                                      <img
                                        src={it.icon}
                                        alt={iname}
                                        className="w-5 h-5 rounded-[4px] object-cover shrink-0"
                                      />
                                      <span className="truncate max-w-[140px]">{iname}</span>
                                      {isOwned && <Check size={11} color="#34d399" className="shrink-0" />}
                                    </div>
                                  </TooltipTrigger>
                                  <ItemTooltipContent item={it} name={iname} tagLabel={label} />
                                </Tooltip>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="h-[1px] bg-[var(--ch-border)]" />

                  <div className="flex flex-col gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[10.5px] font-extrabold uppercase tracking-[0.06em] text-[var(--ch-muted)]">
                        Levelowanie
                      </span>
                      <div className="flex items-center gap-1">
                        {skillRec.priority.map((sk, i) => (
                          <React.Fragment key={sk}>
                            <span
                              className={cn(
                                'inline-flex items-center justify-center w-[22px] h-[22px] rounded-[6px] border border-solid text-[11px] font-black',
                                i <= 1
                                  ? 'border-[var(--ch-accent)] bg-[var(--ch-accent-soft)] text-[var(--ch-accent)]'
                                  : 'border-[var(--ch-border-mid)] bg-[var(--ch-canvas)] text-[var(--ch-secondary)]'
                              )}
                            >
                              {sk}
                            </span>
                            {i < skillRec.priority.length - 1 && (
                              <span className="text-[var(--ch-muted)] text-[12px]">›</span>
                            )}
                          </React.Fragment>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-9 sm:grid-cols-[repeat(18,minmax(0,1fr))] gap-1">
                      {skillRec.schedule.map((sk, idx) => {
                        const lv = idx + 1;
                        const isCur = skillRec.level === lv;
                        const isDone = skillRec.level > 0 && lv < skillRec.level;
                        const skColor =
                          sk === 'Q'
                            ? 'text-[#60a5fa]'
                            : sk === 'W'
                            ? 'text-[#34d399]'
                            : sk === 'E'
                            ? 'text-[#fbbf24]'
                            : 'text-[#c084fc]';
                        return (
                          <div
                            key={lv}
                            className={cn(
                              'flex flex-col items-center justify-center rounded-[6px] border border-solid py-1 text-center tabular-nums',
                              isCur
                                ? 'border-[var(--ch-accent)] bg-[var(--ch-accent-soft)]'
                                : isDone
                                ? 'border-[var(--ch-border)] bg-[var(--ch-canvas)] opacity-55'
                                : 'border-[var(--ch-border)] bg-[var(--ch-canvas)]'
                            )}
                          >
                            <span className="text-[9px] font-semibold text-[var(--ch-muted)] leading-none">
                              {lv}
                            </span>
                            <span className={cn('text-[11px] font-black leading-tight mt-0.5', skColor)}>
                              {sk}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </Card>

                {/* PASSIVE */}
                {champPassive && champPassive.name && (
                  <Card className="p-3 flex items-start gap-3">
                    {champPassive.icon && (
                      <img
                        src={champPassive.icon}
                        alt={champPassive.name}
                        className="w-10 h-10 rounded-[9px] object-cover border border-solid border-[var(--ch-border-mid)] shrink-0"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-bold text-[var(--ch-fg)]">
                        Pasywka: {champPassive.name}
                      </div>
                      <div className="text-[12px] text-[var(--ch-secondary)] leading-relaxed mt-0.5">
                        {champPassive.description}
                      </div>
                    </div>
                  </Card>
                )}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
    </TooltipProvider>
  );
}
