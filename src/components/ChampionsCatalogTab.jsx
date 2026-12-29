import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  X,
  Check,
  Star,
  Sparkles,
  Shield,
  Footprints,
  ShoppingBag,
  Layers,
  Swords
} from 'lucide-react';
import {
  ALL_CHAMPIONS,
  COUNTER_RULES,
  getBuildsForChampion,
  getItem,
  getRankedAugments
} from '../engine/recommender';
import { getNextSkillRecommendation } from '../data/skillOrders';
import { fetchChampionAbilities, onIconError } from '../utils/ddragon';
import {
  Card,
  Badge,
  Button,
  Input,
  Tooltip,
  TooltipTrigger,
  TooltipContent
} from './ui';
import { cn } from '../lib/utils';

const COUNTER_RULE_TAG = {
  anti_heal: { label: 'Anty-heal', variant: 'danger' },
  anti_shield: { label: 'Anty-tarcze', variant: 'warning' },
  anti_tank: { label: 'Na tanków', variant: 'accent' },
  anti_ap: { label: 'Defensywa AP', variant: 's' },
  anti_crit: { label: 'Defensywa AD', variant: 'default' },
  anti_as: { label: 'Anty-AS', variant: 'default' },
  anti_cc: { label: 'Anty-CC', variant: 'success' },
  anti_burst: { label: 'Przeżywalność', variant: 'splus' }
};

const ALT_BOOTS_BY_DAMAGE = {
  AP: ['sorcerer_s_shoes', 'ionian_boots_of_lucidity', 'mercury_s_treads'],
  AD: ['plated_steelcaps', 'mercury_s_treads', 'ionian_boots_of_lucidity'],
  Tank: ['mercury_s_treads', 'plated_steelcaps', 'boots_of_swiftness'],
  Enchanter: ['ionian_boots_of_lucidity', 'mercury_s_treads', 'boots_of_swiftness'],
  Hybrid: ['berserker_s_greaves', 'mercury_s_treads', 'plated_steelcaps']
};

const MAYHEM_EXTRAS_BY_DAMAGE = {
  AP: ['perplexity', 'rite_of_ruin'],
  AD: ['perplexity', 'atma_s_reckoning'],
  Tank: ['atma_s_reckoning'],
  Enchanter: ['sword_of_blossoming_dawn', 'rite_of_ruin'],
  Hybrid: ['perplexity', 'rite_of_ruin', 'atma_s_reckoning']
};

function formatAramMods(mods) {
  if (!mods) return [];
  const pills = [];
  const dealt = mods.dmg_dealt ?? mods.dmgDealt;
  if (dealt && dealt !== 1 && dealt !== 100) {
    const pct = dealt > 10 ? Math.round(dealt - 100) : Math.round((dealt - 1) * 100);
    if (pct !== 0) pills.push({ label: `${pct > 0 ? '+' : ''}${pct}% dmg`, pos: pct > 0 });
  }
  const taken = mods.dmg_taken ?? mods.dmgTaken;
  if (taken && taken !== 1 && taken !== 100) {
    const pct = taken > 10 ? Math.round(taken - 100) : Math.round((taken - 1) * 100);
    if (pct !== 0) pills.push({ label: `${pct > 0 ? '+' : ''}${pct}% otrzym.`, pos: pct < 0 });
  }
  const heal = mods.healing;
  if (heal && heal !== 1 && heal !== 100) {
    const pct = heal > 10 ? Math.round(heal - 100) : Math.round((heal - 1) * 100);
    if (pct !== 0) pills.push({ label: `${pct > 0 ? '+' : ''}${pct}% lecz.`, pos: pct > 0 });
  }
  const shield = mods.shielding;
  if (shield && shield !== 1 && shield !== 100) {
    const pct = shield > 10 ? Math.round(shield - 100) : Math.round((shield - 1) * 100);
    if (pct !== 0) pills.push({ label: `${pct > 0 ? '+' : ''}${pct}% tarcz`, pos: pct > 0 });
  }
  const ah = mods.ability_haste ?? mods.abilityHaste;
  if (ah && ah !== 0) {
    pills.push({ label: `${ah > 0 ? '+' : ''}${ah} AH`, pos: ah > 0 });
  }
  return pills;
}

function tierBadgeVariant(tier) {
  const t = String(tier || 'B').toUpperCase();
  if (t === 'S+' || t === 'MUST HAVE') return 'splus';
  if (t === 'S') return 's';
  if (t === 'A') return 'a';
  if (t === 'B') return 'b';
  if (t === 'C') return 'c';
  return 'd';
}

function rarityBorderClass(tier) {
  if (tier === 'Prismatic') {
    return 'border-[rgba(192,132,252,0.45)] bg-[rgba(88,28,135,0.16)] hover:border-[rgba(192,132,252,0.75)]';
  }
  if (tier === 'Gold') {
    return 'border-[rgba(251,191,36,0.4)] bg-[rgba(120,53,15,0.14)] hover:border-[rgba(251,191,36,0.72)]';
  }
  return 'border-[rgba(148,163,184,0.3)] bg-[rgba(30,35,44,0.45)] hover:border-[rgba(148,163,184,0.58)]';
}

function buildItemRoleTag(item, buildTagMap) {
  if (!item) return { label: 'Sytuacyjny', variant: 'default' };
  if (item.isMayhemExclusive) return { label: 'Mayhem', variant: 'accent' };
  const mapped = buildTagMap.get(item.key);
  if (mapped) return mapped;
  const tags = new Set(item.mechanicTags || []);
  if (tags.has('shield_heal_amp')) return { label: 'Leczenie', variant: 'success' };
  if (tags.has('tank_burn') || tags.has('hp_stack')) return { label: 'Wytrzymałość', variant: 'default' };
  if (tags.has('ap_amp') || tags.has('burst_proc')) return { label: 'Skalowanie', variant: 's' };
  if (tags.has('burn_dot')) return { label: 'Podpalenie', variant: 'warning' };
  if (tags.has('ability_haste') || tags.has('item_haste')) return { label: 'CDR / Haste', variant: 'a' };
  if (tags.has('crit_spell') || tags.has('ad_amp')) return { label: 'Obrażenia', variant: 'warning' };
  return { label: 'Opcja', variant: 'default' };
}

function ItemTooltipBody({ item, name, tagLabel }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-bold text-[var(--ch-fg)]">{name}</span>
        {item.gold > 0 && (
          <span className="text-[11px] font-bold text-[#fde68a] tabular-nums">{item.gold}g</span>
        )}
      </div>
      {tagLabel && (
        <span className="text-[10.5px] font-semibold text-[var(--ch-accent)]">{tagLabel}</span>
      )}
      {item.plainDesc && (
        <span className="text-[11px] font-normal leading-snug text-[var(--ch-secondary)]">
          {item.plainDesc}
        </span>
      )}
    </div>
  );
}

function ChampionsCatalogTab({
  activeChampion,
  customBuilds,
  favoritesByChamp = {},
  languageMode = 'pl_dual',
  onSelectChampion,
  onSelectBuild,
  onToggleFavorite,
  resetSeq = 0
}) {
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState('ALL');
  const [selectedId, setSelectedId] = useState(
    activeChampion?.id || ALL_CHAMPIONS[0]?.id || 'Malphite'
  );
  const [abilities, setAbilities] = useState([]);
  const [activeAbilityKey, setActiveAbilityKey] = useState('P');
  const [selectedBuildId, setSelectedBuildId] = useState(null);

  useEffect(() => {
    if (activeChampion?.id) setSelectedId(activeChampion.id);
  }, [activeChampion?.id]);

  // Cleanly reset Baza -> Postacie to neutral state when a match finishes
  useEffect(() => {
    if (!resetSeq) return;
    setSearch('');
    setTierFilter('ALL');
    setActiveAbilityKey('P');
    setSelectedId(ALL_CHAMPIONS[0]?.id || 'Malphite');
  }, [resetSeq]);

  const filteredChamps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ALL_CHAMPIONS.filter((c) => {
      if (tierFilter !== 'ALL') {
        const t = String(c.aramkit?.tier || '').toUpperCase();
        if (tierFilter === 'S' && !t.startsWith('S')) return false;
        if (tierFilter !== 'S' && t !== tierFilter) return false;
      }
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q);
    });
  }, [search, tierFilter]);

  const champ = useMemo(
    () => ALL_CHAMPIONS.find((c) => c.id === selectedId) || ALL_CHAMPIONS[0],
    [selectedId]
  );

  useEffect(() => {
    let alive = true;
    setActiveAbilityKey('P');
    const lang = languageMode === 'en_only' ? 'en_US' : 'pl_PL';
    fetchChampionAbilities(champ.id, lang).then((list) => {
      if (alive && Array.isArray(list)) setAbilities(list);
    });
    return () => {
      alive = false;
    };
  }, [champ.id, languageMode]);

  const { preferred, others } = useMemo(
    () => getBuildsForChampion(champ, customBuilds),
    [champ, customBuilds]
  );

  // Offer all preferred builds + up to 2 curated off-meta ARAM: Mayhem alternatives (min 4-5 tabs)
  const buildTabs = useMemo(() => {
    const prefList = preferred.map((b) => ({ ...b, isOffMeta: false }));
    const neededOffMeta = Math.max(1, Math.min(2, 5 - prefList.length));
    const dmgSet = new Set(prefList.map((b) => b.damageType));
    const pickedOffMeta = [
      ...others.filter((b) => dmgSet.has(b.damageType)),
      ...others.filter((b) => !dmgSet.has(b.damageType))
    ]
      .slice(0, neededOffMeta)
      .map((b) => ({ ...b, isOffMeta: true }));
    return [...prefList, ...pickedOffMeta];
  }, [preferred, others]);

  useEffect(() => {
    setSelectedBuildId(buildTabs[0]?.id || null);
  }, [champ.id, buildTabs]);

  const activeBuild = useMemo(
    () => buildTabs.find((b) => b.id === selectedBuildId) || buildTabs[0] || null,
    [buildTabs, selectedBuildId]
  );

  const buildDetails = useMemo(() => {
    if (!activeBuild) {
      return { starters: [], boots: [], coreSix: [], situational: [] };
    }
    const dmgType = activeBuild.damageType || 'AD';

    // Map counter rule items for the active build's damageType so tags stay 100% accurate
    const ruleTagMap = new Map();
    const ruleItemsOrdered = [];
    for (const rule of COUNTER_RULES || []) {
      const meta = COUNTER_RULE_TAG[rule.id];
      const list = rule.itemsByDamage?.[dmgType] || [];
      for (const key of list) {
        if (!ruleTagMap.has(key) && meta) {
          ruleTagMap.set(key, meta);
        }
        ruleItemsOrdered.push(key);
      }
    }

    const starters = [];
    const seenStart = new Set();
    for (const k of activeBuild.starter || []) {
      if (!k || seenStart.has(k)) continue;
      const it = getItem(k);
      if (it) {
        seenStart.add(k);
        starters.push(it);
      }
    }

    const boots = [];
    const seenBoots = new Set();
    for (const k of [...(activeBuild.boots || []), ...(ALT_BOOTS_BY_DAMAGE[dmgType] || [])]) {
      if (boots.length >= 3) break;
      if (!k || seenBoots.has(k)) continue;
      const it = getItem(k);
      if (it) {
        seenBoots.add(k);
        boots.push(it);
      }
    }

    // Core 6-slot build (core #1 -> primary boots -> remaining core -> build situational fill)
    const coreSix = [];
    const coreKeys = new Set();
    const pushCore = (k) => {
      if (!k || coreKeys.has(k) || coreSix.length >= 6) return;
      const it = getItem(k);
      if (!it) return;
      coreKeys.add(k);
      coreSix.push(it);
    };
    if (activeBuild.core?.[0]) pushCore(activeBuild.core[0]);
    if (activeBuild.boots?.[0]) pushCore(activeBuild.boots[0]);
    for (const k of (activeBuild.core || []).slice(1)) pushCore(k);
    for (const k of activeBuild.situational || []) pushCore(k);
    for (const k of ruleItemsOrdered) pushCore(k);

    // Rich Situational / Counter pool (always 6-10 items with crisp Polish tags!)
    const situational = [];
    const sitKeys = new Set();
    const pushSit = (k, forcedTag = null) => {
      if (!k || sitKeys.has(k) || coreKeys.has(k) || situational.length >= 10) return;
      const it = getItem(k);
      if (!it) return;
      sitKeys.add(k);
      const tag = forcedTag || buildItemRoleTag(it, ruleTagMap);
      situational.push({ item: it, tag });
    };

    for (const k of activeBuild.situational || []) pushSit(k);
    for (const k of MAYHEM_EXTRAS_BY_DAMAGE[dmgType] || []) {
      pushSit(k, { label: 'Mayhem', variant: 'accent' });
    }
    for (const k of ruleItemsOrdered) pushSit(k);
    // Final guarantee: if still fewer than 8 due to overlap with coreSix, include remaining build/counter items
    if (situational.length < 8) {
      for (const k of [...(activeBuild.situational || []), ...ruleItemsOrdered]) {
        if (!k || sitKeys.has(k) || situational.length >= 8) continue;
        const it = getItem(k);
        if (!it) continue;
        sitKeys.add(k);
        situational.push({ item: it, tag: buildItemRoleTag(it, ruleTagMap) });
      }
    }

    return { starters, boots, coreSix, situational };
  }, [activeBuild]);

  const skillRec = useMemo(
    () => getNextSkillRecommendation(champ, activeBuild || preferred[0], 1, 0),
    [champ, activeBuild, preferred]
  );

  const abilitySlots = useMemo(() => {
    if (abilities.length > 0) return abilities;
    return ['P', 'Q', 'W', 'E', 'R'].map((k) => ({
      key: k,
      name: k === 'P' ? 'Pasywka' : k,
      description: 'Ładowanie opisu umiejętności z Data Dragon...',
      icon: ''
    }));
  }, [abilities]);

  const activeAbility = useMemo(
    () => abilitySlots.find((a) => a.key === activeAbilityKey) || abilitySlots[0],
    [abilitySlots, activeAbilityKey]
  );

  const bestAugments = useMemo(() => {
    const b = activeBuild || preferred[0];
    if (!b) return [];
    const favs = favoritesByChamp[champ.id] || [];
    return getRankedAugments(champ, b, [], favs, []).slice(0, 8);
  }, [champ, activeBuild, preferred, favoritesByChamp]);

  const modPills = useMemo(() => formatAramMods(champ.aramModifiers), [champ.aramModifiers]);
  const splashUrl = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${champ.id}_0.jpg`;
  const itemDisplayName = (it) => (languageMode === 'en_only' ? it.name : it.namePl || it.name);

  return (
    <div className="tab-view-enter grid grid-cols-1 lg:grid-cols-[248px_minmax(0,1fr)] gap-3.5 items-start">
      {/* LEFT SIDEBAR: SEARCH + TIER FILTER + 3-COL PORTRAIT GRID */}
      <Card className="flex flex-col gap-2.5 p-3 lg:sticky lg:top-0 max-h-[calc(100vh-118px)]">
        <div className="relative">
          <Search
            size={13}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--ch-muted)]"
          />
          <Input
            className="h-[34px] pl-8 pr-7 text-[12px]"
            placeholder="Szukaj postaci..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              aria-label="Wyczyść wyszukiwanie"
              onClick={() => setSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-md border-0 bg-transparent text-[var(--ch-muted)] hover:bg-[var(--ch-elevated)] hover:text-[var(--ch-fg)] cursor-pointer"
            >
              <X size={12} />
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1">
            {[
              ['ALL', 'All'],
              ['S', 'S'],
              ['A', 'A'],
              ['B', 'B']
            ].map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTierFilter(id)}
                className={cn(
                  'h-[22px] rounded-md border border-solid px-2 text-[10.5px] font-bold cursor-pointer transition-colors',
                  tierFilter === id
                    ? 'border-[var(--ch-accent-border)] bg-[var(--ch-accent-soft)] text-[var(--ch-accent)]'
                    : 'border-[var(--ch-border)] bg-transparent text-[var(--ch-muted)] hover:text-[var(--ch-fg)]'
                )}
              >
                {lbl}
              </button>
            ))}
          </div>
          <span className="text-[10.5px] font-semibold text-[var(--ch-muted)] tabular-nums">
            {filteredChamps.length}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5 overflow-y-auto pr-1 min-h-0">
          {filteredChamps.map((c) => {
            const active = c.id === champ.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedId(c.id)}
                className={cn(
                  'flex flex-col items-center gap-1 rounded-[10px] border-[1.5px] border-solid p-1.5 cursor-pointer transition-colors box-border',
                  active
                    ? 'border-[var(--ch-accent)] bg-[var(--ch-elevated)] text-[var(--ch-fg)]'
                    : 'border-transparent bg-[var(--ch-surface)] text-[var(--ch-secondary)] hover:border-[var(--ch-border-strong)] hover:text-[var(--ch-fg)]'
                )}
              >
                <img
                  src={c.icon}
                  alt={c.name}
                  loading="lazy"
                  onError={onIconError}
                  className="h-[46px] w-[46px] rounded-[9px] object-cover block"
                />
                <span className="w-full truncate text-center text-[10.5px] font-semibold leading-tight">
                  {c.name}
                </span>
              </button>
            );
          })}
        </div>
      </Card>

      {/* RIGHT: LOCKED-SPLASH ENCYCLOPEDIA DETAIL CARD */}
      <Card
        data-qa="champ-detail-card"
        className="relative overflow-hidden border-[var(--ch-border-mid)] bg-[var(--ch-card)] p-5"
      >
        {/* LOCKED BACKGROUND SPLASH — strictly static absolute inset-0, NEVER scales on hover! */}
        <div
          data-qa="champ-splash-bg"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
        >
          <img
            src={splashUrl}
            alt=""
            className="h-full w-full object-cover object-[74%_20%] opacity-[0.34] select-none"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(115deg, rgba(14,15,20,0.82) 0%, rgba(14,15,20,0.46) 54%, rgba(14,15,20,0.72) 100%)'
            }}
          />
        </div>

        <div className="relative z-10 flex flex-col gap-5">
          {/* HEADER: PORTRAIT + NAME + ARAM MODS + MAX ORDER */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <img
                src={champ.icon}
                alt={champ.name}
                onError={onIconError}
                className="h-[60px] w-[60px] rounded-[14px] border border-solid border-[var(--ch-border-strong)] object-cover shrink-0 shadow-ch-popover"
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="m-0 text-[24px] font-black leading-none tracking-[-0.02em] text-[var(--ch-fg)]">
                    {champ.name}
                  </h2>
                  {champ.aramkit?.tier && (
                    <Badge variant={tierBadgeVariant(champ.aramkit.tier)}>
                      Tier {champ.aramkit.tier}
                    </Badge>
                  )}
                  {modPills.map((m, idx) => (
                    <Badge key={idx} variant={m.pos ? 'success' : 'danger'}>
                      {m.label}
                    </Badge>
                  ))}
                </div>
                <div className="mt-1.5 flex items-center gap-2 text-[12px] text-[var(--ch-muted)]">
                  <span>
                    Kolejność maksowania:{' '}
                    <strong className="text-[var(--ch-fg)] font-bold">
                      {skillRec.priority.join(' › ')}
                    </strong>
                  </span>
                </div>
              </div>
            </div>

            {onSelectChampion && (
              <Button
                variant={activeChampion?.id === champ.id ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => onSelectChampion(champ.id)}
              >
                <Check size={13} />
                {activeChampion?.id === champ.id ? 'Aktywna postać' : 'Ustaw aktywną'}
              </Button>
            )}
          </div>

          {/* ABILITIES: P / Q / W / E / R — ZERO NATIVE title="" + FIXED-HEIGHT STABLE DESCRIPTION */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-[0.07em] text-[var(--ch-muted)]">
                Umiejętności
              </span>
              <span className="text-[11px] text-[var(--ch-muted)]">
                Najedź lub kliknij P / Q / W / E / R — opis zostaje widoczny
              </span>
            </div>

            <div className="grid grid-cols-5 gap-2" data-qa="champ-abilities-row">
              {abilitySlots.map((ab) => {
                const isSelected = activeAbility?.key === ab.key;
                return (
                  <button
                    key={ab.key}
                    type="button"
                    data-qa={`ability-btn-${ab.key}`}
                    onMouseEnter={() => setActiveAbilityKey(ab.key)}
                    onFocus={() => setActiveAbilityKey(ab.key)}
                    onClick={() => setActiveAbilityKey(ab.key)}
                    className={cn(
                      'flex items-center gap-2 rounded-[10px] border border-solid px-2.5 py-2 text-left cursor-pointer transition-colors box-border min-w-0',
                      isSelected
                        ? 'border-[var(--ch-accent-border)] bg-[rgba(24,26,34,0.92)] text-[var(--ch-fg)]'
                        : 'border-[var(--ch-border)] bg-[rgba(12,13,18,0.68)] text-[var(--ch-secondary)] hover:border-[var(--ch-border-strong)] hover:text-[var(--ch-fg)]'
                    )}
                  >
                    <div className="relative h-9 w-9 shrink-0">
                      {ab.icon ? (
                        <img
                          src={ab.icon}
                          alt={ab.name}
                          loading="lazy"
                          onError={onIconError}
                          className="h-9 w-9 rounded-[8px] object-cover block"
                        />
                      ) : (
                        <span className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[var(--ch-elevated)] text-[12px] font-black text-[var(--ch-muted)]">
                          {ab.key}
                        </span>
                      )}
                      <span
                        className={cn(
                          'absolute -bottom-1 -right-1 flex h-[17px] w-[17px] items-center justify-center rounded-[5px] border border-solid text-[9.5px] font-black leading-none',
                          isSelected
                            ? 'border-[var(--ch-accent)] bg-[var(--ch-accent)] text-[#111214]'
                            : 'border-[var(--ch-border-strong)] bg-[#0c0d12] text-[var(--ch-fg)]'
                        )}
                      >
                        {ab.key}
                      </span>
                    </div>
                    <span className="truncate text-[11.5px] font-bold leading-tight min-w-0">
                      {ab.name}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* STABLE FIXED-HEIGHT DESCRIPTION PANEL (ZERO LAYOUT JUMP, FULL TEXT SCROLLABLE IF LONG) */}
            <div
              data-qa="ability-desc-panel"
              className="h-[92px] overflow-y-auto rounded-[12px] border border-solid border-[var(--ch-border-mid)] bg-[rgba(10,11,16,0.86)] px-3.5 py-2.5 box-border"
            >
              <div
                key={`${champ.id}-${activeAbility?.key}`}
                className="flex flex-col gap-1 transition-opacity duration-150"
              >
                <div className="flex items-center gap-2">
                  <Badge variant="accent" className="rounded-[6px] px-1.5 py-[2px] font-black">
                    {activeAbility?.key}
                  </Badge>
                  <span className="text-[13px] font-extrabold text-[var(--ch-fg)]">
                    {activeAbility?.name}
                  </span>
                </div>
                <p className="m-0 text-[12.5px] leading-[1.48] text-[var(--ch-secondary)]">
                  {activeAbility?.description || 'Brak opisu dla tej umiejętności.'}
                </p>
              </div>
            </div>
          </div>

          {/* FULL-WIDTH SINGLE BUILD VIEW WITH 4-5+ VARIANT TABS */}
          {activeBuild && (
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.07em] text-[var(--ch-muted)]">
                  <Layers size={12} /> Buildy ARAM: Mayhem ({buildTabs.length})
                </span>
                <div
                  role="tablist"
                  aria-label="Warianty buildów"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {buildTabs.map((b) => {
                    const isAct = b.id === activeBuild.id;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        role="tab"
                        aria-selected={isAct}
                        data-qa={`build-tab-${b.id}`}
                        onClick={() => setSelectedBuildId(b.id)}
                        className={cn(
                          'inline-flex h-[28px] items-center gap-1.5 rounded-[8px] border border-solid px-2.5 text-[11.5px] font-bold cursor-pointer transition-colors',
                          isAct
                            ? 'border-[var(--ch-accent-border)] bg-[var(--ch-accent-soft)] text-[var(--ch-accent)]'
                            : 'border-[var(--ch-border)] bg-[rgba(12,13,18,0.65)] text-[var(--ch-secondary)] hover:border-[var(--ch-border-strong)] hover:text-[var(--ch-fg)]'
                        )}
                      >
                        <span>{b.name}</span>
                        {b.isCustom && (
                          <span className="text-[9.5px] font-extrabold uppercase opacity-80">
                            Własny
                          </span>
                        )}
                        {!b.isCustom && b.isOffMeta && (
                          <span className="text-[9.5px] font-bold opacity-70">Off-meta</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* SINGLE FULL-WIDTH BUILD CARD */}
              <div
                data-qa="active-build-card"
                className="flex flex-col gap-3.5 rounded-[14px] border border-solid border-[var(--ch-border-mid)] bg-[rgba(11,12,17,0.82)] p-4 box-border"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-0 border-b border-solid border-[var(--ch-border)] pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="m-0 text-[16px] font-extrabold text-[var(--ch-fg)]">
                      {activeBuild.name}
                    </h3>
                    {activeBuild.damageType && (
                      <Badge variant={activeBuild.damageType === 'AP' ? 's' : activeBuild.damageType === 'Tank' ? 'default' : activeBuild.damageType === 'Enchanter' ? 'success' : 'warning'}>
                        {activeBuild.damageType}
                      </Badge>
                    )}
                    {activeBuild.isCustom && <Badge variant="accent">Własny</Badge>}
                    {!activeBuild.isCustom && activeBuild.isOffMeta && (
                      <Badge variant="default">Off-meta</Badge>
                    )}
                  </div>
                  {onSelectBuild && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        if (onSelectChampion && activeChampion?.id !== champ.id) {
                          onSelectChampion(champ.id);
                        }
                        onSelectBuild(activeBuild.id);
                      }}
                    >
                      <Check size={13} /> Użyj tego buildu
                    </Button>
                  )}
                </div>

                {/* START + BOOTS ROW */}
                <div className="grid grid-cols-1 md:grid-cols-[200px_minmax(0,1fr)] gap-3">
                  <div className="flex flex-col gap-1.5">
                    <span className="flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.06em] text-[var(--ch-muted)]">
                      <ShoppingBag size={11} /> Start
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {buildDetails.starters.map((it) => {
                        const nm = itemDisplayName(it);
                        return (
                          <Tooltip key={it.key}>
                            <TooltipTrigger asChild>
                              <div className="flex items-center gap-2 rounded-[9px] border border-solid border-[var(--ch-border)] bg-[var(--ch-surface)] px-2.5 py-1.5 cursor-default">
                                <img
                                  src={it.icon}
                                  alt={nm}
                                  loading="lazy"
                                  onError={onIconError}
                                  className="h-7 w-7 rounded-[6px] object-cover shrink-0"
                                />
                                <div className="flex flex-col leading-tight">
                                  <span className="text-[11.5px] font-bold text-[var(--ch-fg)]">
                                    {nm}
                                  </span>
                                  <span className="text-[10px] font-semibold text-[#fde68a] tabular-nums">
                                    {it.gold || 0}g
                                  </span>
                                </div>
                              </div>
                            </TooltipTrigger>
                            <TooltipContent>
                              <ItemTooltipBody item={it} name={nm} tagLabel="Przedmiot startowy" />
                            </TooltipContent>
                          </Tooltip>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.06em] text-[var(--ch-muted)]">
                      <Footprints size={11} /> Opcje butów ({buildDetails.boots.length})
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {buildDetails.boots.map((it, idx) => {
                        const nm = itemDisplayName(it);
                        return (
                          <Tooltip key={it.key}>
                            <TooltipTrigger asChild>
                              <div
                                className={cn(
                                  'flex items-center gap-2 rounded-[9px] border border-solid px-2.5 py-1.5 cursor-default',
                                  idx === 0
                                    ? 'border-[var(--ch-accent-border)] bg-[var(--ch-accent-soft)]'
                                    : 'border-[var(--ch-border)] bg-[var(--ch-surface)]'
                                )}
                              >
                                <img
                                  src={it.icon}
                                  alt={nm}
                                  loading="lazy"
                                  onError={onIconError}
                                  className="h-7 w-7 rounded-[6px] object-cover shrink-0"
                                />
                                <div className="flex flex-col leading-tight">
                                  <span className="text-[11.5px] font-bold text-[var(--ch-fg)] max-w-[130px] truncate">
                                    {nm}
                                  </span>
                                  <span className="text-[10px] font-semibold text-[#fde68a] tabular-nums">
                                    {it.gold || 0}g{idx === 0 ? ' · Domyślne' : ''}
                                  </span>
                                </div>
                              </div>
                            </TooltipTrigger>
                            <TooltipContent>
                              <ItemTooltipBody
                                item={it}
                                name={nm}
                                tagLabel={idx === 0 ? 'Domyślne buty' : 'Alternatywne buty'}
                              />
                            </TooltipContent>
                          </Tooltip>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* CORE 6 SLOTS */}
                <div className="flex flex-col gap-1.5">
                  <span className="flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.06em] text-[var(--ch-muted)]">
                    <Swords size={11} /> Core Build (6 slotów)
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                    {buildDetails.coreSix.map((it, idx) => {
                      const nm = itemDisplayName(it);
                      return (
                        <Tooltip key={it.key}>
                          <TooltipTrigger asChild>
                            <div className="flex flex-col items-center gap-1.5 rounded-[10px] border border-solid border-[var(--ch-border-mid)] bg-[var(--ch-surface)] p-2.5 text-center transition-colors hover:border-[var(--ch-border-strong)] cursor-default min-w-0">
                              <div className="relative">
                                <img
                                  src={it.icon}
                                  alt={nm}
                                  loading="lazy"
                                  onError={onIconError}
                                  className="h-11 w-11 rounded-[9px] border border-solid border-[var(--ch-border-strong)] object-cover block"
                                />
                                <span className="absolute -left-1.5 -top-1.5 flex h-[17px] min-w-[17px] items-center justify-center rounded-full border border-solid border-[var(--ch-accent-border)] bg-[#0c0d12] px-1 text-[9.5px] font-black text-[var(--ch-accent)] tabular-nums">
                                  {idx + 1}
                                </span>
                              </div>
                              <span className="w-full truncate text-[11px] font-bold text-[var(--ch-fg)] leading-tight">
                                {nm}
                              </span>
                              <span className="text-[10px] font-semibold text-[#fde68a] tabular-nums leading-none">
                                {it.gold || 0}g
                              </span>
                            </div>
                          </TooltipTrigger>
                          <TooltipContent>
                            <ItemTooltipBody item={it} name={nm} tagLabel={`Core #${idx + 1}`} />
                          </TooltipContent>
                        </Tooltip>
                      );
                    })}
                  </div>
                </div>

                {/* SITUATIONAL / COUNTERS (6-10+ ITEMS WITH ROLE TAGS) */}
                <div className="flex flex-col gap-1.5">
                  <span className="flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.06em] text-[var(--ch-muted)]">
                    <Shield size={11} /> Sytuacyjne i kontry ({buildDetails.situational.length})
                  </span>
                  <div
                    data-qa="situational-items-grid"
                    className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2"
                  >
                    {buildDetails.situational.map(({ item: it, tag }) => {
                      const nm = itemDisplayName(it);
                      return (
                        <Tooltip key={it.key}>
                          <TooltipTrigger asChild>
                            <div className="flex items-center gap-2.5 rounded-[10px] border border-solid border-[var(--ch-border)] bg-[var(--ch-surface)] px-2.5 py-2 transition-colors hover:border-[var(--ch-border-strong)] cursor-default min-w-0">
                              <img
                                src={it.icon}
                                alt={nm}
                                loading="lazy"
                                onError={onIconError}
                                className="h-9 w-9 rounded-[8px] object-cover shrink-0"
                              />
                              <div className="flex flex-col gap-1 min-w-0 flex-1">
                                <span className="truncate text-[11.5px] font-bold text-[var(--ch-fg)] leading-tight">
                                  {nm}
                                </span>
                                <div className="flex items-center justify-between gap-1.5">
                                  <Badge
                                    variant={tag.variant}
                                    className="rounded-[5px] px-1.5 py-[1.5px] text-[9.5px]"
                                  >
                                    {tag.label}
                                  </Badge>
                                  <span className="text-[10px] font-semibold text-[#fde68a] tabular-nums shrink-0">
                                    {it.gold || 0}g
                                  </span>
                                </div>
                              </div>
                            </div>
                          </TooltipTrigger>
                          <TooltipContent>
                            <ItemTooltipBody item={it} name={nm} tagLabel={tag.label} />
                          </TooltipContent>
                        </Tooltip>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* BEST AUGMENT CARDS */}
          {bestAugments.length > 0 && (
            <div className="flex flex-col gap-2">
              <span className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.07em] text-[var(--ch-muted)]">
                <Sparkles size={12} /> Najlepsze karty dla {champ.name}
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
                {bestAugments.map((aug) => {
                  const nm = languageMode === 'en_only' ? aug.name : aug.namePl || aug.name;
                  const tLabel = aug.dynamicTier || 'S';
                  return (
                    <Tooltip key={aug.id}>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          onClick={() => {
                            if (activeChampion?.id === champ.id && onToggleFavorite) {
                              onToggleFavorite(aug.id);
                            }
                          }}
                          className={cn(
                            'flex items-center gap-2.5 rounded-[10px] border border-solid px-2.5 py-2 text-left cursor-pointer transition-colors min-w-0 box-border',
                            rarityBorderClass(aug.tier),
                            aug.isFavorite && 'ring-1 ring-[#fbbf24]/60'
                          )}
                        >
                          <img
                            src={aug.icon}
                            alt={nm}
                            loading="lazy"
                            onError={onIconError}
                            className="h-9 w-9 rounded-[8px] object-cover shrink-0"
                          />
                          <div className="flex flex-col gap-1 min-w-0 flex-1">
                            <span className="truncate text-[12px] font-bold text-[var(--ch-fg)] leading-tight">
                              {nm}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <Badge
                                variant={tierBadgeVariant(tLabel)}
                                className="px-1.5 py-[1.5px] text-[9.5px]"
                              >
                                {tLabel}
                              </Badge>
                              <span className="text-[10.5px] font-semibold text-[var(--ch-muted)] tabular-nums">
                                {aug.score} pkt
                              </span>
                              <span className="text-[10px] text-[var(--ch-muted)] truncate">
                                {aug.tier}
                              </span>
                            </div>
                          </div>
                          {aug.isFavorite && (
                            <Star size={12} fill="#fbbf24" color="#fbbf24" className="shrink-0" />
                          )}
                        </button>
                      </TooltipTrigger>
                      <TooltipContent>
                        <div className="flex flex-col gap-1">
                          <span className="font-bold text-[var(--ch-fg)]">
                            {nm} · {tLabel} ({aug.score} pkt)
                          </span>
                          <span className="text-[10.5px] text-[var(--ch-accent)]">{aug.tier}</span>
                          {(aug.descPl || aug.description) && (
                            <span className="text-[11px] font-normal text-[var(--ch-secondary)] leading-snug">
                              {aug.descPl || aug.description}
                            </span>
                          )}
                        </div>
                      </TooltipContent>
                    </Tooltip>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

export default React.memo(ChampionsCatalogTab);
