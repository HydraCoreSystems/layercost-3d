import { describe, it, expect } from 'vitest';
import { ALL_PRINTERS, PRINTER_DATA_DATE, searchPrinters, factLines, machineFromLibrary, printerById, brandList } from '../index';
import { censusPrinters } from '../printerRecord';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('bundled printer library', () => {
  it('matches the per brand files exactly, minus desk notes', () => {
    const dir = join(__dirname, '../../../data/printers');
    const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
    const n = files.flatMap((f) => JSON.parse(readFileSync(join(dir, f), 'utf8'))).length;
    expect(ALL_PRINTERS.length).toBe(n);
    expect(JSON.stringify(ALL_PRINTERS)).not.toContain('deskNotes');
  });
  it('passes the strict census with no problems', () => {
    const c = censusPrinters(ALL_PRINTERS);
    expect(c.problems).toEqual([]);
    expect(c.models).toBeGreaterThanOrEqual(100);
    expect(c.brands).toBeGreaterThanOrEqual(25);
    expect(brandList().length).toBe(c.brands);
  });
  it('has a visible data date and no tracking in any link', () => {
    expect(PRINTER_DATA_DATE).toBe('2026-12-10');
    const text = JSON.stringify(ALL_PRINTERS);
    expect(text).not.toMatch(/utm_|msclkid|gad_source|sscid|_sasdk/);
  });
  it('searches by words in any order', () => {
    expect(searchPrinters('bambu a1').map((r) => r.id)).toContain('bambu-a1');
    expect(searchPrinters('mini bambu').map((r) => r.id)).toContain('bambu-a1-mini');
    expect(searchPrinters('zzzz')).toEqual([]);
  });
  it('shows a missing fact as missing, never a default', () => {
    const r = printerById('kingroon-kp3s-3-0')!;
    const lines = factLines(r);
    expect(lines.find((l) => l.label === 'Hotend maximum')!.value).toBeNull();
    expect(lines.find((l) => l.label === 'Build volume')!.sourceUrl).toMatch(/^https:/);
  });
  it('seeds a machine record without inventing unknowns', () => {
    const m = machineFromLibrary(printerById('kingroon-kp3s-3-0')!, new Date('2026-12-10T00:00:00Z'));
    expect(m.hotendMaxC).toBeNull();
    expect(m.enclosure).toBe('unknown');
    expect(m.buildVolumeMm).not.toBeNull();
    expect(m.sources.length).toBeGreaterThan(0);
  });
});
