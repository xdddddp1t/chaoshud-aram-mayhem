import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  getChampionById,
  resolveSelectedBuild,
  getRankedAugments,
  rankAugmentsAsyncRs,
  subscribeRustRankCache
} from './engine/recommender';
import { analyzeLiveMatchState } from './engine/matchHelpers';
import OverlayView from './components/OverlayView';
import { DEFAULT_SETTINGS } from './data/defaultSettings';
import { rustBridge } from './bridge';
import { playSoftTap } from './engine/sfx';
import { applyThemeToDocument } from './engine/themeAccents';
import { setDdragonVersion } from './utils/ddragon';

/**
 * Ultra-lightweight root for the transparent in-game `#overlay` window.
 * Never imports any desktop tabs (GameTab, History, Settings, AutoPick, TierList, etc.)
 * — keeps Overlay WebView2 RAM usage and boot time minimal!
 */
export default function OverlayRoot() {
  const [championId, setChampionId] = useState('Malphite');
  const [buildId, setBuildId] = useState('');
  const [pickedAugmentIds, setPickedAugmentIds] = useState([]);
  const [enemyIds, setEnemyIds] = useState([]);
  const [liveMayhemMeta, setLiveMayhemMeta] = useState(null);
  const [favoritesByChamp, setFavoritesByChamp] = useState({});
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [visionLock, setVisionLock] = useState(null);
  const [overlayStatus, setOverlayStatus] = useState({
    enabled: true,
    previewMode: false,
    lolActive: false,
    visible: false
  });
  const [leagueStatus, setLeagueStatus] = useState({
    phase: 'offline',
    playerItems: [],
    enemyItems: [],
    liveAbilities: { level: 0, q: 0, w: 0, e: 0, r: 0 },
    liveStats: {}
  });

  useEffect(() => {
    document.documentElement.classList.add('overlay-mode');
    document.body.classList.add('overlay-mode');
    const blockCtx = (e) => {
      e.preventDefault();
      return false;
    };
    window.addEventListener('contextmenu', blockCtx, { capture: true });
    return () => window.removeEventListener('contextmenu', blockCtx, { capture: true });
  }, []);

  useEffect(() => {
    const applyState = (incoming) => {
      if (!incoming) return;
      if (incoming.championId) setChampionId(incoming.championId);
      if (incoming.buildId !== undefined) setBuildId(incoming.buildId);
      if (Array.isArray(incoming.pickedAugmentIds)) setPickedAugmentIds(incoming.pickedAugmentIds);
      if (Array.isArray(incoming.enemyIds)) setEnemyIds(incoming.enemyIds);
      if (incoming.liveMayhemMeta !== undefined) setLiveMayhemMeta(incoming.liveMayhemMeta || null);
      if (incoming.settings) setSettings((prev) => ({ ...prev, ...incoming.settings }));
    };

    if (rustBridge.isDesktop) {
      rustBridge.getOverlayState().then((st) => st && setOverlayStatus(st));
      rustBridge.getLeagueStatus().then((st) => {
        if (!st) return;
        if (st.clientPatch) setDdragonVersion(st.clientPatch);
        setLeagueStatus(st);
      });
      rustBridge.loadFavorites().then((p) => p && setFavoritesByChamp(p.favorites || {}));
      rustBridge.getSyncedAppState().then(applyState);

      const offSync = rustBridge.onStateSync(applyState);
      const offOverlay = rustBridge.onOverlayStatus((st) => st && setOverlayStatus(st));
      const offLeague = rustBridge.onLeagueUpdate((st) => {
        if (!st) return;
        if (st.clientPatch) setDdragonVersion(st.clientPatch);
        setLeagueStatus(st);
      });
      const offFavs = rustBridge.onFavoritesUpdated((p) => p && setFavoritesByChamp(p.favorites || {}));
      const offSkillLock = rustBridge.onSkillBarLock((lock) => setVisionLock(lock || null));

      return () => {
        offSync && offSync();
        offOverlay && offOverlay();
        offLeague && offLeague();
        offFavs && offFavs();
        offSkillLock && offSkillLock();
      };
    }
  }, []);

  const champion = useMemo(() => getChampionById(championId), [championId]);

  useEffect(() => {
    const isIdle = leagueStatus.phase !== 'in_game' && leagueStatus.phase !== 'champ_select';
    const isUltraEco = settings.perfMode === 'ultra_eco';
    const isEco30 = (settings.perfMode || 'eco_30') === 'eco_30';
    applyThemeToDocument(settings, champion, isIdle);
    document.documentElement.classList.toggle(
      'no-ui-motion',
      isUltraEco || settings.enableUiAnimations === false
    );
    document.documentElement.classList.toggle('fps-cap-30', isEco30 && !isUltraEco);
    document.documentElement.classList.toggle('overlay-hidden', !overlayStatus?.visible);
  }, [
    settings.surfacePreset,
    settings.surfaceStyle,
    settings.customCanvasHex,
    settings.customCardHex,
    settings.toneBrightness,
    settings.toneContrast,
    settings.accentTheme,
    settings.customAccentHex,
    settings.perfMode,
    settings.enableUiAnimations,
    champion,
    leagueStatus.phase,
    overlayStatus?.visible
  ]);

  const selectedBuild = useMemo(
    () => resolveSelectedBuild(champion, buildId, settings.customBuilds),
    [champion, buildId, settings.customBuilds]
  );
  const currentChampFavIds = useMemo(
    () => favoritesByChamp[champion.id] || [],
    [favoritesByChamp, champion.id]
  );

  const playerItemsKey = (leagueStatus.playerItems || []).join(',');
  const stablePlayerItems = useMemo(
    () => (playerItemsKey ? playerItemsKey.split(',').map(Number) : []),
    [playerItemsKey]
  );
  const enemyItemsKey = (leagueStatus.enemyItems || []).join(',');
  const stableEnemyItems = useMemo(
    () => (enemyItemsKey ? enemyItemsKey.split(',').map(Number) : []),
    [enemyItemsKey]
  );

  // Zero-CPU idle optimization: ONLY mount OverlayView when overlay is actually visible or in preview mode!
  const overlayShouldMount = Boolean(
    overlayStatus?.visible || overlayStatus?.previewMode
  );

  const liveEnemyProfile = useMemo(() => {
    if (!overlayShouldMount) return null;
    const roster = leagueStatus.liveRoster || [];
    if (roster.length === 0) return null;
    return analyzeLiveMatchState(roster, 0, selectedBuild)?.liveEnemyProfile || null;
  }, [overlayShouldMount, leagueStatus.liveRoster, selectedBuild]);

  const [rustRankTick, setRustRankTick] = useState(0);

  useEffect(() => subscribeRustRankCache(() => setRustRankTick((t) => t + 1)), []);

  const liveMatchExtras = useMemo(
    () => ({
      enemyItemIds: stableEnemyItems,
      liveStats: leagueStatus.liveStats || null
    }),
    [stableEnemyItems, leagueStatus.liveStats]
  );

  // Pre-warm native Rust ranking cache immediately on champion/build/picked/enemy/live changes
  // so the Overlay ALWAYS displays the single source of truth from Rust with zero score jumping!
  useEffect(() => {
    if (!rustBridge.isDesktop || !champion?.id || !selectedBuild?.id) return;
    const stage = Math.min(4, Math.max(1, (pickedAugmentIds?.length || 0) + 1));
    rankAugmentsAsyncRs({
      championId: champion.id,
      buildId: selectedBuild.id,
      pickedIds: pickedAugmentIds || [],
      favoriteIds: currentChampFavIds || [],
      enemyIds: enemyIds || [],
      enemyContext: liveEnemyProfile || null,
      stage,
      playerItemIds: stablePlayerItems || [],
      enemyItemIds: stableEnemyItems || [],
      liveStats: leagueStatus.liveStats || null,
      personalChampAugments: {},
      personalGlobalAugments: {}
    });
  }, [champion?.id, selectedBuild?.id, pickedAugmentIds, currentChampFavIds, enemyIds, liveEnemyProfile, stablePlayerItems, stableEnemyItems, leagueStatus.liveStats]);

  const rankedAugments = useMemo(
    () => {
      void rustRankTick;
      return overlayShouldMount
        ? getRankedAugments(
            champion,
            selectedBuild,
            pickedAugmentIds,
            stablePlayerItems,
            currentChampFavIds,
            enemyIds,
            null,
            liveEnemyProfile,
            liveMayhemMeta,
            liveMatchExtras
          )
        : [];
    },
    [
      rustRankTick,
      overlayShouldMount,
      champion,
      selectedBuild,
      pickedAugmentIds,
      stablePlayerItems,
      currentChampFavIds,
      enemyIds,
      liveEnemyProfile,
      liveMayhemMeta,
      liveMatchExtras
    ]
  );

  const handleSelectBuild = useCallback(
    (bid) => {
      playSoftTap(settings.soundEffects, settings.soundVolume);
      setBuildId(bid);
      rustBridge.overlayUpdateSettings({ __switchBuildId: bid });
    },
    [settings.soundEffects, settings.soundVolume]
  );

  const handleTogglePick = useCallback(
    (augId) => {
      playSoftTap(settings.soundEffects, settings.soundVolume);
      rustBridge.overlayUpdateSettings({ __togglePickAugId: augId });
    },
    [settings.soundEffects, settings.soundVolume]
  );

  const handleToggleFavorite = useCallback(
    async (augId) => {
      playSoftTap(settings.soundEffects, settings.soundVolume);
      if (rustBridge.isDesktop) {
        const payload = await rustBridge.toggleFavoriteAugment(champion.id, augId);
        if (payload) setFavoritesByChamp(payload.favorites || {});
      }
    },
    [champion.id, settings.soundEffects, settings.soundVolume]
  );

  if (!overlayShouldMount) {
    return <div className="hud-canvas" />;
  }

  return (
    <OverlayView
      champion={champion}
      selectedBuild={selectedBuild}
      onSelectBuild={handleSelectBuild}
      pickedAugmentIds={pickedAugmentIds}
      rankedAugments={rankedAugments}
      enemyIds={enemyIds}
      enemyItemIds={stableEnemyItems}
      playerItemIds={stablePlayerItems}
      liveRoster={leagueStatus.liveRoster || []}
      liveAbilities={leagueStatus.liveAbilities}
      liveStats={leagueStatus.liveStats}
      gameTime={leagueStatus.gameTime || 0}
      inGame={leagueStatus.phase === 'in_game'}
      onTogglePick={handleTogglePick}
      onToggleFavorite={handleToggleFavorite}
      overlayStatus={overlayStatus}
      visionLock={visionLock}
      settings={settings}
    />
  );
}
