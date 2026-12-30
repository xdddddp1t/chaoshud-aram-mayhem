export const DEFAULT_SETTINGS = {
  // Overlay HUD Layout & Non-Intrusive Customization
  hudScale: 100,
  crestBottomPct: 82.6,
  crestOffsetXPct: 0,
  crestOpacity: 94,
  crestCompact: false,
  highlightTopCard: true,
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
  skillSlotCenterXPct: 45.48,
  skillSlotBottomPct: 5.58,
  skillSlotScale: 100,
  skillNudgeXPct: 0,
  skillNudgeYPct: 0,
  skillNudgeScale: 0,
  qwerCalV68: true,
  qwerCalV681: true,
  qwerCalV69: true,
  qwerCalV691: true,
  skillBarCache: {},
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
  fastReturnToLobby: false, // Optional: Skip Honor + Play Again once per finished gameId
  autoInviteTrustedFriends: false,
  autoJoinTrustedFriends: false,
  trustedFriendPuuids: [], // Local-only list of trusted friend PUUIDs (never leaves device)
  trustedFriendLabels: {}, // Local-only map { [puuid]: "Nick" } for display when friend is offline
  favoriteChampionKeys: [],
  favoriteItemKeys: [],
  communityStatsConsent: false, // Opt-in anonymous Supabase stats (pickrate/winrate/KDA, zero PII)
  communityStatsAutoSync: true,
  autoSetLobbySpells: false,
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
  // Window preset (ONLY 2 clean 16:9 sizes: 1280x720 HD | 1152x648 Klasyczny)
  windowSize: '1280x720',
  onboardingDone: false,
  // Personal 1-line champion notes { [championId]: string }
  championNotes: {},
  // Hidden Developer Mode (unlocked via 5x click on status dot)
  developerMode: false,
  autoUpdate: false,
  allowUpdateInMatch: false,
  betaUpdateChannel: false,
  // v0.41 Owner / Host Party Room Settings
  ownerDefaultMaxSlots: 5,
  ownerDefaultEveryoneCanStart: true,
  ownerAutoLockRoom: false,
  ownerAllowMemberPings: true,
  ownerAllowBuildShare: true,
  ownerPingSound: true,
  // ChaosHub v0.31 Variant B (Discord x Cinematic Art) Theme & Appearance Tokens
  uiSkin: 'obsidian',
  surfacePreset: 'cinematic', // 'cinematic' | 'oled_black' | 'elevated_slate' | 'outbound' | 'custom'
  surfaceStyle: 'obsidian_pure', // 'obsidian_pure' | 'obsidian_glow' | 'obsidian_grid'
  customCanvasHex: '#111214',
  customCardHex: '#1e1f22',
  toneBrightness: 100, // 85..115
  toneContrast: 100, // 90..115
  borderStyle: 'hairline', // 'hairline' | 'soft' | 'strong'
  uiRadius: 'balanced', // 'sharp' | 'balanced' | 'soft'
  uiDensity: 'comfortable', // 'comfortable' | 'compact'
  uiScale: 100, // 90 | 100 | 110
  animationLevel: 'full', // 'full' | 'subtle' | 'eco'
  accentTheme: 'white', // 'white' | 'champion' | 'amethyst' | 'emerald' | 'sky' | 'hextech' | 'crimson' | 'spirit_blossom' | 'silver' | 'custom'
  customAccentHex: '#f2f3f5',
  lobbyBgMode: 'spirit_blossom', // 'spirit_blossom' | 'theme_gradient' | 'custom'
  lobbyBgOpacity: 78, // 40..100
  customLobbyBgDataUrl: '',
  uiLookV693: true,
  customBuilds: {}, // { [championId]: [{ id, name, starter, boots, core, situational }] }
  perfMode: 'eco_30', // 'eco_30' | 'ultra_eco' | 'smooth_60'
  enableUiAnimations: true,
  soundEffects: true,
  soundVolume: 65,
  languageMode: 'pl_dual',
  lolInstallPath: '',
  themeMigrationVersion: 14
};
