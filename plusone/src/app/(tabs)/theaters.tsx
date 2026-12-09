import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Screen } from '../../components/Screen';
import { H1, Loading, Meta, Sub } from '../../components/ui';
import { useGroups, useTheaters } from '../../data/hooks';
import { color, font } from '../../lib/theme';
import { nyDayKey, showTime } from '../../lib/time';
import { approvedMembers } from '../../lib/types';

/** Each AMC NYC theatre with tonight's groups. */
export default function TheatersScreen() {
  const theaters = useTheaters();
  const tonight = useGroups({ dayKey: nyDayKey(new Date()) });

  return (
    <Screen tabs>
      <H1>Theaters</H1>
      <Sub>AMC in New York City</Sub>
      {theaters.isPending ? <Loading /> : theaters.data?.map((t) => {
        const gs = (tonight.data ?? []).filter((g) => g.showtime.theaterId === t.id);
        return (
          <View key={t.id} style={s.th}>
            <Text style={s.name}>{t.name}</Text>
            <Meta>{t.neighborhood} · {gs.length} group{gs.length === 1 ? '' : 's'} tonight</Meta>
            {gs.length > 0 && (
              <View style={s.chips}>
                {gs.map((g) => (
                  <Pressable key={g.id} accessibilityRole="button" onPress={() => router.push(`/group/${g.id}`)} style={s.chip}>
                    <Text style={s.chipTitle}>{g.showtime.movie.title}</Text>
                    <Text style={s.chipSub}>{showTime(g.showtime.startsAt)} · {approvedMembers(g).length} of {g.capacity}</Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        );
      })}
    </Screen>
  );
}

const s = StyleSheet.create({
  th: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: color.line },
  name: { color: color.ink, fontFamily: font.bold, fontSize: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chip: { borderWidth: 1, borderColor: color.acc, backgroundColor: color.field, borderRadius: 10, paddingVertical: 6, paddingHorizontal: 12, minHeight: 44 },
  chipTitle: { color: color.ink, fontFamily: font.bold, fontSize: 15 },
  chipSub: { color: color.acc, fontFamily: font.regular, fontSize: 11 },
});
