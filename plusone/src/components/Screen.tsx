import { type ReactElement, type ReactNode, type Ref } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View, type RefreshControlProps, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { color, space } from '../lib/theme';

/** Page scaffold: safe area, dark ground, 16px gutters, scrolling content. */
export function Screen({ children, scroll = true, keyboard, refreshControl, scrollRef, tabs }: {
  children: ReactNode;
  scroll?: boolean;
  /** Lift content above the keyboard (chat, forms). */
  keyboard?: boolean;
  refreshControl?: ReactElement<RefreshControlProps>;
  scrollRef?: Ref<ScrollViewInstance>;
  /** Tab screens: the tab bar already handles the bottom inset. */
  tabs?: boolean;
}) {
  const body = scroll ? (
    <ScrollView ref={scrollRef} contentContainerStyle={{ paddingHorizontal: space.page, paddingBottom: 32 }}
      keyboardShouldPersistTaps="handled" refreshControl={refreshControl}>
      {children}
    </ScrollView>
  ) : <View style={{ flex: 1, paddingHorizontal: space.page }}>{children}</View>;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: color.bg }} edges={tabs ? ['top'] : ['top', 'bottom']}>
      {keyboard
        ? <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>{body}</KeyboardAvoidingView>
        : body}
    </SafeAreaView>
  );
}
