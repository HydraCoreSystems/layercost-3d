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
    return g ? { ...s, remainingGrams: s.spoolWeightGrams > 0 ? Math.min(s.spoolWeightGrams, s.remainingGrams + g) : s.remainingGrams + g } : s;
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

type SpoolLike = { id: string; remainingGrams: number; spoolWeightGrams: number };
type Ded = { spoolId: string; grams: number };

export function groupDeductions(deductions: Ded[] = []): Ded[] {
  const gramsBySpool = new Map<string, number>();
  for (const { spoolId, grams } of deductions) {
    gramsBySpool.set(spoolId, (gramsBySpool.get(spoolId) ?? 0) + grams);
  }
  return Array.from(gramsBySpool, ([spoolId, grams]) => ({ spoolId, grams }));
}

/** Takes grams off spools, never below zero. Returns what was actually taken, so a delete puts back exactly that. */
export function applyDeductions<S extends SpoolLike>(spools: S[], deductions: Ded[]): { spools: S[]; actual: Ded[] } {
  const want = new Map<string, number>();
  for (const d of deductions) if (d.spoolId && d.grams > 0) want.set(d.spoolId, (want.get(d.spoolId) ?? 0) + d.grams);
  const actual: Ded[] = [];
  const next = spools.map((s) => {
    const w = want.get(s.id);
    if (!w) return s;
    const took = Math.min(Math.round(w), Math.max(0, s.remainingGrams));
    if (took > 0) actual.push({ spoolId: s.id, grams: took });
    return { ...s, remainingGrams: s.remainingGrams - took };
  });
  return { spools: next, actual };
}

/** Preview the inventory and ledger updates together before asking for confirmation. */
export function reviewProductionEdit<S extends SpoolLike & { colorName?: string }>(
  spools: S[], job: LedgerJob, newDeds: Ded[]
): { spools: S[]; job: LedgerJob & { deductions: Ded[] }; message: string } | { error: string } {
  if (job.kind !== 'production') return { error: 'Only a finished plate can be edited this way.' };
  if (newDeds.some((d) => !Number.isFinite(d.grams) || d.grams < 0)) return { error: 'Grams must be zero or more.' };
  const knownSpools = new Map(spools.map((spool) => [spool.id, spool]));
  if ([...(job.deductions ?? []), ...newDeds].some((d) => !knownSpools.has(d.spoolId))) {
    return { error: 'A spool used by this plate was deleted. The original deductions are still recorded and this plate cannot be edited.' };
  }

  const restored = restoreDeductions(spools, job.deductions);
  const requested = groupDeductions(newDeds);
  const { spools: after, actual } = applyDeductions(restored, requested);
  const actualBySpool = new Map(actual.map((d) => [d.spoolId, d.grams]));
  const lines = requested.map(({ spoolId, grams }) => {
    const name = knownSpools.get(spoolId)?.colorName || spoolId;
    const taken = actualBySpool.get(spoolId) ?? 0;
    const rounded = Math.round(grams);
    return taken < rounded
      ? `${name}: ${taken} g will be deducted (${rounded} g requested, limited by spool stock).`
      : `${name}: ${taken} g will be deducted.`;
  });
  const updated = { ...job, deductions: actual, totalGramsDeducted: actual.reduce((sum, d) => sum + d.grams, 0) };
  return { spools: after, job: updated, message: ['The previous deductions will be restored before applying these amounts.', ...lines].join('\n') };
}

/** Apply only the deductions the user reviewed, including any caps. */
export function editProduction<S extends SpoolLike>(
  spools: S[], job: LedgerJob, newDeds: Ded[], confirmed: Ded[]
): { spools: S[]; job: LedgerJob } | { error: string } {
  const reviewed = reviewProductionEdit(spools, job, newDeds);
  if ('error' in reviewed) return { error: reviewed.error };
  const expected = new Map(confirmed.map((d) => [d.spoolId, d.grams]));
  if (expected.size !== reviewed.job.deductions.length || reviewed.job.deductions.some((d) => expected.get(d.spoolId) !== d.grams)) {
    return { error: 'Spool stock changed. Review the deductions again before saving.' };
  }
  return { spools: reviewed.spools, job: reviewed.job };
}
