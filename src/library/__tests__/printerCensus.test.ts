import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { censusPrinters, meetsLaunchTargets, validatePrinterRecord, type PrinterModelRecord } from '../printerRecord';

const src = (url = 'https://example-maker.test/spec') => ({ sourceUrl: url, accessed: '2026-12-10' });
function rec(over: Partial<PrinterModelRecord> & { id: string }): PrinterModelRecord {
  return {
    brand: 'TestMaker', model: over.id, revisionOf: null, revisionNote: null, technology: 'fdm',
    reviewer: 'desk', reviewedOn: '2026-12-10',
    facts: {
      buildVolumeMm: { value: { x: 256, y: 256, z: 256 }, ...src() },
      hotendMaxC: { value: 300, ...src() }, bedMaxC: { value: 100, ...src() },
      nozzleDiametersMm: { value: [0.4], ...src() }, enclosure: { value: 'enclosed', ...src() },
      makerMaterials: { value: ['PLA', 'PETG'], ...src() },
    },
    ...over,
  } as PrinterModelRecord;
}

describe('printer record validation (fixtures, not real printers)', () => {
  it('accepts a complete sourced record', () => expect(validatePrinterRecord(rec({ id: 'testmaker-a1' }))).toEqual([]));
  it('rejects unsourced, non https, banned and out of range facts', () => {
    const bad = rec({ id: 'testmaker-b1' });
    bad.facts.hotendMaxC = { value: 9000, ...src() };
    bad.facts.bedMaxC = { value: 60, sourceUrl: 'http://x.test', accessed: '2026-12-10' };
    bad.facts.enclosure = { value: 'open', sourceUrl: 'https://github.com/SoftFever/OrcaSlicer/blob/main/resources/profiles/x.json', accessed: '2026-12-10' };
    bad.facts.nozzleDiametersMm = { value: [], ...src() };
    const codes = validatePrinterRecord(bad).map((p) => p.code);
    expect(codes).toEqual(expect.arrayContaining(['hotend_out_of_range', 'source_not_https', 'source_banned', 'nozzle_out_of_range']));
  });
  it('rejects app store and endorsement wording, and a revision with no note', () => {
    const r = rec({ id: 'testmaker-c1', model: 'Official Certified X', revisionOf: 'testmaker-a1' });
    r.facts.multicolorSlots = { value: 4, sourceUrl: 'https://apps.apple.com/app/x', accessed: '2026-12-10' };
    const codes = validatePrinterRecord(r).map((p) => p.code);
    expect(codes).toEqual(expect.arrayContaining(['endorsement_wording', 'revision_needs_note', 'source_banned']));
  });
});

describe('strict census', () => {
  it('counts a base model once, ignores revisions and bundles, and flags duplicates', () => {
    const a = rec({ id: 'testmaker-a1', model: 'A1' });
    const rev = rec({ id: 'testmaker-a1-rev2', model: 'A1', revisionOf: 'testmaker-a1', revisionNote: 'Larger bed' });
    const dup = rec({ id: 'testmaker-a1-combo', model: 'A1' });
    const b = rec({ id: 'other-b1', brand: 'Other', model: 'B1' });
    const c = census([a, rev, dup, b]);
    expect(c.models).toBe(2);
    expect(c.brands).toBe(2);
    expect(c.duplicates).toHaveLength(1);
    expect(c.problems.map((p) => p.code)).toContain('duplicate_model');
  });
  it('core percent drops when a core field is missing and missing is counted by field', () => {
    const a = rec({ id: 'm-a' });
    const b = rec({ id: 'm-b' });
    delete (b.facts as any).enclosure;
    const c = census([a, b]);
    expect(c.corePercent).toBe(50);
    expect(c.missingByField.enclosure).toBe(1);
  });
  it('launch targets never round up', () => {
    const list = Array.from({ length: 99 }, (_, i) => rec({ id: `b${i % 25}-m${i}`, brand: `Brand${i % 25}`, model: `M${i}` }));
    expect(meetsLaunchTargets(census(list))).toBe(false);
    list.push(rec({ id: 'b0-m99', brand: 'Brand0', model: 'M99' }));
    expect(meetsLaunchTargets(census(list))).toBe(true);
  });
});
const census = censusPrinters;

describe('shipped library in data/printers', () => {
  const dir = join(__dirname, '../../../data/printers');
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')) : [];
  it('reports counts and has no validation problems', () => {
    const all: PrinterModelRecord[] = files.flatMap((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
    const c = censusPrinters(all);
    // eslint-disable-next-line no-console
    console.log(`PRINTER CENSUS files=${files.length} records=${c.records} models=${c.models} brands=${c.brands} core=${c.corePercent}% problems=${c.problems.length}`);
    if (c.problems.length) console.log(c.problems.slice(0, 40));
    expect(c.problems).toEqual([]);
  });
});
