// Shape checks for saved data. A backup that fails is rejected whole. Saved state that fails
// is cleaned so one bad record can never crash the app on every launch.
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown) => typeof v === 'string';
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const nonNeg = (v: unknown) => num(v) && (v as number) >= 0;
const pos = (v: unknown) => num(v) && (v as number) > 0;

import { MARKETPLACE_PRESETS } from '../engine/marketplaceFees';

const MATERIALS = ['PLA', 'Matte PLA', 'Silk PLA', 'PLA+', 'PLA-CF', 'PETG', 'PETG-CF', 'TPU', 'ABS', 'ASA', 'PA-CF', 'Resin'];
const HW_CATEGORIES = ['magnet', 'insert', 'keyring', 'fastener', 'electronics', 'packaging', 'other'];
const PRICING_MODES = ['multiplier', 'targetProfit', 'targetMargin', 'customPrice'];
const bounded = (v: unknown, lo: number, hi: number) => num(v) && (v as number) >= lo && (v as number) <= hi;
const optStr = (v: unknown) => v === undefined || str(v);
const optNum = (v: unknown, lo: number, hi: number) => v === undefined || bounded(v, lo, hi);
const MONEY = 10_000_000;
const GRAMS = 1_000_000;

export const validPrinter = (p: unknown): boolean =>
  isObj(p) && str(p.id) && !!p.id && str(p.name) && optStr(p.brand) && bounded(p.powerWatts, 0, 100_000) && bounded(p.purchasePrice, 0, MONEY) &&
  (bounded(p.lifespanHours, 0.001, 10_000_000) || (Array.isArray(p.unset) && p.unset.includes('lifespanHours') && p.lifespanHours === 0)) &&
  bounded(p.maintenancePerHour, 0, MONEY) && optNum(p.maxPlateCapacityHint, 0, 10_000) && optStr(p.libraryId) &&
  (p.unset === undefined || (Array.isArray(p.unset) && p.unset.every((k) => ['powerWatts', 'purchasePrice', 'lifespanHours', 'maintenancePerHour'].includes(k as string))));
export const validSpool = (s: unknown): boolean =>
  isObj(s) && str(s.id) && !!s.id && optStr(s.name) && optStr(s.brand) && MATERIALS.includes(s.material as string) && optStr(s.colorName) && optStr(s.colorHex) &&
  bounded(s.spoolPrice, 0, MONEY) && bounded(s.spoolWeightGrams, 0.001, GRAMS) && bounded(s.remainingGrams, 0, GRAMS) && optNum(s.lowStockThresholdGrams, 0, GRAMS);
export const validHardware = (h: unknown): boolean =>
  isObj(h) && str(h.id) && !!h.id && str(h.name) && HW_CATEGORIES.includes(h.category as string) && bounded(h.packPrice, 0, MONEY) && bounded(h.packQuantity, 1, 10_000_000);
export const validSlot = (s: unknown): boolean =>
  isObj(s) && bounded(s.slotIndex, 1, 1000) && str(s.spoolId) && optStr(s.label) && optStr(s.colorHex) && optNum(s.costPerKgOverride, 0, MONEY) &&
  (s.gramsUnknown === undefined || typeof s.gramsUnknown === 'boolean') &&
  bounded(s.modelGramsPerUnit, 0, GRAMS) && bounded(s.supportGramsPerUnit, 0, GRAMS) && bounded(s.purgeGramsPerPlate, 0, GRAMS);
export const validBomLine = (b: unknown): boolean =>
  isObj(b) && str(b.id) && str(b.name) && optStr(b.hardwareId) && bounded(b.unitCost, 0, MONEY) && bounded(b.quantityPerUnit, 0, 100_000);
const validFeeOverride = (o: unknown): boolean =>
  o === undefined || o === null || (isObj(o) && bounded(o.commissionRate, 0, 1) && bounded(o.processingRate, 0, 1) && bounded(o.fixedFee, 0, 1000) && bounded(o.listingFee, 0, 1000));
export const validQuote = (q: unknown): boolean =>
  isObj(q) && str(q.id) && str(q.productName) && str(q.sku) && str(q.category) && optStr(q.notes) && optStr(q.sliceReceiptId) &&
  Array.isArray(q.filamentSlots) && q.filamentSlots.length >= 1 && q.filamentSlots.length <= 64 && q.filamentSlots.every(validSlot) &&
  Array.isArray(q.bomItems) && q.bomItems.every(validBomLine) &&
  str(q.printerId) && bounded(q.electricityRatePerKwh, 0, 1000) && bounded(q.printHoursPerUnit, 0, 100_000) && bounded(q.printMinutesPerUnit, 0, 100_000) &&
  bounded(q.plateWarmupMinutes, 0, 100_000) && bounded(q.plateColorSwapMinutes, 0, 100_000) && bounded(q.plateQuantity, 1, 10_000) &&
  bounded(q.packagingCostPerUnit, 0, MONEY) && bounded(q.prepMinutesPerPlate, 0, 100_000) && bounded(q.postProcessMinutesPerUnit, 0, 100_000) &&
  bounded(q.laborRatePerHour, 0, MONEY) && bounded(q.scrapRatePercent, 0, 1000) &&
  PRICING_MODES.includes(q.pricingMode as string) && bounded(q.wholesaleMultiplier, 0, 10_000) && bounded(q.retailMultiplier, 0, 10_000) &&
  bounded(q.targetNetProfitPerUnit, 0, MONEY) && bounded(q.targetMarginPercent, 0, 1000) && bounded(q.customRetailPrice, 0, MONEY) &&
  MARKETPLACE_PRESETS.some((m) => m.id === q.marketplaceId) && typeof q.etsyOffsiteAdsEnabled === 'boolean' &&
  bounded(q.shippingChargedToBuyer, 0, MONEY) && bounded(q.shippingActualCost, 0, MONEY) &&
  (q.assumptionsPending === undefined || typeof q.assumptionsPending === 'boolean') && validFeeOverride(q.feeOverride) &&
  (q.importAssumptions === undefined || (Array.isArray(q.importAssumptions) && q.importAssumptions.every(str)));
export const validJob = (j: unknown): boolean =>
  isObj(j) && validDeductions(j.deductions) && (j.kind === undefined || j.kind === 'production' || j.kind === 'sale') && str(j.id) && str(j.dateIso) && str(j.productName) &&
  optStr(j.sku) && optStr(j.marketplaceName) && num(j.unitsSold) && num(j.totalGramsDeducted) && num(j.grossRevenue) && num(j.platformFees) && num(j.productionCost) && num(j.netProfit);
export const validSettings = (s: unknown): boolean =>
  isObj(s) && (['shopName', 'ownerName', 'locationRegion', 'currencySymbol', 'quoteFooterNote'] as const).every((k) => optStr(s[k])) &&
  optNum(s.defaultElectricityRate, 0, 1000) && optNum(s.defaultLaborRate, 0, MONEY) && optNum(s.defaultScrapRate, 0, 1000) && optNum(s.defaultRetailMultiplier, 0, 10_000) &&
  (s.themeMode === undefined || s.themeMode === 'dark' || s.themeMode === 'light') && (s.showSplashOnStart === undefined || typeof s.showSplashOnStart === 'boolean');

const strOrNull = (v: unknown) => v === null || str(v);
const numOrNull = (v: unknown) => v === null || num(v);
const field = (f: unknown, ok: (v: unknown) => boolean): boolean =>
  isObj(f) && f.value !== undefined && (f.value === null || ok(f.value)) && ['read', 'inferred', 'person', 'maker', 'assumption', 'unavailable'].includes(f.provenance as string);
const arrOf = (v: unknown, ok: (x: unknown) => boolean) => Array.isArray(v) && v.every(ok);

export const validMachine = (m: unknown): boolean =>
  isObj(m) && str(m.id) && !!m.id && str(m.name) && strOrNull(m.printerProfileId) && numOrNull(m.nozzleDiameterMm) &&
  ['open', 'enclosed', 'enclosed_heated', 'unknown'].includes(m.enclosure as string) && numOrNull(m.hotendMaxC) && numOrNull(m.bedMaxC) &&
  numOrNull(m.multicolorSlots) && numOrNull(m.recordedPrintHours) && Array.isArray(m.sources) && str(m.updatedIso) &&
  (m.buildVolumeMm === null || m.buildVolumeMm === undefined || (isObj(m.buildVolumeMm) && num(m.buildVolumeMm.x) && num(m.buildVolumeMm.y) && num(m.buildVolumeMm.z)));
export const validSpoolRecord = (r: unknown): boolean =>
  isObj(r) && str(r.id) && !!r.id && strOrNull(r.spoolId) && strOrNull(r.material) && numOrNull(r.diameterMm) && numOrNull(r.emptySpoolGrams) &&
  arrOf(r.drying, isObj) && arrOf(r.weights, isObj) && arrOf(r.outcomes, (o) => isObj(o) && str(o.dateIso) && str(o.result)) && Array.isArray(r.sources) && str(r.updatedIso);
export const validBrief = (b: unknown): boolean =>
  isObj(b) && str(b.id) && !!b.id && str(b.partName) && numOrNull(b.quantity) && str(b.createdIso) && strOrNull(b.machineId) && strOrNull(b.spoolRecordId);
export const validReceipt = (r: unknown): boolean => {
  if (!isObj(r) || !str(r.id) || !r.id || !str(r.createdIso)) return false;
  if (!isObj(r.file) || !str(r.file.name) || !num(r.file.bytes) || !['gcode', '3mf', 'slicer_text', 'manual'].includes(r.file.kind as string)) return false;
  const n = (v: unknown) => num(v) && (v as number) >= 0 && (v as number) <= 100_000_000;
  if (!field(r.printSeconds, n) || !field(r.totalGrams, n) || !field(r.modelGrams, n) || !field(r.supportGrams, n) || !field(r.purgeGrams, n) || !field(r.plateObjects, n)) return false;
  if (!field(r.printer, str)) return false;
  if (!isObj(r.slicer) || !field(r.slicer.name, str) || !field(r.slicer.version, str)) return false;
  const st = r.settings as Record<string, unknown>;
  if (!isObj(r.settings) || !field(st.layerHeightMm, n) || !field(st.firstLayerHeightMm, n) || !field(st.nozzleDiameterMm, n) || !field(st.wallLoops, n) || !field(st.infillPercent, n) || !field(st.supportsOn, (v) => typeof v === 'boolean')) return false;
  if (!Array.isArray(r.slots) || !r.slots.every((sl) => isObj(sl) && num(sl.slot) && field(sl.material, str) && field(sl.colorHex, str) && field(sl.grams, n))) return false;
  return Array.isArray(r.unavailable) && r.unavailable.every(str) && Array.isArray(r.notes) && r.notes.every(str);
};
export const validLedgerEntry = (e: unknown): boolean =>
  isObj(e) && str(e.id) && !!e.id && str(e.dateIso) && ['planned', 'sliced', 'observed', 'imported', 'inferred', 'confirmed'].includes(e.kind as string) &&
  strOrNull(e.receiptId) && strOrNull(e.machineId) && strOrNull(e.spoolRecordId) && numOrNull(e.plates) && numOrNull(e.gramsObserved) && numOrNull(e.revenue);
export const validOutcome = (o: unknown): boolean =>
  isObj(o) && str(o.id) && !!o.id && strOrNull(o.receiptId) && str(o.atIso) && str(o.result) && strOrNull(o.nextChange) &&
  strOrNull(o.material) && strOrNull(o.printerLabel) && numOrNull(o.grams) && numOrNull(o.seconds);
/** A sale or plate entry's deductions, when present, must be real spool ids with positive grams. */
const validDeductions = (d: unknown) => d === undefined || arrOf(d, (x) => isObj(x) && str(x.spoolId) && num(x.grams) && (x.grams as number) >= 0);

export interface BackupCheck { ok: boolean; problems: string[] }

/** Strict check of a backup body. At least one printer and one spool are required. */
export function checkBackupBody(b: Record<string, unknown>): BackupCheck {
  const problems: string[] = [];
  const listOf = (key: string, ok: (x: unknown) => boolean, label: string, required: boolean) => {
    const v = b[key];
    if (v === undefined) { if (required) problems.push(`No ${label} in this backup.`); return; }
    if (!Array.isArray(v)) { problems.push(`The ${label} list is not a list.`); return; }
    if (required && v.length === 0) problems.push(`This backup has no ${label}.`);
    const bad = v.filter((x) => !ok(x)).length;
    const ids = v.map((x) => (isObj(x) ? x.id : undefined)).filter((i) => typeof i === 'string');
    if (ids.length !== new Set(ids).size) problems.push(`The ${label} list has duplicate ids.`);
    if (bad) problems.push(`${bad} ${label} record${bad === 1 ? ' is' : 's are'} damaged.`);
  };
  listOf('printers', validPrinter, 'printers', true);
  listOf('spools', validSpool, 'spools', true);
  listOf('hardware', validHardware, 'hardware items', false);
  listOf('catalog', validQuote, 'catalog products', false);
  listOf('completedJobs', validJob, 'plate and sale entries', false);
  listOf('machines', validMachine, 'machine records', false);
  listOf('spoolRecords', validSpoolRecord, 'spool records', false);
  listOf('briefs', validBrief, 'print briefs', false);
  listOf('sliceReceipts', validReceipt, 'slice receipts', false);
  listOf('jobLedger', validLedgerEntry, 'job ledger entries', false);
  listOf('outcomes', validOutcome, 'outcomes', false);
  if (b.settings !== undefined && !validSettings(b.settings)) problems.push('The shop settings are damaged.');
  if (b.currentQuote !== undefined && !validQuote(b.currentQuote)) problems.push('The calculator job is damaged.');
  return { ok: problems.length === 0, problems };
}

/** For saved state on this device: drop damaged records, keep the rest. */
export function cleanList<T>(v: unknown, ok: (x: unknown) => boolean, fallback: T[]): T[] {
  if (!Array.isArray(v)) return fallback;
  const kept = v.filter(ok) as T[];
  return kept.length ? kept : fallback;
}

/** For saved state on this device only: fills fields older builds did not write. A backup is never repaired. */
export function repairQuote(q: unknown): unknown {
  if (!isObj(q)) return q;
  return {
    ...q,
    sku: typeof q.sku === 'string' ? q.sku : '',
    category: typeof q.category === 'string' ? q.category : '',
    bomItems: Array.isArray(q.bomItems) ? q.bomItems : [],
    etsyOffsiteAdsEnabled: typeof q.etsyOffsiteAdsEnabled === 'boolean' ? q.etsyOffsiteAdsEnabled : false,
    shippingChargedToBuyer: q.shippingChargedToBuyer ?? 0,
    shippingActualCost: q.shippingActualCost ?? 0,
  };
}
