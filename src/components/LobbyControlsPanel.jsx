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
  ChevronLeft
} from 'lucide-react';
import { Card, Badge, Button, Popover, PopoverTrigger, PopoverContent } from './ui';
import { getChampionByKey } from '../engine/recommender';
import { getRecommendedLobbySpells } from '../engine/matchHelpers';
import { getSpellIconUrl } from '../utils/ddragon';
import { rustBridge } from '../bridge';
import { cn } from '../lib/utils';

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

  // Team roster for left column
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

  // Fallback compact bar if ever rendered outside champ_select
  if (!isChampSelect) {
    if (!isConnected && !isReadyCheck && !isInQueue) return null;
    return (
      <Card className="px-4 py-3 flex items-center justify-between gap-3">
        {isReadyCheck ? (
          <>
            <strong className="text-[13.5px] text-[#6ee7b7]">Znaleziono mecz!</strong>
            <div className="flex items-center gap-2">
              <Button variant="primary" size="md" onClick={onAcceptMatch}>
                <Check size={14} /> Akceptuj
              </Button>
              <Button variant="danger" size="md" onClick={onDeclineMatch}>
                <X size={14} /> Odrzuć
              </Button>
            </div>
          </>
        ) : (
          <>
            <span className="text-[12.5px] text-[var(--ch-muted)]">
              {isInQueue ? 'Szukanie meczu...' : 'Poczekalnia LoL'}
              {autoPickFavorites && favoriteChampionKeys.length > 0
                ? ` · Auto-Pick (${favoriteChampionKeys.length})`
                : ''}
            </span>
            {onToggleQueue && (
              <Button
                variant={isInQueue ? 'danger' : 'primary'}
                size="md"
                onClick={() => onToggleQueue(!isInQueue)}
              >
                {isInQueue ? <Square size={12} /> : <Play size={12} />}
                {isInQueue ? 'Anuluj' : 'Szukaj meczu'}
              </Button>
            )}
          </>
        )}
      </Card>
    );
  }

  const splashSkinNum = equippedSkin ? equippedSkin.skinNum : 0;
  const heroSplashUrl = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${champion.id}_${splashSkinNum}.jpg`;

  const renderSpellPicker = (slot, currentId, label, spellMeta) => (
    <Popover
      open={editingSpellSlot === slot}
      onOpenChange={(open) => setEditingSpellSlot(open ? slot : null)}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          title={`${slot} — ${spellMeta.name} (kliknij, aby zmienić)`}
          className={cn(
            'relative w-[36px] h-[36px] rounded-[8px] border border-solid p-0 overflow-hidden cursor-pointer transition-all bg-[var(--ch-canvas)] shrink-0',
            editingSpellSlot === slot
              ? 'border-[var(--ch-accent)] shadow-[0_0_0_2px_rgba(var(--ch-accent-rgb),0.28)]'
              : 'border-[var(--ch-border-strong)] hover:border-[var(--ch-accent)]'
          )}
        >
          <img
            src={getSpellIconUrl(spellMeta.icon)}
            alt={spellMeta.name}
            className="w-full h-full object-cover block"
          />
          <kbd className="absolute right-[2px] bottom-[2px] rounded-[3px] bg-black/85 px-[3px] text-[9px] font-extrabold text-[var(--ch-fg)] leading-tight">
            {label}
          </kbd>
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-auto p-2.5 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[11px] font-extrabold uppercase tracking-[0.05em] text-[var(--ch-muted)]">
            Wybierz czar ({slot})
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="w-[22px] h-[22px]"
            onClick={() => setEditingSpellSlot(null)}
          >
            <X size={11} />
          </Button>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {ARAM_SPELLS.map((sp) => (
            <button
              key={sp.id}
              type="button"
              title={sp.name}
              onClick={() => handlePickSpell(slot, sp.id)}
              className={cn(
                'w-[36px] h-[36px] rounded-[8px] border border-solid p-0 overflow-hidden cursor-pointer transition-all bg-[var(--ch-canvas)]',
                currentId === sp.id
                  ? 'border-[var(--ch-accent)] shadow-[0_0_0_2px_rgba(var(--ch-accent-rgb),0.3)]'
                  : 'border-[var(--ch-border-mid)] hover:border-[var(--ch-accent)]'
              )}
            >
              <img
                src={getSpellIconUrl(sp.icon)}
                alt={sp.name}
                className="w-full h-full object-cover block"
              />
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );

  return (
    <div className="tab-view-enter grid grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,1fr)] gap-3 h-[calc(100vh-100px)] min-h-0 overflow-hidden box-border">
      {/* LEFT COLUMN: TEAM + TRADES + 158px CHAT */}
      <aside className="flex flex-col gap-2 min-h-0 overflow-hidden">
        <div className="flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] font-extrabold uppercase tracking-[0.06em] text-[var(--ch-muted)]">
            Drużyna i wymiany
          </span>
          {isPreview && onExitPreview && (
            <Button
              variant="secondary"
              size="sm"
              className="h-[24px] px-2 text-[11px]"
              onClick={onExitPreview}
            >
              <ChevronLeft size={12} /> Lobby
            </Button>
          )}
        </div>

        <div className="flex flex-col gap-1.5 flex-1 min-h-0 overflow-y-auto pr-0.5">
          {teamRows.map((row) => {
            const incoming = row.tradeState === 'RECEIVED' && row.tradeId != null;
            const sent = row.tradeState === 'SENT' && row.tradeId != null;
            const canReq = row.tradeState === 'AVAILABLE' && row.tradeId != null;
            const isRowFav = row.championKey > 0 && favSet.has(row.championKey);

            return (
              <div
                key={row.id}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-[10px] border border-solid px-2.5 py-2 box-border transition-colors',
                  row.isMe
                    ? 'border-[var(--ch-accent-border)] bg-[var(--ch-accent-soft)]'
                    : incoming
                    ? 'border-[rgba(52,211,153,0.55)] bg-[rgba(16,185,129,0.12)]'
                    : 'border-[var(--ch-border)] bg-[var(--ch-card)]'
                )}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  {row.champ?.icon ? (
                    <img
                      src={row.champ.icon}
                      alt={row.champ.name}
                      className="w-[34px] h-[34px] rounded-[8px] object-cover border border-solid border-[var(--ch-border-mid)] shrink-0"
                    />
                  ) : (
                    <div className="w-[34px] h-[34px] rounded-[8px] border border-solid border-[var(--ch-border)] bg-[var(--ch-canvas)] shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-bold text-[var(--ch-fg)] truncate flex items-center gap-1">
                      <span className="truncate">
                        {row.isMe ? `${row.champ?.name || 'Ty'} (Ty)` : row.champ?.name || row.name}
                      </span>
                      {isRowFav && !row.isMe && (
                        <Star size={10} fill="#fbbf24" color="#fbbf24" className="shrink-0" />
                      )}
                    </div>
                    <div className="text-[11px] text-[var(--ch-muted)] truncate">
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
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      variant="primary"
                      size="icon"
                      className="w-[26px] h-[26px] bg-[#10b981] text-[#052e16] hover:bg-[#34d399]"
                      title="Akceptuj wymianę"
                      onClick={() => onTradeAction(row.tradeId, 'accept')}
                    >
                      <Check size={13} />
                    </Button>
                    <Button
                      variant="danger"
                      size="icon"
                      className="w-[26px] h-[26px]"
                      title="Odrzuć wymianę"
                      onClick={() => onTradeAction(row.tradeId, 'decline')}
                    >
                      <X size={13} />
                    </Button>
                  </div>
                )}

                {sent && onTradeAction && (
                  <Button
                    variant="danger"
                    size="icon"
                    className="w-[26px] h-[26px] shrink-0"
                    title="Anuluj prośbę o wymianę"
                    onClick={() => onTradeAction(row.tradeId, 'cancel')}
                  >
                    <X size={13} />
                  </Button>
                )}

                {canReq && onTradeAction && (
                  <Button
                    variant="secondary"
                    size="icon"
                    className="w-[26px] h-[26px] shrink-0"
                    title={`Zaproponuj wymianę (${row.champ?.name || ''})`}
                    onClick={() => onTradeAction(row.tradeId, 'request')}
                  >
                    <ArrowLeftRight size={13} />
                  </Button>
                )}
              </div>
            );
          })}
        </div>

        {/* 158px PINNED LOBBY CHAT */}
        <Card className="h-[158px] shrink-0 flex flex-col overflow-hidden p-2 gap-1.5">
          <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-1 pr-0.5 text-[11.5px] leading-snug">
            {chatMessages.length === 0 ? (
              <div className="text-[var(--ch-muted)] italic">Czat lobby jest pusty.</div>
            ) : (
              chatMessages.map((m, idx) => (
                <div
                  key={m.id || idx}
                  className={cn(
                    'break-words',
                    m.isSystem ? 'text-[var(--ch-muted)] italic' : 'text-[var(--ch-secondary)]'
                  )}
                >
                  {!m.isSystem && m.sender && (
                    <b className="text-[var(--ch-fg)] mr-1">{m.sender}:</b>
                  )}
                  <span>{m.body}</span>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          {onSendChat && (
            <form className="flex items-center gap-1.5 shrink-0" onSubmit={handleSendChat}>
              <input
                type="text"
                maxLength={160}
                placeholder="Napisz na czacie lobby..."
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                disabled={sendingChat}
                className="flex-1 min-w-0 h-[28px] rounded-[7px] border border-solid border-[var(--ch-border-mid)] bg-[var(--ch-canvas)] px-2.5 text-[11.5px] text-[var(--ch-fg)] placeholder:text-[var(--ch-muted)] outline-none focus-visible:border-[var(--ch-accent)]"
              />
              <Button
                type="submit"
                variant="secondary"
                size="icon"
                className="w-[28px] h-[28px] shrink-0"
                disabled={sendingChat || !chatInput.trim()}
                title="Wyślij wiadomość"
              >
                <Send size={12} />
              </Button>
            </form>
          )}
        </Card>
      </aside>

      {/* RIGHT COLUMN: BENCH + HERO BUILD BANNER + SKINS + SPELLS */}
      <div className="flex flex-col gap-2.5 min-w-0 min-h-0 overflow-hidden">
        {/* BENCH BAR */}
        <Card className="px-3 py-2 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1">
            <div className="text-[10.5px] font-extrabold uppercase tracking-[0.06em] text-[var(--ch-muted)] mb-1.5">
              Ławka ({benchItems.length}) — kliknij, aby wziąć
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {benchItems.length === 0 ? (
                <span className="text-[12px] text-[var(--ch-muted)]">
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
                      title={`${champ?.name || `#${key}`}${tier ? ` · Tier ${tier}` : ''}`}
                      onClick={() =>
                        source === 'bench'
                          ? onBenchSwap && onBenchSwap(key)
                          : onPickOffered && onPickOffered(key)
                      }
                      className={cn(
                        'relative w-[38px] h-[38px] rounded-[8px] border border-solid p-0 overflow-hidden cursor-pointer transition-transform hover:scale-105 bg-[var(--ch-canvas)] shrink-0',
                        isFav
                          ? 'border-[#fbbf24] shadow-[0_0_8px_rgba(251,191,36,0.35)]'
                          : 'border-[var(--ch-border-mid)] hover:border-[var(--ch-accent)]'
                      )}
                    >
                      {champ?.icon && (
                        <img
                          src={champ.icon}
                          alt={champ.name}
                          className="w-full h-full object-cover block"
                        />
                      )}
                      {isFav && (
                        <span className="absolute top-[1px] left-[1px] rounded-[3px] bg-black/75 p-[1px] flex">
                          <Star size={8} fill="#fbbf24" color="#fbbf24" />
                        </span>
                      )}
                      {tier && (
                        <span className="absolute bottom-[1px] right-[1px] rounded-[3px] bg-black/85 px-[3px] text-[8.5px] font-black text-[var(--ch-fg)] leading-tight">
                          {tier}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {leagueStatus?.benchEnabled && Number(leagueStatus?.rerollsRemaining || 0) > 0 && onReroll && (
              <Button
                variant="secondary"
                size="sm"
                className="h-[30px] text-[11.5px]"
                onClick={onReroll}
                title="Reroll (wymień postać w ARAM)"
              >
                <RefreshCw size={12} /> Reroll ({leagueStatus.rerollsRemaining})
              </Button>
            )}
            {randomPool.length > 0 && (
              <Button
                variant="secondary"
                size="sm"
                className="h-[30px] text-[11.5px]"
                onClick={handleRandomRoll}
                title="Wylosuj postać z dostępnej ławki"
              >
                <Dices size={13} /> Losuj postać
              </Button>
            )}
          </div>
        </Card>

        {/* HERO BANNER WITH EXPOSED SPLASH + BUILD STYLE PICKER */}
        <div className="relative rounded-[14px] border border-solid border-[var(--ch-border-mid)] overflow-hidden min-h-[140px] max-h-[168px] shrink-0 flex flex-col justify-between p-3.5 box-border bg-[var(--ch-card)]">
          <img
            src={heroSplashUrl}
            alt={champion.name}
            className="absolute inset-0 w-full h-full object-cover object-[center_22%] pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'linear-gradient(100deg, rgba(8,10,14,0.88) 0%, rgba(8,10,14,0.48) 54%, rgba(8,10,14,0.72) 100%), linear-gradient(180deg, rgba(8,10,14,0.28) 0%, rgba(8,10,14,0.82) 100%)'
            }}
          />

          <div className="relative z-10 flex items-start justify-between gap-2 flex-wrap">
            <div className="min-w-0">
              <div className="text-[22px] font-black text-white leading-tight drop-shadow">
                {champion.name}
              </div>
              <div className="text-[12px] text-white/75 mt-0.5">
                Wybierz styl builda na ten mecz:
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap justify-end">
              {isCurrentFav && (
                <Badge variant="warning" className="h-[24px] bg-black/70 text-[11px]">
                  ★ Ulubiona
                </Badge>
              )}
              {champion?.aramkit?.tier && (
                <Badge variant="default" className="h-[24px] bg-black/70 text-white text-[11px]">
                  Tier {champion.aramkit.tier}
                </Badge>
              )}
              {onOpenBuildEditor && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="h-[26px] px-2.5 bg-black/70 text-white border-white/25 hover:bg-black/85 text-[11.5px]"
                  onClick={onOpenBuildEditor}
                >
                  <Pencil size={11} /> Edytuj
                </Button>
              )}
            </div>
          </div>

          <div className="relative z-10 flex items-center gap-1.5 flex-wrap">
            {(preferredBuilds.length > 0 ? preferredBuilds : selectedBuild ? [selectedBuild] : []).map((b) => {
              const active = b.id === selectedBuild?.id;
              const isLearned = learnedBuildInfo && learnedBuildInfo.build?.id === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={(ev) => onSelectBuild && onSelectBuild(b.id, ev)}
                  className={cn(
                    'inline-flex items-center gap-1 h-[28px] px-3 rounded-full border border-solid text-[12px] font-bold cursor-pointer transition-colors',
                    active
                      ? 'border-[var(--ch-accent)] bg-[var(--ch-accent)] text-[var(--ch-accent-fg)]'
                      : 'border-white/25 bg-black/60 text-white/90 hover:bg-black/80 hover:border-white/45'
                  )}
                >
                  {isLearned ? '★ ' : ''}
                  {b.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* SKINS GRID: 1 CARD PER BASE SKIN + REAL CHROMA DOTS */}
        <div className="flex flex-col gap-1.5 flex-1 min-h-0 overflow-hidden">
          <span className="text-[11px] font-extrabold uppercase tracking-[0.06em] text-[var(--ch-muted)] shrink-0">
            {skinGroups.length > 0
              ? `Skórki (${skinGroups.length} unikalne — chromy wybierasz kropkami)`
              : 'Skórki'}
          </span>

          {skinGroups.length > 0 ? (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2 overflow-y-auto pr-0.5 flex-1 min-h-0 content-start">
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
                    title={base.name}
                    onClick={() => onSelectSkin && onSelectSkin(base.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectSkin && onSelectSkin(base.id);
                      }
                    }}
                    className={cn(
                      'relative h-[108px] rounded-[11px] border border-solid overflow-hidden cursor-pointer transition-all bg-[var(--ch-canvas)]',
                      isGroupActive
                        ? 'border-[var(--ch-accent)] shadow-[0_0_0_1.5px_rgba(var(--ch-accent-rgb),0.5)]'
                        : 'border-[var(--ch-border-mid)] hover:border-[var(--ch-border-strong)]'
                    )}
                  >
                    <img
                      src={splash}
                      alt={base.name}
                      loading="lazy"
                      className="w-full h-full object-cover object-[center_20%] block"
                    />
                    <div
                      className="absolute inset-x-0 bottom-0 px-2.5 pt-6 pb-2 flex flex-col gap-1"
                      style={{
                        background:
                          'linear-gradient(180deg, transparent 0%, rgba(8,10,14,0.92) 72%)'
                      }}
                    >
                      <strong className="text-[11.5px] font-bold text-white truncate">
                        {base.name}
                      </strong>
                      {chromas.length > 0 && (
                        <div
                          className="flex items-center gap-1 flex-wrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            title={`${base.name} (Bazowa)`}
                            onClick={() => onSelectSkin && onSelectSkin(base.id)}
                            className={cn(
                              'w-[13px] h-[13px] rounded-full border border-solid p-0 cursor-pointer bg-white/80',
                              Number(base.id) === selectedSkinId
                                ? 'border-[var(--ch-accent)] scale-125 shadow-[0_0_0_1px_#000]'
                                : 'border-black/60 hover:scale-110'
                            )}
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
                                style={{ background: bg }}
                                title={ch.name || `Barwa #${ci + 1}`}
                                onClick={() => onSelectSkin && onSelectSkin(ch.id)}
                                className={cn(
                                  'w-[13px] h-[13px] rounded-full border border-solid p-0 cursor-pointer transition-transform',
                                  activeChroma
                                    ? 'border-[var(--ch-accent)] scale-125 shadow-[0_0_0_1px_#000]'
                                    : 'border-black/60 hover:scale-110'
                                )}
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
            <Card className="flex-1 flex items-center justify-center text-[12.5px] text-[var(--ch-muted)]">
              Brak dodatkowych skórek dla {champion.name}.
            </Card>
          )}
        </div>

        {/* CLEAN SPELLS FOOTER WITH RADIX POPOVER */}
        <Card className="px-3 py-2 flex items-center justify-between gap-2 shrink-0 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-extrabold uppercase tracking-[0.06em] text-[var(--ch-muted)] mr-0.5">
              Czary:
            </span>
            {renderSpellPicker('D', spell1Id, 'D', spell1)}
            <Button
              variant="secondary"
              size="icon"
              className="w-[28px] h-[28px]"
              title="Zamień miejscami D ⇄ F"
              onClick={() => onSetSpells && onSetSpells(spell2Id, spell1Id)}
            >
              <ArrowLeftRight size={13} />
            </Button>
            {renderSpellPicker('F', spell2Id, 'F', spell2)}

            {recSpells && onSetSpells && (
              <Button
                variant="secondary"
                size="sm"
                className="h-[30px] px-2.5 text-[11.5px]"
                title={`Ustaw zalecane czary dla ${champion.name}`}
                onClick={() => onSetSpells(recSpells.spell1Id, recSpells.spell2Id)}
              >
                <Wand2 size={12} /> Zalecane
              </Button>
            )}
          </div>

          <span className="text-[12px] text-[#6ee7b7] font-semibold">
            Runy i Zestawy LoL zsynchronizowane ✓
          </span>
        </Card>
      </div>
    </div>
  );
}
