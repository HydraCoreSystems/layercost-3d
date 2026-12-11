import type { ExtensionRecords } from './types';

/** Bump when a saved shape changes, and add one rung to MIGRATIONS below. */
export const CURRENT_SCHEMA_VERSION = 1;

export interface SaveExtras extends ExtensionRecords {
  schemaVersion: number;
  /** IANA name such as America/New_York. Null means use the phone's zone. */
  shopTimeZone: string | null;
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

const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

/** Pulls the schema 1 extras out of a migrated save, repairing wrong shapes to empty. */
export function readExtras(save: RawSave): SaveExtras {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    machines: arr(save.machines),
    spoolRecords: arr(save.spoolRecords),
    briefs: arr(save.briefs),
    sliceReceipts: arr(save.sliceReceipts),
    jobLedger: arr(save.jobLedger),
    shopTimeZone: typeof save.shopTimeZone === 'string' && save.shopTimeZone ? save.shopTimeZone : null,
  };
}

export function emptyExtras(): SaveExtras {
  return readExtras({});
}
