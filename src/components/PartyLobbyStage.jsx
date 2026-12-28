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
  onPreviewHonor,
  onToast
}) {
  const [onlineFriends, setOnlineFriends] = useState([]);
  const [loadingFriends, setLoadingFriends] = useState(false);
  const [friendSearch, setFriendSearch] = useState('');
  const [invitedIds, setInvitedIds] = useState({});
  const [friendPreviews, setFriendPreviews] = useState({});
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const searchInputRef = useRef(null);

  // Shared Party Room ("Wspólny Lider") state (ephemeral, memory-only token, zero PII!)
  const [sharedRoom, setSharedRoom] = useState(null);
  const [roomToken, setRoomToken] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [roomMaxSlots, setRoomMaxSlots] = useState(5);
  const [roomEveryoneStart, setRoomEveryoneStart] = useState(true);
  const [roomBusy, setRoomBusy] = useState(false);
  const [myRoomReady, setMyRoomReady] = useState(true);
  const lastHandledSeqRef = useRef(0);
  const lastBtnActionAtRef = useRef(0);

  const isConnected = Boolean(leagueStatus?.connected);
  const isReadyCheck = Boolean(leagueStatus?.readyCheckActive);
  const isInQueue = Boolean(leagueStatus?.inQueue);
  const profile = leagueStatus?.summonerProfile || null;
  const party = leagueStatus?.partyLobby || null;

  const region = (profile?.region || summonerInfo?.region || 'eune').toUpperCase();
  const myRiotId = profile?.riotId || summonerInfo?.riotId || 'Gracz LoL';
  const myName = profile?.gameName || myRiotId.split('#')[0] || 'Ty';
  const myIconId = profile?.profileIconId || 29;
  const myLevel = profile?.summonerLevel || null;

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
      const exists = cur.includes(friend.puuid);
      const next = exists ? cur.filter((p) => p !== friend.puuid) : [...cur, friend.puuid];
      onUpdateSettings({ ...settings, trustedFriendPuuids: next });
      onToast &&
        onToast(
          exists
            ? `Usunięto ${friend.gameName} z zaufanych znajomych`
            : `Dodano ${friend.gameName} do zaufanych znajomych (Auto-Invite / Auto-Join)`
        );
    },
    [settings, onUpdateSettings, onToast]
  );

  // Shared Party Room ("Wspólny Lider") handlers
  const mySafeAlias = useMemo(() => {
    const cleaned = String(myName || 'Gracz')
      .replace(/[^A-Za-z0-9 ._-]/g, '')
      .trim()
      .slice(0, 16);
    return cleaned || 'Gracz';
  }, [myName]);

  const applyRoomSnapshot = useCallback(
    (room) => {
      if (!room) return;
      setSharedRoom(room);
      if (room.actionSeq > lastHandledSeqRef.current) {
        lastHandledSeqRef.current = room.actionSeq;
        const act = room.lastAction;
        if (act && act.bySlot !== room.mySlot) {
          if (act.type === 'ping') {
            onToast && onToast(`Wspólny Lider: Ping od slotu #${act.bySlot} — gotowi do gry!`);
          } else if (act.type === 'start_queue' || act.type === 'stop_queue') {
            const amLolLeader = Boolean(party?.members?.find((m) => m.isMe)?.isLeader);
            if (amLolLeader && onToggleQueue && leagueStatus?.phase === 'lobby') {
              onToggleQueue(act.type === 'start_queue');
              onToast &&
                onToast(
                  act.type === 'start_queue'
                    ? `Slot #${act.bySlot} uruchomił szukanie meczu!`
                    : `Slot #${act.bySlot} anulował kolejkę.`
                );
            }
          }
        }
      }
    },
    [party, onToggleQueue, leagueStatus?.phase, onToast]
  );

  // Poll Shared Party Room every 1.6s ONLY while joined (0 background load when unused!)
  useEffect(() => {
    if (!sharedRoom?.code || !roomToken || !rustBridge.isDesktop) return;
    let alive = true;
    const poll = async () => {
      if (!alive || document.hidden) return;
      const res = await rustBridge.partyRoomPoll(sharedRoom.code, roomToken, null, null);
      if (!alive) return;
      if (res?.ok && res.room) {
        applyRoomSnapshot(res.room);
      } else if (res?.denied) {
        setSharedRoom(null);
        setRoomToken('');
        onToast && onToast('Sesja pokoju Wspólnego Lidera wygasła lub została zamknięta.');
      }
    };
    const id = setInterval(poll, 1600);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [sharedRoom?.code, roomToken, applyRoomSnapshot, onToast]);

  const handleCreateSharedRoom = async () => {
    if (roomBusy) return;
    setRoomBusy(true);
    try {
      const res = await rustBridge.partyRoomCreate(mySafeAlias, roomMaxSlots, roomEveryoneStart);
      if (res?.ok && res.room) {
        lastHandledSeqRef.current = res.room.actionSeq || 0;
        setRoomToken(res.room.memberToken || '');
        setMyRoomReady(true);
        setSharedRoom(res.room);
        onToast && onToast(`Utworzono pokój Wspólnego Lidera: ${res.room.code}`);
      } else {
        onToast && onToast(res?.message || 'Nie udało się utworzyć pokoju.');
      }
    } finally {
      setRoomBusy(false);
    }
  };

  const handleJoinSharedRoom = async (e) => {
    if (e) e.preventDefault();
    const clean = joinCodeInput.trim().toUpperCase();
    if (roomBusy || clean.length !== 6) {
      onToast && onToast('Wpisz 6-znakowy kod pokoju (np. CH40SH).');
      return;
    }
    setRoomBusy(true);
    try {
      const res = await rustBridge.partyRoomJoin(clean, mySafeAlias);
      if (res?.ok && res.room) {
        lastHandledSeqRef.current = res.room.actionSeq || 0;
        setRoomToken(res.room.memberToken || '');
        setMyRoomReady(false);
        setSharedRoom(res.room);
        setJoinCodeInput('');
        onToast && onToast(`Dołączono do pokoju ${res.room.code} (Slot #${res.room.mySlot})!`);
      } else {
        onToast && onToast(res?.message || 'Nie można dołączyć do pokoju.');
      }
    } finally {
      setRoomBusy(false);
    }
  };

  const handleSharedRoomAction = async (actionType) => {
    if (!sharedRoom?.code || !roomToken || Date.now() - lastBtnActionAtRef.current < 400) return;
    lastBtnActionAtRef.current = Date.now();
    const res = await rustBridge.partyRoomAction(sharedRoom.code, roomToken, actionType);
    if (res?.ok && res.room) {
      applyRoomSnapshot(res.room);
      if ((actionType === 'start_queue' || actionType === 'stop_queue') && onToggleQueue && party) {
        const amLolLeader = Boolean(party?.members?.find((m) => m.isMe)?.isLeader);
        if (amLolLeader) onToggleQueue(actionType === 'start_queue');
      }
      if (actionType === 'ping') {
        onToast && onToast('Wysłano Ping do pokoju!');
      }
    } else if (res?.denied) {
      onToast && onToast(res?.message || 'Brak uprawnień do tej akcji.');
    }
  };

  const handleToggleSharedReady = async () => {
    if (!sharedRoom?.code || !roomToken) return;
    const nextReady = !myRoomReady;
    setMyRoomReady(nextReady);
    const res = await rustBridge.partyRoomPoll(sharedRoom.code, roomToken, nextReady, null);
    if (res?.ok && res.room) applyRoomSnapshot(res.room);
  };

  const handleConfigureSharedRoom = async (patch) => {
    if (!sharedRoom?.code || !roomToken || !sharedRoom.isLeader) return;
    const res = await rustBridge.partyRoomConfigure(sharedRoom.code, roomToken, patch);
    if (res?.ok && res.room) applyRoomSnapshot(res.room);
  };

  const handleLeaveSharedRoom = async () => {
    if (sharedRoom?.code && roomToken) {
      await rustBridge.partyRoomLeave(sharedRoom.code, roomToken);
    }
    setSharedRoom(null);
    setRoomToken('');
    lastHandledSeqRef.current = 0;
  };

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
    const playUrl = buildPlayAramUrl(member.riotId, region.toLowerCase());

    return (
      <div key={slotKey} className="party-slot-filled">
        <div className="party-slot-avatar-wrap">
          {member.isLeader && (
            <span className="party-crown-mini" title="Lider grupy">
              <Crown size={12} />
            </span>
          )}
          <img
            src={getProfileIconUrl(member.profileIconId)}
            alt={member.gameName}
            className="party-slot-avatar"
          />
          <span className={`party-ready-dot ${member.ready ? 'ready' : ''}`} />
        </div>
        <div className="party-slot-name" title={member.riotId}>
          {member.gameName}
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
        ) : (
          <button
            type="button"
            className="party-slot-mini-btn"
            disabled={preview?.loading}
            onClick={() => handleInspectMember(member)}
          >
            {preview?.loading
              ? '...'
              : preview?.loaded
              ? 'Brak mastery'
              : 'Ulubione postacie'}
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
            title={`Otwórz profil ${member.riotId} na playaram.gg (${region})`}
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
      {/* LEFT / CENTER: 1:1 PARTY FORMATION STAGE */}
      <div className="party-stage-panel card-surface">
        {/* Top Lobby Meta Strip */}
        <div className="party-stage-top">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span
              className={`dot ${
                isReadyCheck || isInQueue ? 'live' : isConnected ? 'lobby' : ''
              }`}
            />
            <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-1)' }}>
              {party?.queueName || 'ARAM: Mayhem'}
            </span>
            <span className="party-region-pill">{region}</span>
            <span style={{ fontSize: 11.5, color: 'var(--text-3)' }}>
              {isConnected
                ? party
                  ? `Grupa ${party.members.length}/5`
                  : 'Klient LoL połączony'
                : 'Oczekiwanie na uruchomienie klienta LoL'}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {settings?.developerMode && onPreviewMatchLayout && (
              <button type="button" className="btn btn-xs" onClick={onPreviewMatchLayout}>
                <Eye size={11} /> Podgląd meczu
              </button>
            )}
            {settings?.developerMode && onPreviewHonor && (
              <button type="button" className="btn btn-xs" onClick={onPreviewHonor}>
                <Award size={11} /> Podgląd Honoru
              </button>
            )}
          </div>
        </div>

        {/* 5-PLAYER PARTY FORMATION: 2 LEFT + YOU CENTER BANNER + 2 RIGHT */}
        <div className="party-formation">
          <div className="party-flank">
            {leftSlots.map((m, idx) => renderFriendSlot(m, `left-${idx}`))}
          </div>

          {/* CENTER HERO BANNER — YOU */}
          <div className="party-center-banner">
            <div className="party-banner-top-glow" />
            <div className="party-banner-crown">
              <Crown size={17} />
            </div>

            <div className="party-my-avatar-ring">
              <img
                src={getProfileIconUrl(myIconId)}
                alt={myName}
                className="party-my-avatar"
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
              <div className="party-top-champs">
                {myStats.topChamps.map((tc) => (
                  <div
                    key={tc.champ.id}
                    className="party-top-champ-chip"
                    title={`${tc.champ.name}: ${tc.games} gier${tc.wr != null ? ` · ${tc.wr}% WR` : ''}`}
                  >
                    <img src={tc.champ.icon} alt={tc.champ.name} />
                    {tc.wr != null && <span>{tc.wr}%</span>}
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
                Twój profil playaram.gg <ExternalLink size={10} />
              </a>
            )}

            {/* PRIMARY QUEUE / READY-CHECK CTA */}
            <div className="party-banner-cta">
              {isReadyCheck ? (
                <div style={{ display: 'flex', gap: 8, width: '100%' }}>
                  <button
                    type="button"
                    className="btn btn-cyan"
                    style={{ flex: 1, height: 38, fontWeight: 700 }}
                    onClick={onAcceptMatch}
                  >
                    <Check size={15} /> AKCEPTUJ
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger"
                    style={{ height: 38 }}
                    onClick={onDeclineMatch}
                  >
                    <X size={15} />
                  </button>
                </div>
              ) : isInQueue ? (
                <button
                  type="button"
                  className="btn btn-danger"
                  style={{ width: '100%', height: 38, fontWeight: 700 }}
                  onClick={() => onToggleQueue && onToggleQueue(false)}
                >
                  <Square size={12} /> ANULUJ ({formatQueueTime(leagueStatus.queueTime)})
                </button>
              ) : party ? (
                <button
                  type="button"
                  className="btn btn-cyan"
                  style={{ width: '100%', height: 38, fontSize: 12, fontWeight: 800, letterSpacing: '0.03em', whiteSpace: 'nowrap' }}
                  disabled={!isConnected}
                  onClick={() => onToggleQueue && onToggleQueue(true)}
                >
                  <Play size={13} /> SZUKAJ ROZGRYWKI
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-cyan"
                  style={{ width: '100%', height: 38, fontSize: 11.5, fontWeight: 800, letterSpacing: '0.02em', whiteSpace: 'nowrap' }}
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

        {/* SHARED PARTY ROOM ("WSPÓLNY LIDER" — ZERO PII, SUPABASE RPC) */}
        <div className="shared-leader-card">
          <div className="shared-leader-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
              <Radio size={13} color="var(--cyan)" />
              <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text-1)' }}>
                Wspólny Lider
              </span>
              {sharedRoom ? (
                <>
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
                  <span style={{ fontSize: 11, color: 'var(--text-3)' }}>
                    {sharedRoom.members.length}/{sharedRoom.maxSlots} slotów
                    {sharedRoom.locked ? ' · Zablokowany' : ''}
                  </span>
                </>
              ) : (
                <span style={{ fontSize: 11, color: 'var(--text-3)' }}>
                  Wspólne odpalanie kolejki ze znajomymi (kod 6 znaków)
                </span>
              )}
            </div>

            {sharedRoom ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`pill-btn ${myRoomReady ? 'active' : ''}`}
                  style={{ fontSize: 11, padding: '3px 8px' }}
                  onClick={handleToggleSharedReady}
                >
                  <Check size={11} /> {myRoomReady ? 'Gotowy' : 'Nie gotowy'}
                </button>
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={() => handleSharedRoomAction('ping')}
                  title="Wyślij Ping do wszystkich w pokoju"
                >
                  <Bell size={11} /> Ping
                </button>
                {sharedRoom.canStart && (
                  <button
                    type="button"
                    className="btn btn-xs btn-cyan"
                    onClick={() => handleSharedRoomAction(isInQueue ? 'stop_queue' : 'start_queue')}
                    title="Wyślij polecenie startu/stopu kolejki do lidera lobby LoL"
                  >
                    {isInQueue ? <Square size={10} /> : <Play size={10} />}
                    {isInQueue ? 'Stop kolejki' : 'Startuj mecz'}
                  </button>
                )}
                {sharedRoom.isLeader && (
                  <button
                    type="button"
                    className="icon-btn-sm"
                    onClick={() => handleSharedRoomAction(sharedRoom.locked ? 'unlock' : 'lock')}
                    title={sharedRoom.locked ? 'Odblokuj dołączanie' : 'Zablokuj pokój'}
                  >
                    {sharedRoom.locked ? <Lock size={12} /> : <Unlock size={12} />}
                  </button>
                )}
                <button
                  type="button"
                  className="icon-btn-sm"
                  onClick={handleLeaveSharedRoom}
                  title="Opuść pokój Wspólnego Lidera"
                >
                  <LogOut size={12} />
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <select
                  className="clean-select"
                  style={{ height: 26, fontSize: 11, padding: '0 6px' }}
                  value={roomMaxSlots}
                  onChange={(e) => setRoomMaxSlots(Number(e.target.value))}
                  title="Limit miejsc w pokoju"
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
                  style={{ fontSize: 11, padding: '3px 8px' }}
                  onClick={() => setRoomEveryoneStart((v) => !v)}
                  title="Pozwól każdemu w pokoju wystartować wyszukiwanie meczu"
                >
                  Każdy może startować
                </button>
                <button
                  type="button"
                  className="btn btn-xs btn-cyan"
                  disabled={roomBusy}
                  onClick={handleCreateSharedRoom}
                >
                  Utwórz pokój
                </button>
                <form onSubmit={handleJoinSharedRoom} style={{ display: 'inline-flex', gap: 4 }}>
                  <input
                    type="text"
                    className="search-input"
                    style={{ width: 84, height: 26, paddingLeft: 8, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em' }}
                    placeholder="KOD..."
                    maxLength={6}
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  />
                  <button type="submit" className="btn btn-xs" disabled={roomBusy || joinCodeInput.trim().length < 6}>
                    Dołącz
                  </button>
                </form>
              </div>
            )}
          </div>

          {sharedRoom && (
            <div className="shared-leader-members">
              {sharedRoom.members.map((m) => {
                const onWl = (sharedRoom.leaderWhitelist || []).includes(m.label);
                return (
                  <div
                    key={m.slot}
                    className={`shared-room-member-pill ${m.isSelf ? 'self' : ''} ${m.ready ? 'ready' : ''}`}
                  >
                    <span className={`party-ready-dot ${m.ready ? 'ready' : ''}`} style={{ position: 'static' }} />
                    {m.isLeader && <Crown size={11} color="#fbbf24" />}
                    <span>
                      #{m.slot} {m.label}
                    </span>
                    {sharedRoom.isLeader && !m.isLeader && !sharedRoom.everyoneCanStart && (
                      <button
                        type="button"
                        className={`pill-btn ${onWl ? 'active' : ''}`}
                        style={{ fontSize: 10, padding: '1px 5px' }}
                        title={onWl ? 'Odbierz prawo startu' : 'Dodaj do whitelisty liderów'}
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
                  style={{ fontSize: 10.5, padding: '2px 8px', marginLeft: 'auto' }}
                  onClick={() =>
                    handleConfigureSharedRoom({ everyoneCanStart: !sharedRoom.everyoneCanStart })
                  }
                >
                  Każdy może startować: {sharedRoom.everyoneCanStart ? 'TAK' : 'NIE'}
                </button>
              )}
            </div>
          )}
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
