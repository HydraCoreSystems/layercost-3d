// Production and sales are different events. Finishing a plate uses filament. A sale is money
// the person confirms. Seeded sample sales never count toward real totals.
export interface LedgerJob {
  id: string;
  dateIso: string;
  productName: string;
  sku: string;
  marketplaceName: string;
  unitsSold: number;
  totalGramsDeducted: number;
  grossRevenue: number;
  platformFees: number;
  productionCost: number;
  netProfit: number;
  /** Missing means an older saved sale. */
  kind?: 'production' | 'sale';
  /** What this entry took off each spool, so deleting it can put the filament back. */
  deductions?: Array<{ spoolId: string; grams: number }>;
}

export const SEEDED_SAMPLE_IDS = ['job-1', 'job-2'];

/** The two sample sales older builds seeded. They are removed from real data. */
export function withoutSeededSamples<T extends { id: string; productName: string }>(jobs: T[]): T[] {
  return jobs.filter(
    (j) =>
      !(
        (j.id === 'job-1' && j.productName.startsWith('Mid-Century Ribbed')) ||
        (j.id === 'job-2' && j.productName.startsWith('Articulated Flexi'))
      )
  );
}

export interface LedgerTotals {
  grossRevenue: number;
  platformFees: number;
  /** Cost of the plates finished (production entries). */
  productionCost: number;
  /** Net on the units actually sold, after fees and their unit cost. */
  netOnSales: number;
  gramsUsed: number;
  unitsSold: number;
  platesFinished: number;
  salesCount: number;
}

export function ledgerTotals(jobs: LedgerJob[]): LedgerTotals {
  const t: LedgerTotals = { grossRevenue: 0, platformFees: 0, productionCost: 0, netOnSales: 0, gramsUsed: 0, unitsSold: 0, platesFinished: 0, salesCount: 0 };
  for (const j of jobs) {
    if (j.kind === 'production') {
      t.productionCost += j.productionCost;
      t.gramsUsed += j.totalGramsDeducted;
      t.platesFinished += 1;
    } else {
      t.grossRevenue += j.grossRevenue;
      t.platformFees += j.platformFees;
      t.netOnSales += j.netProfit;
      t.unitsSold += j.unitsSold;
      t.salesCount += 1;
    }
  }
  return t;
}

const cents = (n: number) => Math.round(n * 100) / 100;

export function productionEntry(args: {
  productName: string; sku: string; marketplaceName: string; units: number;
  deductions: Array<{ spoolId: string; grams: number }>; plateCost: number;
}): Omit<LedgerJob, 'id' | 'dateIso'> {
  const deductions = args.deductions.filter((d) => d.spoolId && d.grams > 0).map((d) => ({ spoolId: d.spoolId, grams: Math.round(d.grams) }));
  return {
    productName: args.productName, sku: args.sku, marketplaceName: args.marketplaceName,
    unitsSold: 0, totalGramsDeducted: deductions.reduce((s, d) => s + d.grams, 0),
    grossRevenue: 0, platformFees: 0, productionCost: cents(args.plateCost), netProfit: 0,
    kind: 'production', deductions,
  };
}

export function saleEntry(args: {
  productName: string; sku: string; marketplaceName: string; units: number;
  gross: number; fees: number; unitCost: number;
}): Omit<LedgerJob, 'id' | 'dateIso'> | { error: string } {
  if (!(args.units >= 1) || !Number.isFinite(args.units)) return { error: 'Units sold must be at least 1.' };
  if (!(args.gross >= 0) || !Number.isFinite(args.gross)) return { error: 'Enter the amount received.' };
  if (!(args.fees >= 0) || !Number.isFinite(args.fees)) return { error: 'Fees cannot be negative.' };
  const cost = cents(args.unitCost * Math.round(args.units));
  return {
    productName: args.productName, sku: args.sku, marketplaceName: args.marketplaceName,
    unitsSold: Math.round(args.units), totalGramsDeducted: 0,
    grossRevenue: cents(args.gross), platformFees: cents(args.fees), productionCost: cost,
    netProfit: cents(args.gross - args.fees - cost), kind: 'sale',
  };
}

/** Put a deleted production entry's filament back, capped at the spool's original weight. */
export function restoreDeductions<S extends { id: string; remainingGrams: number; spoolWeightGrams: number }>(
  spools: S[], deductions: Array<{ spoolId: string; grams: number }> | undefined
): S[] {
  if (!deductions?.length) return spools;
  const back = new Map<string, number>();
  for (const d of deductions) back.set(d.spoolId, (back.get(d.spoolId) ?? 0) + d.grams);
  return spools.map((s) => {
    const g = back.get(s.id);
    return g ? { ...s, remainingGrams: Math.min(s.spoolWeightGrams > 0 ? s.spoolWeightGrams : s.remainingGrams + g, s.remainingGrams + g) } : s;
  });
}

/** A second tap on the same plate inside this window is ignored. */
export const DUPLICATE_WINDOW_MS = 4000;
export function isDuplicateTap(jobs: LedgerJob[], entry: { productName: string; kind?: string; totalGramsDeducted: number }, nowMs: number): boolean {
  const latest = jobs[0];
  if (!latest) return false;
  return latest.productName === entry.productName && (latest.kind ?? 'sale') === (entry.kind ?? 'sale') &&
    latest.totalGramsDeducted === entry.totalGramsDeducted && nowMs - Date.parse(latest.dateIso) < DUPLICATE_WINDOW_MS;
}

/** Correct a recorded sale. Cost per unit stays what it was; units, amount and fees change. */
export function editSale(job: LedgerJob, args: { units: number; gross: number; fees: number }): LedgerJob | { error: string } {
  if ((job.kind ?? 'sale') !== 'sale') return { error: 'Only sales can be edited. Delete a finished plate to put its filament back.' };
  const perUnit = job.unitsSold > 0 ? job.productionCost / job.unitsSold : 0;
  const e = saleEntry({ productName: job.productName, sku: job.sku, marketplaceName: job.marketplaceName, units: args.units, gross: args.gross, fees: args.fees, unitCost: perUnit });
  if ('error' in e) return e;
  return { ...job, ...e, id: job.id, dateIso: job.dateIso };
}
