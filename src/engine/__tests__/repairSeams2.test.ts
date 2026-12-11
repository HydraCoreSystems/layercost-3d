import { describe, it, expect, vi } from 'vitest';
vi.mock('react-native', () => ({ Pressable: 'Pressable', Text: 'Text', View: 'View', Platform: { OS: 'android' } }));
vi.mock('expo-print', () => ({ printToFileAsync: vi.fn(async (_options: { html: string }) => ({ uri: 'file:///test.pdf' })) }));
vi.mock('expo-sharing', () => ({ isAvailableAsync: async () => false }));
vi.mock('expo-file-system', () => ({ File: class {} }));
import { strToU8, zipSync } from 'fflate';
import { priceItem, auctionFloorFor, checkItem } from '../itemGuard';
import { sheetRows } from '../sheetRows';
import { pendingFor, buildImportedQuote } from '../importSeam';
import { receiptFromFile, receiptFromGcode } from '../sliceReceipt';
import { calculateThreeTierPricing, presetForQuote } from '../marketplaceFees';
import { analyzePrintQuote, type PrintQuoteInput } from '../pricingEngine';
import { generateMarketplaceListingCopy } from '../../services/listingGenerator';
import { canEditQuoteFees, quoteWithAvailableChannel, type QuoteTierPolicy } from '../../services/tierGates';
import { exportCatalogCheatSheetPdf, exportSingleQuotePdf } from '../../services/pdfExport';
import { printToFileAsync } from 'expo-print';
import { typedHttps, localBase } from '../../connectors/moonraker';
import { ceilCent } from '../format';
import { readBackup, buildBackup } from '../../records/backup';
import { applyDeductions, editProduction, groupDeductions, reviewProductionEdit, restoreDeductions, type LedgerJob } from '../../records/ledger';
import { DEFAULT_CURRENT_QUOTE, DEFAULT_PRINTERS, DEFAULT_SPOOLS, DEFAULT_CATALOG, DEFAULT_HARDWARE } from '../../store/useLayerCostStore';
import { PRIVACY_POLICY_TEXT } from '../../services/iapService';

const printer = DEFAULT_PRINTERS[0];
const spool = DEFAULT_SPOOLS[0];
const ready: PrintQuoteInput = { ...DEFAULT_CURRENT_QUOTE, printerId: printer.id, printHoursPerUnit: 1, printMinutesPerUnit: 0, assumptionsPending: false, importAssumptions: undefined, sliceReceiptId: undefined,
  filamentSlots: [{ slotIndex: 1, spoolId: spool.id, modelGramsPerUnit: 20, supportGramsPerUnit: 0, purgeGramsPerPlate: 0 }] };

describe('tier-aware calculator, catalog and PDF pricing', () => {
  const policy: QuoteTierPolicy = { tier: 'free' };
  const solo = { ...ready, productName: 'Solo job', plateQuantity: 1, marketplaceId: 'cash',
    shippingActualCost: 3, filamentSlots: [{ ...ready.filamentSlots[0], purgeGramsPerPlate: 5 }] };
  const twoSlots = { ...solo, productName: 'Two slot job', filamentSlots: [
    solo.filamentSlots[0], { ...solo.filamentSlots[0], slotIndex: 2, purgeGramsPerPlate: 9 },
  ] };
  const pdf = { paid: false, shopName: 'Shop', footer: '' };
  const printed = vi.mocked(printToFileAsync);

  it.each([
    { spoolId: 'deleted-spool' },
    { modelGramsPerUnit: 0, supportGramsPerUnit: 0, purgeGramsPerPlate: 0, gramsUnknown: true },
  ])('keeps a pending second slot out of the catalog money and the master sheet', async (patch) => {
    printed.mockClear();
    const pending = { ...twoSlots, filamentSlots: [twoSlots.filamentSlots[0], { ...twoSlots.filamentSlots[1], ...patch }] };
    const card = priceItem(pending, DEFAULT_PRINTERS, DEFAULT_SPOOLS, policy);
    expect(card.check.pending.length).toBeGreaterThan(0);
    expect(card.reasons.join(' ')).toMatch(/slot 2/i);
    expect(card.reasons.join(' ')).toMatch(/allows 1/);
    expect(card.analysis).toBeNull();
    expect(card.pricing).toBeNull();
    await exportCatalogCheatSheetPdf([solo, pending], DEFAULT_PRINTERS, DEFAULT_SPOOLS, pdf, () => policy);
    const html = printed.mock.calls[0]?.[0]?.html ?? '';
    expect(html.match(/Left off this sheet/g)).toHaveLength(1);
    expect(html.match(/Two slot job/g)).toHaveLength(1);
    expect(html).toMatch(/Two slot job \([^)]*slot 2/i);
    expect(html).not.toContain('<strong>Two slot job</strong>');
    expect(html.match(/Shipping you charge counts as money in/g)).toHaveLength(1);
  });

  it.each([twoSlots, { ...solo, productName: 'Batch job', plateQuantity: 4 }])(
    'shows and exports no truncated price for a ready $productName', async (item) => {
      printed.mockClear();
      const priced = priceItem(item, DEFAULT_PRINTERS, DEFAULT_SPOOLS, policy);
      expect(priced.check.pending).toEqual([]);
      expect(priced.reasons.join(' ')).toMatch(/Upgrade/);
      expect(priced.quote.filamentSlots).toEqual(item.filamentSlots);
      expect(priced.quote.plateQuantity).toBe(item.plateQuantity);
      expect(priced.analysis).toBeNull();
      expect(priced.pricing).toBeNull();
      await expect(exportSingleQuotePdf(item, printer, DEFAULT_SPOOLS, pdf, policy)).rejects.toThrow(/Not priced yet.*Upgrade/);
      await expect(exportCatalogCheatSheetPdf([item], DEFAULT_PRINTERS, DEFAULT_SPOOLS, pdf, () => policy)).rejects.toThrow(/Nothing to put.*Upgrade/);
      expect(printed).not.toHaveBeenCalled();
    }
  );

  it('prices all purge on a solo or earned-slot job and all units on a paid batch', () => {
    expect(priceItem(solo, DEFAULT_PRINTERS, DEFAULT_SPOOLS, policy).analysis?.activeUnit.purgeGramsPerUnit).toBe(5);
    const earned = priceItem(twoSlots, DEFAULT_PRINTERS, DEFAULT_SPOOLS, { ...policy, slotLimit: 2 });
    expect(earned.analysis?.activeUnit.purgeGramsPerUnit).toBe(14);
    const paid = priceItem({ ...twoSlots, plateQuantity: 4 }, DEFAULT_PRINTERS, DEFAULT_SPOOLS, { tier: 'pro' });
    expect(paid.analysis?.activeUnit.batchSize).toBe(4);
    expect(paid.analysis?.activeUnit.purgeGramsPerUnit).toBe(3.5);
  });

  it('disables fee editing on the saved channel while Cash is substituted', () => {
    const item = { ...solo, marketplaceId: 'etsy', feeOverride: { commissionRate: 0.12, processingRate: 0, fixedFee: 0, listingFee: 0 } };
    expect(canEditQuoteFees(policy.tier, item)).toBe(false);
    expect(priceItem(item, DEFAULT_PRINTERS, DEFAULT_SPOOLS, policy).quote.feeOverride).toBeNull();
    expect(item.feeOverride.commissionRate).toBe(0.12);
  });
});

describe('Studio seam: pending job shows reasons, never money', () => {
  it('ready job is priced', () => {
    const p = priceItem(ready, DEFAULT_PRINTERS, DEFAULT_SPOOLS);
    expect(p.pricing).not.toBeNull();
    expect(p.reasons).toEqual([]);
  });
  it.each([
    ['printer deleted', { ...ready, printerId: 'gone' }],
    ['spool deleted', { ...ready, filamentSlots: [{ ...ready.filamentSlots[0], spoolId: 'gone' }] }],
    ['no time', { ...ready, printHoursPerUnit: 0, printMinutesPerUnit: 0 }],
    ['zero grams', { ...ready, filamentSlots: [{ ...ready.filamentSlots[0], modelGramsPerUnit: 0 }] }],
    ['negative override', { ...ready, filamentSlots: [{ ...ready.filamentSlots[0], spoolId: 'gone', costPerKgOverride: -5 }] }],
    ['assumptions pending', { ...ready, assumptionsPending: true }],
  ])('%s: no analysis, no pricing, plain reasons', (_n, q) => {
    const p = priceItem(q as PrintQuoteInput, DEFAULT_PRINTERS, DEFAULT_SPOOLS);
    expect(p.analysis).toBeNull();
    expect(p.pricing).toBeNull();
    expect(p.reasons.length).toBeGreaterThan(0);
  });
  it('an empty printer list never falls back to a first printer', () => {
    expect(priceItem(ready, [], DEFAULT_SPOOLS).pricing).toBeNull();
  });
  it('impossible fees are refused, not clamped', () => {
    const q = { ...ready, marketplaceId: 'etsy', feeOverride: { commissionRate: 0.9, processingRate: 0.06, fixedFee: 0, listingFee: 0 } } as PrintQuoteInput;
    const p = priceItem(q, DEFAULT_PRINTERS, DEFAULT_SPOOLS);
    expect(p.pricing).toBeNull();
    expect(p.reasons.join(' ')).toMatch(/95 percent/);
  });
});

describe('listing copy invents nothing and names its rooms', () => {
  const prices = { floor: 12, floorRoom: 'Whatnot', retail: 24.99, retailChannel: 'Etsy' };
  it('no spool means no PLA and no Custom Color', () => {
    const c = generateMarketplaceListingCopy({ ...ready, filamentSlots: [{ ...ready.filamentSlots[0], spoolId: '' }] }, DEFAULT_SPOOLS, prices);
    const all = [c.etsyTitle, c.whatnotShowNote, c.descriptionBody, c.seoTags.join(' ')].join(' ');
    expect(all).not.toMatch(/Custom Color/);
    expect(all).not.toMatch(/\bPLA\b/);
  });
  it('the show note says which fees priced the floor and the retail', () => {
    const c = generateMarketplaceListingCopy(ready, DEFAULT_SPOOLS, prices);
    expect(c.whatnotShowNote).toContain('$12 (Whatnot fees)');
    expect(c.whatnotShowNote).toContain('$24.99 (Etsy fees)');
  });
  it('the floor is the same for Etsy, eBay and Cash jobs', () => {
    const u = analyzePrintQuote(ready, printer, DEFAULT_SPOOLS).activeUnit;
    const f = ['etsy', 'ebay', 'cash'].map((m) => auctionFloorFor(u, { ...ready, marketplaceId: m } as PrintQuoteInput, 'whatnot').floor);
    expect(new Set(f).size).toBe(1);
  });
});

describe('master price sheet rows', () => {
  const good = { ...ready, productName: 'Good', id: 'g' };
  const noSpool = { ...ready, productName: 'NoSpool', id: 's', filamentSlots: [{ ...ready.filamentSlots[0], spoolId: 'gone' }] };
  const noPrinter = { ...ready, productName: 'NoPrinter', id: 'p', printerId: 'gone' };
  it('prices only ready items and lists the rest with reasons', () => {
    const { rows, skipped } = sheetRows([good, noSpool, noPrinter] as PrintQuoteInput[], DEFAULT_PRINTERS, DEFAULT_SPOOLS);
    expect(rows.map((r) => r.name)).toEqual(['Good']);
    expect(skipped.map((s) => s.name).sort()).toEqual(['NoPrinter', 'NoSpool']);
    expect(skipped.every((s) => s.reasons.length > 0)).toBe(true);
  });
  it('labels the floor room and the retail channel on every row', () => {
    const { rows } = sheetRows([{ ...good, marketplaceId: 'ebay' }] as PrintQuoteInput[], DEFAULT_PRINTERS, DEFAULT_SPOOLS);
    expect(rows[0].floorRoom).toBeTruthy();
    expect(rows[0].retailChannel).toBeTruthy();
  });
  it('an empty printer list prices nothing', () => {
    expect(sheetRows([good] as PrintQuoteInput[], [], DEFAULT_SPOOLS).rows).toEqual([]);
  });
});

describe('unknown slot grams and file limits', () => {
  const gc = (lines: string[]) => lines.join('\n');
  it('10 g, unknown, 30 g is pending and never priced as 40 g', () => {
    const g = gc(['; filament_type = PLA;PLA;PLA', '; filament used [g] = 10, abc, 30', '; total filament used [g] = 40', '; estimated printing time (normal mode) = 1h 0m 0s']);
    const receipt = (receiptFromGcode(g, 'a.gcode', g.length) as any).receipt;
    const { quote } = buildImportedQuote(receipt, { printers: DEFAULT_PRINTERS, spools: [spool], prior: DEFAULT_CURRENT_QUOTE, newId: 'n' });
    expect(pendingFor({ ...quote, assumptionsPending: false, printerId: printer.id }, DEFAULT_PRINTERS, DEFAULT_SPOOLS)).toContain('slotgrams:2');
  });
  const mk = (xml: string) => zipSync({ 'Metadata/slice_info.config': strToU8(xml) });
  it('3MF keeps the slicer slot numbers and an unreadable entry is unknown, not dropped', () => {
    const r = receiptFromFile(mk('<config><plate><metadata key="prediction" value="3600"/><filament id="3" used_g="10" type="PLA"/><filament id="5" used_g="x" type="PETG"/></plate></config>'), 'a.3mf');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.receipt.slots.map((s) => s.slot)).toEqual([3, 5]);
      expect(r.receipt.slots[1].grams.value).toBeNull();
      expect(r.receipt.totalGrams.value).toBeNull();
      const { quote } = buildImportedQuote(r.receipt, { printers: DEFAULT_PRINTERS, spools: DEFAULT_SPOOLS, prior: DEFAULT_CURRENT_QUOTE, newId: 'n' });
      expect(quote.filamentSlots.map((s) => s.slotIndex)).toEqual([3, 5]);
    }
  });
  it('a wipe tower heavier than the total is rejected', () => {
    const g = gc(['; filament used [g] = 10', '; total filament used [g] = 10', '; total filament used for wipe tower [g] = 500', '; estimated printing time (normal mode) = 1h 0m 0s']);
    const r = (receiptFromGcode(g, 'a.gcode', g.length) as any).receipt;
    expect(r.purgeGrams.value).toBeNull();
    expect(r.notes.join(' ')).toMatch(/wipe tower/);
  });
  it('more than 16 filaments are capped', () => {
    const list = Array.from({ length: 40 }, () => '1').join(', ');
    const g = gc([`; filament used [g] = ${list}`, '; estimated printing time (normal mode) = 1h 0m 0s']);
    const r = (receiptFromGcode(g, 'a.gcode', g.length) as any).receipt;
    expect(r.slots.length).toBe(16);
  });
  it('a layer height of 900 mm is not used', () => {
    const g = gc(['; layer_height = 900', '; filament used [g] = 5', '; estimated printing time (normal mode) = 1h 0m 0s']);
    const r = (receiptFromGcode(g, 'a.gcode', g.length) as any).receipt;
    expect(r.settings.layerHeightMm.value).toBeNull();
  });
});

describe('manual jobs and inherited values', () => {
  it('a manual job with zero grams is not ready', () => {
    expect(pendingFor({ ...ready, filamentSlots: [{ ...ready.filamentSlots[0], modelGramsPerUnit: 0 }] }, DEFAULT_PRINTERS, DEFAULT_SPOOLS)).toContain('grams');
  });
  it('a blank added slot invents nothing', () => {
    const blank = { slotIndex: 2, spoolId: '', modelGramsPerUnit: 0, supportGramsPerUnit: 0, purgeGramsPerPlate: 0 };
    const q = { ...ready, filamentSlots: [ready.filamentSlots[0], blank] };
    expect(priceItem(q, DEFAULT_PRINTERS, DEFAULT_SPOOLS).pricing).not.toBeNull();
    expect(analyzePrintQuote(q, printer, DEFAULT_SPOOLS).activeUnit.totalGramsPerUnit).toBeCloseTo(20, 6);
  });
  it('an import names the inactive pricing values too', () => {
    const g = '; filament used [g] = 5\n; estimated printing time (normal mode) = 1h 0m 0s';
    const receipt = (receiptFromGcode(g, 'a.gcode', g.length) as any).receipt;
    const { quote } = buildImportedQuote(receipt, { printers: DEFAULT_PRINTERS, spools: DEFAULT_SPOOLS, prior: DEFAULT_CURRENT_QUOTE, newId: 'n' });
    expect((quote.importAssumptions || []).join(' ')).toMatch(/target profit .* target margin/);
  });
});

describe('tier limit and marketplace change clear fee rates', () => {
  const typed = { commissionRate: 0.01, processingRate: 0.01, fixedFee: 0, listingFee: 0 };
  it('the free tier rewrite to Cash drops typed rates and offsite ads', () => {
    const out = quoteWithAvailableChannel('free', { ...ready, marketplaceId: 'etsy', feeOverride: typed, etsyOffsiteAdsEnabled: true } as any);
    expect(out.marketplaceId).toBe('cash');
    expect(out.feeOverride ?? null).toBeNull();
    expect(out.etsyOffsiteAdsEnabled).toBe(false);
    expect(presetForQuote(out as any).commissionRate).toBe(presetForQuote({ marketplaceId: 'cash' }).commissionRate);
  });
});

describe('charged prices are rounded up to the cent', () => {
  it('ceilCent never goes down', () => {
    expect(ceilCent(10.991)).toBe(11);
    expect(ceilCent(10.99)).toBe(10.99);
    expect(ceilCent(0.001)).toBe(0.01);
  });
  it('shown listing and wholesale prices are whole cents and not below the math', () => {
    const q = { ...ready, pricingMode: 'customPrice', customRetailPrice: 10.991, marketplaceId: 'cash' } as PrintQuoteInput;
    const u = analyzePrintQuote(q, printer, DEFAULT_SPOOLS).activeUnit;
    const p = calculateThreeTierPricing(u, q);
    expect(p.retailEvaluation.listingPrice).toBe(11);
    expect(Math.round(p.wholesalePrice * 100)).toBeCloseTo(p.wholesalePrice * 100, 6);
    expect(p.wholesalePrice).toBeGreaterThanOrEqual(u.trueUnitCost * ready.wholesaleMultiplier - 1e-9);
  });
});

describe('backup crash fields', () => {
  const state = { printers: DEFAULT_PRINTERS, spools: DEFAULT_SPOOLS, hardware: DEFAULT_HARDWARE, catalog: DEFAULT_CATALOG.map((c) => ({ ...c })), completedJobs: [], settings: {}, currentQuote: DEFAULT_CURRENT_QUOTE };
  const body = (patch: Record<string, unknown>) => readBackup(buildBackup({ ...state, ...patch }));
  it('the default state passes', () => { expect(body({}).ok).toBe(true); });
  it('bomItems as an object is rejected', () => { expect(body({ catalog: [{ ...DEFAULT_CATALOG[0], bomItems: {} }] }).ok).toBe(false); });
  it('a catalog product with no sku or category is rejected', () => {
    const { sku: _s, category: _c, ...rest } = DEFAULT_CATALOG[0] as any;
    expect(body({ catalog: [rest] }).ok).toBe(false);
  });
  it('a hardware item with a bad category is rejected', () => { expect(body({ hardware: [{ ...DEFAULT_HARDWARE[0], category: 'bogus' }] }).ok).toBe(false); });
  it('a receipt without slicer fields is rejected', () => {
    const g = '; filament used [g] = 5\n; estimated printing time (normal mode) = 1h 0m 0s';
    const receipt = (receiptFromGcode(g, 'a.gcode', g.length) as any).receipt;
    expect(body({ sliceReceipts: [receipt] }).ok).toBe(true);
    const { slicer: _x, ...noSlicer } = receipt;
    expect(body({ sliceReceipts: [noSlicer] }).ok).toBe(false);
  });
  it.each([
    ['negative grams', { printers: DEFAULT_PRINTERS, spools: [{ ...DEFAULT_SPOOLS[0], remainingGrams: -5 }] }],
    ['unknown material', { spools: [{ ...DEFAULT_SPOOLS[0], material: 'Wood' }] }],
    ['duplicate spool ids', { spools: [DEFAULT_SPOOLS[0], DEFAULT_SPOOLS[0]] }],
    ['unknown marketplace', { catalog: [{ ...DEFAULT_CATALOG[0], marketplaceId: 'nope' }] }],
    ['bad pricing mode', { currentQuote: { ...DEFAULT_CURRENT_QUOTE, pricingMode: 'free' } }],
    ['bad fee override', { currentQuote: { ...DEFAULT_CURRENT_QUOTE, feeOverride: { commissionRate: 5, processingRate: 0, fixedFee: 0, listingFee: 0 } } }],
  ])('%s is rejected', (_n, patch) => { expect(body(patch as any).ok).toBe(false); });
});

describe('ledger reconciliation', () => {
  const sp = [{ id: 'a', remainingGrams: 30, spoolWeightGrams: 1000 }];
  it('records only what was actually taken, and delete restores exactly that', () => {
    const { spools, actual } = applyDeductions(sp, [{ spoolId: 'a', grams: 100 }]);
    expect(actual).toEqual([{ spoolId: 'a', grams: 30 }]);
    expect(spools[0].remainingGrams).toBe(0);
    expect(restoreDeductions(spools, actual)[0].remainingGrams).toBe(30);
  });
  it('editing a plate puts the old grams back then takes the new', () => {
    const job: LedgerJob = { id: 'j', dateIso: 'd', productName: 'p', sku: '', marketplaceName: 'x', unitsSold: 0, totalGramsDeducted: 20, grossRevenue: 0, platformFees: 0, productionCost: 1, netProfit: 0, kind: 'production', deductions: [{ spoolId: 'a', grams: 20 }] };
    const after20 = [{ id: 'a', remainingGrams: 80, spoolWeightGrams: 100 }];
    const r = editProduction(after20, job, [{ spoolId: 'a', grams: 50 }], [{ spoolId: 'a', grams: 50 }]) as any;
    expect(r.spools[0].remainingGrams).toBe(50);
    expect(r.job.totalGramsDeducted).toBe(50);
    expect('error' in (editProduction(after20, job, [{ spoolId: 'a', grams: -1 }], []) as any)).toBe(true);
  });
});

describe('Studio production edit review', () => {
  const job: LedgerJob = { id: 'plate', dateIso: '', productName: 'Plate', sku: '', marketplaceName: 'Cash',
    unitsSold: 0, totalGramsDeducted: 30, grossRevenue: 0, platformFees: 0, productionCost: 1, netProfit: 0,
    kind: 'production', deductions: [{ spoolId: 'a', grams: 10 }, { spoolId: 'a', grams: 20 }] };
  const spools = [{ id: 'a', colorName: 'Red', remainingGrams: 20, spoolWeightGrams: 100 }];
  const unchanged = groupDeductions(job.deductions);

  it('refuses an unchanged edit after the spool is deleted and preserves the entry', () => {
    expect(reviewProductionEdit([], job, unchanged)).toEqual({ error: expect.stringMatching(/spool.*deleted/i) });
    expect(editProduction([], job, unchanged, unchanged)).toEqual({ error: expect.stringMatching(/spool.*deleted/i) });
    expect(job.totalGramsDeducted).toBe(30);
    expect(job.deductions).toHaveLength(2);
  });

  it('combines two legacy slots on one spool for an unchanged edit', () => {
    expect(unchanged).toEqual([{ spoolId: 'a', grams: 30 }]);
    expect(editProduction(spools, job, unchanged, unchanged)).toMatchObject({
      spools, job: { totalGramsDeducted: 30, deductions: unchanged },
    });
  });

  it('states the cap before saving and refuses an amount that changed after review', () => {
    const request = [{ spoolId: 'a', grams: 90 }];
    const review = reviewProductionEdit(spools, job, request);
    if ('error' in review) throw new Error(review.error);
    expect(review.message).toContain('Red: 50 g will be deducted (90 g requested, limited by spool stock).');
    expect(editProduction(spools, job, request, review.job.deductions)).toMatchObject({
      spools: [{ remainingGrams: 0 }], job: { totalGramsDeducted: 50 },
    });
    expect(editProduction([{ ...spools[0], remainingGrams: 10 }], job, request, review.job.deductions))
      .toEqual({ error: expect.stringMatching(/stock changed/i) });
  });
});

describe('printer history copy and warning', () => {
  it('flags a typed https address and still connects over http', () => {
    expect(typedHttps('https://192.168.1.5')).toBe(true);
    expect(typedHttps('192.168.1.5')).toBe(false);
    expect(localBase('https://192.168.1.5')).toBe('http://192.168.1.5');
  });
  it('privacy text says memory only, plain HTTP, source links, and December 2026', () => {
    expect(PRIVACY_POLICY_TEXT).toMatch(/held in memory only/);
    expect(PRIVACY_POLICY_TEXT).toMatch(/plain HTTP/);
    expect(PRIVACY_POLICY_TEXT).toMatch(/Source links/);
    expect(PRIVACY_POLICY_TEXT).toMatch(/December 2026/);
    expect(PRIVACY_POLICY_TEXT).not.toMatch(/encrypted in transit/i);
  });
});
