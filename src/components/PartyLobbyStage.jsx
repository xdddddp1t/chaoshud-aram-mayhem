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
import { getProfileIconUrl } from '../utils/ddragon';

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
  onPreviewHonor,
  onToast,
  sharedRoomCtrl = null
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

  // Compute YOUR personal ARAM: Mayhem stats + top 3 favorite played champions
  const myStats = useMemo(() => {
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

  const otherPartyMembers = useMemo(() => {
    const members = party?.members || [];
    return members.filter((m) => !m.isMe).slice(0, 4);
  }, [party]);

  const leftSlots = [otherPartyMembers[0] || null, otherPartyMembers[1] || null];
  const rightSlots = [otherPartyMembers[2] || null, otherPartyMembers[3] || null];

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

  const handleInspectMember = async (member) => {
    if (!member?.summonerId || friendPreviews[member.summonerId]?.loaded) return;
    setFriendPreviews((prev) => ({
      ...prev,
      [member.summonerId]: { loading: true, loaded: false, champs: [] }
    }));
    const res = await rustBridge.getFriendPreview(member.summonerId, member.puuid || '');
    const champs = (res?.topChampionKeys || [])
      .map((k, idx) => ({
        champ: getChampionByKey(k),
        points: res?.masteryPoints?.[idx] || 0
      }))
      .filter((x) => x.champ);
    setFriendPreviews((prev) => ({
      ...prev,
      [member.summonerId]: { loading: false, loaded: true, champs }
    }));
  };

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
    const preview = friendPreviews[member.summonerId];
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

    // Match friend with ChaosHub Shared Room presence to display their Discord avatar & name!
    const otherRoomMembers = (sharedRoom?.members || []).filter((rm) => !rm.isSelf);
    const normStr = (s) =>
      String(s || '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
    const baseNorm = normStr(baseNick);
    let matchedRoomMember =
      (baseNorm &&
        otherRoomMembers.find(
          (rm) => normStr(rm.riotName) === baseNorm || normStr(rm.label) === baseNorm
        )) ||
      null;
    if (!matchedRoomMember && otherPartyMembers.length === 1 && otherRoomMembers.length === 1) {
      matchedRoomMember = otherRoomMembers[0];
    }

    const displayName =
      baseNick || matchedRoomMember?.label || member.gameName || 'Sojusznik';
    const avatarSrc =
      matchedRoomMember?.avatarUrl || getProfileIconUrl(member.profileIconId);
    const playUrl = buildPlayAramUrl(resolvedRiotId, region.toLowerCase());

    return (
      <div key={slotKey} className="party-slot-filled">
        <div className="party-slot-avatar-wrap">
          {member.isLeader && (
            <span className="party-crown-mini" title="Lider grupy">
              <Crown size={12} />
            </span>
          )}
          <img
            src={avatarSrc}
            alt={displayName}
            className="party-slot-avatar"
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = getProfileIconUrl(member.profileIconId);
            }}
          />
          <span className={`party-ready-dot ${member.ready ? 'ready' : ''}`} />
        </div>
        <div className="party-slot-name" title={resolvedRiotId || displayName}>
          {displayName}
        </div>
        {preview?.loaded && preview.champs.length > 0 ? (
          <div className="party-slot-champs">
            {preview.champs.map((c) => (
              <img
                key={c.champ.id}
                src={c.champ.icon}
                alt={c.champ.name}
                title={`${c.champ.name}${c.points ? ` (${Math.round(c.points / 1000)}k pkt)` : ''}`}
              />
            ))}
          </div>
        ) : preview?.loaded ? null : (
          <button
            type="button"
            className="party-slot-mini-btn"
            disabled={preview?.loading}
            onClick={() => handleInspectMember(member)}
          >
            {preview?.loading ? '...' : 'Ulubione postacie'}
          </button>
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
            title={`Otwórz profil ${resolvedRiotId} na playaram.gg (${region})`}
          >
            playaram.gg <ExternalLink size={9} />
          </a>
        )}
      </div>
    );
  };

  const myPlayUrl = buildPlayAramUrl(myRiotId, region.toLowerCase());

  return (
    <div className="party-lobby-layout">
      {/* LEFT / CENTER: OPEN CINEMATIC 5-SLOT PARTY FORMATION (ZERO NESTED GREY FRAME) */}
      <div className="party-stage-panel party-stage-open">
        {/* Subtle GPU-only ambient light loop (auto-pauses via html.ch-window-idle -> ~0% idle CPU) */}
        <div className="v31-lobby-ambient" aria-hidden="true">
          <span className="v31-orb a" />
          <span className="v31-orb b" />
          <span className="v31-ring" />
        </div>
        {/* Top Lobby Meta Strip + Ghost Pill for Pokój · Kod */}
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
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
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
                    ? `Lobby Sync · ${sharedRoom.members?.length || 1}`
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
            {settings?.developerMode && onPreviewHonor && (
              <button type="button" className="party-ghost-pill" onClick={onPreviewHonor}>
                <Award size={12} /> Podgląd Honoru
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
                    {sharedRoom.members.map((m) => {
                      const onWl = (sharedRoom.leaderWhitelist || []).includes(m.label);
                      return (
                        <div
                          key={m.slot}
                          className={`shared-room-member-pill ${m.isSelf ? 'self' : ''} ${m.ready ? 'ready' : ''}`}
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
                  <form onSubmit={handleJoinSharedRoom} style={{ display: 'flex', gap: 6 }}>
                    <input
                      type="text"
                      className="search-input"
                      style={{ flex: 1, height: 30, paddingLeft: 10, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.06em' }}
                      placeholder="Wpisz 6-znakowy kod pokoju..."
                      maxLength={6}
                      value={joinCodeInput}
                      onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                    />
                    <button type="submit" className="btn btn-xs btn-cyan" disabled={roomBusy || joinCodeInput.trim().length < 6}>
                      Dołącz
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 5-PLAYER PARTY FORMATION: 2 LEFT + YOU CENTER BANNER + 2 RIGHT */}
        <div className="party-formation">
          <div className="party-flank">
            {leftSlots.map((m, idx) => renderFriendSlot(m, `left-${idx}`))}
          </div>

          {/* CENTER HERO BANNER — YOU (VARIANT B: LOL PROFILE SPLASH + CLEAN WHITE CTA) */}
          <div className="party-center-banner v2-host-card">
            {myBgSplashUrl && (
              <div
                className="party-host-bg-splash"
                aria-hidden="true"
                style={{ backgroundImage: `url(${myBgSplashUrl})` }}
              />
            )}
            <div className="party-banner-top-glow" />
            <div className="party-banner-crown">
              <Crown size={16} />
            </div>

            <div className="party-my-avatar-ring">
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

            <div className="party-my-name">{myName}</div>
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

            {/* PRIMARY QUEUE / READY-CHECK CTA (WHITE -> RED-GLASS ANULUJ · m:ss, NO EMPTY SQUARE!) */}
            <div className="party-banner-cta">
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

          <div className="party-flank">
            {rightSlots.map((m, idx) => renderFriendSlot(m, `right-${idx}`))}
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
