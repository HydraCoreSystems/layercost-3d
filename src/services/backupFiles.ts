import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { backupSizeRefusal, nextFrame } from '../engine/fileGuard';
import { buildBackup, readBackup, type BackupReadResult } from '../records/backup';

export const BACKUP_REASON_TEXT: Record<Exclude<BackupReadResult, { ok: true }>['reason'], string> = {
  too_large: 'That file is too large to be a LayerCost backup.',
  not_json: 'That file is not readable as a LayerCost backup.',
  not_layercost: 'That file is not a LayerCost backup.',
  newer_than_app: 'That backup was made by a newer version of LayerCost. Update the app, then try again.',
  empty: 'That backup has no shop data in it.',
  damaged: 'That backup is damaged, so nothing was restored.',
  refused: 'That file was not opened.',
};

function stamp(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Writes a backup file and opens the share sheet (Android, iOS) or downloads it (web). */
export async function exportBackup(state: Record<string, unknown>): Promise<'shared' | 'saved' | 'unavailable'> {
  const body = buildBackup(state);
  const name = `LayerCost-3D-Backup-${stamp()}.json`;
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined') return 'unavailable';
    const url = URL.createObjectURL(new Blob([body], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
    return 'saved';
  }
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  file.write(body);
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Save LayerCost backup' });
    return 'shared';
  }
  return 'unavailable';
}

/** Lets the person pick a backup file and reads it. Returns null when they cancel. */
export async function pickBackup(): Promise<BackupReadResult | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
  if (res.canceled || !res.assets?.length) return null;
  const asset = res.assets[0];
  let size: number | undefined = asset.size;
  if (size === undefined && Platform.OS !== 'web') {
    try { size = new File(asset.uri).size ?? undefined; } catch { size = undefined; }
  }
  if (size === undefined && Platform.OS === 'web' && (asset as any).file) size = (asset as any).file.size;
  const refusal = backupSizeRefusal(size);
  if (refusal) return { ok: false, reason: 'refused', problems: [refusal] };
  await nextFrame();
  let text: string;
  if (Platform.OS === 'web' && (asset as any).file) text = await (asset as any).file.text();
  else text = await (await fetch(asset.uri)).text();
  return readBackup(text);
}
