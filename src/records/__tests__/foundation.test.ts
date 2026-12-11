import { describe, expect, it } from 'vitest';
import { CURRENT_SCHEMA_VERSION, migrateSave, readExtras } from '../migrations';
import { BACKUP_APP_ID, buildBackup, readBackup } from '../backup';
import {
  DEFAULT_CATALOG,
  DEFAULT_PRINTERS,
  DEFAULT_SETTINGS,
  DEFAULT_SPOOLS, DEFAULT_CURRENT_QUOTE,
  isNewerSave,
  parsePersistedState,
} from '../../store/useLayerCostStore';
import type { MachineRecord, SliceReceipt, SpoolRecord } from '../types';

// A save exactly as the shipped version 1.0.0 builds wrote it: no schemaVersion, no new records.
const OLD_SAVE = {
  membershipTier: 'studio',
  onboardingCompleted: true,
  settings: { ...DEFAULT_SETTINGS, defaultLaborRate: 33 },
  printers: [DEFAULT_PRINTERS[0]],
  spools: [DEFAULT_SPOOLS[0], DEFAULT_SPOOLS[1]],
  hardware: [],
  currentQuote: { ...DEFAULT_CURRENT_QUOTE, productName: 'Old quote' },
  catalog: [DEFAULT_CATALOG[0]],
  completedJobs: [],
};

const machine: MachineRecord = {
  id: 'm1', printerProfileId: DEFAULT_PRINTERS[0].id, name: 'Shop P1S', brand: null, model: null,
  buildVolumeMm: null, nozzleDiameterMm: 0.4, nozzleMaterial: null, enclosure: 'unknown',
  hotendMaxC: null, bedMaxC: null, plateType: null, multicolorSlots: null, slicerName: null,
  slicerVersion: null, serviceNotes: null, recordedPrintHours: null, sources: [], updatedIso: '2026-12-10T00:00:00Z',
};
const spool: SpoolRecord = {
  id: 's1', spoolId: DEFAULT_SPOOLS[0].id, maker: 'Maker', product: null, material: 'PLA', diameterMm: 1.75,
  labelTempMinC: null, labelTempMaxC: null, emptySpoolGrams: null, storage: null,
  drying: [{ dateIso: '2026-12-01', hours: 6, tempC: null }], weights: [], outcomes: [], sources: [], updatedIso: '2026-12-10T00:00:00Z',
};

describe('migration ladder', () => {
  it('loads an old unversioned save, keeps every field, and adds the new records empty', () => {
    const state = parsePersistedState(JSON.stringify(OLD_SAVE))!;
    expect(state.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(state.settings.defaultLaborRate).toBe(33);
    expect(state.printers).toEqual([DEFAULT_PRINTERS[0]]);
    expect(state.spools).toHaveLength(2);
    expect(state.catalog).toEqual([DEFAULT_CATALOG[0]]);
    expect(state.machines).toEqual([]);
    expect(state.spoolRecords).toEqual([]);
    expect(state.sliceReceipts).toEqual([]);
    expect(state.jobLedger).toEqual([]);
    expect(state.shopTimeZone).toBeNull();
    expect(state.membershipTier).toBe('free');
  });

  it('never leaves the app with no printer or spool, and keeps an emptied catalog empty', () => {
    const state = parsePersistedState(JSON.stringify({ ...OLD_SAVE, spools: [], printers: [], catalog: [] }))!;
    expect(state.spools.length).toBeGreaterThan(0);
    expect(state.printers.length).toBeGreaterThan(0);
    expect(state.catalog).toEqual([]);
  });

  it('round trips a new save with every new record', () => {
    const save = {
      ...OLD_SAVE,
      schemaVersion: 1,
      machines: [machine],
      spoolRecords: [spool],
      jobLedger: [{ id: 'j1', dateIso: '2026-12-10', kind: 'observed', receiptId: null, machineId: 'm1', spoolRecordId: 's1', plates: 1, gramsObserved: 12, revenue: null }],
      shopTimeZone: 'America/New_York',
    };
    const state = parsePersistedState(JSON.stringify(save))!;
    expect(state.machines).toEqual([machine]);
    expect(state.spoolRecords).toEqual([spool]);
    expect(state.jobLedger[0].revenue).toBeNull();
    expect(state.shopTimeZone).toBe('America/New_York');
    const again = parsePersistedState(JSON.stringify(state))!;
    expect(again.machines).toEqual(state.machines);
    expect(again.spoolRecords).toEqual(state.spoolRecords);
  });

  it('repairs wrong shapes to empty and never throws', () => {
    const extras = readExtras({ machines: 'x', spoolRecords: 5, jobLedger: null, shopTimeZone: 7 });
    expect(extras.machines).toEqual([]);
    expect(extras.spoolRecords).toEqual([]);
    expect(extras.shopTimeZone).toBeNull();
  });

  it('refuses to load, and flags, a save from a newer build so it is never overwritten', () => {
    const raw = JSON.stringify({ ...OLD_SAVE, schemaVersion: CURRENT_SCHEMA_VERSION + 1 });
    expect(migrateSave(JSON.parse(raw)).ok).toBe(false);
    expect(parsePersistedState(raw)).toBeNull();
    expect(isNewerSave(raw)).toBe(true);
    expect(isNewerSave(JSON.stringify(OLD_SAVE))).toBe(false);
    expect(isNewerSave('{bad')).toBe(false);
  });

  it('records the unknown as null, never zero, on a new machine', () => {
    expect(machine.hotendMaxC).toBeNull();
    expect(machine.buildVolumeMm).toBeNull();
    expect(machine.recordedPrintHours).toBeNull();
  });
});

describe('backup and restore', () => {
  const full = { ...OLD_SAVE, schemaVersion: 1, machines: [machine], spoolRecords: [spool], briefs: [], sliceReceipts: [] as SliceReceipt[], jobLedger: [], shopTimeZone: 'America/Chicago' };

  it('carries every record and never the plan tier', () => {
    const text = buildBackup(full, new Date('2026-12-10T12:00:00Z'));
    const env = JSON.parse(text);
    expect(env.app).toBe(BACKUP_APP_ID);
    expect(env.data.membershipTier).toBeUndefined();
    const back = readBackup(text);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    const state = parsePersistedState(JSON.stringify(back.data))!;
    expect(state.machines).toEqual([machine]);
    expect(state.spoolRecords).toEqual([spool]);
    expect(state.spools).toHaveLength(2);
    expect(state.shopTimeZone).toBe('America/Chicago');
    expect(state.membershipTier).toBe('free');
  });

  it('a backup that claims a studio tier still restores as free', () => {
    const text = JSON.stringify({ app: BACKUP_APP_ID, kind: 'backup', schemaVersion: 1, exportedAt: 'x', data: { ...full, membershipTier: 'studio' } });
    const back = readBackup(text);
    expect(back.ok && (back.data as any).membershipTier).toBeFalsy();
  });

  it('reads the older web export that had no envelope', () => {
    const web = JSON.stringify({ exportedAt: '2026-11-01T00:00:00Z', settings: DEFAULT_SETTINGS, printers: [DEFAULT_PRINTERS[0]], spools: [DEFAULT_SPOOLS[0]], hardware: [], catalog: [], completedJobs: [] });
    const back = readBackup(web);
    expect(back.ok).toBe(true);
    if (back.ok) expect(parsePersistedState(JSON.stringify(back.data))!.printers).toHaveLength(1);
  });

  it('refuses junk cleanly', () => {
    expect(readBackup('not json')).toEqual({ ok: false, reason: 'not_json' });
    expect(readBackup('[1,2]')).toEqual({ ok: false, reason: 'not_layercost' });
    expect(readBackup('{"hello":1}')).toEqual({ ok: false, reason: 'not_layercost' });
    expect(readBackup(JSON.stringify({ app: BACKUP_APP_ID, kind: 'backup', data: {} }))).toEqual({ ok: false, reason: 'empty' });
    expect(readBackup('x'.repeat(26 * 1024 * 1024))).toEqual({ ok: false, reason: 'too_large' });
    const newer = JSON.stringify({ app: BACKUP_APP_ID, kind: 'backup', data: { ...full, schemaVersion: 99 } });
    expect(readBackup(newer)).toEqual({ ok: false, reason: 'newer_than_app' });
  });
});

describe('schema 2: shop memory and device local perks', () => {
  it('moves a version 1 save up with empty outcomes and a fresh perk record', () => {
    const m = migrateSave({ ...OLD_SAVE, schemaVersion: 1, machines: [], spoolRecords: [], briefs: [], sliceReceipts: [], jobLedger: [], shopTimeZone: null });
    expect(m.ok).toBe(true);
    if (!m.ok) return;
    const x = readExtras(m.save);
    expect(x.schemaVersion).toBe(2);
    expect(x.outcomes).toEqual([]);
    expect(x.perks).toEqual({ trialStartedIso: null, freeJobReceiptId: null, freeCompareUsed: false });
  });
  it('a backup never carries the trial or the free job, but does carry outcomes', () => {
    const outcome = { id: 'o1', receiptId: 'r1', atIso: '2026-12-10T00:00:00Z', result: 'worked', nextChange: null, material: 'PLA', printerLabel: 'A1', grams: 5, seconds: 60 };
    const state = { ...OLD_SAVE, schemaVersion: 2, outcomes: [outcome], perks: { trialStartedIso: '2026-12-10T00:00:00Z', freeJobReceiptId: 'r1', freeCompareUsed: true } };
    const env = JSON.parse(buildBackup(state, new Date('2026-12-10T12:00:00Z')));
    expect(env.data.perks).toBeUndefined();
    expect(env.data.outcomes).toEqual([outcome]);
  });
  it('a saved perk record with bad values is repaired to empty', () => {
    const m = migrateSave({ ...OLD_SAVE, schemaVersion: 2, outcomes: 'nope', perks: { trialStartedIso: 'not a date', freeCompareUsed: 'yes' } });
    if (!m.ok) throw new Error('x');
    const x = readExtras(m.save);
    expect(x.outcomes).toEqual([]);
    expect(x.perks.trialStartedIso).toBeNull();
    expect(x.perks.freeCompareUsed).toBe(false);
  });
});
