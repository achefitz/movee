import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { DarkTheme, Stack, ThemeProvider, router, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import {
  useFonts, Figtree_400Regular, Figtree_500Medium, Figtree_600SemiBold, Figtree_700Bold, Figtree_800ExtraBold,
} from '@expo-google-fonts/figtree';
import { ToastProvider } from '../components/Toast';
import { backend } from '../data';
import { useMe } from '../data/hooks';
import { hasAccount } from '../lib/types';
import { color } from '../lib/theme';

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: color.bg, card: color.tabBar, border: color.line, text: color.ink, primary: color.acc },
};

/**
 * Keeps the app in step with sign-in: refreshes everything when you sign in or out (also from the
 * link in the sign-in email, or another tab), and sends someone who is signed in but has no name or
 * username yet (their username was taken while they confirmed) to finish signing up.
 */
function AuthWatcher() {
  const qc = useQueryClient();
  const me = useMe();
  const path = usePathname();
  useEffect(() => backend.onAuthChange(() => { qc.invalidateQueries(); }), [qc]);
  const unfinished = !!me.data?.email && !hasAccount(me.data);
  useEffect(() => {
    if (unfinished && path !== '/signup') router.push('/signup');
  }, [unfinished]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

export default function RootLayout() {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } }));
  const [fontsLoaded] = useFonts({ Figtree_400Regular, Figtree_500Medium, Figtree_600SemiBold, Figtree_700Bold, Figtree_800ExtraBold });
  if (!fontsLoaded) return <View style={{ flex: 1, backgroundColor: color.bg }} />;

  return (
    <QueryClientProvider client={client}>
      <SafeAreaProvider>
        <ThemeProvider value={theme}>
          {/* On a wide browser window, show the app in a phone-width column like the prototype. */}
          <View style={Platform.OS === 'web'
            ? { flex: 1, width: '100%', maxWidth: 440, alignSelf: 'center', backgroundColor: color.bg, borderLeftWidth: 1, borderRightWidth: 1, borderColor: color.line }
            : { flex: 1 }}>
            <ToastProvider>
              <StatusBar style="light" />
              <AuthWatcher />
              <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }}>
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="signup" options={{ presentation: 'modal' }} />
              </Stack>
            </ToastProvider>
          </View>
        </ThemeProvider>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
