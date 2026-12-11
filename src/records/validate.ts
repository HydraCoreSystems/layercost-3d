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
  isObj(j) && str(j.id) && str(j.dateIso) && str(j.productName) && num(j.unitsSold) && num(j.totalGramsDeducted) && num(j.grossRevenue) && num(j.platformFees) && num(j.productionCost) && num(j.netProfit);
export const validSettings = (s: unknown): boolean =>
  isObj(s) && (s.defaultElectricityRate === undefined || nonNeg(s.defaultElectricityRate)) && (s.defaultLaborRate === undefined || nonNeg(s.defaultLaborRate)) &&
  (s.defaultScrapRate === undefined || nonNeg(s.defaultScrapRate)) && (s.shopName === undefined || str(s.shopName));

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
