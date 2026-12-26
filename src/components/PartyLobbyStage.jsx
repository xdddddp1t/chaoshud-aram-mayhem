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
  MessageSquare
} from 'lucide-react';
import { rustBridge } from '../bridge';
import { getChampionById, getChampionByKey } from '../engine/recommender';
import { getProfileIconUrl } from '../utils/ddragon';

const FUN_CHAT_PRESETS = [
  { label: 'HEAL! 🩸', text: 'Pamiętajcie o relikcie leczenia! 🩸' },
  { label: 'GL HF Chaos 🔥', text: 'GL HF — lecimy ARAM: Mayhem! 🔥' },
  { label: 'Kto ma kości? 🎲', text: 'Kto ma jeszcze kości do przerzucenia? 🎲' },
  { label: 'Gotowi? ⚡', text: 'Wszyscy gotowi na kolejkę? ⚡' }
];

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
  onAcceptMatch,
  onDeclineMatch,
  onToggleQueue,
  onCreateLobby,
  onSendChat,
  onPreviewMatchLayout,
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
        wr: st.ratedGames > 0 ? Math.round((st.wins / st.ratedGames) * 100) : null
      }))
      .filter((x) => x.champ);

    return {
      totalGames,
      wr: ratedGames > 0 ? Math.round((totalWins / ratedGames) * 100) : null,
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
    if (!clean || sendingChat) return;
    setSendingChat(true);
    try {
      const res = await (onSendChat ? onSendChat(clean) : rustBridge.sendLobbyChat(clean));
      if (res?.ok) setChatInput('');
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
            <button
              type="button"
              className={`btn btn-xs ${settings.autoAcceptMatch ? 'btn-cyan' : ''}`}
              onClick={() =>
                onUpdateSettings({ ...settings, autoAcceptMatch: !settings.autoAcceptMatch })
              }
            >
              <Zap size={11} /> Auto-Accept: {settings.autoAcceptMatch ? 'Wł.' : 'Wył.'}
            </button>
            <button
              type="button"
              className={`btn btn-xs ${settings.autoPickFavorites ? 'btn-cyan' : ''}`}
              onClick={() =>
                onUpdateSettings({ ...settings, autoPickFavorites: !settings.autoPickFavorites })
              }
            >
              <Star size={11} /> Auto-Pick ({(settings.favoriteChampionKeys || []).length})
            </button>
            {onPreviewMatchLayout && (
              <button type="button" className="btn btn-xs" onClick={onPreviewMatchLayout}>
                <Eye size={11} /> Podgląd meczu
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

        {/* FUN LOBBY CHAT QUICK-PINGS (LCU-ONLY, 100% RIOT-SAFE — NEVER IN-GAME!) */}
        <div className="party-chat-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 700, color: 'var(--text-3)' }}>
              <MessageSquare size={12} /> Czat pokoju:
            </span>
            {FUN_CHAT_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className="pill-btn"
                style={{ fontSize: 11, padding: '3px 9px' }}
                disabled={!isConnected || sendingChat}
                onClick={() => handleSendChatText(p.text)}
              >
                {p.label}
              </button>
            ))}
          </div>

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
              placeholder={
                isConnected
                  ? 'Wyślij szybką wiadomość na czat poczekalni...'
                  : 'Połącz klienta LoL, aby pisać na czacie poczekalni'
              }
              value={chatInput}
              disabled={!isConnected || sendingChat}
              onChange={(e) => setChatInput(e.target.value)}
              maxLength={160}
            />
            <button
              type="submit"
              className="btn btn-xs btn-cyan"
              style={{ height: 32, padding: '0 12px' }}
              disabled={!isConnected || sendingChat || !chatInput.trim()}
            >
              <Send size={12} /> Wyślij
            </button>
          </form>
        </div>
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
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
