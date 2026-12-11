import { validMachine, validSpoolRecord, validBrief, validReceipt, validLedgerEntry, validOutcome } from './validate';
import type { ExtensionRecords } from './types';
import { emptyPerks, readPerks, type OutcomeEntry, type PerkState } from '../perks/perks';

/** Bump when a saved shape changes, and add one rung to MIGRATIONS below. */
export const CURRENT_SCHEMA_VERSION = 2;

export interface SaveExtras extends ExtensionRecords {
  schemaVersion: number;
  /** IANA name such as America/New_York. Null means use the phone's zone. */
  shopTimeZone: string | null;
  /** Shop Memory. Travels in backups. */
  outcomes: OutcomeEntry[];
  /** Trial and free job state. Device local: never in a backup, never restored from one. */
  perks: PerkState;
}

type RawSave = Record<string, unknown>;

/**
 * Each rung takes a save at version N and returns it at version N + 1.
 * Rungs never delete a person's data and never read it as a different meaning.
 * Index 0 turns the original unversioned save (version 0) into version 1.
 */
const MIGRATIONS: Array<(save: RawSave) => RawSave> = [
  (save) => ({
    ...save,
    schemaVersion: 1,
    machines: [],
    spoolRecords: [],
    briefs: [],
    sliceReceipts: [],
    jobLedger: [],
    shopTimeZone: null,
  }),
  // 1 to 2: Shop Memory outcomes and device local perks.
  (save) => ({ ...save, schemaVersion: 2, outcomes: [], perks: emptyPerks() }),
];

export function readSchemaVersion(parsed: unknown): number {
  if (!parsed || typeof parsed !== 'object') return 0;
  const v = (parsed as RawSave).schemaVersion;
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : 0;
}

export type MigrationResult =
  | { ok: true; save: RawSave; fromVersion: number }
  | { ok: false; reason: 'newer_than_app'; fromVersion: number };

/**
 * Brings any save up to the current version. A save written by a newer build is not
 * touched: the caller must not overwrite it.
 */
export function migrateSave(parsed: unknown): MigrationResult {
  const fromVersion = readSchemaVersion(parsed);
  if (fromVersion > CURRENT_SCHEMA_VERSION) return { ok: false, reason: 'newer_than_app', fromVersion };
  let save: RawSave = parsed && typeof parsed === 'object' ? { ...(parsed as RawSave) } : {};
  for (let v = fromVersion; v < CURRENT_SCHEMA_VERSION; v++) save = MIGRATIONS[v](save);
  return { ok: true, save, fromVersion };
}

const arr = <T,>(v: unknown, ok: (x: unknown) => boolean = () => true): T[] => (Array.isArray(v) ? (v.filter(ok) as T[]) : []);

/** Pulls the schema 1 extras out of a migrated save, repairing wrong shapes to empty. */
export function readExtras(save: RawSave): SaveExtras {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    machines: arr(save.machines, validMachine),
    spoolRecords: arr(save.spoolRecords, validSpoolRecord),
    briefs: arr(save.briefs, validBrief),
    sliceReceipts: arr(save.sliceReceipts, validReceipt),
    jobLedger: arr(save.jobLedger, validLedgerEntry),
    outcomes: arr(save.outcomes, validOutcome),
    perks: readPerks(save.perks),
    shopTimeZone: typeof save.shopTimeZone === 'string' && save.shopTimeZone ? save.shopTimeZone : null,
  };
}

export function emptyExtras(): SaveExtras {
  return readExtras({});
}
