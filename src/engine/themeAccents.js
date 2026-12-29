/**
 * ChaosHub Elevated Slate Theme & User Color Customization Engine (`v0.60.0`).
 * Presets live in `src/data/themePresets.json`.
 */
import presets from '../data/themePresets.json';

export const SURFACE_PRESETS = presets.surfacePresets || [];
export const SURFACE_STYLES = presets.surfaceStyles || [];
export const ACCENT_PRESETS = presets.accentPresets || [];
export const ARGB_PALETTE = ['#a855f7', '#38bdf8', '#10b981', '#f59e0b', '#f43f5e'];

const PALETTE_HEX = presets.paletteHex || {};
const CHAMP_GROUP_MAP = new Map();
for (const [group, list] of Object.entries(presets.championPalettes || {})) {
  for (const cid of list) CHAMP_GROUP_MAP.set(String(cid).toLowerCase(), group);
}

export function normalizeUiSkin() { return 'obsidian'; }

const isHex6 = (v) => /^#[0-9a-fA-F]{6}$/.test(String(v || '').trim());
const clamp255 = (n) => Math.max(0, Math.min(255, Math.round(n)));
const hexToRgb = (hex) => {
  const s = isHex6(hex) ? hex.trim().slice(1) : '111214';
  return { r: parseInt(s.slice(0, 2), 16), g: parseInt(s.slice(2, 4), 16), b: parseInt(s.slice(4, 6), 16) };
};
const rgbToHex = (r, g, b) =>
  '#' + [clamp255(r), clamp255(g), clamp255(b)].map((v) => v.toString(16).padStart(2, '0')).join('');
const mixHex = (a, b, w = 0.5) => {
  const ca = hexToRgb(a), cb = hexToRgb(b), t = Math.max(0, Math.min(1, w));
  return rgbToHex(ca.r + (cb.r - ca.r) * t, ca.g + (cb.g - ca.g) * t, ca.b + (cb.b - ca.b) * t);
};

export function applyToneToHex(hex, brightness = 100, contrast = 100) {
  const bVal = Math.max(85, Math.min(115, Number(brightness || 100)));
  const cVal = Math.max(90, Math.min(115, Number(contrast || 100)));
  let out = bVal > 100 ? mixHex(hex, '#f4f7fb', ((bVal - 100) / 15) * 0.16)
    : bVal < 100 ? mixHex(hex, '#040508', ((100 - bVal) / 15) * 0.35) : hex;
  if (cVal !== 100) {
    const { r, g, b } = hexToRgb(out);
    const f = cVal / 100;
    out = rgbToHex(42 + (r - 42) * f, 42 + (g - 42) * f, 42 + (b - 42) * f);
  }
  return out;
}

export function resolveSurfaceTokens(settings = {}) {
  const raw = settings.surfacePreset || 'cinematic';
  const presetId = raw === 'graphite' ? 'cinematic' : raw === 'midnight' ? 'elevated_slate' : raw;
  const preset = SURFACE_PRESETS.find((p) => p.id === presetId) || SURFACE_PRESETS[0];
  const br = Number(settings.toneBrightness ?? 100);
  const ct = Number(settings.toneContrast ?? 100);
  const bs = settings.borderStyle || 'hairline';

  let canvas = presetId === 'custom' && isHex6(settings.customCanvasHex) ? settings.customCanvasHex.trim() : preset.canvas;
  let card = presetId === 'custom' ? (isHex6(settings.customCardHex) ? settings.customCardHex.trim() : mixHex(canvas, '#ffffff', 0.055)) : preset.card;
  let elevated = presetId === 'custom' ? mixHex(card, '#ffffff', 0.065) : preset.elevated;
  let subtle = presetId === 'custom' ? mixHex(card, '#ffffff', 0.12) : preset.subtle;

  [canvas, card, elevated, subtle] = [canvas, card, elevated, subtle].map((c) => applyToneToHex(c, br, ct));
  const { r, g, b } = hexToRgb(canvas);
  const isLight = (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.56;
  const bRgb = isLight ? '15, 23, 42' : '255, 255, 255';
  const [a1, a2, a3] = bs === 'strong' ? [0.14, 0.22, 0.32] : bs === 'soft' ? [0.095, 0.15, 0.22] : [0.068, 0.12, 0.18];

  return {
    bg0: canvas, bg1: card, bg2: elevated, bg3: subtle,
    bgHover: mixHex(subtle, isLight ? '#000000' : '#ffffff', 0.06),
    border1: `rgba(${bRgb}, ${a1})`, border2: `rgba(${bRgb}, ${a2})`, border3: `rgba(${bRgb}, ${a3})`,
    text1: isLight ? '#0f172a' : '#f2f3f5', text2: isLight ? '#334155' : '#b5bac1', text3: isLight ? '#64748b' : '#949ba4'
  };
}

export function getChampionAccentHex(champion) {
  if (!champion) return '#a855f7';
  const exact = CHAMP_GROUP_MAP.get(String(champion.id || '').toLowerCase());
  if (exact && PALETTE_HEX[exact]) return PALETTE_HEX[exact];
  const p = (champion.builds || champion.preferredBuilds || [])[0] || '';
  const g = p.startsWith('ap_') ? 'void' : p.includes('enchanter') ? 'emerald' : p.includes('tank') ? 'ice' : p.includes('lethality') ? 'crimson' : p.includes('adc') ? 'gold' : 'hextech';
  return PALETTE_HEX[g] || '#a855f7';
}

export function resolveAccentTheme(accentPreset = 'white', champion = null, _u = false, customHex = '') {
  const norm = ['vodka', 'titanium', 'argb'].includes(accentPreset) ? 'white'
    : accentPreset === 'prismatic' ? 'amethyst' : accentPreset === 'mint' ? 'emerald' : accentPreset;
  const hex = norm === 'custom' && isHex6(customHex) ? customHex.trim()
    : norm === 'champion' ? getChampionAccentHex(champion)
    : ACCENT_PRESETS.find((p) => p.id === norm)?.hex || '#f2f3f5';
  const { r, g, b } = hexToRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return { hex, rgb: `${r}, ${g}, ${b}`, ink: lum > 0.58 ? '#111214' : '#ffffff', soft: `rgba(${r}, ${g}, ${b}, 0.12)`, border: `rgba(${r}, ${g}, ${b}, 0.34)`, glow: `rgba(${r}, ${g}, ${b}, 0.16)` };
}

function applyHexVars(root, hex, explicitInk = null) {
  const { r, g, b } = hexToRgb(hex);
  const ink = explicitInk || ((0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.58 ? '#0b0e14' : '#ffffff');
  const vars = {
    '--cyan': hex, '--accent': hex, '--cyan-soft': `rgba(${r}, ${g}, ${b}, 0.14)`,
    '--accent-soft': `rgba(${r}, ${g}, ${b}, 0.14)`, '--cyan-border': `rgba(${r}, ${g}, ${b}, 0.42)`,
    '--accent-border': `rgba(${r}, ${g}, ${b}, 0.42)`, '--accent-rgb': `${r}, ${g}, ${b}`,
    '--accent-glow': `rgba(${r}, ${g}, ${b}, 0.22)`, '--accent-ink': ink
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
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
  document.documentElement.dataset.surfaceStyle = SURFACE_STYLES.some((s) => s.id === surfaceStyle) ? surfaceStyle : 'obsidian_glow';
  return 'obsidian';
}

export function applyAccentThemeToDocument(accentPreset = 'white', champion = null, _u = false, _s = 'obsidian', customHex = '') {
  if (typeof document === 'undefined') return null;
  document.documentElement.classList.remove('argb-active');
  const theme = resolveAccentTheme(accentPreset, champion, false, customHex);
  applyHexVars(document.documentElement, theme.hex, theme.ink);
  return theme;
}

export function applyThemeToDocument(settings = {}, champion = null) {
  if (typeof document === 'undefined') return null;
  const root = document.documentElement;
  applyUiSkinToDocument('obsidian', settings.surfaceStyle || 'obsidian_pure');
  const t = resolveSurfaceTokens(settings);
  const vars = {
    '--bg-0': t.bg0, '--bg-1': t.bg1, '--bg-2': t.bg2, '--bg-3': t.bg3, '--bg-hover': t.bgHover,
    '--bg-canvas': t.bg0, '--bg-surface': t.bg1, '--bg-elevated': t.bg2, '--bg-subtle': t.bg3,
    '--border-1': t.border1, '--border-2': t.border2, '--border-3': t.border3,
    '--border-subtle': t.border1, '--border-default': t.border2,
    '--text-1': t.text1, '--text-2': t.text2, '--text-3': t.text3,
    '--text-primary': t.text1, '--text-secondary': t.text2, '--text-muted': t.text3
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.dataset.borderStyle = settings.borderStyle || 'hairline';
  root.dataset.radius = settings.uiRadius || 'balanced';
  root.dataset.density = settings.uiDensity || 'comfortable';
  root.dataset.anim = settings.enableUiAnimations === false ? 'eco' : settings.animationLevel || 'full';
  const sc = [90, 100, 110].includes(Number(settings.uiScale || 100)) ? Number(settings.uiScale || 100) : 100;
  root.dataset.uiScale = String(sc);
  root.style.setProperty('--ui-scale', String(sc / 100));
  root.style.setProperty('--radius-card', settings.uiRadius === 'sharp' ? '6px' : settings.uiRadius === 'soft' ? '16px' : '12px');
  root.style.setProperty('--radius-ctrl', settings.uiRadius === 'sharp' ? '4px' : settings.uiRadius === 'soft' ? '12px' : '8px');
  return applyAccentThemeToDocument(settings.accentTheme || 'white', champion, false, 'obsidian', settings.customAccentHex || '');
}
