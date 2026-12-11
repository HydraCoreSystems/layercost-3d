import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FILAMENT_PACK, FILAMENT_ROWS, searchFilaments, DROP_REASON_TEXT } from '../filaments';

describe('filament snapshot', () => {
  it('counts add up and name every drop reason', () => {
    const c = FILAMENT_PACK.counts;
    const dropped = Object.values(c.dropped).reduce((a, b) => a + b, 0);
    expect(c.kept + dropped).toBe(c.rawFilaments);
    expect(c.kept).toBe(FILAMENT_ROWS.length);
    for (const k of Object.keys(c.dropped)) expect(DROP_REASON_TEXT[k]).toBeTruthy();
  });
  it('every kept row passes the quality rules', () => {
    for (const r of FILAMENT_ROWS) {
      expect(r.densityGcm3).toBeGreaterThanOrEqual(0.8);
      expect(r.densityGcm3).toBeLessThanOrEqual(2.5);
      expect(r.printC[0]).toBeLessThanOrEqual(r.printC[1]);
      expect(r.weightsG.length).toBeGreaterThan(0);
    }
  });
  it('carries a pinned commit and the license that matches the shipped text', () => {
    expect(FILAMENT_PACK.commit).toMatch(/^[0-9a-f]{40}$/);
    const text = readFileSync(join(__dirname, '../ofd-LICENSE.txt'));
    expect(createHash('sha256').update(text).digest('hex')).toBe(FILAMENT_PACK.licenseFileSha256);
    expect(FILAMENT_PACK.license).toBe('MIT');
  });
  it('searches by words in any order', () => {
    const first = FILAMENT_ROWS[0];
    expect(searchFilaments(`${first.material} ${first.brand}`).length).toBeGreaterThan(0);
    expect(searchFilaments('zzzzqqq')).toEqual([]);
  });
});
