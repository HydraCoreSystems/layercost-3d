import { Alert, Platform } from 'react-native';

/** Ask before wiping local data. Runs onConfirm only when the person agrees. */
export function confirmReset(onConfirm: () => void, what = 'all your printers, spools, catalog and logged jobs') {
  const title = 'Reset to demo data?';
  const message = `This replaces ${what} on this device with the sample data. It cannot be undone.`;
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.confirm(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Keep my data', style: 'cancel' },
    { text: 'Reset', style: 'destructive', onPress: onConfirm },
  ]);
}
