import combosData from '../data/combos.json';
import {
  ALL_CHAMPIONS,
  getChampionById,
  getChampionByKey,
  findChampionByName,
  getItem
} from './recommender';

/**
 * Analyzes ally team composition (works both in Lobby from champion keys and in-game from names).
 */
export function analyzeTeamComposition(
  allyIdentifiers = [],
  currentChampion = null,
  preferredBuilds = []
) {
  const champs = [];
  const seen = new Set();

  const pushChamp = (c) => {
    if (!c || seen.has(c.id)) return;
    seen.add(c.id);
    champs.push(c);
  };

  if (currentChampion) pushChamp(currentChampion);

  for (const ident of allyIdentifiers || []) {
    if (typeof ident === 'number' || /^\d+$/.test(String(ident))) {
      pushChamp(getChampionByKey(Number(ident)));
    } else if (typeof ident === 'string') {
      pushChamp(getChampionById(ident) || findChampionByName(ident));
    }
  }

  let apCount = 0;
  let adCount = 0;
  let tankCount = 0;
  let otherTankCount = 0;
  let enchanterCount = 0;
  let ccCount = 0;
  let meleeCount = 0;
  let rangedCount = 0;

  for (const c of champs) {
    const k = c.kit || {};
    const th = c.threats || [];
    const pref = c.builds || c.preferredBuilds || [];
    const primary = pref[0] || '';

    if (c.rangeType === 'melee') meleeCount++;
    else rangedCount++;

    if (th.includes('tanky') || k.isArmorTank || primary.includes('tank')) {
      tankCount++;
      if (!currentChampion || c.id !== currentChampion.id) {
        otherTankCount++;
      }
    }
    if (k.hasAllySupport || primary === 'enchanter_heal') {
      enchanterCount++;
    }
    if (k.hasHardCC || th.includes('heavy_cc')) {
      ccCount++;
    }

    if (
      primary.startsWith('ap_') ||
      primary === 'enchanter_heal' ||
      th.includes('ap_burst') ||
      k.isAPAutoAttacker
    ) {
      apCount++;
    } else if (
      primary.startsWith('ad') ||
      primary.startsWith('adc') ||
      th.includes('ad_crit') ||
      th.includes('assassin')
    ) {
      adCount++;
    } else {
      // Tank/hybrid fallback
      if (k.isAutoAttacker) adCount++;
      else apCount++;
    }
  }

  const totalDmg = Math.max(1, apCount + adCount);
  const apPct = Math.round((apCount / totalDmg) * 100);
  const adPct = 100 - apPct;

  const warnings = [];
  const strengths = [];

  if (champs.length >= 3) {
    if (tankCount === 0) warnings.push('Brak Tanka / przedniej linii');
    else strengths.push(`Frontline (${tankCount})`);

    if (apCount >= 4 && adCount <= 1) warnings.push('Za dużo AP — wrogowie złożą MR!');
    else if (adCount >= 4 && apCount <= 1) warnings.push('Za dużo AD — wrogowie złożą Pancerz!');
    else if (apCount >= 2 && adCount >= 2) strengths.push('Dobry balans AD / AP');

    if (ccCount === 0) warnings.push('Mało twardego CC');
    else if (ccCount >= 3) strengths.push(`Mocne CC (${ccCount})`);

    if (enchanterCount >= 1) strengths.push('Wsparcie / leczenie');
  }

  // Recommend an alternative build tab if team comp strongly calls for it!
  let suggestedBuild = null;
  if (champs.length >= 3 && preferredBuilds.length > 1) {
    if (otherTankCount === 0) {
      const tankB = preferredBuilds.find((b) => b.damageType === 'Tank' || b.id.includes('tank'));
      if (tankB) {
        suggestedBuild = {
          build: tankB,
          reason: 'Reszta drużyny nie ma Tanka — ten build domyka przednią linię!'
        };
      }
    }
    if (!suggestedBuild && apCount >= 4) {
      const adB = preferredBuilds.find(
        (b) => b.damageType === 'AD' || b.damageType === 'Hybrid'
      );
      if (adB) {
        suggestedBuild = {
          build: adB,
          reason: 'Drużyna ma 4+ AP — build AD utrudni wrogom składanie MR!'
        };
      }
    }
    if (!suggestedBuild && adCount >= 4) {
      const apB = preferredBuilds.find((b) => b.damageType === 'AP');
      if (apB) {
        suggestedBuild = {
          build: apB,
          reason: 'Drużyna ma 4+ AD — build AP zbalansuje obrażenia!'
        };
      }
    }
  }

  return {
    teamSize: champs.length,
    champions: champs,
    apCount,
    adCount,
    apPct,
    adPct,
    tankCount,
    otherTankCount,
    enchanterCount,
    ccCount,
    meleeCount,
    rangedCount,
    warnings,
    strengths,
    suggestedBuild
  };
}

/**
 * Rates how well a bench/offered champion fixes gaps in your current lobby team comp.
 */
export function getLobbyCandidateTag(candidateChamp, teamAnalysis) {
  if (!candidateChamp || !teamAnalysis || teamAnalysis.teamSize < 2) return null;
  const k = candidateChamp.kit || {};
  const th = candidateChamp.threats || [];
  const primary = (candidateChamp.builds || candidateChamp.preferredBuilds || [])[0] || '';

  if ((teamAnalysis.otherTankCount === 0 || teamAnalysis.tankCount === 0) && (th.includes('tanky') || primary.includes('tank') || k.isArmorTank)) {
    return { label: '+TANK', tone: 'good' };
  }
  if (teamAnalysis.apCount >= 3 && (primary.startsWith('ad') || primary.startsWith('adc'))) {
    return { label: '+AD', tone: 'good' };
  }
  if (teamAnalysis.adCount >= 3 && primary.startsWith('ap_')) {
    return { label: '+AP', tone: 'good' };
  }
  if (teamAnalysis.ccCount <= 1 && (k.hasHardCC || th.includes('heavy_cc'))) {
    return { label: '+CC', tone: 'good' };
  }
  if (teamAnalysis.enchanterCount === 0 && k.hasAllySupport) {
    return { label: '+SUPP', tone: 'good' };
  }
  return null;
}

/**
 * All Tier-2 (and Feats Tier-3) LoL Boots IDs — owning ANY of these marks the Boots step completed!
 * Basic Boots (1001) do NOT complete the Tier-2 Boots step.
 */
export const TIER2_BOOTS_IDS = new Set([
  '3006', // Berserker's Greaves
  '3009', // Boots of Swiftness
  '3010', // Symbiotic Soles
  '3013', // Synchronized Souls
  '3020', // Sorcerer's Shoes
  '3047', // Plated Steelcaps
  '3111', // Mercury's Treads
  '3158', // Ionian Boots of Lucidity
  '3170', // Swiftmarch (T3)
  '3171', // Crimson Lucidity (T3)
  '3172', // Gunmetal Greaves (T3)
  '3173', // Chainlaced Crushers (T3)
  '3174', // Armored Advance (T3)
  '3175', // Spellslinger's Shoes (T3)
  '3176'  // Forever Forward (T3)
]);

/**
 * Computes Howling Abyss Health Relic (Heal) timer from Live Client `gameTime`.
 * First spawn is exact at 3:00 (180s); subsequent respawns are ~90s after pickup (estimated cycle).
 * Pure read-only HUD indicator (100% Riot ToS safe).
 */
export function getHealthRelicTimerInfo(gameTime = 0) {
  const t = Math.max(0, Math.floor(Number(gameTime || 0)));
  if (t < 180) {
    const left = 180 - t;
    return {
      secondsLeft: left,
      nextSpawnAt: 180,
      spawningSoon: left <= 12,
      readyNow: false,
      isExactFirstSpawn: true
    };
  }
  const sinceFirst = t - 180;
  const elapsedInCycle = sinceFirst % 90;
  const readyNow = elapsedInCycle <= 8;
  const secondsLeft = readyNow ? 0 : 90 - elapsedInCycle;
  return {
    secondsLeft,
    nextSpawnAt: t + secondsLeft,
    spawningSoon: !readyNow && secondsLeft <= 12,
    readyNow,
    isExactFirstSpawn: false
  };
}

/**
 * Computes next unowned item, affordability, and live shopping guidance from Riot Live Client gold & inventory.
 * - Starts with Core #1's epic component (no Guardian items!) and subtracts owned component gold when finishing Core #1.
 * - Buying ANY Tier-2 boots marks the boots step owned so you're never told to buy duplicate boots!
 * - Automatically prioritizes high-priority Augment-Adapted items (Quests, Upgrades, Weapon of Destiny, etc.)!
 */
export function getNextBuyRecommendation(
  selectedBuild,
  playerItemIds = [],
  currentGold = 0,
  counters = [],
  adaptedItems = []
) {
  if (!selectedBuild) return null;
  const ownedSet = new Set((playerItemIds || []).map((x) => String(x)));
  const hasAnyTier2Boots = (playerItemIds || []).some((id) => TIER2_BOOTS_IDS.has(String(id)));

  const highPriorityAdaptedKeys = (adaptedItems || [])
    .filter((r) => r && r.item && (r.priority || 0) >= 90)
    .map((r) => r.item.key);
  const midPriorityAdaptedKeys = (adaptedItems || [])
    .filter((r) => r && r.item && (r.priority || 0) >= 82 && (r.priority || 0) < 90)
    .map((r) => r.item.key);
  const regularAdaptedKeys = (adaptedItems || [])
    .filter((r) => r && r.item && (r.priority || 0) < 82)
    .map((r) => r.item.key);

  const coreKeys = selectedBuild.core || [];
  const firstCore = coreKeys.slice(0, 1);
  const restCore = coreKeys.slice(1);
  const firstBoots = (selectedBuild.boots || []).slice(0, 1);
  const starterCompKey = (selectedBuild.starter || []).find(
    (k) => k && !String(k).startsWith('guardian_s_') && !String(k).includes('potion')
  );
  const starterCompItem = starterCompKey ? getItem(starterCompKey) : null;
  const firstCoreItem = firstCore[0] ? getItem(firstCore[0]) : null;
  const ownsFirstCore = Boolean(firstCoreItem && ownedSet.has(String(firstCoreItem.id)));
  const ownsStarterComp = Boolean(starterCompItem && ownedSet.has(String(starterCompItem.id)));

  // Include starter epic component ONLY before Core #1 is finished!
  const starterStep =
    starterCompKey && !ownsFirstCore && !ownsStarterComp ? [starterCompKey] : [];

  // Boots are NEVER #1 in build — always Starter Component -> Core #1 -> Boots (skipped if any T2 boots owned!) -> Adapted/Rest Core
  const buildOrderKeys = [
    ...highPriorityAdaptedKeys.filter((k) => k === 'heartsteel'),
    ...starterStep,
    ...firstCore,
    ...highPriorityAdaptedKeys.filter((k) => k !== 'heartsteel'),
    ...firstBoots,
    ...midPriorityAdaptedKeys,
    ...restCore,
    ...regularAdaptedKeys,
    ...(selectedBuild.situational || []).slice(0, 2)
  ];

  const adaptedByKey = new Map((adaptedItems || []).filter((r) => r?.item).map((r) => [r.item.key, r]));

  const seen = new Set();
  const track = [];
  for (const k of buildOrderKeys) {
    const it = getItem(k);
    if (!it || seen.has(it.key)) continue;
    seen.add(it.key);
    const isBootsStep = TIER2_BOOTS_IDS.has(String(it.id)) || firstBoots.includes(it.key);
    const owned = ownedSet.has(String(it.id)) || (isBootsStep && hasAnyTier2Boots);
    const adRec = adaptedByKey.get(it.key);
    track.push({
      ...it,
      owned,
      isBootsStep,
      adaptedReason: adRec ? adRec.reason : null,
      adaptedAugment: adRec ? adRec.augmentName : null
    });
  }

  const nextItem = track.find((it) => !it.owned) || null;
  const ownedCount = track.filter((it) => it.owned).length;
  const gold = Math.max(0, Number(currentGold || 0));

  let urgentCounter = null;
  for (const c of counters || []) {
    if (c.priority !== 'HIGH') continue;
    const unowned = (c.items || []).find((it) => !ownedSet.has(String(it.id)));
    if (unowned) {
      urgentCounter = {
        ruleTitle: c.title,
        item: unowned,
        canAfford: gold >= Number(unowned.gold || 0)
      };
      break;
    }
  }

  if (!nextItem) {
    return {
      track,
      ownedCount,
      totalCount: track.length,
      nextItem: null,
      gold,
      canAffordNow: false,
      goldMissing: 0,
      progressPct: 100,
      fullBuild: true,
      hasAnyTier2Boots,
      urgentCounter
    };
  }

  // Subtract owned starter component cost (Core #1) OR Basic Boots 1001 (300g) for T2 boots so goldMissing is accurate!
  let effectiveCost = Number(nextItem.gold || 2800);
  if (
    firstCoreItem &&
    String(nextItem.id) === String(firstCoreItem.id) &&
    ownsStarterComp &&
    starterCompItem &&
    Number(starterCompItem.gold || 0) < effectiveCost
  ) {
    effectiveCost = Math.max(0, effectiveCost - Number(starterCompItem.gold || 0));
  } else if (nextItem.isBootsStep && ownedSet.has('1001')) {
    effectiveCost = Math.max(0, effectiveCost - 300);
  }
  const goldMissing = Math.max(0, effectiveCost - gold);
  const canAffordNow = gold >= effectiveCost;
  const progressPct = Math.min(100, Math.round((gold / Math.max(1, effectiveCost)) * 100));

  return {
    track,
    ownedCount,
    totalCount: track.length,
    nextItem,
    gold,
    canAffordNow,
    goldMissing,
    progressPct,
    fullBuild: false,
    hasAnyTier2Boots,
    urgentCounter
  };
}

/**
 * ARAM: Mayhem Augment Milestone (Levels 3, 7, 11, 15) + Live Haste/Crit Cap Monitor!
 */
export function getAugmentMilestoneInfo(
  level = 0,
  pickedCount = 0,
  headlinerId = null,
  liveStats = null
) {
  const milestones = [3, 7, 11, 15];
  const maxSlots = headlinerId === 'kda' || headlinerId === 'superfans' ? 5 : 4;
  const lv = Number(level || 0);
  const unlockedByLevel = milestones.filter((m) => lv >= m).length;
  const nextAugLevel = milestones.find((m) => lv < m) || null;
  const levelsToNext = nextAugLevel ? Math.max(0, nextAugLevel - lv) : 0;
  const hasUnclaimedCard = lv >= 3 && unlockedByLevel > pickedCount;

  const statAlerts = [];
  if (liveStats) {
    const ah = Number(liveStats.abilityHaste || 0);
    const crit = Number(liveStats.critChance || 0);
    if (ah >= 380) {
      statAlerts.push({
        tone: 'warn',
        text: `Masz ${ah} Haste (blisko limitu 500)! Purysta — mag łamie cap aż do 93% CDR!`
      });
    }
    if (crit >= 100) {
      statAlerts.push({
        tone: 'good',
        text: `100% Kryta — każda kolejna karta krytowa (np. Ulepszone IE) wzmacnia obrażenia krytów!`
      });
    }
  }

  return {
    level: lv,
    maxSlots,
    unlockedByLevel,
    nextAugLevel,
    levelsToNext,
    hasUnclaimedCard,
    statAlerts
  };
}

const RANGED_SNOWBALL_ENGAGE_CHAMPS = new Set([
  'Neeko',
  'Lissandra',
  'Swain',
  'Fiddlesticks',
  'Kennen',
  'Vladimir'
]);

/**
 * Computes optimal ARAM: Mayhem Lobby Summoner Spells respecting the user's Flash key ('F' default!)
 * and Snowball vs Clarity (Mana) preference.
 * LCU API: spell1Id = D key, spell2Id = F key.
 * Spell IDs: Flash = 4, Snowball (Mark) = 32, Clarity = 13.
 */
export function getRecommendedLobbySpells(champion, selectedBuild = null, settings = {}) {
  const flashSlot = settings?.flashSlot === 'D' ? 'D' : 'F';
  const mode = settings?.secondarySpellMode || 'snowball_clarity';
  const kit = champion?.kit || {};
  const isRanged = champion?.rangeType === 'ranged';
  const hasMana = kit.hasMana !== false;
  const primaryBuildKey = (champion?.builds || champion?.preferredBuilds || [])[0] || '';
  const dmg = selectedBuild?.damageType || '';

  const isManaHungryCaster =
    isRanged &&
    hasMana &&
    !kit.isArmorTank &&
    !RANGED_SNOWBALL_ENGAGE_CHAMPS.has(champion?.id || '') &&
    (dmg === 'AP' ||
      dmg === 'Enchanter' ||
      (!dmg && (primaryBuildKey.startsWith('ap_') || primaryBuildKey.includes('enchanter'))));

  let secondary = { id: 32, name: 'Śnieżka', icon: 'SummonerSnowball' };
  if (mode === 'clarity_only') {
    if (hasMana) secondary = { id: 13, name: 'Przejrzystość', icon: 'SummonerMana' };
  } else if (mode === 'snowball_clarity') {
    if (isManaHungryCaster) {
      secondary = { id: 13, name: 'Przejrzystość', icon: 'SummonerMana' };
    }
  }

  const spell1Id = flashSlot === 'D' ? 4 : secondary.id;
  const spell2Id = flashSlot === 'D' ? secondary.id : 4;
  const dName = flashSlot === 'D' ? 'Błysk' : secondary.name;
  const fName = flashSlot === 'D' ? secondary.name : 'Błysk';

  return {
    spell1Id,
    spell2Id,
    dName,
    fName,
    secondaryId: secondary.id,
    secondaryName: secondary.name,
    label: `D: ${dName} · F: ${fName}`
  };
}

/**
 * Surfaces the deep passive, range, Draw Your Sword multiplier, On-Hit interaction,
 * optimal summoner spell, and top Silver/Gold/Prismatic cards for a champion!
 */
export function getChampionDeepProfile(champion, rankedAugments = [], selectedBuild = null, settings = {}) {
  if (!champion) return null;
  const kit = champion.kit || {};
  const isRanged = champion.rangeType === 'ranged';
  const atkRange = Number(kit.attackRange || (isRanged ? 550 : 150));

  let drawYourSwordNote = null;
  if (isRanged) {
    if (kit.drawYourSwordTier === 'trap') {
      drawYourSwordNote = {
        tone: 'danger',
        label: '⚠ Pułapka: Dobądź Miecza',
        detail: `Skraca zasięg Q na ${champion.name} (skaluje się z zasięgiem ataku)!`
      };
    } else if (kit.drawYourSwordTier === 'god') {
      const mult =
        atkRange > 500 ? (1 + Math.min(1, (atkRange - 500) / 150)).toFixed(2) : '1.00';
      drawYourSwordNote = {
        tone: 'good',
        label: `Dobądź Miecza x${mult}`,
        detail: `Zasięg ${atkRange} daje ogromny mnożnik AD, HP, AS i kradzieży życia!`
      };
    }
  }

  const traits = [];
  if (kit.passiveOnHit && kit.passiveOnHitPl) {
    traits.push({
      tone: 'accent',
      label: 'On-Hit Pasywka (Pszczoły / Eteryczna Broń)',
      detail: kit.passiveOnHitPl
    });
  }
  if (drawYourSwordNote) traits.push(drawYourSwordNote);
  if (kit.hasLethalityRatio) {
    traits.push({
      tone: 'accent',
      label: 'Unikalny przelicznik Lethality',
      detail: 'Zębowa Wróżka skaluje umiejętności Pyke’a w nieskończoność!'
    });
  }
  if (kit.hasPets) {
    traits.push({
      tone: 'good',
      label: 'Przywołańce (Stworomanta)',
      detail: 'Stworomanta daje +40% obrażeń, HP i wielkości przywołańcom.'
    });
  }
  if (kit.hasSpin) {
    traits.push({
      tone: 'good',
      label: 'Obrotowe skille (Kręć się po Zwycięstwo)',
      detail: 'Aktywuje +30–50% obrażeń i +30 Haste na umiejętnościach obrotowych.'
    });
  }
  if (kit.hasPermanentStacks) {
    traits.push({
      tone: 'good',
      label: 'Stałe ładunki (Stakozauro-Reks)',
      detail: 'Stakozauro-Reks podwaja tempo zbierania stałych stacków!'
    });
  }
  if (kit.lovesBackToBasics) {
    traits.push({
      tone: 'good',
      label: 'Powrót do Podstaw (+35% dmg / +70 AH)',
      detail: 'Pasywki R zostają aktywne — ogromny boost podstawowych skilli.'
    });
  }
  if (kit.hasPassiveDot) {
    traits.push({
      tone: 'good',
      label: 'Pasywka DoT (Wrażliwość)',
      detail: 'Wrażliwość pozwala na trafienia krytyczne obrażeń w czasie (DoT).'
    });
  }

  const topByRarity = {
    Prismatic: rankedAugments.filter((a) => a.tier === 'Prismatic').slice(0, 2),
    Gold: rankedAugments.filter((a) => a.tier === 'Gold').slice(0, 2),
    Silver: rankedAugments.filter((a) => a.tier === 'Silver').slice(0, 2)
  };

  const recommendedSpells = getRecommendedLobbySpells(champion, selectedBuild, settings);

  return {
    passiveName: champion.passiveName || null,
    attackRange: atkRange,
    isRanged,
    traits: traits.slice(0, 4),
    topByRarity,
    recommendedSpells
  };
}

/**
 * Resolves all 63 verified mechanical combos from combos.json, sorted by relevance to your current run & champion!
 */
export function getExploreCombos(rankedAugments = [], pickedAugmentIds = []) {
  const norm = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const byNormName = new Map(rankedAugments.map((a) => [norm(a.name), a]));
  const pickedSet = new Set(pickedAugmentIds || []);

  return (combosData || [])
    .map((combo, idx) => {
      const aAugs = (combo.a || [])
        .map((n) => byNormName.get(norm(n)))
        .filter(Boolean)
        .sort((x, y) => y.score - x.score);
      const bAugs = (combo.b || [])
        .map((n) => byNormName.get(norm(n)))
        .filter(Boolean)
        .sort((x, y) => y.score - x.score);

      if (aAugs.length === 0 || bAugs.length === 0) return null;

      const hasA = aAugs.some((x) => pickedSet.has(x.id));
      const hasB = bAugs.some((x) => pickedSet.has(x.id));
      const status = hasA && hasB ? 'completed' : hasA || hasB ? 'ready' : 'available';

      const bestA = aAugs[0];
      const bestB = bAugs[0];
      const champFitScore = Math.round((bestA.score + bestB.score) / 2);

      return {
        id: `combo_${idx}`,
        label: combo.label,
        whyPl: combo.whyPl,
        bonus: combo.bonus || 20,
        aAugs: aAugs.slice(0, 4),
        bAugs: bAugs.slice(0, 4),
        status,
        hasA,
        hasB,
        champFitScore
      };
    })
    .filter(Boolean)
    .sort((x, y) => {
      const rank = { completed: 3, ready: 2, available: 1 };
      if (rank[y.status] !== rank[x.status]) return rank[y.status] - rank[x.status];
      return y.champFitScore - x.champFitScore || y.bonus - x.bonus;
    });
}

/**
 * Rarity-aware in-game Reroll Verdict for floating overlay crests!
 * Compares each card against your champion's real Silver / Gold / Prismatic pool
 * so e.g. a 73-score Silver card is marked TOP SILVER instead of REROLL,
 * while a weak 66-score Prismatic card clearly signals REROLL!
 */
export function getRerollVerdict(slotAugment, allSlots = [], rankedAugments = []) {
  if (!slotAugment) return null;
  if (slotAugment.isFavorite) {
    return { code: 'FAV', label: '★ ULUBIONA', tone: 'fav' };
  }
  const scores = allSlots.map((s) => s.augment?.score || 0).sort((a, b) => b - a);
  const topScore = scores[0] || 0;
  const secondScore = scores[1] || 0;
  const isBest = allSlots.length >= 2 && slotAugment.score === topScore;
  const lead = Math.max(0, topScore - secondScore);
  const hasCombo = slotAugment.activeSynergies && slotAugment.activeSynergies.length > 0;

  // Rarity-calibrated threshold from this champion's own pool of that tier
  let keepThreshold = 66;
  let rerollFloor = 58;
  let isTopInRarity = false;
  if (rankedAugments && rankedAugments.length > 20 && slotAugment.tier) {
    const sameTier = rankedAugments
      .filter((a) => a.tier === slotAugment.tier)
      .map((a) => a.score)
      .sort((a, b) => b - a);
    if (sameTier.length >= 10) {
      const top15 = sameTier[Math.floor(sameTier.length * 0.15)] ?? 74;
      const top35 = sameTier[Math.floor(sameTier.length * 0.35)] ?? 64;
      const median = sameTier[Math.floor(sameTier.length * 0.5)] ?? 56;
      keepThreshold = Math.max(58, Math.min(76, top35));
      rerollFloor = Math.max(52, Math.min(68, median));
      isTopInRarity = slotAugment.score >= top15;
    }
  }

  if (hasCombo && slotAugment.score >= keepThreshold) {
    return { code: 'COMBO', label: `COMBO · ${slotAugment.score}`, tone: 'combo' };
  }
  if (isBest && slotAugment.score >= keepThreshold) {
    if (isTopInRarity && slotAugment.tier === 'Silver') {
      return { code: 'BEST', label: `#1 TOP SILVER`, tone: 'best' };
    }
    return {
      code: 'BEST',
      label: lead >= 8 ? `#1 (+${lead})` : `#1 · ${slotAugment.score}`,
      tone: 'best'
    };
  }
  if (slotAugment.score < rerollFloor || (topScore < keepThreshold && !isBest)) {
    return { code: 'REROLL', label: '↻ REROLL', tone: 'reroll' };
  }
  return { code: 'SCORE', label: String(slotAugment.score), tone: 'neutral' };
}

/**
 * If you already hold 1/2 of a verified combo (or 2/3 Bread Sandwich),
 * returns high-value partner cards of the CURRENT round's rarity to hunt with rerolls!
 */
export function getComboHuntTargets(pickedAugmentIds = [], currentTier = null, rankedAugments = []) {
  if (!pickedAugmentIds || pickedAugmentIds.length === 0 || !rankedAugments.length) return [];
  const pickedSet = new Set(pickedAugmentIds);
  const targets = [];
  const seen = new Set();

  // Check Bread Sandwich (2/3 picked -> hunt the missing 3rd!)
  const breadPicked = rankedAugments.filter(
    (a) => pickedSet.has(a.id) && (a.synergyGroups || []).includes('bread_sandwich')
  );
  if (breadPicked.length === 2) {
    const missing = rankedAugments.filter(
      (a) =>
        !pickedSet.has(a.id) &&
        (a.synergyGroups || []).includes('bread_sandwich') &&
        (!currentTier || a.tier === currentTier)
    );
    for (const m of missing) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        targets.push({ augment: m, comboLabel: 'Bread Sandwich 3/3 (+250 Ult Haste)' });
      }
    }
  }

  const combos = getExploreCombos(rankedAugments, pickedAugmentIds);
  for (const c of combos) {
    if (c.status !== 'ready') continue;
    const missingSide = c.hasA ? c.bAugs : c.aAugs;
    for (const m of missingSide) {
      if (pickedSet.has(m.id) || seen.has(m.id)) continue;
      if (currentTier && m.tier !== currentTier) continue;
      if (m.score < 64) continue;
      seen.add(m.id);
      targets.push({ augment: m, comboLabel: c.label });
    }
  }

  return targets.sort((a, b) => b.augment.score - a.augment.score).slice(0, 3);
}

const POWER_SPIKE_ITEM_RULES = {
  3084: {
    itemPl: 'Stalowe Serce',
    counterByDmg: { AP: 'liandry_s_torment', AD: 'blade_of_the_ruined_king', Hybrid: 'blade_of_the_ruined_king', Tank: 'sunfire_aegis', Enchanter: 'liandry_s_torment' },
    reason: 'skaluje nieskończone HP'
  },
  6617: {
    itemPl: 'Odnowienie Kamienia Księżycowego',
    counterByDmg: { AP: 'morellonomicon', AD: 'mortal_reminder', Hybrid: 'mortal_reminder', Tank: 'thornmail', Enchanter: 'morellonomicon' },
    reason: 'ogromne leczenie i tarcze (Anty-Heal!)'
  },
  3065: {
    itemPl: 'Oblicze Ducha',
    counterByDmg: { AP: 'morellonomicon', AD: 'mortal_reminder', Hybrid: 'mortal_reminder', Tank: 'thornmail', Enchanter: 'morellonomicon' },
    reason: '+25% do leczenia i tarcz (Anty-Heal!)'
  },
  6610: {
    itemPl: 'Rozdarte Niebo',
    counterByDmg: { AP: 'morellonomicon', AD: 'chempunk_chainsword', Hybrid: 'mortal_reminder', Tank: 'thornmail', Enchanter: 'morellonomicon' },
    reason: 'silne samoleczenie w walce (Anty-Heal!)'
  },
  3072: {
    itemPl: 'Krwiopijec',
    counterByDmg: { AP: 'morellonomicon', AD: 'mortal_reminder', Hybrid: 'mortal_reminder', Tank: 'thornmail', Enchanter: 'morellonomicon' },
    reason: 'wysoka kradzież życia + tarcza (Anty-Heal!)'
  },
  3053: {
    itemPl: 'Gruboskórność Steraka',
    counterByDmg: { AP: 'shadowflame', AD: 'serpent_s_fang', Hybrid: 'serpent_s_fang', Tank: 'thornmail', Enchanter: 'morellonomicon' },
    reason: 'ogromna tarcza (Anty-Tarcze!)'
  },
  2504: {
    itemPl: 'Kaenic Rookern',
    counterByDmg: { AP: 'void_staff', AD: 'serpent_s_fang', Hybrid: 'void_staff', Tank: 'abyssal_mask', Enchanter: 'cryptbloom' },
    reason: 'gruba tarcza na magię + MR (Przebicie!)'
  },
  2502: {
    itemPl: 'Niekończąca się Rozpacz',
    counterByDmg: { AP: 'liandry_s_torment', AD: 'lord_dominik_s_regards', Hybrid: 'blade_of_the_ruined_king', Tank: 'thornmail', Enchanter: 'morellonomicon' },
    reason: 'ciągłe leczenie i pancerz w zwarciu'
  },
  6665: {
    itemPl: 'Jak’Sho, Zmienny',
    counterByDmg: { AP: 'void_staff', AD: 'lord_dominik_s_regards', Hybrid: 'terminus', Tank: 'abyssal_mask', Enchanter: 'cryptbloom' },
    reason: 'masywne odporności (kup Penetrację!)'
  }
};

/**
 * Detects newly completed enemy power-spike items & team-wide Armor/MR thresholds!
 * Mutates `seenKeysSet` so each spike alerts ONCE per match.
 */
export function detectEnemyPowerSpikes(enemyRoster = [], seenKeysSet, yourBuild = null, seedOnly = false) {
  if (!Array.isArray(enemyRoster) || enemyRoster.length === 0 || !seenKeysSet) return [];
  const dmg = yourBuild?.damageType || 'AP';
  const alerts = [];

  let armorHolders = 0;
  let mrHolders = 0;

  for (const p of enemyRoster) {
    const items = (p.items || []).map(Number);
    const ch = findChampionByName(p.championName) || getChampionById(p.championName);
    const champName = ch ? ch.name : p.championName;

    if (items.some((id) => LIVE_ARMOR_IDS.has(id))) armorHolders++;
    if (items.some((id) => LIVE_MR_IDS.has(id))) mrHolders++;

    for (const iid of items) {
      const rule = POWER_SPIKE_ITEM_RULES[iid];
      if (!rule) continue;
      const key = `${champName}:${iid}`;
      if (seenKeysSet.has(key)) continue;
      seenKeysSet.add(key);
      if (seedOnly) continue;

      const counterKey = rule.counterByDmg[dmg] || rule.counterByDmg.AP;
      const counterItem = getItem(counterKey);
      alerts.push({
        id: key,
        champName,
        champIcon: ch?.icon || null,
        itemName: rule.itemPl,
        counterItem,
        message: `${champName} ukończył ${rule.itemPl}`,
        sub: counterItem
          ? `${rule.reason} → złóż ${counterItem.namePl || counterItem.name}`
          : rule.reason
      });
    }
  }

  // Team-wide Armor / MR spike alert (when 2+ enemies build resistance against YOUR damage type!)
  if (dmg === 'AD' && armorHolders >= 2 && !seenKeysSet.has('TEAM:ARMOR_2')) {
    seenKeysSet.add('TEAM:ARMOR_2');
    if (!seedOnly) {
      const ldr = getItem('lord_dominik_s_regards');
      alerts.push({
        id: 'TEAM:ARMOR_2',
        champName: 'Wróg (2+)',
        champIcon: null,
        itemName: 'Pancerz',
        counterItem: ldr,
        message: `${armorHolders} wrogów składa Pancerz!`,
        sub: `Czas na Przebicie Pancerza (${ldr?.namePl || 'LDR'} / Czarna Siekiera)`
      });
    }
  } else if (dmg === 'AP' && mrHolders >= 2 && !seenKeysSet.has('TEAM:MR_2')) {
    seenKeysSet.add('TEAM:MR_2');
    if (!seedOnly) {
      const vs = getItem('void_staff');
      alerts.push({
        id: 'TEAM:MR_2',
        champName: 'Wróg (2+)',
        champIcon: null,
        itemName: 'Odporność na Magię',
        counterItem: vs,
        message: `${mrHolders} wrogów składa Odporność na Magię!`,
        sub: `Czas na Przebicie Magii (${vs?.namePl || 'Kostur Pustki'} / Kryptykwiat)`
      });
    }
  }

  return alerts;
}

/**
 * Computes live numerical teamfight wipe advantage when 3+ enemies are dead!
 */
export function getTeamWipeAdvantage(liveRoster = [], elapsedSecSinceSync = 0) {
  if (!Array.isArray(liveRoster) || liveRoster.length < 2) return null;
  const allies = liveRoster.filter((p) => p.isAlly);
  const enemies = liveRoster.filter((p) => !p.isAlly);
  if (enemies.length === 0) return null;

  const aliveAllies = allies.filter((p) => !p.isDead).length;
  const deadEnemies = enemies.filter((p) => p.isDead);
  const aliveEnemies = enemies.length - deadEnemies.length;

  if (deadEnemies.length < 3 || aliveAllies <= aliveEnemies) return null;

  const timers = deadEnemies
    .map((e) => Math.max(0, Math.ceil(Number(e.respawnTimer || 0) - elapsedSecSinceSync)))
    .filter((t) => t > 0);
  const minRespawnSec = timers.length > 0 ? Math.min(...timers) : 0;

  return {
    aliveAllies,
    aliveEnemies,
    deadEnemyCount: deadEnemies.length,
    isAce: aliveEnemies === 0,
    minRespawnSec
  };
}

/**
 * Formats seconds into MM:SS.
 */
export function formatDuration(sec = 0) {
  const s = Math.max(0, Math.floor(Number(sec || 0)));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

export function getAllChampionsCount() {
  return ALL_CHAMPIONS.length;
}

const LIVE_HEAL_IDS = new Set([6610, 3072, 3153, 4633, 3065, 6617, 3074, 6630]);
const LIVE_SHIELD_IDS = new Set([3053, 6692, 3040, 6673, 2504, 3121, 3190]);
const LIVE_ARMOR_IDS = new Set([3075, 3143, 3110, 3068, 3026, 3047, 2502, 3742, 6665, 3157]);
const LIVE_MR_IDS = new Set([2504, 3065, 4401, 3111, 3091, 3156, 3102, 6665]);
const LIVE_HP_TANK_IDS = new Set([3084, 3083, 6665, 2502, 3068, 3119, 3121]);

/**
 * Deep enemy weakness analyzer combining champion kit, ARAM balance nerfs/buffs,
 * ARAMKit tier/winrate, and ACTUAL LIVE ITEMS bought by that enemy!
 */
export function getEnemyWeaknessProfile(champion, liveItemIds = [], yourBuild = null) {
  if (!champion) return null;
  const kit = champion.kit || {};
  const threats = champion.threats || [];
  const mods = champion.aramModifiers || {};
  const dmg = yourBuild?.damageType || 'AP';
  const itemsSet = new Set((liveItemIds || []).map(Number));

  const countMatches = (set) => {
    let n = 0;
    for (const id of itemsSet) if (set.has(id)) n++;
    return n;
  };
  const healCnt = countMatches(LIVE_HEAL_IDS);
  const shieldCnt = countMatches(LIVE_SHIELD_IDS);
  const armorCnt = countMatches(LIVE_ARMOR_IDS);
  const mrCnt = countMatches(LIVE_MR_IDS);
  const hpCnt = countMatches(LIVE_HP_TANK_IDS);

  const weaknesses = [];
  const counterItemKeys = [];

  // 1. ARAM balance vulnerability (takes extra damage!)
  if (mods.dmg_taken && mods.dmg_taken > 1.02) {
    const pct = Math.round((mods.dmg_taken - 1) * 100);
    weaknesses.push({
      tag: `+${pct}% otrzym. obr.`,
      tone: 'good',
      detail: `${champion.name} otrzymuje +${pct}% zwiększonych obrażeń na ARAM — świetny cel do szybkiego focusu!`
    });
  }

  // 2. Healing vulnerability
  if (threats.includes('healing') || healCnt >= 1) {
    weaknesses.push({
      tag: 'Anty-Heal',
      tone: 'warn',
      detail:
        healCnt >= 1
          ? `Kupił itemy leczące — Głębokie Rany (Morello / Przypomnienie / Kolczasta) natychmiast go wyłączają!`
          : `Polega na silnym leczeniu — złóż Głębokie Rany, zanim się rozkręci.`
    });
    if (dmg === 'AP' || dmg === 'Enchanter') counterItemKeys.push('morellonomicon');
    else if (dmg === 'Tank') counterItemKeys.push('thornmail');
    else counterItemKeys.push('mortal_reminder', 'chempunk_chainsword');
  }

  // 3. Shield vulnerability
  if (threats.includes('shields') || shieldCnt >= 1) {
    weaknesses.push({
      tag: 'Anty-Tarcze',
      tone: 'warn',
      detail: `Silne tarcze — Kieł Węża (AD) lub Płomień Cienia (AP) błyskawicznie je przebijają!`
    });
    if (dmg === 'AP') counterItemKeys.push('shadowflame');
    else if (dmg === 'AD' || dmg === 'Hybrid') counterItemKeys.push('serpent_s_fang');
  }

  // 4. Armor / MR / HP stacking (live!)
  if (hpCnt >= 1 || threats.includes('tanky') || kit.isArmorTank) {
    weaknesses.push({
      tag: '% Max HP / Pen',
      tone: 'accent',
      detail:
        armorCnt >= 2 && dmg === 'AD'
          ? `Złożył dużo pancerza (${armorCnt} itemy) — obowiązkowe Przebicie Pancerza!`
          : mrCnt >= 2 && dmg === 'AP'
          ? `Złożył dużo MR (${mrCnt} itemy) — kup Kostur Pustki lub Kryptykwiat!`
          : `Wysoka pula HP — wrażliwy na obrażenia % max HP (Liandry's / BotRK / karta Pochodnia)!`
    });
    if (dmg === 'AP') counterItemKeys.push('liandry_s_torment', 'void_staff');
    else if (dmg === 'AD' || dmg === 'Hybrid')
      counterItemKeys.push('blade_of_the_ruined_king', 'lord_dominik_s_regards');
  } else if (armorCnt === 0 && mrCnt === 0 && hpCnt === 0) {
    weaknesses.push({
      tag: 'Zero defensywy',
      tone: 'good',
      detail:
        liveItemIds.length > 0
          ? `Nie ma żadnych przedmiotów obronnych — wrażliwy na szybki burst!`
          : `Miękki cel bez odporności — idealny do wyeliminowania na start walki.`
    });
  }

  // 5. Mobility / CC weakness
  if (!kit.hasDash) {
    weaknesses.push({
      tag: 'Brak mobilności',
      tone: 'good',
      detail: `Brak dasha w zestawie — łatwy cel pod Śnieżkę, hooki i twarde CC!`
    });
  }

  // 6. Burst / Assassin / Attack-Speed threat warning
  if (threats.includes('burst_assassin') || threats.includes('assassin') || threats.includes('ap_burst')) {
    if (threats.includes('burst_assassin') || threats.includes('assassin')) {
      weaknesses.push({
        tag: 'Burst / Zabójca',
        tone: 'accent',
        detail: `Duży jednorazowy burst — Klepsydra Zhonyi, Taniec Śmierci lub tarcze wyłączają jego combo!`
      });
    }
    if (dmg === 'AP') counterItemKeys.push('zhonya_s_hourglass', 'banshee_s_veil');
    else if (dmg === 'AD' || dmg === 'Hybrid') counterItemKeys.push('death_s_dance', 'maw_of_malmortius');
    else if (dmg === 'Enchanter') counterItemKeys.push('locket_of_the_iron_solari', 'zhonya_s_hourglass');
  }

  const uniqueItems = [];
  const seenKeys = new Set();
  for (const k of counterItemKeys) {
    if (seenKeys.has(k)) continue;
    seenKeys.add(k);
    const it = getItem(k);
    if (it) uniqueItems.push(it);
  }

  const threatLevel =
    (champion.aramkit && champion.aramkit.tier === 'S') ||
    healCnt >= 2 ||
    hpCnt >= 2
      ? 'HIGH'
      : threats.includes('heavy_cc') ||
        threats.includes('burst_assassin') ||
        threats.includes('assassin') ||
        threats.includes('tanky')
      ? 'MED'
      : 'LOW';

  return {
    weaknesses: weaknesses.slice(0, 4),
    counterItems: uniqueItems.slice(0, 3),
    threatLevel,
    aramkit: champion.aramkit || null
  };
}

