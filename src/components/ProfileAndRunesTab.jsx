import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  RefreshCw,
  ShieldCheck,
  Award,
  Sparkles,
  Image as ImageIcon,
  User,
  Search,
  Package,
  RotateCw,
  Crown,
  Trash2,
  Check,
  Layers,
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

const HOVERCARD_TIERS = [
  { id: 'KEEP', label: 'Bez zmian', c1: '#64748b', c2: '#334155', gem: '#cbd5e1' },
  { id: 'CHALLENGER', label: 'Pretendent', c1: '#38bdf8', c2: '#f59e0b', gem: '#fef08a' },
  { id: 'GRANDMASTER', label: 'Arcymistrz', c1: '#f43f5e', c2: '#991b1b', gem: '#fda4af' },
  { id: 'MASTER', label: 'Mistrz', c1: '#c084fc', c2: '#6b21a8', gem: '#f3e8ff' },
  { id: 'DIAMOND', label: 'Diament', c1: '#60a5fa', c2: '#1d4ed8', gem: '#dbeafe' },
  { id: 'EMERALD', label: 'Szmaragd', c1: '#34d399', c2: '#047857', gem: '#d1fae5' },
  { id: 'PLATINUM', label: 'Platyna', c1: '#2dd4bf', c2: '#0f766e', gem: '#ccfbf1' },
  { id: 'GOLD', label: 'Złoto', c1: '#fbbf24', c2: '#b45309', gem: '#fef3c7' },
  { id: 'SILVER', label: 'Srebro', c1: '#cbd5e1', c2: '#475569', gem: '#f8fafc' },
  { id: 'BRONZE', label: 'Brąz', c1: '#d97706', c2: '#78350f', gem: '#fde68a' },
  { id: 'IRON', label: 'Żelazo', c1: '#71717a', c2: '#27272a', gem: '#d4d4d8' },
  { id: 'UNRANKED', label: 'Unranked', c1: '#475569', c2: '#1e293b', gem: '#94a3b8' }
];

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

function RankEmblemSvg({ tier = 'CHALLENGER', size = 28 }) {
  const meta =
    HOVERCARD_TIERS.find((t) => t.id === String(tier || '').toUpperCase()) || HOVERCARD_TIERS[0];
  const gid = `re_${meta.id}_${size}`;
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

export default function ProfileAndRunesTab({
  champion,
  leagueConnected,
  onToast
}) {
  const [studioTab, setStudioTab] = useState('appearance'); // 'appearance' | 'presence' | 'challenges' | 'loot'
  const [account, setAccount] = useState(null);
  const [loadingAcc, setLoadingAcc] = useState(false);
  const [savingAction, setSavingAction] = useState('');

  // Module 1: Appearance (Visual Splash Skin Gallery + Owned Icons + Regalia Border)
  const [bgSearch, setBgSearch] = useState('');
  const [bgChampId, setBgChampId] = useState(champion?.id || 'Ahri');
  const [champSkins, setChampSkins] = useState([]);
  const [loadingSkins, setLoadingSkins] = useState(false);
  const [selectedSkin, setSelectedSkin] = useState(null);
  const [ownedIcons, setOwnedIcons] = useState([]);
  const [loadingIcons, setLoadingIcons] = useState(false);
  const [iconSearch, setIconSearch] = useState('');
  const [iconIdDraft, setIconIdDraft] = useState('29');
  const [crestType, setCrestType] = useState('prestige');
  const [prestigeCrest, setPrestigeCrest] = useState(1);

  // Module 2: Presence & Hovercard Studio
  const [availDraft, setAvailDraft] = useState('chat');
  const [statusDraft, setStatusDraft] = useState('');
  const [hoverTier, setHoverTier] = useState('KEEP');
  const [hoverDiv, setHoverDiv] = useState('I');
  const [hoverQueue, setHoverQueue] = useState('RANKED_SOLO_5x5');

  // Module 3: Titles & Challenge Tokens
  const [challengesCat, setChallengesCat] = useState(null);
  const [loadingChallenges, setLoadingChallenges] = useState(false);
  const [titleSearch, setTitleSearch] = useState('');
  const [tokenSearch, setTokenSearch] = useState('');
  const [draftTitleId, setDraftTitleId] = useState('');
  const [draftTokenIds, setDraftTokenIds] = useState([]);
  const [draftBanner, setDraftBanner] = useState('');

  // Module 4: Hextech Loot Manager
  const [lootData, setLootData] = useState(null);
  const [loadingLoot, setLoadingLoot] = useState(false);
  const [lootSubTab, setLootSubTab] = useState('champs');
  const [confirmBulkDisenchant, setConfirmBulkDisenchant] = useState(false);
  const bgUserPickedRef = useRef(false);
  const disenchantBusyRef = useRef(false);

  const loadAccount = useCallback(async () => {
    if (!rustBridge.isDesktop) return;
    setLoadingAcc(true);
    try {
      const res = await rustBridge.getRiotAccountDetails();
      setAccount(res);
      if (res?.connected) {
        setAvailDraft(res.availability || 'chat');
        setStatusDraft(res.statusMessage || '');
        if (res.profile?.profileIconId) {
          setIconIdDraft(String(res.profile.profileIconId));
        }
        if (res.regaliaCrestType) setCrestType(res.regaliaCrestType);
        if (res.regaliaPrestigeCrest) setPrestigeCrest(Number(res.regaliaPrestigeCrest) || 1);
        if (res.selectedTitleId !== undefined) setDraftTitleId(String(res.selectedTitleId || ''));
        if (Array.isArray(res.selectedChallengeIds)) setDraftTokenIds(res.selectedChallengeIds);
        if (res.bannerAccent !== undefined) setDraftBanner(String(res.bannerAccent || ''));
        if (res.backgroundSkinId >= 1000 && !bgUserPickedRef.current) {
          const parsed = resolveSplashFromSkinId(res.backgroundSkinId);
          if (parsed?.champ?.id) {
            setBgChampId(parsed.champ.id);
          }
        }
      }
    } finally {
      setLoadingAcc(false);
    }
  }, []);

  const loadOwnedIcons = useCallback(async () => {
    if (!rustBridge.isDesktop) return;
    setLoadingIcons(true);
    try {
      const list = await rustBridge.getOwnedIcons();
      setOwnedIcons(Array.isArray(list) ? list : []);
    } finally {
      setLoadingIcons(false);
    }
  }, []);

  const loadChallenges = useCallback(async () => {
    if (!rustBridge.isDesktop) return;
    setLoadingChallenges(true);
    try {
      const cat = await rustBridge.getChallengesCatalog();
      setChallengesCat(cat);
      if (cat?.ok) {
        setDraftTitleId(String(cat.selectedTitleId || ''));
        setDraftTokenIds(Array.isArray(cat.selectedChallengeIds) ? cat.selectedChallengeIds : []);
        setDraftBanner(String(cat.bannerAccent || ''));
      }
    } finally {
      setLoadingChallenges(false);
    }
  }, []);

  const loadLoot = useCallback(async () => {
    if (!rustBridge.isDesktop) return;
    setLoadingLoot(true);
    try {
      const inv = await rustBridge.getLootInventory();
      setLootData(inv);
    } finally {
      setLoadingLoot(false);
    }
  }, []);

  useEffect(() => {
    loadAccount();
  }, [leagueConnected, loadAccount]);

  useEffect(() => {
    if (!account?.connected) return;
    if (studioTab === 'appearance' && ownedIcons.length === 0 && !loadingIcons) {
      loadOwnedIcons();
    } else if (studioTab === 'challenges' && !challengesCat && !loadingChallenges) {
      loadChallenges();
    } else if (studioTab === 'loot' && !lootData && !loadingLoot) {
      loadLoot();
    }
  }, [
    studioTab,
    account?.connected,
    ownedIcons.length,
    loadingIcons,
    loadOwnedIcons,
    challengesCat,
    loadingChallenges,
    loadChallenges,
    lootData,
    loadingLoot,
    loadLoot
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
    setLoadingSkins(true);
    rustBridge
      .getChampionBgSkins(key)
      .then((list) => {
        if (!alive) return;
        if (Array.isArray(list) && list.length > 0) {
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
    if (!q) return list.slice(0, 48);
    return list
      .filter((ic) => String(ic.id).includes(q) || (ic.title || '').toLowerCase().includes(q))
      .slice(0, 48);
  }, [ownedIcons, iconSearch]);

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
      .filter(
        (t) => t.name.toLowerCase().includes(q) || t.level.toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [challengesCat, tokenSearch]);

  const handleApplyBg = async (explicitSkinId = null) => {
    const sid = Number(explicitSkinId ?? selectedSkin?.id ?? 0);
    if (!sid) return;
    setSavingAction('bg');
    try {
      const res = await rustBridge.setProfileBackground(sid);
      onToast && onToast(res?.message || 'Zmieniono tło profilu');
      if (res?.ok) loadAccount();
    } finally {
      setSavingAction('');
    }
  };

  const handleApplyIcon = async (explicitId = null) => {
    const idNum = Number(explicitId != null ? explicitId : iconIdDraft);
    if (!Number.isFinite(idNum) || idNum < 0) return;
    setSavingAction('icon');
    try {
      const res = await rustBridge.setProfileIcon(idNum);
      onToast && onToast(res?.message || 'Zmieniono ikonę');
      if (res?.ok) {
        setIconIdDraft(String(idNum));
        loadAccount();
      }
    } finally {
      setSavingAction('');
    }
  };

  const handleApplyRegalia = async () => {
    setSavingAction('regalia');
    try {
      const res = await rustBridge.updateRegalia(crestType, prestigeCrest);
      onToast && onToast(res?.message || 'Zaktualizowano ramkę profilu');
      if (res?.ok) loadAccount();
    } finally {
      setSavingAction('');
    }
  };

  const handleSavePresence = async (overrideAvail = null, overrideMsg = null) => {
    const av = overrideAvail ?? availDraft;
    const msg = overrideMsg ?? statusDraft;
    setSavingAction('presence');
    try {
      const res = await rustBridge.updatePresenceStudio(av, msg, hoverTier, hoverDiv, hoverQueue);
      onToast && onToast(res?.message || 'Zapisano kartę obecności');
      if (res?.ok) loadAccount();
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
        loadAccount();
        loadChallenges();
      }
    } finally {
      setSavingAction('');
    }
  };

  const handleDisenchant = async (targetLootId = null, onlyDuplicates = true) => {
    if (disenchantBusyRef.current) return;
    disenchantBusyRef.current = true;
    setSavingAction('loot');
    setConfirmBulkDisenchant(false);
    try {
      const res = await rustBridge.disenchantChampionShards(targetLootId, onlyDuplicates);
      onToast && onToast(res?.message || 'Rozłożono odłamki');
      if (res?.ok) {
        await Promise.all([loadLoot(), loadAccount()]);
      }
    } finally {
      disenchantBusyRef.current = false;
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

  // Live Hero Stage splash crossfades instantly when user browses skins!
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

  const displayRankTier =
    hoverTier !== 'KEEP' ? hoverTier : account?.hovercardTier || 'CHALLENGER';
  const availMeta =
    AVAILABILITY_OPTIONS.find((a) => a.id === availDraft) || AVAILABILITY_OPTIONS[0];

  const top3Mastery = (account?.topMastery || []).slice(0, 3);
  const restMastery = (account?.topMastery || []).slice(3);
  // Esports podium order: [#2 Left, #1 Center Elevated, #3 Right]
  const podiumSlots = [
    top3Mastery[1] ? { rank: 2, entry: top3Mastery[1], medal: 'silver' } : null,
    top3Mastery[0] ? { rank: 1, entry: top3Mastery[0], medal: 'gold' } : null,
    top3Mastery[2] ? { rank: 3, entry: top3Mastery[2], medal: 'bronze' } : null
  ].filter(Boolean);

  return (
    <div className="tab-view-enter" style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
      {/* ===================================================================
          LIVE 1:1 INTERACTIVE LOL CLIENT PROFILE STAGE (JUST LIKE GRA LOBBY!)
          =================================================================== */}
      <div className="card-surface profile-live-stage">
        <div
          className="profile-hero-splash"
          style={{ backgroundImage: `url(${liveStageSplashUrl})` }}
        />
        <div className="profile-hero-scrim" />

        <div className="profile-hero-body">
          <div className="profile-stage-top">
            <div className="profile-stage-identity">
              {/* LIVE PRESTIGE CREST RING AROUND SUMMONER ICON */}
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
                <span className="profile-stage-dot" style={{ background: connected ? availMeta.dot : '#64748b' }} />
                {connected && <span className="profile-lv-pill">{prof.summonerLevel}</span>}
              </div>

              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="profile-stage-name">
                    {connected ? prof.riotId : 'Oczekiwanie na klienta LoL'}
                  </span>
                  <span className="party-region-pill">
                    {connected ? (prof.region || 'EUNE').toUpperCase() : 'OFFLINE'}
                  </span>
                  {connected && (
                    <span className="updater-new-pill">
                      <ShieldCheck size={11} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 3 }} />
                      LCU API
                    </span>
                  )}
                </div>

                <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 4, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {connected ? (
                    <>
                      <span>Honor <strong>Poz. {account.honorLevel}</strong> ({account.honorCheckpoint}/3)</span>
                      {account.challengeTitle && <span>· <strong>„{account.challengeTitle}”</strong></span>}
                      {account.rankedSolo && account.rankedSolo !== 'Unranked' && (
                        <span>· Solo: <strong style={{ color: '#7dd3fc' }}>{account.rankedSolo}</strong></span>
                      )}
                    </>
                  ) : (
                    <span>Uruchom klienta League of Legends — profil, skórki, ikony i Warsztat wczytają się automatycznie.</span>
                  )}
                </div>
              </div>
            </div>

            {/* RIGHT STAGE: LIVE RANK SHIELD + ACTION BUTTONS */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              {connected && (
                <div className="profile-stage-rank-pill" title="Aktualna ranga wyświetlana na karcie znajomych">
                  <RankEmblemSvg tier={displayRankTier} size={28} />
                  <div>
                    <div style={{ fontSize: 10, color: 'var(--text-3)', fontWeight: 700, textTransform: 'uppercase' }}>
                      Karta rangi
                    </div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-1)' }}>
                      {HOVERCARD_TIERS.find((t) => t.id === displayRankTier)?.label || displayRankTier}
                    </div>
                  </div>
                </div>
              )}

              <button
                type="button"
                className="btn btn-xs"
                onClick={() => {
                  loadAccount();
                  if (studioTab === 'appearance') loadOwnedIcons();
                  if (studioTab === 'challenges') loadChallenges();
                  if (studioTab === 'loot') loadLoot();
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

          {/* GLOWING ESSENCE & COLLECTION ORBS STRIP */}
          {connected && (
            <div className="profile-wallet-grid six-cols">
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
                  {account.ownedChampionsCount} post. · {account.ownedSkinsCount} sk. · {account.ownedIconsCount} ik.
                </strong>
              </div>
              <div className="profile-stat-tile">
                <span className="profile-stat-lbl">Warsztat</span>
                <strong className="profile-stat-val" style={{ fontSize: 12 }}>
                  {account.chests} skrz. · {account.keys} kl. · {account.champShards} odł.
                </strong>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* STUDIO NAVIGATION PILLS */}
      <div className="profile-studio-tabs">
        {[
          ['appearance', 'Wygląd (Posiadane Skórki · Ikony · Ramka)', ImageIcon],
          ['presence', 'Status i Obecność (LCU)', User],
          ['challenges', 'Tytuły i 3 Medaliony', Crown],
          ['loot', 'Warsztat Hextech i Podium Maestrii', Package]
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

      {/* ===================================================================
          MODULE 1: VISUAL SPLASH-ART SKIN GALLERY + OWNED ICONS + CREST RING
          =================================================================== */}
      {studioTab === 'appearance' && (
        <div className="settings-two-col">
          {/* LEFT: REAL VISUAL SPLASH-ART SKIN GALLERY */}
          <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div>
                <span className="section-title">
                  <ImageIcon size={14} color="var(--cyan)" /> Posiadane Skórki na Tło ({bgChamp?.name})
                </span>
                <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 2 }}>
                  Zgodnie z Riot ToS jako tło profilu możesz ustawić wyłącznie posiadane skórki.
                </div>
              </div>
              <button
                type="button"
                className="btn btn-xs btn-cyan"
                disabled={!connected || !selectedSkin?.id || !selectedSkin?.owned || savingAction === 'bg'}
                onClick={() => handleApplyBg()}
              >
                <Check size={12} /> Ustaw w kliencie LoL
              </button>
            </div>

            {/* VISUAL 16:9 SPLASH ART CARDS GRID (OWNED-ONLY APPLY PER RIOT TOS) */}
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
                          ? `${sk.name} — kliknij, aby podejrzeć · kliknij 2×, aby ustawić`
                          : `${sk.name} — nieposiadana (zablokowane zgodnie z Riot ToS)`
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

            {/* CHAMPION SEARCH + VISUAL PORTRAIT STRIP */}
            <div className="search-wrap">
              <Search size={13} className="search-icon" />
              <input
                className="search-input"
                style={{ height: 34, fontSize: 12 }}
                placeholder="Zmień bohatera w galerii (np. Ahri, Morgana, Jhin, Aurora)..."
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

          {/* RIGHT: OWNED ICONS WALL + COLOR-CODED PRESTIGE CREST RING PICKER */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span className="section-title">
                  <Sparkles size={14} color="var(--cyan)" /> Twoje Posiadane Ikony ({ownedIcons.length})
                </span>
                <span style={{ fontSize: 11, color: 'var(--text-3)' }}>Kliknij ikonę, aby ustawić</span>
              </div>

              <div className="search-wrap">
                <Search size={13} className="search-icon" />
                <input
                  className="search-input"
                  style={{ height: 32, fontSize: 12 }}
                  placeholder="Szukaj posiadanej ikony po nazwie lub numerze..."
                  value={iconSearch}
                  onChange={(e) => setIconSearch(e.target.value)}
                />
              </div>

              <div className="owned-icons-grid">
                {loadingIcons ? (
                  <span style={{ fontSize: 12, color: 'var(--text-3)', gridColumn: '1 / -1' }}>
                    Wczytywanie posiadanych ikon z LCU...
                  </span>
                ) : filteredIcons.length === 0 ? (
                  <span style={{ fontSize: 12, color: 'var(--text-3)', gridColumn: '1 / -1' }}>
                    {connected ? 'Brak pasujących ikon.' : 'Połącz klienta LoL, aby wczytać swoje ikony.'}
                  </span>
                ) : (
                  filteredIcons.map((ic) => {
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
                        <img src={getProfileIconUrl(ic.id)} alt={ic.title} loading="lazy" />
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* COLOR-CODED VISUAL PRESTIGE CREST RING PICKER */}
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

      {/* ===================================================================
          MODULE 2: INTERACTIVE 1:1 HOVERCARD SIMULATOR + SVG RANK SHIELDS
          =================================================================== */}
      {studioTab === 'presence' && (
        <div className="settings-two-col">
          {/* LEFT: LIVE 1:1 FRIEND-LIST HOVERCARD SIMULATOR + STATUS CONTROLS */}
          <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
            <span className="section-title">
              <User size={14} color="var(--cyan)" /> Podgląd 1:1 karty znajomych (Hovercard)
            </span>

            {/* REALISTIC INTERACTIVE LOL FRIEND HOVERCARD */}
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
                    <div className="lol-hc-name">{prof?.riotId || 'burzyn#xdd'}</div>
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
                    Ranga na liście:{' '}
                    <strong style={{ color: '#e0f2fe' }}>
                      {hoverTier === 'KEEP'
                        ? account?.hovercardTier || 'Domyślna'
                        : hoverTier === 'UNRANKED'
                        ? 'Unranked'
                        : `${HOVERCARD_TIERS.find((t) => t.id === hoverTier)?.label || hoverTier}${
                            ['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(hoverTier) ? '' : ` ${hoverDiv}`
                          }`}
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

          {/* RIGHT: RIOT-TOS-COMPLIANT REAL RANKED & PRESENCE SUMMARY (ZERO FAKE RANK SPOOFING!) */}
          <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span className="section-title">
                <Award size={14} color="var(--cyan)" /> Zapisz Status w Kliencie LoL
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

            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: 'rgba(16, 185, 129, 0.08)',
                border: '1px solid rgba(16, 185, 129, 0.24)',
                fontSize: 11.5,
                color: 'var(--text-2)',
                lineHeight: 1.5
              }}
            >
              <strong style={{ color: '#34d399' }}>Zgodność z Riot Games ToS:</strong>{' '}
              ChaosHub pozwala edytować wyłącznie Twój realny status dostępności i opis pod nickiem. Podszywanie się pod nieposiadaną rangę zostało usunięte, aby aplikacja była gotowa do rejestracji w Riot Developer Portal.
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
          MODULE 3: VISUAL 3-MEDALLION CHALLENGE SHOWCASE + TITLES
          =================================================================== */}
      {studioTab === 'challenges' && (
        <div className="settings-two-col">
          {/* LEFT: UNLOCKED TITLES */}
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
                <span style={{ fontSize: 12, color: 'var(--text-3)' }}>Wczytywanie tytułów z LCU...</span>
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

          {/* RIGHT: 3 BIG GLOWING MEDALLION SLOTS + EARNED TOKENS */}
          <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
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

            {/* 3 VISUAL CIRCULAR MEDALLION SLOTS */}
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
                    style={col ? { borderColor: col, boxShadow: `0 0 18px color-mix(in srgb, ${col} 35%, transparent)` } : undefined}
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
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: tierColor, flexShrink: 0 }} />
                        <span style={{ fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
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

      {/* ===================================================================
          MODULE 4: ESPORTS TOP-3 MASTERY PODIUM + VISUAL HEXTECH VAULT
          =================================================================== */}
      {studioTab === 'loot' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
          {/* ESPORTS TOP-3 MASTERY PODIUM (SAME SPATIAL MAGIC AS GRA LOBBY!) */}
          {connected && podiumSlots.length > 0 && (
            <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <span className="section-title">
                <Crown size={14} color="#fbbf24" /> Podium Maestrii Bohaterów
              </span>

              <div className="mastery-podium-stage">
                {podiumSlots.map(({ rank, entry, medal }) => {
                  const ch = getChampionByKey(entry.championKey);
                  if (!ch) return null;
                  const splash = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${ch.id}_0.jpg`;
                  return (
                    <div key={entry.championKey} className={`mastery-podium-card medal-${medal}`}>
                      <div className="podium-splash" style={{ backgroundImage: `url(${splash})` }} />
                      <div className="podium-scrim" />
                      <div className="podium-content">
                        <span className={`podium-rank-badge medal-${medal}`}>#{rank}</span>
                        <img src={ch.icon} alt={ch.name} className="podium-ava" />
                        <div className="podium-champ-name">{ch.name}</div>
                        <div className="podium-pts">
                          Poz. <strong>{entry.championLevel}</strong> ·{' '}
                          {Number(entry.championPoints || 0).toLocaleString('pl-PL')} pkt
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {restMastery.length > 0 && (
                <div className="mastery-studio-grid">
                  {restMastery.map((m, idx) => {
                    const ch = getChampionByKey(m.championKey);
                    if (!ch) return null;
                    return (
                      <div key={m.championKey} className="mastery-studio-tile">
                        <span className="mastery-rank-num">#{idx + 4}</span>
                        <img src={ch.icon} alt={ch.name} />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: 12.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {ch.name}
                          </div>
                          <div style={{ fontSize: 10.5, color: 'var(--text-3)' }}>
                            Poz. <strong style={{ color: '#fbbf24' }}>{m.championLevel}</strong> ·{' '}
                            {Number(m.championPoints || 0).toLocaleString('pl-PL')} pkt
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* VISUAL HEXTECH VAULT */}
          <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <span className="section-title">
                  <Package size={14} color="var(--cyan)" /> Warsztat Hextech
                </span>
                {lootData?.ok && (
                  <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 2 }}>
                    Odłamki postaci: <strong>{lootData.championShards.length}</strong> (
                    <strong style={{ color: '#38bdf8' }}>
                      +{Number(lootData.totalChampBe || 0).toLocaleString('pl-PL')} BE
                    </strong>
                    ) · Skórki: <strong>{lootData.skinShards.length}</strong> (
                    <strong style={{ color: '#fb923c' }}>
                      +{Number(lootData.totalSkinOe || 0).toLocaleString('pl-PL')} OE
                    </strong>
                    )
                  </div>
                )}
              </div>

              {lootData?.duplicateChampCount > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {confirmBulkDisenchant ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-xs btn-cyan"
                        disabled={savingAction === 'loot'}
                        onClick={() => handleDisenchant(null, true)}
                      >
                        Potwierdź: Rozłóż {lootData.duplicateChampCount} szt. (+
                        {Number(lootData.duplicateChampBe || 0).toLocaleString('pl-PL')} BE)
                      </button>
                      <button
                        type="button"
                        className="btn btn-xs"
                        onClick={() => setConfirmBulkDisenchant(false)}
                      >
                        Anuluj
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-xs btn-cyan"
                      disabled={!connected || savingAction === 'loot'}
                      onClick={() => setConfirmBulkDisenchant(true)}
                    >
                      <Trash2 size={12} /> Rozłóż duplikaty bohaterów (+
                      {Number(lootData.duplicateChampBe || 0).toLocaleString('pl-PL')} BE)
                    </button>
                  )}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {[
                ['champs', `Odłamki bohaterów (${lootData?.championShards?.length || 0})`],
                ['skins', `Odłamki skórek (${lootData?.skinShards?.length || 0})`],
                ['materials', `Skrzynki i materiały (${lootData?.materials?.length || 0})`]
              ].map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  className={`pill-btn ${lootSubTab === id ? 'active' : ''}`}
                  onClick={() => setLootSubTab(id)}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {loadingLoot ? (
              <div style={{ fontSize: 12, color: 'var(--text-3)' }}>Wczytywanie Warsztatu Hextech...</div>
            ) : !lootData?.ok ? (
              <div style={{ fontSize: 12, color: 'var(--text-3)' }}>
                Połącz klienta LoL, aby zobaczyć swój ekwipunek Hextech.
              </div>
            ) : (
              <div className="loot-cards-grid">
                {(lootSubTab === 'champs'
                  ? lootData.championShards
                  : lootSubTab === 'skins'
                  ? lootData.skinShards
                  : lootData.materials
                ).map((item) => {
                  const ch = item.championKey ? getChampionByKey(item.championKey) : null;
                  return (
                    <div key={item.lootId} className="loot-item-card">
                      {ch && <img src={ch.icon} alt="" className="loot-champ-ico" />}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 12, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {item.name} {item.count > 1 ? `×${item.count}` : ''}
                        </div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-3)', display: 'flex', gap: 6, alignItems: 'center' }}>
                          {item.disenchantValue > 0 && (
                            <span style={{ color: item.category === 'CHAMPION' ? '#38bdf8' : '#fb923c', fontWeight: 600 }}>
                              +{item.disenchantValue * item.count} {item.disenchantCurrency}
                            </span>
                          )}
                          {item.isOwnedChamp && (
                            <span style={{ color: '#34d399', fontWeight: 600 }}>Duplikat</span>
                          )}
                        </div>
                      </div>
                      {lootSubTab === 'champs' && (
                        <button
                          type="button"
                          className="btn btn-xs"
                          disabled={savingAction === 'loot'}
                          onClick={() => handleDisenchant(item.lootId, false)}
                          title={`Rozłóż na +${item.disenchantValue * item.count} BE`}
                        >
                          Rozłóż
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
