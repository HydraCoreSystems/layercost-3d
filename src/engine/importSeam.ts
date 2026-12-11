// The import to quote seam. Pure, so it can be tested without a screen.
// An import starts a clean job. It never inherits the previous job's time, grams, printer, spools,
// hardware, packaging, labor, scrap, shipping, id, SKU or notes. Anything the file did not carry,
// or that cannot be matched with certainty, is left blank and listed as something to confirm.
import type { FilamentSlotUsage, FilamentSpool, PrintQuoteInput, PrinterProfile } from './pricingEngine';
import type { SliceReceipt } from '../records/types';

export type PendingCode = 'assumptions' | 'printer' | 'time' | 'grams' | 'printerfacts' | `spool:${number}` | `slotgrams:${number}`;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** One printer only when the file's printer name clearly names it. Otherwise null and the person picks. */
export function matchPrinter(name: string | null, printers: PrinterProfile[]): PrinterProfile | null {
  if (!name) return null;
  const n = ` ${norm(name)} `;
  const hits = printers.filter((p) => {
    const pn = norm(p.name);
    return pn.length > 0 && (n.includes(` ${pn} `) || ` ${pn} `.includes(n));
  });
  return hits.length === 1 ? hits[0] : null;
}

/** A spool matches only when its material is exactly the file's material and no other spool is. */
export function matchSpool(material: string | null, spools: FilamentSpool[]): FilamentSpool | null {
  if (!material) return null;
  const m = norm(material);
  const hits = spools.filter((sp) => norm(String(sp.material)) === m);
  return hits.length === 1 ? hits[0] : null;
}

export interface ImportBuild {
  quote: PrintQuoteInput;
  notes: string[];
}

/** What an import carried, from a file receipt or from labeled pasted text. */
export interface ImportInput {
  fileName: string;
  receiptId?: string;
  printerName: string | null;
  printSeconds: number | null;
  /** Per filament grams as the source stated them. */
  slots: Array<{ material: string | null; grams: number | null; slot?: number }>;
  /** Grams the source listed on top of the slots (labeled flush or tower in pasted text). Null when the slots already hold them. */
  separatePurgeGrams: number | null;
  separateSupportGrams: number | null;
  /** Wipe tower grams already inside the slot totals, said in a note only. */
  includedTowerGrams: number | null;
}

export function inputFromReceipt(r: SliceReceipt): ImportInput {
  const slots = r.slots.length
    ? r.slots.map((s) => ({ material: s.material.value ?? null, grams: s.grams.value ?? null, slot: s.slot }))
    : r.totalGrams.value !== null ? [{ material: null, grams: r.totalGrams.value }] : [];
  return { fileName: r.file.name, receiptId: r.id, printerName: r.printer.value ?? null, printSeconds: r.printSeconds.value ?? null, slots, separatePurgeGrams: null, separateSupportGrams: null, includedTowerGrams: r.purgeGrams.value ?? null };
}

export function buildImportedQuote(src: SliceReceipt | ImportInput, ctx: {
  printers: PrinterProfile[]; spools: FilamentSpool[]; prior: PrintQuoteInput; newId: string;
}): ImportBuild {
  const input: ImportInput = 'file' in src ? inputFromReceipt(src) : src;
  const { prior } = ctx;
  const notes: string[] = [];
  const printer = matchPrinter(input.printerName, ctx.printers);
  const slotsIn = input.slots;
  // Slot grams are the slicer's own per filament totals. They already contain each slot's share of
  // the wipe tower, so the tower is never added a second time.
  const slots: FilamentSlotUsage[] = slotsIn.map((sl, i) => {
    const sp = matchSpool(sl.material, ctx.spools);
    return {
      slotIndex: sl.slot ?? i + 1,
      spoolId: sp ? sp.id : '',
      label: sl.material ?? undefined,
      gramsUnknown: sl.grams === null ? true : undefined,
      modelGramsPerUnit: sl.grams ?? 0,
      supportGramsPerUnit: i === 0 ? input.separateSupportGrams ?? 0 : 0,
      purgeGramsPerPlate: i === 0 ? input.separatePurgeGrams ?? 0 : 0,
    };
  });
  if (slots.length === 0) slots.push({ slotIndex: 1, spoolId: '', modelGramsPerUnit: 0, supportGramsPerUnit: 0, purgeGramsPerPlate: 0 });
  if (input.includedTowerGrams !== null) {
    notes.push(`The slot weights already include ${input.includedTowerGrams} g of wipe tower, so it is not added again.`);
  }

  const unknownSlots = slots.filter((x) => x.gramsUnknown).map((x) => x.slotIndex);
  if (unknownSlots.length) notes.push(`The file did not give grams for slot ${unknownSlots.join(', ')}, so nothing is priced until you enter them.`);
  const secs = input.printSeconds;
  const mins = secs === null ? 0 : Math.round(secs / 60);

  const pricingValue =
    prior.pricingMode === 'multiplier' ? `retail multiplier ${prior.retailMultiplier}`
    : prior.pricingMode === 'targetProfit' ? `target profit ${prior.targetNetProfitPerUnit} dollars per unit`
    : prior.pricingMode === 'targetMargin' ? `target margin ${prior.targetMarginPercent} percent`
    : 'a test price';
  // A typed test price belongs to the old job, so it is not carried over.
  const mode = prior.pricingMode === 'customPrice' ? 'multiplier' : prior.pricingMode;
  const assumptions = [
    `Electricity rate ${prior.electricityRatePerKwh} per kWh, from your last quote`,
    `Labor rate ${prior.laborRatePerHour} per hour, from your last quote`,
    prior.pricingMode === 'customPrice'
      ? `Pricing mode switched to retail multiplier ${prior.retailMultiplier}, because the old test price belongs to the old job`
      : `Pricing mode ${prior.pricingMode} with ${pricingValue}, from your last quote`,
    `Wholesale multiplier ${prior.wholesaleMultiplier}, from your last quote`,
    `Also kept from your last quote, in case you switch pricing mode: retail multiplier ${prior.retailMultiplier}, target profit ${prior.targetNetProfitPerUnit} dollars, target margin ${prior.targetMarginPercent} percent`,
    `Sales channel ${prior.marketplaceId} with its preset fees, from your last quote`,
    printer ? `Printer ${printer.name}, matched from the file` : 'The file did not name a printer you have, so none is chosen. Choose one.',
    'No hardware, packaging, hands on minutes, bed warmup, color swap time, scrap allowance or shipping. Add any that apply.',
  ];

  const quote: PrintQuoteInput = {
    id: ctx.newId,
    sliceReceiptId: input.receiptId,
    productName: input.fileName.replace(/\.(gcode|gco|g|3mf)$/i, '').replace(/[_-]+/g, ' ').trim() || 'Imported job',
    sku: '',
    category: '',
    notes: undefined,
    printerId: printer ? printer.id : '',
    electricityRatePerKwh: prior.electricityRatePerKwh,
    printHoursPerUnit: Math.floor(mins / 60),
    printMinutesPerUnit: mins % 60,
    plateWarmupMinutes: 0,
    plateColorSwapMinutes: 0,
    plateQuantity: 1,
    filamentSlots: slots,
    bomItems: [],
    packagingCostPerUnit: 0,
    prepMinutesPerPlate: 0,
    postProcessMinutesPerUnit: 0,
    laborRatePerHour: prior.laborRatePerHour,
    scrapRatePercent: 0,
    pricingMode: mode,
    wholesaleMultiplier: prior.wholesaleMultiplier,
    retailMultiplier: prior.retailMultiplier,
    targetNetProfitPerUnit: prior.targetNetProfitPerUnit,
    targetMarginPercent: prior.targetMarginPercent,
    customRetailPrice: 0,
    marketplaceId: prior.marketplaceId,
    feeOverride: null,
    etsyOffsiteAdsEnabled: false,
    shippingChargedToBuyer: 0,
    shippingActualCost: 0,
    assumptionsPending: true,
    importAssumptions: assumptions,
  };
  return { quote, notes };
}

/** What still blocks calling a quote a cost. Derived live, so a deleted spool or printer shows up too. */
export function pendingFor(q: PrintQuoteInput, printers: PrinterProfile[], spools: FilamentSpool[]): PendingCode[] {
  const out: PendingCode[] = [];
  const chosen = printers.find((p) => p.id === q.printerId);
  if (chosen && chosen.unset && chosen.unset.length) out.push('printerfacts');
  if (q.assumptionsPending) out.push('assumptions');
  const printerOk = !!q.printerId && printers.some((p) => p.id === q.printerId);
  if (!printerOk) out.push('printer');
  // Every job needs a print time and filament grams, typed or imported.
  if ((q.printHoursPerUnit || 0) * 60 + (q.printMinutesPerUnit || 0) <= 0) out.push('time');
  const total = q.filamentSlots.reduce((a, s) => a + (s.modelGramsPerUnit || 0) + (s.supportGramsPerUnit || 0) + (s.purgeGramsPerPlate || 0), 0);
  if (!(total > 0)) out.push('grams');
  for (const s of q.filamentSlots) {
    const g = (s.modelGramsPerUnit || 0) + (s.supportGramsPerUnit || 0) + (s.purgeGramsPerPlate || 0);
    if (s.gramsUnknown && g <= 0) { out.push(`slotgrams:${s.slotIndex}`); continue; }
    const hasOverride = typeof s.costPerKgOverride === 'number' && Number.isFinite(s.costPerKgOverride) && s.costPerKgOverride > 0;
    if (g > 0 && !hasOverride && !spools.some((sp) => sp.id === s.spoolId)) out.push(`spool:${s.slotIndex}`);
  }
  return out;
}

export const PENDING_TEXT: Record<string, string> = {
  assumptions: 'Check the shop assumptions below',
  printer: 'Choose the printer for this job',
  printerfacts: 'Enter this printer\'s watts, price paid, hours of life and maintenance per hour in the Garage. Nothing is filled in for you',
  time: 'Enter the print time',
  grams: 'Enter the filament weight',
};
export const pendingText = (c: PendingCode) =>
  c.startsWith('spool:') ? `Choose the spool for slot ${c.slice(6)}`
  : c.startsWith('slotgrams:') ? `Enter the grams for slot ${c.slice(10)}, the file did not give them`
  : PENDING_TEXT[c];

/** A plate that came from a file (sliced or pasted) is one whole plate. Its quantity is not a free typed value. */
export const quantityLocked = (q: { sliceReceiptId?: string | null; importAssumptions?: string[] | null }): boolean =>
  !!q.sliceReceiptId || !!(q.importAssumptions && q.importAssumptions.length);
