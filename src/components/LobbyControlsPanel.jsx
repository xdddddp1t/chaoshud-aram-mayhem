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
            <button
              className={`btn btn-xs ${autoAccept ? 'btn-cyan' : ''}`}
              onClick={() => onToggleAutoAccept(!autoAccept)}
            >
              Auto-Accept: {autoAccept ? 'Wł.' : 'Wył.'}
            </button>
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

          {/* PERSONAL 1-LINE CHAMPION NOTE RIGHT IN LOBBY */}
          {champion?.id && (settings?.championNotes?.[champion.id] || onSaveChampionNote) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderRadius: 8, background: 'var(--bg-2)', border: '1px solid var(--border-1)' }}>
              <StickyNote size={13} color="var(--cyan)" style={{ flexShrink: 0 }} />
              <input
                type="text"
                className="search-input"
                style={{ height: 26, fontSize: 11.5, paddingLeft: 8, background: 'transparent', border: 'none' }}
                placeholder={`Notatka dla ${champion.name} (np. buduj najpierw Zhonya)...`}
                maxLength={120}
                value={settings?.championNotes?.[champion.id] || ''}
                onChange={(e) => onSaveChampionNote && onSaveChampionNote(champion.id, e.target.value)}
              />
            </div>
          )}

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

          {/* GOLDEN FAVORITE CHAMPION RADAR BANNER (RIOT-SAFE — NO AUTO-SWAP!) */}
          {availableFavChamps.length > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
                padding: '9px 12px',
                borderRadius: 9,
                background: 'rgba(251, 191, 36, 0.12)',
                border: '1.5px solid rgba(251, 191, 36, 0.55)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Star size={14} fill="#fbbf24" color="#fbbf24" />
                <span style={{ fontSize: 12.5, fontWeight: 700, color: '#fde68a' }}>
                  Ulubiona postać dostępna w lobby!
                </span>
                {availableFavChamps.map((fc) => (
                  <span
                    key={fc.key}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '2px 8px 2px 3px',
                      borderRadius: 6,
                      background: 'rgba(17, 17, 19, 0.85)',
                      border: '1px solid rgba(251, 191, 36, 0.6)',
                      fontSize: 12,
                      fontWeight: 700,
                      color: '#fef08a'
                    }}
                  >
                    <img src={fc.icon} alt="" style={{ width: 20, height: 20, borderRadius: 4 }} />
                    {fc.name}
                  </span>
                ))}
              </div>
              <span style={{ fontSize: 11, color: '#fde68a', opacity: 0.85 }}>
                Kliknij na ławce, aby natychmiast zamienić
              </span>
            </div>
          )}

          {/* TEAM COMP BALANCE ANALYZER BAR */}
          {teamComp.teamSize >= 2 && (
            <div className="team-comp-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
                <Users size={13} color="var(--text-2)" />
                <span style={{ fontSize: 11.5, fontWeight: 700 }}>Skład ({teamComp.teamSize}/5)</span>
                <div className="dmg-split-bar" title={`AP ${teamComp.apPct}% / AD ${teamComp.adPct}%`}>
                  <div className="dmg-split-ap" style={{ width: `${teamComp.apPct}%` }} />
                  <div className="dmg-split-ad" style={{ width: `${teamComp.adPct}%` }} />
                </div>
                <span style={{ fontSize: 10.5, color: 'var(--text-2)', fontVariantNumeric: 'tabular-nums' }}>
                  {teamComp.apCount} AP · {teamComp.adCount} AD · {teamComp.tankCount} Tank
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                {teamComp.warnings.map((w, i) => (
                  <span key={i} className="comp-pill warn">
                    <AlertTriangle size={10} /> {w}
                  </span>
                ))}
                {teamComp.strengths.slice(0, 2).map((s, i) => (
                  <span key={i} className="comp-pill good">
                    {s}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* INITIAL 2-3 OFFERED CHAMPION CARDS (ARAM: CHAOS) */}
          {offeredKeys.length > 0 && (
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--cyan)', marginBottom: 8 }}>
                Wybierz swojego bohatera z kart ({offeredKeys.length}):
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                {offeredKeys.map((ckey) => {
                  const oc = getChampionByKey(ckey);
                  if (!oc) return null;
                  const isFav = favSet.has(Number(ckey));
                  const isCurrent = Number(leagueStatus.championKey) === Number(ckey);
                  const roleTag = getLobbyCandidateTag(oc, teamComp);
                  const buff = formatQuickBuff(oc);
                  return (
                    <button
                      key={ckey}
                      onClick={() => onPickOffered && onPickOffered(ckey)}
                      className={`btn ${isCurrent ? 'btn-cyan' : ''}`}
                      style={{
                        padding: '7px 14px 7px 7px',
                        gap: 10,
                        borderRadius: 10,
                        borderColor: isFav ? 'var(--cyan)' : 'var(--border-2)'
                      }}
                    >
                      <img
                        src={oc.icon}
                        alt={oc.name}
                        style={{ width: 34, height: 34, borderRadius: 7 }}
                      />
                      <div style={{ textAlign: 'left' }}>
                        <div style={{ fontSize: 13.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                          {oc.name}
                          {isFav && <Star size={12} fill="#fbbf24" color="#fbbf24" />}
                          {roleTag && (
                            <span className="lobby-role-tag">{roleTag.label}</span>
                          )}
                          {buff && (
                            <span className={`mod-chip ${buff.pos ? 'pos' : 'neg'}`} style={{ fontSize: 9.5 }}>
                              {buff.text}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 10.5, opacity: 0.78 }}>
                          {isCurrent ? 'Wybrany' : 'Kliknij, aby wybrać'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* INCOMING TRADE ALERT BANNER */}
          {incomingTrade && (() => {
            const tc = getChampionByKey(incomingTrade.championKey);
            return (
              <div
                className="vfx-pulse-border"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '9px 12px',
                  borderRadius: 10,
                  background: 'rgba(52, 211, 153, 0.1)',
                  border: '1px solid rgba(52, 211, 153, 0.45)'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                  {tc && (
                    <img
                      src={tc.icon}
                      alt={tc.name}
                      style={{ width: 30, height: 30, borderRadius: 7 }}
                    />
                  )}
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: '#6ee7b7' }}>
                      Propozycja wymiany: {tc ? tc.name : 'Bohater'}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-2)' }}>
                      {incomingTrade.summonerName} chce się z Tobą zamienić
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    className="btn btn-xs btn-cyan"
                    onClick={() => onTradeAction && onTradeAction(incomingTrade.tradeId, 'accept')}
                  >
                    <Check size={12} /> Akceptuj
                  </button>
                  <button
                    className="btn btn-xs btn-danger"
                    onClick={() => onTradeAction && onTradeAction(incomingTrade.tradeId, 'decline')}
                  >
                    <X size={12} /> Odrzuć
                  </button>
                </div>
              </div>
            );
          })()}

          {/* TEAMMATES — PROPOSE CHAMPION TRADE IN LOBBY */}
          {teammates.some((t) => Number(t.championKey) > 0) && (
            <div>
              <div style={{ fontSize: 11.5, color: 'var(--text-2)', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 5 }}>
                <ArrowLeftRight size={12} color="var(--cyan)" />
                Drużyna — zaproponuj wymianę bohatera:
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                {teammates
                  .filter((t) => Number(t.championKey) > 0)
                  .map((tm) => {
                    const tc = getChampionByKey(tm.championKey);
                    if (!tc) return null;
                    const st = tm.tradeState || 'NONE';
                    const canRequest = st === 'AVAILABLE' && tm.tradeId != null;
                    const isSent = st === 'SENT' && tm.tradeId != null;
                    const isRecv = st === 'RECEIVED' && tm.tradeId != null;
                    const isFav = favSet.has(Number(tm.championKey));

                    return (
                      <div
                        key={tm.cellId}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 7,
                          padding: '4px 8px 4px 5px',
                          borderRadius: 8,
                          background: isRecv
                            ? 'rgba(52, 211, 153, 0.12)'
                            : isSent
                            ? 'var(--cyan-soft)'
                            : 'var(--bg-2)',
                          border: isRecv
                            ? '1px solid rgba(52, 211, 153, 0.45)'
                            : isFav
                            ? '1px solid var(--cyan-border)'
                            : '1px solid var(--border-1)'
                        }}
                      >
                        <img
                          src={tc.icon}
                          alt={tc.name}
                          style={{ width: 24, height: 24, borderRadius: 5 }}
                        />
                        <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.2 }}>
                          <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-1)', display: 'flex', alignItems: 'center', gap: 4 }}>
                            {tc.name}
                            {isFav && <Star size={10} fill="#fbbf24" color="#fbbf24" />}
                          </span>
                          {(() => {
                            const url = buildLobbyPlayAramUrl(tm.riotId, region);
                            if (url) {
                              return (
                                <a
                                  href={url}
                                  target="_blank"
                                  rel="noreferrer"
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    rustBridge.openExternalUrl(url);
                                  }}
                                  title={`Sprawdź profil ${tm.riotId} na playaram.gg`}
                                  style={{
                                    fontSize: 9.5,
                                    color: 'var(--cyan)',
                                    textDecoration: 'none',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 2
                                  }}
                                >
                                  <span>{tm.riotId}</span>
                                  <ExternalLink size={8.5} />
                                </a>
                              );
                            }
                            return (
                              <span style={{ fontSize: 9.5, color: 'var(--text-3)' }}>
                                {tm.summonerName}
                              </span>
                            );
                          })()}
                        </div>

                        {canRequest ? (
                          <button
                            type="button"
                            className="btn btn-xs btn-cyan"
                            style={{ padding: '2px 7px', fontSize: 10.5 }}
                            onClick={() => onTradeAction && onTradeAction(tm.tradeId, 'request')}
                            title={`Zaproponuj wymianę na ${tc.name}`}
                          >
                            <ArrowLeftRight size={10} /> Wymień
                          </button>
                        ) : isSent ? (
                          <button
                            type="button"
                            className="btn btn-xs btn-danger"
                            style={{ padding: '2px 7px', fontSize: 10.5 }}
                            onClick={() => onTradeAction && onTradeAction(tm.tradeId, 'cancel')}
                            title="Anuluj propozycję wymiany"
                          >
                            Anuluj
                          </button>
                        ) : isRecv ? (
                          <div style={{ display: 'flex', gap: 4 }}>
                            <button
                              type="button"
                              className="btn btn-xs btn-cyan"
                              style={{ padding: '2px 6px', fontSize: 10 }}
                              onClick={() => onTradeAction && onTradeAction(tm.tradeId, 'accept')}
                            >
                              <Check size={10} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-xs btn-danger"
                              style={{ padding: '2px 6px', fontSize: 10 }}
                              onClick={() => onTradeAction && onTradeAction(tm.tradeId, 'decline')}
                            >
                              <X size={10} />
                            </button>
                          </div>
                        ) : (
                          <span style={{ fontSize: 10, color: 'var(--text-3)', padding: '0 4px' }}>
                            {st === 'BUSY' ? 'Zajęty' : '—'}
                          </span>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* BENCH (DOSTĘPNI BOHATEROWIE) */}
          {leagueStatus.benchEnabled && benchKeys.length > 0 && (
            <div>
              <div style={{ fontSize: 11.5, color: 'var(--text-2)', marginBottom: 6 }}>
                Dostępni bohaterowie (ławka — kliknij, aby zabrać):
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                {benchKeys.map((ckey) => {
                  const bc = getChampionByKey(ckey);
                  if (!bc) return null;
                  const isFav = favSet.has(Number(ckey));
                  const roleTag = getLobbyCandidateTag(bc, teamComp);
                  const buff = formatQuickBuff(bc);
                  return (
                    <button
                      key={ckey}
                      onClick={() => onBenchSwap(ckey)}
                      className="btn btn-xs"
                      style={{
                        padding: '4px 9px 4px 4px',
                        gap: 6,
                        borderColor: isFav ? 'rgba(251, 191, 36, 0.8)' : roleTag ? 'var(--mint-border)' : undefined,
                        background: isFav ? 'rgba(251, 191, 36, 0.12)' : undefined
                      }}
                    >
                      <img
                        src={bc.icon}
                        alt={bc.name}
                        style={{ width: 24, height: 24, borderRadius: 5 }}
                      />
                      <span>{bc.name}</span>
                      {roleTag && <span className="lobby-role-tag">{roleTag.label}</span>}
                      {buff && (
                        <span className={`mod-chip ${buff.pos ? 'pos' : 'neg'}`} style={{ fontSize: 9.5 }}>
                          {buff.text}
                        </span>
                      )}
                      {isFav && <Star size={10} fill="#fbbf24" color="#fbbf24" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* OWNED SKINS */}
          {ownedSkins.length > 1 && (
            <div style={{ paddingTop: 6, borderTop: '1px solid var(--border-1)' }}>
              <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginBottom: 6 }}>
                Twoje skórki ({ownedSkins.length}):
              </div>
              <div style={{ display: 'flex', gap: 7, overflowX: 'auto', paddingBottom: 3 }}>
                {ownedSkins.map((sk) => {
                  const active = Number(leagueStatus.selectedSkinId) === Number(sk.id);
                  const thumbUrl = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${champion.id}_${sk.skinNum}.jpg`;
                  return (
                    <div
                      key={sk.id}
                      onClick={() => onSelectSkin(sk.id)}
                      style={{
                        flexShrink: 0,
                        width: 126,
                        borderRadius: 8,
                        overflow: 'hidden',
                        cursor: 'pointer',
                        background: 'var(--bg-2)',
                        border: active ? '1.5px solid var(--cyan)' : '1px solid var(--border-1)'
                      }}
                    >
                      <div
                        style={{
                          height: 52,
                          backgroundImage: `url(${thumbUrl})`,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center 20%'
                        }}
                      />
                      <div
                        style={{
                          padding: '5px 7px',
                          fontSize: 10.5,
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

          {/* CHAMP SELECT TEAM CHAT BAR */}
          {onSendChat && (
            <div style={{ paddingTop: 8, borderTop: '1px solid var(--border-1)', display: 'flex', flexDirection: 'column', gap: 7 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, fontWeight: 700, color: 'var(--text-2)' }}>
                <MessageSquare size={12} color="var(--cyan)" /> Czat drużynowy (Champ Select)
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
                  placeholder="Napisz wiadomość do drużyny w lobby..."
                  maxLength={160}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn btn-xs btn-cyan"
                  disabled={sendingChat || !chatInput.trim()}
                >
                  <Send size={11} /> Wyślij
                </button>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
