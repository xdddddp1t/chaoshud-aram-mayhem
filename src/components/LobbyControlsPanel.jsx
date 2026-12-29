import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Check,
  X,
  Dices,
  Play,
  Square,
  Star,
  ArrowLeftRight,
  Wand2,
  Send,
  Pencil,
  RefreshCw,
  ChevronLeft,
  Share2
} from 'lucide-react';
import { getChampionByKey } from '../engine/recommender';
import { getRecommendedLobbySpells } from '../engine/matchHelpers';
import { getSpellIconUrl } from '../utils/ddragon';
import { rustBridge } from '../bridge';

// ARAM: Mayhem Summoner Spells (Flash is mandatory; Exhaust disabled in ARAM: Mayhem)
const ARAM_SPELLS = [
  { id: 4, name: 'Błysk', icon: 'SummonerFlash' },
  { id: 32, name: 'Śnieżka', icon: 'SummonerSnowball' },
  { id: 6, name: 'Duch', icon: 'SummonerHaste' },
  { id: 21, name: 'Bariera', icon: 'SummonerBarrier' },
  { id: 1, name: 'Oczyszczenie', icon: 'SummonerBoost' },
  { id: 13, name: 'Przejrzystość', icon: 'SummonerMana' },
  { id: 7, name: 'Uzdrowienie', icon: 'SummonerHeal' },
  { id: 14, name: 'Podpalenie', icon: 'SummonerDot' }
];

const CHROMA_FALLBACK_SWATCHES = [
  '#f43f5e',
  '#38bdf8',
  '#a78bfa',
  '#34d399',
  '#fbbf24',
  '#f97316',
  '#ec4899',
  '#94a3b8'
];

function getSpellMeta(id) {
  return ARAM_SPELLS.find((s) => s.id === Number(id)) || ARAM_SPELLS[0];
}

export default function LobbyControlsPanel({
  champion,
  selectedBuild,
  settings,
  leagueStatus,
  region = 'eune',
  autoAccept,
  autoPickFavorites,
  favoriteChampionKeys = [],
  onToggleAutoAccept,
  onAcceptMatch,
  onDeclineMatch,
  onToggleQueue,
  onBenchSwap,
  onPickOffered,
  onTradeAction,
  onReroll,
  onSelectSkin,
  onSetSpells,
  onSendChat,
  onSaveChampionNote,
  preferredBuilds = [],
  learnedBuildInfo = null,
  onSelectBuild = null,
  onOpenBuildEditor = null,
  onShareBuild = null,
  canShareToParty = false,
  isPreview = false,
  onExitPreview = null
}) {
  // ALL HOOKS UNCONDITIONALLY AT TOP (never after conditional return — prevents React #310)
  const [editingSpellSlot, setEditingSpellSlot] = useState(null);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const chatEndRef = useRef(null);

  const isReadyCheck = Boolean(leagueStatus?.readyCheckActive);
  const isInQueue = Boolean(leagueStatus?.inQueue);
  const isChampSelect = leagueStatus?.phase === 'champ_select';
  const isConnected = Boolean(leagueStatus?.connected);

  useEffect(() => {
    if (isPreview && Array.isArray(leagueStatus?.previewChat)) {
      setChatMessages(leagueStatus.previewChat);
      return;
    }
    if (!isChampSelect || !rustBridge.isDesktop) {
      setChatMessages([]);
      return;
    }
    let alive = true;
    const poll = () => {
      rustBridge.getChampSelectChat().then((msgs) => {
        if (alive && Array.isArray(msgs)) setChatMessages(msgs);
      });
    };
    poll();
    const id = setInterval(poll, 2500);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [isChampSelect, isPreview, leagueStatus?.previewChat]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [chatMessages.length]);

  const favSet = useMemo(
    () => new Set((favoriteChampionKeys || []).map((k) => Number(k))),
    [favoriteChampionKeys]
  );

  const recSpells = useMemo(
    () => getRecommendedLobbySpells(champion, selectedBuild, settings),
    [champion, selectedBuild, settings]
  );

  const curChampKey = Number(leagueStatus?.championKey || champion?.key || 0);
  const isCurrentFav = curChampKey > 0 && favSet.has(curChampKey);

  // Build unified bench pool (offered cards + bench champions, deduplicated, excluding self AND all teammates!)
  // Support BOTH real Rust LeagueStatus keys (`offeredChampionKeys`/`benchChampionKeys`) AND preview aliases!
  const benchItems = useMemo(() => {
    const out = [];
    const seen = new Set();
    const takenByTeam = new Set();
    if (curChampKey > 0) takenByTeam.add(curChampKey);
    for (const rawKey of Array.isArray(leagueStatus?.allyChampionKeys) ? leagueStatus.allyChampionKeys : []) {
      const k = Number(rawKey);
      if (k > 0) takenByTeam.add(k);
    }
    for (const tm of Array.isArray(leagueStatus?.teammates) ? leagueStatus.teammates : []) {
      const k = Number(tm?.championKey || 0);
      if (k > 0) takenByTeam.add(k);
    }

    const offered = Array.isArray(leagueStatus?.offeredChampionKeys)
      ? leagueStatus.offeredChampionKeys
      : Array.isArray(leagueStatus?.offeredChampions)
      ? leagueStatus.offeredChampions
      : [];
    const bench = Array.isArray(leagueStatus?.benchChampionKeys)
      ? leagueStatus.benchChampionKeys
      : Array.isArray(leagueStatus?.benchChampions)
      ? leagueStatus.benchChampions
      : [];

    for (const rawKey of offered) {
      const k = Number(rawKey);
      if (k <= 0 || takenByTeam.has(k) || seen.has(k)) continue;
      seen.add(k);
      out.push({ key: k, source: 'offered', champ: getChampionByKey(k) });
    }
    if (leagueStatus?.benchEnabled !== false) {
      for (const rawKey of bench) {
        const k = Number(rawKey);
        if (k <= 0 || takenByTeam.has(k) || seen.has(k)) continue;
        seen.add(k);
        out.push({ key: k, source: 'bench', champ: getChampionByKey(k) });
      }
    }
    return out;
  }, [
    leagueStatus?.offeredChampionKeys,
    leagueStatus?.offeredChampions,
    leagueStatus?.benchChampionKeys,
    leagueStatus?.benchChampions,
    leagueStatus?.benchEnabled,
    leagueStatus?.allyChampionKeys,
    leagueStatus?.teammates,
    curChampKey
  ]);

  // Random pick pool (offered + bench keys !== curChampKey)
  const randomPool = useMemo(() => {
    return benchItems.map((b) => ({ key: b.key, source: b.source }));
  }, [benchItems]);

  // Group flattened ownedSkins into 1 card per base skinNum + its child chromas
  const skinGroups = useMemo(() => {
    const raw = Array.isArray(leagueStatus?.ownedSkins) ? leagueStatus.ownedSkins : [];
    const map = new Map();
    for (const sk of raw) {
      const num = Number(sk.skinNum || 0);
      if (!map.has(num)) map.set(num, { skinNum: num, base: null, chromas: [] });
      const grp = map.get(num);
      if (sk.isChroma) {
        grp.chromas.push(sk);
      } else if (!grp.base) {
        grp.base = sk;
      } else {
        grp.chromas.push(sk);
      }
    }
    const list = [];
    for (const grp of map.values()) {
      if (!grp.base && grp.chromas.length > 0) {
        grp.base = grp.chromas[0];
        grp.chromas = grp.chromas.slice(1);
      }
      if (grp.base) list.push(grp);
    }
    return list;
  }, [leagueStatus?.ownedSkins]);

  const selectedSkinId = Number(leagueStatus?.selectedSkinId || 0);
  const equippedSkin = useMemo(
    () => (leagueStatus?.ownedSkins || []).find((sk) => Number(sk.id) === selectedSkinId) || null,
    [leagueStatus?.ownedSkins, selectedSkinId]
  );

  // Team roster for left column (self + real LCU `teammates` with trade state, or fallback `allyChampionKeys`)
  const teamRows = useMemo(() => {
    const teammates =
      Array.isArray(leagueStatus?.teammates) && leagueStatus.teammates.length > 0
        ? leagueStatus.teammates
        : Array.isArray(leagueStatus?.trades)
        ? leagueStatus.trades
        : [];
    const meName =
      leagueStatus?.summonerProfile?.gameName ||
      settings?.discordUser?.globalName ||
      'Ty';
    const rows = [
      {
        id: 'self',
        isMe: true,
        name: meName,
        championKey: curChampKey,
        champ: champion,
        tradeId: null,
        tradeState: null
      }
    ];
    if (teammates.length > 0) {
      for (const tr of teammates) {
        const ck = Number(tr.championKey || 0);
        const ch = ck > 0 ? getChampionByKey(ck) : null;
        const displayNick =
          (tr.riotId && String(tr.riotId).trim()) ||
          (tr.summonerName && String(tr.summonerName).trim()) ||
          ch?.name ||
          'Sojusznik';
        rows.push({
          id: `ally-${tr.cellId ?? tr.tradeId ?? rows.length}`,
          isMe: false,
          name: displayNick,
          championKey: ck,
          champ: ch,
          tradeId: tr.tradeId ?? null,
          tradeState: tr.tradeState || null
        });
      }
    } else if (Array.isArray(leagueStatus?.allyChampionKeys)) {
      for (const rawKey of leagueStatus.allyChampionKeys) {
        const ck = Number(rawKey || 0);
        if (ck <= 0 || ck === curChampKey) continue;
        const ch = getChampionByKey(ck);
        rows.push({
          id: `ally-key-${ck}-${rows.length}`,
          isMe: false,
          name: ch?.name || 'Sojusznik',
          championKey: ck,
          champ: ch,
          tradeId: null,
          tradeState: null
        });
      }
    }
    return rows;
  }, [
    leagueStatus?.teammates,
    leagueStatus?.trades,
    leagueStatus?.allyChampionKeys,
    leagueStatus?.summonerProfile?.gameName,
    settings?.discordUser?.globalName,
    curChampKey,
    champion
  ]);

  const spell1Id = Number(leagueStatus?.spell1Id || 32);
  const spell2Id = Number(leagueStatus?.spell2Id || 4);
  const spell1 = getSpellMeta(spell1Id);
  const spell2 = getSpellMeta(spell2Id);

  const handleSendChat = async (e) => {
    e.preventDefault();
    const txt = chatInput.trim();
    if (!txt || sendingChat || !onSendChat) return;
    setSendingChat(true);
    try {
      await onSendChat(txt);
      setChatInput('');
      if (isPreview) {
        setChatMessages((prev) => [
          ...prev,
          { id: `local-${Date.now()}`, sender: 'Ty', body: txt }
        ]);
      } else if (rustBridge.isDesktop) {
        setTimeout(() => {
          rustBridge.getChampSelectChat().then((msgs) => {
            if (Array.isArray(msgs)) setChatMessages(msgs);
          });
        }, 300);
      }
    } finally {
      setSendingChat(false);
    }
  };

  const handleRandomRoll = () => {
    if (randomPool.length === 0) return;
    const pick = randomPool[Math.floor(Math.random() * randomPool.length)];
    if (pick.source === 'bench') onBenchSwap && onBenchSwap(pick.key);
    else onPickOffered && onPickOffered(pick.key);
  };

  const handlePickSpell = (slot, spId) => {
    if (!onSetSpells) return;
    if (slot === 'D') {
      if (spId === spell2Id) onSetSpells(spId, spell1Id);
      else onSetSpells(spId, spell2Id);
    } else {
      if (spId === spell1Id) onSetSpells(spell2Id, spId);
      else onSetSpells(spell1Id, spId);
    }
    setEditingSpellSlot(null);
  };

  // Fallback compact bar if ever rendered outside champ_select (e.g. readyCheck / queue)
  if (!isChampSelect) {
    if (!isConnected && !isReadyCheck && !isInQueue) return null;
    return (
      <div className="v31-card v31-row-between" style={{ gap: 12 }}>
        {isReadyCheck ? (
          <>
            <strong style={{ fontSize: 13.5, color: '#6ee7b7' }}>Znaleziono mecz!</strong>
            <div className="v31-row">
              <button type="button" className="v31-btn primary" onClick={onAcceptMatch}>
                <Check size={14} /> Akceptuj
              </button>
              <button type="button" className="v31-btn danger" onClick={onDeclineMatch}>
                <X size={14} /> Odrzuć
              </button>
            </div>
          </>
        ) : (
          <>
            <span className="v31-muted">
              {isInQueue ? 'Szukanie meczu...' : 'Poczekalnia LoL'}
              {autoPickFavorites && favoriteChampionKeys.length > 0
                ? ` · Auto-Pick (${favoriteChampionKeys.length})`
                : ''}
            </span>
            {onToggleQueue && (
              <button
                type="button"
                className={`v31-btn ${isInQueue ? 'danger' : 'primary'}`}
                onClick={() => onToggleQueue(!isInQueue)}
              >
                {isInQueue ? <Square size={12} /> : <Play size={12} />}
                {isInQueue ? 'Anuluj' : 'Szukaj meczu'}
              </button>
            )}
          </>
        )}
      </div>
    );
  }

  const splashSkinNum = equippedSkin ? equippedSkin.skinNum : 0;
  const heroSplashUrl = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${champion.id}_${splashSkinNum}.jpg`;

  return (
    <div className="v31-cs tab-view-enter">
      {/* LEFT COLUMN (280px): TEAM + TRADES + 158px CHAT */}
      <aside className="v31-cs-left">
        <div className="v31-row-between">
          <span className="v31-cs-lbl">Drużyna i wymiany</span>
          {isPreview && onExitPreview && (
            <button
              type="button"
              className="v31-btn"
              style={{ height: 24, padding: '0 8px', fontSize: 11 }}
              onClick={onExitPreview}
            >
              <ChevronLeft size={12} /> Lobby
            </button>
          )}
        </div>

        <div className="v31-cs-team">
          {teamRows.map((row) => {
            const incoming = row.tradeState === 'RECEIVED' && row.tradeId != null;
            const sent = row.tradeState === 'SENT' && row.tradeId != null;
            const canReq = row.tradeState === 'AVAILABLE' && row.tradeId != null;
            const isRowFav = row.championKey > 0 && favSet.has(row.championKey);

            return (
              <div
                key={row.id}
                className={`v31-cs-ally ${row.isMe ? 'me' : ''} ${incoming ? 'incoming' : ''}`}
              >
                <div className="v31-cs-ally-l">
                  {row.champ?.icon ? (
                    <img src={row.champ.icon} alt={row.champ.name} className="v31-cs-ally-ava" />
                  ) : (
                    <div className="v31-cs-ally-ava" />
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div className="v31-cs-ally-name">
                      {row.isMe ? `${row.champ?.name || 'Ty'} (Ty)` : row.champ?.name || row.name}
                      {isRowFav && !row.isMe && (
                        <Star
                          size={10}
                          fill="#fbbf24"
                          color="#fbbf24"
                          style={{ marginLeft: 4, verticalAlign: 'middle' }}
                        />
                      )}
                    </div>
                    <div className="v31-cs-ally-sub">
                      {incoming
                        ? 'Prosi o wymianę!'
                        : sent
                        ? 'Wysłano prośbę...'
                        : row.isMe
                        ? selectedBuild?.name || 'ARAM: Mayhem'
                        : row.name}
                    </div>
                  </div>
                </div>

                {incoming && onTradeAction && (
                  <div className="v31-row" style={{ gap: 4 }}>
                    <button
                      type="button"
                      className="v31-cs-swap-btn ok"
                      title="Akceptuj wymianę"
                      onClick={() => onTradeAction(row.tradeId, 'accept')}
                    >
                      <Check size={13} />
                    </button>
                    <button
                      type="button"
                      className="v31-cs-swap-btn danger"
                      title="Odrzuć wymianę"
                      onClick={() => onTradeAction(row.tradeId, 'decline')}
                    >
                      <X size={13} />
                    </button>
                  </div>
                )}

                {sent && onTradeAction && (
                  <button
                    type="button"
                    className="v31-cs-swap-btn danger"
                    title="Anuluj prośbę o wymianę"
                    onClick={() => onTradeAction(row.tradeId, 'cancel')}
                  >
                    <X size={13} />
                  </button>
                )}

                {canReq && onTradeAction && (
                  <button
                    type="button"
                    className="v31-cs-swap-btn"
                    title={`Zaproponuj wymianę (${row.champ?.name || ''})`}
                    onClick={() => onTradeAction(row.tradeId, 'request')}
                  >
                    <ArrowLeftRight size={13} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* 158px PINNED LOBBY CHAT */}
        <div className="v31-cs-chat">
          <div className="v31-cs-chat-list">
            {chatMessages.length === 0 ? (
              <div className="v31-cs-chat-msg sys">Czat lobby jest pusty.</div>
            ) : (
              chatMessages.map((m, idx) => (
                <div key={m.id || idx} className={`v31-cs-chat-msg ${m.isSystem ? 'sys' : ''}`}>
                  {!m.isSystem && m.sender && <b>{m.sender}:</b>}
                  <span>{m.body}</span>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          {onSendChat && (
            <form className="v31-cs-chat-form" onSubmit={handleSendChat}>
              <input
                type="text"
                className="v31-cs-chat-input"
                maxLength={160}
                placeholder="Napisz na czacie lobby..."
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                disabled={sendingChat}
              />
              <button
                type="submit"
                className="v31-cs-swap-btn"
                style={{ width: 28, height: 28 }}
                disabled={sendingChat || !chatInput.trim()}
                title="Wyślij wiadomość"
              >
                <Send size={12} />
              </button>
            </form>
          )}
        </div>
      </aside>

      {/* RIGHT COLUMN: BENCH (48px) + HERO BUILD BANNER + SKINS (1 CARD/BASE + CHROMA DOTS) + SPELLS */}
      <div className="v31-cs-right">
        {/* BENCH BAR */}
        <div className="v31-cs-bench-bar">
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="v31-cs-lbl" style={{ marginBottom: 6 }}>
              Ławka ({benchItems.length}) — kliknij, aby wziąć
            </div>
            <div className="v31-cs-bench-icons">
              {benchItems.length === 0 ? (
                <span className="v31-muted" style={{ fontSize: 12 }}>
                  Brak wolnych postaci na ławce.
                </span>
              ) : (
                benchItems.map(({ key, source, champ }) => {
                  const isFav = favSet.has(key);
                  const tier = champ?.aramkit?.tier || null;
                  return (
                    <button
                      key={`${source}-${key}`}
                      type="button"
                      className={`v31-cs-b-slot ${isFav ? 'fav' : ''}`}
                      title={`${champ?.name || `#${key}`}${tier ? ` · Tier ${tier}` : ''}`}
                      onClick={() =>
                        source === 'bench'
                          ? onBenchSwap && onBenchSwap(key)
                          : onPickOffered && onPickOffered(key)
                      }
                    >
                      {champ?.icon && <img src={champ.icon} alt={champ.name} />}
                      {isFav && (
                        <span className="v31-cs-b-fav">
                          <Star size={9} fill="#fbbf24" color="#fbbf24" />
                        </span>
                      )}
                      {tier && <span className="v31-cs-b-tier">{tier}</span>}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="v31-row" style={{ flexShrink: 0 }}>
            {leagueStatus?.benchEnabled && Number(leagueStatus?.rerollsRemaining || 0) > 0 && onReroll && (
              <button
                type="button"
                className="v31-btn"
                onClick={onReroll}
                title="Reroll (wymień postać w ARAM)"
              >
                <RefreshCw size={13} /> Reroll ({leagueStatus.rerollsRemaining})
              </button>
            )}
            {randomPool.length > 0 && (
              <button
                type="button"
                className="v31-btn"
                onClick={handleRandomRoll}
                title="Wylosuj postać z dostępnej ławki"
              >
                <Dices size={14} /> Losuj postać
              </button>
            )}
          </div>
        </div>

        {/* HERO BANNER WITH EXPOSED SPLASH + BUILD STYLE PICKER */}
        <div className="v31-cs-hero">
          <img src={heroSplashUrl} alt={champion.name} className="v31-cs-hero-sp" />
          <div className="v31-cs-hero-scrim" aria-hidden="true" />

          <div className="v31-cs-hero-top" style={{ flexWrap: 'wrap', gap: 8, alignItems: 'flex-start' }}>
            <div style={{ minWidth: 0, flex: '1 1 180px' }}>
              <div className="v31-cs-hero-name">{champion.name}</div>
              <div className="v31-cs-hero-sub">Wybierz styl builda na ten mecz:</div>
            </div>

            <div className="v31-row" style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end', flexShrink: 1, maxWidth: '100%' }}>
              {isCurrentFav && (
                <span
                  className="v31-chip"
                  style={{
                    height: 26,
                    background: 'rgba(17,18,20,0.72)',
                    borderColor: 'rgba(251,191,36,0.45)',
                    color: '#fde68a'
                  }}
                >
                  ★ Ulubiona
                </span>
              )}
              {champion?.aramkit?.tier && (
                <span
                  className="v31-chip"
                  style={{ height: 26, background: 'rgba(17,18,20,0.72)' }}
                >
                  Tier {champion.aramkit.tier}
                </span>
              )}
              {onShareBuild && selectedBuild && (
                <button
                  type="button"
                  className="v31-cs-build-pill"
                  style={{ height: 26, padding: '0 9px', fontSize: 11.5 }}
                  title={
                    canShareToParty
                      ? 'Wyślij aktualny build znajomym w party'
                      : 'Udostępnij build w pokoju party'
                  }
                  onClick={() => onShareBuild(champion, selectedBuild)}
                >
                  <Share2 size={11} /> Wyślij do party
                </button>
              )}
              {onOpenBuildEditor && (
                <button
                  type="button"
                  className="v31-cs-build-pill"
                  style={{ height: 26, padding: '0 9px', fontSize: 11.5 }}
                  onClick={onOpenBuildEditor}
                >
                  <Pencil size={11} /> Edytuj
                </button>
              )}
            </div>
          </div>

          <div className="v31-cs-hero-builds">
            {(preferredBuilds.length > 0 ? preferredBuilds : selectedBuild ? [selectedBuild] : []).map((b) => {
              const active = b.id === selectedBuild?.id;
              const isLearned = learnedBuildInfo && learnedBuildInfo.build?.id === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  className={`v31-cs-build-pill ${active ? 'active' : ''}`}
                  onClick={(ev) => onSelectBuild && onSelectBuild(b.id, ev)}
                >
                  {isLearned ? '★ ' : ''}
                  {b.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* SKINS GRID: 1 CARD PER BASE SKIN + REAL CHROMA DOTS */}
        <div className="v31-cs-skins-wrap">
          <div className="v31-cs-lbl">
            {skinGroups.length > 0
              ? `Skórki (${skinGroups.length} unikalne — chromy wybierasz kropkami)`
              : 'Skórki'}
          </div>

          {skinGroups.length > 0 ? (
            <div className="v31-cs-skins-row">
              {skinGroups.map((grp) => {
                const { base, chromas, skinNum } = grp;
                const isGroupActive =
                  Number(base.id) === selectedSkinId ||
                  chromas.some((c) => Number(c.id) === selectedSkinId);
                const splash = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${champion.id}_${skinNum}.jpg`;

                return (
                  <div
                    key={skinNum}
                    role="button"
                    tabIndex={0}
                    className={`v31-cs-skin-card ${isGroupActive ? 'active' : ''}`}
                    onClick={() => onSelectSkin && onSelectSkin(base.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectSkin && onSelectSkin(base.id);
                      }
                    }}
                    title={base.name}
                  >
                    <img src={splash} alt={base.name} className="sk-bg" loading="lazy" />
                    <div className="v31-cs-skin-foot">
                      <strong>{base.name}</strong>
                      {chromas.length > 0 && (
                        <div
                          className="v31-cs-sk-dots"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            className={`v31-cs-sk-dot base ${Number(base.id) === selectedSkinId ? 'on' : ''}`}
                            title={`${base.name} (Bazowa)`}
                            onClick={() => onSelectSkin && onSelectSkin(base.id)}
                          />
                          {chromas.map((ch, ci) => {
                            const cols = Array.isArray(ch.colors) ? ch.colors.filter(Boolean) : [];
                            const bg =
                              cols.length >= 2
                                ? `linear-gradient(135deg, ${cols[0]} 50%, ${cols[1]} 50%)`
                                : cols.length === 1
                                ? cols[0]
                                : CHROMA_FALLBACK_SWATCHES[ci % CHROMA_FALLBACK_SWATCHES.length];
                            const activeChroma = Number(ch.id) === selectedSkinId;
                            return (
                              <button
                                key={ch.id}
                                type="button"
                                className={`v31-cs-sk-dot ${activeChroma ? 'on' : ''}`}
                                style={{ background: bg }}
                                title={ch.name || `Barwa #${ci + 1}`}
                                onClick={() => onSelectSkin && onSelectSkin(ch.id)}
                              />
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="v31-card v31-muted" style={{ flex: 1, display: 'grid', placeItems: 'center' }}>
              Brak dodatkowych skórek dla {champion.name}.
            </div>
          )}
        </div>

        {/* CLEAN SPELLS FOOTER */}
        <div className="v31-cs-foot">
          <div className="v31-row" style={{ gap: 8 }}>
            <span className="v31-cs-lbl" style={{ marginRight: 2 }}>Czary:</span>

            <button
              type="button"
              className={`v31-cs-sp-btn ${editingSpellSlot === 'D' ? 'editing' : ''}`}
              title={`D — ${spell1.name} (kliknij, aby zmienić)`}
              onClick={() => setEditingSpellSlot((s) => (s === 'D' ? null : 'D'))}
            >
              <img src={getSpellIconUrl(spell1.icon)} alt={spell1.name} />
              <kbd>D</kbd>
            </button>

            <button
              type="button"
              className="v31-cs-swap-btn"
              style={{ width: 28, height: 28 }}
              title="Zamień miejscami D ⇄ F"
              onClick={() => onSetSpells && onSetSpells(spell2Id, spell1Id)}
            >
              <ArrowLeftRight size={13} />
            </button>

            <button
              type="button"
              className={`v31-cs-sp-btn ${editingSpellSlot === 'F' ? 'editing' : ''}`}
              title={`F — ${spell2.name} (kliknij, aby zmienić)`}
              onClick={() => setEditingSpellSlot((s) => (s === 'F' ? null : 'F'))}
            >
              <img src={getSpellIconUrl(spell2.icon)} alt={spell2.name} />
              <kbd>F</kbd>
            </button>

            {recSpells && onSetSpells && (
              <button
                type="button"
                className="v31-btn"
                style={{ height: 30, padding: '0 10px', fontSize: 11.5 }}
                title={`Ustaw zalecane czary dla ${champion.name}`}
                onClick={() => onSetSpells(recSpells.spell1Id, recSpells.spell2Id)}
              >
                <Wand2 size={12} /> Zalecane
              </button>
            )}
          </div>

          <span className="v31-muted" style={{ fontSize: 12 }}>
            Runy i Zestawy LoL zsynchronizowane ✓
          </span>

          {editingSpellSlot && (
            <div className="v31-cs-sp-popover">
              <div className="v31-row-between">
                <span className="v31-cs-lbl">Wybierz czar ({editingSpellSlot})</span>
                <button
                  type="button"
                  className="v31-cs-swap-btn"
                  style={{ width: 22, height: 22 }}
                  onClick={() => setEditingSpellSlot(null)}
                >
                  <X size={11} />
                </button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 34px)', gap: 6 }}>
                {ARAM_SPELLS.map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    className={`v31-cs-sp-btn ${
                      (editingSpellSlot === 'D' ? spell1Id : spell2Id) === sp.id ? 'editing' : ''
                    }`}
                    title={sp.name}
                    onClick={() => handlePickSpell(editingSpellSlot, sp.id)}
                  >
                    <img src={getSpellIconUrl(sp.icon)} alt={sp.name} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
