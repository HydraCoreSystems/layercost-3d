import { describe, it, expect } from 'vitest';
import { hm, signedMoney } from '../format';
describe('format', () => {
  it('never reads 60 minutes', () => { expect(hm(3599)).toBe('1 h 0 min'); expect(hm(5400)).toBe('1 h 30 min'); expect(hm(540)).toBe('9 min'); });
  it('negative profit has no plus', () => { expect(signedMoney(-1.5)).toBe('-$1.50'); expect(signedMoney(2)).toBe('+$2.00'); });
});
