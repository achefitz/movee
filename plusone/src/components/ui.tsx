import { type ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type TextProps,
  type TextStyle, type ViewStyle,
} from 'react-native';
import { router } from 'expo-router';
import { color, font } from '../lib/theme';
import { Check } from './icons';

// ───────── Type ─────────

export const T = ({ style, ...p }: TextProps) => <Text {...p} style={[s.body, style]} />;
export const H1 = ({ style, ...p }: TextProps) => <Text accessibilityRole="header" {...p} style={[s.h1, style]} />;
export const H2 = ({ style, ...p }: TextProps) => <Text accessibilityRole="header" {...p} style={[s.h2, style]} />;
export const Sub = ({ style, ...p }: TextProps) => <Text {...p} style={[s.sub, style]} />;
export const Meta = ({ style, ...p }: TextProps) => <Text {...p} style={[s.meta, style]} />;
export const Note = ({ style, ...p }: TextProps) => <Text {...p} style={[s.note, style]} />;

// ───────── Buttons ─────────

type BtnProps = Omit<PressableProps, 'style' | 'children'> & {
  label: string;
  variant?: 'primary' | 'ghost';
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
};
export function Button({ label, variant = 'primary', loading, disabled, style, compact, ...p }: BtnProps) {
  const ghost = variant === 'ghost';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      disabled={disabled || loading}
      {...p}
      style={({ pressed }) => [
        s.btn, ghost && s.btnGhost, compact && s.btnCompact, (disabled && !ghost) && { opacity: 0.5 },
        pressed && { opacity: 0.8 }, style,
      ]}
    >
      {loading
        ? <ActivityIndicator color={ghost ? color.ink : color.accInk} />
        : <Text style={[s.btnText, ghost && { color: disabled ? color.mute : color.ink }]}>{label}</Text>}
    </Pressable>
  );
}

export function BackButton({ label = 'Back', onPress }: { label?: string; onPress?: () => void }) {
  const go = () => { onPress?.(); if (router.canGoBack()) router.back(); else router.replace('/'); };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={8} onPress={go} style={s.back}>
      <Text style={s.backText}>‹ {label}</Text>
    </Pressable>
  );
}

// ───────── Small pieces ─────────

export const Tag = ({ label }: { label: string }) => <Text style={s.tag}>{label}</Text>;
export const Tags = ({ tags, style }: { tags: string[]; style?: StyleProp<ViewStyle> }) =>
  tags.length ? <View style={[s.tags, style]}>{tags.map((t) => <Tag key={t} label={t} />)}</View> : null;

export const Bar = ({ value }: { value: number }) => (
  <View style={s.bar}><View style={[s.barFill, { width: `${Math.min(100, Math.round(value * 100))}%` }]} /></View>
);

export const Verified = ({ label = 'Verified', style }: { label?: string; style?: StyleProp<TextStyle> }) => (
  <View style={s.ver}><Check size={12} color={color.ok} /><Text style={[s.verText, style]}>{label}</Text></View>
);

/** Pill buttons used on the Start a group form. */
export function Seg<V extends string | number>({ options, isOn, onToggle }: {
  options: { value: V; label: string }[]; isOn: (v: V) => boolean; onToggle: (v: V) => void;
}) {
  return (
    <View style={s.seg}>
      {options.map((o) => {
        const on = isOn(o.value);
        return (
          <Pressable key={String(o.value)} accessibilityRole="button" accessibilityState={{ selected: on }}
            onPress={() => onToggle(o.value)} style={[s.segBtn, on && s.segOn]}>
            <Text style={[s.segText, on && { color: '#111' }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <View style={{ marginVertical: 14 }}><Text style={s.label}>{label}</Text>{children}</View>;
}

export const Loading = () => <View style={s.center}><ActivityIndicator color={color.mute} /></View>;
export function ErrorView({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={s.center}>
      <Sub style={{ textAlign: 'center', marginBottom: 12 }}>{message}</Sub>
      {onRetry && <Button label="Try again" variant="ghost" compact onPress={onRetry} />}
    </View>
  );
}

export const Divider = () => <View style={{ height: 1, backgroundColor: color.line }} />;

const s = StyleSheet.create({
  body: { color: color.ink, fontFamily: font.regular, fontSize: 16, lineHeight: 23 },
  h1: { color: color.ink, fontFamily: font.heavy, fontSize: 28, lineHeight: 31, letterSpacing: -0.56, marginTop: 8, marginBottom: 2 },
  h2: { color: color.ink, fontFamily: font.bold, fontSize: 18, lineHeight: 24, marginTop: 22, marginBottom: 10 },
  sub: { color: color.mute, fontFamily: font.regular, fontSize: 14, lineHeight: 20 },
  meta: { color: color.mute, fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
  note: { color: color.mute, fontFamily: font.regular, fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: 18 },
  btn: { backgroundColor: color.acc, borderRadius: 12, minHeight: 46, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  btnGhost: { backgroundColor: color.tag },
  btnCompact: { minHeight: 40, alignSelf: 'flex-start' },
  btnText: { color: color.accInk, fontFamily: font.bold, fontSize: 16 },
  back: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  backText: { color: color.mute, fontFamily: font.regular, fontSize: 15 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  tag: {
    fontFamily: font.regular, fontSize: 12, color: color.tagInk, backgroundColor: color.tag,
    paddingVertical: 3, paddingHorizontal: 9, borderRadius: 99, overflow: 'hidden',
  },
  bar: { height: 6, borderRadius: 9, backgroundColor: color.line, marginTop: 10, marginBottom: 6, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: color.acc, borderRadius: 9 },
  ver: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  verText: { color: color.ok, fontFamily: font.semibold, fontSize: 11 },
  seg: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  segBtn: {
    borderWidth: 1, borderColor: color.line, backgroundColor: color.field, borderRadius: 99, paddingHorizontal: 14,
    minHeight: 40, justifyContent: 'center',
  },
  segOn: { backgroundColor: color.ink, borderColor: color.ink },
  segText: { color: color.ink, fontFamily: font.regular, fontSize: 14 },
  label: { color: color.ink, fontFamily: font.semibold, fontSize: 14, marginBottom: 6 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 },
});

export const ui = s;
