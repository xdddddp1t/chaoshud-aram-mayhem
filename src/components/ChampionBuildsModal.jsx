import React, { useState, useMemo, useEffect, useRef } from 'react';
import { X, Check, Sparkles, BookOpen, ExternalLink, Layers } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, Badge, Tooltip, TooltipTrigger } from './ui';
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
      <div className="cbm-item-group">
        <div className="cbm-group-label">{label}</div>
        <div className="cbm-item-row">
          {items.map((it) => {
            const owned = ownedIds.has(String(it.id));
            const nm = formatItemName(it, languageMode);
            return (
              <Tooltip key={it.key}>
                <TooltipTrigger asChild>
                  <div className={`cbm-item-chip ${owned ? 'owned' : ''}`}>
                    <img src={it.icon} alt="" />
                    <div style={{ minWidth: 0 }}>
                      <div className="cbm-item-name">{nm}</div>
                      {it.gold > 0 && <div className="cbm-item-gold">{it.gold}g</div>}
                    </div>
                    {owned && <Check size={12} color="#34d399" style={{ flexShrink: 0 }} />}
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
        className="cbm-modal w-[min(920px,94vw)] max-h-[88vh] overflow-y-auto p-[14px_18px_16px] flex flex-col gap-2.5"
        aria-describedby={undefined}
      >
        <DialogTitle style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0,0,0,0)' }}>
          {champion.name} — Buildy i top karty
        </DialogTitle>
        {/* TOP ROSTER QUICK SWITCHER STRIP (HOP BETWEEN ALL 10 PLAYERS IN 1 CLICK!) */}
        {allPlayers.length > 1 && onSelectPlayer && (
          <div className="cbm-roster-bar">
            {allPlayers.map((rp, idx) => {
              const rCh = findChampionByName(rp.championName) || getChampionById(rp.championName);
              const isSelected =
                rp.championName === player.championName && Boolean(rp.isAlly) === Boolean(player.isAlly);
              return (
                <button
                  key={`${rp.championName}-${rp.isAlly ? 'a' : 'e'}-${idx}`}
                  type="button"
                  className={`cbm-roster-pill ${rp.isAlly ? 'ally' : 'enemy'} ${isSelected ? 'active' : ''}`}
                  onClick={() => onSelectPlayer(rp)}
                  title={`${rCh?.name || rp.championName} (${rp.isAlly ? 'Sojusznik' : 'Wróg'})`}
                >
                  {rCh && <img src={rCh.icon} alt="" />}
                  <span>{rCh?.name || rp.championName}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* CHAMPION HEADER */}
        <div className="cbm-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <img src={champion.icon} alt={champion.name} className="cbm-champ-ava" />
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 17, fontWeight: 800 }}>{champion.name}</span>
                <span className={`cbm-team-tag ${player.isAlly ? 'ally' : 'enemy'}`}>
                  {player.isMe ? 'TY' : player.isAlly ? 'SOJUSZNIK' : 'PRZECIWNIK'}
                </span>
                {champion.aramkit && (
                  <span className="ak-tier-pill">
                    Tier {champion.aramkit.tier} · {champion.aramkit.winRate}% WR
                  </span>
                )}
                {liveBuild && (
                  <span className={`enemy-build-badge tone-${liveBuild.tone}`}>
                    {liveBuild.fromLiveItems ? `Buduje: ${liveBuild.label}` : `Typowo: ${liveBuild.label}`}
                  </span>
                )}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 3, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span>
                  Poz. {player.level || 1} · {player.kills ?? 0}/{player.deaths ?? 0}/{player.assists ?? 0} · {player.creepScore ?? 0} CS
                </span>
                {skillRec && (
                  <span>
                    · Max: <strong style={{ color: 'var(--cyan)' }}>{skillRec.priority.join(' › ')}</strong>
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
                    style={{ color: 'var(--cyan)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 3, fontWeight: 600 }}
                  >
                    {player.riotId} <ExternalLink size={10} />
                  </a>
                )}
              </div>
            </div>
          </div>

          <button type="button" className="icon-btn-sm" onClick={onClose} title="Zamknij (Esc)">
            <X size={15} />
          </button>
        </div>

        {/* CURRENT LIVE INVENTORY STRIP */}
        {ownedIds.size > 0 && (
          <div className="cbm-live-inv">
            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-3)' }}>
              Aktualny ekwipunek w meczu:
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
              {(player.items || [])
                .filter((id) => Number(id) > 0 && Number(id) !== 2052)
                .slice(0, 6)
                .map((iid, idx) => {
                  const known = getItemByNumericId(iid);
                  return (
                    <div key={`${iid}-${idx}`} className="item-chip-compact owned">
                      <img src={getItemIconUrl(iid, known?.icon || null)} alt="" />
                      <span>{known ? formatItemName(known, languageMode) : `#${iid}`}</span>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {/* SELECTABLE BUILD TABS FOR THIS CHAMPION */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <span className="section-title">
              <BookOpen size={13} color="var(--cyan)" /> Możliwe buildy dla {champion.name} ({preferred.length})
            </span>
            {others.length > 0 && (
              <button
                type="button"
                className="v31-btn"
                style={{ height: 26, fontSize: 11.5 }}
                onClick={() => setShowOtherBuilds((v) => !v)}
              >
                <Layers size={11} /> {showOtherBuilds ? 'Ukryj off-meta' : `Pokaż off-meta (+${others.length})`}
              </button>
            )}
          </div>

          <div className="cbm-build-tabs">
            {preferred.map((b) => (
              <button
                key={b.id}
                type="button"
                className={`v31-chip ${activeBuild?.id === b.id ? 'active' : ''}`}
                style={{ height: 28, fontSize: 12 }}
                onClick={() => setSelectedBuildId(b.id)}
              >
                {b.name}
                {b.badge && <span style={{ opacity: 0.72, marginLeft: 4, fontSize: 10 }}>{b.badge}</span>}
              </button>
            ))}
            {showOtherBuilds &&
              others.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  className={`v31-chip ${activeBuild?.id === b.id ? 'active' : ''}`}
                  style={{ height: 28, fontSize: 12, opacity: activeBuild?.id === b.id ? 1 : 0.75 }}
                  onClick={() => setSelectedBuildId(b.id)}
                >
                  {b.name}
                </button>
              ))}
          </div>
        </div>

        {/* BUILD ITEM PATH */}
        {activeBuild && (
          <div className="cbm-build-body">
            {renderItemGroup('Start (1. składnik)', activeBuild.starter)}
            {renderItemGroup('Główne przedmioty (Core)', activeBuild.core)}
            {renderItemGroup('Buty', activeBuild.boots)}
            {renderItemGroup('Sytuacyjne / Kontry', activeBuild.situational)}
          </div>
        )}

        {/* TOP 6 RECOMMENDED AUGMENTS FOR THIS CHAMPION & BUILD */}
        {topAugments.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, paddingTop: 8, borderTop: '1px solid var(--border-1)' }}>
            <span className="section-title">
              <Sparkles size={13} color="#fbbf24" /> Top karty dla {champion.name} ({activeBuild?.name})
            </span>
            <div className="cbm-augs-grid">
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
                    className="cbm-aug-chip"
                    title={languageMode === 'en_only' ? aug.description : aug.descPl || aug.description}
                  >
                    {aug.icon && <img src={aug.icon} alt="" />}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="cbm-aug-name">
                        {languageMode === 'en_only' ? aug.name : aug.namePl || aug.name}
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text-3)' }}>{aug.tier}</div>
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
