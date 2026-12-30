import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import championsData from '../data/champions.json';
import itemsData from '../data/items.json';

const ITEMS_V2_PATH = path.resolve(
  import.meta.dirname,
  '..',
  '..',
  'src-tauri',
  'data_v2',
  'items_v2.json'
);
const CHAMPS_V1_PATH = path.resolve(import.meta.dirname, '..', 'data', 'champions.json');

describe('aramgg.com single-source item builds in src/data/champions.json', () => {
  const itemsV2 = JSON.parse(fs.readFileSync(ITEMS_V2_PATH, 'utf8')).items;
  const rawChamps = fs.readFileSync(CHAMPS_V1_PATH, 'utf8');

  it('contains zero Riot-forbidden winrate / pickrate / sample fields', () => {
    for (const forbidden of ['winRate', 'win_rate', 'pickRate', 'pick_rate', 'sampleSize', '% WR']) {
      expect(rawChamps).not.toContain(forbidden);
    }
  });

  it('provides 1 clean aramgg.com build for all 173 champions validated against items_v2.json', () => {
    expect(championsData.champions.length).toBe(173);

    for (const ch of championsData.champions) {
      expect(Array.isArray(ch.championBuilds), `${ch.id}.championBuilds`).toBe(true);
      expect(ch.championBuilds.length, `${ch.id} should have exactly 1 aramgg build`).toBe(1);

      const b = ch.championBuilds[0];
      expect(b.source).toBe('aramgg.com');
      expect(championsData.buildTemplates[b.id], `${ch.id} template ${b.id}`).toBeDefined();
      expect(b.starter.length, `${ch.id}.starter`).toBeGreaterThanOrEqual(1);
      expect(b.boots.length, `${ch.id}.boots`).toBeGreaterThanOrEqual(1);
      expect(b.core.length, `${ch.id}.core`).toBe(6);
      expect(b.situational.length, `${ch.id}.situational`).toBeGreaterThanOrEqual(2);

      const allKeys = [...b.starter, ...b.boots, ...b.core, ...b.situational];
      for (const k of allKeys) {
        const it1 = itemsData.items[k];
        expect(it1, `${ch.id} references unknown item key '${k}'`).toBeDefined();
        const numId = String(it1.id);
        const it2 = itemsV2[numId];
        expect(it2, `${ch.id} item '${k}' (${numId}) missing in items_v2.json`).toBeDefined();
        expect(it2.isVoucherOrArenaOnly, `${ch.id} item ${numId} must not be voucher`).toBe(false);
        const n = Number(numId);
        expect(n >= 220000 && n <= 220013, `${ch.id} item ${numId} in voucher range`).toBe(false);
      }
    }
  });
});
