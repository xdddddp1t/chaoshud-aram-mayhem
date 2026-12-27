/**
 * ChaosHub Obsidian Black Theme & User-Customizable Accent Engine.
 * Zero forced blue, zero legacy skins — ONE sharp, pure-black architectural design
 * with full user-selectable accent colors and subtle zero-CPU atmospheric effects.
 */

export const SURFACE_STYLES = [
  {
    id: 'obsidian_glow',
    name: 'Obsydian + Poświata',
    desc: 'Głęboka czerń z subtelną poświatą w wybranym przez Ciebie kolorze akcentu.'
  },
  {
    id: 'obsidian_grid',
    name: 'Siatka Taktyczna',
    desc: 'Czysta czerń z delikatną mikrosiatką HUD (0% użycia GPU).'
  },
  {
    id: 'obsidian_pure',
    name: 'Czysty OLED',
    desc: 'Absolutna czerń #050507 bez dodatkowego tła — maksimum kontrastu.'
  }
];

export const UI_SKINS = [
  {
    id: 'obsidian',
    name: 'ChaosHub Obsidian',
    badge: 'v0.11',
    tag: 'Czysta czerń · Własne kolory · Zero blura',
    desc: 'Lekki, ostry interfejs na czystej czerni z pełną personalizacją koloru akcentu.'
  }
];

export function normalizeUiSkin() {
  return 'obsidian';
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

export const ACCENT_PRESETS = [
  { id: 'champion', label: 'Auto (Bohater)', hex: null },
  { id: 'argb', label: 'ARGB Płynny', hex: null },
  { id: 'titanium', label: 'Tytanowy', hex: '#f4f4f5' },
  { id: 'emerald', label: 'Szmaragd', hex: '#10b981' },
  { id: 'hextech', label: 'Złoto Hextech', hex: '#f59e0b' },
  { id: 'crimson', label: 'Karmazyn', hex: '#f43f5e' },
  { id: 'amethyst', label: 'Ametyst', hex: '#a855f7' },
  { id: 'sky', label: 'Błękit', hex: '#38bdf8' },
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

function hexToRgb(hex) {
  const clean = (hex || '#ffffff').replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function getChampionPaletteGroup(champion) {
  if (!champion) return 'emerald';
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
  return PALETTE_HEX[group] || '#10b981';
}

export function resolveAccentTheme(accentPreset = 'champion', champion = null, _unused = false, customHex = '') {
  let hex = '#10b981';
  // Back-compat map for old preset IDs
  const normPreset =
    accentPreset === 'vodka'
      ? 'titanium'
      : accentPreset === 'prismatic'
      ? 'amethyst'
      : accentPreset === 'mint'
      ? 'emerald'
      : accentPreset;

  if (normPreset === 'custom' && /^#[0-9a-f]{6}$/i.test(String(customHex || '').trim())) {
    hex = String(customHex).trim();
  } else if (normPreset === 'champion') {
    hex = getChampionAccentHex(champion);
  } else {
    const found = ACCENT_PRESETS.find((p) => p.id === normPreset);
    hex = found?.hex || '#10b981';
  }
  const { r, g, b } = hexToRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return {
    hex,
    rgb: `${r}, ${g}, ${b}`,
    ink: lum > 0.58 ? '#09090b' : '#ffffff',
    soft: `rgba(${r}, ${g}, ${b}, 0.12)`,
    border: `rgba(${r}, ${g}, ${b}, 0.36)`,
    glow: `rgba(${r}, ${g}, ${b}, 0.20)`
  };
}

export const ARGB_PALETTE = [
  '#10b981',
  '#f59e0b',
  '#f43f5e',
  '#a855f7',
  '#38bdf8'
];

function applyHexVars(root, hex, explicitInk = null) {
  const { r, g, b } = hexToRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const ink = explicitInk || (lum > 0.58 ? '#09090b' : '#ffffff');
  root.style.setProperty('--cyan', hex);
  root.style.setProperty('--cyan-soft', `rgba(${r}, ${g}, ${b}, 0.12)`);
  root.style.setProperty('--cyan-border', `rgba(${r}, ${g}, ${b}, 0.38)`);
  root.style.setProperty('--accent-rgb', `${r}, ${g}, ${b}`);
  root.style.setProperty('--accent-glow', `rgba(${r}, ${g}, ${b}, 0.20)`);
  root.style.setProperty('--accent-ink', ink);
}

export function applyArgbStepToDocument(stepIndex = 0) {
  if (typeof document === 'undefined') return '#10b981';
  const hex = ARGB_PALETTE[Math.abs(stepIndex) % ARGB_PALETTE.length];
  applyHexVars(document.documentElement, hex);
  return hex;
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
