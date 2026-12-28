import React, { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from 'react';
import {
  ChevronDown,
  Sparkles,
  X,
  Info,
  ScanLine,
  Star,
  Coins,
  Check,
  Move,
  Swords,
  Skull,
  AlertTriangle,
  Target,
  Heart
} from 'lucide-react';
import {
  getItem,
  getItemByNumericId,
  findChampionByName,
  getChampionById,
  getCounterRecommendations,
  getBuildsForChampion,
  getAugmentAdaptedItems,
  matchAugmentFromText
} from '../engine/recommender';
import {
  getNextBuyRecommendation,
  getAugmentMilestoneInfo,
  getRerollVerdict,
  getEnemyWeaknessProfile,
  getComboHuntTargets,
  detectEnemyPowerSpikes,
  getTeamWipeAdvantage
} from '../engine/matchHelpers';
import {
  createInitialLevelTracker,
  updateLevelTracker,
  computeLevelProgress
} from '../engine/levelEstimator';
import { getNextSkillRecommendation } from '../data/skillOrders';
import { evaluatePentakillChoice } from '../engine/cardEngineV40';
import { rustBridge } from '../bridge';
import { DEFAULT_SETTINGS } from '../data/defaultSettings';
import { playSoftNotify, playSoftTap, playFavoriteFanfare } from '../engine/sfx';
import { getItemIconUrl } from '../utils/ddragon';

function overlayItemIcon(numId) {
  const known = getItemByNumericId(numId);
  return getItemIconUrl(numId, known?.icon || null);
}

function stabilizeSlotPositions(slots) {
  if (!slots || slots.length === 0) return [];
  const sorted = [...slots].sort((a, b) => a.centerXPct - b.centerXPct);
  const n = sorted.length;
  if (n === 1) return sorted;

  const minGap = 14.5;
  const xs = sorted.map((s) => Math.max(11.0, Math.min(89.0, s.centerXPct)));
  for (let i = 1; i < n; i++) {
    if (xs[i] - xs[i - 1] < minGap) {
      const mid = (xs[i] + xs[i - 1]) / 2;
      xs[i - 1] = Math.max(10.0, mid - minGap / 2);
      xs[i] = Math.min(90.0, mid + minGap / 2);
    }
  }
  return sorted.map((s, i) => ({ ...s, centerXPct: xs[i] }));
}

export default function OverlayView({
  champion,
  selectedBuild,
  onSelectBuild,
  pickedAugmentIds,
  rankedAugments,
  activeHeadliner = null,
  onSelectHeadliner = null,
  enemyIds,
  enemyItemIds = [],
  playerItemIds = [],
  liveRoster = [],
  liveAbilities,
  liveStats,
  gameTime = 0,
  inGame = false,
  onTogglePick,
  onToggleFavorite,
  overlayStatus,
  settings = DEFAULT_SETTINGS
}) {
  const [scannedSlots, setScannedSlots] = useState([]);
  const [pentakillModalActive, setPentakillModalActive] = useState(false);
  const [hackedRerollVisible, setHackedRerollVisible] = useState(false);
  const [openMenu, setOpenMenu] = useState(null); // null | 'build' | 'drawer'
  const [drawerTab, setDrawerTab] = useState('counters');
  const [tacticalOpen, setTacticalOpen] = useState(false);
  const [hoveredAugId, setHoveredAugId] = useState(null);
  const [localPatch, setLocalPatch] = useState({});
  const [clockTick, setClockTick] = useState(0);
  const [activeSpikeAlert, setActiveSpikeAlert] = useState(null);
  const [liveXpPct, setLiveXpPct] = useState(null);
  const [minimapRelics, setMinimapRelics] = useState([]);
  const relicSyncMsRef = useRef(0);
  const [hoverSync, setHoverSync] = useState({ active: false, remainingSec: 0 });
  const [lastHoverAdded, setLastHoverAdded] = useState(null);
  const prevPickedCountRef = useRef((pickedAugmentIds || []).length);
  const hoverAddedTimerRef = useRef(null);
  const dragRef = useRef(null);
  const canvasRef = useRef(null);
  const levelTrackerRef = useRef(createInitialLevelTracker());
  const syncAnchorRef = useRef({ gameTime: 0, wallMs: Date.now() });
  const seenSpikesRef = useRef(new Set());
  const spikesSeededSigRef = useRef('');
  const spikeTimerRef = useRef(null);
  const lastChimeRef = useRef({ sig: '', at: 0 });
  const hoveredAugIdRef = useRef(null);
  const hoverLeaveTimerRef = useRef(null);
  const clearTimerRef = useRef(null);
  const watchdogRef = useRef(null);
  const lastValidRef = useRef([]);
  const rankedAugmentsRef = useRef(rankedAugments);
  const soundEnabledRef = useRef(Boolean(settings?.soundEffects));
  const soundVolumeRef = useRef(settings?.soundVolume ?? 65);

  // Clear local optimistic drag patch whenever synced settings arrive from Main
  useEffect(() => {
    setLocalPatch({});
  }, [settings]);

  const cfg = { ...DEFAULT_SETTINGS, ...(settings || {}), ...localPatch };
  const fxLevel = cfg.fxLevel || (cfg.enableFx === false ? 'off' : 'subtle');
  const fxEnabled = fxLevel !== 'off';
  const scale = (cfg.hudScale || 100) / 100;
  const itemSynergyMode = cfg.itemSynergyMode || 'hover';
  const favVfxStyle = cfg.favoriteVfxStyle || 'gold_crown';

  const commitHudPatch = useCallback((patch) => {
    setLocalPatch((prev) => ({ ...prev, ...patch }));
    rustBridge.overlayUpdateSettings(patch);
  }, []);

  // Direct Mouse Drag-to-Position handler (ONLY active during Preview Mode, throttled to ~30 FPS!)
  useEffect(() => {
    let lastMoveTs = 0;
    const onMove = (e) => {
      const d = dragRef.current;
      if (!d) return;
      const now = performance.now();
      if (d.target !== 'skill_slots' && now - lastMoveTs < 32) return;
      lastMoveTs = now;
      const rect = canvasRef.current?.getBoundingClientRect();
      const vw = (rect && rect.width > 0 ? rect.width : window.innerWidth) || 1920;
      const vh = (rect && rect.height > 0 ? rect.height : window.innerHeight) || 1080;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (d.target === 'capsule') {
        const nextOx = Math.max(-240, Math.min(240, Math.round(d.origOx + dx)));
        const nextOy = Math.max(-80, Math.min(220, Math.round(d.origOy + dy)));
        d.latestPatch = { capsuleOffsetX: nextOx, capsuleOffsetY: nextOy };
        setLocalPatch((prev) => ({ ...prev, ...d.latestPatch }));
      } else if (d.target === 'skill_slots') {
        const nextNudgeX = Number((d.origNudgeX + (dx / vw) * 100).toFixed(2));
        const nextNudgeY = Number((d.origNudgeY - (dy / vh) * 100).toFixed(2));
        d.latestPatch = {
          skillNudgeXPct: Math.max(-15, Math.min(15, nextNudgeX)),
          skillNudgeYPct: Math.max(-12, Math.min(12, nextNudgeY))
        };
        setLocalPatch((prev) => ({ ...prev, ...d.latestPatch }));
      }
    };
    const onUp = () => {
      const d = dragRef.current;
      if (!d) return;
      if (d.latestPatch) {
        rustBridge.overlayUpdateSettings(d.latestPatch);
      }
      dragRef.current = null;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  useEffect(() => {
    rankedAugmentsRef.current = rankedAugments;
  }, [rankedAugments]);

  useEffect(() => {
    soundEnabledRef.current = Boolean(cfg.soundEffects);
    soundVolumeRef.current = cfg.soundVolume ?? 65;
  }, [cfg.soundEffects, cfg.soundVolume]);

  const counters = useMemo(
    () => getCounterRecommendations(enemyIds, selectedBuild, enemyItemIds),
    [enemyIds, selectedBuild, enemyItemIds]
  );

  const adaptedItems = useMemo(
    () => getAugmentAdaptedItems(champion, selectedBuild, pickedAugmentIds),
    [champion, selectedBuild, pickedAugmentIds]
  );

  const nextBuy = useMemo(
    () =>
      getNextBuyRecommendation(
        selectedBuild,
        playerItemIds,
        liveStats?.currentGold || 0,
        counters,
        adaptedItems
      ),
    [selectedBuild, playerItemIds, liveStats?.currentGold, counters, adaptedItems]
  );

  const tacticalEnemies = useMemo(() => {
    const liveEnemies = (liveRoster || []).filter((p) => !p.isAlly);
    if (inGame && liveEnemies.length > 0) return liveEnemies;
    return (enemyIds || []).map((eid) => {
      const ec = getChampionById(eid);
      return {
        championName: ec ? ec.name : eid,
        level: liveAbilities?.level || 7,
        kills: 0,
        deaths: 0,
        assists: 0,
        isDead: false,
        items: []
      };
    });
  }, [inGame, liveRoster, enemyIds, liveAbilities?.level]);

  const ownedItemSet = useMemo(
    () => new Set((playerItemIds || []).map(String)),
    [playerItemIds]
  );

  // Sync live match clock anchor & update Level % estimator whenever Riot Live Client updates arrive
  const matchSig = `${champion.id}__${(enemyIds || []).slice().sort().join(',')}`;
  const myRosterEntry = useMemo(
    () => (liveRoster || []).find((p) => p.isMe),
    [liveRoster]
  );
  const myTakedowns = (liveStats?.kills || 0) + (liveStats?.assists || 0);
  const myCs = myRosterEntry?.creepScore || 0;

  useEffect(() => {
    syncAnchorRef.current = { gameTime: Number(gameTime || 0), wallMs: Date.now() };
    levelTrackerRef.current = updateLevelTracker(levelTrackerRef.current, {
      inGame,
      matchSig,
      level: liveAbilities?.level || 0,
      gameTime: Number(gameTime || 0),
      takedowns: myTakedowns,
      cs: myCs,
      isDead: Boolean(liveStats?.isDead)
    });
  }, [inGame, matchSig, liveAbilities?.level, gameTime, myTakedowns, myCs, liveStats?.isDead]);

  // Lightweight local clock tick ONLY while in-game AND overlay is actually visible (0 timers when hidden!)
  useEffect(() => {
    if (!inGame || !overlayStatus?.visible) return;
    const id = setInterval(() => setClockTick((t) => (t + 1) % 100000), 1000);
    return () => clearInterval(id);
  }, [inGame, overlayStatus?.visible]);

  // Clear stale minimap Health Relic timers immediately when exiting a match
  useEffect(() => {
    if (!inGame) {
      setMinimapRelics([]);
      relicSyncMsRef.current = 0;
    }
  }, [inGame]);

  const elapsedSinceSync = inGame
    ? Math.max(0, (Date.now() - syncAnchorRef.current.wallMs) / 1000)
    : 0;
  const liveClockTime = Number(syncAnchorRef.current.gameTime || 0) + elapsedSinceSync;

  // Reset pixel-read XP % whenever player levels up or exits a match so it never lags behind a fresh level!
  useEffect(() => {
    setLiveXpPct(null);
  }, [inGame, liveAbilities?.level]);

  const levelProgress = useMemo(() => {
    void clockTick;
    if (inGame) {
      const est = computeLevelProgress(levelTrackerRef.current, {
        inGame: true,
        level: liveAbilities?.level || 0,
        gameTime: liveClockTime,
        takedowns: myTakedowns,
        cs: myCs,
        isDead: Boolean(liveStats?.isDead)
      });
      if (est && typeof liveXpPct === 'number' && est.level < 18) {
        const pct = Math.max(0, Math.min(99, Math.round(liveXpPct)));
        return {
          ...est,
          pct,
          isExactPixel: true,
          waitForMilestone: est.isApproachingMilestone && pct >= 75
        };
      }
      return est;
    }
    if (overlayStatus?.previewMode) {
      return {
        level: 6,
        nextLevel: 7,
        pct: 82,
        etaSeconds: 15,
        nextMilestone: 7,
        isApproachingMilestone: true,
        waitForMilestone: true,
        isCalibrated: true,
        isExactPixel: true
      };
    }
    return null;
  }, [
    clockTick,
    inGame,
    overlayStatus?.previewMode,
    liveAbilities?.level,
    liveClockTime,
    myTakedowns,
    myCs,
    liveStats?.isDead,
    liveXpPct
  ]);

  // Live Enemy Power-Spike Detection — strictly ONCE per champion+item per match (persisted in sessionStorage!)
  const liveEnemyNamesKey = useMemo(() => {
    const names = (liveRoster || [])
      .filter((p) => !p.isAlly)
      .map((p) => p.championName)
      .sort()
      .join(',');
    return names ? `${champion.id}__${names}` : '';
  }, [champion.id, liveRoster]);

  useEffect(() => {
    if (!inGame || cfg.showPowerSpikeAlerts === false) return;
    const liveEnemies = (liveRoster || []).filter((p) => !p.isAlly);
    if (liveEnemies.length === 0 || !liveEnemyNamesKey) return;

    const storageKey = 'chaoshud_seen_spikes_v2';
    const isNewMatch = spikesSeededSigRef.current !== liveEnemyNamesKey;
    if (isNewMatch) {
      spikesSeededSigRef.current = liveEnemyNamesKey;
      seenSpikesRef.current.clear();
      // Restore previously alerted spikes if this is the SAME match (prevents ANY duplicate after flicker/remount!)
      let restoredSameMatch = false;
      try {
        const raw = sessionStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.sig === liveEnemyNamesKey && Array.isArray(parsed.keys)) {
            for (const k of parsed.keys) seenSpikesRef.current.add(k);
            restoredSameMatch = true;
          }
        }
      } catch (_) {}

      if (!restoredSameMatch) {
        detectEnemyPowerSpikes(liveEnemies, seenSpikesRef.current, selectedBuild, true);
        try {
          sessionStorage.setItem(
            storageKey,
            JSON.stringify({ sig: liveEnemyNamesKey, keys: Array.from(seenSpikesRef.current) })
          );
        } catch (_) {}
        return;
      }
    }

    const spikes = detectEnemyPowerSpikes(liveEnemies, seenSpikesRef.current, selectedBuild, false);
    if (spikes.length > 0) {
      try {
        sessionStorage.setItem(
          storageKey,
          JSON.stringify({ sig: liveEnemyNamesKey, keys: Array.from(seenSpikesRef.current) })
        );
      } catch (_) {}
      setActiveSpikeAlert(spikes[0]);
      if (spikeTimerRef.current) clearTimeout(spikeTimerRef.current);
      spikeTimerRef.current = setTimeout(() => setActiveSpikeAlert(null), 4600);
    }
  }, [inGame, liveEnemyNamesKey, liveRoster, selectedBuild, cfg.showPowerSpikeAlerts]);

  useEffect(() => {
    return () => {
      if (spikeTimerRef.current) clearTimeout(spikeTimerRef.current);
    };
  }, []);

  const wipeAdvantage = useMemo(() => {
    void clockTick;
    if (!inGame || cfg.showPowerSpikeAlerts === false) return null;
    return getTeamWipeAdvantage(liveRoster, elapsedSinceSync);
  }, [clockTick, inGame, cfg.showPowerSpikeAlerts, liveRoster, elapsedSinceSync]);

  const milestone = useMemo(
    () =>
      getAugmentMilestoneInfo(
        liveAbilities?.level || 0,
        (pickedAugmentIds || []).length,
        null,
        liveStats
      ),
    [liveAbilities?.level, pickedAugmentIds, liveStats]
  );

  const { preferred: preferredBuilds, others: otherBuilds } = useMemo(
    () => getBuildsForChampion(champion, cfg.customBuilds),
    [champion, cfg.customBuilds]
  );

  const pickedAugObjects = useMemo(
    () =>
      (pickedAugmentIds || [])
        .map((id) => rankedAugments.find((a) => a.id === id))
        .filter(Boolean),
    [pickedAugmentIds, rankedAugments]
  );

  const skillRec = useMemo(
    () => getNextSkillRecommendation(champion.id, selectedBuild, liveAbilities),
    [champion.id, selectedBuild, liveAbilities]
  );
  const skillOverlayMode = cfg.skillOverlayMode || 'on_levelup';
  const skillOverlayStyle = cfg.skillOverlayStyle || 'slot_border';
  const isPreview = Boolean(overlayStatus?.previewMode);
  const showSkillHud =
    skillOverlayMode !== 'hidden' &&
    (isPreview ||
      (skillOverlayMode === 'always' && (skillRec.level > 0 || overlayStatus?.lolActive)) ||
      (skillOverlayMode === 'on_levelup' && skillRec.unspentPoints > 0));
  const displayNextSkill = isPreview ? skillRec.basicPriority[0] : skillRec.nextSkill;
  const displayUnspent = isPreview ? 1 : skillRec.unspentPoints;

  const enterCardHover = useCallback((augId) => {
    if (hoverLeaveTimerRef.current) {
      clearTimeout(hoverLeaveTimerRef.current);
      hoverLeaveTimerRef.current = null;
    }
    if (hoveredAugIdRef.current !== augId) {
      hoveredAugIdRef.current = augId;
      setHoveredAugId(augId);
      rustBridge.setCardHoverActive(true);
    }
  }, []);

  const scheduleLeaveCardHover = useCallback((onlyAugId = null) => {
    if (hoverLeaveTimerRef.current) {
      clearTimeout(hoverLeaveTimerRef.current);
    }
    hoverLeaveTimerRef.current = setTimeout(() => {
      hoverLeaveTimerRef.current = null;
      if (onlyAugId && hoveredAugIdRef.current !== onlyAugId) return;
      if (hoveredAugIdRef.current !== null) {
        hoveredAugIdRef.current = null;
        setHoveredAugId(null);
        rustBridge.setCardHoverActive(false);
      }
    }, 115);
  }, []);

  const clearDisplayedCards = useCallback((resetChime = false) => {
    if (clearTimerRef.current) {
      clearTimeout(clearTimerRef.current);
      clearTimerRef.current = null;
    }
    if (watchdogRef.current) {
      clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
    if (hoverLeaveTimerRef.current) {
      clearTimeout(hoverLeaveTimerRef.current);
      hoverLeaveTimerRef.current = null;
    }
    lastValidRef.current = [];
    if (resetChime) {
      lastChimeRef.current = { sig: '', at: 0 };
    }
    setScannedSlots([]);
    if (hoveredAugIdRef.current !== null) {
      hoveredAugIdRef.current = null;
      setHoveredAugId(null);
      rustBridge.setCardHoverActive(false);
    }
  }, []);

  const processScanResult = useCallback(
    (res) => {
      if (!res || !res.ok) return;
      if (res.detectedHeadliner && onSelectHeadliner && res.detectedHeadliner !== activeHeadliner) {
        onSelectHeadliner(res.detectedHeadliner);
      }
      setPentakillModalActive(Boolean(res.pentakillModal));
      setHackedRerollVisible(Boolean(res.hackedRerollVisible));
      if (res.pentakillModal) {
        return;
      }
      const isForced = Boolean(res.forced);
      if (isForced) {
        // Manual scan (Alt+S / Scan button): ALWAYS drop stale cards first so old cards NEVER mix with new ones!
        lastValidRef.current = [];
        setHoveredAugId(null);
      }

      const currentRanked = rankedAugmentsRef.current || [];
      const matched = [];
      const seenIds = new Set();

      for (const cluster of res.clusters || []) {
        if (cluster.centerXPct < 7 || cluster.centerXPct > 93) continue;
        const m = matchAugmentFromText(
          cluster.text,
          currentRanked,
          cluster.detectedRarity || null
        );
        if (m && m.confidence >= 0.72 && !seenIds.has(m.augment.id)) {
          // Deduplicate any overlapping cluster in the same card column (within 9.5% X)
          const sameColIdx = matched.findIndex(
            (ex) => Math.abs(ex.centerXPct - cluster.centerXPct) < 9.5
          );
          if (sameColIdx >= 0) {
            if (m.confidence > matched[sameColIdx].confidence) {
              seenIds.delete(matched[sameColIdx].augmentId);
              seenIds.add(m.augment.id);
              matched[sameColIdx] = {
                centerXPct: cluster.centerXPct,
                augmentId: m.augment.id,
                confidence: m.confidence
              };
            }
          } else {
            seenIds.add(m.augment.id);
            matched.push({
              centerXPct: cluster.centerXPct,
              augmentId: m.augment.id,
              confidence: m.confidence
            });
          }
        }
      }

      if (matched.length >= 2 && matched.length <= 4) {
        if (clearTimerRef.current) {
          clearTimeout(clearTimerRef.current);
          clearTimerRef.current = null;
        }

        const cleanMatched = matched.map(({ centerXPct, augmentId }) => ({ centerXPct, augmentId }));
        const nextSlots = stabilizeSlotPositions(cleanMatched);
        lastValidRef.current = nextSlots;
        setScannedSlots((prev) => {
          if (
            prev.length === nextSlots.length &&
            prev.every(
              (p, i) =>
                p.augmentId === nextSlots[i].augmentId &&
                Math.abs(p.centerXPct - nextSlots[i].centerXPct) < 0.8
            )
          ) {
            return prev;
          }
          return nextSlots;
        });

        const armWatchdog = () => {
          if (watchdogRef.current) clearTimeout(watchdogRef.current);
          watchdogRef.current = setTimeout(() => {
            if (hoveredAugIdRef.current !== null) {
              armWatchdog();
              return;
            }
            clearDisplayedCards(false);
          }, 2200);
        };
        armWatchdog();

        const sig = nextSlots.map((x) => x.augmentId).sort().join('|');
        const nowMs = Date.now();
        const sameSigRecently =
          sig === lastChimeRef.current.sig && nowMs - lastChimeRef.current.at < 12000;
        if (!sameSigRecently) {
          lastChimeRef.current = { sig, at: nowMs };
          const hasFavorite = nextSlots.some((m) => {
            const a = currentRanked.find((r) => r.id === m.augmentId);
            return a && a.isFavorite;
          });
          const hasMust = nextSlots.some((m) => {
            const a = currentRanked.find((r) => r.id === m.augmentId);
            return a && a.isMustHave;
          });
          if (hasFavorite) {
            playFavoriteFanfare(soundEnabledRef.current, soundVolumeRef.current);
          } else {
            playSoftNotify(soundEnabledRef.current, hasMust, soundVolumeRef.current);
          }
        }
      } else if (isForced) {
        clearDisplayedCards(true);
      } else if (hoveredAugIdRef.current === null) {
        if (!clearTimerRef.current) {
          clearTimerRef.current = setTimeout(() => {
            if (hoveredAugIdRef.current === null) {
              clearDisplayedCards(false);
            }
          }, 140);
        }
      }
    },
    [clearDisplayedCards]
  );

  useEffect(() => {
    if (!overlayStatus?.visible && !overlayStatus?.previewMode) {
      clearDisplayedCards();
    }
  }, [overlayStatus?.visible, overlayStatus?.previewMode, clearDisplayedCards]);

  useEffect(() => {
    rustBridge.notifyOverlayReady();
    const offScan = rustBridge.onCardsScanned(processScanResult);
    const offPicked = rustBridge.onCardAutoPicked(() => {
      clearDisplayedCards(true);
    });
    const offCursorLeft = rustBridge.onCursorLeft(() => {
      scheduleLeaveCardHover(null);
    });
    const offTactical = rustBridge.onHotkeyToggleTactical(() => {
      playSoftTap(soundEnabledRef.current, soundVolumeRef.current);
      setTacticalOpen((v) => !v);
    });
    const offHoverSync = rustBridge.onHoverSyncStatus((st) => {
      if (!st) return;
      setHoverSync({ active: Boolean(st.active), remainingSec: Number(st.remainingSec || 0) });
      if (!st.active) setLastHoverAdded(null);
    });
    const offXpPct = rustBridge.onLiveXpPct((pct) => {
      setLiveXpPct(typeof pct === 'number' ? pct : null);
    });
    const offMinimapRelics = rustBridge.onMinimapRelics((arr) => {
      relicSyncMsRef.current = Date.now();
      setMinimapRelics(Array.isArray(arr) ? arr : []);
    });
    return () => {
      offScan && offScan();
      offPicked && offPicked();
      offCursorLeft && offCursorLeft();
      offTactical && offTactical();
      offHoverSync && offHoverSync();
      offXpPct && offXpPct();
      offMinimapRelics && offMinimapRelics();
      rustBridge.setCardHoverActive(false);
      if (clearTimerRef.current) clearTimeout(clearTimerRef.current);
      if (watchdogRef.current) clearTimeout(watchdogRef.current);
      if (hoverLeaveTimerRef.current) clearTimeout(hoverLeaveTimerRef.current);
      if (hoverAddedTimerRef.current) clearTimeout(hoverAddedTimerRef.current);
    };
  }, [processScanResult, clearDisplayedCards, scheduleLeaveCardHover]);

  const activeSlots = useMemo(() => {
    const byId = Object.fromEntries(rankedAugments.map((a) => [a.id, a]));
    if (scannedSlots.length >= 2) {
      return stabilizeSlotPositions(
        scannedSlots
          .map((s) => ({
            centerXPct: s.centerXPct,
            augment: byId[s.augmentId]
          }))
          .filter((s) => s.augment)
      );
    }
    if (isPreview) {
      // In Preview Mode, force Card #1 as Favorite so user can inspect the golden Favorite VFX live!
      const s0 = rankedAugments[0] ? { ...rankedAugments[0], isFavorite: true } : null;
      const sample = [s0, rankedAugments[6], rankedAugments[28]].filter(Boolean);
      const xs = [30.4, 50.0, 69.2];
      return sample.map((aug, i) => ({
        centerXPct: xs[i],
        augment: aug
      }));
    }
    return [];
  }, [scannedSlots, rankedAugments, isPreview]);

  const bestScore = useMemo(
    () => Math.max(0, ...activeSlots.map((s) => s.augment.score)),
    [activeSlots]
  );

  const comboHuntTargets = useMemo(() => {
    if (activeSlots.length < 2 || !pickedAugmentIds || pickedAugmentIds.length === 0) return [];
    const roundTier = activeSlots[0]?.augment?.tier || null;
    const onScreen = new Set(activeSlots.map((s) => s.augment.id));
    return getComboHuntTargets(pickedAugmentIds, roundTier, rankedAugments).filter(
      (t) => !onScreen.has(t.augment.id)
    );
  }, [activeSlots, pickedAugmentIds, rankedAugments]);

  const syncHitRects = useCallback(() => {
    if (!canvasRef.current) return;
    const vw = window.innerWidth || 1920;
    const vh = window.innerHeight || 1080;
    const nodes = canvasRef.current.querySelectorAll('[data-hit="true"]');
    const rects = [];
    nodes.forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        rects.push({
          x: Math.max(0, (r.left - 8) / vw),
          y: Math.max(0, (r.top - 8) / vh),
          w: Math.min(1, (r.width + 16) / vw),
          h: Math.min(1, (r.height + 16) / vh)
        });
      }
    });
    rustBridge.updateHitRects(rects);
  }, []);

  useLayoutEffect(() => {
    syncHitRects();
    const id = requestAnimationFrame(syncHitRects);
    const t = setTimeout(syncHitRects, 90);
    window.addEventListener('resize', syncHitRects);
    return () => {
      cancelAnimationFrame(id);
      clearTimeout(t);
      window.removeEventListener('resize', syncHitRects);
    };
  }, [
    syncHitRects,
    activeSlots,
    hoveredAugId,
    openMenu,
    drawerTab,
    tacticalOpen,
    hoverSync.active,
    pickedAugObjects.length,
    cfg.hudScale,
    cfg.crestBottomPct,
    cfg.crestCompact,
    cfg.capsulePos,
    cfg.capsuleOffsetX,
    cfg.capsuleOffsetY,
    cfg.capsuleCompact,
    cfg.skillSlotCenterXPct,
    cfg.skillSlotBottomPct,
    cfg.skillSlotScale,
    cfg.skillOverlayStyle,
    isPreview,
    itemSynergyMode
  ]);

  // Flexible Corner Capsule Position with user X/Y offsets so it NEVER covers anything!
  const ox = Number(cfg.capsuleOffsetX || 0);
  const oy = Number(cfg.capsuleOffsetY || 0);
  const capsulePositionStyle = useMemo(() => {
    switch (cfg.capsulePos) {
      case 'top-right':
        return {
          top: `${12 + oy}px`,
          left: 'auto',
          right: `${260 - ox}px`,
          transformOrigin: 'top right',
          transform: `scale(${scale})`
        };
      case 'top-center':
        return {
          top: `${12 + oy}px`,
          left: `calc(50% + ${ox}px)`,
          transformOrigin: 'top center',
          transform: `translateX(-50%) scale(${scale})`
        };
      case 'bottom-left':
        return {
          top: 'auto',
          bottom: `${16 - oy}px`,
          left: `${16 + ox}px`,
          transformOrigin: 'bottom left',
          transform: `scale(${scale})`
        };
      default:
        return {
          top: `${12 + oy}px`,
          left: `${16 + ox}px`,
          transformOrigin: 'top left',
          transform: `scale(${scale})`
        };
    }
  }, [cfg.capsulePos, ox, oy, scale]);

  const popoverPositionStyle = useMemo(() => {
    if (cfg.capsulePos === 'bottom-left') {
      return {
        top: 'auto',
        bottom: `${56 - oy}px`,
        left: `${16 + ox}px`,
        transformOrigin: 'bottom left',
        transform: `scale(${scale})`
      };
    }
    if (cfg.capsulePos === 'top-right') {
      return {
        top: `${52 + oy}px`,
        left: 'auto',
        right: `${260 - ox}px`,
        transformOrigin: 'top right',
        transform: `scale(${scale})`
      };
    }
    if (cfg.capsulePos === 'top-center') {
      return {
        top: `${52 + oy}px`,
        left: `calc(50% + ${ox}px)`,
        transformOrigin: 'top center',
        transform: `translateX(-50%) scale(${scale})`
      };
    }
    return {
      top: `${52 + oy}px`,
      left: `${16 + ox}px`,
      transformOrigin: 'top left',
      transform: `scale(${scale})`
    };
  }, [cfg.capsulePos, ox, oy, scale]);

  const isFourCards = activeSlots.length >= 4;
  const crestWidth = cfg.crestCompact
    ? isFourCards
      ? 'min(13.2vw, 206px)'
      : 'min(14.4vw, 224px)'
    : isFourCards
    ? 'min(14.8vw, 240px)'
    : 'min(16.4vw, 264px)';

  const baseSlotScale = cfg.skillSlotScale ?? 100;
  const nudgeScale = cfg.skillNudgeScale ?? 0;
  const nudgeX = cfg.skillNudgeXPct ?? 0;
  const nudgeY = cfg.skillNudgeYPct ?? 0;
  const effectiveScalePct = Math.max(60, Math.min(165, Math.round(baseSlotScale + nudgeScale)));
  const slotScale = effectiveScalePct / 100;
  const slotCenterX = Number(((cfg.skillSlotCenterXPct ?? 46.3) + nudgeX).toFixed(2));
  const slotBottom = Number(((cfg.skillSlotBottomPct ?? 5.2) + nudgeY).toFixed(2));

  // 4 independent Health Relic timers directly over the ARAM minimap (smooth 1s countdown between Rust ticks)
  const visibleMinimapRelics = useMemo(() => {
    void clockTick;
    if (cfg.showHealthRelicTimer === false) return [];
    if (inGame && minimapRelics.length > 0) {
      const elapsedSec =
        relicSyncMsRef.current > 0
          ? Math.min(4, Math.max(0, Math.floor((Date.now() - relicSyncMsRef.current) / 1000)))
          : 0;
      return minimapRelics
        .map((r) => ({
          ...r,
          remainingSec: Math.max(0, Math.round(Number(r.remainingSec || 0)) - elapsedSec)
        }))
        .filter((r) => r.state !== 'ready' && r.remainingSec > 0);
    }
    if (isPreview) {
      return [
        { id: 'sw_inner', screenXPct: 87.2, screenYPct: 90.4, state: 'cooldown', remainingSec: 78 },
        { id: 'sw_outer', screenXPct: 88.7, screenYPct: 87.6, state: 'cooldown', remainingSec: 42 },
        { id: 'ne_outer', screenXPct: 93.6, screenYPct: 78.7, state: 'cooldown', remainingSec: 9 },
        { id: 'ne_inner', screenXPct: 95.1, screenYPct: 75.8, state: 'pre_spawn', remainingSec: 55 }
      ];
    }
    return [];
  }, [cfg.showHealthRelicTimer, inGame, minimapRelics, isPreview, clockTick]);

  const formatRelicClock = (sec) => {
    const s = Math.max(0, Math.floor(Number(sec || 0)));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return m > 0 ? `${m}:${rem < 10 ? '0' : ''}${rem}` : `${rem}s`;
  };

  // Show green inline badge inside Hover-Sync HUD pill whenever a card gets detected!
  useEffect(() => {
    const curLen = pickedAugObjects.length;
    if (hoverSync.active && curLen > prevPickedCountRef.current) {
      const newest = pickedAugObjects[curLen - 1];
      if (newest) {
        setLastHoverAdded(newest.namePl || newest.name);
        if (hoverAddedTimerRef.current) clearTimeout(hoverAddedTimerRef.current);
        hoverAddedTimerRef.current = setTimeout(() => setLastHoverAdded(null), 2600);
      }
    }
    prevPickedCountRef.current = curLen;
  }, [pickedAugObjects, hoverSync.active]);

  return (
    <div
      ref={canvasRef}
      className={`hud-canvas ${fxEnabled ? `fx-enabled fx-${fxLevel}` : ''}`}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onMouseDown={(e) => {
        if (e.button === 2) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      {/* HOVER-SYNC MID-GAME CARD CAPTURE BANNER (Alt+A) — 100% click-through except Stop button! */}
      {hoverSync.active && (
        <div className="hud-hover-sync-banner">
          <div className="hud-hover-sync-pill">
            <Target size={13} style={{ color: 'var(--cyan)', flexShrink: 0 }} />
            <span className="hud-hover-sync-title">
              Najedź myszką na swoje karty obok portretu lub na TAB
            </span>
            <span className="hud-hover-sync-count">
              {pickedAugObjects.length}/4 · {hoverSync.remainingSec}s
            </span>
            {lastHoverAdded && (
              <span className="hud-hover-sync-added">
                <Check size={11} /> {lastHoverAdded}
              </span>
            )}
            <button
              type="button"
              className="hud-btn"
              data-hit="true"
              style={{
                height: 22,
                padding: '0 8px',
                fontSize: 10.5,
                background: 'rgba(255,255,255,0.1)',
                color: '#fafafa',
                pointerEvents: 'auto'
              }}
              onClick={() => rustBridge.setHoverSyncMode(false, 0)}
            >
              Gotowe (Alt+A)
            </button>
          </div>
        </div>
      )}

      {/* INTERACTIVE PREVIEW CALIBRATION TOOLBAR (ONLY IN PREVIEW MODE!) */}
      {isPreview && (
        <div className="hud-calib-bar" data-hit="true">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#fde68a', fontWeight: 700, fontSize: 11.5 }}>
            <Move size={13} />
            <span>Tryb Edycji HUD — przeciągnij pasek lub ramkę QWER myszką!</span>
          </div>

          <div className="hud-divider" />

          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ fontSize: 10.5, color: '#a1a1aa' }}>QWER:</span>
            {[
              ['slot_border', 'Obramówka'],
              ['arrow_glow', 'Strzałka'],
              ['bar', 'Pasek']
            ].map(([val, lbl]) => (
              <button
                key={val}
                type="button"
                className={`hud-btn ${skillOverlayStyle === val ? 'active' : ''}`}
                style={{ height: 22, fontSize: 10.5 }}
                onClick={() => commitHudPatch({ skillOverlayStyle: val })}
              >
                {lbl}
              </button>
            ))}
            {skillOverlayStyle !== 'bar' && (
              <>
                <button
                  type="button"
                  className="hud-btn"
                  style={{ height: 22, padding: '0 5px' }}
                  title="Przesuń w lewo (-0.1%)"
                  onClick={() =>
                    commitHudPatch({ skillNudgeXPct: Number((nudgeX - 0.1).toFixed(2)) })
                  }
                >
                  ←
                </button>
                <button
                  type="button"
                  className="hud-btn"
                  style={{ height: 22, padding: '0 5px' }}
                  title="Przesuń w prawo (+0.1%)"
                  onClick={() =>
                    commitHudPatch({ skillNudgeXPct: Number((nudgeX + 0.1).toFixed(2)) })
                  }
                >
                  →
                </button>
                <button
                  type="button"
                  className="hud-btn"
                  style={{ height: 22, padding: '0 5px' }}
                  title="Przesuń w górę (+0.1%)"
                  onClick={() =>
                    commitHudPatch({ skillNudgeYPct: Number((nudgeY + 0.1).toFixed(2)) })
                  }
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="hud-btn"
                  style={{ height: 22, padding: '0 5px' }}
                  title="Przesuń w dół (-0.1%)"
                  onClick={() =>
                    commitHudPatch({ skillNudgeYPct: Number((nudgeY - 0.1).toFixed(2)) })
                  }
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="hud-btn"
                  style={{ height: 22, padding: '0 6px' }}
                  title="Zmniejsz ramkę (-1%)"
                  onClick={() =>
                    commitHudPatch({
                      skillNudgeScale: Math.max(-35, nudgeScale - 1)
                    })
                  }
                >
                  −
                </button>
                <span style={{ fontSize: 10.5, color: '#fafafa', minWidth: 34, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>
                  {effectiveScalePct}%
                </span>
                <button
                  type="button"
                  className="hud-btn"
                  style={{ height: 22, padding: '0 6px' }}
                  title="Powiększ ramkę (+1%)"
                  onClick={() =>
                    commitHudPatch({
                      skillNudgeScale: Math.min(45, nudgeScale + 1)
                    })
                  }
                >
                  +
                </button>
              </>
            )}
          </div>

          <div className="hud-divider" />

          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ fontSize: 10.5, color: '#a1a1aa' }}>★ VFX:</span>
            {[
              ['gold_crown', 'Złoto'],
              ['prismatic_crystal', 'Kryształ'],
              ['minimal_glow', 'Subtelny']
            ].map(([val, lbl]) => (
              <button
                key={val}
                type="button"
                className={`hud-btn ${favVfxStyle === val ? 'active' : ''}`}
                style={{ height: 22, fontSize: 10.5 }}
                onClick={() => commitHudPatch({ favoriteVfxStyle: val })}
              >
                {lbl}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="hud-btn"
            style={{ background: '#ffffff', color: '#111113', fontWeight: 800, height: 24 }}
            onClick={() => rustBridge.setPreviewMode(false)}
          >
            <Check size={12} /> Zapisz i Zamknij
          </button>
        </div>
      )}

      {/* 1. CUSTOMIZABLE CORNER CAPSULE (DRAGGABLE IN PREVIEW MODE!) */}
      {cfg.capsulePos !== 'hidden' && (
        <div
          className={`hud-capsule ${cfg.capsuleCompact ? 'mini' : ''} ${isPreview ? 'draggable-hud' : ''}`}
          data-hit="true"
          onMouseDown={(e) => {
            if (!isPreview || e.button !== 0 || e.target.closest('button')) return;
            e.preventDefault();
            dragRef.current = {
              target: 'capsule',
              startX: e.clientX,
              startY: e.clientY,
              origOx: Number(cfg.capsuleOffsetX || 0),
              origOy: Number(cfg.capsuleOffsetY || 0),
              latestPatch: null
            };
          }}
          style={{
            ...capsulePositionStyle,
            background: `rgba(17, 17, 19, ${Math.max(0.82, (cfg.crestOpacity || 94) / 100)})`
          }}
        >
          {isPreview && (
            <span
              title="Złap i przeciągnij pasek w dowolne miejsce"
              style={{ display: 'inline-flex', color: '#fde68a', cursor: 'grab', paddingLeft: 2 }}
            >
              <Move size={12} />
            </span>
          )}
          <img src={champion.icon} alt={champion.name} className="hud-champ-icon" />

          <button
            className={`hud-btn ${openMenu === 'build' ? 'active' : ''}`}
            onClick={() => {
              playSoftTap(cfg.soundEffects, cfg.soundVolume);
              setOpenMenu(openMenu === 'build' ? null : 'build');
            }}
            title={`${champion.name} · ${selectedBuild.name} (Alt+B)`}
          >
            {!cfg.capsuleCompact && cfg.capsulePos !== 'bottom-left' && (
              <>
                <span style={{ color: '#fafafa', fontWeight: 700 }}>{champion.name}</span>
                <span style={{ color: '#52525b' }}>·</span>
              </>
            )}
            <span style={{ color: '#fafafa', fontWeight: 600 }}>{selectedBuild.name}</span>
            <ChevronDown size={11} />
          </button>

          {!cfg.capsuleCompact && pickedAugObjects.length > 0 && (
            <>
              <div className="hud-divider" />
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                {pickedAugObjects.map((p) => (
                  <div
                    key={p.id}
                    className={`hud-picked-chip rarity-${p.tier}`}
                    onClick={() => {
                      try {
                        playSoftTap(cfg.soundEffects, cfg.soundVolume);
                        if (typeof onTogglePick === 'function') onTogglePick(p.id);
                      } catch (err) {
                        console.error('[ChaosHub] overlay chip click error', err);
                      }
                    }}
                    title={`W meczu: ${p.namePl || p.name} (kliknij, aby usunąć)`}
                  >
                    {p.icon && (
                      <img
                        src={p.icon}
                        alt=""
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          {!cfg.capsuleCompact && cfg.showLevelProgressHud !== false && levelProgress && levelProgress.nextLevel && (
            <>
              <div className="hud-divider" />
              <div
                className={`hud-xp-pill ${
                  levelProgress.waitForMilestone
                    ? 'wait-card'
                    : levelProgress.isApproachingMilestone
                    ? 'near-card'
                    : ''
                }`}
                title={`${
                  levelProgress.isExactPixel ? 'Dokładny pasek XP z gry' : 'Szacowany postęp'
                } do Poz. ${levelProgress.nextLevel}: ${levelProgress.isExactPixel ? '' : '~'}${levelProgress.pct}%${
                  levelProgress.isApproachingMilestone ? ' — na tym poziomie dostajesz nową kartę!' : ''
                }`}
              >
                <div className="hud-xp-text">
                  <span>
                    {levelProgress.isExactPixel ? '' : '~'}
                    {levelProgress.pct}% do Poz. {levelProgress.nextLevel}
                  </span>
                </div>
                <div className="hud-xp-bar">
                  <div className="hud-xp-fill" style={{ width: `${levelProgress.pct}%` }} />
                </div>
              </div>
            </>
          )}

          {!cfg.capsuleCompact && cfg.showBuyInHud !== false && inGame && nextBuy && nextBuy.nextItem && (
            <>
              <div className="hud-divider" />
              <button
                className={`hud-btn hud-next-buy-btn ${nextBuy.canAffordNow ? 'buy-ready' : ''}`}
                onClick={() => {
                  playSoftTap(cfg.soundEffects, cfg.soundVolume);
                  setDrawerTab('items');
                  setOpenMenu(openMenu === 'drawer' && drawerTab === 'items' ? null : 'drawer');
                }}
                title={`${nextBuy.nextItem.namePl || nextBuy.nextItem.name} (${nextBuy.nextItem.gold || 0}g)`}
              >
                <span className="hud-gold-now">{nextBuy.gold}g</span>
                <img
                  src={nextBuy.nextItem.icon}
                  alt=""
                  style={{ width: 18, height: 18, borderRadius: 5 }}
                />
                <span
                  style={{
                    color: nextBuy.canAffordNow ? '#6ee7b7' : '#fca5a5',
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums'
                  }}
                >
                  {nextBuy.canAffordNow ? 'Kup teraz ✓' : `brakuje ${nextBuy.goldMissing}g`}
                </span>
              </button>
            </>
          )}

          <div className="hud-divider" />

          <button
            className={`hud-btn ${openMenu === 'drawer' ? 'active' : ''}`}
            onClick={() => {
              playSoftTap(cfg.soundEffects, cfg.soundVolume);
              setOpenMenu(openMenu === 'drawer' ? null : 'drawer');
            }}
            title="Kontry i Build"
          >
            <span>{counters.length > 0 ? `Kontry (${counters.length})` : 'Build'}</span>
          </button>

          {!cfg.capsuleCompact && (
            <button
              className={`hud-btn ${tacticalOpen ? 'active' : ''}`}
              style={{ padding: '0 6px' }}
              onClick={() => {
                playSoftTap(cfg.soundEffects, cfg.soundVolume);
                setTacticalOpen((v) => !v);
              }}
              title="Szybka tabela słabości wrogów (Alt+T)"
            >
              <Swords size={12} />
            </button>
          )}

          {!cfg.capsuleCompact && (
            <button
              className={`hud-btn ${hoverSync.active ? 'active' : ''}`}
              style={{ padding: '0 5px' }}
              onClick={() => {
                playSoftTap(cfg.soundEffects, cfg.soundVolume);
                rustBridge.setHoverSyncMode(!hoverSync.active, 15);
              }}
              title="Wczytaj posiadane karty (najedź kursorem na swoje ikonki · Alt+A)"
            >
              <Target size={11.5} />
            </button>
          )}

          {!cfg.capsuleCompact && (
            <button
              className="hud-btn"
              style={{ padding: '0 5px' }}
              onClick={() => {
                clearDisplayedCards();
                rustBridge.scanScreenCards();
              }}
              title="Odśwież skan kart na ekranie (Lewy Alt+S)"
            >
              <ScanLine size={11.5} />
            </button>
          )}

          {isPreview && (
            <button
              className="hud-btn"
              style={{ background: 'rgba(239, 68, 68, 0.18)', color: '#fca5a5' }}
              onClick={() => rustBridge.setPreviewMode(false)}
            >
              <X size={11} /> Zamknij
            </button>
          )}
        </div>
      )}

      {/* BUILD SWITCHER POPOVER */}
      {openMenu === 'build' && cfg.capsulePos !== 'hidden' && (
        <div
          className="hud-popover"
          data-hit="true"
          style={{ ...popoverPositionStyle, width: 260, padding: 8, gap: 3 }}
        >
          <div style={{ fontSize: 11, fontWeight: 600, color: '#71717a', padding: '2px 8px 4px' }}>
            Buildy — {champion.name} (Alt+B)
          </div>
          {preferredBuilds.map((b, i) => {
            const active = b.id === selectedBuild.id;
            return (
              <button
                key={b.id}
                onClick={() => {
                  playSoftTap(cfg.soundEffects, cfg.soundVolume);
                  onSelectBuild && onSelectBuild(b.id);
                  setOpenMenu(null);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                  padding: '7px 9px',
                  borderRadius: 7,
                  border: active ? '1px solid var(--cyan)' : '1px solid transparent',
                  background: active ? 'var(--cyan)' : 'transparent',
                  color: active ? '#111113' : '#d4d4d8',
                  fontSize: 12,
                  fontWeight: active ? 700 : 500,
                  cursor: 'pointer',
                  textAlign: 'left'
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {i + 1}. {b.name}
                </span>
                <span style={{ fontSize: 10.5, opacity: 0.7 }}>{b.badge}</span>
              </button>
            );
          })}
          {otherBuilds.map((b) => (
            <button
              key={b.id}
              onClick={() => {
                playSoftTap(cfg.soundEffects, cfg.soundVolume);
                onSelectBuild && onSelectBuild(b.id);
                setOpenMenu(null);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '6px 9px',
                borderRadius: 7,
                border: '1px solid transparent',
                background: b.id === selectedBuild.id ? 'var(--cyan-soft)' : 'transparent',
                color: '#a1a1aa',
                fontSize: 11.5,
                cursor: 'pointer',
                textAlign: 'left'
              }}
            >
              <span>{b.name}</span>
              <span style={{ fontSize: 10, color: '#71717a' }}>{b.badge}</span>
            </button>
          ))}
        </div>
      )}

      {/* COUNTERS & ITEMS POPOVER */}
      {openMenu === 'drawer' && cfg.capsulePos !== 'hidden' && (
        <div className="hud-popover" data-hit="true" style={popoverPositionStyle}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <div style={{ display: 'flex', gap: 5 }}>
              <button
                className={`hud-btn ${drawerTab === 'counters' ? 'active' : ''}`}
                onClick={() => setDrawerTab('counters')}
              >
                Kontry ({counters.length})
              </button>
              <button
                className={`hud-btn ${drawerTab === 'items' ? 'active' : ''}`}
                onClick={() => setDrawerTab('items')}
              >
                Build
              </button>
            </div>
            <button className="hud-btn" style={{ padding: '0 6px' }} onClick={() => setOpenMenu(null)}>
              <X size={12} />
            </button>
          </div>

          {drawerTab === 'counters' ? (
            counters.length === 0 ? (
              <div style={{ fontSize: 12, color: '#a1a1aa', padding: '6px 2px' }}>
                Brak krytycznych kontr dla obecnego składu wroga.
              </div>
            ) : (
              counters.map((c) => (
                <div
                  key={c.id}
                  style={{
                    background: '#18181b',
                    border: c.liveDetected
                      ? '1px solid rgba(248, 113, 113, 0.35)'
                      : '1px solid rgba(255,255,255,0.08)',
                    borderRadius: 8,
                    padding: '8px 10px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: '#fafafa' }}>{c.title}</span>
                    <div style={{ display: 'flex', gap: 3 }}>
                      {c.enemies.map((e) => (
                        <img
                          key={e.id}
                          src={e.icon}
                          alt={e.name}
                          title={e.name}
                          style={{ width: 18, height: 18, borderRadius: 4 }}
                        />
                      ))}
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                    {c.items.slice(0, 3).map((it) => {
                      const disp = cfg.languageMode === 'en_only' ? it.name : it.namePl || it.name;
                      const owned = ownedItemSet.has(String(it.id));
                      return (
                        <div
                          key={it.key}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 5,
                            background: owned ? 'rgba(52, 211, 153, 0.14)' : '#111113',
                            border: owned
                              ? '1px solid rgba(52, 211, 153, 0.4)'
                              : '1px solid rgba(255,255,255,0.08)',
                            borderRadius: 6,
                            padding: '3px 7px 3px 3px'
                          }}
                        >
                          <img src={it.icon} alt={disp} style={{ width: 19, height: 19, borderRadius: 4 }} />
                          <span style={{ fontSize: 11, fontWeight: 500, color: owned ? '#6ee7b7' : '#e4e4e7' }}>
                            {disp}
                          </span>
                          {owned && <Check size={10} color="#34d399" />}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            )
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {inGame && nextBuy && (
                <div
                  style={{
                    background: '#18181b',
                    border: nextBuy.canAffordNow
                      ? '1px solid rgba(52, 211, 153, 0.45)'
                      : '1px solid rgba(255,255,255,0.09)',
                    borderRadius: 8,
                    padding: '7px 9px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 5
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: '#fbbf24', fontWeight: 700 }}>
                      <Coins size={12} /> {nextBuy.gold}g
                    </span>
                    <span style={{ color: '#a1a1aa' }}>
                      {milestone.hasUnclaimedCard
                        ? 'Masz kartę do wyboru!'
                        : milestone.nextAugLevel
                        ? `Karta na Poz. ${milestone.nextAugLevel}`
                        : `Karty: ${pickedAugObjects.length}/4`}
                    </span>
                  </div>
                  {nextBuy.nextItem && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                      <img
                        src={nextBuy.nextItem.icon}
                        alt=""
                        style={{ width: 20, height: 20, borderRadius: 4 }}
                      />
                      <span style={{ fontSize: 11.5, fontWeight: 600, color: nextBuy.canAffordNow ? '#34d399' : '#fafafa' }}>
                        {nextBuy.canAffordNow
                          ? `Kup teraz: ${cfg.languageMode === 'en_only' ? nextBuy.nextItem.name : nextBuy.nextItem.namePl || nextBuy.nextItem.name}`
                          : `Następny: ${cfg.languageMode === 'en_only' ? nextBuy.nextItem.name : nextBuy.nextItem.namePl || nextBuy.nextItem.name} (-${nextBuy.goldMissing}g)`}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {adaptedItems.length > 0 && (
                <div
                  style={{
                    background: 'rgba(251, 191, 36, 0.08)',
                    border: '1px solid rgba(251, 191, 36, 0.34)',
                    borderRadius: 8,
                    padding: '6px 8px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 5
                  }}
                >
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: '#fde68a', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Sparkles size={11} /> Pod Twoje karty ({adaptedItems.length})
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                    {adaptedItems.slice(0, 4).map((rec) => {
                      const it = rec.item;
                      const disp = cfg.languageMode === 'en_only' ? it.name : it.namePl || it.name;
                      const owned = ownedItemSet.has(String(it.id));
                      return (
                        <div
                          key={it.key}
                          title={`${rec.augmentName}: ${rec.reason}`}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 5,
                            background: owned ? 'rgba(52, 211, 153, 0.14)' : '#141418',
                            border: owned
                              ? '1px solid rgba(52, 211, 153, 0.42)'
                              : '1px solid rgba(251, 191, 36, 0.34)',
                            borderRadius: 6,
                            padding: '3px 7px 3px 3px'
                          }}
                        >
                          <img src={it.icon} alt={disp} style={{ width: 19, height: 19, borderRadius: 4 }} />
                          <span style={{ fontSize: 11, fontWeight: 600, color: owned ? '#6ee7b7' : '#fef08a' }}>
                            {disp}
                          </span>
                          {owned && <Check size={10} color="#34d399" />}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {[
                ['Główne (Core)', selectedBuild.core],
                ['Buty', selectedBuild.boots],
                ['Sytuacyjne', selectedBuild.situational]
              ].map(([label, keys]) => (
                <div key={label}>
                  <div style={{ fontSize: 10.5, fontWeight: 600, color: '#71717a', marginBottom: 4 }}>
                    {label}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                    {(keys || [])
                      .map((k) => getItem(k))
                      .filter(Boolean)
                      .map((it) => {
                        const disp = cfg.languageMode === 'en_only' ? it.name : it.namePl || it.name;
                        const owned = ownedItemSet.has(String(it.id));
                        return (
                          <div
                            key={it.key}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 5,
                              background: owned ? 'rgba(52, 211, 153, 0.14)' : '#1c1c21',
                              border: owned
                                ? '1px solid rgba(52, 211, 153, 0.38)'
                                : '1px solid rgba(255,255,255,0.08)',
                              borderRadius: 6,
                              padding: '3px 7px 3px 3px'
                            }}
                          >
                            <img src={it.icon} alt={disp} style={{ width: 19, height: 19, borderRadius: 4 }} />
                            <span style={{ fontSize: 11, color: owned ? '#6ee7b7' : '#fafafa' }}>{disp}</span>
                            {owned && <Check size={10} color="#34d399" />}
                          </div>
                        );
                      })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 1a. CLICK-THROUGH LIVE POWER-SPIKE ALERT & ENEMY WIPE ADVANTAGE PILLS (NEVER COVER CARDS!) */}
      {activeSlots.length < 2 && !tacticalOpen && (activeSpikeAlert || wipeAdvantage) && (
        <div
          className="hud-live-alerts-stack"
          style={popoverPositionStyle}
        >
          {wipeAdvantage && (
            <div className={`hud-wipe-pill ${wipeAdvantage.isAce ? 'ace' : ''}`}>
              <Swords size={12} />
              <span>
                {wipeAdvantage.isAce
                  ? `ACE! (${wipeAdvantage.aliveAllies}v0)`
                  : `Przewaga ${wipeAdvantage.aliveAllies}v${wipeAdvantage.aliveEnemies}`}
                {wipeAdvantage.minRespawnSec > 0
                  ? ` · Wróg wraca za ${wipeAdvantage.minRespawnSec}s`
                  : ' · Pushuj wieżę!'}
              </span>
            </div>
          )}

          {activeSpikeAlert && (
            <div className="hud-spike-pill">
              {activeSpikeAlert.champIcon ? (
                <img src={activeSpikeAlert.champIcon} alt="" className="hud-spike-ico" />
              ) : (
                <AlertTriangle size={14} color="#fbbf24" />
              )}
              <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: '#fef08a' }}>
                  ⚠ {activeSpikeAlert.message}
                </span>
                <span style={{ fontSize: 10.5, color: '#e4e4e7' }}>{activeSpikeAlert.sub}</span>
              </div>
              {activeSpikeAlert.counterItem && (
                <img
                  src={activeSpikeAlert.counterItem.icon}
                  alt=""
                  className="hud-spike-ico"
                  style={{ borderColor: 'rgba(52, 211, 153, 0.6)' }}
                />
              )}
            </div>
          )}
        </div>
      )}

      {/* 1b. QUICK TACTICAL ENEMY WEAKNESS OVERLAY (ALT+T — NEVER BLOCKS AUGMENT CARDS!) */}
      {tacticalOpen && activeSlots.length < 2 && (
        <div
          className="hud-tactical-panel"
          data-hit="true"
          style={{
            transform: `translateX(-50%) scale(${scale})`,
            transformOrigin: 'top center'
          }}
        >
          <div className="hud-tactical-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Swords size={14} color="#f87171" />
              <span style={{ fontSize: 13, fontWeight: 800, color: '#fafafa' }}>
                Taktyka — Słabości Przeciwników
              </span>
              <span className="hud-tactical-kbd">Alt+T</span>
              <span style={{ fontSize: 11, color: '#a1a1aa' }}>
                Twój build: <strong style={{ color: '#e4e4e7' }}>{selectedBuild.name}</strong>
              </span>
            </div>
            <button
              type="button"
              className="hud-btn"
              style={{ padding: '0 7px', height: 24 }}
              onClick={() => setTacticalOpen(false)}
            >
              <X size={12} /> Zamknij
            </button>
          </div>

          <div className="hud-tactical-rows">
            {tacticalEnemies.length === 0 ? (
              <div style={{ fontSize: 12, color: '#a1a1aa', padding: '12px 4px', textAlign: 'center' }}>
                Brak wykrytych przeciwników (wejdź do meczu lub wybierz wrogów w zakładce Kontry).
              </div>
            ) : (
              tacticalEnemies.slice(0, 5).map((p, idx) => {
                const ch = findChampionByName(p.championName) || getChampionById(p.championName);
                const weak = ch ? getEnemyWeaknessProfile(ch, p.items || [], selectedBuild) : null;
                return (
                  <div key={`${p.championName}-${idx}`} className="hud-tactical-row">
                    <div className="hud-tac-champ">
                      <div style={{ position: 'relative', flexShrink: 0 }}>
                        {ch && (
                          <img
                            src={ch.icon}
                            alt=""
                            style={{
                              width: 32,
                              height: 32,
                              borderRadius: 7,
                              opacity: p.isDead ? 0.45 : 1
                            }}
                          />
                        )}
                        <span className="roster-lv-badge">{p.level || 1}</span>
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 700, color: '#fafafa', display: 'flex', alignItems: 'center', gap: 5 }}>
                          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {ch ? ch.name : p.championName}
                          </span>
                          {weak?.aramkit && (
                            <span className="roster-ak-tag">{weak.aramkit.tier}</span>
                          )}
                          {p.isDead && <Skull size={11} color="#f87171" />}
                        </div>
                        <div style={{ fontSize: 10.5, color: '#a1a1aa', fontVariantNumeric: 'tabular-nums' }}>
                          {inGame ? `${p.kills}/${p.deaths}/${p.assists}` : 'Podgląd'}
                        </div>
                      </div>
                    </div>

                    <div className="hud-tac-weaknesses">
                      {weak && weak.weaknesses.length > 0 ? (
                        weak.weaknesses.slice(0, 3).map((w, wi) => (
                          <span
                            key={wi}
                            className={`weakness-pill tone-${w.tone}`}
                            title={w.detail}
                          >
                            {w.tag}
                          </span>
                        ))
                      ) : (
                        <span style={{ fontSize: 11, color: '#71717a' }}>Standardowy profil</span>
                      )}
                    </div>

                    <div className="hud-tac-items">
                      {(p.items || [])
                        .filter((id) => id > 0 && id !== 2052 && id !== 220013)
                        .slice(0, 6)
                        .map((iid, i2) => (
                          <img
                            key={`${iid}-${i2}`}
                            src={overlayItemIcon(iid)}
                            alt=""
                            className="hud-tac-item-ico"
                          />
                        ))}
                    </div>

                    <div className="hud-tac-counters">
                      {weak && weak.counterItems.length > 0 ? (
                        weak.counterItems.slice(0, 2).map((it) => {
                          const disp = cfg.languageMode === 'en_only' ? it.name : it.namePl || it.name;
                          const owned = ownedItemSet.has(String(it.id));
                          return (
                            <div
                              key={it.key}
                              className={`hud-tac-counter-chip ${owned ? 'owned' : ''}`}
                              title={`Kontra na ${ch ? ch.name : p.championName}: ${disp}`}
                            >
                              <img src={it.icon} alt="" />
                              <span>{disp}</span>
                              {owned && <Check size={10} color="#34d399" />}
                            </div>
                          );
                        })
                      ) : (
                        <span style={{ fontSize: 10.5, color: '#52525b' }}>—</span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* 2a-bis. PENTAKILL HEADLINER MODAL RECOMMENDATION (HEAVY Q / POWER W / THRASH E / DOOM R) */}
      {pentakillModalActive && champion && (() => {
        const pentaRecs = evaluatePentakillChoice(champion, liveAbilities?.level || 3);
        const top = pentaRecs[0];
        if (!top) return null;
        return (
          <div
            style={{
              position: 'fixed',
              left: '50%',
              top: '23%',
              transform: 'translateX(-50%)',
              zIndex: 45,
              pointerEvents: 'none',
              background: 'rgba(12, 14, 22, 0.92)',
              border: '1px solid rgba(244, 63, 94, 0.65)',
              borderRadius: 12,
              padding: '8px 14px',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              boxShadow: '0 8px 24px rgba(0,0,0,0.55)'
            }}
          >
            <span style={{ fontSize: 11, fontWeight: 800, color: '#fda4af', letterSpacing: 0.4 }}>
              PENTAKILL #{1}: {top.name} ({top.slot})
            </span>
            <span style={{ fontSize: 11, color: '#e4e4e7' }}>{top.reason}</span>
          </div>
        );
      })()}

      {/* 2a. COMBO-HUNT REROLL HINT BAR WHEN HOLDING 1/2 OF A COMBO! */}
      {activeSlots.length >= 2 && comboHuntTargets.length > 0 && (
        <div
          className="hud-combo-hunt-bar"
          style={{
            bottom: `${Math.min(95, (cfg.crestBottomPct || 82.6) + 9.2)}%`,
            transform: `translateX(-50%) scale(${scale})`,
            transformOrigin: 'bottom center'
          }}
        >
          <Target size={12} color="#34d399" />
          <span style={{ fontWeight: 700, color: '#6ee7b7' }}>Polujesz na Combo (Reroll):</span>
          {comboHuntTargets.map((t) => (
            <span key={t.augment.id} className="hud-combo-hunt-chip">
              {t.augment.icon && <img src={t.augment.icon} alt="" />}
              {cfg.languageMode === 'en_only' ? t.augment.name : t.augment.namePl || t.augment.name}
            </span>
          ))}
        </div>
      )}

      {/* 2. FLOATING CRESTS ABOVE CARDS + RADIANT GOLDEN FAVORITE CARD VFX */}
      {activeSlots.map((slot, slotIdx) => {
        const aug = slot.augment;
        const isBest = activeSlots.length >= 2 && aug.score === bestScore;
        const hasPrevCardSynergy = aug.activeSynergies && aug.activeSynergies.length > 0;
        const synItems = aug.resolvedSynergyItems || [];
        const isHovered = hoveredAugId === aug.id;
        const showItemsNow =
          synItems.length > 0 &&
          (itemSynergyMode === 'always' || (itemSynergyMode === 'hover' && isHovered));
        const showNotesNow = Boolean(cfg.showNotesInHud && aug.notes && isHovered);
        const favVfxActive = Boolean(aug.isFavorite && cfg.showFavoriteVfx !== false);
        const showLaserBorder = Boolean(!favVfxActive && (isBest || aug.isMustHave || hasPrevCardSynergy));

        const dispName = cfg.languageMode === 'en_only' ? aug.name : aug.namePl || aug.name;
        const fullDescText =
          cfg.languageMode === 'en_only'
            ? aug.description
            : aug.descPl || aug.description || '';
        const alpha = Math.max(0.75, (cfg.crestOpacity || 94) / 100);
        const tierCssKey = aug.dynamicTier === 'S+' || aug.dynamicTier === 'MUST HAVE' ? 'splus' : aug.dynamicTier;
        const isSuperTier = aug.dynamicTier === 'S+' || aug.dynamicTier === 'MUST HAVE' || aug.isFavorite || (aug.dynamicTier === 'S' && isBest);
        const tierVfxClass = isSuperTier
          ? 'tier-vfx-must'
          : aug.dynamicTier === 'S'
          ? 'tier-vfx-s'
          : aug.dynamicTier === 'A'
          ? 'tier-vfx-a'
          : 'tier-vfx-low';

        return (
          <React.Fragment key={aug.id}>
            {/* PURE GPU FAVORITE CARD HALO (3 STYLES: GOLD CROWN / PRISMATIC CRYSTAL / MINIMAL GLOW) */}
            {favVfxActive && (
              <div
                className={`fav-card-halo vfx-${favVfxStyle}`}
                style={{
                  left: `${slot.centerXPct.toFixed(2)}%`,
                  width: isFourCards ? 'min(16.2vw, 270px)' : 'min(18.0vw, 316px)'
                }}
              >
                {favVfxStyle !== 'minimal_glow' && (
                  <>
                    <span className="fav-spark s1">{favVfxStyle === 'prismatic_crystal' ? '◆' : '★'}</span>
                    <span className="fav-spark s2">✦</span>
                    <span className="fav-spark s3">{favVfxStyle === 'prismatic_crystal' ? '◈' : '★'}</span>
                    <span className="fav-spark s4">✦</span>
                    <span className="fav-spark s5">{favVfxStyle === 'prismatic_crystal' ? '◆' : '★'}</span>
                  </>
                )}
              </div>
            )}

            <div
              className={[
                'card-crest',
                'crest-stagger-in',
                tierVfxClass,
                `rarity-accent-${aug.tier || 'Silver'}`,
                cfg.crestCompact ? 'compact-crest' : '',
                aug.isFavorite ? 'favorite' : isBest ? 'best' : '',
                favVfxActive ? `fav-vfx-wow vfx-${favVfxStyle}` : '',
                showLaserBorder ? `laser-crest rarity-${aug.tier}` : '',
                aug.isMustHave ? 'must-vfx' : '',
                hasPrevCardSynergy ? 'combo-vfx' : '',
                isHovered ? 'expanded' : ''
              ]
                .filter(Boolean)
                .join(' ')}
              data-hit="true"
              onMouseEnter={() => enterCardHover(aug.id)}
              onMouseLeave={() => scheduleLeaveCardHover(aug.id)}
              style={{
                '--stagger-delay': `${slotIdx * 48}ms`,
                '--crest-scale': scale,
                left: `${Math.max(12.5, Math.min(87.5, slot.centerXPct)).toFixed(2)}%`,
                bottom: `${Math.min(86.5, cfg.crestBottomPct || 82.6)}%`,
                width: crestWidth,
                zIndex: isHovered ? 65 : aug.isFavorite ? 45 : isBest ? 35 : 30,
                transform: `translateX(-50%) scale(${scale})`,
                transformOrigin: 'bottom center',
                backgroundColor: `rgba(19, 22, 29, ${alpha})`
              }}
            >
              {/* GPU-COMPOSITED TIER SHIMMER & SPARKS STRICTLY FOR S+ / MUST / FAVORITE CARDS */}
              {fxEnabled && tierVfxClass === 'tier-vfx-must' && (
                <div className="crest-tier-fx-layer" aria-hidden="true">
                  <span className="crest-shimmer-beam" />
                  <span className="crest-must-spark sp-a">✦</span>
                  <span className="crest-must-spark sp-b">✦</span>
                </div>
              )}
              {favVfxActive && favVfxStyle !== 'minimal_glow' && (
                <div className={`fav-shimmer-banner vfx-${favVfxStyle}`}>
                  <Star size={10} fill="#111113" color="#111113" />
                  <span>TWOJA ULUBIONA KARTA!</span>
                  <Star size={10} fill="#111113" color="#111113" />
                </div>
              )}

              {!favVfxActive && hasPrevCardSynergy && aug.activeSynergies?.[0] && (
                <div className="combo-complete-banner">
                  <Sparkles size={10} />
                  <span>
                    DOMYKA COMBO ·{' '}
                    {typeof aug.activeSynergies[0] === 'string'
                      ? aug.activeSynergies[0]
                      : aug.activeSynergies[0]?.label || aug.activeSynergies[0]?.name || 'Synergia'}
                  </span>
                </div>
              )}

              <div className="crest-inner">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 7 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, flex: 1 }}>
                    {aug.icon && (
                      <img
                        src={aug.icon}
                        alt=""
                        className="crest-aug-ico"
                      />
                    )}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                        <span className={`tier-badge tier-${tierCssKey}`} style={{ flexShrink: 0 }}>
                          {aug.dynamicTier === 'MUST HAVE' || aug.dynamicTier === 'S+'
                            ? isBest
                              ? '★ S+ · WYBIERZ'
                              : 'S+'
                            : aug.dynamicTier}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: 12.5,
                          fontWeight: 700,
                          color: '#f2f3f5',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          marginTop: 2
                        }}
                      >
                        {dispName}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                    {(() => {
                      const verdict = getRerollVerdict(aug, activeSlots, rankedAugments, {
                        headlinerId: activeHeadliner,
                        hackedRerollAvailable: hackedRerollVisible || activeHeadliner === 'command_line',
                        pickedAugmentIds
                      });
                      if (!verdict) return null;
                      if (verdict.tone === 'fav') {
                        return <span className="crest-tag fav">{verdict.label}</span>;
                      }
                      if (verdict.tone === 'hacked') {
                        return (
                          <span
                            className="crest-tag"
                            title={verdict.tip || ''}
                            style={{
                              background: 'rgba(6, 182, 212, 0.22)',
                              border: '1px solid rgba(34, 211, 238, 0.65)',
                              color: '#67e8f9',
                              fontWeight: 800
                            }}
                          >
                            {verdict.label}
                          </span>
                        );
                      }
                      if (verdict.tone === 'combo') {
                        return <span className="crest-tag combo">{verdict.label}</span>;
                      }
                      if (verdict.tone === 'best') {
                        return <span className="crest-tag best">{verdict.label}</span>;
                      }
                      if (verdict.tone === 'reroll') {
                        return <span className="crest-tag reroll">{verdict.label}</span>;
                      }
                      return (
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            color: '#a1a1aa',
                            fontVariantNumeric: 'tabular-nums'
                          }}
                        >
                          {verdict.label}
                        </span>
                      );
                    })()}
                  </div>
                </div>

                {(!cfg.crestCompact || isHovered) && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {hasPrevCardSynergy ? (
                      <div
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          color: '#6ee7b7',
                          display: 'flex',
                          alignItems: isHovered ? 'flex-start' : 'center',
                          gap: 4,
                          minWidth: 0,
                          flex: 1,
                          whiteSpace: isHovered ? 'normal' : 'nowrap',
                          overflow: isHovered ? 'visible' : 'hidden',
                          textOverflow: isHovered ? 'clip' : 'ellipsis',
                          lineHeight: 1.35
                        }}
                      >
                        <Sparkles size={10.5} style={{ flexShrink: 0, color: '#34d399', marginTop: isHovered ? 2 : 0 }} />
                        <span style={{ overflow: isHovered ? 'visible' : 'hidden', textOverflow: isHovered ? 'clip' : 'ellipsis' }}>
                          {typeof aug.activeSynergies?.[0] === 'string'
                            ? aug.activeSynergies[0]
                            : `${aug.activeSynergies?.[0]?.label || 'Synergia'}${aug.activeSynergies?.[0]?.partners ? `: ${aug.activeSynergies[0].partners}` : ''}`}
                        </span>
                      </div>
                    ) : (
                      <div
                        style={{
                          fontSize: 11,
                          color: !aug.isFavorite && aug.score < 54 ? '#fca5a5' : '#d4d4d8',
                          minWidth: 0,
                          flex: 1,
                          whiteSpace: isHovered ? 'normal' : 'nowrap',
                          overflow: isHovered ? 'visible' : 'hidden',
                          textOverflow: isHovered ? 'clip' : 'ellipsis',
                          lineHeight: 1.35
                        }}
                      >
                        {aug.reasons && aug.reasons[0]}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* DOWNWARD-OPENING FULL HOVER PANEL — FLUSH ATTACHED (ZERO GAP, ZERO OCR FLICKER!) */}
              {(showItemsNow || showNotesNow || isHovered) && (
                <div
                  className="crest-hover-panel"
                  data-hit="true"
                  onMouseEnter={() => enterCardHover(aug.id)}
                  onMouseLeave={() => scheduleLeaveCardHover(aug.id)}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8
                    }}
                  >
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#e4e4e7' }}>
                      {isHovered ? `${dispName} · ${aug.tier}` : 'Pasujące przedmioty'}
                    </span>
                    {onToggleFavorite && (
                      <button
                        type="button"
                        className={`hud-btn ${aug.isFavorite ? 'active' : ''}`}
                        style={{ height: 22, padding: '0 8px', fontSize: 10.5 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          playSoftTap(cfg.soundEffects, cfg.soundVolume);
                          onToggleFavorite(aug.id);
                        }}
                      >
                        <Star
                          size={10}
                          fill={aug.isFavorite ? '#fbbf24' : 'none'}
                          color={aug.isFavorite ? '#fbbf24' : 'currentColor'}
                        />
                        Ulubiona
                      </button>
                    )}
                  </div>

                  {/* FULL CARD DESCRIPTION (NEVER TRUNCATED ON HOVER!) */}
                  {isHovered && fullDescText && (
                    <div className="crest-full-desc">{fullDescText}</div>
                  )}

                  {/* ALL SCORING REASONS & WARNINGS */}
                  {isHovered && ((aug.reasons && aug.reasons.length > 1) || (aug.warnings && aug.warnings.length > 0)) && (
                    <div className="crest-reasons-list">
                      {(aug.reasons || []).slice(0, 4).map((r, ri) => (
                        <div key={`r-${ri}`} className="crest-reason-item">
                          • {r}
                        </div>
                      ))}
                      {(aug.warnings || []).slice(0, 2).map((w, wi) => (
                        <div key={`w-${wi}`} className="crest-reason-item warn">
                          ⚠ {w}
                        </div>
                      ))}
                    </div>
                  )}

                  {showItemsNow && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      {isHovered && (
                        <span style={{ fontSize: 10, fontWeight: 700, color: '#a1a1aa', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                          Pasujące przedmioty
                        </span>
                      )}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                        {synItems.slice(0, 4).map((it) => {
                          const iname =
                            cfg.languageMode === 'en_only' ? it.name : it.namePl || it.name;
                          const hi = it.owned || it.inBuild;
                          return (
                            <div
                              key={it.key}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5,
                                background: hi ? 'rgba(255, 255, 255, 0.14)' : '#1c1c21',
                                border: hi
                                  ? '1px solid rgba(255, 255, 255, 0.36)'
                                  : '1px solid rgba(255, 255, 255, 0.09)',
                                borderRadius: 6,
                                padding: '3px 7px 3px 3px'
                              }}
                            >
                              <img
                                src={it.icon}
                                alt=""
                                style={{ width: 18, height: 18, borderRadius: 4, flexShrink: 0 }}
                              />
                              <span
                                style={{
                                  fontSize: 10.5,
                                  fontWeight: 500,
                                  color: hi ? '#ffffff' : '#d4d4d8'
                                }}
                              >
                                {iname}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {showNotesNow && (
                    <div className="crest-full-note">
                      <Info
                        size={11}
                        style={{ display: 'inline', verticalAlign: '-1.5px', marginRight: 5, color: 'var(--cyan)' }}
                      />
                      {aug.notes}
                    </div>
                  )}
                </div>
              )}
            </div>
          </React.Fragment>
        );
      })}

      {/* 3. IN-GAME Q / W / E / R SKILL LEVEL-UP OVERLAY (100% CLICK-THROUGH IN GAME, DRAGGABLE IN PREVIEW!) */}
      {showSkillHud && skillOverlayStyle !== 'bar' && (
        <div
          className={`skill-slot-overlay-row ${skillOverlayStyle} ${isPreview ? 'draggable-slots' : ''}`}
          data-hit={isPreview ? 'true' : undefined}
          onMouseDown={(e) => {
            if (!isPreview || e.button !== 0) return;
            e.preventDefault();
            dragRef.current = {
              target: 'skill_slots',
              startX: e.clientX,
              startY: e.clientY,
              origNudgeX: nudgeX,
              origNudgeY: nudgeY,
              latestPatch: null
            };
          }}
          style={{
            left: `${slotCenterX}%`,
            bottom: `${slotBottom}%`,
            '--qwer-k': slotScale,
            transform: 'translateX(-50%)',
            transformOrigin: 'bottom center',
            pointerEvents: isPreview ? 'auto' : 'none',
            cursor: isPreview ? 'grab' : 'default'
          }}
        >
          {['Q', 'W', 'E', 'R'].map((key) => {
            const isTarget = displayUnspent > 0 && displayNextSkill === key;
            return (
              <div
                key={key}
                className={[
                  'skill-slot-box',
                  isTarget ? 'target' : '',
                  isPreview ? 'preview-ghost' : ''
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                {skillOverlayStyle === 'arrow_glow' ? (
                  isTarget ? (
                    <div className="skill-arrow-only-indicator">
                      <span className="skill-arrow-chevron">▲ {key}</span>
                    </div>
                  ) : isPreview ? (
                    <div className="skill-arrow-ghost">{key}</div>
                  ) : null
                ) : (
                  <>
                    {isTarget && (
                      <div className="skill-border-frame">
                        <span className="sk-c sk-tl" />
                        <span className="sk-c sk-tr" />
                        <span className="sk-c sk-bl" />
                        <span className="sk-c sk-br" />
                        <span className="sk-top-pip">
                          ▲ {key}
                          <span className="sk-top-pip-arrow" />
                        </span>
                      </div>
                    )}
                    {isPreview && <span className="skill-ghost-label">{key}</span>}
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}

      {showSkillHud && skillOverlayStyle === 'bar' && (
        <div
          className={`skill-hud-strip ${displayUnspent > 0 ? 'levelup-ready' : ''}`}
          style={{
            bottom: `${cfg.skillHudBottomPct ?? 12.2}%`,
            transform: `translateX(-50%) scale(${scale})`,
            transformOrigin: 'bottom center'
          }}
        >
          {displayUnspent > 0 && displayNextSkill ? (
            <div className="skill-hud-prompt">
              <span className="skill-hud-prompt-label">LEVEL UP</span>
              <span className="skill-hud-prompt-key">CTRL + {displayNextSkill}</span>
            </div>
          ) : (
            <div className="skill-hud-order-tag">{skillRec.priority.join(' › ')}</div>
          )}

          <div className="skill-hud-keys">
            {['Q', 'W', 'E', 'R'].map((key) => {
              const isNext = displayUnspent > 0 && displayNextSkill === key;
              const rank = skillRec.ranks[key] || 0;
              const maxRank = key === 'R' ? 3 : 5;
              const prioIdx = skillRec.priority.indexOf(key);
              return (
                <div
                  key={key}
                  className={[
                    'skill-hud-cell',
                    isNext ? 'is-next' : '',
                    prioIdx === 0 || (prioIdx === 1 && skillRec.priority[0] === 'R')
                      ? 'is-primary'
                      : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {isNext && <span className="skill-hud-arrow">▲</span>}
                  <span className="skill-hud-letter">{key}</span>
                  <div className="skill-hud-dots">
                    {Array.from({ length: maxRank }, (_, di) => (
                      <span
                        key={di}
                        className={`skill-hud-dot ${di < rank ? 'filled' : ''}`}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {/* 4. INDEPENDENT 4-HEALTH-RELIC MINIMAP TIMERS (100% CLICK-THROUGH, OFFSET ABOVE '+' SO IT NEVER OCCLUDES PIXEL SCAN!) */}
      {(visibleMinimapRelics.length > 0 || (cfg.developerMode && inGame && minimapRelics.length > 0)) && (
        <div className="minimap-relics-layer">
          {visibleMinimapRelics.map((rel) => (
            <div
              key={rel.id}
              className={`minimap-heal-timer ${rel.remainingSec <= 12 ? 'soon' : ''}`}
              style={{
                left: `${rel.screenXPct}%`,
                top: `${rel.screenYPct}%`,
                transform: 'translate(-50%, -125%)'
              }}
            >
              {formatRelicClock(rel.remainingSec)}
            </div>
          ))}
          {cfg.developerMode && inGame && minimapRelics.length > 0 && (
            <div
              style={{
                position: 'fixed',
                right: 12,
                bottom: '36.5%',
                padding: '2px 7px',
                borderRadius: 6,
                background: 'rgba(11, 12, 16, 0.85)',
                border: '1px solid rgba(110, 231, 183, 0.35)',
                color: '#a7f3d0',
                fontSize: 10,
                fontFamily: 'monospace',
                pointerEvents: 'none',
                zIndex: 90
              }}
            >
              Relics ({minimapRelics[0]?.minimapPx || 0}px):{' '}
              {minimapRelics
                .map(
                  (r) =>
                    `${r.id.replace('sw_', 'SW').replace('ne_', 'NE').slice(0, 3)}:${r.greenHits ?? 0}${r.locked ? '✓' : ''}(${r.state === 'ready' ? 'OK' : `${r.remainingSec}s`})`
                )
                .join(' · ')}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
