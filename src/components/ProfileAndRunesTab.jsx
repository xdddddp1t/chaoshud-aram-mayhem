import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  RefreshCw,
  SlidersHorizontal,
  Check,
  Image as ImageIcon,
  User,
  RotateCcw,
  Search
} from 'lucide-react';
import { Card, Badge, Button } from './ui';
import { rustBridge } from '../bridge';
import { ALL_CHAMPIONS, ALL_AUGMENTS, getChampionById, getChampionByKey } from '../engine/recommender';
import { getProfileIconUrl, onIconError } from '../utils/ddragon';
import { cn } from '../lib/utils';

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

  // Compute "Dzisiaj / w tej sesji" summary in Rust (`stats_engine.rs`) with instant JS fallback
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
    <div className="tab-view-enter flex flex-col gap-3.5 pb-4">
      {/* 1. CLEAN PROFILE HERO BANNER */}
      <section className="relative rounded-[14px] border border-solid border-[var(--ch-border-mid)] bg-[var(--ch-card)] overflow-hidden min-h-[138px]">
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-cover bg-center opacity-35"
          style={{ backgroundImage: `url(${heroSplash})` }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, rgba(10,12,16,0.92) 0%, rgba(10,12,16,0.72) 55%, rgba(10,12,16,0.88) 100%)'
          }}
        />
        <div className="relative z-10 flex items-center justify-between gap-4 flex-wrap px-5 py-4">
          <div className="flex items-center gap-4 min-w-0">
            <img
              src={avatarUrl}
              alt={riotId}
              className="w-[74px] h-[74px] rounded-[16px] object-cover border-2 border-solid border-[var(--ch-border-strong)] shadow-[0_10px_28px_rgba(0,0,0,0.55)] shrink-0"
              onError={(e) => {
                if (e.currentTarget.src !== lolAvatarUrl) {
                  e.currentTarget.src = lolAvatarUrl;
                } else {
                  onIconError(e);
                }
              }}
            />
            <div className="min-w-0">
              <div className="text-[20px] font-black text-[var(--ch-fg)] leading-tight flex items-center gap-2 flex-wrap">
                <span>{riotId}</span>
                <span className="text-[13px] font-semibold text-[var(--ch-muted)]">· {region}</span>
              </div>
              <div className="text-[12.5px] text-[var(--ch-secondary)] mt-0.5">
                {level ? `Poziom ${level} · ` : ''}ARAM: Mayhem
              </div>
              <div className="flex items-center gap-2 mt-2.5 flex-wrap">
                <Button
                  variant={editorOpen ? 'primary' : 'secondary'}
                  size="sm"
                  className="h-[30px] px-3 text-[12px]"
                  onClick={() => setEditorOpen((v) => !v)}
                >
                  <SlidersHorizontal size={13} />
                  {editorOpen ? 'Zamknij edytor LoL' : 'Personalizuj profil LoL'}
                </Button>
                <Button
                  variant="secondary"
                  size="icon"
                  className="w-[30px] h-[30px]"
                  disabled={loading || !rustBridge.isDesktop}
                  onClick={() => loadAccount(true)}
                  title="Odśwież z klienta LoL"
                >
                  <RefreshCw size={13} className={loading ? 'ch-spin' : ''} />
                </Button>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {[
              {
                val: stats.wr != null ? `${stats.wr}%` : '—',
                lbl: 'Winrate',
                tone: stats.wr != null && stats.wr >= 50 ? 'text-[#6ee7b7]' : 'text-[var(--ch-fg)]'
              },
              { val: stats.avgKda, lbl: 'Śr. KDA', tone: 'text-[var(--ch-fg)]' },
              { val: stats.totalGames, lbl: 'Mecze', tone: 'text-[var(--ch-fg)]' }
            ].map((tile) => (
              <div
                key={tile.lbl}
                className="min-w-[82px] rounded-[11px] border border-solid border-white/10 bg-black/45 px-3 py-2 text-center backdrop-blur-[4px]"
              >
                <div className={cn('text-[18px] font-black tabular-nums leading-tight', tile.tone)}>
                  {tile.val}
                </div>
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ch-muted)] mt-0.5">
                  {tile.lbl}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* OPTIONAL COLLAPSIBLE LOL CLIENT PROFILE EDITOR */}
      {editorOpen && (
        <Card className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="flex flex-col gap-2.5 min-w-0">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 text-[11.5px] font-extrabold uppercase tracking-[0.05em] text-[var(--ch-muted)]">
                <ImageIcon size={12} /> Tło profilu LoL
              </span>
              <div className="flex items-center gap-1.5 h-[28px] w-[170px] rounded-[8px] border border-solid border-[var(--ch-border-mid)] bg-[var(--ch-canvas)] px-2">
                <Search size={12} className="text-[var(--ch-muted)] shrink-0" />
                <input
                  placeholder="Bohater..."
                  value={bgSearch}
                  onChange={(e) => setBgSearch(e.target.value)}
                  className="flex-1 min-w-0 border-0 bg-transparent text-[11.5px] text-[var(--ch-fg)] placeholder:text-[var(--ch-muted)] outline-none"
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {filteredBgChamps.slice(0, 10).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setBgChampId(c.id)}
                  className={cn(
                    'h-[26px] px-2.5 rounded-[7px] border border-solid text-[11px] font-bold cursor-pointer transition-colors',
                    c.id === bgChampId
                      ? 'border-[var(--ch-accent)] bg-[var(--ch-accent)] text-[var(--ch-accent-fg)]'
                      : 'border-[var(--ch-border-mid)] bg-[var(--ch-elevated)] text-[var(--ch-secondary)] hover:text-[var(--ch-fg)]'
                  )}
                >
                  {c.name}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {(champSkins.length > 0
                ? champSkins
                : [{ id: Number(bgChamp?.key || 1) * 1000, skinNum: 0, name: bgChamp?.name || 'Klasyczny' }]
              )
                .slice(0, 6)
                .map((sk) => (
                  <Button
                    key={sk.id}
                    variant="secondary"
                    size="sm"
                    disabled={!connected || saving === 'bg'}
                    onClick={() =>
                      runAction('bg', () => rustBridge.setProfileBackground(sk.id), 'Zmieniono tło profilu')
                    }
                  >
                    <Check size={11} /> {sk.name}
                  </Button>
                ))}
            </div>
          </div>

          <div className="flex flex-col gap-2.5 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11.5px] font-extrabold uppercase tracking-[0.05em] text-[var(--ch-muted)]">
                <User size={12} /> Status i Ikona LoL
              </span>
              <Button
                variant="secondary"
                size="sm"
                className="h-[26px] px-2.5 text-[11px]"
                disabled={!connected || saving === 'ux'}
                onClick={() =>
                  runAction('ux', () => rustBridge.restartClientUx(), 'Zrestartowano UX klienta LoL')
                }
              >
                <RotateCcw size={11} /> Restart UX
              </Button>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="inline-flex items-center gap-0.5 rounded-[8px] border border-solid border-[var(--ch-border)] bg-[var(--ch-canvas)] p-[3px]">
                {[
                  ['chat', 'Online'],
                  ['away', 'Zaraz wracam'],
                  ['offline', 'Offline']
                ].map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setAvailDraft(id)}
                    className={cn(
                      'h-[26px] px-2.5 rounded-[6px] border-0 text-[11.5px] font-bold cursor-pointer transition-colors whitespace-nowrap',
                      availDraft === id
                        ? 'bg-[var(--ch-accent)] text-[var(--ch-accent-fg)]'
                        : 'bg-transparent text-[var(--ch-secondary)] hover:text-[var(--ch-fg)]'
                    )}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <Button
                variant="primary"
                size="sm"
                className="h-[32px] px-3 text-[12px]"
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
              </Button>
            </div>

            <input
              placeholder="Opis statusu w kliencie LoL..."
              maxLength={80}
              value={statusDraft}
              onChange={(e) => setStatusDraft(e.target.value)}
              className="h-[34px] w-full rounded-ch-ctrl border border-solid border-[var(--ch-border-mid)] bg-[var(--ch-canvas)] px-3 text-[12.5px] text-[var(--ch-fg)] placeholder:text-[var(--ch-muted)] outline-none focus-visible:border-[var(--ch-accent)] box-border"
            />

            {ownedIcons.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                {ownedIcons.slice(0, 8).map((ico) => (
                  <button
                    key={ico.id}
                    type="button"
                    disabled={!connected || saving === 'icon'}
                    title={`Ustaw ikonę #${ico.id}`}
                    onClick={() => runAction('icon', () => rustBridge.setProfileIcon(ico.id), 'Zmieniono ikonę')}
                    className="p-0 border border-solid border-[var(--ch-border-mid)] rounded-[8px] overflow-hidden cursor-pointer bg-transparent hover:border-[var(--ch-accent)] transition-colors disabled:opacity-45"
                  >
                    <img
                      src={getProfileIconUrl(ico.id)}
                      alt=""
                      className="w-[30px] h-[30px] block object-cover"
                      onError={onIconError}
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        </Card>
      )}

      {/* 1b. FULL-WIDTH RUST-POWERED SESSION SUMMARY BANNER */}
      <Card className="p-4 flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[11.5px] font-extrabold uppercase tracking-[0.06em] text-[var(--ch-muted)]">
            Dzisiaj / w tej sesji (ostatnie 12h)
          </span>
          {sessionSummary?.games > 0 && (
            <Badge variant="default" className="h-[22px] text-[11px]">
              {sessionSummary.wins}W – {sessionSummary.losses}L
            </Badge>
          )}
        </div>
        {!sessionSummary || sessionSummary.games === 0 ? (
          <div className="text-[12px] text-[var(--ch-muted)]">
            Rozegraj pierwszy mecz w tej sesji — tutaj pojawi się bilans W/L, WR%, najlepszy bohater i najczęstsza karta.
          </div>
        ) : (() => {
          const bestCh = sessionSummary.bestChampionId ? getChampionById(sessionSummary.bestChampionId) : null;
          const topAug = sessionSummary.topAugmentId
            ? ALL_AUGMENTS.find((a) => a.id === sessionSummary.topAugmentId)
            : null;
          return (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              <div className="rounded-[10px] border border-solid border-[var(--ch-border)] bg-[var(--ch-canvas)] px-3 py-2.5 flex flex-col gap-1">
                <span
                  className={cn(
                    'text-[18px] font-black tabular-nums leading-tight',
                    (sessionSummary.winrate ?? 0) >= 50 ? 'text-[#6ee7b7]' : 'text-[#fca5a5]'
                  )}
                >
                  {sessionSummary.winrate != null ? `${sessionSummary.winrate}%` : '—'}
                </span>
                <span className="text-[11px] text-[var(--ch-muted)]">
                  Winrate ({sessionSummary.games} gier)
                </span>
              </div>
              <div className="rounded-[10px] border border-solid border-[var(--ch-border)] bg-[var(--ch-canvas)] px-3 py-2.5 flex flex-col gap-1">
                <span className="text-[18px] font-black text-[var(--ch-fg)] tabular-nums leading-tight">
                  {sessionSummary.avgKda || '—'}
                </span>
                <span className="text-[11px] text-[var(--ch-muted)]">Śr. KDA w sesji</span>
              </div>
              <div className="rounded-[10px] border border-solid border-[var(--ch-border)] bg-[var(--ch-canvas)] px-3 py-2.5 flex flex-col gap-1 justify-center">
                <div className="flex items-center gap-2 min-w-0">
                  {bestCh && (
                    <img
                      src={bestCh.icon}
                      alt={bestCh.name}
                      className="w-6 h-6 rounded-[6px] object-cover shrink-0"
                      onError={onIconError}
                    />
                  )}
                  <span className="text-[13px] font-bold text-[var(--ch-fg)] truncate">
                    {bestCh ? `${bestCh.name} (${sessionSummary.bestChampionWr}%)` : '—'}
                  </span>
                </div>
                <span className="text-[11px] text-[var(--ch-muted)]">Najlepszy bohater</span>
              </div>
              <div className="rounded-[10px] border border-solid border-[var(--ch-border)] bg-[var(--ch-canvas)] px-3 py-2.5 flex flex-col gap-1 justify-center">
                <div className="flex items-center gap-2 min-w-0">
                  {topAug?.icon && (
                    <img
                      src={topAug.icon}
                      alt=""
                      className="w-6 h-6 rounded-[6px] object-cover shrink-0"
                      onError={onIconError}
                    />
                  )}
                  <span className="text-[13px] font-bold text-[var(--ch-fg)] truncate">
                    {topAug ? `${topAug.namePl || topAug.name} (×${sessionSummary.topAugmentGames})` : '—'}
                  </span>
                </div>
                <span className="text-[11px] text-[var(--ch-muted)]">Najczęstsza karta</span>
              </div>
            </div>
          );
        })()}
      </Card>

      {/* 2. NAJCZĘŚCIEJ GRANE */}
      <Card className="p-4 flex flex-col gap-2.5">
        <span className="text-[11.5px] font-extrabold uppercase tracking-[0.06em] text-[var(--ch-muted)]">
          Najczęściej grane
        </span>
        {stats.topChamps.length === 0 ? (
          <div className="text-[12px] text-[var(--ch-muted)]">
            Zagraj kilka meczów ARAM: Mayhem, aby zobaczyć top bohaterów.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {stats.topChamps.map((tc) => (
              <div
                key={tc.champ.id}
                className="flex items-center gap-3 rounded-[10px] border border-solid border-[var(--ch-border)] bg-[var(--ch-canvas)] px-3 py-2.5"
              >
                <img
                  src={tc.champ.icon}
                  alt={tc.champ.name}
                  className="w-10 h-10 rounded-[9px] object-cover border border-solid border-[var(--ch-border-mid)] shrink-0"
                  onError={onIconError}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-bold text-[var(--ch-fg)] truncate">
                    {tc.champ.name}
                  </div>
                  <div className="text-[11.5px] text-[var(--ch-muted)] tabular-nums">
                    {tc.games} gier · KDA {tc.avgKda}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0 w-[56px]">
                  <span
                    className={cn(
                      'text-[12.5px] font-extrabold tabular-nums',
                      tc.wr == null
                        ? 'text-[var(--ch-muted)]'
                        : tc.wr >= 50
                        ? 'text-[#6ee7b7]'
                        : 'text-[#f87171]'
                    )}
                  >
                    {tc.wr != null ? `${tc.wr}%` : '—'}
                  </span>
                  {tc.wr != null && (
                    <div className="w-full h-[4px] rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full"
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
      </Card>
    </div>
  );
}

export default React.memo(ProfileAndRunesTab);
