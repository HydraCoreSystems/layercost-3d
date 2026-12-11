import { describe, it, expect } from 'vitest';
import { rescue, layerSteps, type RescueInput } from '../rescue';

const base: RescueInput = { result: 'too_slow', material: 'PLA', layerHeightMm: 0.12, nozzleMm: 0.4, enclosed: false, nozzleHardened: false, useText: 'desk clip', today: '2026-12-10' };

describe('rescue path', () => {
  it('offers one taller layer inside the sourced window when too slow', () => {
    const r = rescue(base);
    expect(r.change).toMatchObject({ setting: 'Layer height', from: '0.12 mm', to: '0.16 mm' });
    expect(r.change!.ruleIds.length).toBe(2);
    expect(r.rules.every((x) => x.url.startsWith('https://'))).toBe(true);
  });
  it('never steps past the window top', () => {
    const r = rescue({ ...base, layerHeightMm: 0.28 });
    expect(r.change).toBeNull();
    expect(r.noChangeText).toMatch(/top of the window/);
  });
  it('unknown layer height gets no change', () => {
    expect(rescue({ ...base, layerHeightMm: null }).change).toBeNull();
  });
  it('warped ABS on an open printer points to an enclosure, PLA gets no guess', () => {
    expect(rescue({ ...base, result: 'warped', material: 'ABS' }).change?.setting).toBe('Enclosure');
    const p = rescue({ ...base, result: 'warped' });
    expect(p.change).toBeNull();
    expect(p.noChangeText).toMatch(/will not guess/);
  });
  it('broke with fiber filament and a soft nozzle points to the nozzle', () => {
    expect(rescue({ ...base, result: 'broke', material: 'PETG-CF' }).change?.setting).toBe('Nozzle');
  });
  it('broke PLA in a warm place points to a higher heat material, not one named answer', () => {
    expect(rescue({ ...base, result: 'broke', useText: 'dash mount in my car' }).change?.to).toMatch(/higher heat rating/);
  });
  it('never returns more than one change and always says how to retest', () => {
    for (const result of ['broke', 'warped', 'ugly_top', 'supports_fought', 'too_slow'] as const) {
      const r = rescue({ ...base, result });
      expect(r.retest).toMatch(r.change ? /one setting/ : /nothing to retest/);
      expect(Array.isArray((r as any).changes)).toBe(false);
    }
  });
  it('unknown enclosure is not a reason to say enclose', () => {
    expect(rescue({ ...base, result: 'warped', material: 'ABS', enclosed: null }).change).toBeNull();
  });
  it('layer steps scale with the nozzle', () => {
    expect(layerSteps(0.6)[0]).toBe(0.12);
    expect(layerSteps(0.4)).toContain(0.32);
  });
  it('out of date rules give no change', () => {
    expect(rescue({ ...base, today: '2028-01-01' }).change).toBeNull();
  });
});
