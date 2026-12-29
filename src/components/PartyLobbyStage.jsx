import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Crown,
  Plus,
  Play,
  Square,
  Check,
  X,
  Zap,
  Star,
  Eye,
  Users,
  Search,
  Send,
  ExternalLink,
  RefreshCw,
  UserPlus,
  Sparkles,
  Award,
  Lock,
  Unlock,
  Bell,
  Copy,
  LogOut,
  ShieldCheck,
  Radio
} from 'lucide-react';
import { rustBridge } from '../bridge';
import { getChampionById, getChampionByKey } from '../engine/recommender';
import spiritBlossomBg from '../assets/spirit-blossom-lobby.jpg';
import { getProfileIconUrl } from '../utils/ddragon';
import BrandLogo from './BrandLogo';

const DEV_DISCORD_ID = '852669917454139482';
const isDevDiscordId = (id) => String(id || '').trim() === DEV_DISCORD_ID;

function skinIdToSplashUrl(skinId) {
  const sid = Number(skinId || 0);
  if (sid < 1000) return null;
  const ch = getChampionByKey(Math.floor(sid / 1000));
  const skinNum = sid % 1000;
  if (!ch?.id) return null;
  return `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${ch.id}_${skinNum}.jpg`;
}

function buildPlayAramUrl(riotId, region = 'eune') {
  const raw = String(riotId || '').trim();
  const hashIdx = raw.indexOf('#');
  if (hashIdx <= 0 || hashIdx >= raw.length - 1) return null;
  const gameName = raw.slice(0, hashIdx).trim();
  const tagLine = raw.slice(hashIdx + 1).trim();
  if (!gameName || !tagLine) return null;
  const reg = String(region || 'eune').toLowerCase();
  return `https://playaram.gg/en/profile/${encodeURIComponent(reg)}/${encodeURIComponent(gameName)}%23${encodeURIComponent(tagLine)}`;
}

/**
 * v0.63.0 Living Spirit Blossom ARAM Canvas:
 * Gently drifting pink sakura petals + floating spirit-blue motes over blurred Spirit Blossom bridge.
 * Strictly pauses rAF (0% CPU/GPU) when hidden, sleeping in background, or eco mode!
 */
function LobbyAmbientCanvas({ enabled = true, subtle = false }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !enabled) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastFrame = 0;
    let t = 0;
    let width = 0;
    let height = 0;

    const petals = Array.from({ length: subtle ? 10 : 18 }, (_, i) => ({
      x: ((i * 83) % 1000) / 1000,
      y: ((i * 157) % 1000) / 1000,
      vx: 0.00018 + (i % 4) * 0.00006,
      vy: 0.00024 + (i % 5) * 0.00007,
      size: 3.2 + (i % 4) * 1.1,
      rot: i * 0.9,
      vrot: (i % 2 === 0 ? 1 : -1) * (0.012 + (i % 3) * 0.006),
      hue: i % 3 === 0 ? '#fbcfe8' : i % 3 === 1 ? '#f472b6' : '#f9a8d4',
      phase: i * 0.65
    }));

    const motes = Array.from({ length: subtle ? 8 : 14 }, (_, i) => ({
      x: ((i * 131) % 1000) / 1000,
      y: ((i * 211) % 1000) / 1000,
      vx: ((i % 5) - 2) * 0.00005,
      vy: -0.00012 - (i % 4) * 0.00004,
      r: 1.4 + (i % 3) * 0.7,
      hue: i % 2 === 0 ? '#93c5fd' : '#c4b5fd',
      phase: i * 0.85
    }));

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(300, Math.floor(rect.width));
      height = Math.max(200, Math.floor(rect.height));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(canvas);

    const isPaused = () =>
      document.hidden ||
      document.documentElement.classList.contains('app-window-sleeping') ||
      document.documentElement.classList.contains('win-idle') ||
      document.documentElement.classList.contains('no-ui-motion');

    const draw = (now) => {
      rafId = requestAnimationFrame(draw);
      if (isPaused()) return;
      if (now - lastFrame < 36) return;
      lastFrame = now;
      t += 0.012;

      ctx.clearRect(0, 0, width, height);
      const alphaMul = subtle ? 0.55 : 0.85;

      // 1. Drifting pink sakura petals
      for (const p of petals) {
        p.x += p.vx + Math.sin(t + p.phase) * 0.00014;
        p.y += p.vy;
        p.rot += p.vrot;
        if (p.y > 1.05) { p.y = -0.05; p.x = (p.x + 0.27) % 1; }
        if (p.x > 1.05) p.x = -0.05;
        ctx.save();
        ctx.translate(p.x * width, p.y * height);
        ctx.rotate(p.rot);
        ctx.globalAlpha = (0.38 + 0.22 * Math.sin(t * 1.4 + p.phase)) * alphaMul;
        ctx.fillStyle = p.hue;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size, p.size * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 2. Rising spirit-blue glowing motes
      for (const m of motes) {
        m.x += m.vx + Math.cos(t * 0.8 + m.phase) * 0.00006;
        m.y += m.vy;
        if (m.y < -0.04) { m.y = 1.04; m.x = (m.x + 0.37) % 1; }
        if (m.x < -0.04) m.x = 1.04;
        if (m.x > 1.04) m.x = -0.04;
        const pulse = 0.35 + 0.45 * Math.sin(t * 1.8 + m.phase);
        ctx.beginPath();
        ctx.arc(m.x * width, m.y * height, m.r, 0, Math.PI * 2);
        ctx.fillStyle = m.hue;
        ctx.globalAlpha = pulse * 0.55 * alphaMul;
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
    };
  }, [enabled, subtle]);

  if (!enabled) return null;
  return <canvas ref={canvasRef} className="v43-lobby-canvas" aria-hidden="true" />;
}

export default function PartyLobbyStage({
  leagueStatus,
  summonerInfo,
  personalProfile,
  settings,
  onUpdateSettings,
  onToggleRiskAutomation,
  onAcceptMatch,
  onDeclineMatch,
  onToggleQueue,
  onCreateLobby,
  onSendChat,
  onPreviewMatchLayout,
  onPreviewChampSelect,
  onToast,
  sharedRoomCtrl = null,
  simPartySize = 0
}) {
  const [onlineFriends, setOnlineFriends] = useState([]);
  const [loadingFriends, setLoadingFriends] = useState(false);
  const [friendSearch, setFriendSearch] = useState('');
  const [invitedIds, setInvitedIds] = useState({});
  const [friendPreviews, setFriendPreviews] = useState({});
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const searchInputRef = useRef(null);

  // Shared Party Room ("Wspólny Lider") UI popover state — actual room state & keepalive polling live in App.jsx
  // so the room persists across Lobby -> Champ Select -> InGame -> EOG -> Lobby until all members leave!
  const [sharedRoomPopoverOpen, setSharedRoomPopoverOpen] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [roomMaxSlots, setRoomMaxSlots] = useState(5);
  const [roomEveryoneStart, setRoomEveryoneStart] = useState(true);

  const sharedRoom = sharedRoomCtrl?.room || null;
  const myRoomReady = Boolean(sharedRoomCtrl?.myReady);
  const roomBusy = Boolean(sharedRoomCtrl?.busy);
  const isAutoSyncedRoom = Boolean(sharedRoomCtrl?.isAutoSynced);

  // Final hard-dedupe guard for Wspólny Lider popover + Lobby Sync counter + Lobby DEV matching
  const dedupedRoomMembers = useMemo(() => {
    const raw = Array.isArray(sharedRoom?.members) ? sharedRoom.members : [];
    const norm = (v) =>
      String(v || '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
    const out = [];
    for (const item of raw) {
      if (!item) continue;
      const did = item.discordId ? String(item.discordId).trim() : null;
      const m = {
        ...item,
        discordId: did,
        isDev: Boolean(item.isDev || isDevDiscordId(did))
      };
      const mRiot = norm(m.riotName);
      const mLbl = norm(m.label);
      const idx = out.findIndex((e) => {
        if (did && e.discordId && did === e.discordId) return true;
        if (m.puuid && e.puuid && m.puuid === e.puuid) return true;
        const eRiot = norm(e.riotName);
        if (mRiot && eRiot && mRiot === eRiot) return true;
        const eLbl = norm(e.label);
        if (mLbl && eLbl && mLbl === eLbl && mLbl !== 'gracz' && mLbl !== 'lider') return true;
        return false;
      });
      if (idx >= 0) {
        const e = out[idx];
        const mWins =
          m.isSelf !== e.isSelf
            ? Boolean(m.isSelf)
            : String(m.lastSeen || '') !== String(e.lastSeen || '')
            ? String(m.lastSeen || '') > String(e.lastSeen || '')
            : Number(m.slot || 0) > Number(e.slot || 0);
        const winner = mWins ? m : e;
        const loser = mWins ? e : m;
        out[idx] = {
          ...loser,
          ...winner,
          isLeader: Boolean(winner.isLeader || loser.isLeader),
          isDev: Boolean(winner.isDev || loser.isDev),
          discordId: winner.discordId || loser.discordId || null,
          avatarUrl: winner.avatarUrl || loser.avatarUrl || null,
          bgSkinId: winner.bgSkinId || loser.bgSkinId || null
        };
      } else {
        out.push(m);
      }
    }
    return out.sort((a, b) => Number(a.slot || 0) - Number(b.slot || 0));
  }, [sharedRoom?.members]);

  const isSelfDev =
    isDevDiscordId(settings?.discordUser?.id) ||
    Boolean(dedupedRoomMembers.find((m) => m.isSelf)?.isDev);

  const [myBgSplashUrl, setMyBgSplashUrl] = useState(null);

  const isConnected = Boolean(leagueStatus?.connected);
  const isReadyCheck = Boolean(leagueStatus?.readyCheckActive);
  const isInQueue = Boolean(leagueStatus?.inQueue);
  const profile = leagueStatus?.summonerProfile || null;
  const party = leagueStatus?.partyLobby || null;

  const region = (profile?.region || summonerInfo?.region || 'eune').toUpperCase();
  const myRiotId = profile?.riotId || summonerInfo?.riotId || 'Gracz LoL';
  const myName = profile?.gameName || myRiotId.split('#')[0] || 'Ty';
  const myIconId = profile?.profileIconId || 29;
  const lolAvatarUrl = getProfileIconUrl(myIconId);
  const myAvatarUrl = settings?.discordUser?.avatarUrl || lolAvatarUrl;
  const myLevel = profile?.summonerLevel || null;

  // Fetch LoL profile background splash (backgroundSkinId) once when connected
  useEffect(() => {
    if (!rustBridge.isDesktop || !isConnected) {
      setMyBgSplashUrl(null);
      return;
    }
    let alive = true;
    rustBridge
      .getRiotAccountDetails()
      .then((res) => {
        if (!alive) return;
        const sid = Number(res?.backgroundSkinId || 0);
        if (sid >= 1000) {
          const ch = getChampionByKey(Math.floor(sid / 1000));
          const skinNum = sid % 1000;
          if (ch?.id) {
            setMyBgSplashUrl(
              `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${ch.id}_${skinNum}.jpg`
            );
            return;
          }
        }
        setMyBgSplashUrl(null);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isConnected]);

  const refreshOnlineFriends = useCallback(async () => {
    if (!rustBridge.isDesktop || !isConnected) {
      setOnlineFriends([]);
      return;
    }
    setLoadingFriends(true);
    try {
      const list = await rustBridge.getOnlineFriends();
      if (Array.isArray(list)) setOnlineFriends(list);
    } catch (_) {
    } finally {
      setLoadingFriends(false);
    }
  }, [isConnected]);

  // Refresh online friends every 7s ONLY when connected & window focused
  useEffect(() => {
    if (!rustBridge.isDesktop || !isConnected) {
      setOnlineFriends([]);
      return;
    }
    refreshOnlineFriends();
    const id = setInterval(() => {
      if (!document.hidden && document.hasFocus()) {
        refreshOnlineFriends();
      }
    }, 7000);
    return () => clearInterval(id);
  }, [isConnected, refreshOnlineFriends]);

  // v0.50 Canonical 20-game LCU stats for HOST too so BOTH PCs show 100% identical numbers side-by-side!
  const [myCanonicalStats, setMyCanonicalStats] = useState(null);
  useEffect(() => {
    if (!rustBridge.isDesktop || !isConnected || (!profile?.summonerId && !profile?.puuid)) {
      setMyCanonicalStats(null);
      return;
    }
    let alive = true;
    rustBridge
      .getFriendPreview(Number(profile?.summonerId || 0), profile?.puuid || '')
      .then((res) => {
        if (!alive || !res?.ok) return;
        const champs = (res.topChampionKeys || [])
          .map((k, idx) => ({
            champ: getChampionByKey(k),
            points: res.masteryPoints?.[idx] || 0
          }))
          .filter((x) => x.champ);
        setMyCanonicalStats({
          totalGames: Number(res.games || 0),
          wr: typeof res.winrate === 'number' ? res.winrate : null,
          avgKda: res.avgKda || null,
          topChamps: champs
        });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isConnected, profile?.summonerId, profile?.puuid]);

  // Compute YOUR personal ARAM: Mayhem stats (canonical 20-game LCU first, local history fallback when offline)
  const myStats = useMemo(() => {
    if (myCanonicalStats && myCanonicalStats.totalGames > 0) {
      return myCanonicalStats;
    }
    const byChamp = personalProfile?.byChampion || {};
    const entries = Object.entries(byChamp);
    let totalGames = 0;
    let totalWins = 0;
    let ratedGames = 0;
    let kdaSum = 0;
    for (const [, st] of entries) {
      totalGames += st.games || 0;
      totalWins += st.wins || 0;
      ratedGames += st.ratedGames || 0;
      kdaSum += st.kdaSum || 0;
    }
    const topChamps = entries
      .sort((a, b) => (b[1].games || 0) - (a[1].games || 0))
      .slice(0, 3)
      .map(([cid, st]) => ({
        champ: getChampionById(cid),
        games: st.games || 0,
        wr: (st.ratedGames || 0) >= 5 ? Math.round((st.wins / st.ratedGames) * 100) : null
      }))
      .filter((x) => x.champ);

    return {
      totalGames,
      wr: ratedGames >= 5 ? Math.round((totalWins / ratedGames) * 100) : null,
      avgKda: totalGames > 0 ? (kdaSum / totalGames).toFixed(1) : null,
      topChamps
    };
  }, [personalProfile]);

  // v0.43 Hard deduplication of lobby teammates by normalized PUUID -> summonerId -> riotId/gameName
  // Also excludes host's own PUUID/riotId in case LCU briefly omits `isMe` after reconnect/update!
  // v0.63 Dev Lobby Simulator: when simPartySize > 1, fill realistic full player cards to verify 1/2/5 symmetry!
  const otherPartyMembers = useMemo(() => {
    if (simPartySize >= 1) {
      const simCount = Math.max(0, Math.min(4, Number(simPartySize) - 1));
      const mockRoster = [
        { summonerId: -101, puuid: 'sim-1', gameName: 'Kamil', riotId: 'Kamil#EUNE', profileIconId: 5367, ready: true, isLeader: false, _simPreview: { loaded: true, winrate: 61, avgKda: '4.2', games: 18, summonerLevel: 412, champs: ['Ahri', 'Lux', 'Ezreal'] } },
        { summonerId: -102, puuid: 'sim-2', gameName: 'Burzyn', riotId: 'Burzyn#xdd', profileIconId: 4901, ready: true, isLeader: false, _simPreview: { loaded: true, winrate: 57, avgKda: '3.6', games: 20, summonerLevel: 328, champs: ['Morgana', 'Jhin', 'Thresh'] } },
        { summonerId: -103, puuid: 'sim-3', gameName: 'Urmog', riotId: 'Urmog#EUNE', profileIconId: 4568, ready: true, isLeader: false, _simPreview: { loaded: true, winrate: 54, avgKda: '3.1', games: 15, summonerLevel: 279, champs: ['Mordekaiser', 'Darius', 'Sett'] } },
        { summonerId: -104, puuid: 'sim-4', gameName: 'Szymon', riotId: 'Szymon#PL', profileIconId: 5801, ready: false, isLeader: false, _simPreview: { loaded: true, winrate: 63, avgKda: '4.8', games: 20, summonerLevel: 504, champs: ['Jinx', 'Caitlyn', 'Kaisa'] } }
      ];
      return mockRoster.slice(0, simCount);
    }
    const members = party?.members || [];
    const myPuuid = String(profile?.puuid || '').trim().toLowerCase();
    const mySummId = Number(profile?.summonerId || 0);
    const myRiotNorm = String(myRiotId || '').trim().toLowerCase();
    const seenPuuids = new Set();
    const seenSummIds = new Set();
    const seenNames = new Set();
    const out = [];
    for (const m of members) {
      if (!m || m.isMe) continue;
      const p = String(m.puuid || '').trim().toLowerCase();
      const sid = Number(m.summonerId || 0);
      const rNorm = String(m.riotId || m.gameName || '').trim().toLowerCase();
      if (myPuuid && p && p === myPuuid) continue;
      if (mySummId > 0 && sid > 0 && sid === mySummId) continue;
      if (myRiotNorm && rNorm && rNorm === myRiotNorm) continue;
      if (p && seenPuuids.has(p)) continue;
      if (sid > 0 && seenSummIds.has(sid)) continue;
      if (rNorm && seenNames.has(rNorm)) continue;
      if (p) seenPuuids.add(p);
      if (sid > 0) seenSummIds.add(sid);
      if (rNorm) seenNames.add(rNorm);
      out.push(m);
      if (out.length >= 4) break;
    }
    return out;
  }, [party, profile?.puuid, profile?.summonerId, myRiotId, simPartySize]);

  // Always place filled teammates closest to the center host card, expanding symmetrically outward:
  // 1st -> Inner Left, 2nd -> Inner Right, 3rd -> Outer Left, 4th -> Outer Right!
  const leftSlots = [otherPartyMembers[2] || null, otherPartyMembers[0] || null];
  const rightSlots = [otherPartyMembers[1] || null, otherPartyMembers[3] || null];
  const filledPartyCount = 1 + otherPartyMembers.length;

  const partyIdsSet = useMemo(
    () => new Set((party?.members || []).map((m) => Number(m.summonerId))),
    [party]
  );

  const trustedPuuidsSet = useMemo(
    () => new Set(Array.isArray(settings?.trustedFriendPuuids) ? settings.trustedFriendPuuids : []),
    [settings?.trustedFriendPuuids]
  );

  const handleToggleTrustedFriend = useCallback(
    (friend) => {
      if (!friend?.puuid || !onUpdateSettings) return;
      const cur = Array.isArray(settings?.trustedFriendPuuids) ? settings.trustedFriendPuuids : [];
      const curLabels = { ...(settings?.trustedFriendLabels || {}) };
      const exists = cur.includes(friend.puuid);
      const next = exists ? cur.filter((p) => p !== friend.puuid) : [...cur, friend.puuid];
      if (exists) delete curLabels[friend.puuid];
      else if (friend.gameName) curLabels[friend.puuid] = friend.gameName;
      onUpdateSettings({ ...settings, trustedFriendPuuids: next, trustedFriendLabels: curLabels });
      onToast &&
        onToast(
          exists
            ? `Usunięto ${friend.gameName} z zaufanych znajomych`
            : `Dodano ${friend.gameName} do zaufanych znajomych (Auto-Invite / Auto-Join)`
        );
    },
    [settings, onUpdateSettings, onToast]
  );

  // Shared Party Room ("Wspólny Lider") actions — delegated to App.jsx persistent controller
  const handleCreateSharedRoom = () =>
    sharedRoomCtrl?.onCreate && sharedRoomCtrl.onCreate(roomMaxSlots, roomEveryoneStart);

  const handleJoinSharedRoom = async (e) => {
    if (e) e.preventDefault();
    if (!sharedRoomCtrl?.onJoin) return;
    const ok = await sharedRoomCtrl.onJoin(joinCodeInput);
    if (ok) setJoinCodeInput('');
  };

  const handleSharedRoomAction = (actionType) =>
    sharedRoomCtrl?.onAction && sharedRoomCtrl.onAction(actionType);

  const handleToggleSharedReady = () =>
    sharedRoomCtrl?.onToggleReady && sharedRoomCtrl.onToggleReady();

  const handleConfigureSharedRoom = (patch) =>
    sharedRoomCtrl?.onConfigure && sharedRoomCtrl.onConfigure(patch);

  const handleLeaveSharedRoom = () =>
    sharedRoomCtrl?.onLeave && sharedRoomCtrl.onLeave();

  const filteredFriends = useMemo(() => {
    const q = friendSearch.trim().toLowerCase();
    return onlineFriends.filter((f) => {
      if (!q) return true;
      return (
        (f.gameName || '').toLowerCase().includes(q) ||
        (f.riotId || '').toLowerCase().includes(q)
      );
    });
  }, [onlineFriends, friendSearch]);

  const handleInvite = async (friend) => {
    if (!friend?.summonerId) return;
    setInvitedIds((prev) => ({ ...prev, [friend.summonerId]: 'sending' }));
    const res = await rustBridge.inviteFriend(friend.summonerId);
    if (res?.ok) {
      setInvitedIds((prev) => ({ ...prev, [friend.summonerId]: 'sent' }));
      onToast && onToast(`Wysłano zaproszenie do ${friend.gameName}!`);
      setTimeout(() => {
        setInvitedIds((prev) => {
          const next = { ...prev };
          delete next[friend.summonerId];
          return next;
        });
      }, 6000);
    } else {
      setInvitedIds((prev) => {
        const next = { ...prev };
        delete next[friend.summonerId];
        return next;
      });
      onToast && onToast(res?.message || 'Nie udało się wysłać zaproszenia');
    }
  };

  const handleInspectMember = useCallback(
    async (member) => {
      if (!member?.summonerId || !rustBridge.isDesktop) return;
      setFriendPreviews((prev) => {
        if (prev[member.summonerId]?.loaded || prev[member.summonerId]?.loading) return prev;
        return {
          ...prev,
          [member.summonerId]: { loading: true, loaded: false, champs: [] }
        };
      });
      try {
        const res = await rustBridge.getFriendPreview(member.summonerId, member.puuid || '');
        const champs = (res?.topChampionKeys || [])
          .map((k, idx) => ({
            champ: getChampionByKey(k),
            points: res?.masteryPoints?.[idx] || 0
          }))
          .filter((x) => x.champ);
        setFriendPreviews((prev) => ({
          ...prev,
          [member.summonerId]: {
            loading: false,
            loaded: true,
            champs,
            bgSkinId: Number(res?.backgroundSkinId || 0) >= 1000 ? Number(res.backgroundSkinId) : null,
            summonerLevel: Number(res?.summonerLevel || 0) > 0 ? Number(res.summonerLevel) : null,
            winrate: typeof res?.winrate === 'number' ? res.winrate : null,
            avgKda: res?.avgKda || null,
            games: Number(res?.games || 0)
          }
        }));
      } catch (_) {
        setFriendPreviews((prev) => ({
          ...prev,
          [member.summonerId]: {
            loading: false,
            loaded: true,
            champs: [],
            bgSkinId: null,
            summonerLevel: null,
            winrate: null,
            avgKda: null,
            games: 0
          }
        }));
      }
    },
    []
  );

  // Auto-load teammate top champions in background so we never render an empty "Ulubione postacie" pill
  useEffect(() => {
    if (!rustBridge.isDesktop || !isConnected || otherPartyMembers.length === 0) return;
    for (const member of otherPartyMembers) {
      if (member?.summonerId && !friendPreviews[member.summonerId]) {
        handleInspectMember(member);
      }
    }
  }, [isConnected, otherPartyMembers, friendPreviews, handleInspectMember]);

  const handleSendChatText = async (text) => {
    const clean = String(text || '').trim();
    if (!clean || sendingChat || !party) return;
    setSendingChat(true);
    try {
      const res = await (onSendChat ? onSendChat(clean) : rustBridge.sendLobbyChat(clean));
      if (res?.ok) {
        setChatInput('');
      } else if (!onSendChat && onToast) {
        onToast(res?.message || 'Nie udało się wysłać wiadomości na czat pokoju');
      }
    } finally {
      setSendingChat(false);
    }
  };

  const formatQueueTime = (sec) => {
    const m = Math.floor((sec || 0) / 60);
    const s = (sec || 0) % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const renderFriendSlot = (member, slotKey) => {
    if (!member) {
      return (
        <button
          key={slotKey}
          type="button"
          className="party-slot-empty"
          onClick={() => searchInputRef.current?.focus()}
          title="Zaproś znajomego z listy online po prawej"
        >
          <span className="party-plus-ring">
            <Plus size={18} />
          </span>
          <span className="party-slot-hint">Zaproś</span>
        </button>
      );
    }
    const preview = member._simPreview
      ? {
          ...member._simPreview,
          champs: (member._simPreview.champs || [])
            .map((cid) => ({ champ: getChampionById(cid), points: 120000 }))
            .filter((x) => x.champ)
        }
      : friendPreviews[member.summonerId];
    const matchedFriend = onlineFriends.find(
      (f) =>
        (member.summonerId && Number(f.summonerId) === Number(member.summonerId)) ||
        (member.puuid && f.puuid && f.puuid === member.puuid)
    );
    const isPlaceholderName = !member.gameName || /^Gracz\s*#\d+$/i.test(member.gameName.trim());
    const resolvedRiotId =
      (member.riotId && member.riotId.includes('#') ? member.riotId : null) ||
      (matchedFriend?.riotId && matchedFriend.riotId.includes('#') ? matchedFriend.riotId : null) ||
      member.riotId ||
      '';
    const baseNick =
      (!isPlaceholderName && member.gameName) ||
      matchedFriend?.gameName ||
      (resolvedRiotId ? resolvedRiotId.split('#')[0] : '') ||
      '';

    // Match friend with ChaosHub Shared Room presence to display their Discord avatar, name & global DEV rank!
    const otherRoomMembers = dedupedRoomMembers.filter((rm) => !rm.isSelf);
    const normStr = (s) =>
      String(s || '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
    const riotNickPart = resolvedRiotId ? resolvedRiotId.split('#')[0] : '';
    const candidateNorms = [baseNick, riotNickPart, member.gameName, matchedFriend?.gameName]
      .map(normStr)
      .filter(Boolean);
    const matchesRoomMember = (rm) => {
      const rmRiot = normStr(rm.riotName);
      const rmLabel = normStr(rm.label);
      return candidateNorms.some((cand) => {
        const cand16 = cand.slice(0, 16);
        return (
          (rmRiot && (rmRiot === cand || rmRiot === cand16 || cand.startsWith(rmRiot))) ||
          (rmLabel && (rmLabel === cand || rmLabel === cand16))
        );
      });
    };
    let matchedRoomMember =
      (candidateNorms.length > 0 && otherRoomMembers.find(matchesRoomMember)) || null;
    if (!matchedRoomMember && otherPartyMembers.length === 1 && otherRoomMembers.length === 1) {
      matchedRoomMember = otherRoomMembers[0];
    }

    const displayName =
      baseNick || matchedRoomMember?.label || member.gameName || 'Sojusznik';
    const lolIconFallback = getProfileIconUrl(member.profileIconId);
    const avatarSrc = matchedRoomMember?.avatarUrl || lolIconFallback;
    const friendBgSplashUrl = skinIdToSplashUrl(
      preview?.bgSkinId || matchedRoomMember?.bgSkinId || 0
    );
    const friendLevel = preview?.summonerLevel || null;
    const friendTag = resolvedRiotId.includes('#') ? `#${resolvedRiotId.split('#')[1]}` : 'ARAM: Mayhem';
    const isChaosHubUser = Boolean(matchedRoomMember);
    const isFriendDev = Boolean(
      matchedRoomMember?.isDev || isDevDiscordId(matchedRoomMember?.discordId)
    );
    const playUrl = buildPlayAramUrl(resolvedRiotId, region.toLowerCase());

    return (
      <div
        key={slotKey}
        className={`party-center-banner v2-host-card party-member-card ${isFriendDev ? 'is-dev-rank' : ''}`}
      >
        {friendBgSplashUrl && (
          <div
            className="party-host-bg-splash"
            aria-hidden="true"
            style={{ backgroundImage: `url(${friendBgSplashUrl})` }}
          />
        )}
        <div className="party-banner-top-glow" />
        <div className="party-banner-crown" style={{ visibility: member.isLeader ? 'visible' : 'hidden' }}>
          <Crown size={16} />
        </div>

        <div className={`party-my-avatar-ring ${isFriendDev ? 'is-dev-ring' : ''}`}>
          <img
            src={avatarSrc}
            alt={displayName}
            className="party-my-avatar"
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = lolIconFallback;
            }}
          />
          {friendLevel && <span className="party-level-pill">{friendLevel}</span>}
          <span className={`party-ready-dot ${member.ready ? 'ready' : ''}`} />
        </div>

        <div className="party-my-name party-name-with-badge" title={resolvedRiotId || displayName}>
          <span className="party-name-ellipsis">{displayName}</span>
          {isFriendDev && (
            <span className="v56-dev-badge" title="Twórca ChaosHub (DEV)">
              <ShieldCheck size={10} /> DEV
            </span>
          )}
          {isChaosHubUser && (
            <span
              className="party-ch-badge v42-ch-badge-lg"
              title="Aktywnie korzysta z ChaosHub"
              aria-label="Użytkownik ChaosHub"
            >
              <BrandLogo size={19} />
            </span>
          )}
          {Boolean(party?.members?.find((m) => m.isMe)?.isLeader) && member.summonerId > 0 && (
            <button
              type="button"
              className="v43-kick-btn"
              title={`Wyrzuć ${displayName} z poczekalni`}
              aria-label={`Wyrzuć ${displayName} z poczekalni`}
              onClick={async (e) => {
                e.stopPropagation();
                const res = await rustBridge.kickLobbyMember(member.summonerId);
                if (onToast) {
                  onToast(
                    res?.ok
                      ? `Wyrzucono ${displayName} z poczekalni.`
                      : res?.message || 'Nie udało się wyrzucić gracza.'
                  );
                }
              }}
            >
              <X size={12} />
            </button>
          )}
        </div>
        <div className="party-my-sub">
          {friendTag} · {region}
        </div>

        <div className="party-my-stats">
          <div className="party-stat-cell">
            <span className="party-stat-val">
              {preview?.winrate != null ? `${preview.winrate}%` : '—'}
            </span>
            <span className="party-stat-lbl">Winrate</span>
          </div>
          <div className="party-stat-cell">
            <span className="party-stat-val">{preview?.avgKda || '—'}</span>
            <span className="party-stat-lbl">Śr. KDA</span>
          </div>
          <div className="party-stat-cell">
            <span className="party-stat-val">
              {preview?.games > 0 ? preview.games : '—'}
            </span>
            <span className="party-stat-lbl">Mecze</span>
          </div>
        </div>

        {preview?.loaded && preview.champs.length > 0 && (
          <div className="party-top-champs v2-fav-circles">
            {preview.champs.map((c) => (
              <div
                key={c.champ.id}
                className="party-fav-circle"
                title={`${c.champ.name}${c.points ? ` (${Math.round(c.points / 1000)}k pkt)` : ''}`}
              >
                <img src={c.champ.icon} alt={c.champ.name} />
              </div>
            ))}
          </div>
        )}

        {playUrl && (
          <a
            href={playUrl}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              rustBridge.openExternalUrl(playUrl);
            }}
            className="party-slot-link"
            style={{ marginTop: 4 }}
          >
            playaram.gg <ExternalLink size={10} />
          </a>
        )}
      </div>
    );
  };

  const myPlayUrl = buildPlayAramUrl(myRiotId, region.toLowerCase());
  const lobbyBgMode = settings?.lobbyBgMode || 'spirit_blossom';
  const lobbyBgOpacity = Math.max(40, Math.min(100, Number(settings?.lobbyBgOpacity ?? 78))) / 100;
  const customBgUrl =
    lobbyBgMode === 'custom' &&
    /^data:image\/(webp|jpeg|png);base64,/i.test(String(settings?.customLobbyBgDataUrl || ''))
      ? settings.customLobbyBgDataUrl
      : '';
  const activeBgImage =
    lobbyBgMode === 'custom' && customBgUrl
      ? customBgUrl
      : lobbyBgMode === 'theme_gradient'
      ? ''
      : spiritBlossomBg;

  return (
    <div className="party-lobby-layout v693-fullbleed-lobby">
      {/* EDGE-TO-EDGE BACKDROP SPANNING 100% OF THE GRA / LOBBY TAB (INCLUDING BEHIND ONLINE PANEL!) */}
      <div className="v31-lobby-ambient v693-lobby-bg-full" aria-hidden="true">
        {activeBgImage ? (
          <div
            className="v63-spirit-bg"
            style={{
              backgroundImage: `url(${activeBgImage})`,
              opacity: lobbyBgOpacity
            }}
          />
        ) : (
          <div
            className="v693-theme-gradient-bg"
            style={{ opacity: lobbyBgOpacity }}
          />
        )}
        <div className="v63-spirit-vignette" />
        <LobbyAmbientCanvas
          enabled={
            lobbyBgMode !== 'theme_gradient' &&
            settings?.enableUiAnimations !== false &&
            settings?.animationLevel !== 'eco'
          }
          subtle={settings?.animationLevel === 'subtle'}
        />
      </div>

      {/* LEFT / CENTER: OPEN CINEMATIC 5-SLOT PARTY FORMATION */}
      <div className="party-stage-panel party-stage-open">
        {/* Top Lobby Meta Strip + Ghost Pill for Pokój · Kod + 1-click Ping */}
        <div className="party-stage-top" style={{ position: 'relative' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span
              className={`dot ${
                isReadyCheck || isInQueue ? 'live' : isConnected ? 'lobby' : ''
              }`}
            />
            <span style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text-1)' }}>
              {party?.queueName || 'ARAM: Mayhem'}
            </span>
            <span className="party-region-pill">{region}</span>
            {isConnected && party && (
              <span style={{ fontSize: 12, color: 'var(--text-3)' }}>
                Grupa {party.members.length}/5
              </span>
            )}
            {sharedRoomCtrl?.lastPing && (
              <span className="v41-ping-banner" role="status">
                <Bell size={11} />
                <span>Ping: {sharedRoomCtrl.lastPing.byLabel}</span>
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {sharedRoom && (
              <button
                type="button"
                className="party-ghost-pill v41-ping-btn"
                onClick={() => sharedRoomCtrl?.onAction && sharedRoomCtrl.onAction('ping')}
                title="Wyślij Ping do wszystkich w pokoju"
              >
                <Bell size={12} />
                <span>Ping</span>
              </button>
            )}
            <button
              type="button"
              className={`party-ghost-pill ${sharedRoomPopoverOpen || sharedRoom ? 'active' : ''}`}
              onClick={() => setSharedRoomPopoverOpen((v) => !v)}
              title={
                isAutoSyncedRoom
                  ? 'Automatyczna synchronizacja pokoju po lobby LoLa (Wspólny Lider + avatary Discord)'
                  : 'Wspólny Lider — automatyczna synchronizacja pokoju z lobby LoLa'
              }
            >
              <Radio size={12} />
              <span>
                {sharedRoom
                  ? isAutoSyncedRoom
                    ? `Lobby Sync · ${dedupedRoomMembers.length || 1}`
                    : `Pokój · ${sharedRoom.code}`
                  : 'Wspólny Lider'}
              </span>
            </button>
            {settings?.developerMode && onPreviewChampSelect && (
              <button type="button" className="party-ghost-pill" onClick={onPreviewChampSelect}>
                <Eye size={12} /> Podgląd Champ Select
              </button>
            )}
            {settings?.developerMode && onPreviewMatchLayout && (
              <button type="button" className="party-ghost-pill" onClick={onPreviewMatchLayout}>
                <Eye size={12} /> Podgląd meczu
              </button>
            )}
          </div>

          {/* POPOVER FOR WSPÓLNY LIDER (ONLY WHEN CLICKED — NEVER CLUTTERS LOBBY!) */}
          {sharedRoomPopoverOpen && (
            <div className="shared-room-popover card-surface">
              <div className="shared-leader-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                  <Radio size={13} color="var(--accent, #f2f3f5)" />
                  <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--text-1)' }}>
                    Wspólny Lider
                  </span>
                  {sharedRoom && (
                    <button
                      type="button"
                      className="shared-room-code-pill"
                      title="Kliknij, aby skopiować kod pokoju"
                      onClick={() => {
                        navigator.clipboard?.writeText(sharedRoom.code).catch(() => {});
                        onToast && onToast(`Skopiowano kod pokoju: ${sharedRoom.code}`);
                      }}
                    >
                      <span>{sharedRoom.code}</span>
                      <Copy size={11} />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  className="icon-btn-sm"
                  onClick={() => setSharedRoomPopoverOpen(false)}
                  aria-label="Zamknij"
                >
                  <X size={13} />
                </button>
              </div>

              {sharedRoom ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className={`pill-btn ${myRoomReady ? 'active' : ''}`}
                      style={{ fontSize: 11.5, padding: '4px 9px' }}
                      onClick={handleToggleSharedReady}
                    >
                      <Check size={11} /> {myRoomReady ? 'Gotowy' : 'Nie gotowy'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs"
                      onClick={() => handleSharedRoomAction('ping')}
                    >
                      <Bell size={11} /> Ping
                    </button>
                    {sharedRoom.canStart && (
                      <button
                        type="button"
                        className="btn btn-xs btn-cyan"
                        onClick={() => handleSharedRoomAction(isInQueue ? 'stop_queue' : 'start_queue')}
                      >
                        {isInQueue ? <X size={11} /> : <Play size={10} fill="currentColor" />}
                        {isInQueue ? 'Stop' : 'Startuj'}
                      </button>
                    )}
                    {sharedRoom.isLeader && (
                      <button
                        type="button"
                        className="icon-btn-sm"
                        onClick={() => handleSharedRoomAction(sharedRoom.locked ? 'unlock' : 'lock')}
                        title={sharedRoom.locked ? 'Odblokuj' : 'Zablokuj'}
                      >
                        {sharedRoom.locked ? <Lock size={12} /> : <Unlock size={12} />}
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-btn-sm"
                      onClick={handleLeaveSharedRoom}
                      title="Opuść pokój"
                    >
                      <LogOut size={12} />
                    </button>
                  </div>

                  <div className="shared-leader-members">
                    {dedupedRoomMembers.map((m) => {
                      const onWl = (sharedRoom.leaderWhitelist || []).includes(m.label);
                      const mIsDev = Boolean(m.isDev || isDevDiscordId(m.discordId));
                      return (
                        <div
                          key={m.discordId || `${m.slot}-${m.label}`}
                          className={`shared-room-member-pill ${m.isSelf ? 'self' : ''} ${m.ready ? 'ready' : ''} ${mIsDev ? 'is-dev' : ''}`}
                        >
                          {m.avatarUrl ? (
                            <img
                              src={m.avatarUrl}
                              alt=""
                              style={{ width: 16, height: 16, borderRadius: '50%', objectFit: 'cover' }}
                            />
                          ) : (
                            <span className={`party-ready-dot ${m.ready ? 'ready' : ''}`} style={{ position: 'static' }} />
                          )}
                          {m.isLeader && <Crown size={11} color="#fbbf24" />}
                          <span>
                            {m.label}
                          </span>
                          {mIsDev && (
                            <span className="v56-dev-badge v56-dev-badge-xs" title="Twórca ChaosHub (DEV)">
                              DEV
                            </span>
                          )}
                          {sharedRoom.isLeader && !m.isLeader && !sharedRoom.everyoneCanStart && (
                            <button
                              type="button"
                              className={`pill-btn ${onWl ? 'active' : ''}`}
                              style={{ fontSize: 10.5, padding: '1px 5px' }}
                              onClick={() => {
                                const cur = sharedRoom.leaderWhitelist || [];
                                const next = onWl ? cur.filter((x) => x !== m.label) : [...cur, m.label];
                                handleConfigureSharedRoom({ leaderWhitelist: next });
                              }}
                            >
                              {onWl ? 'Lider ✓' : '+Lider'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                    {sharedRoom.isLeader && (
                      <button
                        type="button"
                        className={`pill-btn ${sharedRoom.everyoneCanStart ? 'active' : ''}`}
                        style={{ fontSize: 11, padding: '3px 9px', marginLeft: 'auto' }}
                        onClick={() =>
                          handleConfigureSharedRoom({ everyoneCanStart: !sharedRoom.everyoneCanStart })
                        }
                      >
                        Każdy w lobby może startować: {sharedRoom.everyoneCanStart ? 'TAK' : 'NIE'}
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <select
                      className="clean-select"
                      style={{ height: 28, fontSize: 12, padding: '0 8px' }}
                      value={roomMaxSlots}
                      onChange={(e) => setRoomMaxSlots(Number(e.target.value))}
                    >
                      {[2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>
                          Limit {n}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className={`pill-btn ${roomEveryoneStart ? 'active' : ''}`}
                      style={{ fontSize: 11.5, padding: '4px 9px' }}
                      onClick={() => setRoomEveryoneStart((v) => !v)}
                    >
                      Każdy startuje
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs btn-cyan"
                      disabled={roomBusy}
                      onClick={handleCreateSharedRoom}
                    >
                      Utwórz pokój
                    </button>
                  </div>
                  <form onSubmit={handleJoinSharedRoom} style={{ display: 'flex', gap: 6, width: '100%' }}>
                    <input
                      type="text"
                      className="search-input"
                      style={{ flex: 1, minWidth: 0, width: '100%', height: 30, paddingLeft: 10, paddingRight: 10, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.04em' }}
                      placeholder="Kod pokoju (6 znaków)..."
                      maxLength={6}
                      value={joinCodeInput}
                      onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                    />
                    <button type="submit" className="btn btn-xs btn-cyan" style={{ flexShrink: 0 }} disabled={roomBusy || joinCodeInput.trim().length < 6}>
                      Dołącz
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 5-PLAYER PARTY FORMATION: FILLED CARDS EQUAL SIZE & CLOSEST TO CENTER, COMPACT EMPTY SLOTS */}
        <div className="party-formation-stage">
          <div className="party-formation-row" data-party-size={filledPartyCount}>
            {leftSlots.map((m, idx) => renderFriendSlot(m, `left-${idx}`))}

            {/* CENTER HERO BANNER — YOU (VARIANT B: LOL PROFILE SPLASH + EQUAL SIZE WITH TEAMMATES) */}
            <div className={`party-center-banner v2-host-card party-member-card is-self ${isSelfDev ? 'is-dev-rank' : ''}`}>
              {myBgSplashUrl && (
                <div
                  className="party-host-bg-splash"
                  aria-hidden="true"
                  style={{ backgroundImage: `url(${myBgSplashUrl})` }}
                />
              )}
              <div className="party-banner-top-glow" />
              <div
                className="party-banner-crown"
                style={{ visibility: !party || party.isLocalLeader ? 'visible' : 'hidden' }}
              >
                <Crown size={16} />
              </div>

              <div className={`party-my-avatar-ring ${isSelfDev ? 'is-dev-ring' : ''}`}>
                <img
                  src={myAvatarUrl}
                  alt={myName}
                  className="party-my-avatar"
                  onError={(e) => {
                    if (e.currentTarget.src !== lolAvatarUrl) {
                      e.currentTarget.src = lolAvatarUrl;
                    }
                  }}
                />
                {myLevel && <span className="party-level-pill">{myLevel}</span>}
              </div>

              <div className="party-my-name party-name-with-badge">
                <span className="party-name-ellipsis">{myName}</span>
                {isSelfDev && (
                  <span className="v56-dev-badge" title="Twórca ChaosHub (DEV)">
                    <ShieldCheck size={10} /> DEV
                  </span>
                )}
              </div>
              <div className="party-my-sub">
                {myRiotId.includes('#') ? `#${myRiotId.split('#')[1]}` : 'ARAM: Mayhem'} · {region}
              </div>

              {/* Personal Mayhem Stats & Favorite Champions */}
              <div className="party-my-stats">
                <div className="party-stat-cell">
                  <span className="party-stat-val">
                    {myStats.wr != null ? `${myStats.wr}%` : '—'}
                  </span>
                  <span className="party-stat-lbl">Winrate</span>
                </div>
                <div className="party-stat-cell">
                  <span className="party-stat-val">{myStats.avgKda || '—'}</span>
                  <span className="party-stat-lbl">Śr. KDA</span>
                </div>
                <div className="party-stat-cell">
                  <span className="party-stat-val">{myStats.totalGames}</span>
                  <span className="party-stat-lbl">Mecze</span>
                </div>
              </div>

              {myStats.topChamps.length > 0 && (
                <div className="party-top-champs v2-fav-circles">
                  {myStats.topChamps.map((tc) => (
                    <div
                      key={tc.champ.id}
                      className="party-fav-circle"
                      title={`${tc.champ.name}: ${tc.games} gier${tc.wr != null ? ` · ${tc.wr}% WR` : ''}`}
                    >
                      <img src={tc.champ.icon} alt={tc.champ.name} />
                    </div>
                  ))}
                </div>
              )}

              {myPlayUrl && (
                <a
                  href={myPlayUrl}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    rustBridge.openExternalUrl(myPlayUrl);
                  }}
                  className="party-slot-link"
                  style={{ marginTop: 4 }}
                >
                  playaram.gg <ExternalLink size={10} />
                </a>
              )}
            </div>

            {rightSlots.map((m, idx) => renderFriendSlot(m, `right-${idx}`))}
          </div>

          {/* CENTERED QUEUE / READY-CHECK CTA DIRECTLY BELOW THE EQUAL-HEIGHT PARTY ROW */}
          <div className="party-stage-cta-bar">
            {isReadyCheck ? (
              <div style={{ display: 'flex', gap: 8, width: '100%' }}>
                <button
                  type="button"
                  className="btn btn-cyan party-cta-btn"
                  style={{ flex: 1 }}
                  onClick={onAcceptMatch}
                >
                  <Check size={15} /> AKCEPTUJ
                </button>
                <button
                  type="button"
                  className="btn party-cta-cancel"
                  style={{ width: 44, padding: 0 }}
                  onClick={onDeclineMatch}
                >
                  <X size={15} />
                </button>
              </div>
            ) : isInQueue ? (
              <button
                type="button"
                className="btn party-cta-btn party-cta-cancel"
                onClick={() => onToggleQueue && onToggleQueue(false)}
              >
                <X size={14} /> ANULUJ · {formatQueueTime(leagueStatus.queueTime)}
              </button>
            ) : party ? (
              <button
                type="button"
                className="btn btn-cyan party-cta-btn"
                disabled={!isConnected}
                onClick={() => onToggleQueue && onToggleQueue(true)}
              >
                <Play size={13} fill="currentColor" /> SZUKAJ ROZGRYWKI
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-cyan party-cta-btn"
                disabled={!isConnected}
                onClick={() =>
                  onCreateLobby ? onCreateLobby() : onToggleQueue && onToggleQueue(true)
                }
              >
                <Sparkles size={13} />
                {isConnected ? 'OTWÓRZ POKÓJ MAYHEM' : 'URUCHOM KLIENTA LOL'}
              </button>
            )}
          </div>
        </div>

        {/* CLEAN LOBBY CHAT BAR (ONLY WHEN IN AN ACTIVE PARTY ROOM) */}
        {party && (
          <div className="party-chat-bar">
            <form
              className="party-chat-form"
              onSubmit={(e) => {
                e.preventDefault();
                handleSendChatText(chatInput);
              }}
            >
              <input
                type="text"
                className="search-input"
                style={{ paddingLeft: 10, height: 32, fontSize: 12 }}
                placeholder="Napisz wiadomość na czacie pokoju..."
                value={chatInput}
                disabled={sendingChat}
                onChange={(e) => setChatInput(e.target.value)}
                maxLength={160}
              />
              <button
                type="submit"
                className="btn btn-xs btn-cyan"
                style={{ height: 32, padding: '0 12px' }}
                disabled={sendingChat || !chatInput.trim()}
              >
                <Send size={12} /> Wyślij
              </button>
            </form>
          </div>
        )}
      </div>

      {/* RIGHT SIDEBAR: ONLINE FRIENDS LIST (SPOŁECZNOŚĆ — ON-LINE) */}
      <div className="party-friends-panel card-surface">
        <div className="section-head" style={{ marginBottom: 8 }}>
          <span className="section-title" style={{ fontSize: 12.5 }}>
            <Users size={13} /> Online ({onlineFriends.length})
          </span>
          <button
            type="button"
            className="icon-btn-sm"
            onClick={refreshOnlineFriends}
            disabled={!isConnected || loadingFriends}
            title="Odśwież listę znajomych online"
          >
            <RefreshCw size={12} className={loadingFriends ? 'spin-ico' : ''} />
          </button>
        </div>

        <div className="search-wrap" style={{ marginBottom: 8 }}>
          <Search size={13} className="search-icon" />
          <input
            ref={searchInputRef}
            className="search-input"
            style={{ height: 30, fontSize: 11.5 }}
            placeholder="Szukaj znajomego..."
            value={friendSearch}
            onChange={(e) => setFriendSearch(e.target.value)}
          />
        </div>

        <div className="party-friends-list">
          {!isConnected ? (
            <div className="party-friends-empty">
              Uruchom League of Legends, aby zobaczyć znajomych online i zapraszać 1 kliknięciem.
            </div>
          ) : filteredFriends.length === 0 ? (
            <div className="party-friends-empty">
              {onlineFriends.length === 0
                ? 'Brak znajomych online w tej chwili.'
                : 'Brak znajomych pasujących do filtra.'}
            </div>
          ) : (
            filteredFriends.map((f) => {
              const inParty = partyIdsSet.has(Number(f.summonerId));
              const invState = invitedIds[f.summonerId];
              const isInGameFriend = f.availability === 'dnd';
              return (
                <div key={f.summonerId} className="party-friend-row">
                  <div className="party-friend-ava-wrap">
                    <img
                      src={getProfileIconUrl(f.icon)}
                      alt={f.gameName}
                      className="party-friend-ava"
                    />
                    <span
                      className={`party-friend-dot ${
                        f.availability === 'chat'
                          ? 'online'
                          : isInGameFriend
                          ? 'ingame'
                          : 'away'
                      }`}
                    />
                  </div>
                  <div className="party-friend-info">
                    <div className="party-friend-name" title={f.riotId}>
                      {f.gameName}
                    </div>
                    <div className="party-friend-status">
                      {f.availability === 'chat'
                        ? f.product === 'league_of_legends'
                          ? 'Dostępny (LoL)'
                          : 'Online'
                        : isInGameFriend
                        ? 'W grze / zajęty'
                        : 'Zaraz wracam'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    {f.puuid && onUpdateSettings && (
                      <button
                        type="button"
                        className={`trusted-friend-btn ${trustedPuuidsSet.has(f.puuid) ? 'trusted' : ''}`}
                        onClick={() => handleToggleTrustedFriend(f)}
                        title={
                          trustedPuuidsSet.has(f.puuid)
                            ? 'Zaufany znajomy (kliknij, aby usunąć)'
                            : 'Oznacz jako zaufanego znajomego (Auto-Invite / Auto-Join)'
                        }
                      >
                        <ShieldCheck size={12} />
                      </button>
                    )}
                    {inParty ? (
                      <span className="party-in-badge">W grupie</span>
                    ) : (
                      <button
                        type="button"
                        className={`btn btn-xs ${invState === 'sent' ? '' : 'btn-cyan'}`}
                        style={{ padding: '3px 7px', fontSize: 10.5 }}
                        disabled={invState === 'sending' || invState === 'sent'}
                        onClick={() => handleInvite(f)}
                        title={`Zaproś ${f.gameName} do poczekalni`}
                      >
                        {invState === 'sent' ? (
                          <>
                            <Check size={10} /> Wysłano
                          </>
                        ) : (
                          <>
                            <UserPlus size={10} /> Zaproś
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
