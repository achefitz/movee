import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, Text } from 'react-native';
import { color, font } from '../lib/theme';

const Ctx = createContext<(text: string) => void>(() => {});
export const useToast = () => useContext(Ctx);

/** The prototype's white toast that slides up above the tab bar. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [text, setText] = useState('');
  const anim = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const show = useCallback((t: string) => {
    setText(t);
    AccessibilityInfo.announceForAccessibility(t);
    clearTimeout(timer.current);
    Animated.timing(anim, { toValue: 1, duration: 250, useNativeDriver: true }).start();
    timer.current = setTimeout(() => Animated.timing(anim, { toValue: 0, duration: 250, useNativeDriver: true }).start(), 1800);
  }, [anim]);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <Ctx.Provider value={show}>
      {children}
      <Animated.View pointerEvents="none" style={[s.toast, {
        opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }],
      }]}>
        <Text style={s.text}>{text}</Text>
      </Animated.View>
    </Ctx.Provider>
  );
}

const s = StyleSheet.create({
  toast: { position: 'absolute', left: 16, right: 16, bottom: 96, backgroundColor: color.ink, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14 },
  text: { color: '#111', fontFamily: font.semibold, fontSize: 14 },
});
