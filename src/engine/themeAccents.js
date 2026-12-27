/**
 * ChaosHub v0.20.0 Elevated Slate Theme & Full User Color Customization Engine.
 * Supports lighter, legible surface presets + custom Canvas/Card/Accent hex colors
 * + JS-baked Brightness & Contrast (ZERO CSS `filter:` so transparent overlay click-through never breaks!).
 */

export const SURFACE_PRESETS = [
  {
    id: 'elevated_slate',
    name: 'Slate (Domyślny)',
    desc: 'Jaśniejszy, czytelny grafitowy ciemny z ostrymi krawędziami.',
    canvas: '#0f131c',
    card: '#171c28',
    elevated: '#202738',
    subtle: '#293247',
    border: '#303b52',
    borderStrong: '#43516e'
  },
  {
    id: 'graphite',
    name: 'Grafit Studio',
    desc: 'Neutralny, miękki grafit o wyższej jasności — idealny na długie sesje.',
    canvas: '#14171d',
    card: '#1d222b',
    elevated: '#272e3a',
    subtle: '#313948',
    border: '#3a4456',
    borderStrong: '#4e5b73'
  },
  {
    id: 'midnight',
    name: 'Północny Indygo',
    desc: 'Subtelna granatowo-indygo głębia inspirowana nowoczesnym klientem gry.',
    canvas: '#0d1221',
    card: '#151c31',
    elevated: '#1e2742',
    subtle: '#283354',
    border: '#313f66',
    borderStrong: '#46588a'
  },
  {
    id: 'oled_black',
    name: 'Czysty OLED',
    desc: 'Głęboka czerń #07080c dla fanów maksymalnego kontrastu.',
    canvas: '#07080c',
    card: '#10121a',
    elevated: '#181c26',
    subtle: '#222736',
    border: '#282f40',
    borderStrong: '#3b455c'
  },
  {
    id: 'custom',
    name: 'Własne kolory',
    desc: 'Wybierz samodzielnie kolor tła i kolor paneli poniżej.',
    canvas: '#0f131c',
    card: '#171c28',
    elevated: '#202738',
    subtle: '#293247',
    border: '#303b52',
    borderStrong: '#43516e'
  }
];

export const SURFACE_STYLES = [
  {
    id: 'obsidian_glow',
    name: 'Subtelna poświata',
    desc: 'Delikatna poświata w Twoim kolorze akcentu u góry ekranu.'
  },
  {
    id: 'obsidian_grid',
    name: 'Mikrosiatka HUD',
    desc: 'Czyste tło z lekką mikrosiatką (0% obciążenia GPU).'
  },
  {
    id: 'obsidian_pure',
    name: 'Gładkie tło',
    desc: 'Jednolita powierzchnia bez dodatkowych efektów w tle.'
  }
];

export const UI_SKINS = [
  {
    id: 'obsidian',
    name: 'ChaosHub v0.20',
    badge: 'v0.20',
    tag: 'Elevated Slate · Edytor Kolorów · Zero blura',
    desc: 'Czytelny, nowoczesny interfejs z pełnym edytorem kolorów tła, paneli i akcentu.'
  }
];

export function normalizeUiSkin() {
  return 'obsidian';
}

export const ACCENT_PRESETS = [
  { id: 'champion', label: 'Auto (Bohater)', hex: null },
  { id: 'argb', label: 'ARGB Płynny', hex: null },
  { id: 'amethyst', label: 'Chaos Fiolet', hex: '#a855f7' },
  { id: 'emerald', label: 'Szmaragd', hex: '#10b981' },
  { id: 'sky', label: 'Błękit', hex: '#38bdf8' },
  { id: 'hextech', label: 'Złoto Hextech', hex: '#f59e0b' },
  { id: 'crimson', label: 'Karmazyn', hex: '#f43f5e' },
  { id: 'titanium', label: 'Tytanowy', hex: '#e2e8f0' },
  { id: 'custom', label: 'Własny kolor', hex: null }
];

const CHAMPION_PALETTES = {
  ice: [
    'Anivia', 'Ashe', 'Lissandra', 'Sejuani', 'Braum', 'Nunu', 'Trundle', 'Olaf',
    'Volibear', 'Tryndamere', 'Gragas', 'Nami', 'Fizz', 'Nilah', 'AurelionSol',
    'Ryze', 'Xerath', 'Ezreal', 'Hecarim', 'Kindred', 'Taric', 'Janna', 'Sona'
  ],
  void: [
    'Malzahar', 'Kassadin', 'Kaisa', 'Velkoz', 'Belveth', 'Chogath', 'Khazix', 'KogMaw',
    'Reksai', 'Syndra', 'Morgana', 'Evelynn', 'Vex', 'Veigar', 'Viktor', 'Leblanc',
    'Lulu', 'Jhin', 'Aphelios', 'Varus', 'Alune', 'Skarner', 'Jax', 'Shaco', 'Kennen'
  ],
  emerald: [
    'Thresh', 'Viego', 'Karthus', 'Mordekaiser', 'Kalista', 'Yorick', 'Maokai', 'Gwen',
    'Akali', 'Singed', 'Twitch', 'Cassiopeia', 'Zac', 'Amumu', 'Pyke', 'Nautilus',
    'Urgot', 'Renata', 'Zeri', 'Akshan', 'Karma', 'Ivern', 'Milio', 'MasterYi'
  ],
  crimson: [
    'Brand', 'Annie', 'Aatrox', 'Darius', 'Swain', 'Vladimir', 'Samira', 'Katarina',
    'Zed', 'Briar', 'Draven', 'Sion', 'Kled', 'Riven', 'Yasuo', 'Yone', 'Kayn',
    'Shyvana', 'Ornn', 'Smolder', 'Ambessa', 'Mel', 'Talon', 'Naafiri', 'Rumble',
    'MissFortune', 'Graves', 'LeeSin', 'Vi', 'Jinx', 'Lucian', 'Caitlyn'
  ],
  gold: [
    'Azir', 'Leona', 'Kayle', 'Lux', 'Sivir', 'Sett', 'Garen', 'JarvanIV', 'XinZhao',
    'Pantheon', 'Renekton', 'Nasus', 'Rammus', 'Taliyah', 'Ksante', 'Rell', 'Bard',
    'Heimerdinger', 'Corki', 'Teemo', 'Tristana', 'Poppy', 'Galio', 'Malphite', 'Alistar'
  ],
  rose: [
    'Ahri', 'Seraphine', 'Neeko', 'Zoe', 'Yuumi', 'Soraka', 'Hwei', 'Aurora',
    'Lillia', 'Xayah', 'Rakan', 'Irelia', 'Fiora', 'Qiyana', 'Gnar', 'Nidalee', 'Zyra'
  ],
  hextech: [
    'Jayce', 'Ekko', 'Orianna', 'Blitzcrank', 'Camille', 'Zilean', 'TwistedFate',
    'Gangplank', 'Illaoi', 'TahmKench', 'Shen', 'Udyr', 'Warwick', 'DrMundo', 'Rengar'
  ]
};

const PALETTE_HEX = {
  ice: '#38bdf8',
  void: '#c084fc',
  emerald: '#34d399',
  crimson: '#fb7185',
  gold: '#f59e0b',
  rose: '#f472b6',
  hextech: '#22d3ee'
};

const CHAMP_GROUP_MAP = new Map();
for (const [group, ids] of Object.entries(CHAMPION_PALETTES)) {
  for (const id of ids) {
    CHAMP_GROUP_MAP.set(id.toLowerCase(), group);
  }
}

function clampByte(n) {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function isHex6(str) {
  return /^#[0-9a-f]{6}$/i.test(String(str || '').trim());
}

function hexToRgb(hex) {
  const clean = (hex || '#ffffff').replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgbToHex(r, g, b) {
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('')
  );
}

function mixHex(hexA, hexB, weightB = 0.5) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex(
    a.r + (b.r - a.r) * w,
    a.g + (b.g - a.g) * w,
    a.b + (b.b - a.b) * w
  );
}

/**
 * Pure-JS brightness (85..115) & contrast (90..115) tone adjustment.
 * Avoids CSS `filter: brightness()` which breaks WebView2 transparent overlay click-through!
 */
export function applyToneToHex(hex, brightness = 100, contrast = 100) {
  const bVal = Math.max(85, Math.min(115, Number(brightness || 100)));
  const cVal = Math.max(90, Math.min(115, Number(contrast || 100)));
  let out = hex;
  if (bVal > 100) {
    out = mixHex(out, '#f4f7fb', ((bVal - 100) / 15) * 0.16);
  } else if (bVal < 100) {
    out = mixHex(out, '#040508', ((100 - bVal) / 15) * 0.35);
  }
  if (cVal !== 100) {
    const { r, g, b } = hexToRgb(out);
    const pivot = 42; // keeps dark surfaces crisp & bright text readable
    const factor = cVal / 100;
    out = rgbToHex(
      pivot + (r - pivot) * factor,
      pivot + (g - pivot) * factor,
      pivot + (b - pivot) * factor
    );
  }
  return out;
}

export function resolveSurfaceTokens(settings = {}) {
  const presetId = settings.surfacePreset || 'elevated_slate';
  const preset = SURFACE_PRESETS.find((p) => p.id === presetId) || SURFACE_PRESETS[0];
  const brightness = Number(settings.toneBrightness ?? 100);
  const contrast = Number(settings.toneContrast ?? 100);

  let canvas = preset.canvas;
  let card = preset.card;
  let elevated = preset.elevated;
  let subtle = preset.subtle;
  let border = preset.border;
  let borderStrong = preset.borderStrong;

  if (presetId === 'custom') {
    canvas = isHex6(settings.customCanvasHex) ? settings.customCanvasHex.trim() : '#0f131c';
    card = isHex6(settings.customCardHex) ? settings.customCardHex.trim() : mixHex(canvas, '#ffffff', 0.055);
    elevated = mixHex(card, '#ffffff', 0.065);
    subtle = mixHex(card, '#ffffff', 0.12);
    border = mixHex(card, '#cbd5e1', 0.16);
    borderStrong = mixHex(card, '#e2e8f0', 0.28);
  }

  canvas = applyToneToHex(canvas, brightness, contrast);
  card = applyToneToHex(card, brightness, contrast);
  elevated = applyToneToHex(elevated, brightness, contrast);
  subtle = applyToneToHex(subtle, brightness, contrast);
  border = applyToneToHex(border, brightness, contrast);
  borderStrong = applyToneToHex(borderStrong, brightness, contrast);

  const { r, g, b } = hexToRgb(canvas);
  const canvasLum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const isLightCanvas = canvasLum > 0.56;

  return {
    bg0: canvas,
    bg1: card,
    bg2: elevated,
    bg3: subtle,
    bgHover: isLightCanvas ? mixHex(subtle, '#000000', 0.06) : mixHex(subtle, '#ffffff', 0.06),
    border1: border,
    border2: borderStrong,
    border3: isLightCanvas ? mixHex(borderStrong, '#000000', 0.18) : mixHex(borderStrong, '#ffffff', 0.16),
    text1: isLightCanvas ? '#0f172a' : '#f4f7fb',
    text2: isLightCanvas ? '#334155' : '#c5cedb',
    text3: isLightCanvas ? '#64748b' : '#93a0b5'
  };
}

function getChampionPaletteGroup(champion) {
  if (!champion) return 'void';
  const exact = CHAMP_GROUP_MAP.get(String(champion.id || '').toLowerCase());
  if (exact) return exact;
  const primary = (champion.builds || champion.preferredBuilds || [])[0] || '';
  if (primary.startsWith('ap_')) return 'void';
  if (primary.includes('enchanter')) return 'emerald';
  if (primary.includes('tank')) return 'ice';
  if (primary.includes('lethality')) return 'crimson';
  if (primary.includes('adc')) return 'gold';
  return 'hextech';
}

export function getChampionAccentHex(champion) {
  const group = getChampionPaletteGroup(champion);
  return PALETTE_HEX[group] || '#a855f7';
}

export function resolveAccentTheme(accentPreset = 'champion', champion = null, _unused = false, customHex = '') {
  let hex = '#a855f7';
  const normPreset =
    accentPreset === 'vodka'
      ? 'titanium'
      : accentPreset === 'prismatic'
      ? 'amethyst'
      : accentPreset === 'mint'
      ? 'emerald'
      : accentPreset;

  if (normPreset === 'custom' && isHex6(customHex)) {
    hex = String(customHex).trim();
  } else if (normPreset === 'champion') {
    hex = getChampionAccentHex(champion);
  } else {
    const found = ACCENT_PRESETS.find((p) => p.id === normPreset);
    hex = found?.hex || '#a855f7';
  }
  const { r, g, b } = hexToRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return {
    hex,
    rgb: `${r}, ${g}, ${b}`,
    ink: lum > 0.58 ? '#0b0e14' : '#ffffff',
    soft: `rgba(${r}, ${g}, ${b}, 0.14)`,
    border: `rgba(${r}, ${g}, ${b}, 0.42)`,
    glow: `rgba(${r}, ${g}, ${b}, 0.22)`
  };
}

export const ARGB_PALETTE = [
  '#a855f7',
  '#38bdf8',
  '#10b981',
  '#f59e0b',
  '#f43f5e'
];

function applyHexVars(root, hex, explicitInk = null) {
  const { r, g, b } = hexToRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const ink = explicitInk || (lum > 0.58 ? '#0b0e14' : '#ffffff');
  root.style.setProperty('--cyan', hex);
  root.style.setProperty('--accent', hex);
  root.style.setProperty('--cyan-soft', `rgba(${r}, ${g}, ${b}, 0.14)`);
  root.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, 0.14)`);
  root.style.setProperty('--cyan-border', `rgba(${r}, ${g}, ${b}, 0.42)`);
  root.style.setProperty('--accent-border', `rgba(${r}, ${g}, ${b}, 0.42)`);
  root.style.setProperty('--accent-rgb', `${r}, ${g}, ${b}`);
  root.style.setProperty('--accent-glow', `rgba(${r}, ${g}, ${b}, 0.22)`);
  root.style.setProperty('--accent-ink', ink);
}

export function applyArgbStepToDocument(stepIndex = 0) {
  if (typeof document === 'undefined') return '#a855f7';
  const hex = ARGB_PALETTE[Math.abs(stepIndex) % ARGB_PALETTE.length];
  applyHexVars(document.documentElement, hex);
  return hex;
}

export function applyUiSkinToDocument(_uiSkin = 'obsidian', surfaceStyle = 'obsidian_glow') {
  if (typeof document === 'undefined') return 'obsidian';
  document.documentElement.dataset.uiSkin = 'obsidian';
  const validSurface = SURFACE_STYLES.some((s) => s.id === surfaceStyle)
    ? surfaceStyle
    : 'obsidian_glow';
  document.documentElement.dataset.surfaceStyle = validSurface;
  return 'obsidian';
}

export function applyAccentThemeToDocument(
  accentPreset = 'champion',
  champion = null,
  useArgbIdle = false,
  _uiSkin = 'obsidian',
  customHex = ''
) {
  if (typeof document === 'undefined') return null;
  const root = document.documentElement;
  const isArgb = accentPreset === 'argb' || (accentPreset === 'champion' && useArgbIdle);
  root.classList.toggle('argb-active', isArgb);
  if (isArgb) {
    applyHexVars(root, ARGB_PALETTE[0]);
    return { hex: ARGB_PALETTE[0], argb: true };
  }
  const theme = resolveAccentTheme(accentPreset, champion, false, customHex);
  applyHexVars(root, theme.hex, theme.ink);
  return theme;
}

/**
 * Master theme applier used by BOTH desktop `App.jsx` and transparent `OverlayRoot.jsx`.
 * Writes inline surface & accent CSS custom properties in one tick (overlay stays transparent!).
 */
export function applyThemeToDocument(settings = {}, champion = null, useArgbIdle = false) {
  if (typeof document === 'undefined') return null;
  const root = document.documentElement;
  applyUiSkinToDocument('obsidian', settings.surfaceStyle || 'obsidian_glow');
  const tokens = resolveSurfaceTokens(settings);

  root.style.setProperty('--bg-0', tokens.bg0);
  root.style.setProperty('--bg-1', tokens.bg1);
  root.style.setProperty('--bg-2', tokens.bg2);
  root.style.setProperty('--bg-3', tokens.bg3);
  root.style.setProperty('--bg-hover', tokens.bgHover);
  root.style.setProperty('--bg-canvas', tokens.bg0);
  root.style.setProperty('--bg-surface', tokens.bg1);
  root.style.setProperty('--bg-elevated', tokens.bg2);
  root.style.setProperty('--bg-subtle', tokens.bg3);
  root.style.setProperty('--border-1', tokens.border1);
  root.style.setProperty('--border-2', tokens.border2);
  root.style.setProperty('--border-3', tokens.border3);
  root.style.setProperty('--border-subtle', tokens.border1);
  root.style.setProperty('--border-default', tokens.border2);
  root.style.setProperty('--text-1', tokens.text1);
  root.style.setProperty('--text-2', tokens.text2);
  root.style.setProperty('--text-3', tokens.text3);
  root.style.setProperty('--text-primary', tokens.text1);
  root.style.setProperty('--text-secondary', tokens.text2);
  root.style.setProperty('--text-muted', tokens.text3);

  return applyAccentThemeToDocument(
    settings.accentTheme || 'champion',
    champion,
    useArgbIdle,
    'obsidian',
    settings.customAccentHex || ''
  );
}
