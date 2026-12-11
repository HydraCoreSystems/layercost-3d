// Shape checks for saved data. A backup that fails is rejected whole. Saved state that fails
// is cleaned so one bad record can never crash the app on every launch.
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown) => typeof v === 'string';
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const nonNeg = (v: unknown) => num(v) && (v as number) >= 0;
const pos = (v: unknown) => num(v) && (v as number) > 0;

export const validPrinter = (p: unknown): boolean =>
  isObj(p) && str(p.id) && !!p.id && str(p.name) && nonNeg(p.powerWatts) && nonNeg(p.purchasePrice) && pos(p.lifespanHours) && nonNeg(p.maintenancePerHour);
export const validSpool = (s: unknown): boolean =>
  isObj(s) && str(s.id) && !!s.id && str(s.material) && nonNeg(s.spoolPrice) && pos(s.spoolWeightGrams) && nonNeg(s.remainingGrams);
export const validHardware = (h: unknown): boolean =>
  isObj(h) && str(h.id) && str(h.name) && nonNeg(h.packPrice) && pos(h.packQuantity);
export const validSlot = (s: unknown): boolean =>
  isObj(s) && num(s.slotIndex) && str(s.spoolId) && nonNeg(s.modelGramsPerUnit) && nonNeg(s.supportGramsPerUnit) && nonNeg(s.purgeGramsPerPlate);
export const validQuote = (q: unknown): boolean =>
  isObj(q) && str(q.id) && str(q.productName) && Array.isArray(q.filamentSlots) && q.filamentSlots.length >= 1 && q.filamentSlots.every(validSlot) &&
  str(q.printerId) && pos(q.plateQuantity) && nonNeg(q.printHoursPerUnit) && nonNeg(q.printMinutesPerUnit);
export const validJob = (j: unknown): boolean =>
  isObj(j) && validDeductions(j.deductions) && (j.kind === undefined || j.kind === 'production' || j.kind === 'sale') && str(j.id) && str(j.dateIso) && str(j.productName) && num(j.unitsSold) && num(j.totalGramsDeducted) && num(j.grossRevenue) && num(j.platformFees) && num(j.productionCost) && num(j.netProfit);
export const validSettings = (s: unknown): boolean =>
  isObj(s) && (s.defaultElectricityRate === undefined || nonNeg(s.defaultElectricityRate)) && (s.defaultLaborRate === undefined || nonNeg(s.defaultLaborRate)) &&
  (s.defaultScrapRate === undefined || nonNeg(s.defaultScrapRate)) && (s.shopName === undefined || str(s.shopName));

const strOrNull = (v: unknown) => v === null || str(v);
const numOrNull = (v: unknown) => v === null || num(v);
const field = (f: unknown, ok: (v: unknown) => boolean): boolean =>
  isObj(f) && (f.value === null || ok(f.value)) && ['read', 'inferred', 'person', 'maker', 'assumption', 'unavailable'].includes(f.provenance as string);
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
  const n = (v: unknown) => num(v) && (v as number) >= 0;
  if (!field(r.printSeconds, n) || !field(r.totalGrams, n) || !field(r.modelGrams, n) || !field(r.supportGrams, n) || !field(r.purgeGrams, n) || !field(r.plateObjects, n)) return false;
  if (!field(r.printer, str)) return false;
  if (!Array.isArray(r.slots) || !r.slots.every((sl) => isObj(sl) && num(sl.slot) && field(sl.material, str) && field(sl.colorHex, str) && field(sl.grams, n))) return false;
  return Array.isArray(r.unavailable) && r.unavailable.every(str) && Array.isArray(r.notes) && r.notes.every(str) && isObj(r.settings);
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
