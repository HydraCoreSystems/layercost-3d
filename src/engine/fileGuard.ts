import { LIMITS } from './sliceReceipt';

export const STL_MAX_BYTES = 60 * 1024 * 1024;

/** Looks at the size the picker reports before any byte is read. Returns a reason, or null when fine. */
export function sizeRefusal(fileName: string, size: number | undefined | null, kind: 'slice' | 'stl'): string | null {
  if (size === undefined || size === null || !Number.isFinite(size)) return null;
  if (size === 0) return 'That file is empty.';
  const lower = fileName.toLowerCase();
  const limit = kind === 'stl' ? STL_MAX_BYTES : lower.endsWith('.3mf') ? LIMITS.archiveBytes : LIMITS.gcodeBytes;
  if (size > limit) return `That file is ${(size / 1048576).toFixed(0)} MB. LayerCost reads files up to ${(limit / 1048576).toFixed(0)} MB on a phone.`;
  return null;
}

/** Lets the screen repaint (so a busy label shows) before heavy parsing starts. */
export const nextFrame = () => new Promise<void>((r) => setTimeout(r, 30));

export const BACKUP_MAX_BYTES = 25 * 1024 * 1024;

/** Backup size check, before any byte is read. An unknown size is refused, because it cannot be bounded. */
export function backupSizeRefusal(size: number | undefined | null): string | null {
  if (size === undefined || size === null || !Number.isFinite(size)) return 'LayerCost could not tell how big that file is, so it was not opened. Pick the file again from your files app.';
  if (size === 0) return 'That file is empty.';
  if (size > BACKUP_MAX_BYTES) return `That file is ${(size / 1048576).toFixed(0)} MB. LayerCost reads backups up to ${(BACKUP_MAX_BYTES / 1048576).toFixed(0)} MB.`;
  return null;
}
