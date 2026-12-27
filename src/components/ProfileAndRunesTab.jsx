import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  RefreshCw,
  ShieldCheck,
  Award,
  Sparkles,
  Image as ImageIcon,
  User,
  Search,
  Package,
  Globe,
  ExternalLink,
  LogOut,
  KeyRound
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

const QUICK_ICON_IDS = [29, 7, 10, 23, 502, 588, 746, 1386, 3556, 4568, 4901, 5368];

export default function ProfileAndRunesTab({
  champion,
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

  // Riot Sign-On (Authorized App in Riot Connected Accounts — OAuth 2.0 + PKCE)
  const [rsoStatus, setRsoStatus] = useState(null);
  const [rsoClientId, setRsoClientId] = useState('');
  const [rsoPort, setRsoPort] = useState('47821');
  const [rsoLoggingIn, setRsoLoggingIn] = useState(false);
  const [showRsoSetup, setShowRsoSetup] = useState(false);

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
    loadAccount();
    loadRso();
  }, [leagueConnected, loadAccount, loadRso]);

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

  const handleRsoBrowserLogin = async () => {
    const cid = rsoClientId.trim();
    if (!cid) {
      onToast && onToast('Wpisz Riot RSO Client ID zatwierdzony w Riot Developer Portal.');
      return;
    }
    const portNum = Math.max(1024, Math.min(65535, Math.floor(Number(rsoPort) || 47821)));
    setRsoLoggingIn(true);
    onToast && onToast('Otwieram logowanie Riot Games w przeglądarce...');
    try {
      const res = await rustBridge.startRsoBrowserLogin(
        cid,
        portNum,
        account?.profile?.region || 'eune'
      );
      setRsoStatus(res);
      onToast && onToast(res?.message || (res?.connected ? 'Połączono konto Riot!' : 'Błąd logowania.'));
    } finally {
      setRsoLoggingIn(false);
    }
  };

  const handleDisconnectRso = async () => {
    const res = await rustBridge.disconnectRso();
    setRsoStatus(res);
    onToast && onToast(res?.message || 'Rozłączono RSO.');
  };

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
                width: 56,
                height: 56,
                borderRadius: 13,
                border: '2px solid var(--cyan)'
              }}
            />
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 17, fontWeight: 800 }}>
                  {connected ? prof.riotId : 'Nie wykryto otwartego klienta LoL'}
                </span>
                <span className="party-region-pill">
                  {connected ? (prof.region || 'EUNE').toUpperCase() : 'OFFLINE'}
                </span>
                {connected && (
                  <span className="updater-new-pill">
                    <ShieldCheck size={11} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 3 }} />
                    Połączono (LoL)
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 3 }}>
                {connected
                  ? `Poziom ${prof.summonerLevel} · Honor Poz. ${account.honorLevel} (${account.honorCheckpoint}/3)${
                      account.challengeTitle ? ` · ${account.challengeTitle}` : ''
                    }`
                  : 'Uruchom klienta League of Legends, aby automatycznie odczytać profil i zmieniać tło/status.'}
              </div>
            </div>
          </div>

          <button type="button" className="btn btn-xs" onClick={loadAccount} disabled={loadingAcc}>
            <RefreshCw size={12} className={loadingAcc ? 'spin-ico' : ''} /> Odśwież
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
              <span className="profile-stat-lbl">Warsztat</span>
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

      {/* PROFILE CUSTOMIZATION (2 COLUMNS) */}
      <div className="settings-two-col">
        {/* LEFT: PRESENCE STATUS + CUSTOM STATUS MESSAGE + ICON + TOKENS */}
        <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <span className="section-title">
            <User size={14} /> Status, Ikona i Odznaki
          </span>

          <div>
            <div className="setting-group-label">Status</div>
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
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                className="search-input"
                style={{ paddingLeft: 10 }}
                placeholder="Wpisz własny opis statusu..."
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
            <div className="setting-group-label">Ikona przywoływacza</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <img
                src={getProfileIconUrl(Number(iconIdDraft) || 29)}
                alt=""
                style={{ width: 32, height: 32, borderRadius: 8, border: '1px solid var(--border-2)' }}
              />
              <input
                type="number"
                className="search-input"
                style={{ paddingLeft: 10, maxWidth: 120 }}
                value={iconIdDraft}
                onChange={(e) => setIconIdDraft(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-xs btn-cyan"
                disabled={!connected || savingAction === 'icon'}
                onClick={() => handleApplyIcon()}
              >
                Zmień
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
              Usuń 3 kółka odznak Wyzwań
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

        {/* RIGHT: PROFILE BACKGROUND SPLASH ART PICKER */}
        <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
          <span className="section-title">
            <ImageIcon size={14} /> Tło Profilu w kliencie LoL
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
                    ? `Brak podglądu skórki #${safeSkinNum} — wybierz inny numer`
                    : `Skin ID: ${computedBgSkinId}`}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-xs btn-cyan"
                disabled={!connected || !computedBgSkinId || bgSplashInvalid || savingAction === 'bg'}
                onClick={handleApplyBg}
              >
                Ustaw tło
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div className="search-wrap" style={{ flex: 1 }}>
              <Search size={13} className="search-icon" />
              <input
                className="search-input"
                style={{ height: 32, fontSize: 12 }}
                placeholder="Szukaj bohatera..."
                value={bgSearch}
                onChange={(e) => setBgSearch(e.target.value)}
              />
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ fontSize: 11.5, color: 'var(--text-3)' }}>Skórka:</span>
              <input
                type="number"
                min={0}
                max={80}
                step={1}
                className="search-input"
                style={{ width: 64, height: 32, paddingLeft: 8, fontSize: 12 }}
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

      {/* 1-CLICK RIOT CONNECTED ACCOUNTS (AUTHORIZED APP · OAUTH 2.0 + PKCE) */}
      <div className="card-surface rso-auth-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Globe size={15} color="var(--cyan)" />
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 7 }}>
                <span>Połącz konto Riot (Authorized App)</span>
                {rsoStatus?.connected && (
                  <span className="updater-new-pill">{rsoStatus.riotId}</span>
                )}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-3)' }}>
                {rsoStatus?.connected
                  ? `Autoryzowano (${(rsoStatus.region || 'EUNE').toUpperCase()}) · szyfrowanie Windows DPAPI`
                  : 'Logowanie przez oficjalną stronę Riot Games → Autoryzuj aplikację'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {rsoStatus?.connected ? (
              <>
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={() => rustBridge.openExternalUrl('https://account.riotgames.com/')}
                >
                  <ExternalLink size={11} /> Connected Accounts
                </button>
                <button type="button" className="btn btn-xs" onClick={handleDisconnectRso}>
                  <LogOut size={11} /> Rozłącz
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-xs btn-cyan"
                  disabled={!rustBridge.isDesktop || rsoLoggingIn}
                  onClick={() => {
                    if (rsoClientId.trim()) {
                      handleRsoBrowserLogin();
                    } else {
                      setShowRsoSetup(true);
                    }
                  }}
                >
                  <Globe size={12} />
                  {rsoLoggingIn ? 'Otwarto stronę Riot...' : 'Autoryzuj aplikację'}
                </button>
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={() => setShowRsoSetup((v) => !v)}
                >
                  <KeyRound size={11} /> {showRsoSetup ? 'Ukryj konfigurację' : 'Client ID'}
                </button>
              </>
            )}
          </div>
        </div>

        {!rsoStatus?.connected && showRsoSetup && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 9, borderTop: '1px solid var(--border-1)' }}>
            <div style={{ fontSize: 11.5, color: 'var(--text-3)', lineHeight: 1.45 }}>
              Riot pozwala wyświetlić aplikację na liście <strong>Connected Accounts → Authorized Apps</strong> (jak OP.GG / Medal.tv) wyłącznie po rejestracji własnego <code>Client ID</code> w Riot Developer Portal z adresem callback:{' '}
              <code>http://127.0.0.1:{Math.max(1024, Math.min(65535, Math.floor(Number(rsoPort) || 47821)))}/callback</code>.
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <input
                type="text"
                className="search-input"
                style={{ flex: 1, minWidth: 210, paddingLeft: 10, height: 32, fontSize: 12 }}
                placeholder="Wklej Riot RSO Client ID..."
                value={rsoClientId}
                onChange={(e) => setRsoClientId(e.target.value)}
              />
              <input
                type="number"
                min={1024}
                max={65535}
                className="search-input"
                style={{ width: 76, paddingLeft: 8, height: 32, fontSize: 12 }}
                value={rsoPort}
                onChange={(e) => setRsoPort(e.target.value)}
                title="Port lokalnego callbacku OAuth"
              />
              <button
                type="button"
                className="btn btn-xs btn-cyan"
                disabled={!rustBridge.isDesktop || rsoLoggingIn || !rsoClientId.trim()}
                onClick={handleRsoBrowserLogin}
              >
                Połącz teraz
              </button>
              <button
                type="button"
                className="btn btn-xs"
                onClick={() => rustBridge.openExternalUrl('https://developer.riotgames.com/')}
              >
                <ExternalLink size={11} /> Developer Portal
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
