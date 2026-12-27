import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  getChampionById,
  resolveSelectedBuild,
  getRankedAugments
} from './engine/recommender';
import { analyzeLiveMatchState } from './engine/matchHelpers';
import OverlayView from './components/OverlayView';
import { DEFAULT_SETTINGS } from './data/defaultSettings';
import { rustBridge } from './bridge';
import { playSoftTap } from './engine/sfx';
import { applyArgbStepToDocument, applyThemeToDocument } from './engine/themeAccents';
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
  const [favoritesByChamp, setFavoritesByChamp] = useState({});
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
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

      return () => {
        offSync && offSync();
        offOverlay && offOverlay();
        offLeague && offLeague();
        offFavs && offFavs();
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

  // Smooth ARGB cycle on overlay window when ARGB accent is active
  useEffect(() => {
    const isIdle = leagueStatus.phase !== 'in_game' && leagueStatus.phase !== 'champ_select';
    const useArgb =
      (settings.accentTheme || 'champion') === 'argb' ||
      ((settings.accentTheme || 'champion') === 'champion' && isIdle);
    if (!useArgb || !overlayStatus?.visible || settings.perfMode === 'ultra_eco') return;
    let step = 0;
    const id = setInterval(() => {
      step = (step + 1) % 5;
      applyArgbStepToDocument(step);
    }, 3500);
    return () => clearInterval(id);
  }, [settings.accentTheme, settings.perfMode, leagueStatus.phase, overlayStatus?.visible]);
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

  const rankedAugments = useMemo(
    () =>
      overlayShouldMount
        ? getRankedAugments(
            champion,
            selectedBuild,
            pickedAugmentIds,
            stablePlayerItems,
            currentChampFavIds,
            null,
            enemyIds,
            null,
            liveEnemyProfile
          )
        : [],
    [
      overlayShouldMount,
      champion,
      selectedBuild,
      pickedAugmentIds,
      stablePlayerItems,
      currentChampFavIds,
      enemyIds,
      liveEnemyProfile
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
      settings={settings}
    />
  );
}
