import { describe, it, expect } from 'vitest';
import { ledgerTotals, productionEntry, saleEntry, restoreDeductions, withoutSeededSamples, isDuplicateTap, checkSubmission, LedgerJob } from '../ledger';
import { DEFAULT_COMPLETED_JOBS } from '../../store/useLayerCostStore';

const mk = (e: Omit<LedgerJob, 'id' | 'dateIso'>, id = 'x', dateIso = new Date().toISOString()): LedgerJob => ({ ...e, id, dateIso });

describe('ledger', () => {
  it('a fresh install has no sales in the totals', () => {
    expect(DEFAULT_COMPLETED_JOBS).toEqual([]);
    expect(ledgerTotals(DEFAULT_COMPLETED_JOBS).grossRevenue).toBe(0);
  });
  it('finishing a plate is production, not a sale', () => {
    const p = productionEntry({ productName: 'A', sku: '', marketplaceName: 'Etsy', units: 4, deductions: [{ spoolId: 's1', grams: 100.4 }], plateCost: 3.456 });
    const t = ledgerTotals([mk(p)]);
    expect(t.grossRevenue).toBe(0);
    expect(t.netOnSales).toBe(0);
    expect(t.unitsSold).toBe(0);
    expect(t.platesFinished).toBe(1);
    expect(t.gramsUsed).toBe(100);
    expect(t.productionCost).toBe(3.46);
  });
  it('a confirmed sale counts money and rejects bad numbers', () => {
    const s = saleEntry({ productName: 'A', sku: '', marketplaceName: 'Etsy', units: 2, gross: 30, fees: 4, unitCost: 3 });
    if ('error' in s) throw new Error('unexpected');
    expect(s.netProfit).toBe(20);
    expect(ledgerTotals([mk(s)]).grossRevenue).toBe(30);
    expect('error' in saleEntry({ productName: 'A', sku: '', marketplaceName: 'x', units: 0, gross: 1, fees: 0, unitCost: 1 })).toBe(true);
    expect('error' in saleEntry({ productName: 'A', sku: '', marketplaceName: 'x', units: 1, gross: NaN, fees: 0, unitCost: 1 })).toBe(true);
  });
  it('deleting production puts the filament back, never above the spool weight', () => {
    const spools = [{ id: 's1', remainingGrams: 900, spoolWeightGrams: 1000 }, { id: 's2', remainingGrams: 10, spoolWeightGrams: 1000 }];
    const out = restoreDeductions(spools, [{ spoolId: 's1', grams: 500 }, { spoolId: 's2', grams: 100 }]);
    expect(out[0].remainingGrams).toBe(1000);
    expect(out[1].remainingGrams).toBe(110);
  });
  it('removes the old seeded sample sales from saved data', () => {
    const jobs = [{ id: 'job-1', productName: 'Mid-Century Ribbed Self-Watering Planter (4")' }, { id: 'job-2', productName: 'Articulated Flexi Rubber Duck (3-Color AMS)' }, { id: 'job-9', productName: 'Mine' }];
    expect(withoutSeededSamples(jobs).map((j) => j.id)).toEqual(['job-9']);
  });
  it('the confirmation id alone decides: a replay is a duplicate, a rapid genuine entry is kept', () => {
    const p = productionEntry({ productName: 'A', sku: '', marketplaceName: 'Etsy', units: 1, deductions: [{ spoolId: 's1', grams: 50 }], plateCost: 1 });
    const now = Date.now();
    const jobs = [mk({ ...p, submissionId: 'sub-a' }, 'j', new Date(now - 500).toISOString())];
    // The same confirmation replayed is a duplicate however much time has passed.
    expect(isDuplicateTap(jobs, { ...p, submissionId: 'sub-a' }, now)).toBe(true);
    expect(isDuplicateTap(jobs, { ...p, submissionId: 'sub-a' }, now + 10000)).toBe(true);
    // A genuine second entry 500 ms later carries its own id and is never dropped.
    expect(isDuplicateTap(jobs, { ...p, submissionId: 'sub-b' }, now)).toBe(false);
    expect(checkSubmission(jobs, { ...p, submissionId: 'sub-b' })).toEqual({ ok: true, submissionId: 'sub-b' });
    // The whole ledger is searched: replaying the first confirmation after a later
    // entry was recorded is still a duplicate.
    const later = [...jobs, mk({ ...p, submissionId: 'sub-b' }, 'k', new Date(now).toISOString())];
    expect(isDuplicateTap(later, { ...p, submissionId: 'sub-a' }, now + 10000)).toBe(true);
    // No id is refused by name, never guessed at from timing.
    expect(isDuplicateTap(jobs, p, now)).toBe(false);
    expect(checkSubmission(jobs, p)).toMatchObject({ ok: false, reason: 'missing_submission_id' });
  });
});
