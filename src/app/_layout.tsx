import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, AppState, Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import { DarkTheme, DefaultTheme, ThemeProvider, Stack, router, useSegments } from 'expo-router';
import { Stack as AndroidStack, CardStyleInterpolators, TransitionSpecs } from 'expo-router/js-stack';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import * as Linking from 'expo-linking';
import * as SplashScreen from 'expo-splash-screen';
import { AppThemeProvider, useTheme, SPACING } from '@/theme';
import { useFinanceStore } from '@/store/useFinanceStore';
import { getSupabaseClient, handleSupabaseAuthUrl } from '@/services/sync/supabaseClient';
import { AppLockGate } from '@/components/AppLockGate';
import { BrandLogo } from '@/components/BrandLogo';
import { EndOfMonthReportPopup } from '@/components/reports/EndOfMonthReportPopup';

SplashScreen.preventAutoHideAsync().catch(() => {});

export const unstable_settings = { anchor: '(tabs)' };

function RootNavigator() {
  const { colors, isDark, reducedMotion } = useTheme();
  const isHydrated = useFinanceStore((s) => s.isHydrated);
  const hasCompletedOnboarding = useFinanceStore((s) => s.settings.hasCompletedOnboarding);
  const segments = useSegments();
  const firstSegment = segments[0];
  const inOnboarding = firstSegment === 'onboarding';
  const inPasswordRecovery = firstSegment === 'reset-password';

  useEffect(() => {
    if (isHydrated && (inPasswordRecovery || (hasCompletedOnboarding ? !inOnboarding : inOnboarding))) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [hasCompletedOnboarding, inOnboarding, inPasswordRecovery, isHydrated]);

  useEffect(() => {
    if (!isHydrated || inPasswordRecovery) return;

    if (!hasCompletedOnboarding && !inOnboarding) {
      router.replace('/onboarding');
    } else if (hasCompletedOnboarding && inOnboarding) {
      router.replace('/(tabs)');
    }
  }, [isHydrated, hasCompletedOnboarding, inOnboarding, inPasswordRecovery]);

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
    colors: {
      ...baseTheme.colors,
      background: colors.background,
      card: colors.surface,
      text: colors.textPrimary,
      border: colors.border,
      primary: colors.accent,
    },
  };
  return (
    <ThemeProvider value={navigationTheme}>
      <AppLockGate>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        {Platform.OS === 'android' ? (
          <AndroidStack
            detachInactiveScreens={false}
            screenOptions={{
              headerShown: false,
              cardStyle: { backgroundColor: colors.background },
              cardOverlayEnabled: false,
              cardShadowEnabled: false,
              gestureEnabled: true,
              gestureDirection: 'horizontal',
              animation: reducedMotion ? 'none' : 'default',
              cardStyleInterpolator: CardStyleInterpolators.forHorizontalIOS,
              transitionSpec: {
                open: TransitionSpecs.TransitionIOSSpec,
                close: TransitionSpecs.TransitionIOSSpec,
              },
            }}
          >
            <AndroidStack.Screen name="onboarding" options={{ gestureEnabled: false }} />
            <AndroidStack.Screen
              name="transaction/new"
              options={{
                presentation: 'transparentModal',
                animation: 'none',
                gestureEnabled: false,
                cardStyle: { backgroundColor: 'transparent' },
              }}
            />
            <AndroidStack.Screen
              name="assistant"
              options={{ gestureDirection: 'vertical', cardStyleInterpolator: CardStyleInterpolators.forVerticalIOS }}
            />
            <AndroidStack.Screen
              name="reports/[monthYear]"
              options={{ animation: 'none' }}
            />
          </AndroidStack>
        ) : (
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.background },
              navigationBarColor: colors.background,
              gestureEnabled: true,
              // Use UIKit's edge swipe for ordinary cards so it owns both
              // screen surfaces throughout an interactive back transition.
              fullScreenGestureEnabled: false,
              gestureDirection: 'horizontal',
              animation: reducedMotion || Platform.OS === 'web' ? 'none' : 'default',
              animationTypeForReplace: 'pop',
            }}
          >
            <Stack.Screen
              name="(tabs)"
              options={{
                headerShown: false,
                contentStyle: { backgroundColor: colors.background },
              }}
            />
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
                presentation: 'transparentModal',
                animation: 'none',
                gestureEnabled: false,
                headerShown: false,
                contentStyle: { backgroundColor: 'transparent' },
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
                gestureEnabled: true,
                fullScreenGestureEnabled: true,
                gestureDirection: 'vertical',
                animation: reducedMotion ? 'none' : 'slide_from_bottom',
                animationMatchesGesture: true,
                headerShown: false,
              }}
            />
            <Stack.Screen name="accounts/index" options={{ headerShown: false }} />
            <Stack.Screen name="accounts/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="reports/index" options={{ headerShown: false }} />
            <Stack.Screen
              name="reports/[monthYear]"
              options={{
                headerShown: false,
                animation: 'none',
              }}
            />
          </Stack>
        )}
        <EndOfMonthReportPopup />
      </AppLockGate>
    </ThemeProvider>
  );
}

function ThemedRootContainer({ ready }: { ready: boolean }) {
  const { colors } = useTheme();
  return (
    <GestureHandlerRootView style={[styles.root, { backgroundColor: colors.background }]}>
      <SafeAreaProvider style={[styles.root, { backgroundColor: colors.background }]}>
        {ready ? <RootNavigator /> : null}
      </SafeAreaProvider>
    </GestureHandlerRootView>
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
    Linking.getInitialURL()
      .then((url) => {
        if (url) void handleSupabaseAuthUrl(url);
      })
      .catch(() => {});
    const urlSub = Linking.addEventListener('url', ({ url }) => {
      void handleSupabaseAuthUrl(url);
    });
    return () => {
      data.subscription.unsubscribe();
      urlSub.remove();
    };
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') return;
      const state = useFinanceStore.getState();
      if (
        state.isHydrated &&
        state.settings.cloudSyncEnabled &&
        !state.settings.isDemoMode &&
        state.syncStatus.isConfigured &&
        state.syncStatus.userEmail
      ) {
        void state.triggerSync();
      }
    });
    return () => sub.remove();
  }, []);

  return (
    <AppThemeProvider
      appearanceMode={appearanceMode}
      accentPreset={accentPreset}
      reducedMotion={Boolean(systemReducedMotion)}
    >
      <ThemedRootContainer ready={Boolean(loaded || fontError)} />
    </AppThemeProvider>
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
