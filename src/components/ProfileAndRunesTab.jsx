import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  RefreshCw,
  SlidersHorizontal,
  X,
  Check,
  Image as ImageIcon,
  User,
  RotateCcw,
  Search
} from 'lucide-react';
import { rustBridge } from '../bridge';
import { ALL_CHAMPIONS, ALL_AUGMENTS, getChampionById, getChampionByKey } from '../engine/recommender';
import { getProfileIconUrl, onIconError } from '../utils/ddragon';

const CACHE = { account: null, fetchedAt: 0, icons: [] };

function splashUrlFromSkinId(skinId) {
  const sid = Number(skinId || 0);
  if (sid < 1000) return null;
  const ch = getChampionByKey(Math.floor(sid / 1000));
  if (!ch?.id) return null;
  return `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${ch.id}_${sid % 1000}.jpg`;
}

function ProfileAndRunesTab({
  champion,
  leagueConnected,
  leagueProfile = null,
  settings = null,
  personalProfile = null,
  matchHistory = [],
  summonerInfo = null,
  onToast
}) {
  const [account, setAccount] = useState(() => CACHE.account);
  const [loading, setLoading] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [saving, setSaving] = useState('');

  // Compact Profile Editor (Background Splash + Owned Icons + Presence — NO Titles/Medallions)
  const [bgChampId, setBgChampId] = useState(champion?.id || 'Ahri');
  const [bgSearch, setBgSearch] = useState('');
  const [champSkins, setChampSkins] = useState([]);
  const [ownedIcons, setOwnedIcons] = useState(() => CACHE.icons);
  const [availDraft, setAvailDraft] = useState('chat');
  const [statusDraft, setStatusDraft] = useState('');

  const loadAccount = useCallback(
    async (force = false) => {
      if (!rustBridge.isDesktop) return;
      if (!force && CACHE.account?.connected && Date.now() - CACHE.fetchedAt < 15000) {
        setAccount(CACHE.account);
        return;
      }
      setLoading(true);
      try {
        const res = await rustBridge.getRiotAccountDetails();
        if (res?.connected || !leagueConnected) {
          setAccount(res);
          if (res?.connected) {
            CACHE.account = res;
            CACHE.fetchedAt = Date.now();
            setAvailDraft(res.availability || 'chat');
            setStatusDraft(res.statusMessage || '');
          }
        }
      } finally {
        setLoading(false);
      }
    },
    [leagueConnected]
  );

  useEffect(() => {
    loadAccount(false);
  }, [leagueConnected, loadAccount]);

  useEffect(() => {
    if (!editorOpen || !rustBridge.isDesktop || !account?.connected) return;
    if (ownedIcons.length === 0) {
      rustBridge.getOwnedIcons().then((list) => {
        if (Array.isArray(list) && list.length > 0) {
          CACHE.icons = list;
          setOwnedIcons(list);
        }
      });
    }
  }, [editorOpen, account?.connected, ownedIcons.length]);

  const bgChamp = useMemo(
    () => ALL_CHAMPIONS.find((c) => c.id === bgChampId) || ALL_CHAMPIONS[0],
    [bgChampId]
  );

  useEffect(() => {
    if (!editorOpen || !rustBridge.isDesktop || !account?.connected) return;
    const key = Number(bgChamp?.key || 0);
    if (key <= 0) return;
    let alive = true;
    rustBridge.getChampionBgSkins(key).then((list) => {
      if (alive && Array.isArray(list)) setChampSkins(list);
    });
    return () => {
      alive = false;
    };
  }, [editorOpen, account?.connected, bgChamp]);

  const filteredBgChamps = useMemo(() => {
    const q = bgSearch.trim().toLowerCase();
    return (q ? ALL_CHAMPIONS.filter((c) => c.name.toLowerCase().includes(q)) : ALL_CHAMPIONS).slice(0, 18);
  }, [bgSearch]);

  // Aggregate personal stats + top champs (same clean rules as Lobby: hide WR under 5 rated games)
  const stats = useMemo(() => {
    const byChamp = personalProfile?.byChampion || {};
    let totalGames = 0;
    let ratedGames = 0;
    let wins = 0;
    let kdaSum = 0;
    const entries = Object.entries(byChamp);
    for (const [, st] of entries) {
      totalGames += st.games || 0;
      ratedGames += st.ratedGames || 0;
      wins += st.wins || 0;
      kdaSum += st.kdaSum || 0;
    }
    const topChamps = entries
      .sort((a, b) => (b[1].games || 0) - (a[1].games || 0))
      .slice(0, 5)
      .map(([cid, st]) => ({
        champ: getChampionById(cid),
        games: st.games || 0,
        ratedGames: st.ratedGames || 0,
        wr: (st.ratedGames || 0) > 0 ? Math.round((st.wins / st.ratedGames) * 100) : null,
        avgKda: st.games > 0 ? (st.kdaSum / st.games).toFixed(1) : '—'
      }))
      .filter((x) => x.champ);

    return {
      totalGames,
      wr: ratedGames >= 5 ? Math.round((wins / ratedGames) * 100) : null,
      avgKda: totalGames > 0 ? (kdaSum / totalGames).toFixed(1) : '—',
      topChamps
    };
  }, [personalProfile]);

  const prof = account?.profile || leagueProfile || null;
  const connected = Boolean(account?.connected && account?.profile);
  const riotId = prof?.riotId || summonerInfo?.riotId || 'Gracz LoL';
  const region = (prof?.region || summonerInfo?.region || 'eune').toUpperCase();
  const level = prof?.summonerLevel || null;
  const iconId = prof?.profileIconId || leagueProfile?.profileIconId || 29;
  const lolAvatarUrl = getProfileIconUrl(iconId);
  const avatarUrl = settings?.discordUser?.avatarUrl || lolAvatarUrl;
  const heroSplash =
    splashUrlFromSkinId(account?.backgroundSkinId) ||
    (stats.topChamps[0]?.champ?.id
      ? `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${stats.topChamps[0].champ.id}_0.jpg`
      : `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${champion?.id || 'Ahri'}_0.jpg`);

  const runAction = async (key, fn, fallbackMsg) => {
    setSaving(key);
    try {
      const res = await fn();
      onToast && onToast(res?.message || fallbackMsg);
      if (res?.ok) loadAccount(true);
    } finally {
      setSaving('');
    }
  };

  const [sessionSummary, setSessionSummary] = useState(null);

  // v0.50 Compute "Dzisiaj / w tej sesji" summary in Rust (`stats_engine.rs`) with instant JS fallback
  useEffect(() => {
    let alive = true;
    const list = Array.isArray(matchHistory) ? matchHistory : [];
    const fallbackCompute = () => {
      const cutoff = Date.now() - 12 * 3600 * 1000;
      let games = 0;
      let wins = 0;
      let losses = 0;
      let kdaSum = 0;
      const cMap = {};
      const aMap = {};
      for (const m of list) {
        const rawTs = Number(m.playedAt || m.timestamp || m.endedAt || 0);
        const tsMs = rawTs > 0 && rawTs < 1e10 ? rawTs * 1000 : rawTs;
        if (tsMs < cutoff) continue;
        const w = m.result === 'Win';
        const l = m.result === 'Lose';
        if (!w && !l) continue;
        games++;
        if (w) wins++;
        else losses++;
        const kda = (Number(m.kills || 0) + Number(m.assists || 0)) / Math.max(1, Number(m.deaths || 0));
        kdaSum += kda;
        if (m.championId) {
          cMap[m.championId] = cMap[m.championId] || { g: 0, w: 0, kda: 0 };
          cMap[m.championId].g++;
          if (w) cMap[m.championId].w++;
          cMap[m.championId].kda += kda;
        }
        for (const aid of m.pickedAugmentIds || []) {
          if (aid) aMap[aid] = (aMap[aid] || 0) + 1;
        }
      }
      const bestC = Object.entries(cMap).sort((a, b) => b[1].w - a[1].w || b[1].kda - a[1].kda)[0];
      const topA = Object.entries(aMap).sort((a, b) => b[1] - a[1])[0];
      return {
        games,
        wins,
        losses,
        winrate: games > 0 ? Math.round((wins / games) * 100) : null,
        avgKda: games > 0 ? (kdaSum / games).toFixed(1) : null,
        bestChampionId: bestC ? bestC[0] : null,
        bestChampionGames: bestC ? bestC[1].g : 0,
        bestChampionWr: bestC ? Math.round((bestC[1].w / Math.max(1, bestC[1].g)) * 100) : null,
        topAugmentId: topA ? topA[0] : null,
        topAugmentGames: topA ? topA[1] : 0
      };
    };

    if (rustBridge.isDesktop && list.length > 0) {
      const payload = list.map((m) => ({
        championId: String(m.championId || ''),
        result: String(m.result || ''),
        kills: Number(m.kills || 0),
        deaths: Number(m.deaths || 0),
        assists: Number(m.assists || 0),
        playedAt: Number(m.playedAt || m.timestamp || m.endedAt || 0),
        pickedAugmentIds: Array.isArray(m.pickedAugmentIds) ? m.pickedAugmentIds : []
      }));
      rustBridge
        .computeSessionSummary(payload, 12 * 3600)
        .then((res) => {
          if (alive) setSessionSummary(res || fallbackCompute());
        })
        .catch(() => {
          if (alive) setSessionSummary(fallbackCompute());
        });
    } else {
      setSessionSummary(fallbackCompute());
    }
    return () => {
      alive = false;
    };
  }, [matchHistory]);

  return (
    <div className="v31-page tab-view-enter">
      {/* 1. CLEAN PROFILE HERO BANNER (1:1 WITH MOCKUP 8. PROFIL) */}
      <section className="v31-prof-hero">
        <div className="v31-prof-splash" style={{ backgroundImage: `url(${heroSplash})` }} aria-hidden="true" />
        <div className="v31-prof-hero-inner">
          <div className="v31-row" style={{ gap: 15 }}>
            <img
              src={avatarUrl}
              alt={riotId}
              className="v31-prof-ava"
              onError={(e) => {
                if (e.currentTarget.src !== lolAvatarUrl) {
                  e.currentTarget.src = lolAvatarUrl;
                } else {
                  onIconError(e);
                }
              }}
            />
            <div>
              <div className="v31-prof-name">
                {riotId} <span className="v31-muted" style={{ fontSize: 13 }}>· {region}</span>
              </div>
              <div className="v31-prof-sub">
                {level ? `Poziom ${level} · ` : ''}ARAM: Mayhem
              </div>
              <div className="v31-row" style={{ marginTop: 9 }}>
                <button
                  type="button"
                  className={`v31-btn ${editorOpen ? 'primary' : ''}`}
                  onClick={() => setEditorOpen((v) => !v)}
                >
                  <SlidersHorizontal size={13} />
                  {editorOpen ? 'Zamknij edytor LoL' : 'Personalizuj profil LoL'}
                </button>
                <button
                  type="button"
                  className="v31-btn"
                  disabled={loading || !rustBridge.isDesktop}
                  onClick={() => loadAccount(true)}
                  title="Odśwież z klienta LoL"
                >
                  <RefreshCw size={13} className={loading ? 'spin-ico' : ''} />
                </button>
              </div>
            </div>
          </div>

          <div className="v31-prof-stats">
            <div className="v31-stat-tile">
              <span className={`v31-stat-val ${stats.wr != null && stats.wr >= 50 ? 'win' : ''}`}>
                {stats.wr != null ? `${stats.wr}%` : '—'}
              </span>
              <span className="v31-stat-lbl">Winrate</span>
            </div>
            <div className="v31-stat-tile">
              <span className="v31-stat-val">{stats.avgKda}</span>
              <span className="v31-stat-lbl">Śr. KDA</span>
            </div>
            <div className="v31-stat-tile">
              <span className="v31-stat-val">{stats.totalGames}</span>
              <span className="v31-stat-lbl">Mecze</span>
            </div>
          </div>
        </div>
      </section>

      {/* OPTIONAL COLLAPSIBLE LOL CLIENT PROFILE EDITOR (NO TITLES/MEDALLIONS) */}
      {editorOpen && (
        <section className="v31-card v31-prof-editor">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="v31-row-between">
              <span className="v31-label">
                <ImageIcon size={12} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                Tło profilu LoL
              </span>
              <div className="v31-search" style={{ width: 170, minWidth: 140 }}>
                <Search size={12} />
                <input
                  placeholder="Bohater..."
                  value={bgSearch}
                  onChange={(e) => setBgSearch(e.target.value)}
                />
              </div>
            </div>

            <div className="v31-row" style={{ gap: 5 }}>
              {filteredBgChamps.slice(0, 10).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`v31-chip ${c.id === bgChampId ? 'active' : ''}`}
                  style={{ height: 26, padding: '0 8px' }}
                  onClick={() => setBgChampId(c.id)}
                >
                  {c.name}
                </button>
              ))}
            </div>

            <div className="v31-row" style={{ gap: 6 }}>
              {(champSkins.length > 0 ? champSkins : [{ id: Number(bgChamp?.key || 1) * 1000, skinNum: 0, name: bgChamp?.name || 'Klasyczny' }])
                .slice(0, 6)
                .map((sk) => (
                  <button
                    key={sk.id}
                    type="button"
                    className="v31-btn"
                    disabled={!connected || saving === 'bg'}
                    onClick={() => runAction('bg', () => rustBridge.setProfileBackground(sk.id), 'Zmieniono tło profilu')}
                  >
                    <Check size={11} /> {sk.name}
                  </button>
                ))}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="v31-row-between">
              <span className="v31-label">
                <User size={12} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                Status i Ikona LoL
              </span>
              <button
                type="button"
                className="v31-btn"
                style={{ height: 26, padding: '0 9px' }}
                disabled={!connected || saving === 'ux'}
                onClick={() => runAction('ux', () => rustBridge.restartClientUx(), 'Zrestartowano UX klienta LoL')}
              >
                <RotateCcw size={11} /> Restart UX
              </button>
            </div>

            <div className="v31-row">
              <div className="v31-seg">
                {[
                  ['chat', 'Online'],
                  ['away', 'Zaraz wracam'],
                  ['offline', 'Offline']
                ].map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    className={`v31-seg-btn ${availDraft === id ? 'active' : ''}`}
                    onClick={() => setAvailDraft(id)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="v31-btn primary"
                disabled={!connected || saving === 'presence'}
                onClick={() =>
                  runAction(
                    'presence',
                    () => rustBridge.updatePresenceStudio(availDraft, statusDraft, 'KEEP', 'I', 'RANKED_SOLO_5x5'),
                    'Zapisano status obecności'
                  )
                }
              >
                Zapisz
              </button>
            </div>

            <input
              className="v31-select"
              style={{ width: '100%' }}
              placeholder="Opis statusu w kliencie LoL..."
              maxLength={80}
              value={statusDraft}
              onChange={(e) => setStatusDraft(e.target.value)}
            />

            {ownedIcons.length > 0 && (
              <div className="v31-row" style={{ gap: 6 }}>
                {ownedIcons.slice(0, 8).map((ico) => (
                  <button
                    key={ico.id}
                    type="button"
                    style={{ padding: 0, border: '1px solid var(--border-2)', borderRadius: 8, overflow: 'hidden', cursor: 'pointer', background: 'none' }}
                    disabled={!connected || saving === 'icon'}
                    title={`Ustaw ikonę #${ico.id}`}
                    onClick={() => runAction('icon', () => rustBridge.setProfileIcon(ico.id), 'Zmieniono ikonę')}
                  >
                    <img src={getProfileIconUrl(ico.id)} alt="" style={{ width: 28, height: 28, display: 'block' }} onError={onIconError} />
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* 1b. v0.55 FULL-WIDTH RUST-POWERED SESSION SUMMARY BANNER (ABOVE 2-COL GRID!) */}
      <section className="v31-card v50-session-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="v31-row-between">
          <span className="v31-label">Dzisiaj / w tej sesji (ostatnie 12h)</span>
          {sessionSummary?.games > 0 && (
            <span className="v31-chip" style={{ height: 22, fontSize: 11 }}>
              {sessionSummary.wins}W – {sessionSummary.losses}L
            </span>
          )}
        </div>
        {!sessionSummary || sessionSummary.games === 0 ? (
          <div className="v31-muted" style={{ fontSize: 12 }}>
            Rozegraj pierwszy mecz w tej sesji — tutaj pojawi się bilans W/L, WR%, najlepszy bohater i najczęstsza karta.
          </div>
        ) : (() => {
          const bestCh = sessionSummary.bestChampionId ? getChampionById(sessionSummary.bestChampionId) : null;
          const topAug = sessionSummary.topAugmentId
            ? ALL_AUGMENTS.find((a) => a.id === sessionSummary.topAugmentId)
            : null;
          return (
            <div className="v50-session-grid">
              <div className="v50-session-kpi">
                <span className="v50-session-val" style={{ color: (sessionSummary.winrate ?? 0) >= 50 ? '#6ee7b7' : '#fca5a5' }}>
                  {sessionSummary.winrate != null ? `${sessionSummary.winrate}%` : '—'}
                </span>
                <span className="v50-session-lbl">Winrate ({sessionSummary.games} gier)</span>
              </div>
              <div className="v50-session-kpi">
                <span className="v50-session-val">{sessionSummary.avgKda || '—'}</span>
                <span className="v50-session-lbl">Śr. KDA w sesji</span>
              </div>
              <div className="v50-session-kpi">
                <div className="v31-row" style={{ gap: 7 }}>
                  {bestCh && (
                    <img src={bestCh.icon} alt={bestCh.name} style={{ width: 24, height: 24, borderRadius: 6 }} onError={onIconError} />
                  )}
                  <span className="v50-session-val" style={{ fontSize: 13 }}>
                    {bestCh ? `${bestCh.name} (${sessionSummary.bestChampionWr}%)` : '—'}
                  </span>
                </div>
                <span className="v50-session-lbl">Najlepszy bohater</span>
              </div>
              <div className="v50-session-kpi">
                <div className="v31-row" style={{ gap: 7 }}>
                  {topAug?.icon && (
                    <img src={topAug.icon} alt="" style={{ width: 24, height: 24, borderRadius: 6 }} onError={onIconError} />
                  )}
                  <span className="v50-session-val" style={{ fontSize: 13 }}>
                    {topAug ? `${topAug.namePl || topAug.name} (×${sessionSummary.topAugmentGames})` : '—'}
                  </span>
                </div>
                <span className="v50-session-lbl">Najczęstsza karta</span>
              </div>
            </div>
          );
        })()}
      </section>

      {/* 2. NAJCZĘŚCIEJ GRANE */}
      <section className="v31-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <span className="v31-label">Najczęściej grane</span>
        {stats.topChamps.length === 0 ? (
          <div className="v31-muted">Zagraj kilka meczów ARAM: Mayhem, aby zobaczyć top bohaterów.</div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 8 }}>
            {stats.topChamps.map((tc) => (
              <div key={tc.champ.id} className="v31-top-champ-row">
                <img src={tc.champ.icon} alt={tc.champ.name} onError={onIconError} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 750, color: 'var(--text-1)' }}>{tc.champ.name}</div>
                  <div className="v31-muted">{tc.games} gier · KDA {tc.avgKda}</div>
                </div>
                <div className="v31-top-wr-col">
                  <span
                    style={{
                      fontSize: 12.5,
                      fontWeight: 800,
                      fontVariantNumeric: 'tabular-nums',
                      color: tc.wr == null ? 'var(--text-3)' : tc.wr >= 50 ? '#6ee7b7' : '#f87171'
                    }}
                  >
                    {tc.wr != null ? `${tc.wr}%` : '—'}
                  </span>
                  {tc.wr != null && (
                    <div className="v31-top-wr-bar">
                      <div
                        className="v31-top-wr-fill"
                        style={{
                          width: `${Math.max(8, Math.min(100, tc.wr))}%`,
                          background: tc.wr >= 50 ? '#34d399' : '#f87171'
                        }}
                      />
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default React.memo(ProfileAndRunesTab);
