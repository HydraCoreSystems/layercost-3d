import { describe, it, expect } from 'vitest';
import { planBoard, type PlanJob, type PlanPrinter } from '../board';

const P = (id: string, o: Partial<PlanPrinter> = {}): PlanPrinter => ({ id, name: id, enclosed: false, nozzleHardened: false, bedMm: [256, 256], availableFromMin: 0, ...o });
const J = (id: string, o: Partial<PlanJob> = {}): PlanJob => ({ id, name: id, printMinutes: 60, material: 'PLA', needsEnclosure: false, needsHardened: false, footprintMm: [100, 100], dueMin: null, priority: 1, ...o });

describe('planBoard', () => {
  it('spreads jobs over printers and finishes earliest', () => {
    const r = planBoard([P('a'), P('b')], [J('1'), J('2'), J('3')]);
    expect(r.placements.map((p) => p.printerId)).toEqual(['a', 'b', 'a']);
    expect(r.printerEndMin).toEqual({ a: 120, b: 60 });
  });
  it('is deterministic', () => {
    const args: [PlanPrinter[], PlanJob[]] = [[P('a'), P('b')], [J('1', { dueMin: 90 }), J('2', { dueMin: 30 }), J('3')]];
    expect(planBoard(...args)).toEqual(planBoard(...args));
  });
  it('never guesses unknown print time', () => {
    const r = planBoard([P('a')], [J('1', { printMinutes: null })]);
    expect(r.placements).toHaveLength(0);
    expect(r.unplaced[0].reason).toMatch(/unknown/);
  });
  it('respects enclosure, hardened nozzle and bed size', () => {
    const r = planBoard([P('open'), P('box', { enclosed: true, nozzleHardened: true, bedMm: [350, 350] })],
      [J('abs', { needsEnclosure: true, needsHardened: true }), J('big', { footprintMm: [300, 300] })]);
    expect(r.placements.every((p) => p.printerId === 'box')).toBe(true);
  });
  it('rejects a job with an unknown footprint on a printer with unknown bed', () => {
    expect(planBoard([P('a', { bedMm: null })], [J('1')]).unplaced).toHaveLength(1);
  });
  it('adds only the swap time the person entered and flags late jobs', () => {
    const r = planBoard([P('a')], [J('1', { material: 'PLA' }), J('2', { material: 'PETG', dueMin: 100, priority: 2, changeoverMin: 12 })]);
    expect(r.placements[1].swapMin).toBe(12);
    expect(r.placements[1].late).toBe(true);
    const none = planBoard([P('a')], [J('1', { material: 'PLA' }), J('2', { material: 'PETG', priority: 2 })]);
    expect(none.placements[1].swapMin).toBe(0);
  });
  it('says what is unknown instead of refusing without a reason', () => {
    const r = planBoard([{ ...P('a'), nozzleHardened: null }], [J('1', { needsHardened: true })]);
    expect(r.unplaced[0].reason).toMatch(/nozzle material/);
  });
  it('orders by priority then due date', () => {
    const r = planBoard([P('a')], [J('late', { priority: 2 }), J('soon', { priority: 1, dueMin: 200 }), J('sooner', { priority: 1, dueMin: 100 })]);
    expect(r.placements.map((p) => p.jobId)).toEqual(['sooner', 'soon', 'late']);
  });
});
