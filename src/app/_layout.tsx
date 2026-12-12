import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import { Stack, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { AppThemeProvider, useTheme, SPACING } from '@/theme';
import { useFinanceStore } from '@/store/useFinanceStore';
import { AppLockGate } from '@/components/AppLockGate';
import { BrandLogo } from '@/components/BrandLogo';

SplashScreen.preventAutoHideAsync().catch(() => {});

function RootNavigator() {
  const { colors, isDark } = useTheme();
  const isHydrated = useFinanceStore((s) => s.isHydrated);
  const hasCompletedOnboarding = useFinanceStore((s) => s.settings.hasCompletedOnboarding);
  const segments = useSegments();

  useEffect(() => {
    if (isHydrated) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [isHydrated]);

  useEffect(() => {
    if (!isHydrated) return;
    const firstSegment = segments[0];
    const inOnboarding = firstSegment === 'onboarding';

    if (!hasCompletedOnboarding && !inOnboarding) {
      router.replace('/onboarding');
    } else if (hasCompletedOnboarding && inOnboarding) {
      router.replace('/(tabs)');
    }
  }, [isHydrated, hasCompletedOnboarding, segments]);

  if (!isHydrated) {
    return (
      <View style={[styles.bootScreen, { backgroundColor: colors.background }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <BrandLogo size={60} />
        <ActivityIndicator
          size="small"
          color={colors.accent}
          style={{ marginTop: SPACING.lg }}
        />
      </View>
    );
  }

  return (
    <AppLockGate>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
          animation: 'default',
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="onboarding"
          options={{
            headerShown: false,
            gestureEnabled: false,
            animation: 'fade',
          }}
        />
        <Stack.Screen
          name="transaction/new"
          options={{
            presentation: 'modal',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="transaction/[id]"
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="assistant"
          options={{
            presentation: 'modal',
            headerShown: false,
          }}
        />
        <Stack.Screen name="accounts/index" options={{ headerShown: false }} />
        <Stack.Screen name="accounts/[id]" options={{ headerShown: false }} />
      </Stack>
    </AppLockGate>
  );
}

export default function RootLayout() {
  const hydrate = useFinanceStore((s) => s.hydrate);
  const appearanceMode = useFinanceStore((s) => s.settings.appearanceMode);
  const accentPreset = useFinanceStore((s) => s.settings.accentPreset);
  const systemReducedMotion = useReducedMotion();

  useEffect(() => {
    hydrate().catch(() => {});
  }, [hydrate]);

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <AppThemeProvider
          appearanceMode={appearanceMode}
          accentPreset={accentPreset}
          reducedMotion={Boolean(systemReducedMotion)}
        >
          <RootNavigator />
        </AppThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  bootScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
