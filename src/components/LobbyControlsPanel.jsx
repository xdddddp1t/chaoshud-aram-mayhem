import React, { useState, useMemo, useEffect } from 'react';
import {
  Check,
  X,
  Dices,
  Play,
  Square,
  Zap,
  Star,
  ArrowLeftRight,
  Wand2,
  AlertTriangle,
  Users,
  ExternalLink,
  MessageSquare,
  Send,
  StickyNote
} from 'lucide-react';
import { getChampionByKey } from '../engine/recommender';
import {
  analyzeTeamComposition,
  getLobbyCandidateTag,
  getRecommendedLobbySpells
} from '../engine/matchHelpers';
import { getSpellIconUrl } from '../utils/ddragon';
import { rustBridge } from '../bridge';

// ARAM: Mayhem Summoner Spells (Flash is mandatory, Exhaust is disabled in ARAM: Mayhem!)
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

function getSpellMeta(id) {
  return ARAM_SPELLS.find((s) => s.id === Number(id)) || ARAM_SPELLS[0];
}

function buildLobbyPlayAramUrl(riotId, region = 'eune') {
  const raw = String(riotId || '').trim();
  const hashIdx = raw.indexOf('#');
  if (hashIdx <= 0 || hashIdx >= raw.length - 1) return null;
  const gameName = raw.slice(0, hashIdx).trim();
  const tagLine = raw.slice(hashIdx + 1).trim();
  if (!gameName || !tagLine) return null;
  const reg = String(region || 'eune').toLowerCase();
  return `https://playaram.gg/en/profile/${encodeURIComponent(reg)}/${encodeURIComponent(gameName)}%23${encodeURIComponent(tagLine)}`;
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
  onSaveChampionNote
}) {
  const [editingSpellSlot, setEditingSpellSlot] = useState(null);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);

  const isReadyCheck = leagueStatus.readyCheckActive;
  const isInQueue = leagueStatus.inQueue;
  const isChampSelect = leagueStatus.phase === 'champ_select';
  const isConnected = leagueStatus.connected;

  useEffect(() => {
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
  }, [isChampSelect]);

  const handleSendTeamChat = async (e) => {
    e.preventDefault();
    const txt = chatInput.trim();
    if (!txt || sendingChat || !onSendChat) return;
    setSendingChat(true);
    try {
      await onSendChat(txt);
      setChatInput('');
      setTimeout(() => {
        rustBridge.getChampSelectChat().then((msgs) => {
          if (Array.isArray(msgs)) setChatMessages(msgs);
        });
      }, 300);
    } finally {
      setSendingChat(false);
    }
  };

  const formatTime = (sec) => {
    const m = Math.floor((sec || 0) / 60);
    const s = (sec || 0) % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const s1 = leagueStatus.spell1Id || 32;
  const s2 = leagueStatus.spell2Id || 4;
  const ownedSkins = leagueStatus.ownedSkins || [];
  const offeredKeys = leagueStatus.offeredChampionKeys || [];
  const benchKeys = leagueStatus.benchChampionKeys || [];
  const teammates = leagueStatus.teammates || [];
  const incomingTrade = teammates.find((t) => t.tradeState === 'RECEIVED' && t.tradeId != null);
  const favSet = useMemo(() => new Set(favoriteChampionKeys.map(Number)), [favoriteChampionKeys]);
  const curChampKey = Number(leagueStatus.championKey || 0);
  const availableFavChamps = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const k of [...offeredKeys, ...benchKeys]) {
      const nk = Number(k);
      if (nk > 0 && nk !== curChampKey && favSet.has(nk) && !seen.has(nk)) {
        seen.add(nk);
        const ch = getChampionByKey(nk);
        if (ch) out.push(ch);
      }
    }
    return out;
  }, [offeredKeys, benchKeys, curChampKey, favSet]);

  const teamComp = useMemo(
    () => analyzeTeamComposition(leagueStatus.allyChampionKeys || [], champion, []),
    [leagueStatus.allyChampionKeys, champion]
  );

  const recSpells = useMemo(
    () => getRecommendedLobbySpells(champion, selectedBuild, settings),
    [champion, selectedBuild, settings]
  );
  const spellsAlreadyOptimal =
    recSpells &&
    Number(s1) === recSpells.spell1Id &&
    Number(s2) === recSpells.spell2Id;

  const formatQuickBuff = (c) => {
    const m = c?.aramModifiers;
    if (!m) return null;
    if (m.dmg_dealt && m.dmg_dealt !== 1) {
      const p = Math.round((m.dmg_dealt - 1) * 100);
      return { text: `${p > 0 ? '+' : ''}${p}%`, pos: p > 0 };
    }
    if (m.dmg_taken && m.dmg_taken !== 1) {
      const p = Math.round((m.dmg_taken - 1) * 100);
      return { text: `${p > 0 ? '+' : ''}${p}% obr`, pos: p < 0 };
    }
    return null;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* READY CHECK */}
      {isReadyCheck && (
        <div
          className="card-surface"
          style={{
            borderColor: 'var(--cyan-border)',
            background: 'var(--cyan-soft)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 14,
            padding: '12px 16px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Zap size={18} color="var(--cyan)" />
            <div>
              <div style={{ fontSize: 14, fontWeight: 700 }}>Znaleziono mecz!</div>
              <div style={{ fontSize: 12, color: 'var(--text-2)' }}>
                {leagueStatus.readyCheckResponse === 'Accepted'
                  ? 'Zaakceptowano — oczekiwanie na graczy...'
                  : 'Potwierdź gotowość:'}
              </div>
            </div>
          </div>
          {leagueStatus.readyCheckResponse !== 'Accepted' && (
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-cyan" onClick={onAcceptMatch}>
                <Check size={14} /> Akceptuj
              </button>
              <button className="btn btn-danger" onClick={onDeclineMatch}>
                <X size={14} /> Odrzuć
              </button>
            </div>
          )}
        </div>
      )}

      {/* QUEUE BAR */}
      {isConnected &&
        leagueStatus.phase !== 'in_game' &&
        leagueStatus.phase !== 'loading' &&
        leagueStatus.phase !== 'game_start' &&
        !isChampSelect && (
        <div
          className="card-surface"
          style={{
            padding: '10px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <span className={`dot ${isInQueue ? 'live' : 'lobby'}`} />
            <span style={{ fontSize: 12.5, fontWeight: 500 }}>
              {isInQueue
                ? `Szukanie meczu (${formatTime(leagueStatus.queueTime)})`
                : leagueStatus.phase === 'end_of_game'
                ? 'Ekran po meczu'
                : leagueStatus.phase === 'reconnect'
                ? 'Mecz w toku (Reconnect)'
                : leagueStatus.phase === 'lobby'
                ? 'Poczekalnia gry'
                : 'Połączono z klientem gry (Menu)'}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            {isInQueue ? (
              <button className="btn btn-xs btn-danger" onClick={() => onToggleQueue(false)}>
                <Square size={10} /> Anuluj
              </button>
            ) : (
              <button className="btn btn-xs btn-cyan" onClick={() => onToggleQueue(true)}>
                <Play size={11} /> Szukaj meczu
              </button>
            )}
          </div>
        </div>
      )}

      {/* CHAMP SELECT LIVE PANEL */}
      {isChampSelect && (
        <div className="card-surface" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="section-title">
                Lobby — {leagueStatus.gameMode || 'Wybór bohatera'}
              </span>
              {autoPickFavorites && favoriteChampionKeys.length > 0 && (
                leagueStatus.queueId === 2400 ? (
                  <span className="cyan-chip">
                    <Zap size={10} /> Auto-Wybór ulubionych aktywny ({favoriteChampionKeys.length})
                  </span>
                ) : (
                  <span
                    className="pill-tag"
                    title="Auto-Pick działa wyłącznie w kolejce ARAM: Mayhem (2400), żeby nie lockować postaci na Rankedach ani innych trybach"
                  >
                    Auto-Pick wstrzymany ({leagueStatus.gameMode || 'inna kolejka'})
                  </span>
                )
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  background: 'var(--bg-2)',
                  border: '1px solid var(--border-1)',
                  borderRadius: 8,
                  padding: '2px 6px'
                }}
              >
                {[
                  [1, s1],
                  [2, s2]
                ].map(([slot, sid]) => {
                  const sm = getSpellMeta(sid);
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setEditingSpellSlot(editingSpellSlot === slot ? null : slot)}
                      title={`Czar [${slot === 1 ? 'D' : 'F'}]: ${sm.name}`}
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 5,
                        border:
                          editingSpellSlot === slot
                            ? '1.5px solid var(--cyan)'
                            : '1px solid var(--border-2)',
                        padding: 0,
                        overflow: 'hidden',
                        cursor: 'pointer',
                        background: 'var(--bg-0)'
                      }}
                    >
                      <img
                        src={getSpellIconUrl(sm.icon)}
                        alt={sm.name}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    </button>
                  );
                })}
                <button
                  type="button"
                  className="btn btn-xs"
                  style={{ padding: '2px 5px', fontSize: 10 }}
                  onClick={() => onSetSpells(s2, s1)}
                >
                  D↔F
                </button>
              </div>

              {recSpells && !spellsAlreadyOptimal && (
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={() => onSetSpells(recSpells.spell1Id, recSpells.spell2Id)}
                  title={`Ustaw optymalne czary dla ${champion.name}: ${recSpells.label}`}
                >
                  <Wand2 size={11} /> {recSpells.label}
                </button>
              )}

              {leagueStatus.benchEnabled && leagueStatus.rerollsRemaining > 0 && (
                <button className="btn btn-xs btn-cyan" onClick={onReroll}>
                  <Dices size={12} /> Reroll ({leagueStatus.rerollsRemaining})
                </button>
              )}

              {(() => {
                const pool = [
                  ...offeredKeys.map((k) => ({ key: Number(k), src: 'offered' })),
                  ...benchKeys.map((k) => ({ key: Number(k), src: 'bench' }))
                ].filter((x) => x.key > 0 && x.key !== curChampKey);
                if (pool.length === 0) return null;
                return (
                  <button
                    type="button"
                    className="btn btn-xs"
                    title="Wylosuj losowego bohatera z dostępnej ławki lub oferty"
                    onClick={() => {
                      const pick = pool[Math.floor(Math.random() * pool.length)];
                      if (!pick) return;
                      if (pick.src === 'bench' && onBenchSwap) onBenchSwap(pick.key);
                      else if (onPickOffered) onPickOffered(pick.key);
                    }}
                  >
                    <Dices size={12} /> Losuj postać
                  </button>
                );
              })()}
            </div>
          </div>

          {editingSpellSlot && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                flexWrap: 'wrap',
                padding: '8px 10px',
                background: 'var(--bg-2)',
                borderRadius: 9,
                border: '1px solid var(--border-2)'
              }}
            >
              <span style={{ fontSize: 11.5, color: 'var(--text-2)' }}>
                Czar [{editingSpellSlot === 1 ? 'D' : 'F'}]:
              </span>
              {ARAM_SPELLS.map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  className="btn btn-xs"
                  style={{ padding: '3px 7px 3px 3px', gap: 5 }}
                  onClick={() => {
                    if (editingSpellSlot === 1) {
                      onSetSpells(sp.id, sp.id === s2 ? s1 : s2);
                    } else {
                      onSetSpells(sp.id === s1 ? s2 : s1, sp.id);
                    }
                    setEditingSpellSlot(null);
                  }}
                >
                  <img
                    src={getSpellIconUrl(sp.icon)}
                    alt={sp.name}
                    style={{ width: 18, height: 18, borderRadius: 4 }}
                  />
                  <span>{sp.name}</span>
                </button>
              ))}
            </div>
          )}

          {/* TEAM COMP BALANCE ANALYZER BAR */}
          {teamComp.teamSize >= 2 && (
            <div className="team-comp-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
                <Users size={13} color="var(--text-2)" />
                <span style={{ fontSize: 12, fontWeight: 700 }}>Skład ({teamComp.teamSize}/5)</span>
                <div className="dmg-split-bar" title={`AP ${teamComp.apPct}% / AD ${teamComp.adPct}%`}>
                  <div className="dmg-split-ap" style={{ width: `${teamComp.apPct}%` }} />
                  <div className="dmg-split-ad" style={{ width: `${teamComp.adPct}%` }} />
                </div>
                <span style={{ fontSize: 12, color: 'var(--text-2)', fontVariantNumeric: 'tabular-nums' }}>
                  {teamComp.apCount} AP · {teamComp.adCount} AD · {teamComp.tankCount} Tank
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                {teamComp.warnings.slice(0, 1).map((w, i) => (
                  <span key={i} className="comp-pill warn">
                    <AlertTriangle size={11} /> {w}
                  </span>
                ))}
                {teamComp.warnings.length === 0 &&
                  teamComp.strengths.slice(0, 1).map((s, i) => (
                    <span key={i} className="comp-pill good">
                      {s}
                    </span>
                  ))}
              </div>
            </div>
          )}

          {/* UNIFIED 48PX BENCH & OFFERED CHAMPION POOL (NO DUPLICATES, FAVORITE STAR ON TILE) */}
          {(() => {
            const seen = new Set();
            const pool = [];
            for (const k of offeredKeys) {
              const num = Number(k);
              if (num > 0 && !seen.has(num)) {
                seen.add(num);
                pool.push({ key: num, src: 'offered' });
              }
            }
            if (leagueStatus.benchEnabled) {
              for (const k of benchKeys) {
                const num = Number(k);
                if (num > 0 && num !== curChampKey && !seen.has(num)) {
                  seen.add(num);
                  pool.push({ key: num, src: 'bench' });
                }
              }
            }
            if (pool.length === 0) return null;
            return (
              <div className="cs-pool-wrap">
                <div className="cs-section-label">
                  Ławka i dostępne ({pool.length})
                </div>
                <div className="cs-pool-row">
                  {pool.map(({ key: ckey, src }) => {
                    const ch = getChampionByKey(ckey);
                    if (!ch) return null;
                    const isFav = favSet.has(ckey);
                    const isCurrent = curChampKey === ckey;
                    const roleTag = getLobbyCandidateTag(ch, teamComp);
                    const buff = formatQuickBuff(ch);
                    const tipParts = [
                      ch.name,
                      src === 'offered' ? 'Oferta' : 'Ławka',
                      roleTag ? roleTag.label : null,
                      buff ? buff.text : null
                    ].filter(Boolean);
                    return (
                      <button
                        key={`${src}-${ckey}`}
                        type="button"
                        className={`cs-pool-tile ${isFav ? 'is-fav' : ''} ${isCurrent ? 'is-current' : ''}`}
                        title={tipParts.join(' · ')}
                        onClick={() =>
                          src === 'bench'
                            ? onBenchSwap && onBenchSwap(ckey)
                            : onPickOffered && onPickOffered(ckey)
                        }
                      >
                        <img src={ch.icon} alt={ch.name} />
                        {isFav && (
                          <span className="cs-pool-fav-star" aria-label="Ulubiony">
                            <Star size={10} fill="#fbbf24" color="#fbbf24" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* COMPACT 36PX TRADES STRIP (INCOMING ALERT + TEAMMATES IN ONE ROW) */}
          {(incomingTrade || teammates.some((t) => Number(t.championKey) > 0)) && (
            <div className="cs-trades-wrap">
              <div className="cs-section-label">
                <ArrowLeftRight size={12} color="var(--cyan)" /> Wymiany
              </div>
              <div className="cs-trades-strip">
                {incomingTrade && (() => {
                  const tc = getChampionByKey(incomingTrade.championKey);
                  return (
                    <div className="cs-trade-pill incoming vfx-pulse-border">
                      {tc && <img src={tc.icon} alt={tc.name} />}
                      <span className="cs-trade-name" title={`${incomingTrade.summonerName} proponuje wymianę`}>
                        {tc ? tc.name : 'Wymiana'}
                      </span>
                      <button
                        type="button"
                        className="btn btn-xs btn-cyan"
                        onClick={() => onTradeAction && onTradeAction(incomingTrade.tradeId, 'accept')}
                        title="Akceptuj wymianę"
                      >
                        <Check size={12} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-xs btn-danger"
                        onClick={() => onTradeAction && onTradeAction(incomingTrade.tradeId, 'decline')}
                        title="Odrzuć wymianę"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  );
                })()}

                {teammates
                  .filter((t) => Number(t.championKey) > 0)
                  .map((tm) => {
                    const tc = getChampionByKey(tm.championKey);
                    if (!tc) return null;
                    const st = tm.tradeState || 'NONE';
                    const canRequest = st === 'AVAILABLE' && tm.tradeId != null;
                    const isSent = st === 'SENT' && tm.tradeId != null;
                    const isRecv = st === 'RECEIVED' && tm.tradeId != null;
                    if (isRecv && incomingTrade && incomingTrade.tradeId === tm.tradeId) {
                      return null;
                    }
                    const isFav = favSet.has(Number(tm.championKey));

                    return (
                      <div
                        key={tm.cellId}
                        className={`cs-trade-pill ${isRecv ? 'incoming' : isSent ? 'sent' : ''} ${isFav ? 'is-fav' : ''}`}
                        title={`${tc.name} · ${tm.riotId || tm.summonerName}`}
                      >
                        <img src={tc.icon} alt={tc.name} />
                        <span className="cs-trade-name">
                          {tc.name}
                          {isFav && <Star size={10} fill="#fbbf24" color="#fbbf24" />}
                        </span>
                        {canRequest ? (
                          <button
                            type="button"
                            className="btn btn-xs btn-cyan"
                            onClick={() => onTradeAction && onTradeAction(tm.tradeId, 'request')}
                            title={`Zaproponuj wymianę na ${tc.name}`}
                          >
                            <ArrowLeftRight size={11} />
                          </button>
                        ) : isSent ? (
                          <button
                            type="button"
                            className="btn btn-xs btn-danger"
                            onClick={() => onTradeAction && onTradeAction(tm.tradeId, 'cancel')}
                            title="Anuluj propozycję wymiany"
                          >
                            <X size={11} />
                          </button>
                        ) : isRecv ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-xs btn-cyan"
                              onClick={() => onTradeAction && onTradeAction(tm.tradeId, 'accept')}
                            >
                              <Check size={11} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-xs btn-danger"
                              onClick={() => onTradeAction && onTradeAction(tm.tradeId, 'decline')}
                            >
                              <X size={11} />
                            </button>
                          </>
                        ) : null}
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* OWNED SKINS */}
          {ownedSkins.length > 1 && (
            <div style={{ paddingTop: 6, borderTop: '1px solid var(--border-1)' }}>
              <div className="cs-section-label">Skórki ({ownedSkins.length})</div>
              <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
                {ownedSkins.map((sk) => {
                  const active = Number(leagueStatus.selectedSkinId) === Number(sk.id);
                  const thumbUrl = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${champion.id}_${sk.skinNum}.jpg`;
                  return (
                    <div
                      key={sk.id}
                      onClick={() => onSelectSkin(sk.id)}
                      style={{
                        flexShrink: 0,
                        width: 112,
                        borderRadius: 8,
                        overflow: 'hidden',
                        cursor: 'pointer',
                        background: 'var(--bg-2)',
                        border: active ? '1.5px solid var(--cyan)' : '1px solid var(--border-1)'
                      }}
                    >
                      <div
                        style={{
                          height: 44,
                          backgroundImage: `url(${thumbUrl})`,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center 20%'
                        }}
                      />
                      <div
                        style={{
                          padding: '4px 6px',
                          fontSize: 12,
                          fontWeight: active ? 600 : 500,
                          color: active ? 'var(--text-1)' : 'var(--text-2)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis'
                        }}
                        title={sk.name}
                      >
                        {sk.name}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* CHAMP SELECT TEAM CHAT BAR (CAPPED AT 160PX) */}
          {onSendChat && (
            <div className="cs-chat-box">
              <div className="cs-section-label">
                <MessageSquare size={12} color="var(--cyan)" /> Czat drużynowy
              </div>
              {chatMessages.length > 0 && (
                <div className="cs-chat-log">
                  {chatMessages.map((m, idx) => (
                    <div key={m.id || idx} className={`cs-chat-msg ${m.isSystem ? 'sys' : ''}`}>
                      {!m.isSystem && <strong className="cs-chat-sender">{m.sender}: </strong>}
                      <span>{m.body}</span>
                    </div>
                  ))}
                </div>
              )}
              <form onSubmit={handleSendTeamChat} style={{ display: 'flex', gap: 6 }}>
                <input
                  type="text"
                  className="search-input"
                  style={{ height: 32, fontSize: 12, paddingLeft: 10, flex: 1 }}
                  placeholder="Napisz do drużyny..."
                  maxLength={160}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn btn-xs btn-cyan"
                  disabled={sendingChat || !chatInput.trim()}
                >
                  <Send size={12} /> Wyślij
                </button>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
