export const DEFAULT_SETTINGS = {
  // Overlay HUD Layout & Non-Intrusive Customization
  hudScale: 100,
  crestBottomPct: 82.6,
  crestOpacity: 94,
  crestCompact: false,
  showFavoriteVfx: true,
  favoriteVfxStyle: 'gold_crown', // 'gold_crown' | 'prismatic_crystal' | 'minimal_glow'
  capsulePos: 'top-left', // 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'hidden'
  capsuleOffsetX: 0,
  capsuleOffsetY: 0,
  capsuleCompact: false,
  showBuyInHud: true,
  // Skill Level-Up HUD (Default: sleek glowing border directly on Q/W/E/R skill icon!)
  autoCalibrateSkillHud: true,
  skillOverlayMode: 'on_levelup', // 'on_levelup' | 'always' | 'hidden'
  skillOverlayStyle: 'slot_border', // 'slot_border' | 'arrow_glow' | 'bar'
  skillSlotCenterXPct: 46.3,
  skillSlotBottomPct: 5.2,
  skillSlotScale: 87,
  skillHudBottomPct: 12.2,
  showLevelProgressHud: true,
  showPowerSpikeAlerts: true,
  itemSynergyMode: 'hover', // 'hover' | 'always' | 'hidden'
  showNotesInHud: true,
  blockRightClick: true,
  scanSpeed: 'balanced',
  // Automation & Personal Learning
  enablePersonalLearning: true,
  autoSwitchToGameTab: true,
  autoAcceptMatch: false,
  autoPickFavorites: true,
  favoriteChampionKeys: [],
  autoSetLobbySpells: true,
  flashSlot: 'F', // 'F' | 'D' (user default: Flash on F, Snowball/Clarity on D)
  secondarySpellMode: 'snowball_clarity', // 'snowball_clarity' | 'snowball_only' | 'clarity_only'
  autoExportItemSet: true,
  autoRecordCards: true,
  tradeAlerts: true,
  // Audio, Theme, Performance & FPS Cap
  uiSkin: 'atelier', // 'atelier' (New Flagship Sidebar) | 'classic' (v3.8 Slanted Carbon) | 'porcelain' (Light Paper) | 'obsidian' (AMOLED Right Dock)
  accentTheme: 'champion', // 'vodka' | 'champion' | 'argb' | 'prismatic' | 'mint' | 'crimson'
  perfMode: 'eco_30', // 'eco_30' (30 FPS cap + 0% in background) | 'ultra_eco' (0 animations) | 'smooth_60' (60 FPS)
  enableUiAnimations: true,
  enableCardFoil: true,
  soundEffects: false,
  soundVolume: 65,
  languageMode: 'pl_dual',
  lolInstallPath: '',
  themeMigrationVersion: 8
};
