/**
 * VODKA Matte-Carbon Accent Theme Engine + Dynamic Champion Signature Color.
 * All accent colors are carefully tuned for high contrast with #111113 ink on buttons
 * and crisp luminance against #0c0c0e / #141417 carbon surfaces.
 */

export const ACCENT_PRESETS = [
  { id: 'champion', label: 'Auto (ARGB → Bohater)', hex: null },
  { id: 'argb', label: 'ARGB Tęcza', hex: null },
  { id: 'vodka', label: 'VODKA Pure', hex: '#ffffff' },
  { id: 'prismatic', label: 'Prismatic Violet', hex: '#c084fc' },
  { id: 'mint', label: 'Cyber Mint', hex: '#34d399' },
  { id: 'crimson', label: 'Crimson Pro', hex: '#fb7185' }
];

const CHAMPION_PALETTES = {
  // Ice / Freljord / Water -> Crisp Ice Cyan (#38bdf8)
  ice: [
    'Anivia', 'Ashe', 'Lissandra', 'Sejuani', 'Braum', 'Nunu', 'Trundle', 'Olaf',
    'Volibear', 'Tryndamere', 'Gragas', 'Nami', 'Fizz', 'Nilah', 'AurelionSol',
    'Ryze', 'Xerath', 'Ezreal', 'Hecarim', 'Kindred', 'Taric', 'Janna', 'Sona'
  ],
  // Void / Shadow / Arcane Violet (#c084fc)
  void: [
    'Malzahar', 'Kassadin', 'Kaisa', 'Velkoz', 'Belveth', 'Chogath', 'Khazix', 'KogMaw',
    'Reksai', 'Syndra', 'Morgana', 'Evelynn', 'Vex', 'Veigar', 'Viktor', 'Leblanc',
    'Lulu', 'Jhin', 'Aphelios', 'Varus', 'Alune', 'Skarner', 'Jax', 'Shaco', 'Kennen'
  ],
  // Shadow Isles / Poison / Emerald (#34d399)
  emerald: [
    'Thresh', 'Viego', 'Karthus', 'Mordekaiser', 'Kalista', 'Yorick', 'Maokai', 'Gwen',
    'Akali', 'Singed', 'Twitch', 'Cassiopeia', 'Zac', 'Amumu', 'Pyke', 'Nautilus',
    'Urgot', 'Renata', 'Zeri', 'Akshan', 'Karma', 'Ivern', 'Milio', 'MasterYi'
  ],
  // Fire / Blood / Noxus Crimson (#fb7185)
  crimson: [
    'Brand', 'Annie', 'Aatrox', 'Darius', 'Swain', 'Vladimir', 'Samira', 'Katarina',
    'Zed', 'Briar', 'Draven', 'Sion', 'Kled', 'Riven', 'Yasuo', 'Yone', 'Kayn',
    'Shyvana', 'Ornn', 'Smolder', 'Ambessa', 'Mel', 'Talon', 'Naafiri', 'Rumble',
    'MissFortune', 'Graves', 'LeeSin', 'Vi', 'Jinx', 'Lucian', 'Caitlyn'
  ],
  // Solar / Shurima / Demacia Gold (#fbbf24)
  gold: [
    'Azir', 'Leona', 'Kayle', 'Lux', 'Sivir', 'Sett', 'Garen', 'JarvanIV', 'XinZhao',
    'Pantheon', 'Renekton', 'Nasus', 'Rammus', 'Taliyah', 'Ksante', 'Rell', 'Bard',
    'Heimerdinger', 'Corki', 'Teemo', 'Tristana', 'Poppy', 'Galio', 'Malphite', 'Alistar'
  ],
  // Blossom / Spirit / Starlight Pink (#f472b6)
  rose: [
    'Ahri', 'Seraphine', 'Neeko', 'Zoe', 'Yuumi', 'Soraka', 'Hwei', 'Aurora',
    'Lillia', 'Xayah', 'Rakan', 'Irelia', 'Fiora', 'Qiyana', 'Gnar', 'Nidalee', 'Zyra'
  ],
  // Hextech / Bilgewater / Cyber Cyan (#22d3ee)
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

const CHAMP_COLOR_MAP = new Map();
for (const [group, ids] of Object.entries(CHAMPION_PALETTES)) {
  for (const id of ids) {
    CHAMP_COLOR_MAP.set(id.toLowerCase(), PALETTE_HEX[group]);
  }
}

function hexToRgb(hex) {
  const clean = (hex || '#ffffff').replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function getChampionAccentHex(champion) {
  if (!champion) return '#38bdf8';
  const exact = CHAMP_COLOR_MAP.get(String(champion.id || '').toLowerCase());
  if (exact) return exact;

  // Smart fallback based on champion's primary build archetype
  const primary = (champion.builds || champion.preferredBuilds || [])[0] || '';
  if (primary.startsWith('ap_')) return '#c084fc';
  if (primary.includes('enchanter')) return '#34d399';
  if (primary.includes('tank')) return '#38bdf8';
  if (primary.includes('lethality')) return '#fb7185';
  if (primary.includes('adc')) return '#fbbf24';
  return '#22d3ee';
}

export function resolveAccentTheme(accentPreset = 'vodka', champion = null) {
  let hex = '#ffffff';
  if (accentPreset === 'champion') {
    hex = getChampionAccentHex(champion);
  } else {
    const found = ACCENT_PRESETS.find((p) => p.id === accentPreset);
    hex = found?.hex || '#ffffff';
  }
  const { r, g, b } = hexToRgb(hex);
  return {
    hex,
    rgb: `${r}, ${g}, ${b}`,
    soft: `rgba(${r}, ${g}, ${b}, 0.12)`,
    border: `rgba(${r}, ${g}, ${b}, 0.38)`,
    glow: `rgba(${r}, ${g}, ${b}, 0.24)`
  };
}

export const ARGB_PALETTE = [
  '#38bdf8', // Cyber Blue
  '#c084fc', // Prismatic Violet
  '#f472b6', // Blossom Rose
  '#fbbf24', // Solar Gold
  '#34d399'  // Emerald Mint
];

function applyHexVars(root, hex) {
  const { r, g, b } = hexToRgb(hex);
  root.style.setProperty('--cyan', hex);
  root.style.setProperty('--cyan-soft', `rgba(${r}, ${g}, ${b}, 0.12)`);
  root.style.setProperty('--cyan-border', `rgba(${r}, ${g}, ${b}, 0.38)`);
  root.style.setProperty('--accent-rgb', `${r}, ${g}, ${b}`);
  root.style.setProperty('--accent-glow', `rgba(${r}, ${g}, ${b}, 0.24)`);
}

export function applyArgbStepToDocument(stepIndex = 0) {
  if (typeof document === 'undefined') return '#38bdf8';
  const hex = ARGB_PALETTE[Math.abs(stepIndex) % ARGB_PALETTE.length];
  applyHexVars(document.documentElement, hex);
  return hex;
}

export function applyAccentThemeToDocument(
  accentPreset = 'champion',
  champion = null,
  useArgbIdle = false
) {
  if (typeof document === 'undefined') return null;
  const root = document.documentElement;
  const isArgb = accentPreset === 'argb' || (accentPreset === 'champion' && useArgbIdle);
  root.classList.toggle('argb-active', isArgb);
  if (isArgb) {
    applyHexVars(root, ARGB_PALETTE[0]);
    return { hex: ARGB_PALETTE[0], argb: true };
  }
  const theme = resolveAccentTheme(accentPreset, champion);
  applyHexVars(root, theme.hex);
  return theme;
}
