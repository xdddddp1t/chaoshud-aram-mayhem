import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_NAME, APP_VERSION } from '../utils/appVersion';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

describe('APP_VERSION single-source synchronization', () => {
  it('matches package.json, src-tauri/Cargo.toml, and src-tauri/tauri.conf.json exactly', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const tauriConf = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'src-tauri', 'tauri.conf.json'), 'utf8')
    );
    const cargoToml = fs.readFileSync(path.join(ROOT, 'src-tauri', 'Cargo.toml'), 'utf8');
    const cargoMatch = cargoToml.match(/^version\s*=\s*"([^"]+)"/m);

    expect(APP_NAME).toBe('ChaosHub');
    expect(APP_VERSION).toBe(pkg.version);
    expect(tauriConf.version).toBe(pkg.version);
    expect(cargoMatch?.[1]).toBe(pkg.version);
  });
});
