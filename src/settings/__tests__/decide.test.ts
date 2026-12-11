import { describe, it, expect } from 'vitest';
import { decide } from '../decide';
import type { BriefInput } from '../types';

const base: BriefInput = {
  nozzleMm: 0.4, layerHeightMm: 0.2, material: 'PLA', useText: 'desk organizer', thicknessMm: 0.8,
  machine: { enclosed: false, hotendMaxC: 300, nozzleHardened: false },
  spoolRangeC: { min: 190, max: 230 }, today: '2026-12-10',
};

describe('decide', () => {
  it('intersects the two layer height rules for a 0.4 nozzle', () => {
    const r = decide(base);
    const l = r.lines.find((x) => x.setting.startsWith('Layer height'))!;
    expect(l.value).toBe('0.08 to 0.28 mm');
    expect(l.ruleIds).toEqual(['layer-prusa-80', 'layer-bambu-20-70']);
    expect(l.capped).toContain('Bambu');
  });
  it('warns when layer height is above the limit', () => {
    const r = decide({ ...base, layerHeightMm: 0.32 });
    expect(r.warnings.join(' ')).toMatch(/above the 0.28/);
  });
  it('unknown nozzle gives no value', () => {
    const r = decide({ ...base, nozzleMm: null });
    expect(r.lines[0].value).toBeNull();
  });
  it('caps the temperature range at the hotend limit', () => {
    const r = decide({ ...base, spoolRangeC: { min: 240, max: 280 }, machine: { ...base.machine, hotendMaxC: 260 } });
    const t = r.lines.find((x) => x.setting.startsWith('Nozzle'))!;
    expect(t.value).toBe('240 to 260 C');
    expect(t.capped).toContain('260');
  });
  it('states impossible pairs plainly', () => {
    const r = decide({ ...base, spoolRangeC: { min: 270, max: 300 }, machine: { ...base.machine, hotendMaxC: 250 } });
    expect(r.lines.find((x) => x.setting.startsWith('Nozzle'))!.value).toBeNull();
    expect(r.warnings.length).toBe(1);
  });
  it('no spool range means use the slicer profile, never a chart', () => {
    const r = decide({ ...base, spoolRangeC: null });
    expect(r.lines.find((x) => x.setting.startsWith('Nozzle'))!.value).toBeNull();
  });
  it('computes top layers by rounding up', () => {
    const r = decide({ ...base, thicknessMm: 0.9, layerHeightMm: 0.2 });
    expect(r.lines.find((x) => x.setting.startsWith('Top'))!.value).toBe('5');
  });
  it('refuses safety and resin uses with no lines', () => {
    for (const t of ['bracket for a climbing harness', 'cup for food', 'brake duct for my car', 'resin miniature', 'medical splint', 'pressure fitting', 'electrical enclosure for mains']) {
      const r = decide({ ...base, useText: t });
      expect(r.refused, t).not.toBeNull();
      expect(r.lines).toHaveLength(0);
    }
  });
  it('passes harmless uses that share a word with a refusal', () => {
    for (const t of ['model car for a shelf', 'desk brace for a monitor arm', 'bottle opener keychain', 'toy car wheel']) {
      expect(decide({ ...base, useText: t }).refused, t).toBeNull();
    }
  });
  it('the use class safety refuses whatever the words say', () => {
    expect(decide({ ...base, useText: 'a clip', useClass: 'safety' }).refused).not.toBeNull();
  });
  it('rejects an invalid temperature pair and reads blends honestly', () => {
    const r = decide({ ...base, spoolRangeC: { min: 260, max: 200 } });
    expect(r.lines.find((l) => l.setting === 'Nozzle temperature range')?.value).toBeNull();
    expect(decide({ ...base, material: 'PLA+PETG' }).warnings.join(' ')).toMatch(/blends/);
  });
  it('does not refuse on harmless words', () => {
    expect(decide({ ...base, useText: 'cable clip for my desk' }).refused).toBeNull();
  });
  it('gates ABS on open frame and fiber filament on soft nozzle', () => {
    expect(decide({ ...base, material: 'ABS' }).warnings.join(' ')).toMatch(/open frame/);
    expect(decide({ ...base, material: 'PETG-CF' }).warnings.join(' ')).toMatch(/soft/);
  });
  it('expired sourced rules are downgraded and no value is invented', () => {
    const r = decide({ ...base, today: '2028-01-01' });
    expect(r.downgraded).toContain('layer-prusa-80');
    expect(r.lines[0].value).toBeNull();
  });
  it('always lists what stayed untouched', () => {
    expect(decide(base).untouched.length).toBeGreaterThan(3);
    expect(decide({ ...base, useText: 'food cup' }).untouched.length).toBeGreaterThan(3);
  });
  it('every sourced rule used carries a url', () => {
    for (const rule of decide({ ...base, material: 'ABS' }).rulesUsed) {
      if (rule.kind === 'sourced') expect(rule.url).toMatch(/^https:\/\//);
    }
  });
});
