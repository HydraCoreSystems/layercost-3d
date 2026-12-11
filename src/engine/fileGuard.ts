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
