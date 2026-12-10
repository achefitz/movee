import { Alert, Platform } from 'react-native';

/** A yes/no question. `Alert.alert` with buttons does nothing on web, so the browser's own dialog is used there. */
export function confirmAction(o: { title: string; message: string; confirm: string; onConfirm: () => void }) {
  if (Platform.OS === 'web') {
    if ((globalThis as any).confirm?.(`${o.title}\n\n${o.message}`)) o.onConfirm();
    return;
  }
  Alert.alert(o.title, o.message, [
    { text: 'Cancel', style: 'cancel' },
    { text: o.confirm, style: 'destructive', onPress: o.onConfirm },
  ]);
}
