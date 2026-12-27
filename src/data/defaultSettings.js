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
  skillSlotCenterXPct: 46.52,
  skillSlotBottomPct: 5.02,
  skillSlotScale: 84,
  skillNudgeXPct: 0,
  skillNudgeYPct: 0,
  skillNudgeScale: 0,
  skillHudBottomPct: 12.2,
  showLevelProgressHud: true,
  showHealthRelicTimer: true,
  showPowerSpikeAlerts: true,
  itemSynergyMode: 'hover', // 'hover' | 'always' | 'hidden'
  showNotesInHud: true,
  blockRightClick: true,
  scanSpeed: 'balanced',
  // Notifications & Automation
  enablePersonalLearning: true,
  enableNotifications: true, // Non-intrusive clickable notifications instead of forced tab switching!
  autoSwitchToGameTab: false,
  riskAutomationAccepted: false,
  autoAcceptMatch: false,
  autoPickFavorites: false,
  favoriteChampionKeys: [],
  autoSetLobbySpells: true,
  flashSlot: 'F', // 'F' | 'D'
  secondarySpellMode: 'snowball_clarity', // 'snowball_clarity' | 'snowball_only' | 'clarity_only'
  autoExportItemSet: true,
  autoRecordCards: true,
  tradeAlerts: true,
  // Discord Rich Presence (100% local IPC, disabled by default, zero telemetry!)
  discordRpcEnabled: false,
  discordAppId: '',
  discordShowChampion: true,
  discordShowKda: true,
  // Hidden Developer Mode (unlocked via 5x click on version pill)
  developerMode: false,
  // ChaosHub Obsidian Theme & User Color Customization (ONE cohesive bespoke look!)
  uiSkin: 'obsidian',
  surfaceStyle: 'obsidian_glow', // 'obsidian_pure' | 'obsidian_glow' | 'obsidian_grid'
  uiDensity: 'comfortable', // 'comfortable' | 'compact'
  accentTheme: 'champion', // 'champion' | 'argb' | 'titanium' | 'emerald' | 'crimson' | 'hextech' | 'amethyst' | 'sky' | 'custom'
  customAccentHex: '#10b981',
  customBuilds: {}, // { [championId]: [{ id, name, starter, boots, core, situational }] }
  perfMode: 'eco_30', // 'eco_30' | 'ultra_eco' | 'smooth_60'
  enableUiAnimations: true,
  enableCardFoil: true,
  soundEffects: false,
  soundVolume: 65,
  languageMode: 'pl_dual',
  lolInstallPath: '',
  themeMigrationVersion: 11
};
