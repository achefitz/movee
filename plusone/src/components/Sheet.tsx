import { type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, font } from '../lib/theme';

/** Bottom sheet of actions. Used for block / report / leave instead of Alert, which does nothing on web. */
export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.scrim} onPress={onClose} accessibilityLabel="Close" />
      <View style={[s.sheet, { paddingBottom: 16 + insets.bottom }]}>
        {title && <Text style={s.title}>{title}</Text>}
        {children}
        <SheetItem label="Cancel" onPress={onClose} />
      </View>
    </Modal>
  );
}

export function SheetItem({ label, onPress, danger, hint }: { label: string; onPress: () => void; danger?: boolean; hint?: string }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.item, pressed && { backgroundColor: color.tag }]}>
      <Text style={[s.itemText, danger && { color: color.acc }]}>{label}</Text>
      {hint && <Text style={s.hint}>{hint}</Text>}
    </Pressable>
  );
}

const s = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,.55)' },
  sheet: { backgroundColor: color.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 8, paddingHorizontal: 8, borderWidth: 1, borderColor: color.line },
  title: { color: color.mute, fontFamily: font.semibold, fontSize: 13, textAlign: 'center', paddingVertical: 10 },
  item: { minHeight: 50, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 12 },
  itemText: { color: color.ink, fontFamily: font.semibold, fontSize: 16 },
  hint: { color: color.mute, fontFamily: font.regular, fontSize: 12, marginTop: 2 },
});
