import React, { useState, useMemo, useEffect, useRef } from 'react';
import { X, Check, Sparkles, BookOpen, ExternalLink, Layers } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, Badge, Button, Tooltip, TooltipTrigger } from './ui';
import { ItemTooltipContent } from './ItemTooltipCard';
import {
  getBuildsForChampion,
  getRankedAugments,
  getItem,
  getItemByNumericId,
  findChampionByName,
  getChampionById
} from '../engine/recommender';
import { classifyEnemyLiveBuild } from '../engine/matchHelpers';
import { getNextSkillRecommendation } from '../data/skillOrders';
import { getItemIconUrl } from '../utils/ddragon';
import { rustBridge } from '../bridge';
import { cn } from '../lib/utils';

function formatItemName(it, languageMode) {
  if (!it) return '';
  return languageMode === 'en_only' ? it.name : it.namePl || it.name;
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

function getToneVariant(tone) {
  if (tone === 'ap' || tone === 'magic') return 's';
  if (tone === 'ad' || tone === 'crit') return 'warning';
  if (tone === 'tank') return 'success';
  if (tone === 'burst' || tone === 'lethality') return 'danger';
  return 'default';
}

export default function ChampionBuildsModal({
  player,
  allPlayers = [],
  onSelectPlayer,
  customBuilds = null,
  languageMode = 'pl_dual',
  region = 'eune',
  onClose
}) {
  const champion = useMemo(() => {
    if (!player) return null;
    return findChampionByName(player.championName) || getChampionById(player.championName);
  }, [player]);

  const { preferred, others } = useMemo(
    () => (champion ? getBuildsForChampion(champion, customBuilds) : { preferred: [], others: [] }),
    [champion, customBuilds]
  );

  const liveBuild = useMemo(
    () => (champion ? classifyEnemyLiveBuild(champion, player?.items || []) : null),
    [champion, player?.items]
  );

  const [selectedBuildId, setSelectedBuildId] = useState(null);
  const [showOtherBuilds, setShowOtherBuilds] = useState(false);
  const lastChampIdRef = useRef(null);

  // Auto-select ONLY when switching to a different champion so off-meta choices are never overwritten by live updates!
  useEffect(() => {
    const cid = champion?.id || null;
    if (lastChampIdRef.current === cid) return;
    lastChampIdRef.current = cid;
    setShowOtherBuilds(false);
    if (!preferred.length) {
      setSelectedBuildId(null);
      return;
    }
    if (liveBuild?.fromLiveItems && liveBuild.buildKey) {
      const k = String(liveBuild.buildKey).toLowerCase();
      const hit = preferred.find((b) => {
        const bid = String(b.id || '').toLowerCase();
        if (k.includes('tank')) return bid.includes('tank');
        if (k.includes('ap_burn')) return bid.includes('burn') || bid.includes('ap');
        if (k.includes('ap')) return bid.includes('ap');
        if (k.includes('lethality')) return bid.includes('lethality') || bid.includes('assassin');
        if (k.includes('crit') || k.includes('onhit')) return bid.includes('crit') || bid.includes('onhit') || bid.includes('adc');
        if (k.includes('bruiser')) return bid.includes('bruiser');
        if (k.includes('enchanter') || k.includes('support')) return bid.includes('enchanter') || bid.includes('support');
        return false;
      });
      if (hit) {
        setSelectedBuildId(hit.id);
        return;
      }
    }
    setSelectedBuildId(preferred[0].id);
  }, [champion?.id, liveBuild?.buildKey, liveBuild?.fromLiveItems, preferred]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose && onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const activeBuild = useMemo(() => {
    return (
      preferred.find((b) => b.id === selectedBuildId) ||
      others.find((b) => b.id === selectedBuildId) ||
      preferred[0] ||
      others[0] ||
      null
    );
  }, [preferred, others, selectedBuildId]);

  const topAugments = useMemo(() => {
    if (!champion || !activeBuild) return [];
    return getRankedAugments(champion, activeBuild, [], player?.items || []).slice(0, 6);
  }, [champion, activeBuild, player?.items]);

  const skillRec = useMemo(
    () => (champion && activeBuild ? getNextSkillRecommendation(champion.id, activeBuild, null) : null),
    [champion, activeBuild]
  );

  if (!player || !champion) return null;

  const ownedIds = new Set(
    (player.items || []).filter((id) => Number(id) > 0 && Number(id) !== 2052).map(String)
  );
  const aramUrl = buildPlayAramUrl(player.riotId, region);

  const renderItemGroup = (label, keys) => {
    const items = (keys || []).map((k) => getItem(k)).filter(Boolean);
    if (!items.length) return null;
    return (
      <div className="flex flex-col gap-1.5">
        <div className="text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--ch-muted)]">
          {label}
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {items.map((it) => {
            const owned = ownedIds.has(String(it.id));
            const nm = formatItemName(it, languageMode);
            return (
              <Tooltip key={it.key}>
                <TooltipTrigger asChild>
                  <div
                    className={cn(
                      'inline-flex items-center gap-2 rounded-[9px] border border-solid px-2 py-1.5 cursor-default transition-colors max-w-[220px]',
                      owned
                        ? 'border-[rgba(52,211,153,0.48)] bg-[rgba(16,185,129,0.12)]'
                        : 'border-[var(--ch-border)] bg-[var(--ch-canvas)] hover:border-[var(--ch-border-strong)]'
                    )}
                  >
                    <img
                      src={it.icon}
                      alt=""
                      className="w-[28px] h-[28px] rounded-[6px] object-cover border border-solid border-[var(--ch-border-mid)] shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-[11.5px] font-semibold text-[var(--ch-fg)] truncate">
                        {nm}
                      </div>
                      {it.gold > 0 && (
                        <div className="text-[10px] text-[var(--ch-muted)] tabular-nums">
                          {it.gold}g
                        </div>
                      )}
                    </div>
                    {owned && <Check size={12} color="#34d399" className="shrink-0" />}
                  </div>
                </TooltipTrigger>
                <ItemTooltipContent item={it} name={nm} tagLabel={owned ? `${label} · Kupiony` : label} />
              </Tooltip>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose && onClose(); }}>
      <DialogContent
        size="lg"
        className="w-[min(920px,94vw)] max-h-[88vh] overflow-y-auto p-[14px_18px_16px] flex flex-col gap-3"
        aria-describedby={undefined}
      >
        <DialogTitle className="sr-only">
          {champion.name} — Buildy i top karty
        </DialogTitle>

        {/* TOP ROSTER QUICK SWITCHER STRIP */}
        {allPlayers.length > 1 && onSelectPlayer && (
          <div className="flex items-center gap-1 flex-wrap pb-2 border-0 border-b border-solid border-[var(--ch-border)]">
            {allPlayers.map((rp, idx) => {
              const rCh = findChampionByName(rp.championName) || getChampionById(rp.championName);
              const isSelected =
                rp.championName === player.championName && Boolean(rp.isAlly) === Boolean(player.isAlly);
              return (
                <button
                  key={`${rp.championName}-${rp.isAlly ? 'a' : 'e'}-${idx}`}
                  type="button"
                  onClick={() => onSelectPlayer(rp)}
                  title={`${rCh?.name || rp.championName} (${rp.isAlly ? 'Sojusznik' : 'Wróg'})`}
                  className={cn(
                    'inline-flex items-center gap-1.5 h-[28px] px-2 rounded-[8px] border border-solid text-[11px] font-bold cursor-pointer transition-colors',
                    isSelected
                      ? rp.isAlly
                        ? 'border-[#34d399] bg-[rgba(16,185,129,0.2)] text-[#a7f3d0]'
                        : 'border-[#f87171] bg-[rgba(239,68,68,0.2)] text-[#fecaca]'
                      : rp.isAlly
                      ? 'border-[var(--ch-border)] bg-[var(--ch-canvas)] text-[var(--ch-secondary)] hover:border-[rgba(52,211,153,0.45)] hover:text-[var(--ch-fg)]'
                      : 'border-[var(--ch-border)] bg-[var(--ch-canvas)] text-[var(--ch-secondary)] hover:border-[rgba(248,113,113,0.45)] hover:text-[var(--ch-fg)]'
                  )}
                >
                  {rCh && (
                    <img
                      src={rCh.icon}
                      alt=""
                      className="w-[18px] h-[18px] rounded-[4px] object-cover shrink-0"
                    />
                  )}
                  <span className="truncate max-w-[82px]">{rCh?.name || rp.championName}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* CHAMPION HEADER */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={champion.icon}
              alt={champion.name}
              className="w-[50px] h-[50px] rounded-[12px] object-cover border border-solid border-[var(--ch-border-strong)] shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[17px] font-extrabold text-[var(--ch-fg)]">{champion.name}</span>
                <Badge variant={player.isAlly ? 'success' : 'danger'} className="text-[10px]">
                  {player.isMe ? 'TY' : player.isAlly ? 'SOJUSZNIK' : 'PRZECIWNIK'}
                </Badge>
                {champion.aramkit && (
                  <Badge variant="accent" className="text-[10.5px]">
                    Tier {champion.aramkit.tier} · {champion.aramkit.winRate}% WR
                  </Badge>
                )}
                {liveBuild && (
                  <Badge variant={getToneVariant(liveBuild.tone)} className="text-[10.5px]">
                    {liveBuild.fromLiveItems ? `Buduje: ${liveBuild.label}` : `Typowo: ${liveBuild.label}`}
                  </Badge>
                )}
              </div>
              <div className="text-[11.5px] text-[var(--ch-muted)] mt-1 flex items-center gap-2 flex-wrap tabular-nums">
                <span>
                  Poz. {player.level || 1} · {player.kills ?? 0}/{player.deaths ?? 0}/{player.assists ?? 0} · {player.creepScore ?? 0} CS
                </span>
                {skillRec && (
                  <span>
                    · Max: <strong className="text-[var(--ch-accent)]">{skillRec.priority.join(' › ')}</strong>
                  </span>
                )}
                {aramUrl && (
                  <a
                    href={aramUrl}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      rustBridge.openExternalUrl(aramUrl);
                    }}
                    className="inline-flex items-center gap-1 text-[var(--ch-accent)] hover:underline font-semibold no-underline"
                  >
                    {player.riotId} <ExternalLink size={10} />
                  </a>
                )}
              </div>
            </div>
          </div>

          <Button variant="ghost" size="icon" onClick={onClose} title="Zamknij (Esc)">
            <X size={15} />
          </Button>
        </div>

        {/* CURRENT LIVE INVENTORY STRIP */}
        {ownedIds.size > 0 && (
          <div className="flex items-center gap-2 flex-wrap rounded-[10px] border border-solid border-[var(--ch-border)] bg-[var(--ch-canvas)] px-3 py-2">
            <span className="text-[11px] font-bold text-[var(--ch-muted)] shrink-0">
              Aktualny ekwipunek w meczu:
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              {(player.items || [])
                .filter((id) => Number(id) > 0 && Number(id) !== 2052)
                .slice(0, 6)
                .map((iid, idx) => {
                  const known = getItemByNumericId(iid);
                  const nm = known ? formatItemName(known, languageMode) : `#${iid}`;
                  return (
                    <Tooltip key={`${iid}-${idx}`}>
                      <TooltipTrigger asChild>
                        <div className="inline-flex items-center gap-1.5 rounded-[7px] border border-solid border-[rgba(52,211,153,0.35)] bg-[rgba(16,185,129,0.1)] px-1.5 py-1 text-[11px] font-semibold text-[var(--ch-fg)]">
                          <img
                            src={getItemIconUrl(iid, known?.icon || null)}
                            alt=""
                            className="w-[18px] h-[18px] rounded-[4px] object-cover shrink-0"
                          />
                          <span>{nm}</span>
                        </div>
                      </TooltipTrigger>
                      {known && <ItemTooltipContent item={known} name={nm} tagLabel="Aktualny ekwipunek" />}
                    </Tooltip>
                  );
                })}
            </div>
          </div>
        )}

        {/* SELECTABLE BUILD TABS FOR THIS CHAMPION */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[var(--ch-fg)]">
              <BookOpen size={13} className="text-[var(--ch-accent)]" />
              Możliwe buildy dla {champion.name} ({preferred.length})
            </span>
            {others.length > 0 && (
              <Button
                variant="secondary"
                size="sm"
                className="h-[26px] text-[11.5px]"
                onClick={() => setShowOtherBuilds((v) => !v)}
              >
                <Layers size={11} /> {showOtherBuilds ? 'Ukryj off-meta' : `Pokaż off-meta (+${others.length})`}
              </Button>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {preferred.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setSelectedBuildId(b.id)}
                className={cn(
                  'inline-flex items-center gap-1 h-[28px] px-2.5 rounded-[8px] border border-solid text-[12px] font-bold cursor-pointer transition-colors',
                  activeBuild?.id === b.id
                    ? 'border-[var(--ch-accent)] bg-[var(--ch-accent)] text-[var(--ch-accent-fg)]'
                    : 'border-[var(--ch-border-mid)] bg-[var(--ch-elevated)] text-[var(--ch-secondary)] hover:text-[var(--ch-fg)]'
                )}
              >
                {b.name}
                {b.badge && <span className="opacity-75 text-[10px]">{b.badge}</span>}
              </button>
            ))}
            {showOtherBuilds &&
              others.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setSelectedBuildId(b.id)}
                  className={cn(
                    'inline-flex items-center gap-1 h-[28px] px-2.5 rounded-[8px] border border-solid text-[12px] font-bold cursor-pointer transition-colors',
                    activeBuild?.id === b.id
                      ? 'border-[var(--ch-accent)] bg-[var(--ch-accent)] text-[var(--ch-accent-fg)]'
                      : 'border-[var(--ch-border)] bg-[var(--ch-canvas)] text-[var(--ch-muted)] hover:text-[var(--ch-fg)]'
                  )}
                >
                  {b.name}
                </button>
              ))}
          </div>
        </div>

        {/* BUILD ITEM PATH */}
        {activeBuild && (
          <div className="flex flex-col gap-2.5 rounded-[12px] border border-solid border-[var(--ch-border)] bg-[var(--ch-elevated)]/40 p-3">
            {renderItemGroup('Start (1. składnik)', activeBuild.starter)}
            {renderItemGroup('Główne przedmioty (Core)', activeBuild.core)}
            {renderItemGroup('Buty', activeBuild.boots)}
            {renderItemGroup('Sytuacyjne / Kontry', activeBuild.situational)}
          </div>
        )}

        {/* TOP 6 RECOMMENDED AUGMENTS */}
        {topAugments.length > 0 && (
          <div className="flex flex-col gap-2 pt-2.5 border-0 border-t border-solid border-[var(--ch-border)]">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[var(--ch-fg)]">
              <Sparkles size={13} color="#fbbf24" /> Top karty dla {champion.name} ({activeBuild?.name})
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
              {topAugments.map((aug) => {
                const rawTier = String(aug.dynamicTier || '').toUpperCase();
                const isSPlus = rawTier === 'S+' || rawTier === 'MUST HAVE';
                const tierLabel = isSPlus ? 'S+' : rawTier || 'B';
                const tierVariant = isSPlus
                  ? 'splus'
                  : ['S', 'A', 'B', 'C', 'D'].includes(rawTier)
                  ? rawTier.toLowerCase()
                  : 'b';
                return (
                  <div
                    key={aug.id}
                    title={languageMode === 'en_only' ? aug.description : aug.descPl || aug.description}
                    className="flex items-center gap-2 rounded-[10px] border border-solid border-[var(--ch-border)] bg-[var(--ch-canvas)] p-2 min-w-0"
                  >
                    {aug.icon && (
                      <img
                        src={aug.icon}
                        alt=""
                        className="w-[30px] h-[30px] rounded-[7px] object-cover border border-solid border-[var(--ch-border-mid)] shrink-0"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-[11.5px] font-bold text-[var(--ch-fg)] truncate">
                        {languageMode === 'en_only' ? aug.name : aug.namePl || aug.name}
                      </div>
                      <div className="text-[10px] text-[var(--ch-muted)] truncate">{aug.tier}</div>
                    </div>
                    <Badge variant={tierVariant} className="text-[10px] px-[7px] py-[3px] shrink-0">
                      {tierLabel} {aug.score}
                    </Badge>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
