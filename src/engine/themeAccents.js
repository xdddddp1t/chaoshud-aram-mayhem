/**
 * ChaosHUD Multi-Skin & Accent Theme Engine + Dynamic Champion Signature Color.
 * Supports 4 distinct desktop skins (`atelier`, `classic`, `porcelain`, `obsidian`)
 * and automatically adapts accent contrast for both dark carbon/OLED and light porcelain paper.
 */

export const UI_SKINS = [
  {
    id: 'atelier',
    name: 'Atelier',
    badge: 'Nowy',
    tag: 'Sidebar · Linear Pro',
    desc: 'Lewy panel nawigacji, 1px światło krawędzi i dużo oddechu.'
  },
  {
    id: 'classic',
    name: 'Klasyczny',
    badge: 'v3.8',
    tag: 'VODKA · Skośny Carbon',
    desc: 'Poprzedni styl z górnym paskiem, kursywą i skośnymi kartami.'
  },
  {
    id: 'porcelain',
    name: 'Porcelana',
    badge: 'Jasny',
    tag: 'Ciepły Papier · Studio',
    desc: 'Jasne kartki na ciepłym tle z automatycznym kontrastem tuszu.'
  },
  {
    id: 'obsidian',
    name: 'Obsidian',
    badge: 'AMOLED',
    tag: 'Prawy Dock · Bento #000',
    desc: 'Czysta czerń OLED, bezramkowe kafelki i prawy panel taktyczny.'
  }
];

const VALID_SKIN_IDS = new Set(UI_SKINS.map((s) => s.id));

export function normalizeUiSkin(skin) {
  return VALID_SKIN_IDS.has(skin) ? skin : 'atelier';
}

export function applyUiSkinToDocument(uiSkin = 'atelier') {
  if (typeof document === 'undefined') return 'atelier';
  const clean = normalizeUiSkin(uiSkin);
  document.documentElement.dataset.uiSkin = clean;
  return clean;
}

export const ACCENT_PRESETS = [
  { id: 'champion', label: 'Auto (ARGB → Bohater)', hex: null },
  { id: 'argb', label: 'ARGB Tęcza', hex: null },
  { id: 'vodka', label: 'Pure Contrast', hex: '#ffffff', lightHex: '#181715' },
  { id: 'prismatic', label: 'Prismatic Violet', hex: '#c084fc', lightHex: '#7c3aed' },
  { id: 'mint', label: 'Cyber Mint', hex: '#34d399', lightHex: '#059669' },
  { id: 'crimson', label: 'Crimson Pro', hex: '#fb7185', lightHex: '#e11d48' },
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
  gold: '#fbbf24',
  rose: '#f472b6',
  hextech: '#22d3ee'
};

// Daylight-calibrated high-contrast equivalents for light Porcelain paper surfaces
const LIGHT_PALETTE_HEX = {
  ice: '#0284c7',
  void: '#7c3aed',
  emerald: '#059669',
  crimson: '#e11d48',
  gold: '#b45309',
  rose: '#db2777',
  hextech: '#0891b2'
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
  if (!champion) return 'ice';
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

export function getChampionAccentHex(champion, isLight = false) {
  const group = getChampionPaletteGroup(champion);
  return isLight ? LIGHT_PALETTE_HEX[group] || '#0284c7' : PALETTE_HEX[group] || '#38bdf8';
}

export function resolveAccentTheme(
  accentPreset = 'vodka',
  champion = null,
  isLight = false,
  customHex = ''
) {
  let hex = isLight ? '#181715' : '#ffffff';
  if (accentPreset === 'custom' && /^#[0-9a-f]{6}$/i.test(String(customHex || '').trim())) {
    hex = String(customHex).trim();
  } else if (accentPreset === 'champion') {
    hex = getChampionAccentHex(champion, isLight);
  } else {
    const found = ACCENT_PRESETS.find((p) => p.id === accentPreset);
    hex = isLight ? found?.lightHex || '#181715' : found?.hex || '#ffffff';
  }
  const { r, g, b } = hexToRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return {
    hex,
    rgb: `${r}, ${g}, ${b}`,
    ink: lum > 0.58 ? '#111113' : '#ffffff',
    soft: `rgba(${r}, ${g}, ${b}, ${isLight ? 0.1 : 0.12})`,
    border: `rgba(${r}, ${g}, ${b}, ${isLight ? 0.34 : 0.38})`,
    glow: `rgba(${r}, ${g}, ${b}, ${isLight ? 0.16 : 0.24})`
  };
}

export const ARGB_PALETTE = [
  '#38bdf8',
  '#c084fc',
  '#f472b6',
  '#fbbf24',
  '#34d399'
];

export const LIGHT_ARGB_PALETTE = [
  '#0284c7',
  '#7c3aed',
  '#db2777',
  '#b45309',
  '#059669'
];

function applyHexVars(root, hex, isLight = false, explicitInk = null) {
  const { r, g, b } = hexToRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const ink = explicitInk || (lum > 0.58 ? '#111113' : '#ffffff');
  root.style.setProperty('--cyan', hex);
  root.style.setProperty('--cyan-soft', `rgba(${r}, ${g}, ${b}, ${isLight ? 0.1 : 0.12})`);
  root.style.setProperty('--cyan-border', `rgba(${r}, ${g}, ${b}, ${isLight ? 0.34 : 0.38})`);
  root.style.setProperty('--accent-rgb', `${r}, ${g}, ${b}`);
  root.style.setProperty('--accent-glow', `rgba(${r}, ${g}, ${b}, ${isLight ? 0.16 : 0.24})`);
  root.style.setProperty('--accent-ink', ink);
}

export function applyArgbStepToDocument(stepIndex = 0, uiSkin = 'atelier') {
  if (typeof document === 'undefined') return '#38bdf8';
  const isLight = uiSkin === 'porcelain';
  const palette = isLight ? LIGHT_ARGB_PALETTE : ARGB_PALETTE;
  const hex = palette[Math.abs(stepIndex) % palette.length];
  applyHexVars(document.documentElement, hex, isLight);
  return hex;
}

export function applyAccentThemeToDocument(
  accentPreset = 'champion',
  champion = null,
  useArgbIdle = false,
  uiSkin = 'atelier',
  customHex = ''
) {
  if (typeof document === 'undefined') return null;
  const root = document.documentElement;
  const isLight = uiSkin === 'porcelain';
  const isArgb = accentPreset === 'argb' || (accentPreset === 'champion' && useArgbIdle);
  root.classList.toggle('argb-active', isArgb);
  if (isArgb) {
    const palette = isLight ? LIGHT_ARGB_PALETTE : ARGB_PALETTE;
    applyHexVars(root, palette[0], isLight);
    return { hex: palette[0], argb: true };
  }
  const theme = resolveAccentTheme(accentPreset, champion, isLight, customHex);
  applyHexVars(root, theme.hex, isLight, theme.ink);
  return theme;
}
