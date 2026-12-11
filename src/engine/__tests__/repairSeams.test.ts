import { describe, it, expect, vi } from 'vitest';
vi.mock('react-native', () => ({ Pressable: 'Pressable', Text: 'Text', View: 'View' }));
import React from 'react';
import { buildImportedQuote, pendingFor, quantityLocked } from '../importSeam';
import { checkItem, auctionFloorFor } from '../itemGuard';
import { analyzePrintQuote, type FilamentSpool, type PrinterProfile, type PrintQuoteInput } from '../pricingEngine';
import { calculateThreeTierPricing, getMarketplacePreset } from '../marketplaceFees';
import { receiptFromGcode } from '../sliceReceipt';
import { parseSlicerPreviewText, pastedMaterial } from '../slicerParser';
import { spoolPerKg } from '../format';
import { backupSizeRefusal } from '../fileGuard';
import { DEFAULT_CURRENT_QUOTE, DEFAULT_PRINTERS, DEFAULT_SPOOLS, DEFAULT_CATALOG } from '../../store/useLayerCostStore';
import { buildBackup, readBackup } from '../../records/backup';
import { editSale, saleEntry, type LedgerJob } from '../../records/ledger';
import { newOutcome } from '../../perks/perks';
import { ErrorBoundary } from '../../ui/ErrorBoundary';
import { migrateSave, readExtras } from '../../records/migrations';

const printers: PrinterProfile[] = [{ id: 'p1', name: 'Bambu Lab P1S', brand: 'Bambu', powerWatts: 100, purchasePrice: 800, lifespanHours: 4000, maintenancePerHour: 0.1 }];
const spool = (id: string, material: string, price = 20, w = 1000): FilamentSpool => ({ id, name: id, brand: 'x', material: material as never, colorName: 'c', colorHex: '#000', spoolPrice: price, spoolWeightGrams: w, remainingGrams: w, lowStockThresholdGrams: 100 });
const spools = [spool('a', 'PLA')];
const gcode = ['; printer_model = Prusa MK4', '; filament_type = PLA', '; filament used [g] = 50.00', '; total filament used [g] = 50.00', '; estimated printing time (normal mode) = 1h 0m 0s'].join('\n');
const receipt = (receiptFromGcode(gcode, 'a.gcode', gcode.length) as any).receipt;

describe('unmatched printer import', () => {
  const prior: PrintQuoteInput = { ...DEFAULT_CURRENT_QUOTE, pricingMode: 'customPrice', customRetailPrice: 99, feeOverride: { percentFee: 0.01, fixedFee: 0 } as never, printerId: 'p1' };
  const { quote } = buildImportedQuote(receipt, { printers, spools, prior, newId: 'n1' });
  it('does not keep the prior printer', () => {
    expect(quote.printerId).toBe('');
    expect(pendingFor(quote, printers, spools)).toContain('printer');
  });
  it('does not carry the old test price or fee rates', () => {
    expect(quote.customRetailPrice).toBe(0);
    expect(quote.pricingMode).not.toBe('customPrice');
    expect(quote.feeOverride ?? null).toBeNull();
  });
  it('names every inherited pricing value', () => {
    const text = (quote.importAssumptions || []).join(' ');
    for (const w of ['Electricity', 'Labor', 'Wholesale multiplier', 'Sales channel', 'Pricing mode', 'did not name a printer']) expect(text).toContain(w);
  });
  it('the shared guard blocks every money screen', () => {
    const c = checkItem(quote, printers, spools);
    expect(c.ready).toBe(false);
    expect(c.printer).toBeNull();
  });
});

describe('deleted spool in catalog and sale', () => {
  const item: PrintQuoteInput = { ...DEFAULT_CATALOG[0], printerId: 'p1', filamentSlots: [{ ...DEFAULT_CATALOG[0].filamentSlots[0], spoolId: 'gone' }] };
  it('the catalog guard says not priced, with no first spool fallback', () => {
    const c = checkItem(item, printers, spools);
    expect(c.ready).toBe(false);
    expect(c.pending).toContain('spool:1');
  });
  it('a deleted printer is not replaced by the first printer', () => {
    const c = checkItem({ ...item, printerId: 'missing' }, printers, spools);
    expect(c.printer).toBeNull();
    expect(c.ready).toBe(false);
  });
  it('a missing time blocks a sale and a finish', () => {
    const c = checkItem({ ...DEFAULT_CATALOG[0], printerId: 'p1', printHoursPerUnit: 0, printMinutesPerUnit: 0, filamentSlots: [{ ...DEFAULT_CATALOG[0].filamentSlots[0], spoolId: 'a' }] }, printers, spools);
    expect(c.pending).toContain('time');
  });
});

describe('ledger edit', () => {
  const base = saleEntry({ productName: 'Cup', sku: 's', marketplaceName: 'Etsy', units: 2, gross: 30, fees: 3, unitCost: 5 }) as any;
  const job: LedgerJob = { ...base, id: 'j1', dateIso: '2026-12-01T00:00:00Z' };
  it('keeps the unit cost and recomputes profit', () => {
    const e = editSale(job, { units: 4, gross: 60, fees: 6 }) as LedgerJob;
    expect(e.id).toBe('j1');
    expect(e.productionCost).toBe(20);
    expect(e.netProfit).toBe(34);
  });
  it('rejects bad entries and production entries', () => {
    expect('error' in (editSale(job, { units: 0, gross: 1, fees: 0 }) as any)).toBe(true);
    expect('error' in (editSale({ ...job, kind: 'production' }, { units: 1, gross: 1, fees: 0 }) as any)).toBe(true);
  });
});

describe('backup validation', () => {
  const state = { printers: DEFAULT_PRINTERS, spools: DEFAULT_SPOOLS, hardware: [], catalog: [], completedJobs: [], settings: {}, currentQuote: DEFAULT_CURRENT_QUOTE };
  const withExtras = (x: Record<string, unknown>) => buildBackup({ ...state, ...x });
  it('a good backup reads and applies', () => {
    const r = readBackup(withExtras({ outcomes: [newOutcome(receipt, 'worked', null, new Date('2026-12-01'))], sliceReceipts: [receipt] }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      const m = migrateSave(r.data);
      expect(m.ok).toBe(true);
      const ex = readExtras((m as any).save);
      expect(ex.sliceReceipts).toHaveLength(1);
      expect(ex.outcomes).toHaveLength(1);
    }
  });
  it('a damaged receipt rejects the whole backup', () => {
    const bad = { ...receipt, totalGrams: { value: 'lots', provenance: 'read' } };
    const r = readBackup(withExtras({ sliceReceipts: [bad] }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('damaged');
  });
  it.each([
    ['machines', [{ id: 'm' }]], ['spoolRecords', [42]], ['briefs', ['x']], ['jobLedger', [{ id: 'l', kind: 'wat' }]], ['outcomes', [{ id: 'o' }]],
  ])('rejects a bad %s list', (key, value) => {
    const r = readBackup(withExtras({ [key]: value }));
    expect(r.ok).toBe(false);
  });
  it('rejects a ledger sale with bad deductions', () => {
    const r = readBackup(withExtras({ completedJobs: [{ id: 'j', dateIso: 'd', productName: 'p', unitsSold: 1, totalGramsDeducted: 0, grossRevenue: 1, platformFees: 0, productionCost: 0, netProfit: 1, deductions: [{ spoolId: 3 }] }] }));
    expect(r.ok).toBe(false);
  });
  it('local saved state drops damaged extras instead of crashing', () => {
    const ex = readExtras({ outcomes: [{ id: 'bad' }, newOutcome(receipt, 'broke', null, new Date('2026-12-01'))] } as never);
    expect(ex.outcomes).toHaveLength(1);
  });
  it('size is checked before reading, and an unknown size is refused', () => {
    expect(backupSizeRefusal(undefined)).toMatch(/could not tell/);
    expect(backupSizeRefusal(30 * 1048576)).toMatch(/up to 25 MB/);
    expect(backupSizeRefusal(1000)).toBeNull();
  });
});

describe('auction floor', () => {
  const unit = analyzePrintQuote({ ...DEFAULT_CURRENT_QUOTE, printerId: DEFAULT_PRINTERS[0].id }, DEFAULT_PRINTERS[0], DEFAULT_SPOOLS).activeUnit;
  it('uses the named room fees whatever channel the item is saved with', () => {
    const etsy = { ...DEFAULT_CURRENT_QUOTE, marketplaceId: 'etsy' } as PrintQuoteInput;
    const cash = { ...DEFAULT_CURRENT_QUOTE, marketplaceId: 'cash' } as PrintQuoteInput;
    expect(auctionFloorFor(unit, etsy, 'whatnot').floor).toBe(auctionFloorFor(unit, cash, 'whatnot').floor);
    const w = calculateThreeTierPricing(unit, { ...etsy, marketplaceId: 'whatnot', feeOverride: null } as PrintQuoteInput);
    expect(auctionFloorFor(unit, etsy, 'whatnot').breakEven).toBeCloseTo(w.breakEvenPrice, 6);
    expect(auctionFloorFor(unit, etsy, 'whatnot').roomName).toBe(getMarketplacePreset('whatnot').shortName);
  });
});

describe('rounding never lands below the target', () => {
  const unit = analyzePrintQuote({ ...DEFAULT_CURRENT_QUOTE, printerId: DEFAULT_PRINTERS[0].id }, DEFAULT_PRINTERS[0], DEFAULT_SPOOLS).activeUnit;
  const modes: Array<Partial<PrintQuoteInput>> = [];
  for (const m of ['multiplier', 'targetProfit', 'targetMargin', 'customPrice'] as const)
    for (const mp of ['etsy', 'whatnot', 'cash', 'ebay']) modes.push({ pricingMode: m, marketplaceId: mp, retailMultiplier: 3.37, targetNetProfitPerUnit: 7.213, targetMarginPercent: 37, customRetailPrice: 10.991 });
  it.each(modes.map((m, i) => [i, m] as const))('mode %#', (_i, m) => {
    const q = { ...DEFAULT_CURRENT_QUOTE, ...m } as PrintQuoteInput;
    const p = calculateThreeTierPricing(unit, q);
    expect(p.suggestedRoundedRetailPrice).toBeGreaterThanOrEqual(p.retailEvaluation.listingPrice - 1e-9);
  });
  it('a target of 10.991 becomes 11.99, not 10.99', () => {
    const q = { ...DEFAULT_CURRENT_QUOTE, pricingMode: 'customPrice', customRetailPrice: 10.991, marketplaceId: 'cash' } as PrintQuoteInput;
    expect(calculateThreeTierPricing(unit, q).suggestedRoundedRetailPrice).toBeCloseTo(11.99, 6);
  });
  it('a bad multiplier says what was used', () => {
    const q = { ...DEFAULT_CURRENT_QUOTE, pricingMode: 'multiplier', retailMultiplier: NaN, wholesaleMultiplier: 0 } as PrintQuoteInput;
    const notes = calculateThreeTierPricing(unit, q).priceNotes.join(' ');
    expect(notes).toMatch(/retail multiplier was not a usable number, so 3.2/);
    expect(notes).toMatch(/wholesale multiplier was not a usable number, so 2.0/);
  });
});

describe('pasted plate and pasted material', () => {
  it('a pasted plate locks quantity like a sliced one', () => {
    const { quote } = buildImportedQuote({ fileName: 'Pasted slicer text', printSeconds: 3600, slots: [{ material: null, grams: 40 }] } as any, { printers, spools, prior: DEFAULT_CURRENT_QUOTE, newId: 'p' });
    expect(quote.sliceReceiptId ?? null).toBeNull();
    expect(quantityLocked(quote)).toBe(true);
    expect(quantityLocked({ sliceReceiptId: null, importAssumptions: null })).toBe(false);
  });
  it('never guesses material', () => {
    expect(pastedMaterial('Model: 40 g\nTotal time: 1h')).toBeNull();
    expect(pastedMaterial('Material: PETG\nModel: 40 g')).toBe('PETG');
  });
  it('the letters pa inside the word part are not nylon', () => {
    const p = parseSlicerPreviewText('Part weight: 40 g\nTime: 1h');
    expect(p.filaments[0].material).not.toBe('PA-CF');
  });
  it('an unlabeled duration is not read as a time', () => {
    expect(parseSlicerPreviewText('Model: 40 g\n3h of fun').printHours).toBe(0);
    expect(parseSlicerPreviewText('Model: 40 g\nPrinting time: 2h 5m').printHours).toBe(2);
  });
});

describe('gcode limits and positions', () => {
  it('a bad gram value keeps its slot unknown and later grams do not shift', () => {
    const g = ['; filament_type = PLA;PETG;ASA', '; filament used [g] = 10, abc, 30', '; estimated printing time (normal mode) = 1h 0m 0s'].join('\n');
    const r = (receiptFromGcode(g, 'a.gcode', g.length) as any).receipt;
    expect(r.slots[0].grams.value).toBe(10);
    expect(r.slots[1].grams.value).toBeNull();
    expect(r.slots[2].grams.value).toBe(30);
    expect(r.totalGrams.value).toBeNull();
  });
  it('absurd values are refused', () => {
    const g = ['; filament used [g] = 9999999', '; total filament used [g] = 9999999', '; estimated printing time (normal mode) = 9999d 0h 0m 0s'].join('\n');
    const res = receiptFromGcode(g, 'a.gcode', g.length) as any;
    if (res.ok) {
      expect(res.receipt.totalGrams.value).toBeNull();
      expect(res.receipt.printSeconds.value).toBeNull();
    } else expect(res.ok).toBe(false);
  });
});

describe('small seams', () => {
  it('spool label price per kg for a non kilogram spool', () => {
    expect(spoolPerKg(10, 500)).toBeCloseTo(20, 6);
    expect(spoolPerKg(25, 2000)).toBeCloseTo(12.5, 6);
    expect(spoolPerKg(10, 0)).toBeNull();
  });
  it('an outcome with the same id replaces, and the id is deterministic', () => {
    const a = newOutcome(receipt, 'worked', null, new Date('2026-12-01'), 'k');
    const b = newOutcome(receipt, 'broke', null, new Date('2026-12-02'), 'k');
    expect(a.id).toBe(b.id);
    const list = [b, ...[a].filter((o) => o.id !== b.id)];
    expect(list).toHaveLength(1);
    expect(list[0].result).toBe('broke');
  });
  it('the error boundary shows a way out and a reset', () => {
    expect(ErrorBoundary.getDerivedStateFromError()).toEqual({ failed: true });
    const b = new ErrorBoundary({ children: null, onReset: () => {} });
    b.state = { failed: true };
    const tree = JSON.stringify(b.render());
    expect(tree).toContain('Try again');
    expect(tree).toContain('Clear shop data on this device');
    const ok = new ErrorBoundary({ children: 'fine' });
    expect(ok.render()).toBe('fine');
  });
});
