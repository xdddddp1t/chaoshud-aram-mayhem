import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  RefreshCw,
  ShieldCheck,
  Award,
  Sparkles,
  Image as ImageIcon,
  User,
  Trash2,
  Check,
  Download,
  Search,
  Package,
  AlertTriangle,
  Globe,
  ExternalLink,
  LogOut,
  KeyRound
} from 'lucide-react';
import { rustBridge } from '../bridge';
import { ALL_CHAMPIONS, getChampionByKey } from '../engine/recommender';
import {
  RECOMMENDED_RUNE_PRESETS,
  RUNE_STYLE_NAMES,
  getRecommendedRunePreset
} from '../engine/itemCatalog';
import { getProfileIconUrl } from '../utils/ddragon';

const AVAILABILITY_OPTIONS = [
  { id: 'chat', label: 'Online (Zielony)', dot: '#34d399' },
  { id: 'dnd', label: 'Zajęty / W grze (Niebieski)', dot: '#38bdf8' },
  { id: 'away', label: 'Zaraz wracam (Żółty)', dot: '#fbbf24' },
  { id: 'mobile', label: 'Riot Mobile', dot: '#a1a1aa' },
  { id: 'offline', label: 'Offline (Niewidoczny)', dot: '#52525b' }
];

const QUICK_ICON_IDS = [29, 7, 10, 23, 502, 588, 746, 1386, 3556, 4568, 4901, 5368];

export default function ProfileAndRunesTab({
  mode = 'profile', // 'profile' | 'runes'
  champion,
  selectedBuild,
  leagueConnected,
  onToast
}) {
  const [account, setAccount] = useState(null);
  const [loadingAcc, setLoadingAcc] = useState(false);

  // Profile customization drafts
  const [availDraft, setAvailDraft] = useState('chat');
  const [statusDraft, setStatusDraft] = useState('');
  const [bgSearch, setBgSearch] = useState('');
  const [bgChampId, setBgChampId] = useState(champion?.id || 'Ahri');
  const [bgSkinNum, setBgSkinNum] = useState(0);
  const [iconIdDraft, setIconIdDraft] = useState('29');
  const [savingAction, setSavingAction] = useState('');

  // Runes manager state
  const [runePages, setRunePages] = useState([]);
  const [loadingRunes, setLoadingRunes] = useState(false);

  // Riot Sign-On (RSO OAuth 2.0 + PKCE in Browser)
  const [rsoStatus, setRsoStatus] = useState(null);
  const [rsoClientId, setRsoClientId] = useState('');
  const [rsoPort, setRsoPort] = useState('47821');
  const [rsoLoggingIn, setRsoLoggingIn] = useState(false);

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
      }
    } finally {
      setLoadingAcc(false);
    }
  }, []);

  const loadRunes = useCallback(async () => {
    if (!rustBridge.isDesktop) return;
    setLoadingRunes(true);
    try {
      const pages = await rustBridge.getRunePages();
      setRunePages(Array.isArray(pages) ? pages : []);
    } finally {
      setLoadingRunes(false);
    }
  }, []);

  const loadRso = useCallback(async () => {
    if (!rustBridge.isDesktop) return;
    try {
      const st = await rustBridge.getRsoStatus();
      setRsoStatus(st);
      if (st?.clientId) setRsoClientId(st.clientId);
      if (st?.redirectPort) setRsoPort(String(st.redirectPort));
    } catch (_) {}
  }, []);

  useEffect(() => {
    if (mode === 'profile') {
      loadAccount();
      loadRso();
    } else {
      loadRunes();
    }
  }, [mode, leagueConnected, loadAccount, loadRso, loadRunes]);

  const handleRsoBrowserLogin = async () => {
    const cid = rsoClientId.trim();
    if (!cid) {
      onToast && onToast('Wpisz swój Riot RSO Client ID z Riot Developer Portal.');
      return;
    }
    const portNum = Math.max(1024, Math.min(65535, Math.floor(Number(rsoPort) || 47821)));
    setRsoLoggingIn(true);
    onToast && onToast('Otwieram oficjalną stronę logowania Riot w przeglądarce...');
    try {
      const res = await rustBridge.startRsoBrowserLogin(
        cid,
        portNum,
        account?.profile?.region || 'eune'
      );
      setRsoStatus(res);
      onToast && onToast(res?.message || (res?.connected ? 'Połączono konto Riot!' : 'Nie udało się zalogować.'));
    } finally {
      setRsoLoggingIn(false);
    }
  };

  const handleDisconnectRso = async () => {
    const res = await rustBridge.disconnectRso();
    setRsoStatus(res);
    onToast && onToast(res?.message || 'Rozłączono RSO.');
  };

  const bgChamp = useMemo(
    () => ALL_CHAMPIONS.find((c) => c.id === bgChampId) || ALL_CHAMPIONS[0],
    [bgChampId]
  );

  const filteredBgChamps = useMemo(() => {
    const q = bgSearch.trim().toLowerCase();
    if (!q) return ALL_CHAMPIONS.slice(0, 24);
    return ALL_CHAMPIONS.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 24);
  }, [bgSearch]);

  const safeSkinNum = Math.max(0, Math.min(80, Math.floor(Number(bgSkinNum) || 0)));
  const computedBgSkinId = bgChamp?.key ? Number(bgChamp.key) * 1000 + safeSkinNum : 0;
  const bgSplashUrl = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${bgChamp?.id || 'Ahri'}_${safeSkinNum}.jpg`;
  const [bgSplashInvalid, setBgSplashInvalid] = useState(false);

  useEffect(() => {
    setBgSplashInvalid(false);
  }, [bgChampId, safeSkinNum]);

  const recommendedRune = useMemo(
    () => getRecommendedRunePreset(champion, selectedBuild),
    [champion, selectedBuild]
  );

  const handleSaveStatus = async () => {
    setSavingAction('status');
    try {
      const res = await rustBridge.updateProfileStatus(availDraft, statusDraft);
      onToast && onToast(res?.message || 'Zapisano status');
      if (res?.ok) loadAccount();
    } finally {
      setSavingAction('');
    }
  };

  const handleApplyBg = async () => {
    if (!computedBgSkinId) return;
    setSavingAction('bg');
    try {
      const res = await rustBridge.setProfileBackground(computedBgSkinId);
      onToast && onToast(res?.message || 'Zmieniono tło profilu');
      if (res?.ok) loadAccount();
    } finally {
      setSavingAction('');
    }
  };

  const handleApplyIcon = async (explicitId = null) => {
    const idNum = Number(explicitId != null ? explicitId : iconIdDraft);
    if (!Number.isFinite(idNum) || idNum <= 0) return;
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

  const handleClearTokens = async () => {
    setSavingAction('tokens');
    try {
      const res = await rustBridge.clearChallengeTokens();
      onToast && onToast(res?.message || 'Zaktualizowano odznaki');
    } finally {
      setSavingAction('');
    }
  };

  const handleImportRune = async (preset, customLabel = null) => {
    setSavingAction(preset.id);
    try {
      const title = customLabel || `ChaosHUD: ${champion?.name || 'ARAM'} (${preset.label.split('—')[0].trim()})`;
      const res = await rustBridge.importRunePage(
        title,
        preset.primaryStyleId,
        preset.subStyleId,
        preset.selectedPerkIds
      );
      onToast && onToast(res?.message || 'Zaimportowano runy');
      if (res?.ok) loadRunes();
    } finally {
      setSavingAction('');
    }
  };

  const handleDeleteRune = async (pid) => {
    const res = await rustBridge.deleteRunePage(pid);
    onToast && onToast(res?.message || 'Usunięto stronę run');
    if (res?.ok) loadRunes();
  };

  // =========================================================================
  // VIEW B: RUNE PAGES MANAGER (LCU `/lol-perks/v1/pages`)
  // =========================================================================
  if (mode === 'runes') {
    return (
      <div className="tab-view-enter" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="card-surface" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h1 className="vodka-page-title">
              Menedżer Stron Run <span className="vodka-page-sub">· Klient LoL (LCU)</span>
            </h1>
            <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>
              Importuj gotowe strony run 1 kliknięciem prosto do klienta League of Legends.
            </div>
          </div>
          <button type="button" className="btn btn-xs" onClick={loadRunes} disabled={loadingRunes}>
            <RefreshCw size={12} className={loadingRunes ? 'spin-ico' : ''} /> Odśwież strony z LoL
          </button>
        </div>

        <div className="setting-hint-box" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <AlertTriangle size={14} color="#fbbf24" style={{ flexShrink: 0 }} />
          <span>
            <strong>Info:</strong> W trybie <strong>ARAM: Mayhem</strong> Riot wyłącza runy (zastępują je karty Augmentów). Ten menedżer służy do <strong>Zwykłego ARAM-a (450)</strong> oraz <strong>Summoner’s Rift</strong>!
          </span>
        </div>

        {/* RECOMMENDED FOR CURRENT CHAMPION */}
        {recommendedRune && (
          <div className="card-surface" style={{ borderColor: 'var(--cyan-border)', background: 'var(--cyan-soft)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                {champion && (
                  <img src={champion.icon} alt="" style={{ width: 42, height: 42, borderRadius: 9 }} />
                )}
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 800 }}>
                    Polecane runy dla {champion?.name}: {recommendedRune.label}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-2)', marginTop: 2 }}>
                    {recommendedRune.summary}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-cyan"
                disabled={!leagueConnected || savingAction === recommendedRune.id}
                onClick={() => handleImportRune(recommendedRune)}
              >
                <Download size={13} /> Importuj do LoL
              </button>
            </div>
          </div>
        )}

        {/* ALL 7 CURATED RUNE PRESETS */}
        <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span className="section-title">Gotowe szablony run (1-klik import do LoL)</span>
          <div className="runes-preset-grid">
            {RECOMMENDED_RUNE_PRESETS.map((preset) => {
              const pStyle = RUNE_STYLE_NAMES[preset.primaryStyleId];
              const sStyle = RUNE_STYLE_NAMES[preset.subStyleId];
              return (
                <div key={preset.id} className="rune-preset-card">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-1)' }}>
                      {preset.label}
                    </span>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {pStyle && (
                        <span className="rune-tree-pill" style={{ borderColor: pStyle.color, color: pStyle.color }}>
                          {pStyle.name}
                        </span>
                      )}
                      {sStyle && (
                        <span className="rune-tree-pill" style={{ opacity: 0.75 }}>
                          {sStyle.name}
                        </span>
                      )}
                    </div>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-3)', lineHeight: 1.4 }}>
                    {preset.summary}
                  </div>
                  <div style={{ marginTop: 'auto', paddingTop: 6 }}>
                    <button
                      type="button"
                      className="btn btn-xs btn-cyan"
                      disabled={!leagueConnected || Boolean(savingAction)}
                      onClick={() => handleImportRune(preset, `ChaosHUD: ${preset.label}`)}
                    >
                      <Download size={11} /> Zapisz jako aktywną stronę w LoL
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* YOUR LIVE RUNE PAGES IN LOL CLIENT */}
        <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span className="section-title">Twoje edytowalne strony run w kliencie LoL ({runePages.length})</span>
          {!leagueConnected ? (
            <div style={{ fontSize: 12, color: 'var(--text-3)' }}>
              Uruchom klienta League of Legends, aby zarządzać swoimi stronami run.
            </div>
          ) : runePages.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-3)' }}>
              Brak edytowalnych stron run lub nie załadowano jeszcze danych.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {runePages.map((pg) => {
                const pStyle = RUNE_STYLE_NAMES[pg.primaryStyleId];
                const sStyle = RUNE_STYLE_NAMES[pg.subStyleId];
                return (
                  <div key={pg.id} className="rune-live-row">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      {pg.current && <Check size={13} color="#34d399" />}
                      <strong style={{ fontSize: 12.5 }}>{pg.name}</strong>
                      {pStyle && (
                        <span className="rune-tree-pill" style={{ borderColor: pStyle.color, color: pStyle.color }}>
                          {pStyle.name}
                        </span>
                      )}
                      {sStyle && <span className="rune-tree-pill">{sStyle.name}</span>}
                    </div>
                    <button
                      type="button"
                      className="icon-btn-sm"
                      onClick={() => handleDeleteRune(pg.id)}
                      title="Usuń stronę run z klienta LoL"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW A: CONNECTED RIOT ACCOUNT + ADVANCED PROFILE CUSTOMIZATION
  // =========================================================================
  const prof = account?.profile || null;
  const connected = Boolean(account?.connected && prof);

  return (
    <div className="tab-view-enter" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* CONNECTED RIOT ACCOUNT HERO CARD */}
      <div className="card-surface profile-hero-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <img
              src={getProfileIconUrl(prof?.profileIconId || 29)}
              alt=""
              style={{
                width: 60,
                height: 60,
                borderRadius: 14,
                border: '2px solid var(--cyan)'
              }}
            />
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 18, fontWeight: 800 }}>
                  {connected ? prof.riotId : 'Nie połączono z klientem Riot'}
                </span>
                <span className={`party-region-pill`}>
                  {connected ? (prof.region || 'EUNE').toUpperCase() : 'OFFLINE'}
                </span>
                {connected && (
                  <span className="updater-new-pill">
                    <ShieldCheck size={11} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 3 }} />
                    Połączono z kontem Riot (LCU)
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 3 }}>
                {connected
                  ? `Poziom ${prof.summonerLevel} · Honor Poz. ${account.honorLevel} (pkt ${account.honorCheckpoint}/3)${
                      account.challengeTitle ? ` · Tytuł: ${account.challengeTitle}` : ''
                    }`
                  : 'ChaosHUD łączy się automatycznie z Twoim zalogowanym klientem League of Legends lokalnie (bez podawania hasła ani tokenów).'}
              </div>
            </div>
          </div>

          <button type="button" className="btn btn-xs" onClick={loadAccount} disabled={loadingAcc}>
            <RefreshCw size={12} className={loadingAcc ? 'spin-ico' : ''} /> Odśwież dane konta
          </button>
        </div>

        {/* WALLET & LOOT STRIP */}
        {connected && (
          <div className="profile-wallet-grid">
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
              <span className="profile-stat-lbl">Warsztat Hextech</span>
              <strong className="profile-stat-val" style={{ fontSize: 12 }}>
                <Package size={12} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 4 }} />
                {account.chests} skrz. · {account.keys} kl. · {account.skinShards} sk.
              </strong>
            </div>
          </div>
        )}

        {/* TOP 6 CHAMPION MASTERY */}
        {connected && account.topMastery?.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', paddingTop: 10, borderTop: '1px solid var(--border-1)' }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-3)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Award size={12} color="#fbbf24" /> Top Maestria:
            </span>
            {account.topMastery.map((m) => {
              const ch = getChampionByKey(m.championKey);
              if (!ch) return null;
              return (
                <div key={m.championKey} className="item-chip-compact">
                  <img src={ch.icon} alt={ch.name} />
                  <span>{ch.name}</span>
                  <span style={{ fontSize: 10, color: '#fbbf24', fontWeight: 700 }}>
                    Lv{m.championLevel || 0} ·{' '}
                    {Number(m.championPoints || 0) >= 1000
                      ? `${Math.round(Number(m.championPoints) / 1000)}k`
                      : Number(m.championPoints || 0)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* BROWSER RIOT SIGN-ON (RSO OAUTH 2.0 + PKCE WITH PERMISSIONS SCREEN) */}
      <div className="card-surface rso-auth-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Globe size={16} color="var(--cyan)" />
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span>Połączenie konta Riot przez przeglądarkę (Riot Sign-On / OAuth 2.0)</span>
                {rsoStatus?.connected ? (
                  <span className="updater-new-pill">
                    <ShieldCheck size={11} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 3 }} />
                    Połączono: {rsoStatus.riotId}
                  </span>
                ) : (
                  <span className="party-region-pill">OPCJONALNE · WYMAGA CLIENT ID</span>
                )}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 2 }}>
                Oficjalne logowanie w przeglądarce na <code>auth.riotgames.com</code> z ekranem zgody (PKCE + lokalny callback).
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-xs"
              onClick={() => rustBridge.openExternalUrl('https://developer.riotgames.com/')}
            >
              <ExternalLink size={11} /> Riot Developer Portal
            </button>
            <button
              type="button"
              className="btn btn-xs"
              onClick={() => rustBridge.openExternalUrl('https://account.riotgames.com/')}
            >
              <ExternalLink size={11} /> Konto Riot
            </button>
          </div>
        </div>

        <div className="setting-hint-box" style={{ lineHeight: 1.48 }}>
          <strong>Jak działa logowanie z uprawnieniami w przeglądarce (RSO):</strong> Riot Games wymaga własnego zatwierdzonego <code>Client ID</code> z Riot Developer Portal (klucz produkcyjny) z ustawionym adresem zwrotnym <code>http://127.0.0.1:{Math.max(1024, Math.min(65535, Math.floor(Number(rsoPort) || 47821)))}/callback</code> — prywatna aplikacja nie może mieć wbudowanego cudzego klucza Riot. Jeśli masz własny <code>Client ID</code>, wpisz go poniżej i kliknij przycisk logowania. <strong>Do zmiany tła, statusu, ikony i run RSO nie jest wymagane</strong> (RSO jest tylko do odczytu — edycja profilu działa automatycznie lokalnie przez otwarty klient LoL powyżej).
        </div>

        {rsoStatus?.connected ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, padding: '8px 10px', borderRadius: 9, background: 'var(--bg-1)', border: '1px solid rgba(52, 211, 153, 0.35)' }}>
            <div style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <div>
                <strong>{rsoStatus.riotId}</strong> · Region: <strong>{(rsoStatus.region || 'EUNE').toUpperCase()}</strong>
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-3)' }}>
                Uprawnienia: {(rsoStatus.scopes || ['openid']).join(', ')}
                {rsoStatus.puuid ? ` · PUUID: ${rsoStatus.puuid.slice(0, 14)}…` : ''}
              </div>
            </div>
            <button type="button" className="btn btn-xs" onClick={handleDisconnectRso}>
              <LogOut size={11} /> Rozłącz RSO
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 220 }}>
              <KeyRound size={13} color="var(--text-3)" style={{ flexShrink: 0 }} />
              <input
                type="text"
                className="search-input"
                style={{ paddingLeft: 10, height: 34, fontSize: 12 }}
                placeholder="Wpisz Riot RSO Client ID (z developer.riotgames.com)..."
                value={rsoClientId}
                onChange={(e) => setRsoClientId(e.target.value)}
              />
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ fontSize: 11, color: 'var(--text-3)' }}>Port:</span>
              <input
                type="number"
                min={1024}
                max={65535}
                className="search-input"
                style={{ width: 82, paddingLeft: 8, height: 34, fontSize: 12 }}
                value={rsoPort}
                onChange={(e) => setRsoPort(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn btn-sm btn-cyan"
              disabled={!rustBridge.isDesktop || rsoLoggingIn || !rsoClientId.trim()}
              onClick={handleRsoBrowserLogin}
            >
              <Globe size={13} />
              {rsoLoggingIn ? 'Czekam na zgodę w przeglądarce...' : 'Zaloguj przez Riot w przeglądarce'}
            </button>
          </div>
        )}
      </div>

      {/* ADVANCED PROFILE CUSTOMIZATION (2 COLUMNS) */}
      <div className="settings-two-col">
        {/* LEFT: PRESENCE STATUS + CUSTOM STATUS MESSAGE + ICON + TOKENS */}
        <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
          <span className="section-title">
            <User size={14} /> Status, Opis, Ikona i Odznaki
          </span>

          <div>
            <div className="setting-group-label">Status widoczności dla znajomych</div>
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
            <div className="setting-group-label">Opis pod nickiem (Status Message)</div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                className="search-input"
                style={{ paddingLeft: 10 }}
                placeholder="Wpisz własny opis statusu (lub zostaw pusty)..."
                value={statusDraft}
                maxLength={120}
                onChange={(e) => setStatusDraft(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-xs btn-cyan"
                disabled={!connected || savingAction === 'status'}
                onClick={handleSaveStatus}
              >
                Zapisz
              </button>
            </div>
          </div>

          <div style={{ paddingTop: 10, borderTop: '1px solid var(--border-1)' }}>
            <div className="setting-group-label">Ikona przywoływacza (ID posiadanej ikony)</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <img
                src={getProfileIconUrl(Number(iconIdDraft) || 29)}
                alt=""
                style={{ width: 32, height: 32, borderRadius: 8, border: '1px solid var(--border-2)' }}
              />
              <input
                type="number"
                className="search-input"
                style={{ paddingLeft: 10, maxWidth: 130 }}
                value={iconIdDraft}
                onChange={(e) => setIconIdDraft(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-xs btn-cyan"
                disabled={!connected || savingAction === 'icon'}
                onClick={() => handleApplyIcon()}
              >
                Zmień ikonę
              </button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {QUICK_ICON_IDS.map((iid) => (
                <button
                  key={iid}
                  type="button"
                  className="icon-quick-pick"
                  onClick={() => handleApplyIcon(iid)}
                  disabled={!connected}
                  title={`Ustaw ikonę #${iid}`}
                >
                  <img src={getProfileIconUrl(iid)} alt={`#${iid}`} />
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10, borderTop: '1px solid var(--border-1)' }}>
            <span style={{ fontSize: 12, color: 'var(--text-2)' }}>
              Czysty profil (usuń 3 kółka odznak Wyzwań)
            </span>
            <button
              type="button"
              className="btn btn-xs"
              disabled={!connected || savingAction === 'tokens'}
              onClick={handleClearTokens}
            >
              <Sparkles size={11} /> Wyczyść odznaki
            </button>
          </div>
        </div>

        {/* RIGHT: PROFILE BACKGROUND SPLASH ART PICKER (ANY CHAMPION + SKIN!) */}
        <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
          <span className="section-title">
            <ImageIcon size={14} /> Tło Profilu (Dowolny Splash Art w kliencie LoL)
          </span>

          <div className="profile-bg-preview">
            <img
              key={`${bgChamp?.id}_${safeSkinNum}`}
              src={bgSplashUrl}
              alt={bgChamp?.name}
              onError={(e) => {
                if (e.currentTarget.dataset.fb) return;
                e.currentTarget.dataset.fb = '1';
                setBgSplashInvalid(true);
                const base = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${bgChamp?.id || 'Ahri'}_0.jpg`;
                if (e.currentTarget.src !== base) e.currentTarget.src = base;
              }}
            />
            <div className="profile-bg-overlay">
              <div>
                <div style={{ fontSize: 14, fontWeight: 800, color: '#fff' }}>
                  {bgChamp?.name} · Skórka #{safeSkinNum}
                </div>
                <div style={{ fontSize: 11, color: bgSplashInvalid ? '#fca5a5' : '#d4d4d8' }}>
                  {bgSplashInvalid
                    ? `Uwaga: brak podglądu skórki #${safeSkinNum} — wybierz inny numer`
                    : `Skin ID: ${computedBgSkinId}`}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-xs btn-cyan"
                disabled={!connected || !computedBgSkinId || bgSplashInvalid || savingAction === 'bg'}
                onClick={handleApplyBg}
              >
                Ustaw to tło w LoL
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div className="search-wrap" style={{ flex: 1 }}>
              <Search size={13} className="search-icon" />
              <input
                className="search-input"
                style={{ height: 32, fontSize: 12 }}
                placeholder="Szukaj bohatera na tło..."
                value={bgSearch}
                onChange={(e) => setBgSearch(e.target.value)}
              />
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ fontSize: 11.5, color: 'var(--text-3)' }}>Nr skórki:</span>
              <input
                type="number"
                min={0}
                max={80}
                step={1}
                className="search-input"
                style={{ width: 66, height: 32, paddingLeft: 8, fontSize: 12 }}
                value={safeSkinNum}
                onChange={(e) =>
                  setBgSkinNum(Math.max(0, Math.min(80, Math.floor(Number(e.target.value) || 0))))
                }
              />
            </div>
          </div>

          <div className="profile-bg-champ-grid">
            {filteredBgChamps.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`champ-tile ${c.id === bgChampId ? 'selected' : ''}`}
                onClick={() => {
                  setBgChampId(c.id);
                  setBgSkinNum(0);
                }}
              >
                <img src={c.icon} alt={c.name} loading="lazy" />
                <span>{c.name}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
