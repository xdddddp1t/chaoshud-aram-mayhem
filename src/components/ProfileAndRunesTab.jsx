import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  RefreshCw,
  ShieldCheck,
  Award,
  Sparkles,
  Image as ImageIcon,
  User,
  Search,
  RotateCw,
  Crown,
  Check,
  Frame,
  X
} from 'lucide-react';
import { rustBridge } from '../bridge';
import { ALL_CHAMPIONS, getChampionByKey } from '../engine/recommender';
import { getProfileIconUrl } from '../utils/ddragon';

const AVAILABILITY_OPTIONS = [
  { id: 'chat', label: 'Online', dot: '#34d399' },
  { id: 'dnd', label: 'Zajęty', dot: '#38bdf8' },
  { id: 'away', label: 'Zaraz wracam', dot: '#fbbf24' },
  { id: 'mobile', label: 'Mobile', dot: '#a1a1aa' },
  { id: 'offline', label: 'Offline', dot: '#64748b' }
];

const STATUS_PRESETS = [
  { label: 'ARAM: Mayhem', avail: 'chat', msg: 'Gram ARAM: Mayhem' },
  { label: 'Szukam ekipy', avail: 'chat', msg: 'Szukam ludzi na ARAM Mayhem — pisz!' },
  { label: 'Niewidoczny', avail: 'offline', msg: '' },
  { label: 'Wyczyść opis', avail: 'chat', msg: '' }
];

const RANK_TIER_STYLES = {
  CHALLENGER: { label: 'Pretendent', c1: '#38bdf8', c2: '#f59e0b', gem: '#fef08a' },
  GRANDMASTER: { label: 'Arcymistrz', c1: '#f43f5e', c2: '#991b1b', gem: '#fda4af' },
  MASTER: { label: 'Mistrz', c1: '#c084fc', c2: '#6b21a8', gem: '#f3e8ff' },
  DIAMOND: { label: 'Diament', c1: '#60a5fa', c2: '#1d4ed8', gem: '#dbeafe' },
  EMERALD: { label: 'Szmaragd', c1: '#34d399', c2: '#047857', gem: '#d1fae5' },
  PLATINUM: { label: 'Platyna', c1: '#2dd4bf', c2: '#0f766e', gem: '#ccfbf1' },
  GOLD: { label: 'Złoto', c1: '#fbbf24', c2: '#b45309', gem: '#fef3c7' },
  SILVER: { label: 'Srebro', c1: '#cbd5e1', c2: '#475569', gem: '#f8fafc' },
  BRONZE: { label: 'Brąz', c1: '#d97706', c2: '#78350f', gem: '#fde68a' },
  IRON: { label: 'Żelazo', c1: '#71717a', c2: '#27272a', gem: '#d4d4d8' },
  UNRANKED: { label: 'Unranked', c1: '#475569', c2: '#1e293b', gem: '#94a3b8' }
};

const PRESTIGE_CREST_LEVELS = [
  { id: 1, label: 'Poz. 1', color: '#94a3b8' },
  { id: 2, label: 'Poz. 30', color: '#94a3b8' },
  { id: 3, label: 'Poz. 50', color: '#38bdf8' },
  { id: 4, label: 'Poz. 75', color: '#38bdf8' },
  { id: 5, label: 'Poz. 100', color: '#2dd4bf' },
  { id: 6, label: 'Poz. 125', color: '#2dd4bf' },
  { id: 7, label: 'Poz. 150', color: '#34d399' },
  { id: 8, label: 'Poz. 175', color: '#34d399' },
  { id: 9, label: 'Poz. 200', color: '#fbbf24' },
  { id: 10, label: 'Poz. 225', color: '#fbbf24' },
  { id: 11, label: 'Poz. 250', color: '#f59e0b' },
  { id: 12, label: 'Poz. 275', color: '#fb923c' },
  { id: 13, label: 'Poz. 300', color: '#f43f5e' },
  { id: 14, label: 'Poz. 325', color: '#f43f5e' },
  { id: 15, label: 'Poz. 350', color: '#c084fc' },
  { id: 16, label: 'Poz. 375', color: '#c084fc' },
  { id: 17, label: 'Poz. 400', color: '#818cf8' },
  { id: 18, label: 'Poz. 425', color: '#60a5fa' },
  { id: 19, label: 'Poz. 450', color: '#38bdf8' },
  { id: 20, label: 'Poz. 475', color: '#22d3ee' },
  { id: 21, label: 'Poz. 500+', color: '#fde047' }
];

const CHALLENGE_TIER_COLORS = {
  CHALLENGER: '#38bdf8',
  GRANDMASTER: '#f87171',
  MASTER: '#c084fc',
  DIAMOND: '#60a5fa',
  PLATINUM: '#2dd4bf',
  GOLD: '#fbbf24',
  SILVER: '#cbd5e1',
  BRONZE: '#d97706',
  IRON: '#71717a'
};

// Module-level memory cache so switching tabs NEVER flashes "OFFLINE" or re-fetches LCU from scratch!
const PROFILE_CACHE = {
  account: null,
  ownedIcons: [],
  challengesCat: null,
  champSkinsByKey: new Map(),
  accountFetchedAt: 0,
  iconsFetchedAt: 0,
  challengesFetchedAt: 0
};

export async function prefetchProfileCache() {
  if (!rustBridge.isDesktop) return;
  const now = Date.now();
  try {
    if (!PROFILE_CACHE.account || now - PROFILE_CACHE.accountFetchedAt > 30000) {
      const res = await rustBridge.getRiotAccountDetails();
      if (res?.connected) {
        PROFILE_CACHE.account = res;
        PROFILE_CACHE.accountFetchedAt = Date.now();
      }
    }
    if (PROFILE_CACHE.ownedIcons.length === 0 && PROFILE_CACHE.account?.connected) {
      const icons = await rustBridge.getOwnedIcons();
      if (Array.isArray(icons) && icons.length > 0) {
        PROFILE_CACHE.ownedIcons = icons;
        PROFILE_CACHE.iconsFetchedAt = Date.now();
      }
    }
  } catch {
    // Non-fatal background warm-up
  }
}

function RankEmblemSvg({ tier = 'UNRANKED', size = 28 }) {
  const key = String(tier || 'UNRANKED').toUpperCase();
  const meta = RANK_TIER_STYLES[key] || RANK_TIER_STYLES.UNRANKED;
  const gid = `re_${key}_${size}`;
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="4" y1="3" x2="32" y2="33" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={meta.c1} />
          <stop offset="100%" stopColor={meta.c2} />
        </linearGradient>
      </defs>
      <path
        d="M18 3L31 9.5V19.5C31 26.8 24.8 31.8 18 34C11.2 31.8 5 26.8 5 19.5V9.5L18 3Z"
        fill={`url(#${gid})`}
        fillOpacity="0.28"
        stroke={`url(#${gid})`}
        strokeWidth="2.2"
      />
      <path
        d="M18 7.5L26.5 12V19C26.5 24.1 22.3 27.6 18 29.2C13.7 27.6 9.5 24.1 9.5 19V12L18 7.5Z"
        fill={`url(#${gid})`}
        fillOpacity="0.42"
      />
      <polygon points="18,11 22.5,18 18,25 13.5,18" fill={meta.gem} />
    </svg>
  );
}

function resolveSplashFromSkinId(skinId) {
  const n = Number(skinId || 0);
  if (n < 1000) return null;
  const champKey = Math.floor(n / 1000);
  const skinNum = n % 1000;
  const ch = getChampionByKey(champKey);
  if (!ch) return null;
  return {
    champ: ch,
    skinNum,
    url: `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${ch.id}_${skinNum}.jpg`
  };
}

function ProfileAndRunesTab({ champion, leagueConnected, onToast }) {
  const [studioTab, setStudioTab] = useState('appearance'); // 'appearance' | 'presence' | 'challenges'
  const [account, setAccount] = useState(() => PROFILE_CACHE.account);
  const [loadingAcc, setLoadingAcc] = useState(false);
  const [savingAction, setSavingAction] = useState('');

  // Module 1: Appearance (Visual Splash Skin Gallery + Owned Icons + Regalia Border)
  const [bgSearch, setBgSearch] = useState('');
  const [bgChampId, setBgChampId] = useState(() => {
    const parsed = resolveSplashFromSkinId(PROFILE_CACHE.account?.backgroundSkinId);
    return parsed?.champ?.id || champion?.id || 'Ahri';
  });
  const [champSkins, setChampSkins] = useState([]);
  const [loadingSkins, setLoadingSkins] = useState(false);
  const [selectedSkin, setSelectedSkin] = useState(null);
  const [ownedIcons, setOwnedIcons] = useState(() => PROFILE_CACHE.ownedIcons);
  const [loadingIcons, setLoadingIcons] = useState(false);
  const [iconSearch, setIconSearch] = useState('');
  const [iconVisibleLimit, setIconVisibleLimit] = useState(64);
  const [crestType, setCrestType] = useState(() => PROFILE_CACHE.account?.regaliaCrestType || 'prestige');
  const [prestigeCrest, setPrestigeCrest] = useState(
    () => Number(PROFILE_CACHE.account?.regaliaPrestigeCrest) || 1
  );

  // Module 2: Presence Studio (100% Riot ToS compliant — availability & status message only)
  const [availDraft, setAvailDraft] = useState(() => PROFILE_CACHE.account?.availability || 'chat');
  const [statusDraft, setStatusDraft] = useState(() => PROFILE_CACHE.account?.statusMessage || '');

  // Module 3: Titles & Challenge Tokens
  const [challengesCat, setChallengesCat] = useState(() => PROFILE_CACHE.challengesCat);
  const [loadingChallenges, setLoadingChallenges] = useState(false);
  const [titleSearch, setTitleSearch] = useState('');
  const [tokenSearch, setTokenSearch] = useState('');
  const [draftTitleId, setDraftTitleId] = useState(
    () => String(PROFILE_CACHE.account?.selectedTitleId || '')
  );
  const [draftTokenIds, setDraftTokenIds] = useState(
    () => (Array.isArray(PROFILE_CACHE.account?.selectedChallengeIds) ? PROFILE_CACHE.account.selectedChallengeIds : [])
  );
  const [draftBanner, setDraftBanner] = useState(
    () => String(PROFILE_CACHE.account?.bannerAccent || '')
  );

  const bgUserPickedRef = useRef(false);

  const applyAccountSnapshot = useCallback((res) => {
    if (!res) return;
    setAccount(res);
    if (res.connected) {
      PROFILE_CACHE.account = res;
      PROFILE_CACHE.accountFetchedAt = Date.now();
      setAvailDraft(res.availability || 'chat');
      setStatusDraft(res.statusMessage || '');
      if (res.regaliaCrestType) setCrestType(res.regaliaCrestType);
      if (res.regaliaPrestigeCrest) setPrestigeCrest(Number(res.regaliaPrestigeCrest) || 1);
      if (res.selectedTitleId !== undefined) setDraftTitleId(String(res.selectedTitleId || ''));
      if (Array.isArray(res.selectedChallengeIds)) setDraftTokenIds(res.selectedChallengeIds);
      if (res.bannerAccent !== undefined) setDraftBanner(String(res.bannerAccent || ''));
      if (res.backgroundSkinId >= 1000 && !bgUserPickedRef.current) {
        const parsed = resolveSplashFromSkinId(res.backgroundSkinId);
        if (parsed?.champ?.id) setBgChampId(parsed.champ.id);
      }
    }
  }, []);

  const loadAccount = useCallback(
    async (force = false) => {
      if (!rustBridge.isDesktop) return;
      if (!force && PROFILE_CACHE.account?.connected && Date.now() - PROFILE_CACHE.accountFetchedAt < 15000) {
        applyAccountSnapshot(PROFILE_CACHE.account);
        return;
      }
      setLoadingAcc(true);
      try {
        const res = await rustBridge.getRiotAccountDetails();
        // Never wipe cached connected account on a transient hiccup when LoL is still connected
        if (res?.connected || !leagueConnected) {
          applyAccountSnapshot(res);
        }
      } finally {
        setLoadingAcc(false);
      }
    },
    [leagueConnected, applyAccountSnapshot]
  );

  const loadOwnedIcons = useCallback(async (force = false) => {
    if (!rustBridge.isDesktop) return;
    if (!force && PROFILE_CACHE.ownedIcons.length > 0 && Date.now() - PROFILE_CACHE.iconsFetchedAt < 120000) {
      setOwnedIcons(PROFILE_CACHE.ownedIcons);
      return;
    }
    setLoadingIcons(true);
    try {
      const list = await rustBridge.getOwnedIcons();
      const safe = Array.isArray(list) ? list : [];
      if (safe.length > 0) {
        PROFILE_CACHE.ownedIcons = safe;
        PROFILE_CACHE.iconsFetchedAt = Date.now();
        setOwnedIcons(safe);
      }
    } finally {
      setLoadingIcons(false);
    }
  }, []);

  const loadChallenges = useCallback(async (force = false) => {
    if (!rustBridge.isDesktop) return;
    if (!force && PROFILE_CACHE.challengesCat?.ok && Date.now() - PROFILE_CACHE.challengesFetchedAt < 120000) {
      setChallengesCat(PROFILE_CACHE.challengesCat);
      return;
    }
    setLoadingChallenges(true);
    try {
      const cat = await rustBridge.getChallengesCatalog();
      if (cat?.ok) {
        PROFILE_CACHE.challengesCat = cat;
        PROFILE_CACHE.challengesFetchedAt = Date.now();
        setChallengesCat(cat);
        setDraftTitleId(String(cat.selectedTitleId || ''));
        setDraftTokenIds(Array.isArray(cat.selectedChallengeIds) ? cat.selectedChallengeIds : []);
        setDraftBanner(String(cat.bannerAccent || ''));
      }
    } finally {
      setLoadingChallenges(false);
    }
  }, []);

  useEffect(() => {
    loadAccount(false);
  }, [leagueConnected, loadAccount]);

  useEffect(() => {
    if (!account?.connected) return;
    if (studioTab === 'appearance' && ownedIcons.length === 0 && !loadingIcons) {
      loadOwnedIcons(false);
    } else if (studioTab === 'challenges' && !challengesCat && !loadingChallenges) {
      loadChallenges(false);
    }
  }, [
    studioTab,
    account?.connected,
    ownedIcons.length,
    loadingIcons,
    loadOwnedIcons,
    challengesCat,
    loadingChallenges,
    loadChallenges
  ]);

  const bgChamp = useMemo(
    () => ALL_CHAMPIONS.find((c) => c.id === bgChampId) || ALL_CHAMPIONS[0],
    [bgChampId]
  );

  useEffect(() => {
    let alive = true;
    const key = Number(bgChamp?.key || 0);
    if (!rustBridge.isDesktop || !account?.connected || key <= 0) {
      const fallback = {
        id: key * 1000,
        skinNum: 0,
        name: `${bgChamp?.name || 'Klasyczny'} (Klasyczny)`,
        owned: true,
        isBase: true,
        rarity: 'NoRarity'
      };
      setChampSkins([fallback]);
      setSelectedSkin(fallback);
      return () => {
        alive = false;
      };
    }

    const cached = PROFILE_CACHE.champSkinsByKey.get(key);
    if (cached && cached.length > 0) {
      setChampSkins(cached);
      const currentMatch = cached.find((s) => Number(s.id) === Number(account?.backgroundSkinId));
      setSelectedSkin(currentMatch || cached[0]);
      return () => {
        alive = false;
      };
    }

    setLoadingSkins(true);
    rustBridge
      .getChampionBgSkins(key)
      .then((list) => {
        if (!alive) return;
        if (Array.isArray(list) && list.length > 0) {
          PROFILE_CACHE.champSkinsByKey.set(key, list);
          setChampSkins(list);
          const currentMatch = list.find((s) => Number(s.id) === Number(account?.backgroundSkinId));
          setSelectedSkin(currentMatch || list[0]);
        } else {
          const fallback = {
            id: key * 1000,
            skinNum: 0,
            name: `${bgChamp.name} (Klasyczny)`,
            owned: true,
            isBase: true,
            rarity: 'NoRarity'
          };
          setChampSkins([fallback]);
          setSelectedSkin(fallback);
        }
      })
      .finally(() => {
        if (alive) setLoadingSkins(false);
      });
    return () => {
      alive = false;
    };
  }, [bgChamp, account?.connected, account?.backgroundSkinId]);

  const filteredBgChamps = useMemo(() => {
    const q = bgSearch.trim().toLowerCase();
    if (!q) return ALL_CHAMPIONS.slice(0, 18);
    return ALL_CHAMPIONS.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 18);
  }, [bgSearch]);

  const filteredIcons = useMemo(() => {
    const q = iconSearch.trim().toLowerCase();
    const list = ownedIcons || [];
    if (!q) return list;
    return list.filter(
      (ic) => String(ic.id).includes(q) || (ic.title || '').toLowerCase().includes(q)
    );
  }, [ownedIcons, iconSearch]);

  const visibleIcons = useMemo(
    () => filteredIcons.slice(0, iconVisibleLimit),
    [filteredIcons, iconVisibleLimit]
  );

  const filteredTitles = useMemo(() => {
    const q = titleSearch.trim().toLowerCase();
    const list = challengesCat?.titles || [];
    if (!q) return list.slice(0, 45);
    return list
      .filter(
        (t) =>
          t.name.toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q)
      )
      .slice(0, 45);
  }, [challengesCat, titleSearch]);

  const filteredTokens = useMemo(() => {
    const q = tokenSearch.trim().toLowerCase();
    const list = challengesCat?.tokens || [];
    if (!q) return list.slice(0, 40);
    return list
      .filter((t) => t.name.toLowerCase().includes(q) || t.level.toLowerCase().includes(q))
      .slice(0, 40);
  }, [challengesCat, tokenSearch]);

  const handleApplyBg = async (explicitSkinId = null) => {
    const sid = Number(explicitSkinId ?? selectedSkin?.id ?? 0);
    if (!sid) return;
    setSavingAction('bg');
    try {
      const res = await rustBridge.setProfileBackground(sid);
      onToast && onToast(res?.message || 'Zmieniono tło profilu');
      if (res?.ok) loadAccount(true);
    } finally {
      setSavingAction('');
    }
  };

  const handleApplyIcon = async (explicitId) => {
    const idNum = Number(explicitId);
    if (!Number.isFinite(idNum) || idNum < 0) return;
    setSavingAction('icon');
    try {
      const res = await rustBridge.setProfileIcon(idNum);
      onToast && onToast(res?.message || 'Zmieniono ikonę');
      if (res?.ok) loadAccount(true);
    } finally {
      setSavingAction('');
    }
  };

  const handleApplyRegalia = async () => {
    setSavingAction('regalia');
    try {
      const res = await rustBridge.updateRegalia(crestType, prestigeCrest);
      onToast && onToast(res?.message || 'Zaktualizowano ramkę profilu');
      if (res?.ok) loadAccount(true);
    } finally {
      setSavingAction('');
    }
  };

  const handleSavePresence = async (overrideAvail = null, overrideMsg = null) => {
    const av = overrideAvail ?? availDraft;
    const msg = overrideMsg ?? statusDraft;
    setSavingAction('presence');
    try {
      const res = await rustBridge.updatePresenceStudio(av, msg, 'KEEP', 'I', 'RANKED_SOLO_5x5');
      onToast && onToast(res?.message || 'Zapisano status obecności');
      if (res?.ok) loadAccount(true);
    } finally {
      setSavingAction('');
    }
  };

  const toggleDraftToken = (tokenId) => {
    setDraftTokenIds((prev) => {
      if (prev.includes(tokenId)) return prev.filter((id) => id !== tokenId);
      if (prev.length >= 3) return [...prev.slice(1), tokenId];
      return [...prev, tokenId];
    });
  };

  const handleSaveChallenges = async (overrideTitle = null, overrideTokens = null) => {
    const tId = overrideTitle !== null ? overrideTitle : draftTitleId;
    const toks = overrideTokens !== null ? overrideTokens : draftTokenIds;
    setSavingAction('challenges');
    try {
      const res = await rustBridge.updateChallengePreferences(tId, toks, draftBanner);
      onToast && onToast(res?.message || 'Zapisano tytuł i odznaki');
      if (res?.ok) {
        loadAccount(true);
        loadChallenges(true);
      }
    } finally {
      setSavingAction('');
    }
  };

  const handleRestartUx = async () => {
    setSavingAction('restart');
    try {
      const res = await rustBridge.restartClientUx();
      onToast && onToast(res?.message || 'Zrestartowano UX klienta LoL');
    } finally {
      setSavingAction('');
    }
  };

  const prof = account?.profile || null;
  const connected = Boolean(account?.connected && prof);
  const currentHeroBg = resolveSplashFromSkinId(account?.backgroundSkinId);
  const previewSkinNum = Number(selectedSkin?.skinNum ?? 0);
  const selectedSplashUrl = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${bgChamp?.id || 'Ahri'}_${previewSkinNum}.jpg`;

  const liveStageSplashUrl =
    studioTab === 'appearance' && selectedSkin
      ? selectedSplashUrl
      : currentHeroBg?.url || selectedSplashUrl;

  const activeCrestMeta =
    PRESTIGE_CREST_LEVELS.find((l) => l.id === Number(prestigeCrest)) || PRESTIGE_CREST_LEVELS[0];
  const activeRingColor =
    crestType === 'none'
      ? 'rgba(148, 184, 255, 0.25)'
      : crestType === 'ranked'
      ? '#38bdf8'
      : activeCrestMeta.color;

  const displayRankTier = String(account?.hovercardTier || 'UNRANKED').toUpperCase();
  const availMeta =
    AVAILABILITY_OPTIONS.find((a) => a.id === availDraft) || AVAILABILITY_OPTIONS[0];

  return (
    <div className="tab-view-enter" style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
      {/* LIVE LOL CLIENT PROFILE STAGE */}
      <div className="card-surface profile-live-stage">
        <div
          className="profile-hero-splash"
          style={{ backgroundImage: `url(${liveStageSplashUrl})` }}
        />
        <div className="profile-hero-scrim" />

        <div className="profile-hero-body">
          <div className="profile-stage-top">
            <div className="profile-stage-identity">
              <div
                className="profile-crest-ring"
                style={{
                  borderColor: activeRingColor,
                  boxShadow:
                    crestType === 'none'
                      ? 'none'
                      : `0 0 24px color-mix(in srgb, ${activeRingColor} 55%, transparent)`
                }}
              >
                <img src={getProfileIconUrl(prof?.profileIconId || 29)} alt="" />
                <span
                  className="profile-stage-dot"
                  style={{ background: connected ? availMeta.dot : '#64748b' }}
                />
                {connected && <span className="profile-lv-pill">{prof.summonerLevel}</span>}
              </div>

              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="profile-stage-name">
                    {connected
                      ? prof.riotId
                      : leagueConnected
                      ? 'Ładowanie profilu LoL...'
                      : 'Oczekiwanie na klienta LoL'}
                  </span>
                  <span className="party-region-pill">
                    {connected ? (prof.region || 'EUNE').toUpperCase() : leagueConnected ? 'LCU' : 'OFFLINE'}
                  </span>
                  {connected && (
                    <span className="updater-new-pill">
                      <ShieldCheck
                        size={11}
                        style={{ display: 'inline', verticalAlign: '-2px', marginRight: 3 }}
                      />
                      LCU API
                    </span>
                  )}
                </div>

                <div
                  style={{
                    fontSize: 12,
                    color: 'var(--text-2)',
                    marginTop: 4,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap'
                  }}
                >
                  {connected ? (
                    <>
                      <span>
                        Honor <strong>Poz. {account.honorLevel}</strong> ({account.honorCheckpoint}/3)
                      </span>
                      {account.challengeTitle && (
                        <span>
                          · <strong>„{account.challengeTitle}”</strong>
                        </span>
                      )}
                      {account.rankedSolo && account.rankedSolo !== 'Unranked' && (
                        <span>
                          · Solo: <strong style={{ color: '#7dd3fc' }}>{account.rankedSolo}</strong>
                        </span>
                      )}
                    </>
                  ) : (
                    <span>
                      Uruchom klienta League of Legends — profil, skórki i ikony wczytają się automatycznie.
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              {connected && (
                <div className="profile-stage-rank-pill" title="Aktualna ranga konta">
                  <RankEmblemSvg tier={displayRankTier} size={28} />
                  <div>
                    <div
                      style={{
                        fontSize: 10,
                        color: 'var(--text-3)',
                        fontWeight: 700,
                        textTransform: 'uppercase'
                      }}
                    >
                      Ranga
                    </div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-1)' }}>
                      {RANK_TIER_STYLES[displayRankTier]?.label || displayRankTier}
                    </div>
                  </div>
                </div>
              )}

              <button
                type="button"
                className="btn btn-xs"
                onClick={() => {
                  PROFILE_CACHE.champSkinsByKey.clear();
                  loadAccount(true);
                  if (studioTab === 'appearance') loadOwnedIcons(true);
                  if (studioTab === 'challenges') loadChallenges(true);
                }}
                disabled={loadingAcc}
              >
                <RefreshCw size={12} className={loadingAcc ? 'spin-ico' : ''} /> Odśwież
              </button>
              <button
                type="button"
                className="btn btn-xs"
                disabled={!connected || savingAction === 'restart'}
                onClick={handleRestartUx}
                title="Przeładowuje zawieszonego klienta LoL bez rozłączania gry"
              >
                <RotateCw size={12} /> Restart UX
              </button>
            </div>
          </div>

          {connected && (
            <div className="profile-wallet-grid">
              <div className="profile-stat-tile orb-be">
                <span className="profile-stat-lbl">Niebieska Esencja</span>
                <strong className="profile-stat-val" style={{ color: '#38bdf8' }}>
                  {Number(account.blueEssence || 0).toLocaleString('pl-PL')} BE
                </strong>
              </div>
              <div className="profile-stat-tile orb-rp">
                <span className="profile-stat-lbl">Riot Points</span>
                <strong className="profile-stat-val" style={{ color: '#fbbf24' }}>
                  {Number(account.rp || 0).toLocaleString('pl-PL')} RP
                </strong>
              </div>
              <div className="profile-stat-tile orb-oe">
                <span className="profile-stat-lbl">Pomarańczowa Es.</span>
                <strong className="profile-stat-val" style={{ color: '#fb923c' }}>
                  {Number(account.orangeEssence || 0).toLocaleString('pl-PL')} OE
                </strong>
              </div>
              <div className="profile-stat-tile">
                <span className="profile-stat-lbl">Wyzwania</span>
                <strong className="profile-stat-val">
                  {Number(account.challengePoints || 0).toLocaleString('pl-PL')} pkt
                </strong>
              </div>
              <div className="profile-stat-tile">
                <span className="profile-stat-lbl">Kolekcja</span>
                <strong className="profile-stat-val" style={{ fontSize: 12 }}>
                  {account.ownedChampionsCount} post. · {account.ownedSkinsCount} sk. ·{' '}
                  {account.ownedIconsCount} ik.
                </strong>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* STUDIO NAVIGATION PILLS (3 CLEAN MODULES — HEXTECH/MASTERY REMOVED) */}
      <div className="profile-studio-tabs">
        {[
          ['appearance', 'Wygląd (Skórki · Ikony · Ramka)', ImageIcon],
          ['presence', 'Status i Obecność', User],
          ['challenges', 'Tytuły i 3 Medaliony', Crown]
        ].map(([id, label, IconComp]) => (
          <button
            key={id}
            type="button"
            className={`profile-studio-tab ${studioTab === id ? 'active' : ''}`}
            onClick={() => setStudioTab(id)}
          >
            <IconComp size={13} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* MODULE 1: APPEARANCE */}
      {studioTab === 'appearance' && (
        <div className="settings-two-col">
          {/* LEFT: OWNED SPLASH-ART SKIN GALLERY */}
          <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap'
              }}
            >
              <div>
                <span className="section-title">
                  <ImageIcon size={14} color="var(--cyan)" /> Posiadane Skórki na Tło ({bgChamp?.name})
                </span>
                <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 2 }}>
                  Kliknij posiadaną skórkę, aby podejrzeć, lub 2× aby ustawić tło w kliencie LoL.
                </div>
              </div>
              <button
                type="button"
                className="btn btn-xs btn-cyan"
                disabled={!connected || !selectedSkin?.id || !selectedSkin?.owned || savingAction === 'bg'}
                onClick={() => handleApplyBg()}
              >
                <Check size={12} /> Ustaw w LoL
              </button>
            </div>

            <div className="bg-skin-visual-grid">
              {loadingSkins ? (
                <div style={{ fontSize: 12, color: 'var(--text-3)', gridColumn: '1 / -1' }}>
                  Wczytywanie skórek dla {bgChamp?.name}...
                </div>
              ) : (
                [...champSkins]
                  .sort((a, b) => Number(Boolean(b.owned)) - Number(Boolean(a.owned)))
                  .map((sk) => {
                    const isSel = Number(selectedSkin?.id) === Number(sk.id);
                    const isCurrent = Number(account?.backgroundSkinId) === Number(sk.id);
                    const isOwned = Boolean(sk.owned);
                    const thumbUrl = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${bgChamp?.id || 'Ahri'}_${sk.skinNum}.jpg`;
                    return (
                      <button
                        key={sk.id}
                        type="button"
                        disabled={!isOwned}
                        className={`bg-skin-visual-card ${isSel ? 'selected' : ''} ${isCurrent ? 'equipped' : ''} ${!isOwned ? 'locked-skin' : ''}`}
                        onClick={() => isOwned && setSelectedSkin(sk)}
                        onDoubleClick={() => connected && isOwned && handleApplyBg(sk.id)}
                        title={
                          isOwned
                            ? `${sk.name} — kliknij 2×, aby ustawić`
                            : `${sk.name} — skórka nieposiadana`
                        }
                      >
                        <img
                          src={thumbUrl}
                          alt={sk.name}
                          loading="lazy"
                          onError={(e) => {
                            if (e.currentTarget.dataset.fb) return;
                            e.currentTarget.dataset.fb = '1';
                            e.currentTarget.src = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${bgChamp?.id || 'Ahri'}_0.jpg`;
                          }}
                        />
                        <div className="bg-skin-visual-overlay">
                          <span className="bg-skin-visual-name">{sk.name}</span>
                          {isCurrent && <span className="bg-skin-eq-dot">✓</span>}
                          {!isOwned && <span className="bg-skin-lock-tag">Zablokowana</span>}
                        </div>
                      </button>
                    );
                  })
              )}
            </div>

            <div className="search-wrap">
              <Search size={13} className="search-icon" />
              <input
                className="search-input"
                style={{ height: 34, fontSize: 12 }}
                placeholder="Zmień bohatera (np. Ahri, Morgana, Jhin, Aurora)..."
                value={bgSearch}
                onChange={(e) => setBgSearch(e.target.value)}
              />
            </div>
            <div className="profile-bg-champ-grid">
              {filteredBgChamps.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`champ-tile ${c.id === bgChampId ? 'selected' : ''}`}
                  onClick={() => {
                    bgUserPickedRef.current = true;
                    setBgChampId(c.id);
                  }}
                >
                  <img src={c.icon} alt={c.name} loading="lazy" />
                  <span>{c.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* RIGHT: ALL OWNED + CLASSIC ICONS (CACHED + FAST PAGINATION) + PRESTIGE CREST */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span className="section-title">
                  <Sparkles size={14} color="var(--cyan)" /> Dostępne Ikony ({filteredIcons.length})
                </span>
                <span style={{ fontSize: 11, color: 'var(--text-3)' }}>
                  Pokazano {visibleIcons.length} z {filteredIcons.length}
                </span>
              </div>

              <div className="search-wrap">
                <Search size={13} className="search-icon" />
                <input
                  className="search-input"
                  style={{ height: 32, fontSize: 12 }}
                  placeholder="Szukaj ikony po nazwie lub numerze..."
                  value={iconSearch}
                  onChange={(e) => {
                    setIconSearch(e.target.value);
                    setIconVisibleLimit(64);
                  }}
                />
              </div>

              <div className="owned-icons-grid">
                {loadingIcons && ownedIcons.length === 0 ? (
                  <span style={{ fontSize: 12, color: 'var(--text-3)', gridColumn: '1 / -1' }}>
                    Wczytywanie dostępnych ikon z klienta LoL...
                  </span>
                ) : visibleIcons.length === 0 ? (
                  <span style={{ fontSize: 12, color: 'var(--text-3)', gridColumn: '1 / -1' }}>
                    {connected ? 'Brak pasujących ikon.' : 'Połącz klienta LoL, aby wczytać ikony.'}
                  </span>
                ) : (
                  visibleIcons.map((ic) => {
                    const isCur = Number(prof?.profileIconId) === Number(ic.id);
                    return (
                      <button
                        key={ic.id}
                        type="button"
                        className={`owned-icon-tile ${isCur ? 'active' : ''}`}
                        disabled={!connected || savingAction === 'icon'}
                        onClick={() => handleApplyIcon(ic.id)}
                        title={`${ic.title} (#${ic.id})`}
                      >
                        <img src={getProfileIconUrl(ic.id)} alt={ic.title} loading="lazy" decoding="async" />
                      </button>
                    );
                  })
                )}
              </div>

              {filteredIcons.length > visibleIcons.length && (
                <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-xs btn-cyan"
                    onClick={() => setIconVisibleLimit((prev) => prev + 80)}
                  >
                    Pokaż więcej (+{Math.min(80, filteredIcons.length - visibleIcons.length)})
                  </button>
                  {filteredIcons.length - visibleIcons.length > 80 && (
                    <button
                      type="button"
                      className="btn btn-xs"
                      onClick={() => setIconVisibleLimit(filteredIcons.length)}
                    >
                      Wszystkie ({filteredIcons.length})
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* PRESTIGE CREST RING PICKER */}
            <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span className="section-title">
                  <Frame size={14} color="var(--cyan)" /> Ramka Profilu (Regalia)
                </span>
                <button
                  type="button"
                  className="btn btn-xs btn-cyan"
                  disabled={!connected || savingAction === 'regalia'}
                  onClick={handleApplyRegalia}
                >
                  Zastosuj ramkę
                </button>
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {[
                  ['prestige', 'Ramka poziomu'],
                  ['ranked', 'Ramka rankingowa'],
                  ['none', 'Brak ramki']
                ].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={`pill-btn ${crestType === id ? 'active' : ''}`}
                    onClick={() => setCrestType(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {crestType === 'prestige' && (
                <div className="prestige-crest-grid">
                  {PRESTIGE_CREST_LEVELS.map((lv) => {
                    const active = Number(prestigeCrest) === lv.id;
                    const summLv = Number(prof?.summonerLevel || 1);
                    const maxUnlocked =
                      summLv >= 500
                        ? 21
                        : summLv >= 30
                        ? Math.min(20, 2 + Math.floor((summLv - 25) / 25))
                        : 1;
                    const unlocked = !connected || lv.id <= maxUnlocked;
                    return (
                      <button
                        key={lv.id}
                        type="button"
                        disabled={!unlocked}
                        className={`prestige-chip ${active ? 'active' : ''} ${!unlocked ? 'locked' : ''}`}
                        onClick={() => unlocked && setPrestigeCrest(lv.id)}
                        title={
                          unlocked
                            ? `Ramka poziomu: ${lv.label}`
                            : `Wymaga wyższego poziomu konta (Twój poziom: ${summLv})`
                        }
                      >
                        <span className="prestige-gem" style={{ background: lv.color }} />
                        <span>{lv.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODULE 2: PRESENCE & STATUS */}
      {studioTab === 'presence' && (
        <div className="settings-two-col">
          <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
            <span className="section-title">
              <User size={14} color="var(--cyan)" /> Podgląd karty znajomych
            </span>

            <div className="lol-hovercard-sim">
              <div
                className="lol-hc-banner"
                style={{ backgroundImage: `url(${currentHeroBg?.url || selectedSplashUrl})` }}
              >
                <div className="lol-hc-banner-scrim" />
                <div className="lol-hc-top">
                  <div className="lol-hc-ava-wrap">
                    <img src={getProfileIconUrl(prof?.profileIconId || 29)} alt="" />
                    <span className="lol-hc-status-dot" style={{ background: availMeta.dot }} />
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="lol-hc-name">{prof?.riotId || 'Gracz LoL'}</div>
                    <div className="lol-hc-status-text" style={{ color: availMeta.dot }}>
                      {availMeta.label} · {account?.challengeTitle || 'ARAM: Mayhem'}
                    </div>
                  </div>
                  <RankEmblemSvg tier={displayRankTier} size={36} />
                </div>
              </div>
              <div className="lol-hc-body">
                <div className="lol-hc-quote">
                  {statusDraft.trim() ? `„${statusDraft.trim()}”` : 'Brak własnego opisu statusu'}
                </div>
                <div className="lol-hc-meta">
                  <span>
                    Ranga:{' '}
                    <strong style={{ color: 'var(--text-1)' }}>
                      {account?.rankedSolo || 'Unranked'}
                    </strong>
                  </span>
                </div>
              </div>
            </div>

            <div>
              <div className="setting-group-label">Status dostępności</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {AVAILABILITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`pill-btn ${availDraft === opt.id ? 'active' : ''}`}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                    onClick={() => setAvailDraft(opt.id)}
                  >
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: opt.dot }} />
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="setting-group-label">Opis pod nickiem</div>
              <input
                type="text"
                className="search-input"
                style={{ paddingLeft: 12 }}
                placeholder="Wpisz własny opis statusu (maks. 120 znaków)..."
                value={statusDraft}
                maxLength={120}
                onChange={(e) => setStatusDraft(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {STATUS_PRESETS.map((pr) => (
                <button
                  key={pr.label}
                  type="button"
                  className="btn btn-xs"
                  disabled={!connected || savingAction === 'presence'}
                  onClick={() => {
                    setAvailDraft(pr.avail);
                    setStatusDraft(pr.msg);
                    handleSavePresence(pr.avail, pr.msg);
                  }}
                >
                  {pr.label}
                </button>
              ))}
            </div>
          </div>

          <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span className="section-title">
                <Award size={14} color="var(--cyan)" /> Statystyki Konta
              </span>
              <button
                type="button"
                className="btn btn-xs btn-cyan"
                disabled={!connected || savingAction === 'presence'}
                onClick={() => handleSavePresence()}
              >
                <Check size={12} /> Zapisz status
              </button>
            </div>

            <div className="profile-wallet-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div className="profile-stat-tile">
                <span className="profile-stat-lbl">Ranga Solo / Duo</span>
                <strong className="profile-stat-val" style={{ fontSize: 13 }}>
                  {account?.rankedSolo || 'Unranked'}
                </strong>
              </div>
              <div className="profile-stat-tile">
                <span className="profile-stat-lbl">Ranga Flex 5v5</span>
                <strong className="profile-stat-val" style={{ fontSize: 13 }}>
                  {account?.rankedFlex || 'Unranked'}
                </strong>
              </div>
              <div className="profile-stat-tile">
                <span className="profile-stat-lbl">Poziom Honoru</span>
                <strong className="profile-stat-val" style={{ fontSize: 13 }}>
                  Poziom {account?.honorLevel ?? 0} ({account?.honorCheckpoint ?? 0}/3)
                </strong>
              </div>
              <div className="profile-stat-tile">
                <span className="profile-stat-lbl">Punkty Wyzwań</span>
                <strong className="profile-stat-val" style={{ fontSize: 13 }}>
                  {Number(account?.challengePoints || 0).toLocaleString('pl-PL')} pkt
                </strong>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODULE 3: TITLES & 3 MEDALLIONS */}
      {studioTab === 'challenges' && (
        <div className="settings-two-col">
          <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span className="section-title">
                <Crown size={14} color="#fbbf24" /> Twoje Tytuły ({challengesCat?.titles?.length || 0})
              </span>
              <button
                type="button"
                className="btn btn-xs"
                disabled={!connected || savingAction === 'challenges'}
                onClick={() => {
                  setDraftTitleId('');
                  handleSaveChallenges('', null);
                }}
              >
                Usuń tytuł
              </button>
            </div>

            <div className="search-wrap">
              <Search size={13} className="search-icon" />
              <input
                className="search-input"
                style={{ height: 32, fontSize: 12 }}
                placeholder="Szukaj odblokowanego tytułu..."
                value={titleSearch}
                onChange={(e) => setTitleSearch(e.target.value)}
              />
            </div>

            <div className="studio-scroll-list">
              {loadingChallenges ? (
                <span style={{ fontSize: 12, color: 'var(--text-3)' }}>Wczytywanie tytułów...</span>
              ) : filteredTitles.length === 0 ? (
                <span style={{ fontSize: 12, color: 'var(--text-3)' }}>Brak pasujących tytułów.</span>
              ) : (
                filteredTitles.map((t) => {
                  const active = String(draftTitleId) === String(t.itemId);
                  return (
                    <button
                      key={t.itemId}
                      type="button"
                      className={`studio-list-row ${active ? 'active' : ''}`}
                      onClick={() => setDraftTitleId(t.itemId)}
                    >
                      <div style={{ textAlign: 'left', minWidth: 0 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 700 }}>{t.name}</div>
                        {t.description && (
                          <div style={{ fontSize: 10.5, color: 'var(--text-3)', marginTop: 1 }}>
                            {t.description}
                          </div>
                        )}
                      </div>
                      {active && <Check size={13} color="var(--cyan)" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap'
              }}
            >
              <span className="section-title">
                <Sparkles size={14} color="var(--cyan)" /> 3 Medaliony na Profilu
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-xs"
                  disabled={!connected || savingAction === 'challenges'}
                  onClick={() => {
                    setDraftTokenIds([]);
                    handleSaveChallenges(null, []);
                  }}
                >
                  Wyczyść 3
                </button>
                <button
                  type="button"
                  className="btn btn-xs btn-cyan"
                  disabled={!connected || savingAction === 'challenges'}
                  onClick={() => handleSaveChallenges()}
                >
                  Zapisz w LoL
                </button>
              </div>
            </div>

            <div className="medallion-slots-row">
              {[0, 1, 2].map((idx) => {
                const tid = draftTokenIds[idx];
                const tk = tid ? (challengesCat?.tokens || []).find((x) => x.id === tid) : null;
                const col = tk ? CHALLENGE_TIER_COLORS[tk.level] || '#38bdf8' : null;
                return (
                  <button
                    key={idx}
                    type="button"
                    className={`medallion-slot ${tid ? 'filled' : ''}`}
                    style={
                      col
                        ? {
                            borderColor: col,
                            boxShadow: `0 0 18px color-mix(in srgb, ${col} 35%, transparent)`
                          }
                        : undefined
                    }
                    onClick={() => tid && toggleDraftToken(tid)}
                    title={tk ? `${tk.name} (${tk.level}) — kliknij, aby zdjąć` : `Wolny slot #${idx + 1}`}
                  >
                    {tid ? (
                      <>
                        <span className="medallion-tier-dot" style={{ background: col || '#38bdf8' }} />
                        <span className="medallion-name">{tk ? tk.name : `#${tid}`}</span>
                        <X size={11} className="medallion-rm" />
                      </>
                    ) : (
                      <span className="medallion-empty">Slot {idx + 1}</span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="search-wrap">
              <Search size={13} className="search-icon" />
              <input
                className="search-input"
                style={{ height: 32, fontSize: 12 }}
                placeholder="Szukaj odznaki (np. ARAM, Penta, Master)..."
                value={tokenSearch}
                onChange={(e) => setTokenSearch(e.target.value)}
              />
            </div>

            <div className="studio-scroll-list">
              {loadingChallenges ? (
                <span style={{ fontSize: 12, color: 'var(--text-3)' }}>Wczytywanie odznak...</span>
              ) : filteredTokens.length === 0 ? (
                <span style={{ fontSize: 12, color: 'var(--text-3)' }}>Brak pasujących odznak.</span>
              ) : (
                filteredTokens.map((tk) => {
                  const active = draftTokenIds.includes(tk.id);
                  const tierColor = CHALLENGE_TIER_COLORS[tk.level] || 'var(--text-3)';
                  return (
                    <button
                      key={tk.id}
                      type="button"
                      className={`studio-list-row ${active ? 'active' : ''}`}
                      onClick={() => toggleDraftToken(tk.id)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <span
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            background: tierColor,
                            flexShrink: 0
                          }}
                        />
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 600,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          {tk.name}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
                        <span style={{ fontSize: 10, fontWeight: 700, color: tierColor }}>{tk.level}</span>
                        {active && <Check size={13} color="var(--cyan)" />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default React.memo(ProfileAndRunesTab);
