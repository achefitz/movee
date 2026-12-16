import { Stack } from 'expo-router';
import { color } from '../../../lib/theme';

/** The Movies tab is a stack (films → a film's showtimes), so the tab bar stays while you browse. */
export default function MoviesStack() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }} />;
}
