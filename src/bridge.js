import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { APP_VERSION } from './utils/appVersion';

export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

function safeListen(eventName, cb) {
  if (!isTauri) return () => {};
  let disposed = false;
  let unlisten = null;
  listen(eventName, (e) => {
    if (!disposed) cb(e.payload);
  }).then((fn) => {
    if (disposed) {
      fn();
    } else {
      unlisten = fn;
    }
  });
  return () => {
    disposed = true;
    if (unlisten) {
      unlisten();
      unlisten = null;
    }
  };
}

export const rustBridge = {
  isDesktop: isTauri,
  toggleOverlay: () => (isTauri ? invoke('toggle_overlay') : Promise.resolve(null)),
  setPreviewMode: (preview) =>
    isTauri ? invoke('set_preview_mode', { preview }) : Promise.resolve(null),
  updateHitRects: (rects) => {
    if (isTauri) invoke('update_hit_rects', { rects }).catch(() => {});
  },
  setCardHoverActive: (active) => {
    if (isTauri) invoke('set_card_hover_active', { active: !!active }).catch(() => {});
  },
  scanScreenCards: () =>
    isTauri ? invoke('scan_screen_cards') : Promise.resolve({ ok: false, clusters: [] }),
  setHoverSyncMode: (enabled, durationSecs = 15) =>
    isTauri
      ? invoke('set_hover_sync_mode', { enabled: !!enabled, durationSecs: Number(durationSecs) })
      : Promise.resolve({ active: !!enabled, remainingSec: enabled ? durationSecs : 0 }),
  lobbyTradeAction: (tradeId, action) =>
    isTauri
      ? invoke('lobby_trade_action', { tradeId: Number(tradeId), action })
      : Promise.resolve({ ok: false, message: 'Tryb przeglądarkowy' }),
  lobbySwapBench: (championKey) =>
    isTauri
      ? invoke('lobby_swap_bench', { championKey: Number(championKey) })
      : Promise.resolve({ ok: false, message: 'Tryb przeglądarkowy' }),
  lobbyReroll: () =>
    isTauri
      ? invoke('lobby_reroll')
      : Promise.resolve({ ok: false, message: 'Tryb przeglądarkowy' }),
  lobbyPickChampion: (championKey, lockIn = false) =>
    isTauri
      ? invoke('lobby_pick_champion', { championKey: Number(championKey), lockIn: !!lockIn })
      : Promise.resolve({ ok: false, message: 'Tryb przeglądarkowy' }),
  lobbyRespondReadyCheck: (accept = true) =>
    isTauri
      ? invoke('lobby_respond_ready_check', { accept: !!accept })
      : Promise.resolve({ ok: false, message: 'Tryb przeglądarkowy' }),
  setAutoAcceptMatch: (enabled) =>
    isTauri ? invoke('set_auto_accept_match', { enabled: !!enabled }) : Promise.resolve(false),
  setAutoPickConfig: (enabled, favoriteChampionKeys) =>
    isTauri
      ? invoke('set_auto_pick_config', {
          enabled: !!enabled,
          favoriteChampionKeys: (favoriteChampionKeys || []).map((k) => Number(k))
        })
      : Promise.resolve(false),
  lobbyToggleQueue: (start = true) =>
    isTauri
      ? invoke('lobby_toggle_queue', { start: !!start })
      : Promise.resolve({ ok: false, message: 'Tryb przeglądarkowy' }),
  lobbyPlayAgain: (autoStartQueue = false) =>
    isTauri
      ? invoke('lobby_play_again', { autoStartQueue: !!autoStartQueue })
      : Promise.resolve({ ok: false, message: 'Tryb przeglądarkowy' }),
  getLolHudConfig: () =>
    isTauri
      ? invoke('get_lol_hud_config')
      : Promise.resolve({ found: false, globalScale: 0.5, minimapScale: 1.0, flipMinimap: false, width: 1920, height: 1080, source: 'web' }),
  fetchLcuMatchDetail: (gameId) =>
    isTauri
      ? invoke('fetch_lcu_match_detail', { gameId: Number(gameId || 0) })
      : Promise.resolve({
          ok: false,
          gameId: Number(gameId || 0),
          duration: 0,
          queueId: 2400,
          localTeamId: 100,
          players: [],
          message: 'Tryb przeglądarkowy'
        }),
  fetchLcuMatchHistory: () =>
    isTauri
      ? invoke('fetch_lcu_match_history')
      : Promise.resolve({ ok: false, riotId: '', region: 'eune', matches: [], message: 'Tryb przeglądarkowy' }),
  lobbySelectSkin: (skinId) =>
    isTauri
      ? invoke('lobby_select_skin', { skinId: Number(skinId) })
      : Promise.resolve({ ok: false, message: 'Tryb przeglądarkowy' }),
  lobbySetSpells: (spell1Id, spell2Id) =>
    isTauri
      ? invoke('lobby_set_spells', {
          spell1Id: Number(spell1Id),
          spell2Id: Number(spell2Id)
        })
      : Promise.resolve({ ok: false, message: 'Tryb przeglądarkowy' }),
  exportItemSets: (championId, sets) =>
    isTauri
      ? invoke('export_item_sets', { championId, sets })
      : Promise.resolve({ ok: false, count: 0, error: 'Not desktop' }),
  loadFavorites: () =>
    isTauri
      ? invoke('load_favorites')
      : Promise.resolve({ path: 'localStorage', favorites: {} }),
  toggleFavoriteAugment: (championId, augmentId) =>
    isTauri
      ? invoke('toggle_favorite_augment', { championId, augmentId })
      : Promise.resolve({ path: 'localStorage', favorites: {} }),
  loadAppConfig: () =>
    isTauri
      ? invoke('load_app_config')
      : Promise.resolve({ path: 'localStorage', config: {} }),
  saveAppConfig: (config) =>
    isTauri
      ? invoke('save_app_config', { config })
      : Promise.resolve({ path: 'localStorage', config }),
  loadMatchSession: () => (isTauri ? invoke('load_match_session') : Promise.resolve(null)),
  saveMatchSession: (session) =>
    isTauri ? invoke('save_match_session', { session }) : Promise.resolve(false),
  loadMatchHistory: () => (isTauri ? invoke('load_match_history') : Promise.resolve([])),
  saveMatchHistory: (history) =>
    isTauri ? invoke('save_match_history', { history }) : Promise.resolve(false),
  importFavorites: (favorites) =>
    isTauri
      ? invoke('import_favorites', { favorites })
      : Promise.resolve({ path: 'localStorage', favorites }),
  notifyOverlayReady: () => {
    if (isTauri) invoke('notify_overlay_ready').catch(() => {});
  },
  resetSkillBarLock: () => {
    if (isTauri) invoke('reset_skill_bar_lock').catch(() => {});
  },
  getOverlayState: () => (isTauri ? invoke('get_overlay_state') : Promise.resolve(null)),
  getLeagueStatus: () => (isTauri ? invoke('get_league_status') : Promise.resolve(null)),
  getSyncedAppState: () => (isTauri ? invoke('get_synced_app_state') : Promise.resolve(null)),
  syncAppState: (payload) => {
    if (isTauri) invoke('sync_app_state', { payload }).catch(() => {});
  },
  overlayUpdateSettings: (partial) => {
    if (isTauri) invoke('overlay_update_settings', { partial }).catch(() => {});
  },
  focusMainWindow: () => {
    if (isTauri) invoke('focus_main_window').catch(() => {});
  },
  getOnlineFriends: () =>
    isTauri ? invoke('get_online_friends') : Promise.resolve([]),
  createMayhemLobby: () =>
    isTauri
      ? invoke('create_mayhem_lobby')
      : Promise.resolve({ ok: false, message: 'Tryb przeglądarkowy' }),
  inviteFriend: (summonerId) =>
    isTauri
      ? invoke('invite_friend', { summonerId: Number(summonerId) })
      : Promise.resolve({ ok: false, message: 'Tryb przeglądarkowy' }),
  kickLobbyMember: (summonerId) =>
    isTauri
      ? invoke('kick_lobby_member', { summonerId: Number(summonerId) })
      : Promise.resolve({ ok: false, message: 'Tryb przeglądarkowy' }),
  sendLobbyChat: (message) =>
    isTauri
      ? invoke('send_lobby_chat', { message: String(message || '') })
      : Promise.resolve({ ok: false, message: 'Tryb przeglądarkowy' }),
  getPendingInvites: () =>
    isTauri ? invoke('get_pending_invites') : Promise.resolve([]),
  respondPartyInvite: (invitationId, accept = true) =>
    isTauri
      ? invoke('respond_party_invite', { invitationId: String(invitationId || ''), accept: Boolean(accept) })
      : Promise.resolve({ ok: false, message: 'Tryb przeglądarkowy' }),
  respondFriendRequest: (requestId, accept = true) =>
    isTauri
      ? invoke('respond_friend_request', { requestId: String(requestId || ''), accept: Boolean(accept) })
      : Promise.resolve({ ok: false, message: 'Tryb przeglądarkowy' }),
  getChampSelectChat: () =>
    isTauri ? invoke('get_champ_select_chat') : Promise.resolve([]),
  getFriendPreview: (summonerId, puuid = '') =>
    isTauri
      ? invoke('get_friend_preview', { summonerId: Number(summonerId), puuid: String(puuid || '') })
      : Promise.resolve({ ok: false, summonerId, topChampionKeys: [], masteryPoints: [] }),
  computeSessionSummary: (matches = [], windowSecs = 12 * 3600) =>
    isTauri
      ? invoke('compute_session_summary_cmd', { matches: Array.isArray(matches) ? matches : [], windowSecs })
      : Promise.resolve(null),
  computePlayerAnalytics: (matches = []) =>
    isTauri
      ? invoke('compute_player_analytics_cmd', { matches: Array.isArray(matches) ? matches : [] })
      : Promise.resolve(null),
  rankAugmentsRs: (req) =>
    isTauri ? invoke('rank_augments_cmd', { req }) : Promise.resolve(null),
  evaluateRerollDecision: (req) =>
    isTauri ? invoke('evaluate_reroll_decision_cmd', { req }) : Promise.resolve(null),
  matchAugmentFromTextRs: (rawText, detectedRarity = null) =>
    isTauri
      ? invoke('match_augment_from_text_cmd', { rawText: String(rawText || ''), detectedRarity })
      : Promise.resolve(null),
  matchAugmentFromTooltipRs: (lines = []) =>
    isTauri
      ? invoke('match_augment_from_tooltip_cmd', { lines: Array.isArray(lines) ? lines : [] })
      : Promise.resolve(null),
  updateLiveMayhemMetaRs: (meta) =>
    isTauri ? invoke('update_live_mayhem_meta_cmd', { meta }) : Promise.resolve(false),
  getAugmentMilestoneRs: (level = 0, pickedCount = 0) =>
    isTauri ? invoke('get_augment_milestone_cmd', { level, pickedCount }) : Promise.resolve(null),
  analyzeTeamCompRs: (allies = []) =>
    isTauri ? invoke('analyze_team_comp_cmd', { allies }) : Promise.resolve(null),
  detectAdaptiveBuildRs: (candidates = [], currentBuildId = '', playerItemIds = []) =>
    isTauri
      ? invoke('detect_adaptive_build_cmd', { candidates, currentBuildId, playerItemIds })
      : Promise.resolve(null),
  buildPlayerLearningProfileRs: (matches = []) =>
    isTauri
      ? invoke('build_player_learning_profile_cmd', { matches: Array.isArray(matches) ? matches : [] })
      : Promise.resolve(null),
  analyzeEnemyCompRs: (enemies = [], ourDamageType = 'AD') =>
    isTauri
      ? invoke('analyze_enemy_comp_cmd', {
          enemies: Array.isArray(enemies) ? enemies : [],
          ourDamageType: String(ourDamageType || 'AD')
        })
      : Promise.resolve(null),
  honorPlayer: (gameId, puuid, summonerId, honorType = 'HEART') =>
    isTauri
      ? invoke('honor_player', {
          gameId: Number(gameId),
          puuid: String(puuid || ''),
          summonerId: Number(summonerId || 0),
          honorType: String(honorType || 'HEART')
        })
      : Promise.resolve({ ok: false, message: 'Tryb przeglądarkowy' }),
  skipHonor: (gameId) =>
    isTauri
      ? invoke('skip_honor', { gameId: Number(gameId || 0) })
      : Promise.resolve({ ok: false, message: 'Tryb przeglądarkowy' }),
  getRiotAccountDetails: () =>
    isTauri
      ? invoke('get_riot_account_details')
      : Promise.resolve({
          connected: false,
          profile: null,
          rp: 0,
          blueEssence: 0,
          orangeEssence: 0,
          honorLevel: 0,
          honorCheckpoint: 0,
          availability: 'offline',
          statusMessage: '',
          backgroundSkinId: 0,
          challengeTitle: '',
          challengeLevel: '',
          challengePoints: 0,
          chests: 0,
          keys: 0,
          capsules: 0,
          champShards: 0,
          skinShards: 0,
          topMastery: []
        }),
  setProfileBackground: (skinId) =>
    isTauri
      ? invoke('set_profile_background', { skinId: Number(skinId) })
      : Promise.resolve({ ok: false, message: 'Tryb przeglądarkowy' }),
  setProfileIcon: (iconId) =>
    isTauri
      ? invoke('set_profile_icon', { iconId: Number(iconId) })
      : Promise.resolve({ ok: false, message: 'Tryb przeglądarkowy' }),
  getChampionBgSkins: (championKey) =>
    isTauri
      ? invoke('get_champion_bg_skins', { championKey: Number(championKey || 0) })
      : Promise.resolve([]),
  getOwnedIcons: () => (isTauri ? invoke('get_owned_icons') : Promise.resolve([])),
  updatePresenceStudio: (
    availability,
    statusMessage,
    rankedTier = 'KEEP',
    rankedDivision = 'I',
    rankedQueue = 'RANKED_SOLO_5x5'
  ) =>
    isTauri
      ? invoke('update_presence_studio', {
          availability: String(availability || 'chat'),
          statusMessage: String(statusMessage || ''),
          rankedTier: String(rankedTier || 'KEEP'),
          rankedDivision: String(rankedDivision || 'I'),
          rankedQueue: String(rankedQueue || 'RANKED_SOLO_5x5')
        })
      : Promise.resolve({ ok: false, message: 'Tryb przeglądarkowy' }),
  updateRegalia: (crestType = 'prestige', prestigeCrest = 1) =>
    isTauri
      ? invoke('update_regalia', {
          crestType: String(crestType || 'prestige'),
          prestigeCrest: Number(prestigeCrest || 1)
        })
      : Promise.resolve({ ok: false, message: 'Tryb przeglądarkowy' }),
  fetchMatchScouting: () =>
    isTauri
      ? invoke('fetch_match_scouting')
      : Promise.resolve({
          ok: false,
          gameId: 0,
          queueId: null,
          players: [],
          message: 'Skauting LCU działa w aplikacji desktopowej.'
        }),
  getDiscordRpcStatus: () =>
    isTauri
      ? invoke('get_discord_rpc_status')
      : Promise.resolve({ enabled: false, connected: false, clientId: '', lastSummary: '' }),
  setDiscordRpcConfig: (enabled, clientId = null, showKda = true, showChampion = true) =>
    isTauri
      ? invoke('set_discord_rpc_config', {
          enabled: Boolean(enabled),
          clientId: clientId !== null ? String(clientId) : null,
          showKda: Boolean(showKda),
          showChampion: Boolean(showChampion)
        })
      : Promise.resolve({ enabled: false, connected: false, clientId: '', lastSummary: '' }),
  discordOAuthLogin: () =>
    isTauri
      ? invoke('discord_oauth_login')
      : Promise.resolve({
          ok: false,
          user: null,
          rank: 'free',
          message: 'Logowanie przez Discord działa w aplikacji desktopowej.'
        }),
  rankGetMe: () =>
    isTauri
      ? invoke('rank_get_me')
      : Promise.resolve({ ok: false, rank: 'free', discordId: null, message: 'Tryb przeglądarkowy' }),
  rankLogout: () =>
    isTauri
      ? invoke('rank_logout')
      : Promise.resolve({ ok: true, rank: 'free', discordId: null, message: 'Wylogowano.' }),
  submitCommunityMatchStats: (submission) =>
    isTauri
      ? invoke('submit_community_match_stats', { submission })
      : Promise.resolve({ ok: false, message: 'Tryb przeglądarkowy' }),
  fetchCommunityMetaStats: (patch = '16.24') =>
    isTauri
      ? invoke('fetch_community_meta_stats', { patch: String(patch || '16.24') })
      : Promise.resolve({
          ok: false,
          patch: String(patch || '16.24'),
          totalGames: 0,
          augments: [],
          champions: [],
          items: [],
          message: 'Tryb przeglądarkowy'
        }),
  partyRoomSyncLobby: (
    lobbyHash,
    label = 'Gracz',
    maxSlots = 5,
    everyoneCanStart = false,
    avatarUrl = null,
    riotName = null,
    token = null,
    bgSkinId = null,
    discordId = null
  ) =>
    isTauri
      ? invoke('party_room_sync_lobby', {
          lobbyHash: String(lobbyHash || ''),
          label: String(label || 'Gracz'),
          maxSlots: Number(maxSlots || 5),
          everyoneCanStart: Boolean(everyoneCanStart),
          avatarUrl: avatarUrl ? String(avatarUrl) : null,
          riotName: riotName ? String(riotName) : null,
          token: token ? String(token) : null,
          bgSkinId: Number(bgSkinId || 0) >= 1000 ? Number(bgSkinId) : null,
          discordId: discordId ? String(discordId) : null
        })
      : Promise.resolve({ ok: false, denied: false, message: 'Tryb przeglądarkowy', room: null }),
  partyRoomCreate: (
    label = 'Lider',
    maxSlots = 5,
    everyoneCanStart = false,
    avatarUrl = null,
    riotName = null,
    bgSkinId = null,
    discordId = null
  ) =>
    isTauri
      ? invoke('party_room_create', {
          label: String(label || 'Lider'),
          maxSlots: Number(maxSlots || 5),
          everyoneCanStart: Boolean(everyoneCanStart),
          avatarUrl: avatarUrl ? String(avatarUrl) : null,
          riotName: riotName ? String(riotName) : null,
          bgSkinId: Number(bgSkinId || 0) >= 1000 ? Number(bgSkinId) : null,
          discordId: discordId ? String(discordId) : null
        })
      : Promise.resolve({
          ok: true,
          denied: false,
          message: 'OK',
          room: {
            code: 'CH40SH',
            maxSlots: Number(maxSlots || 5),
            locked: false,
            everyoneCanStart: Boolean(everyoneCanStart),
            leaderWhitelist: [],
            actionSeq: 0,
            lastAction: null,
            expiresAt: new Date(Date.now() + 6 * 3600 * 1000).toISOString(),
            mySlot: 1,
            isLeader: true,
            canStart: true,
            memberToken: '0123456789abcdef0123456789abcdef',
            members: [
              {
                slot: 1,
                label: String(label || 'Lider').slice(0, 16),
                ready: true,
                isLeader: true,
                isSelf: true,
                canStart: true,
                avatarUrl: avatarUrl ? String(avatarUrl) : null,
                riotName: riotName ? String(riotName) : null,
                bgSkinId: Number(bgSkinId || 0) >= 1000 ? Number(bgSkinId) : null,
                discordId: null,
                rank: 'free',
                isDev: false
              }
            ]
          }
        }),
  partyRoomJoin: (
    code,
    label = 'Gracz',
    avatarUrl = null,
    riotName = null,
    bgSkinId = null,
    discordId = null
  ) =>
    isTauri
      ? invoke('party_room_join', {
          code: String(code || ''),
          label: String(label || 'Gracz'),
          avatarUrl: avatarUrl ? String(avatarUrl) : null,
          riotName: riotName ? String(riotName) : null,
          bgSkinId: Number(bgSkinId || 0) >= 1000 ? Number(bgSkinId) : null,
          discordId: discordId ? String(discordId) : null
        })
      : Promise.resolve({ ok: false, denied: true, message: 'Tryb przeglądarkowy', room: null }),
  partyRoomPoll: (
    code,
    token,
    ready = null,
    label = null,
    avatarUrl = null,
    riotName = null,
    bgSkinId = null,
    discordId = null
  ) =>
    isTauri
      ? invoke('party_room_poll', {
          code: String(code || ''),
          token: String(token || ''),
          ready: ready === null || ready === undefined ? null : Boolean(ready),
          label: label === null || label === undefined ? null : String(label),
          avatarUrl: avatarUrl ? String(avatarUrl) : null,
          riotName: riotName ? String(riotName) : null,
          bgSkinId: Number(bgSkinId || 0) >= 1000 ? Number(bgSkinId) : null,
          discordId: discordId ? String(discordId) : null
        })
      : Promise.resolve({ ok: false, denied: false, message: 'Tryb przeglądarkowy', room: null }),
  partyRoomAction: (code, token, action) =>
    isTauri
      ? invoke('party_room_action', {
          code: String(code || ''),
          token: String(token || ''),
          action: String(action || '')
        })
      : Promise.resolve({ ok: false, denied: false, message: 'Tryb przeglądarkowy', room: null }),
  partyRoomConfigure: (code, token, { maxSlots = null, locked = null, everyoneCanStart = null, leaderWhitelist = null } = {}) =>
    isTauri
      ? invoke('party_room_configure', {
          code: String(code || ''),
          token: String(token || ''),
          maxSlots: maxSlots === null || maxSlots === undefined ? null : Number(maxSlots),
          locked: locked === null || locked === undefined ? null : Boolean(locked),
          everyoneCanStart: everyoneCanStart === null || everyoneCanStart === undefined ? null : Boolean(everyoneCanStart),
          leaderWhitelist: Array.isArray(leaderWhitelist) ? leaderWhitelist.map(String) : null
        })
      : Promise.resolve({ ok: false, denied: false, message: 'Tryb przeglądarkowy', room: null }),
  partyRoomShareBuild: (code, token, build) =>
    isTauri
      ? invoke('party_room_share_build', {
          code: String(code || ''),
          token: String(token || ''),
          build
        })
      : Promise.resolve({ ok: true, denied: false, message: 'Podgląd: wysłano build do party', room: null }),
  partyRoomLeave: (code, token) =>
    isTauri
      ? invoke('party_room_leave', {
          code: String(code || ''),
          token: String(token || '')
        })
      : Promise.resolve({ ok: true, denied: false, message: 'Opuszczono pokój.', room: null }),
  restartClientUx: () =>
    isTauri
      ? invoke('restart_client_ux')
      : Promise.resolve({ ok: false, message: 'Tryb przeglądarkowy' }),
  windowMinimize: () => (isTauri ? invoke('window_minimize') : Promise.resolve()),
  windowToggleMaximize: () => (isTauri ? invoke('window_toggle_maximize') : Promise.resolve(false)),
  windowSetSize: (width, height) =>
    isTauri
      ? invoke('window_set_size', { width: Number(width), height: Number(height) })
      : Promise.resolve(false),
  windowClose: () => (isTauri ? invoke('window_close') : Promise.resolve()),
  openExternalUrl: (url) =>
    isTauri
      ? invoke('open_external_url', { url: String(url || '') })
      : (window.open(url, '_blank', 'noopener,noreferrer'), Promise.resolve(true)),
  checkForUpdate: (includePrereleases = false) =>
    isTauri
      ? invoke('check_for_update', { includePrereleases: !!includePrereleases })
      : Promise.resolve({
          ok: false,
          currentVersion: APP_VERSION,
          updateAvailable: false,
          hasVerifiedChecksum: false,
          releaseNotes: '',
          message: 'Auto-updater działa w aplikacji desktopowej.'
        }),
  listReleaseHistory: (includePrereleases = false) =>
    isTauri
      ? invoke('list_release_history', { includePrereleases: !!includePrereleases })
      : Promise.resolve({
          ok: true,
          currentVersion: APP_VERSION,
          releases: [
            { tag: `v${APP_VERSION}`, version: APP_VERSION, prerelease: false, publishedAt: '2026-12-28T18:00:00Z', releaseUrl: '', assetSizeBytes: 7940000, hasExe: true, isCurrent: true },
            { tag: 'v0.33.0', version: '0.33.0', prerelease: false, publishedAt: '2026-12-28T17:20:00Z', releaseUrl: '', assetSizeBytes: 7940000, hasExe: true, isCurrent: false },
            { tag: 'v0.32.0', version: '0.32.0', prerelease: false, publishedAt: '2026-12-28T16:40:00Z', releaseUrl: '', assetSizeBytes: 7910000, hasExe: true, isCurrent: false }
          ],
          message: 'Podgląd listy wydań.'
        }),
  installSpecificRelease: (tag, allowInMatch = false, includePrereleases = false) =>
    isTauri
      ? invoke('install_specific_release', {
          tag: String(tag || ''),
          allowInMatch: !!allowInMatch,
          includePrereleases: !!includePrereleases
        })
      : Promise.resolve({ ok: false, restarting: false, message: 'Tryb przeglądarkowy' }),
  installUpdate: (allowInMatch = false) =>
    isTauri
      ? invoke('install_update', { allowInMatch: !!allowInMatch })
      : Promise.resolve({ ok: false, restarting: false, message: 'Tryb przeglądarkowy' }),
  onStateSync: (cb) => safeListen('state:sync', cb),
  onHudSettingsPatch: (cb) => safeListen('hud:settings_patch', cb),
  onOverlayStatus: (cb) => safeListen('overlay:status', cb),
  onLeagueUpdate: (cb) => safeListen('league:update', cb),
  onCardsScanned: (cb) => safeListen('cards:scanned', cb),
  onCardAutoPicked: (cb) => safeListen('card:auto_picked', cb),
  onFavoritesUpdated: (cb) => safeListen('favorites:updated', cb),
  onCursorLeft: (cb) => safeListen('overlay:cursor_left', cb),
  onHotkeyCycleBuild: (cb) => safeListen('hotkey:cycle_build', cb),
  onHotkeyToggleSkillHud: (cb) => safeListen('hotkey:toggle_skill_hud', cb),
  onHotkeyToggleTactical: (cb) => safeListen('hotkey:toggle_tactical', cb),
  onHoverSyncStatus: (cb) => safeListen('hover_sync:status', cb),
  onHoverSyncLines: (cb) => safeListen('hover_sync:lines', cb),
  onLiveXpPct: (cb) => safeListen('hud:xp_pct', cb),
  onSkillBarLock: (cb) => safeListen('hud:skill_bar_lock', cb),
  onUpdaterProgress: (cb) => safeListen('updater:progress', cb)
};
