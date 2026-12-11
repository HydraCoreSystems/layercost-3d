import { describe, it, expect, vi } from 'vitest';
vi.mock('react-native', () => ({ Pressable: 'Pressable', Text: 'Text', View: 'View', TextInput: 'TextInput', Platform: { OS: 'android' } }));
import { ALL_PRINTERS, brandList, printerById } from '../index';
import { listPrinters, commonIds, profileFromLibrary, customProfile, withEnteredNumbers, mergePrinters, PRINTER_NUMBER_FIELDS } from '../picker';
import { priceItem, checkItem } from '../../engine/itemGuard';
import { DEFAULT_CURRENT_QUOTE, DEFAULT_PRINTERS, DEFAULT_SPOOLS } from '../../store/useLayerCostStore';
import { analyzePrintQuote } from '../../engine/pricingEngine';
import { validPrinter } from '../../records/validate';

describe('setup reaches the whole bundled library', () => {
  it('has the audited count', () => {
    expect(ALL_PRINTERS.length).toBeGreaterThanOrEqual(150);
    expect(brandList().length).toBeGreaterThanOrEqual(32);
  });
  it('every record is reachable by brand filter', () => {
    const seen = new Set<string>();
    for (const b of brandList()) for (const r of listPrinters({ query: '', brand: b })) seen.add(r.id);
    expect(seen.size).toBe(ALL_PRINTERS.length);
  });
  it('every record is reachable by searching its own brand and model', () => {
    for (const r of ALL_PRINTERS) {
      expect(listPrinters({ query: `${r.brand} ${r.model}`, brand: null }).some((x) => x.id === r.id)).toBe(true);
    }
  });
  it('the unfiltered list holds every printer, common ones first, no repeats', () => {
    const all = listPrinters({ query: '', brand: null });
    expect(all.length).toBe(ALL_PRINTERS.length);
    expect(new Set(all.map((r) => r.id)).size).toBe(all.length);
    const common = commonIds();
    expect(common.length).toBe(16);
    expect(all.slice(0, common.length).map((r) => r.id)).toEqual(common);
  });
  it('words match in any order and brand filter narrows', () => {
    expect(listPrinters({ query: 'a1 bambu', brand: null }).some((r) => r.id === 'bambu-a1')).toBe(true);
    expect(listPrinters({ query: 'a1', brand: 'Prusa Research' }).every((r) => r.brand === 'Prusa Research')).toBe(true);
  });
});

describe('selected printers carry names only', () => {
  const rec = printerById('bambu-a1')!;
  const p = profileFromLibrary(rec);
  it('no cost number is guessed', () => {
    expect(p.powerWatts).toBe(0); expect(p.purchasePrice).toBe(0); expect(p.lifespanHours).toBe(0); expect(p.maintenancePerHour).toBe(0);
    expect(p.unset).toEqual([...PRINTER_NUMBER_FIELDS]);
    expect(p.libraryId).toBe('bambu-a1');
    expect(validPrinter(p)).toBe(true);
  });
  it('a custom printer is the same, and empty names are refused', () => {
    const c = customProfile('My home built corexy', '', 5)!;
    expect(c.brand).toBe('Custom'); expect(c.unset?.length).toBe(4);
    expect(customProfile('   ', 'x')).toBeNull();
  });
  it('typed numbers are exact and bad entries stay unset', () => {
    const a = withEnteredNumbers(p, { powerWatts: '120', purchasePrice: '399.5', lifespanHours: '0', maintenancePerHour: 'abc' });
    expect(a.powerWatts).toBe(120); expect(a.purchasePrice).toBe(399.5);
    expect(a.unset).toEqual(['lifespanHours', 'maintenancePerHour']);
    const b = withEnteredNumbers(a, { lifespanHours: '5000', maintenancePerHour: '0' });
    expect(b.unset).toBeUndefined();
    expect(b.lifespanHours).toBe(5000); expect(b.maintenancePerHour).toBe(0);
  });
});

describe('selection flows into costing exactly', () => {
  const spool = DEFAULT_SPOOLS[0];
  const base = { ...DEFAULT_CURRENT_QUOTE };
  const lib = profileFromLibrary(printerById('bambu-p1s')!);
  it('is pending until the numbers are entered, with no money shown', () => {
    const q = { ...base, printerId: lib.id };
    const check = checkItem(q, [lib], DEFAULT_SPOOLS);
    expect(check.pending).toContain('printerfacts');
    const r = priceItem(q, [lib], DEFAULT_SPOOLS);
    expect(r.pricing).toBeNull();
    expect(r.reasons.join(' ')).toContain('Nothing is filled in for you');
  });
  it('prices with exactly the entered numbers, and a second printer changes the cost', () => {
    const a = withEnteredNumbers(lib, { powerWatts: '100', purchasePrice: '800', lifespanHours: '4000', maintenancePerHour: '0.1' });
    const b = withEnteredNumbers(profileFromLibrary(printerById('bambu-a1')!), { powerWatts: '100', purchasePrice: '8000', lifespanHours: '4000', maintenancePerHour: '0.1' });
    const q = { ...base, printerId: a.id };
    const ua = analyzePrintQuote(q, a, DEFAULT_SPOOLS).activeUnit;
    const ub = analyzePrintQuote({ ...q, printerId: b.id }, b, DEFAULT_SPOOLS).activeUnit;
    const hrs = ua.printHoursPerUnitEffective;
    expect(ua.printerDepreciationCost).toBeCloseTo((800 / 4000) * hrs, 6);
    expect(ub.printerDepreciationCost).toBeCloseTo((8000 / 4000) * hrs, 6);
    expect(ua.printerMaintenanceCost).toBeCloseTo(0.1 * hrs, 6);
    expect(checkItem(q, [a, b], DEFAULT_SPOOLS).pending).not.toContain('printerfacts');
    expect(spool).toBeTruthy();
  });
});

describe('no sample data in real totals', () => {
  it('untouched samples are dropped when real printers are chosen', () => {
    const added = [profileFromLibrary(printerById('bambu-a1')!), profileFromLibrary(printerById('creality-k1')!)];
    const out = mergePrinters(DEFAULT_PRINTERS, added, DEFAULT_PRINTERS);
    expect(out.map((p) => p.id)).toEqual(added.map((p) => p.id));
  });
  it('an edited sample and an already chosen printer are kept, no duplicates', () => {
    const edited = { ...DEFAULT_PRINTERS[0], purchasePrice: 1 };
    const a = profileFromLibrary(printerById('bambu-a1')!);
    const out = mergePrinters([edited, a], [a], DEFAULT_PRINTERS);
    expect(out.length).toBe(2);
    expect(mergePrinters([edited], [], DEFAULT_PRINTERS)).toEqual([edited]);
  });
});

describe('models added without facts', () => {
  it('are findable and carry no invented specs', () => {
    for (const id of ['creality-ender-3', 'elegoo-centauri-carbon', 'anycubic-kobra-s1', 'sovol-sv07', 'flashforge-adventurer-4']) {
      const r = printerById(id)!;
      expect(r).toBeTruthy();
      expect(Object.keys(r.facts ?? {}).length).toBe(0);
    }
  });
});
