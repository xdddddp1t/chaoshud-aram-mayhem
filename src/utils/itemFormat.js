/**
 * Shared League of Legends item description parser & damage/stat highlighter (`v0.69.3`).
 * Splits repaired `items.json` descriptions strictly on ` · ` top-level separators
 * (never breaking inline prose) and returns XSS-safe structured tokens.
 */
export const STAT_MATCHERS = [
  { re: /^(\d+%?)\s*(?:pkt\.\s*)?(?:obrażeń od ataku|attack damage)/i, stat: 'ad', short: 'AD' },
  { re: /^(\d+%?)\s*(?:pkt\.\s*)?(?:mocy umiejętności|ability power)/i, stat: 'ap', short: 'AP' },
  { re: /^(\d+%?)\s*(?:pkt\.\s*)?(?:zdrowia|health)(?!\s*(?:bazowej|regen))/i, stat: 'hp', short: 'HP' },
  { re: /^(\d+%?)\s*(?:prędkości ataku|attack speed)/i, stat: 'as', short: 'AS' },
  { re: /^(\d+%?)\s*(?:jedn\.\s*)?(?:przyspieszenia umiejętności|ability haste)/i, stat: 'ah', short: 'AH' },
  { re: /^(\d+%?)\s*(?:pkt\.\s*)?(?:pancerza|armor)(?!\s*pen)/i, stat: 'armor', short: 'Pancerz' },
  { re: /^(\d+%?)\s*(?:pkt\.\s*)?(?:odporności na magię|magic resist)/i, stat: 'mr', short: 'MR' },
  { re: /^(\d+%?)\s*(?:szansy na trafienie krytyczne|critical strike)/i, stat: 'crit', short: 'Krytyk' },
  { re: /^(\d+%?)\s*(?:obrażeń trafienia krytycznego|critical strike damage)/i, stat: 'crit', short: 'Obr. kryt.' },
  { re: /^(\d+%?)\s*(?:pkt\.\s*)?(?:prędkości ruchu|move(?:ment)? speed)/i, stat: 'ms', short: 'MS' },
  { re: /^(\d+%?)\s*(?:pkt\.\s*)?(?:destrukcji|lethality)/i, stat: 'lethality', short: 'Lethality' },
  { re: /^(\d+%?)\s*(?:przebicia pancerza|armor pen)/i, stat: 'lethality', short: 'Armor Pen' },
  { re: /^(\d+%?)\s*(?:pkt\.\s*)?(?:przebicia odporności na magię|magic pen)/i, stat: 'mpen', short: 'Magic Pen' },
  { re: /^(\d+%?)\s*(?:kradzieży życia|life steal)/i, stat: 'lifesteal', short: 'Kradzież życia' },
  { re: /^(\d+%?)\s*(?:wszechwampiryzmu|omnivamp)/i, stat: 'omnivamp', short: 'Omnivamp' },
  { re: /^(\d+%?)\s*(?:pkt\.\s*)?(?:many|mana)/i, stat: 'mana', short: 'Mana' },
  { re: /^(\d+%?)\s*(?:podstawowej|bazowej)\s*regeneracji\s*many/i, stat: 'mana', short: 'Regen many' },
  { re: /^(\d+%?)\s*(?:siły leczenia i tarcz|heal and shield)/i, stat: 'heal', short: 'Lecz./Tarcze' },
  { re: /^(\d+%?)\s*(?:podstawowej|bazowej)\s*regeneracji\s*zdrowia/i, stat: 'heal', short: 'Regen HP' },
  { re: /^(\d+%?)\s*(?:nieustępliwości|tenacity)/i, stat: 'tenacity', short: 'Tenacity' }
];

export function parseItemDescription(plainDesc) {
  const raw = String(plainDesc || '').trim();
  if (!raw) return { stats: [], effects: [], fallbackText: '' };

  const tokens = raw
    .split(/\s*·\s*/)
    .map((t) => t.trim())
    .filter(Boolean);
  const stats = [];
  const effects = [];

  for (const tok of tokens) {
    const effMatch = tok.match(/^(Biernie|Użycie|Passive|Active)(?:\s*[—–-]\s*([^:]+?))?\s*:\s*(.+)$/i);
    if (effMatch) {
      const kind = /użycie|active/i.test(effMatch[1]) ? 'Użycie' : 'Biernie';
      const title = (effMatch[2] || '').trim();
      const body = (effMatch[3] || '').trim();
      if (body && body !== '.') {
        effects.push({ kind, title, body });
      }
      continue;
    }

    if (effects.length === 0) {
      let matched = null;
      for (const m of STAT_MATCHERS) {
        const hit = tok.match(m.re);
        if (hit) {
          matched = { stat: m.stat, value: hit[1], label: m.short };
          break;
        }
      }
      if (matched) {
        stats.push(matched);
        continue;
      }
    }

    if (tok.length >= 4 && tok !== '.') {
      effects.push({ kind: 'Efekt', title: '', body: tok });
    }
  }

  return {
    stats,
    effects,
    fallbackText: stats.length === 0 && effects.length === 0 ? raw : ''
  };
}

const HIGHLIGHT_RE =
  /(obraże(?:ń|nia|nie|niem)\s+magiczn\w*|magic damage|obraże(?:ń|nia|nie|niem)\s+fizyczn\w*|physical damage|obraże(?:ń|nia|nie|niem)\s+nieuchronn\w*|true damage|lecz(?:y|enie|enia|ąc\w*)|uzdrawia\w*|tarcz[ęyaeęą]\w*|odnawia\w*|heal(?:s|ing)?|shield(?:s)?|\+\d+%?\s*(?:AP|AD|HP|MR|Pancerza|Armor)|\d+(?:[.,]\d+)?%|\b\d+(?:[.,]\d+)?\s*(?:sek\.|s\.|pkt\.))/gi;

export function tokenizeEffectText(text) {
  const src = String(text || '');
  if (!src) return [];
  const out = [];
  let lastIdx = 0;
  HIGHLIGHT_RE.lastIndex = 0;
  let m;
  while ((m = HIGHLIGHT_RE.exec(src)) !== null) {
    if (m.index > lastIdx) {
      out.push({ text: src.slice(lastIdx, m.index), kind: 'plain' });
    }
    const tok = m[0];
    const lower = tok.toLowerCase();
    let kind = 'num';
    if (lower.includes('magiczn') || lower.includes('magic')) kind = 'magic';
    else if (lower.includes('fizyczn') || lower.includes('physical')) kind = 'physical';
    else if (lower.includes('nieuchronn') || lower.includes('true')) kind = 'true';
    else if (
      lower.includes('lecz') ||
      lower.includes('uzdraw') ||
      lower.includes('tarcz') ||
      lower.includes('odnaw') ||
      lower.includes('heal') ||
      lower.includes('shield')
    ) {
      kind = 'heal';
    }
    out.push({ text: tok, kind });
    lastIdx = m.index + tok.length;
  }
  if (lastIdx < src.length) {
    out.push({ text: src.slice(lastIdx), kind: 'plain' });
  }
  return out;
}
