import { checkBackupBody } from './validate';
import { CURRENT_SCHEMA_VERSION, migrateSave, readSchemaVersion } from './migrations';

export const BACKUP_APP_ID = 'layercost3d';
export const BACKUP_MAX_BYTES = 25 * 1024 * 1024;

export interface BackupEnvelope {
  app: typeof BACKUP_APP_ID;
  kind: 'backup';
  schemaVersion: number;
  exportedAt: string;
  data: Record<string, unknown>;
}

/**
 * Builds a backup file body. The plan tier and the trial and free job record are never written:
 * purchases come from the store and a backup must never grant a plan or a second trial.
 */
export function buildBackup(state: Record<string, unknown>, now: Date = new Date()): string {
  const { membershipTier: _tier, perks: _perks, ...data } = state;
  const envelope: BackupEnvelope = {
    app: BACKUP_APP_ID,
    kind: 'backup',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    data: { ...data, schemaVersion: CURRENT_SCHEMA_VERSION },
  };
  return JSON.stringify(envelope, null, 2);
}

export type BackupReadResult =
  | { ok: true; data: Record<string, unknown>; fromVersion: number; exportedAt: string }
  | { ok: false; reason: 'too_large' | 'not_json' | 'not_layercost' | 'newer_than_app' | 'empty' | 'damaged' | 'refused'; problems?: string[] };

/**
 * Reads a backup file body. Also accepts the older web export, which had no envelope.
 * Returns the migrated save data; the caller applies it only after the person confirms.
 */
export function readBackup(text: string): BackupReadResult {
  if (text.length > BACKUP_MAX_BYTES) return { ok: false, reason: 'too_large' };
  let parsed: any;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'not_json' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, reason: 'not_layercost' };

  let body: Record<string, unknown>;
  let exportedAt = typeof parsed.exportedAt === 'string' ? parsed.exportedAt : '';
  if (parsed.app === BACKUP_APP_ID && parsed.kind === 'backup' && parsed.data && typeof parsed.data === 'object') {
    body = parsed.data;
  } else if (parsed.printers || parsed.spools || parsed.catalog || parsed.settings) {
    body = parsed; // original web export: same field names, no envelope
  } else {
    return { ok: false, reason: 'not_layercost' };
  }
  if (!Array.isArray(body.printers) && !Array.isArray(body.spools) && !Array.isArray(body.catalog) && !body.settings) {
    return { ok: false, reason: 'empty' };
  }
  const result = migrateSave(body);
  if (!result.ok) return { ok: false, reason: 'newer_than_app' };
  const check = checkBackupBody(result.save as Record<string, unknown>);
  if (!check.ok) return { ok: false, reason: 'damaged', problems: check.problems };
  const { membershipTier: _tier, ...safe } = result.save as Record<string, unknown>;
  return { ok: true, data: safe, fromVersion: readSchemaVersion(body), exportedAt };
}
