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
  skillSlotScale: 100,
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
  enableNotifications: true,
  autoSwitchToGameTab: false,
  riskAutomationAccepted: false,
  autoAcceptMatch: false,
  autoPickFavorites: false,
  autoHonorMode: 'off', // 'off' | 'friends_then_mvp' | 'friends_only' | 'mvp_only'
  fastReturnToLobby: false, // Optional: Skip Honor + Play Again once per finished gameId
  autoInviteTrustedFriends: false,
  autoJoinTrustedFriends: false,
  trustedFriendPuuids: [], // Local-only list of trusted friend PUUIDs (never leaves device)
  favoriteChampionKeys: [],
  favoriteItemKeys: [],
  communityStatsConsent: false, // Opt-in anonymous Supabase stats (pickrate/winrate/KDA, zero PII)
  communityStatsAutoSync: true,
  autoSetLobbySpells: true,
  flashSlot: 'F', // 'F' | 'D'
  secondarySpellMode: 'snowball_clarity', // 'snowball_clarity' | 'snowball_only' | 'clarity_only'
  autoExportItemSet: true,
  autoRecordCards: true,
  tradeAlerts: true,
  // Discord Rich Presence & optional OAuth2 profile (ChaosHub App ID: 1586616994428493898)
  discordRpcEnabled: false,
  discordAppId: '1586616994428493898',
  discordShowChampion: true,
  discordShowKda: true,
  discordUser: null, // { id, username, globalName, avatarUrl } | null
  // Window preset (1024x576 | 1280x720 | 1320x840 | 1600x900 | 1920x1080)
  windowSize: '1320x840',
  onboardingDone: false,
  // Personal 1-line champion notes { [championId]: string }
  championNotes: {},
  // Hidden Developer Mode (unlocked via 5x click on version pill)
  developerMode: false,
  // ChaosHub Elevated Slate Theme & Full User Color Customization
  uiSkin: 'obsidian',
  surfacePreset: 'elevated_slate', // 'elevated_slate' | 'graphite' | 'midnight' | 'oled_black' | 'custom'
  surfaceStyle: 'obsidian_glow', // 'obsidian_pure' | 'obsidian_glow' | 'obsidian_grid'
  customCanvasHex: '#13161d',
  customCardHex: '#1b1f29',
  toneBrightness: 100, // 85..115
  toneContrast: 100, // 90..115
  uiDensity: 'comfortable', // 'comfortable' | 'compact'
  accentTheme: 'champion', // 'champion' | 'argb' | 'titanium' | 'emerald' | 'crimson' | 'hextech' | 'amethyst' | 'sky' | 'custom'
  customAccentHex: '#8b5cf6',
  customBuilds: {}, // { [championId]: [{ id, name, starter, boots, core, situational }] }
  perfMode: 'eco_30', // 'eco_30' | 'ultra_eco' | 'smooth_60'
  enableUiAnimations: true,
  soundEffects: true,
  soundVolume: 65,
  languageMode: 'pl_dual',
  lolInstallPath: '',
  themeMigrationVersion: 13
};
