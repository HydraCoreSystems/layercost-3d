import { Platform } from 'react-native';
import { File } from 'expo-file-system';

/** The size of a picked file, before any byte is read. Undefined when it cannot be known. */
export function resolveSize(asset: { size?: number | null; uri?: string; file?: { size?: number } }): number | undefined {
  if (typeof asset.size === 'number' && Number.isFinite(asset.size)) return asset.size;
  if (Platform.OS === 'web') return asset.file && typeof asset.file.size === 'number' ? asset.file.size : undefined;
  try {
    const n = asset.uri ? new File(asset.uri).size : undefined;
    return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
  } catch {
    return undefined;
  }
}
