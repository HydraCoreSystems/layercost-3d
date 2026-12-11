import { describe, it, expect } from 'vitest';
import { buildRecipes } from '../recipes';
import type { OutcomeEntry } from '../../perks/perks';

const o = (id: string, result: OutcomeEntry['result'], extra: Partial<OutcomeEntry> = {}): OutcomeEntry => ({
  id, receiptId: id, atIso: `2026-12-0${id}T00:00:00Z`, result, nextChange: null, material: 'PLA', printerLabel: 'Bambu A1', grams: null, seconds: null, ...extra,
});

describe('recipe book', () => {
  it('groups by material and printer, ignoring case', () => {
    const r = buildRecipes([o('1', 'worked', { grams: 10 }), o('2', 'worked', { material: 'pla', printerLabel: 'bambu a1', grams: 20 })]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ worked: 2, total: 2, avgGrams: 15 });
  });
  it('needs at least one worked print', () => {
    expect(buildRecipes([o('1', 'broke')])).toEqual([]);
  });
  it('keeps unknown averages as null, not zero', () => {
    expect(buildRecipes([o('1', 'worked')])[0].avgGrams).toBeNull();
  });
  it('names the most common problem and lists tried changes once', () => {
    const r = buildRecipes([o('1', 'worked'), o('2', 'warped', { nextChange: 'brim' }), o('3', 'warped', { nextChange: 'brim' }), o('4', 'too_slow')])[0];
    expect(r.commonProblem).toBe('warped');
    expect(r.tried).toEqual(['brim']);
  });
  it('skips outcomes with no material', () => {
    expect(buildRecipes([o('1', 'worked', { material: null })])).toEqual([]);
  });
});
