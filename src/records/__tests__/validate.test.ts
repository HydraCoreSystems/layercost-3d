import { describe, it, expect } from 'vitest';
import { readBackup, buildBackup } from '../backup';
import { parsePersistedState, DEFAULT_PRINTERS, DEFAULT_SPOOLS, DEFAULT_SETTINGS, DEFAULT_CURRENT_QUOTE } from '../../store/useLayerCostStore';

const good = () => ({ settings: DEFAULT_SETTINGS, printers: [DEFAULT_PRINTERS[0]], spools: [DEFAULT_SPOOLS[0]], hardware: [], catalog: [], completedJobs: [], currentQuote: DEFAULT_CURRENT_QUOTE });
const wrap = (d: unknown) => JSON.stringify({ app: 'layercost3d', kind: 'backup', schemaVersion: 2, exportedAt: '2026-12-11T00:00:00Z', data: { ...(d as object), schemaVersion: 2 } });

describe('backup and saved state validation', () => {
  it('accepts a good backup', () => {
    expect(readBackup(buildBackup(good() as any)).ok).toBe(true);
  });
  it('rejects a backup with no printers or no spools, whole', () => {
    expect(readBackup(wrap({ ...good(), printers: [] })).ok).toBe(false);
    expect(readBackup(wrap({ ...good(), spools: [] })).ok).toBe(false);
  });
  it('rejects wrong types and NaN-like values', () => {
    const r = readBackup(wrap({ ...good(), spools: [{ ...DEFAULT_SPOOLS[0], spoolWeightGrams: 0 }] }));
    expect(r.ok).toBe(false);
    const r2 = readBackup(wrap({ ...good(), printers: [{ ...DEFAULT_PRINTERS[0], purchasePrice: 'free' }] }));
    expect(r2.ok).toBe(false);
    const r3 = readBackup(wrap({ ...good(), currentQuote: { id: 'x' } }));
    expect(r3.ok).toBe(false);
    if (!r3.ok) expect(r3.reason).toBe('damaged');
  });
  it('saved state with damaged records loads cleaned, never throws', () => {
    const raw = JSON.stringify({ ...good(), schemaVersion: 2, printers: [{ id: 5 }], spools: 'nope', currentQuote: { filamentSlots: null }, catalog: [null, 4], completedJobs: [{ id: 1 }] });
    const s = parsePersistedState(raw)!;
    expect(s.printers.length).toBeGreaterThan(0);
    expect(s.spools.length).toBeGreaterThan(0);
    expect(Array.isArray(s.currentQuote.filamentSlots)).toBe(true);
    expect(s.catalog).toEqual([]);
    expect(s.completedJobs).toEqual([]);
  });
});
