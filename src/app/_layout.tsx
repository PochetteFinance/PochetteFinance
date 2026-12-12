import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import { DarkTheme, DefaultTheme, ThemeProvider, Stack, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { AppThemeProvider, useTheme, SPACING } from '@/theme';
import { useFinanceStore } from '@/store/useFinanceStore';
import { getSupabaseClient } from '@/services/sync/supabaseClient';
import { AppLockGate } from '@/components/AppLockGate';
import { BrandLogo } from '@/components/BrandLogo';

SplashScreen.preventAutoHideAsync().catch(() => {});

function RootNavigator() {
  const { colors, isDark, reducedMotion } = useTheme();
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

  const baseTheme = isDark ? DarkTheme : DefaultTheme;
  const navigationTheme = {
    ...baseTheme,
    colors: { ...baseTheme.colors, background: colors.background, card: colors.surface, text: colors.textPrimary },
  };
  return (
    <ThemeProvider value={navigationTheme}>
    <AppLockGate>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: [{ backgroundColor: colors.background }, !reducedMotion && webTransition],
          animation: reducedMotion ? 'none' : 'slide_from_right',
          animationDuration: 240,
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
        <Stack.Screen
          name="onboarding"
          options={{
            headerShown: false,
            gestureEnabled: false,
            animation: reducedMotion ? 'none' : 'fade',
          }}
        />
        <Stack.Screen
          name="transaction/new"
          options={{
            gestureDirection: 'vertical',
            gestureEnabled: true,
            presentation: 'card',
            animation: reducedMotion ? 'none' : 'slide_from_bottom',
            animationDuration: 300,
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
            presentation: 'card',
            animation: reducedMotion ? 'none' : 'fade_from_bottom',
            animationDuration: 300,
            headerShown: false,
          }}
        />
        <Stack.Screen name="accounts/index" options={{ headerShown: false }} />
        <Stack.Screen name="accounts/[id]" options={{ headerShown: false }} />
      </Stack>
    </AppLockGate>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  const [loaded, fontError] = useFonts({
    MontserratExtraBold: require('@expo-google-fonts/montserrat/800ExtraBold/Montserrat_800ExtraBold.ttf'),
    DMSansRegular: require('@expo-google-fonts/dm-sans/400Regular/DMSans_400Regular.ttf'),
    DMSansMedium: require('@expo-google-fonts/dm-sans/500Medium/DMSans_500Medium.ttf'),
    DMSansSemibold: require('@expo-google-fonts/dm-sans/600SemiBold/DMSans_600SemiBold.ttf'),
    DMSansBold: require('@expo-google-fonts/dm-sans/700Bold/DMSans_700Bold.ttf'),
  });
  const hydrate = useFinanceStore((s) => s.hydrate);
  const appearanceMode = useFinanceStore((s) => s.settings.appearanceMode);
  const accentPreset = useFinanceStore((s) => s.settings.accentPreset);
  const initialMotion = useReducedMotion();
  const [systemReducedMotion, setSystemReducedMotion] = useState(initialMotion);

  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.matchMedia) {
      const media = window.matchMedia('(prefers-reduced-motion: reduce)');
      const update = () => setSystemReducedMotion(media.matches);
      update();
      media.addEventListener('change', update);
      return () => media.removeEventListener('change', update);
    }
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setSystemReducedMotion);
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    hydrate().catch(() => {});
  }, [hydrate]);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      useFinanceStore.setState(state => ({
        syncStatus: { ...state.syncStatus, userEmail: session?.user.email ?? null },
      }));
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <AppThemeProvider
          appearanceMode={appearanceMode}
          accentPreset={accentPreset}
          reducedMotion={Boolean(systemReducedMotion)}
        >
          {loaded || fontError ? <RootNavigator /> : null}
        </AppThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

// Web stacks toggle display. Compiling keyframes here runs them on push and back.
const webTransition = Platform.OS === 'web' ? StyleSheet.create({
  page: {
    animationKeyframes: {
      from: { transform: [{ translateY: 14 }] },
      to: { transform: [{ translateY: 0 }] },
    },
    animationDuration: '240ms',
    animationTimingFunction: 'cubic-bezier(.2,.7,.25,1)',
  } as object,
}).page : undefined;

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
