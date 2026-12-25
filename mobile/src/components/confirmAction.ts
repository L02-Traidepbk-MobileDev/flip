import { Alert, Platform } from 'react-native';

/** Asks before an action that cannot be undone. Nothing happens when the user cancels. */
export function confirmAction(title: string, message: string, confirmLabel: string, onConfirm: () => void) {
  if (Platform.OS === 'web') {
    // Alert.alert does nothing on web.
    if (globalThis.confirm(`${title}\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Giữ lại', style: 'cancel' },
    { text: confirmLabel, style: 'destructive', onPress: onConfirm },
  ]);
}
