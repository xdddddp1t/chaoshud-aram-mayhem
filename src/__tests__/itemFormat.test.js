import { describe, it, expect } from 'vitest';
import { parseItemDescription, tokenizeEffectText } from '../utils/itemFormat';

describe('itemFormat', () => {
  it('parses stats (including crit damage) and passive/active effects cleanly', () => {
    const parsed = parseItemDescription(
      '70 pkt. obrażeń od ataku · 25% szansy na trafienie krytyczne · 40% obrażeń trafienia krytycznego · Biernie — Nieskończoność: Zadaje 15% obrażeń fizycznych.'
    );
    expect(parsed.stats.map((s) => s.label)).toEqual(['AD', 'Krytyk', 'Obr. kryt.']);
    expect(parsed.effects).toHaveLength(1);
    expect(parsed.effects[0]).toEqual({
      kind: 'Biernie',
      title: 'Nieskończoność',
      body: 'Zadaje 15% obrażeń fizycznych.'
    });
  });

  it('highlights Polish and English damage/healing tokens without HTML injection', () => {
    const tokens = tokenizeEffectText(
      'Zadaje 80 pkt. obrażenia magiczne oraz 25% obrażeń nieuchronnych i leczy <script>alert(1)</script>.'
    );
    expect(tokens.some((t) => t.kind === 'magic' && t.text.toLowerCase().includes('obrażenia magiczne'))).toBe(true);
    expect(tokens.some((t) => t.kind === 'true' && t.text.toLowerCase().includes('obrażeń nieuchronnych'))).toBe(true);
    expect(tokens.some((t) => t.kind === 'heal' && t.text.toLowerCase().includes('leczy'))).toBe(true);
    // Joined text matches input verbatim (safe for React text nodes, zero raw HTML parsing).
    expect(tokens.map((t) => t.text).join('')).toContain('<script>alert(1)</script>');
  });
});
