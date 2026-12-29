import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Crown,
  Plus,
  Play,
  Check,
  X,
  Eye,
  Users,
  Search,
  Send,
  ExternalLink,
  RefreshCw,
  UserPlus,
  Sparkles,
  Lock,
  Unlock,
  Bell,
  Copy,
  LogOut,
  ShieldCheck,
  Radio
} from 'lucide-react';
import { Badge, Button, Popover, PopoverTrigger, PopoverContent } from './ui';
import { rustBridge } from '../bridge';
import { getChampionById, getChampionByKey } from '../engine/recommender';
import spiritBlossomBg from '../assets/spirit-blossom-lobby.jpg';
import { getProfileIconUrl } from '../utils/ddragon';
import { cn } from '../lib/utils';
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
 * Living Spirit Blossom ARAM Canvas:
 * Gently drifting pink sakura petals + floating spirit-blue motes.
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
  return <canvas ref={canvasRef} className="ch-lobby-canvas" aria-hidden="true" />;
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

  const [sharedRoomPopoverOpen, setSharedRoomPopoverOpen] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [roomMaxSlots, setRoomMaxSlots] = useState(5);
  const [roomEveryoneStart, setRoomEveryoneStart] = useState(true);

  const sharedRoom = sharedRoomCtrl?.room || null;
  const myRoomReady = Boolean(sharedRoomCtrl?.myReady);
  const roomBusy = Boolean(sharedRoomCtrl?.busy);
  const isAutoSyncedRoom = Boolean(sharedRoomCtrl?.isAutoSynced);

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
  }, [personalProfile, myCanonicalStats]);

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

  const handleInspectMember = useCallback(async (member) => {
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
  }, []);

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

  const renderPlayerCard = ({
    key,
    name,
    sub,
    avatarSrc,
    avatarFallback,
    bgSplashUrl,
    level,
    showCrown,
    isSelf = false,
    isDev = false,
    isChaosHubUser = false,
    readyDot = null,
    stats,
    topChamps = [],
    playUrl = null,
    onKick = null,
    titleAttr = ''
  }) => (
    <div
      key={key}
      className={cn(
        'relative flex flex-col items-center justify-between gap-2 rounded-[16px] border border-solid px-2.5 pt-3 pb-3 overflow-hidden box-border min-w-0 min-h-[296px] max-[1220px]:min-h-[264px] max-[1220px]:px-2 max-[1220px]:py-2.5 transition-colors',
        isSelf
          ? 'border-[var(--ch-accent-border)] bg-[rgba(14,16,24,0.72)] shadow-[0_18px_38px_rgba(0,0,0,0.48)]'
          : 'border-white/[0.12] bg-[rgba(12,14,20,0.68)] shadow-[0_14px_30px_rgba(0,0,0,0.4)]',
        isDev && 'ch-dev-card'
      )}
    >
      {bgSplashUrl && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-cover bg-[center_20%] opacity-[0.26] pointer-events-none"
          style={{ backgroundImage: `url(${bgSplashUrl})` }}
        />
      )}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(180deg, rgba(11,13,19,0.28) 0%, rgba(11,13,19,0.78) 58%, rgba(9,10,15,0.94) 100%)'
        }}
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[2px] pointer-events-none"
        style={{
          background: isDev
            ? 'linear-gradient(90deg, transparent, #fbbf24, transparent)'
            : isSelf
            ? 'linear-gradient(90deg, transparent, var(--ch-accent), transparent)'
            : 'linear-gradient(90deg, transparent, rgba(255,255,255,0.28), transparent)'
        }}
      />

      {onKick && (
        <button
          type="button"
          onClick={onKick}
          title={`Wyrzuć ${name} z poczekalni`}
          aria-label={`Wyrzuć ${name} z poczekalni`}
          className="absolute top-2 right-2 z-20 w-[22px] h-[22px] rounded-full border border-solid border-white/15 bg-black/60 text-white/75 hover:bg-[#ef4444]/85 hover:text-white flex items-center justify-center p-0 cursor-pointer transition-colors"
        >
          <X size={12} />
        </button>
      )}

      <div className="relative z-10 flex flex-col items-center w-full gap-1.5 min-w-0">
        <div
          className="h-[18px] flex items-center justify-center text-[#fbbf24]"
          style={{ visibility: showCrown ? 'visible' : 'hidden' }}
        >
          <Crown size={16} />
        </div>

        <div className="relative">
          <div
            className={cn(
              'w-[74px] h-[74px] max-[1220px]:w-[62px] max-[1220px]:h-[62px] rounded-full border-[2.5px] border-solid p-[2px] bg-black/50',
              isDev
                ? 'ch-dev-ring'
                : isSelf
                ? 'border-[var(--ch-accent)]'
                : 'border-white/25'
            )}
          >
            <img
              src={avatarSrc}
              alt={name}
              className="w-full h-full rounded-full object-cover block"
              onError={(e) => {
                if (avatarFallback && e.currentTarget.src !== avatarFallback) {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = avatarFallback;
                }
              }}
            />
          </div>
          {level && (
            <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full border border-solid border-white/20 bg-[#0b0d13] px-1.5 py-[1px] text-[9.5px] font-extrabold text-white leading-tight tabular-nums whitespace-nowrap">
              {level}
            </span>
          )}
          {readyDot != null && (
            <span
              className={cn(
                'absolute top-0.5 right-0.5 w-[11px] h-[11px] rounded-full border-2 border-solid border-[#0b0d13]',
                readyDot ? 'bg-[#34d399]' : 'bg-[#64748b]'
              )}
            />
          )}
        </div>

        <div
          title={titleAttr || name}
          className="mt-1.5 flex items-center justify-center gap-1 max-w-full min-w-0"
        >
          <span className="text-[14px] max-[1220px]:text-[13px] font-extrabold text-white truncate">
            {name}
          </span>
          {isDev && (
            <span
              title="Twórca ChaosHub (DEV)"
              className="inline-flex items-center gap-0.5 rounded-[5px] border border-solid border-[#fbbf24]/60 bg-[#f59e0b]/20 px-1 py-[1px] text-[9px] font-black text-[#fde68a] shrink-0"
            >
              <ShieldCheck size={9} /> DEV
            </span>
          )}
          {isChaosHubUser && (
            <span
              title="Aktywnie korzysta z ChaosHub"
              aria-label="Użytkownik ChaosHub"
              className="inline-flex items-center justify-center shrink-0"
            >
              <BrandLogo size={17} />
            </span>
          )}
        </div>

        <div className="text-[10.5px] font-semibold text-white/60 truncate max-w-full">
          {sub}
        </div>
      </div>

      {/* Stats + Top Champs + Link */}
      <div className="relative z-10 flex flex-col items-center w-full gap-2 min-w-0">
        <div className="grid grid-cols-3 gap-1 w-full rounded-[10px] border border-solid border-white/[0.08] bg-black/45 px-1 py-1.5 text-center">
          <div className="flex flex-col min-w-0">
            <span className="text-[12.5px] max-[1220px]:text-[11.5px] font-extrabold text-white tabular-nums leading-tight">
              {stats.wr != null ? `${stats.wr}%` : '—'}
            </span>
            <span className="text-[9px] font-semibold text-white/50 uppercase tracking-[0.03em] truncate">
              WR
            </span>
          </div>
          <div className="flex flex-col min-w-0 border-0 border-x border-solid border-white/[0.07]">
            <span className="text-[12.5px] max-[1220px]:text-[11.5px] font-extrabold text-white tabular-nums leading-tight">
              {stats.avgKda || '—'}
            </span>
            <span className="text-[9px] font-semibold text-white/50 uppercase tracking-[0.03em] truncate">
              KDA
            </span>
          </div>
          <div className="flex flex-col min-w-0">
            <span className="text-[12.5px] max-[1220px]:text-[11.5px] font-extrabold text-white tabular-nums leading-tight">
              {stats.games > 0 ? stats.games : '—'}
            </span>
            <span className="text-[9px] font-semibold text-white/50 uppercase tracking-[0.03em] truncate">
              Gry
            </span>
          </div>
        </div>

        <div className="flex items-center justify-center gap-1.5 h-[28px]">
          {topChamps.map((tc) => (
            <div
              key={tc.champ.id}
              title={`${tc.champ.name}${tc.points ? ` (${Math.round(tc.points / 1000)}k pkt)` : tc.games ? `: ${tc.games} gier${tc.wr != null ? ` · ${tc.wr}% WR` : ''}` : ''}`}
              className="w-[26px] h-[26px] rounded-full overflow-hidden border border-solid border-white/25 bg-black/50 shrink-0"
            >
              <img src={tc.champ.icon} alt={tc.champ.name} className="w-full h-full object-cover block" />
            </div>
          ))}
        </div>

        {playUrl ? (
          <a
            href={playUrl}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              rustBridge.openExternalUrl(playUrl);
            }}
            className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[var(--ch-accent)]/90 hover:text-[var(--ch-accent)] no-underline hover:underline"
          >
            playaram.gg <ExternalLink size={10} />
          </a>
        ) : (
          <span className="h-[15px]" />
        )}
      </div>
    </div>
  );

  const renderFriendSlot = (member, slotKey) => {
    if (!member) {
      return (
        <button
          key={slotKey}
          type="button"
          onClick={() => searchInputRef.current?.focus()}
          title="Zaproś znajomego z listy online po prawej"
          className="flex flex-col items-center justify-center gap-2.5 rounded-[16px] border border-dashed border-white/[0.16] bg-[rgba(10,12,18,0.34)] hover:bg-[rgba(16,18,28,0.52)] hover:border-[var(--ch-accent-border)] text-white/55 hover:text-white min-h-[296px] max-[1220px]:min-h-[264px] cursor-pointer transition-colors p-2 box-border"
        >
          <span className="w-[46px] h-[46px] rounded-full border border-solid border-white/[0.18] bg-white/[0.04] flex items-center justify-center">
            <Plus size={18} />
          </span>
          <span className="text-[11.5px] font-bold tracking-[0.02em]">Zaproś</span>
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
    const canKick =
      Boolean(party?.members?.find((m) => m.isMe)?.isLeader) && member.summonerId > 0;

    return renderPlayerCard({
      key: slotKey,
      name: displayName,
      sub: `${friendTag} · ${region}`,
      avatarSrc,
      avatarFallback: lolIconFallback,
      bgSplashUrl: friendBgSplashUrl,
      level: friendLevel,
      showCrown: Boolean(member.isLeader),
      isSelf: false,
      isDev: isFriendDev,
      isChaosHubUser,
      readyDot: Boolean(member.ready),
      stats: {
        wr: preview?.winrate ?? null,
        avgKda: preview?.avgKda || null,
        games: preview?.games || 0
      },
      topChamps: preview?.loaded ? preview.champs : [],
      playUrl,
      titleAttr: resolvedRiotId || displayName,
      onKick: canKick
        ? async (e) => {
            e.stopPropagation();
            const res = await rustBridge.kickLobbyMember(member.summonerId);
            if (onToast) {
              onToast(
                res?.ok
                  ? `Wyrzucono ${displayName} z poczekalni.`
                  : res?.message || 'Nie udało się wyrzucić gracza.'
              );
            }
          }
        : null
    });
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
    /* Keep single marker class `party-lobby-layout` so v31-rewrite.css `.main-scroll:has(...)` keeps 0px scroll until Step 3 */
    <div className="party-lobby-layout relative w-full h-full overflow-hidden box-border">
      {/* EDGE-TO-EDGE FULL-BLEED BACKDROP (100% BEHIND STAGE + ONLINE SIDEBAR) */}
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden="true">
        {activeBgImage ? (
          <div
            className="ch-spirit-bg"
            style={{
              backgroundImage: `url(${activeBgImage})`,
              opacity: lobbyBgOpacity
            }}
          />
        ) : (
          <div className="ch-theme-gradient-bg" style={{ opacity: lobbyBgOpacity }} />
        )}
        <div className="ch-spirit-vignette" />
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
      <div className="relative z-[2] flex flex-col justify-between gap-2 h-full min-h-0 px-4 py-3 max-[1220px]:px-3 max-[1220px]:py-2.5 overflow-hidden box-border">
        {/* TOP META STRIP */}
        <div className="flex items-center justify-between gap-2 shrink-0 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={cn(
                'w-2 h-2 rounded-full shrink-0',
                isReadyCheck || isInQueue
                  ? 'bg-[#34d399] shadow-[0_0_8px_#34d399]'
                  : isConnected
                  ? 'bg-[#fbbf24] shadow-[0_0_6px_rgba(251,191,36,0.5)]'
                  : 'bg-white/30'
              )}
            />
            <span className="text-[13.5px] font-extrabold text-white drop-shadow">
              {party?.queueName || 'ARAM: Mayhem'}
            </span>
            <Badge
              variant="default"
              className="h-[20px] px-2 text-[10px] font-extrabold bg-black/50 border-white/15 text-white/85"
            >
              {region}
            </Badge>
            {isConnected && party && (
              <span className="text-[12px] font-semibold text-white/65 tabular-nums">
                Grupa {party.members.length}/5
              </span>
            )}
            {sharedRoomCtrl?.lastPing && (
              <Badge variant="warning" className="h-[22px] px-2 text-[10.5px]">
                <Bell size={10} />
                Ping: {sharedRoomCtrl.lastPing.byLabel}
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {sharedRoom && (
              <button
                type="button"
                onClick={() => sharedRoomCtrl?.onAction && sharedRoomCtrl.onAction('ping')}
                title="Wyślij Ping do wszystkich w pokoju"
                className="inline-flex items-center gap-1.5 h-[28px] px-2.5 rounded-full border border-solid border-white/15 bg-black/45 text-[11.5px] font-bold text-white/90 hover:border-[var(--ch-accent)] hover:text-white cursor-pointer transition-colors"
              >
                <Bell size={12} />
                <span>Ping</span>
              </button>
            )}

            <Popover open={sharedRoomPopoverOpen} onOpenChange={setSharedRoomPopoverOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  title={
                    isAutoSyncedRoom
                      ? 'Automatyczna synchronizacja pokoju po lobby LoLa (Wspólny Lider + avatary Discord)'
                      : 'Wspólny Lider — automatyczna synchronizacja pokoju z lobby LoLa'
                  }
                  className={cn(
                    'inline-flex items-center gap-1.5 h-[28px] px-3 rounded-full border border-solid text-[11.5px] font-bold cursor-pointer transition-colors',
                    sharedRoomPopoverOpen || sharedRoom
                      ? 'border-[var(--ch-accent-border)] bg-[var(--ch-accent-soft)] text-white'
                      : 'border-white/15 bg-black/45 text-white/85 hover:border-white/35 hover:text-white'
                  )}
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
              </PopoverTrigger>
              <PopoverContent
                align="end"
                sideOffset={8}
                className="w-[340px] p-3 flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Radio size={13} className="text-[var(--ch-accent)]" />
                    <span className="text-[12.5px] font-extrabold text-[var(--ch-fg)]">
                      Wspólny Lider
                    </span>
                    {sharedRoom && (
                      <button
                        type="button"
                        title="Kliknij, aby skopiować kod pokoju"
                        onClick={() => {
                          navigator.clipboard?.writeText(sharedRoom.code).catch(() => {});
                          onToast && onToast(`Skopiowano kod pokoju: ${sharedRoom.code}`);
                        }}
                        className="inline-flex items-center gap-1 h-[22px] px-2 rounded-full border border-solid border-[var(--ch-accent-border)] bg-[var(--ch-accent-soft)] text-[11px] font-extrabold text-[var(--ch-accent)] cursor-pointer tabular-nums"
                      >
                        <span>{sharedRoom.code}</span>
                        <Copy size={10} />
                      </button>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="w-[24px] h-[24px]"
                    onClick={() => setSharedRoomPopoverOpen(false)}
                    aria-label="Zamknij"
                  >
                    <X size={13} />
                  </Button>
                </div>

                {sharedRoom ? (
                  <>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Button
                        variant={myRoomReady ? 'primary' : 'secondary'}
                        size="sm"
                        className="h-[26px] text-[11px]"
                        onClick={handleToggleSharedReady}
                      >
                        <Check size={11} /> {myRoomReady ? 'Gotowy' : 'Nie gotowy'}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="h-[26px] text-[11px]"
                        onClick={() => handleSharedRoomAction('ping')}
                      >
                        <Bell size={11} /> Ping
                      </Button>
                      {sharedRoom.canStart && (
                        <Button
                          variant={isInQueue ? 'danger' : 'primary'}
                          size="sm"
                          className="h-[26px] text-[11px]"
                          onClick={() =>
                            handleSharedRoomAction(isInQueue ? 'stop_queue' : 'start_queue')
                          }
                        >
                          {isInQueue ? <X size={11} /> : <Play size={10} fill="currentColor" />}
                          {isInQueue ? 'Stop' : 'Startuj'}
                        </Button>
                      )}
                      {sharedRoom.isLeader && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="w-[26px] h-[26px]"
                          onClick={() =>
                            handleSharedRoomAction(sharedRoom.locked ? 'unlock' : 'lock')
                          }
                          title={sharedRoom.locked ? 'Odblokuj' : 'Zablokuj'}
                        >
                          {sharedRoom.locked ? <Lock size={12} /> : <Unlock size={12} />}
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="w-[26px] h-[26px] hover:text-[#fca5a5]"
                        onClick={handleLeaveSharedRoom}
                        title="Opuść pokój"
                      >
                        <LogOut size={12} />
                      </Button>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap pt-1.5 border-0 border-t border-solid border-[var(--ch-border)]">
                      {dedupedRoomMembers.map((m) => {
                        const onWl = (sharedRoom.leaderWhitelist || []).includes(m.label);
                        const mIsDev = Boolean(m.isDev || isDevDiscordId(m.discordId));
                        return (
                          <div
                            key={m.discordId || `${m.slot}-${m.label}`}
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-full border border-solid px-2 py-1 text-[11px] font-semibold',
                              mIsDev
                                ? 'border-[#fbbf24]/50 bg-[#f59e0b]/12 text-[#fde68a]'
                                : m.isSelf
                                ? 'border-[var(--ch-accent-border)] bg-[var(--ch-accent-soft)] text-[var(--ch-fg)]'
                                : 'border-[var(--ch-border)] bg-[var(--ch-canvas)] text-[var(--ch-secondary)]'
                            )}
                          >
                            {m.avatarUrl ? (
                              <img
                                src={m.avatarUrl}
                                alt=""
                                className="w-4 h-4 rounded-full object-cover shrink-0"
                              />
                            ) : (
                              <span
                                className={cn(
                                  'w-2 h-2 rounded-full shrink-0',
                                  m.ready ? 'bg-[#34d399]' : 'bg-[#64748b]'
                                )}
                              />
                            )}
                            {m.isLeader && <Crown size={11} color="#fbbf24" />}
                            <span>{m.label}</span>
                            {mIsDev && (
                              <span className="rounded-[4px] bg-[#f59e0b]/25 px-1 text-[9px] font-black text-[#fde68a]">
                                DEV
                              </span>
                            )}
                            {sharedRoom.isLeader && !m.isLeader && !sharedRoom.everyoneCanStart && (
                              <button
                                type="button"
                                onClick={() => {
                                  const cur = sharedRoom.leaderWhitelist || [];
                                  const next = onWl
                                    ? cur.filter((x) => x !== m.label)
                                    : [...cur, m.label];
                                  handleConfigureSharedRoom({ leaderWhitelist: next });
                                }}
                                className={cn(
                                  'rounded-full border border-solid px-1.5 py-[1px] text-[10px] font-bold cursor-pointer',
                                  onWl
                                    ? 'border-[var(--ch-accent)] bg-[var(--ch-accent)] text-[var(--ch-accent-fg)]'
                                    : 'border-[var(--ch-border-mid)] bg-transparent text-[var(--ch-muted)]'
                                )}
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
                          onClick={() =>
                            handleConfigureSharedRoom({
                              everyoneCanStart: !sharedRoom.everyoneCanStart
                            })
                          }
                          className={cn(
                            'rounded-full border border-solid px-2.5 py-1 text-[10.5px] font-bold cursor-pointer ml-auto',
                            sharedRoom.everyoneCanStart
                              ? 'border-[var(--ch-accent)] bg-[var(--ch-accent-soft)] text-[var(--ch-accent)]'
                              : 'border-[var(--ch-border-mid)] bg-[var(--ch-canvas)] text-[var(--ch-muted)]'
                          )}
                        >
                          Każdy startuje: {sharedRoom.everyoneCanStart ? 'TAK' : 'NIE'}
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <select
                        value={roomMaxSlots}
                        onChange={(e) => setRoomMaxSlots(Number(e.target.value))}
                        className="h-[28px] rounded-[7px] border border-solid border-[var(--ch-border-mid)] bg-[var(--ch-canvas)] px-2 text-[11.5px] font-semibold text-[var(--ch-fg)] outline-none cursor-pointer"
                      >
                        {[2, 3, 4, 5].map((n) => (
                          <option key={n} value={n}>
                            Limit {n}
                          </option>
                        ))}
                      </select>
                      <Button
                        variant={roomEveryoneStart ? 'primary' : 'secondary'}
                        size="sm"
                        className="h-[28px] text-[11.5px]"
                        onClick={() => setRoomEveryoneStart((v) => !v)}
                      >
                        Każdy startuje
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        className="h-[28px] text-[11.5px] ml-auto"
                        disabled={roomBusy}
                        onClick={handleCreateSharedRoom}
                      >
                        Utwórz pokój
                      </Button>
                    </div>
                    <form onSubmit={handleJoinSharedRoom} className="flex items-center gap-1.5 w-full">
                      <input
                        type="text"
                        placeholder="Kod pokoju (6 znaków)..."
                        maxLength={6}
                        value={joinCodeInput}
                        onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                        className="flex-1 min-w-0 h-[30px] rounded-[8px] border border-solid border-[var(--ch-border-mid)] bg-[var(--ch-canvas)] px-2.5 text-[12px] font-bold uppercase tracking-[0.06em] text-[var(--ch-fg)] placeholder:text-[var(--ch-muted)] placeholder:normal-case placeholder:tracking-normal outline-none focus-visible:border-[var(--ch-accent)]"
                      />
                      <Button
                        type="submit"
                        variant="primary"
                        size="sm"
                        className="h-[30px] px-3 text-[11.5px] shrink-0"
                        disabled={roomBusy || joinCodeInput.trim().length < 6}
                      >
                        Dołącz
                      </Button>
                    </form>
                  </div>
                )}
              </PopoverContent>
            </Popover>

            {settings?.developerMode && onPreviewChampSelect && (
              <button
                type="button"
                onClick={onPreviewChampSelect}
                className="inline-flex items-center gap-1.5 h-[28px] px-2.5 rounded-full border border-solid border-white/15 bg-black/45 text-[11.5px] font-bold text-white/85 hover:border-white/35 hover:text-white cursor-pointer transition-colors"
              >
                <Eye size={12} /> Podgląd Champ Select
              </button>
            )}
            {settings?.developerMode && onPreviewMatchLayout && (
              <button
                type="button"
                onClick={onPreviewMatchLayout}
                className="inline-flex items-center gap-1.5 h-[28px] px-2.5 rounded-full border border-solid border-white/15 bg-black/45 text-[11.5px] font-bold text-white/85 hover:border-white/35 hover:text-white cursor-pointer transition-colors"
              >
                <Eye size={12} /> Podgląd meczu
              </button>
            )}
          </div>
        </div>

        {/* 5-PLAYER SYMMETRIC PARTY FORMATION + CTA */}
        <div className="flex flex-col items-center justify-center gap-3.5 my-auto w-full min-h-0">
          <div
            data-party-size={filledPartyCount}
            className="grid grid-cols-5 gap-2.5 max-[1220px]:gap-[7px] w-full items-stretch"
          >
            {leftSlots.map((m, idx) => renderFriendSlot(m, `left-${idx}`))}

            {renderPlayerCard({
              key: 'self-host',
              name: myName,
              sub: `${myRiotId.includes('#') ? `#${myRiotId.split('#')[1]}` : 'ARAM: Mayhem'} · ${region}`,
              avatarSrc: myAvatarUrl,
              avatarFallback: lolAvatarUrl,
              bgSplashUrl: myBgSplashUrl,
              level: myLevel,
              showCrown: !party || Boolean(party.isLocalLeader),
              isSelf: true,
              isDev: isSelfDev,
              isChaosHubUser: false,
              stats: {
                wr: myStats.wr,
                avgKda: myStats.avgKda,
                games: myStats.totalGames
              },
              topChamps: myStats.topChamps,
              playUrl: myPlayUrl,
              titleAttr: myRiotId
            })}

            {rightSlots.map((m, idx) => renderFriendSlot(m, `right-${idx}`))}
          </div>

          {/* CENTERED QUEUE / READY-CHECK CTA */}
          <div className="w-[min(300px,100%)] flex items-center justify-center">
            {isReadyCheck ? (
              <div className="flex gap-2 w-full">
                <Button
                  variant="primary"
                  className="flex-1 h-[42px] rounded-full text-[13px] font-black tracking-[0.04em] shadow-ch-glow"
                  onClick={onAcceptMatch}
                >
                  <Check size={15} /> AKCEPTUJ
                </Button>
                <Button
                  variant="danger"
                  className="w-[44px] h-[42px] rounded-full p-0"
                  onClick={onDeclineMatch}
                  aria-label="Odrzuć mecz"
                >
                  <X size={15} />
                </Button>
              </div>
            ) : isInQueue ? (
              <Button
                variant="danger"
                className="w-full h-[42px] rounded-full text-[13px] font-black tracking-[0.04em] tabular-nums"
                onClick={() => onToggleQueue && onToggleQueue(false)}
              >
                <X size={14} /> ANULUJ · {formatQueueTime(leagueStatus.queueTime)}
              </Button>
            ) : party ? (
              <Button
                variant="primary"
                className="w-full h-[42px] rounded-full text-[13px] font-black tracking-[0.05em] shadow-ch-glow"
                disabled={!isConnected}
                onClick={() => onToggleQueue && onToggleQueue(true)}
              >
                <Play size={13} fill="currentColor" /> SZUKAJ ROZGRYWKI
              </Button>
            ) : (
              <Button
                variant="primary"
                className="w-full h-[42px] rounded-full text-[12.5px] font-black tracking-[0.04em] shadow-ch-glow"
                disabled={!isConnected}
                onClick={() =>
                  onCreateLobby ? onCreateLobby() : onToggleQueue && onToggleQueue(true)
                }
              >
                <Sparkles size={13} />
                {isConnected ? 'OTWÓRZ POKÓJ MAYHEM' : 'URUCHOM KLIENTA LOL'}
              </Button>
            )}
          </div>
        </div>

        {/* COMPACT PILL LOBBY CHAT BAR (ONLY WHEN IN AN ACTIVE PARTY ROOM) */}
        {party ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendChatText(chatInput);
            }}
            className="flex items-center gap-2 shrink-0 w-[min(560px,100%)] mx-auto rounded-full border border-solid border-white/[0.14] bg-black/55 px-3 py-1 box-border"
          >
            <input
              type="text"
              placeholder="Napisz wiadomość na czacie pokoju..."
              value={chatInput}
              disabled={sendingChat}
              onChange={(e) => setChatInput(e.target.value)}
              maxLength={160}
              className="flex-1 min-w-0 h-[28px] border-0 bg-transparent text-[12px] text-white placeholder:text-white/45 outline-none"
            />
            <Button
              type="submit"
              variant="primary"
              size="sm"
              className="h-[26px] rounded-full px-3 text-[11.5px] shrink-0"
              disabled={sendingChat || !chatInput.trim()}
            >
              <Send size={11} /> Wyślij
            </Button>
          </form>
        ) : (
          <div className="h-[6px] shrink-0" />
        )}
      </div>

      {/* RIGHT SIDEBAR: TRANSLUCENT ONLINE FRIENDS LIST (0% GPU IN ECO/SLEEP) */}
      <aside className="ch-friends-glass relative z-[3] flex flex-col h-full min-h-0 border-0 border-l border-solid border-white/[0.09] px-3 py-3 overflow-hidden box-border">
        <div className="flex items-center justify-between gap-2 mb-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 text-[12.5px] font-extrabold text-white">
            <Users size={13} className="text-[var(--ch-accent)]" />
            Online ({onlineFriends.length})
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="w-[26px] h-[26px] text-white/75 hover:text-white"
            onClick={refreshOnlineFriends}
            disabled={!isConnected || loadingFriends}
            title="Odśwież listę znajomych online"
          >
            <RefreshCw size={12} className={loadingFriends ? 'ch-spin' : ''} />
          </Button>
        </div>

        <div className="flex items-center gap-1.5 h-[30px] rounded-[8px] border border-solid border-white/[0.12] bg-black/45 px-2.5 mb-2 shrink-0 focus-within:border-[var(--ch-accent)]">
          <Search size={12} className="text-white/45 shrink-0" />
          <input
            ref={searchInputRef}
            placeholder="Szukaj znajomego..."
            value={friendSearch}
            onChange={(e) => setFriendSearch(e.target.value)}
            className="flex-1 min-w-0 border-0 bg-transparent text-[11.5px] text-white placeholder:text-white/40 outline-none"
          />
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-1.5 pr-0.5">
          {!isConnected ? (
            <div className="rounded-[10px] border border-dashed border-white/[0.12] bg-black/25 p-3 text-[11.5px] leading-relaxed text-white/55 text-center mt-2">
              Uruchom League of Legends, aby zobaczyć znajomych online i zapraszać 1 kliknięciem.
            </div>
          ) : filteredFriends.length === 0 ? (
            <div className="rounded-[10px] border border-dashed border-white/[0.12] bg-black/25 p-3 text-[11.5px] leading-relaxed text-white/55 text-center mt-2">
              {onlineFriends.length === 0
                ? 'Brak znajomych online w tej chwili.'
                : 'Brak znajomych pasujących do filtra.'}
            </div>
          ) : (
            filteredFriends.map((f) => {
              const inParty = partyIdsSet.has(Number(f.summonerId));
              const invState = invitedIds[f.summonerId];
              const isInGameFriend = f.availability === 'dnd';
              const isTrusted = f.puuid && trustedPuuidsSet.has(f.puuid);
              return (
                <div
                  key={f.summonerId}
                  className="flex items-center gap-2 rounded-[9px] border border-solid border-white/[0.06] bg-white/[0.03] hover:bg-white/[0.06] px-2 py-1.5 transition-colors"
                >
                  <div className="relative shrink-0">
                    <img
                      src={getProfileIconUrl(f.icon)}
                      alt={f.gameName}
                      className="w-[30px] h-[30px] rounded-full object-cover block border border-solid border-white/15"
                    />
                    <span
                      className={cn(
                        'absolute -bottom-0.5 -right-0.5 w-[9px] h-[9px] rounded-full border-[1.5px] border-solid border-[#0b0d13]',
                        f.availability === 'chat'
                          ? 'bg-[#34d399]'
                          : isInGameFriend
                          ? 'bg-[#60a5fa]'
                          : 'bg-[#fbbf24]'
                      )}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div
                      title={f.riotId}
                      className="text-[11.5px] font-bold text-white truncate"
                    >
                      {f.gameName}
                    </div>
                    <div className="text-[10px] text-white/50 truncate">
                      {f.availability === 'chat'
                        ? f.product === 'league_of_legends'
                          ? 'Dostępny (LoL)'
                          : 'Online'
                        : isInGameFriend
                        ? 'W grze / zajęty'
                        : 'Zaraz wracam'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {f.puuid && onUpdateSettings && (
                      <button
                        type="button"
                        onClick={() => handleToggleTrustedFriend(f)}
                        title={
                          isTrusted
                            ? 'Zaufany znajomy (kliknij, aby usunąć)'
                            : 'Oznacz jako zaufanego znajomego (Auto-Invite / Auto-Join)'
                        }
                        className={cn(
                          'w-[22px] h-[22px] rounded-[6px] border border-solid flex items-center justify-center p-0 cursor-pointer transition-colors',
                          isTrusted
                            ? 'border-[#34d399]/60 bg-[#10b981]/20 text-[#6ee7b7]'
                            : 'border-white/10 bg-transparent text-white/45 hover:text-white hover:border-white/25'
                        )}
                      >
                        <ShieldCheck size={11} />
                      </button>
                    )}
                    {inParty ? (
                      <Badge variant="success" className="px-1.5 py-[2px] text-[9.5px]">
                        W grupie
                      </Badge>
                    ) : (
                      <Button
                        variant={invState === 'sent' ? 'secondary' : 'primary'}
                        size="sm"
                        className="h-[22px] px-1.5 text-[10px]"
                        disabled={invState === 'sending' || invState === 'sent'}
                        onClick={() => handleInvite(f)}
                        title={`Zaproś ${f.gameName} do poczekalni`}
                      >
                        {invState === 'sent' ? (
                          <Check size={10} />
                        ) : (
                          <UserPlus size={10} />
                        )}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
