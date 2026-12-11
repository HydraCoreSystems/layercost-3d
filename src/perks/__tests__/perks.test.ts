import { describe, it, expect } from 'vitest';
import {
  PERK_CONFIG, emptyPerks, startTrial, trialStatus, effectiveTier, earnedSlotCount, freePlanSlotLimit, jobsToNextSlot,
  claimFreeJob, isFreeJob, freeJobAvailable, compareReceipts, newOutcome, memoryFor, readPerks, type OutcomeEntry,
} from '../perks';

const T0 = new Date('2026-12-10T12:00:00Z');
const day = (n: number) => new Date(T0.getTime() + n * 86_400_000);
const out = (receiptId: string | null, extra: Partial<OutcomeEntry> = {}): OutcomeEntry => ({
  id: `o-${receiptId}-${Math.random()}`, receiptId, atIso: '2026-12-10T00:00:00Z', result: 'worked', nextChange: null, material: 'PLA', printerLabel: 'A1', grams: 10, seconds: 600, ...extra,
});
const rc = (id: string, grams: number | null, seconds: number | null): any => ({
  id, file: { name: `${id}.3mf` }, printer: { value: 'A1' }, totalGrams: { value: grams }, printSeconds: { value: seconds },
  slots: [{ material: { value: 'PLA' } }],
  settings: { layerHeightMm: { value: 0.2 }, infillPercent: { value: 15 } },
});

describe('studio trial', () => {
  it('starts once and never restarts', () => {
    const a = startTrial(emptyPerks(), T0);
    const b = startTrial(a, day(30));
    expect(b.trialStartedIso).toBe(T0.toISOString());
  });
  it('lifts free to studio while active and drops back after', () => {
    const p = startTrial(emptyPerks(), T0);
    expect(effectiveTier('free', p, day(1))).toBe('studio');
    expect(effectiveTier('free', p, day(PERK_CONFIG.studioTrialDays))).toBe('free');
  });
  it('never lowers a paid plan, and never touches the verified tier', () => {
    const p = startTrial(emptyPerks(), T0);
    expect(effectiveTier('pro', p, day(100))).toBe('pro');
    expect(effectiveTier('studio', emptyPerks(), T0)).toBe('studio');
    expect(effectiveTier('free', emptyPerks(), T0)).toBe('free');
  });
  it('an earlier clock does not extend the trial', () => {
    const p = startTrial(emptyPerks(), T0);
    const s = trialStatus(p, day(-10));
    expect(s.state === 'active' && s.daysLeft <= PERK_CONFIG.studioTrialDays).toBe(true);
  });
  it('reports days left and the end', () => {
    const p = startTrial(emptyPerks(), T0);
    const s = trialStatus(p, day(3));
    expect(s.state).toBe('active');
    if (s.state === 'active') expect(s.daysLeft).toBe(PERK_CONFIG.studioTrialDays - 3);
    expect(trialStatus(p, day(PERK_CONFIG.studioTrialDays + 1)).state).toBe('ended');
  });
});

describe('earned slots', () => {
  it('starts at the free line', () => { expect(freePlanSlotLimit([])).toBe(PERK_CONFIG.freeSlots); });
  it('one slot per real job, distinct jobs only', () => {
    expect(earnedSlotCount([out('a'), out('a'), out('a')])).toBe(1);
    expect(freePlanSlotLimit([out('a'), out('b')])).toBe(3);
  });
  it('outcomes with no imported file earn nothing', () => {
    expect(earnedSlotCount([out(null), out(null)])).toBe(0);
  });
  it('stops at the ceiling of 5 slots in total', () => {
    const many = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((i) => out(i));
    expect(freePlanSlotLimit(many)).toBe(5);
    expect(jobsToNextSlot(many)).toBeNull();
  });
  it('says how many jobs remain', () => { expect(jobsToNextSlot([])).toBe(1); });
});

describe('free first job', () => {
  it('is claimed by the first import only', () => {
    let p = emptyPerks();
    expect(freeJobAvailable(p)).toBe(true);
    p = claimFreeJob(p, 'r1');
    p = claimFreeJob(p, 'r2');
    expect(isFreeJob(p, 'r1')).toBe(true);
    expect(isFreeJob(p, 'r2')).toBe(false);
    expect(freeJobAvailable(p)).toBe(false);
  });
  it('no receipt means no free job', () => { expect(isFreeJob(claimFreeJob(emptyPerks(), 'r1'), null)).toBe(false); });
});

describe('second job compare', () => {
  it('shows real grams and hours with change figures', () => {
    const c = compareReceipts(rc('a', 100, 7200), rc('b', 80, 5400));
    expect(c.rows[0]).toMatchObject({ a: '100.0 g', b: '80.0 g', delta: '-20%' });
    expect(c.rows[1]).toMatchObject({ a: '2 h 0 min', b: '1 h 30 min', delta: '-25%' });
  });
  it('shows missing as missing and gives no change figure', () => {
    const c = compareReceipts(rc('a', 100, null), rc('b', 80, 5400));
    expect(c.rows[1].a).toBe('not in the file');
    expect(c.rows[1].delta).toBeNull();
  });
  it('invents no money', () => {
    const c = compareReceipts(rc('a', 100, 7200), rc('b', 80, 5400));
    expect(JSON.stringify(c)).not.toMatch(/\$/);
  });
});

describe('outcomes memory', () => {
  it('copies facts from the receipt', () => {
    const o = newOutcome(rc('a', 12.5, 900), 'warped', '  raise bed 5 C ', T0);
    expect(o).toMatchObject({ receiptId: 'a', material: 'PLA', printerLabel: 'A1', grams: 12.5, nextChange: 'raise bed 5 C' });
  });
  it('recalls by material or printer, newest first', () => {
    const list = [out('a', { atIso: '2026-12-01T00:00:00Z' }), out('b', { atIso: '2026-12-05T00:00:00Z' }), out('c', { material: 'ABS', printerLabel: 'X1' })];
    expect(memoryFor(list, 'PLA', null).map((o) => o.receiptId)).toEqual(['b', 'a']);
    expect(memoryFor(list, null, null)).toEqual([]);
  });
  it('repairs a bad saved perk record to empty', () => {
    expect(readPerks({ trialStartedIso: 'nope', freeJobReceiptId: 5 })).toEqual(emptyPerks());
  });
});

import { newOutcome as newOutcomeB } from '../perks';
describe('outcome identity', () => {
  it('the same job gets the same entry id, so a changed result replaces it', () => {
    const a = newOutcomeB(null, 'worked' as any, null, new Date(1), 'quote-1');
    const b = newOutcomeB(null, 'failed' as any, null, new Date(2), 'quote-1');
    expect(a.id).toBe(b.id);
  });
});
