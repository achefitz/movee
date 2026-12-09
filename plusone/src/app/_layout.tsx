import { useState } from 'react';
import { Platform, View } from 'react-native';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  useFonts, Figtree_400Regular, Figtree_500Medium, Figtree_600SemiBold, Figtree_700Bold, Figtree_800ExtraBold,
} from '@expo-google-fonts/figtree';
import { ToastProvider } from '../components/Toast';
import { color } from '../lib/theme';

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: color.bg, card: color.tabBar, border: color.line, text: color.ink, primary: color.acc },
};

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
              <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }}>
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="verify" options={{ presentation: 'modal', gestureEnabled: false }} />
              </Stack>
            </ToastProvider>
          </View>
        </ThemeProvider>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
