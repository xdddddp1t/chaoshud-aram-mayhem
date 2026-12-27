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
  Frame
} from 'lucide-react';
import { rustBridge } from '../bridge';
import { ALL_CHAMPIONS, getChampionByKey } from '../engine/recommender';
import { getProfileIconUrl } from '../utils/ddragon';

const AVAILABILITY_OPTIONS = [
  { id: 'chat', label: 'Online', dot: '#34d399' },
  { id: 'dnd', label: 'Zajęty', dot: '#38bdf8' },
  { id: 'away', label: 'Zaraz wracam', dot: '#fbbf24' },
  { id: 'mobile', label: 'Mobile', dot: '#a1a1aa' },
  { id: 'offline', label: 'Offline', dot: '#52525b' }
];

const STATUS_PRESETS = [
  { label: 'ARAM: Mayhem', avail: 'chat', msg: 'Gram ARAM: Mayhem' },
  { label: 'Szukam ekipy', avail: 'chat', msg: 'Szukam ludzi na ARAM Mayhem — pisz!' },
  { label: 'Niewidoczny', avail: 'offline', msg: '' },
  { label: 'Wyczyść opis', avail: 'chat', msg: '' }
];

const HOVERCARD_TIERS = [
  { id: 'KEEP', label: 'Bez zmian' },
  { id: 'CHALLENGER', label: 'Pretendent' },
  { id: 'GRANDMASTER', label: 'Arcymistrz' },
  { id: 'MASTER', label: 'Mistrz' },
  { id: 'DIAMOND', label: 'Diament' },
  { id: 'EMERALD', label: 'Szmaragd' },
  { id: 'PLATINUM', label: 'Platyna' },
  { id: 'GOLD', label: 'Złoto' },
  { id: 'SILVER', label: 'Srebro' },
  { id: 'BRONZE', label: 'Brąz' },
  { id: 'IRON', label: 'Żelazo' },
  { id: 'UNRANKED', label: 'Unranked' }
];

const PRESTIGE_CREST_LEVELS = [
  { id: 1, label: 'Poz. 1' },
  { id: 2, label: 'Poz. 30' },
  { id: 3, label: 'Poz. 50' },
  { id: 4, label: 'Poz. 75' },
  { id: 5, label: 'Poz. 100' },
  { id: 6, label: 'Poz. 125' },
  { id: 7, label: 'Poz. 150' },
  { id: 8, label: 'Poz. 175' },
  { id: 9, label: 'Poz. 200' },
  { id: 10, label: 'Poz. 225' },
  { id: 11, label: 'Poz. 250' },
  { id: 12, label: 'Poz. 275' },
  { id: 13, label: 'Poz. 300' },
  { id: 14, label: 'Poz. 325' },
  { id: 15, label: 'Poz. 350' },
  { id: 16, label: 'Poz. 375' },
  { id: 17, label: 'Poz. 400' },
  { id: 18, label: 'Poz. 425' },
  { id: 19, label: 'Poz. 450' },
  { id: 20, label: 'Poz. 475' },
  { id: 21, label: 'Poz. 500+' }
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

  // Module 1: Appearance (Skins Gallery + Owned Icons + Regalia Border)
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
  const [lootSubTab, setLootSubTab] = useState('champs'); // 'champs' | 'skins' | 'materials'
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

  // Lazy-load secondary LCU catalogs on tab switch so initial render is instantaneous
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

  // Fetch ALL real localized skins from LCU whenever bgChamp changes
  useEffect(() => {
    let alive = true;
    const key = Number(bgChamp?.key || 0);
    if (!rustBridge.isDesktop || !account?.connected || key <= 0) {
      setChampSkins([
        {
          id: key * 1000,
          skinNum: 0,
          name: `${bgChamp?.name || 'Klasyczny'} (Klasyczny)`,
          owned: true,
          isBase: true,
          rarity: 'NoRarity'
        }
      ]);
      setSelectedSkin({
        id: key * 1000,
        skinNum: 0,
        name: `${bgChamp?.name || 'Klasyczny'} (Klasyczny)`,
        owned: true,
        isBase: true
      });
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
    if (!q) return ALL_CHAMPIONS.slice(0, 20);
    return ALL_CHAMPIONS.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 20);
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

  const handleApplyBg = async () => {
    const sid = Number(selectedSkin?.id || 0);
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
  const bgSplashUrl = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${bgChamp?.id || 'Ahri'}_${previewSkinNum}.jpg`;

  return (
    <div className="tab-view-enter" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* CINEMATIC LCU PROFILE HERO BANNER WITH YOUR REAL EQUIPPED SPLASH ART */}
      <div className="card-surface profile-studio-hero">
        {currentHeroBg && (
          <div
            className="profile-hero-splash"
            style={{ backgroundImage: `url(${currentHeroBg.url})` }}
          />
        )}
        <div className="profile-hero-scrim" />

        <div className="profile-hero-body">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div style={{ position: 'relative', flexShrink: 0 }}>
                <img
                  src={getProfileIconUrl(prof?.profileIconId || 29)}
                  alt=""
                  style={{
                    width: 60,
                    height: 60,
                    borderRadius: 15,
                    border: '2px solid var(--cyan)',
                    boxShadow: '0 6px 20px rgba(0,0,0,0.55)'
                  }}
                />
                {connected && (
                  <span className="profile-lv-pill">{prof.summonerLevel}</span>
                )}
              </div>

              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 18, fontWeight: 800 }}>
                    {connected ? prof.riotId : 'Oczekiwanie na klienta League of Legends'}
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
                      <span>Honor Poz. <strong>{account.honorLevel}</strong> ({account.honorCheckpoint}/3)</span>
                      {account.challengeTitle && <span>· Tytuł: <strong>„{account.challengeTitle}”</strong></span>}
                      {account.rankedSolo && account.rankedSolo !== 'Unranked' && (
                        <span>· Solo: <strong style={{ color: 'var(--cyan)' }}>{account.rankedSolo}</strong></span>
                      )}
                      {currentHeroBg && (
                        <span>· Tło: <strong>{currentHeroBg.champ.name}</strong></span>
                      )}
                    </>
                  ) : (
                    <span>Uruchom klienta LoL — ChaosHUD automatycznie połączy się z lokalnym LCU API.</span>
                  )}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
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
                title="Przeładowuje zawieszony interfejs klienta LoL bez rozłączania z lobby lub gry"
              >
                <RotateCw size={12} /> Restart UX LoL
              </button>
            </div>
          </div>

          {connected && (
            <div className="profile-wallet-grid six-cols">
              <div className="profile-stat-tile">
                <span className="profile-stat-lbl">Niebieska Esencja</span>
                <strong className="profile-stat-val" style={{ color: '#38bdf8' }}>
                  {Number(account.blueEssence || 0).toLocaleString('pl-PL')} BE
                </strong>
              </div>
              <div className="profile-stat-tile">
                <span className="profile-stat-lbl">Riot Points</span>
                <strong className="profile-stat-val" style={{ color: '#fbbf24' }}>
                  {Number(account.rp || 0).toLocaleString('pl-PL')} RP
                </strong>
              </div>
              <div className="profile-stat-tile">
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

      {/* CLEAN 4-MODULE STUDIO SEGMENT BAR */}
      <div className="profile-studio-tabs">
        {[
          ['appearance', 'Wygląd (Tło · Ikony · Ramka)', ImageIcon],
          ['presence', 'Karta Znajomych (Status · Ranga)', User],
          ['challenges', 'Tytuły i 3 Odznaki', Crown],
          ['loot', 'Warsztat i Maestria', Package]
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
          MODULE 1: APPEARANCE (FULL SKIN GALLERY + OWNED ICONS + REGALIA)
          =================================================================== */}
      {studioTab === 'appearance' && (
        <div className="settings-two-col">
          {/* LEFT: FULL SKIN GALLERY BACKGROUND PICKER */}
          <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span className="section-title">
                <ImageIcon size={14} /> Galeria Tła Profilu (wszystkie skórki)
              </span>
              <span style={{ fontSize: 11, color: 'var(--text-3)' }}>
                Działa również dla nieposiadanych skórek
              </span>
            </div>

            <div className="profile-bg-preview">
              <img
                key={`${bgChamp?.id}_${previewSkinNum}`}
                src={bgSplashUrl}
                alt={selectedSkin?.name || bgChamp?.name}
                onError={(e) => {
                  if (e.currentTarget.dataset.fb) return;
                  e.currentTarget.dataset.fb = '1';
                  e.currentTarget.src = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${bgChamp?.id || 'Ahri'}_0.jpg`;
                }}
              />
              <div className="profile-bg-overlay">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {selectedSkin?.name || bgChamp?.name}
                  </div>
                  <div style={{ fontSize: 11, color: '#d4d4d8' }}>
                    {bgChamp?.name} · {selectedSkin?.owned ? 'Posiadana' : 'Nieposiadana (dozwolona na tło)'}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-xs btn-cyan"
                  disabled={!connected || !selectedSkin?.id || savingAction === 'bg'}
                  onClick={handleApplyBg}
                >
                  Ustaw tło
                </button>
              </div>
            </div>

            {/* SKIN PICKER LIST FOR CHOSEN CHAMPION */}
            <div>
              <div className="setting-group-label" style={{ marginBottom: 6 }}>
                Skórki dla {bgChamp?.name} ({loadingSkins ? 'wczytywanie...' : champSkins.length})
              </div>
              <div className="skin-chip-scroll">
                {champSkins.map((sk) => {
                  const isSel = Number(selectedSkin?.id) === Number(sk.id);
                  const isCurrent = Number(account?.backgroundSkinId) === Number(sk.id);
                  return (
                    <button
                      key={sk.id}
                      type="button"
                      className={`bg-skin-pill ${isSel ? 'active' : ''}`}
                      onClick={() => setSelectedSkin(sk)}
                    >
                      <span>{sk.name}</span>
                      {isCurrent && <Check size={11} color="#34d399" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* CHAMPION SEARCH + COMPACT GRID */}
            <div className="search-wrap">
              <Search size={13} className="search-icon" />
              <input
                className="search-input"
                style={{ height: 32, fontSize: 12 }}
                placeholder="Zmień bohatera (np. Ahri, Morgana, Jhin)..."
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

          {/* RIGHT: OWNED SUMMONER ICONS + REGALIA LEVEL BORDER */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span className="section-title">
                  <Sparkles size={14} /> Twoje Ikony ({ownedIcons.length})
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="number"
                    className="search-input"
                    style={{ width: 78, height: 28, paddingLeft: 8, fontSize: 11.5 }}
                    value={iconIdDraft}
                    onChange={(e) => setIconIdDraft(e.target.value)}
                    title="Wpisz własne ID ikony (np. 29 = klasyczny hełm)"
                  />
                  <button
                    type="button"
                    className="btn btn-xs btn-cyan"
                    disabled={!connected || savingAction === 'icon'}
                    onClick={() => handleApplyIcon()}
                  >
                    Ustaw ID
                  </button>
                </div>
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

            {/* REGALIA: PRESTIGE LEVEL BORDER / RANKED CREST */}
            <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span className="section-title">
                  <Frame size={14} /> Ramka Profilu (Regalia)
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
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {PRESTIGE_CREST_LEVELS.map((lv) => (
                    <button
                      key={lv.id}
                      type="button"
                      className={`pill-btn ${Number(prestigeCrest) === lv.id ? 'active' : ''}`}
                      style={{ padding: '3px 8px', fontSize: 11 }}
                      onClick={() => setPrestigeCrest(lv.id)}
                    >
                      {lv.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
          MODULE 2: PRESENCE & CUSTOM HOVERCARD RANK STUDIO
          =================================================================== */}
      {studioTab === 'presence' && (
        <div className="settings-two-col">
          {/* LEFT: STATUS + DESCRIPTION + 1-CLICK PRESETS */}
          <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <span className="section-title">
              <User size={14} /> Status i opis na liście znajomych
            </span>

            <div>
              <div className="setting-group-label">Dostępność</div>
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
                style={{ paddingLeft: 10 }}
                placeholder="Wpisz własny opis statusu (maks. 120 znaków)..."
                value={statusDraft}
                maxLength={120}
                onChange={(e) => setStatusDraft(e.target.value)}
              />
            </div>

            <div>
              <div className="setting-group-label">Szybkie presety (1 klik)</div>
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

            {/* MINI LIVE FRIEND-LIST HOVERCARD PREVIEW */}
            <div className="hovercard-preview-box">
              <img src={getProfileIconUrl(prof?.profileIconId || 29)} alt="" />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span>{prof?.riotId || 'burzyn#xdd'}</span>
                  <span style={{ fontSize: 10.5, color: 'var(--cyan)', fontWeight: 600 }}>
                    {hoverTier === 'KEEP'
                      ? account?.hovercardTier || account?.rankedSolo || 'Domyślna ranga'
                      : hoverTier === 'UNRANKED'
                      ? 'Unranked'
                      : `${HOVERCARD_TIERS.find((t) => t.id === hoverTier)?.label || hoverTier}${
                          ['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(hoverTier) ? '' : ` ${hoverDiv}`
                        }`}
                  </span>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {statusDraft.trim() || AVAILABILITY_OPTIONS.find((a) => a.id === availDraft)?.label}
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT: CUSTOM HOVERCARD RANK */}
          <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span className="section-title">
                <Award size={14} /> Własna ranga na karcie znajomych
              </span>
              <button
                type="button"
                className="btn btn-xs btn-cyan"
                disabled={!connected || savingAction === 'presence'}
                onClick={() => handleSavePresence()}
              >
                Zapisz kartę obecności
              </button>
            </div>

            <div style={{ fontSize: 11.5, color: 'var(--text-3)', lineHeight: 1.45 }}>
              Kosmetyczna ranga wyświetlana znajomym po najechaniu na Twój nick na liście (przez oficjalny czat LCU <code>/lol-chat/v1/me</code>).
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {HOVERCARD_TIERS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`pill-btn ${hoverTier === t.id ? 'active' : ''}`}
                  onClick={() => setHoverTier(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {hoverTier !== 'KEEP' &&
              hoverTier !== 'UNRANKED' &&
              !['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(hoverTier) && (
                <div>
                  <div className="setting-group-label">Dywizja</div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {['I', 'II', 'III', 'IV'].map((d) => (
                      <button
                        key={d}
                        type="button"
                        className={`pill-btn ${hoverDiv === d ? 'active' : ''}`}
                        onClick={() => setHoverDiv(d)}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>
              )}

            {hoverTier !== 'KEEP' && (
              <div>
                <div className="setting-group-label">Kolejka</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {[
                    ['RANKED_SOLO_5x5', 'Solo / Duo'],
                    ['RANKED_FLEX_SR', 'Flex 5v5'],
                    ['RANKED_TFT', 'TFT']
                  ].map(([q, lbl]) => (
                    <button
                      key={q}
                      type="button"
                      className={`pill-btn ${hoverQueue === q ? 'active' : ''}`}
                      onClick={() => setHoverQueue(q)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================
          MODULE 3: CHALLENGES STUDIO (UNLOCKED TITLES + 3 TOKENS + BANNER)
          =================================================================== */}
      {studioTab === 'challenges' && (
        <div className="settings-two-col">
          {/* LEFT: UNLOCKED TITLES */}
          <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span className="section-title">
                <Crown size={14} /> Twoje Tytuły ({challengesCat?.titles?.length || 0})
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

          {/* RIGHT: 3 CHALLENGE TOKENS + BANNER ACCENT */}
          <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <span className="section-title">
                <Sparkles size={14} /> 3 Odznaki Wyzwań ({draftTokenIds.length}/3)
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
                  Wyczyść 3 odznaki
                </button>
                <button
                  type="button"
                  className="btn btn-xs btn-cyan"
                  disabled={!connected || savingAction === 'challenges'}
                  onClick={() => handleSaveChallenges()}
                >
                  Zapisz na profilu
                </button>
              </div>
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
                        <span style={{ fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {tk.name}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
                        <span style={{ fontSize: 10, fontWeight: 700, color: tierColor }}>
                          {tk.level}
                        </span>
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
          MODULE 4: HEXTECH LOOT MANAGER + TOP 15 CHAMPION MASTERY
          =================================================================== */}
      {studioTab === 'loot' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <span className="section-title">
                  <Package size={14} /> Warsztat Hextech
                </span>
                {lootData?.ok && (
                  <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 2 }}>
                    Odłamki postaci: <strong>{lootData.championShards.length}</strong> (łącznie{' '}
                    <strong style={{ color: '#38bdf8' }}>
                      +{Number(lootData.totalChampBe || 0).toLocaleString('pl-PL')} BE
                    </strong>
                    ) · Odłamki skórek: <strong>{lootData.skinShards.length}</strong> (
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

          {/* TOP 15 CHAMPION MASTERY */}
          {connected && account.topMastery?.length > 0 && (
            <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <span className="section-title">
                <Layers size={14} color="#fbbf24" /> Top Maestria Bohaterów ({account.topMastery.length})
              </span>
              <div className="mastery-studio-grid">
                {account.topMastery.map((m, idx) => {
                  const ch = getChampionByKey(m.championKey);
                  if (!ch) return null;
                  return (
                    <div key={m.championKey} className="mastery-studio-tile">
                      <span className="mastery-rank-num">#{idx + 1}</span>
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
            </div>
          )}
        </div>
      )}
    </div>
  );
}
