import { useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { color, font } from '../lib/theme';

const THUMB = 28;

/**
 * A whole-number slider (drag the thumb, or tap anywhere on the track or a number). Built on
 * PanResponder so it works the same on web and phones with no native module. Screen readers get
 * an adjustable control: swipe up/down to change it.
 */
export function SizeSlider({ value, min, max, onChange, label }: {
  value: number; min: number; max: number; onChange: (n: number) => void; label: string;
}) {
  const [width, setWidth] = useState(0);
  const startX = useRef(0);
  // PanResponder is made once; read the latest props through a ref.
  const live = useRef({ width, value, onChange });
  live.current = { width, value, onChange };

  const steps = max - min;
  const toValue = (x: number) => {
    const w = live.current.width - THUMB;
    if (w <= 0) return live.current.value;
    const n = min + Math.round(((x - THUMB / 2) / w) * steps);
    return Math.max(min, Math.min(max, n));
  };
  const set = (n: number) => { if (n !== live.current.value) live.current.onChange(n); };

  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => { startX.current = e.nativeEvent.locationX; set(toValue(startX.current)); },
    onPanResponderMove: (_e, g) => set(toValue(startX.current + g.dx)),
  })).current;

  const frac = steps ? (value - min) / steps : 0;
  const left = Math.max(0, (width - THUMB) * frac);
  const numbers = Array.from({ length: steps + 1 }, (_, i) => min + i);

  return (
    <View>
      <View
        accessible accessibilityRole="adjustable" accessibilityLabel={label}
        accessibilityValue={{ min, max, now: value, text: `${value} people` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => set(Math.max(min, Math.min(max, value + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={s.hit} {...pan.panHandlers}
      >
        <View pointerEvents="none" style={s.track}>
          <View style={[s.fill, { width: left + 2 }]} />
        </View>
        <View pointerEvents="none" style={[s.thumb, { left }]} />
      </View>
      <View style={s.numbers}>
        {numbers.map((n) => (
          <Pressable key={n} accessibilityRole="button" accessibilityLabel={`${n} people`} hitSlop={6}
            onPress={() => set(n)} style={s.numHit}>
            <Text style={[s.num, n === value && s.numOn]}>{n}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  hit: { height: 44, justifyContent: 'center', cursor: 'pointer' } as object,
  track: { height: 6, borderRadius: 3, backgroundColor: color.line, marginHorizontal: THUMB / 2 - 2, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: color.acc },
  thumb: {
    position: 'absolute', top: (44 - THUMB) / 2, width: THUMB, height: THUMB, borderRadius: THUMB / 2,
    backgroundColor: color.ink, borderWidth: 3, borderColor: color.acc,
  },
  numbers: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: THUMB / 2 - 6 },
  numHit: { width: 12, alignItems: 'center' },
  num: { color: color.mute, fontFamily: font.medium, fontSize: 13 },
  numOn: { color: color.ink, fontFamily: font.bold },
});
