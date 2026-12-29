import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { isVerifiedDev, isVerifiedDevRank, normalizeRank } from '../utils/rankUtils';

describe('rankSecurity (zero client-side DEV spoofing)', () => {
  it('NEVER grants DEV badge from raw discordId alone', () => {
    const spoofed = {
      slot: 1,
      label: 'Spoofer',
      discordId: '852669917454139482',
      rank: 'free',
      isDev: false
    };
    expect(isVerifiedDev(spoofed)).toBe(false);
    expect(isVerifiedDev({ discordId: '852669917454139482' })).toBe(false);
    expect(isVerifiedDevRank('free')).toBe(false);
    expect(isVerifiedDevRank('premium')).toBe(false);
    expect(isVerifiedDevRank('852669917454139482')).toBe(false);
  });

  it('grants DEV badge ONLY when server-verified isDev or rank === dev', () => {
    expect(isVerifiedDev({ isDev: true, rank: 'dev' })).toBe(true);
    expect(isVerifiedDev({ isDev: false, rank: 'dev' })).toBe(true);
    expect(isVerifiedDevRank('dev')).toBe(true);
    expect(normalizeRank('DEV')).toBe('dev');
    expect(normalizeRank('premium_promo')).toBe('premium_promo');
    expect(normalizeRank('admin')).toBe('free');
  });

  it('contains zero hardcoded DEV Discord ID checks in UI components or bridge', () => {
    const root = path.resolve(import.meta.dirname, '..');
    const files = [
      'App.jsx',
      'bridge.js',
      'components/PartyLobbyStage.jsx',
      'components/SettingsTab.jsx'
    ];
    for (const rel of files) {
      const content = fs.readFileSync(path.join(root, rel), 'utf8');
      expect(content, `${rel} must not hardcode DEV discord ID`).not.toContain('852669917454139482');
    }
  });
});
