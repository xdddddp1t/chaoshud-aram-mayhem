import React, { useState, useMemo, useEffect } from 'react';
import { Search, X, Check, Star, Sparkles } from 'lucide-react';
import {
  ALL_CHAMPIONS,
  getBuildsForChampion,
  getItem,
  getRankedAugments
} from '../engine/recommender';
import { getNextSkillRecommendation } from '../data/skillOrders';
import { fetchChampionAbilities, onIconError } from '../utils/ddragon';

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
  const [selectedId, setSelectedId] = useState(activeChampion?.id || ALL_CHAMPIONS[0]?.id || 'Malphite');
  const [abilities, setAbilities] = useState([]);
  const [hoveredAbility, setHoveredAbility] = useState(null);

  useEffect(() => {
    if (activeChampion?.id) setSelectedId(activeChampion.id);
  }, [activeChampion?.id]);

  // Cleanly reset Baza -> Postacie to neutral state when a match finishes
  useEffect(() => {
    if (!resetSeq) return;
    setSearch('');
    setHoveredAbility(null);
    setSelectedId(ALL_CHAMPIONS[0]?.id || 'Malphite');
  }, [resetSeq]);

  const filteredChamps = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return ALL_CHAMPIONS;
    return ALL_CHAMPIONS.filter((c) => c.name.toLowerCase().includes(q));
  }, [search]);

  const champ = useMemo(
    () => ALL_CHAMPIONS.find((c) => c.id === selectedId) || ALL_CHAMPIONS[0],
    [selectedId]
  );

  useEffect(() => {
    let alive = true;
    setHoveredAbility(null);
    const lang = languageMode === 'en_only' ? 'en_US' : 'pl_PL';
    fetchChampionAbilities(champ.id, lang).then((list) => {
      if (alive && Array.isArray(list)) setAbilities(list);
    });
    return () => {
      alive = false;
    };
  }, [champ.id, languageMode]);

  const { preferred } = useMemo(
    () => getBuildsForChampion(champ, customBuilds),
    [champ, customBuilds]
  );
  const topBuilds = preferred.slice(0, 2);
  const primaryBuild = topBuilds[0] || preferred[0];

  const skillRec = useMemo(
    () => getNextSkillRecommendation(champ, primaryBuild, 1, 0),
    [champ, primaryBuild]
  );

  const bestAugments = useMemo(() => {
    if (!primaryBuild) return [];
    const favs = favoritesByChamp[champ.id] || [];
    const ranked = getRankedAugments(champ, primaryBuild, [], favs, []);
    return ranked.slice(0, 8);
  }, [champ, primaryBuild, favoritesByChamp]);

  const modPills = useMemo(() => formatAramMods(champ.aramModifiers), [champ.aramModifiers]);
  const splashUrl = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${champ.id}_0.jpg`;

  return (
    <div className="baza-champs-layout tab-view-enter">
      {/* LEFT: 260PX SEARCH + 3-COL PORTRAIT GRID */}
      <aside className="card-surface baza-champs-sidebar">
        <div className="search-wrap">
          <Search size={13} className="search-icon" />
          <input
            className="search-input"
            style={{ height: 34, fontSize: 12 }}
            placeholder="Szukaj postaci..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              className="icon-btn-sm"
              style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)' }}
              onClick={() => setSearch('')}
            >
              <X size={12} />
            </button>
          )}
        </div>

        <div className="baza-champs-grid">
          {filteredChamps.map((c) => {
            const active = c.id === champ.id;
            return (
              <button
                key={c.id}
                type="button"
                className={`baza-champ-tile ${active ? 'active' : ''}`}
                title={c.name}
                onClick={() => setSelectedId(c.id)}
              >
                <img src={c.icon} alt={c.name} loading="lazy" onError={onIconError} />
                <span>{c.name}</span>
              </button>
            );
          })}
        </div>
      </aside>

      {/* RIGHT: CINEMATIC CHAMPION DETAIL CARD */}
      <section className="card-surface baza-champ-detail">
        <div
          className="baza-champ-splash"
          aria-hidden="true"
          style={{ backgroundImage: `url(${splashUrl})` }}
        />

        <div className="baza-champ-inner">
          {/* HEADER: PORTRAIT + NAME + ARAM MODS + MAX ORDER */}
          <div className="baza-champ-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
              <img src={champ.icon} alt={champ.name} className="baza-champ-ava" />
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
                  <h2 className="baza-champ-title">{champ.name}</h2>
                  {champ.aramkit?.tier && (
                    <span className="baza-tier-chip">Tier {champ.aramkit.tier}</span>
                  )}
                  {modPills.map((m, idx) => (
                    <span key={idx} className={`mod-chip ${m.pos ? 'pos' : 'neg'}`}>
                      {m.label}
                    </span>
                  ))}
                </div>
                <div className="baza-champ-max">
                  Max: <strong>{skillRec.priority.join(' › ')}</strong>
                </div>
              </div>
            </div>

            {onSelectChampion && (
              <button
                type="button"
                className="btn btn-xs btn-cyan"
                onClick={() => onSelectChampion(champ.id)}
              >
                <Check size={12} /> Ustaw aktywną
              </button>
            )}
          </div>

          {/* ABILITIES: P / Q / W / E / R WITH HOVER TOOLTIP */}
          <div>
            <div className="baza-sec-label">Umiejętności (najedź po opis)</div>
            <div className="baza-abilities-5">
              {(abilities.length > 0
                ? abilities
                : ['P', 'Q', 'W', 'E', 'R'].map((k) => ({ key: k, name: k, description: '', icon: '' }))
              ).map((ab) => {
                const isHov = hoveredAbility?.key === ab.key;
                return (
                  <div
                    key={ab.key}
                    className={`baza-ability-card ${isHov ? 'active' : ''}`}
                    onMouseEnter={() => setHoveredAbility(ab)}
                    onMouseLeave={() => setHoveredAbility(null)}
                    title={`${ab.key} — ${ab.name}: ${ab.description}`}
                  >
                    <div className="baza-ability-ico-wrap">
                      {ab.icon ? (
                        <img src={ab.icon} alt={ab.name} loading="lazy" onError={onIconError} />
                      ) : (
                        <span className="baza-ability-ph">{ab.key}</span>
                      )}
                      <span className="baza-ability-key">{ab.key}</span>
                    </div>
                    <span className="baza-ability-name">{ab.name}</span>
                  </div>
                );
              })}
            </div>

            {hoveredAbility?.description && (
              <div className="baza-ability-tooltip">
                <strong>
                  [{hoveredAbility.key}] {hoveredAbility.name}:
                </strong>{' '}
                {hoveredAbility.description}
              </div>
            )}
          </div>

          {/* 2 POPULAR BUILDS — v0.50 FULL 6-SLOT BUILDS (5 ITEMS + BOOTS / 6 ITEMS) + SITUATIONAL */}
          <div>
            <div className="baza-sec-label">Polecane Buildy (6 slotów)</div>
            <div className="baza-builds-2">
              {topBuilds.map((b) => {
                const seenKeys = new Set();
                const pushUnique = (arr, k) => {
                  if (!k || seenKeys.has(k)) return;
                  const it = getItem(k);
                  if (!it) return;
                  seenKeys.add(k);
                  arr.push(it);
                };
                const fullSix = [];
                // 1st core -> boots -> remaining core -> fill up to 6 slots from situational
                if (b.core?.[0]) pushUnique(fullSix, b.core[0]);
                if (b.boots?.[0]) pushUnique(fullSix, b.boots[0]);
                for (const k of (b.core || []).slice(1)) {
                  if (fullSix.length >= 6) break;
                  pushUnique(fullSix, k);
                }
                for (const k of b.situational || []) {
                  if (fullSix.length >= 6) break;
                  pushUnique(fullSix, k);
                }
                const extraSit = [];
                for (const k of b.situational || []) {
                  if (extraSit.length >= 2) break;
                  pushUnique(extraSit, k);
                }
                return (
                  <div key={b.id} className="baza-build-card v50-build-card">
                    <div className="baza-build-head">
                      <span className="baza-build-name">{b.name}</span>
                      {onSelectBuild && (
                        <button
                          type="button"
                          className="btn btn-xs"
                          onClick={() => {
                            if (onSelectChampion && activeChampion?.id !== champ.id) {
                              onSelectChampion(champ.id);
                            }
                            onSelectBuild(b.id);
                          }}
                        >
                          Użyj
                        </button>
                      )}
                    </div>
                    <div className="baza-build-items v50-build-items-6">
                      {fullSix.map((it) => {
                        const nm = languageMode === 'en_only' ? it.name : it.namePl || it.name;
                        return (
                          <div key={it.key} className="v50-build-item-slot" title={`${nm} (${it.gold || 0}g)`}>
                            <img
                              src={it.icon}
                              alt={nm}
                              loading="lazy"
                              onError={onIconError}
                            />
                          </div>
                        );
                      })}
                    </div>
                    {extraSit.length > 0 && (
                      <div className="v50-build-sit-row">
                        <span className="v50-build-sit-lbl">Sytuacyjne:</span>
                        {extraSit.map((it) => {
                          const nm = languageMode === 'en_only' ? it.name : it.namePl || it.name;
                          return (
                            <span key={it.key} className="v50-build-sit-chip" title={`${nm} (${it.gold || 0}g)`}>
                              <img src={it.icon} alt={nm} loading="lazy" onError={onIconError} />
                              <span>{nm}</span>
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* BEST AUGMENT CARDS — v0.50 READABLE CARDS WITH NAME, RARITY COLOR & TIER */}
          {bestAugments.length > 0 && (
            <div>
              <div className="baza-sec-label">
                <Sparkles size={12} /> Najlepsze Karty
              </div>
              <div className="v50-best-augs-grid">
                {bestAugments.map((aug) => {
                  const nm = languageMode === 'en_only' ? aug.name : aug.namePl || aug.name;
                  return (
                    <button
                      key={aug.id}
                      type="button"
                      data-rarity={aug.tier || 'Gold'}
                      className={`v50-best-aug-chip ${aug.isFavorite ? 'fav' : ''}`}
                      title={`${nm} (${aug.tier} · ${aug.dynamicTier || 'S'} · ${aug.score} pkt) — kliknij ★`}
                      onClick={() => {
                        if (activeChampion?.id === champ.id && onToggleFavorite) {
                          onToggleFavorite(aug.id);
                        }
                      }}
                    >
                      <img src={aug.icon} alt={nm} loading="lazy" onError={onIconError} />
                      <div className="v50-best-aug-meta">
                        <span className="v50-best-aug-name">{nm}</span>
                        <span className="v50-best-aug-sub">
                          <span className="v50-best-aug-tier">{aug.dynamicTier || 'S'}</span>
                          <span>{aug.tier}</span>
                        </span>
                      </div>
                      {aug.isFavorite && (
                        <Star size={11} fill="#fbbf24" color="#fbbf24" style={{ flexShrink: 0 }} />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

export default React.memo(ChampionsCatalogTab);
