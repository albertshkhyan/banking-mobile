import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { Stack, usePathname, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import 'react-native-reanimated';
import ToastManager from 'toastify-react-native';

import { AppProviders, BootstrapGate, DeviceFrame } from '../src/core';
import { IntroOverlay } from '../src/presentation/components/intro';
import { useColorScheme } from '../src/shared/hooks';
import { EntranceGate } from '../src/shared/motion';

export default function RootLayout() {
  const colorScheme = useColorScheme();
  // Cold-start intro: plays over the navigator once per launch. The auth gate (app/index.tsx)
  // keeps working underneath; the first screen is ready once the route has left the index.
  const segments = useSegments();
  const [showIntro, setShowIntro] = useState(true);
  // The first screen's entrance (Reveal) waits until the intro uncovers it.
  const [introUncovering, setIntroUncovering] = useState(false);
  const uncover = useCallback(() => setIntroUncovering(true), []);
  const hideIntro = useCallback(() => setShowIntro(false), []);
  // Home, Welcome and the intro sit on the blue gradient: light status bar there, as on iOS.
  const pathname = usePathname();
  const lightStatusBar =
    showIntro || pathname === '/' || pathname === '/welcome' || colorScheme === 'dark';

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
          <BootstrapGate>
            <DeviceFrame lightStatusBar={lightStatusBar}>
              <AppProviders>
                <EntranceGate open={!showIntro || introUncovering}>
                  <Stack screenOptions={{ headerShown: false }}>
                    <Stack.Screen name="index" />
                    <Stack.Screen name="welcome" />
                    <Stack.Screen name="login" />
                    <Stack.Screen name="create-account" />
                    <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                    <Stack.Screen name="all-cards" />
                  </Stack>
                </EntranceGate>
                <StatusBar style="auto" />
                {showIntro ? <IntroOverlay ready={segments.length > 0} onUncover={uncover} onDone={hideIntro} /> : null}
                <ToastManager />
              </AppProviders>
            </DeviceFrame>
          </BootstrapGate>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
