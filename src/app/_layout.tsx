import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Platform, Pressable, StyleSheet, Text as RNText, useColorScheme, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import { DarkTheme, DefaultTheme, ThemeProvider, Stack, router, useSegments, type ErrorBoundaryProps } from 'expo-router';
import { CardStyleInterpolators, TransitionSpecs } from 'expo-router/js-stack';
import { AndroidStack } from '@/components/navigation/AndroidStack';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import * as Linking from 'expo-linking';
import { contactHref, POCHETTE_EMAIL } from '@/constants/contact';
import * as SplashScreen from 'expo-splash-screen';
import { AppThemeProvider, useTheme } from '@/theme';
import { WidgetSync } from '@/widgets/WidgetSync';
import { setVoiceOwner } from '@/voice/preferences';
import { useFinanceStore } from '@/store/useFinanceStore';
import { useInvestmentStore } from '@/store/useInvestmentStore';
import { WEB_STORAGE_KEY } from '@/db/database';
import { getSupabaseClient, handleSupabaseAuthUrl } from '@/services/sync/supabaseClient';
import {
  claimReferralCodeOnServer,
  extractReferralCodeFromUrl,
  getPendingReferralCode,
  savePendingReferralCode,
} from '@/membership/referrals';
import { subscribeToRealtimeSync } from '@/services/sync/syncEngine';
import { syncOnlineExchangeRatesIfNeeded } from '@/services/fx/exchangeRates';
import { FEATURED_CURRENCIES } from '@/utils/currencies';
import { AppLoadingScreen } from '@/components/AppLoadingScreen';
import { AppLockGate } from '@/components/AppLockGate';
import { EndOfMonthReportPopup } from '@/components/reports/EndOfMonthReportPopup';
import { UndoBanner } from '@/components/ui/UndoBanner';
import { useMembership } from '@/membership/store';
import { isCloudSyncAllowedForUser, useMembershipAccess } from '@/membership/access';
import { VoiceDockProvider } from '@/components/voice/VoiceDock';
import { NativeAssistantListener } from '@/components/voice/NativeAssistantListener';
import { CaptureDelivery } from '@/capture/CaptureDelivery';
import { CaptureReviewPrompt } from '@/capture/CaptureReviewPrompt';
import { CaptureNotificationLink } from '@/capture/CaptureNotificationLink';
import { clearInterruptedReceiptScan } from '@/receipt/native';
import { DesktopShell } from '@/components/web/DesktopShell';
import { seedIsolatedWebDemo } from '@/components/landing/seedDemoApp';
import { captureError, initSentry, wrapWithSentry } from '@/services/monitoring/sentry';

initSentry();
SplashScreen.preventAutoHideAsync().catch(() => {});

const INITIAL_WEB_DEMO_IFRAME =
  Platform.OS === 'web' &&
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('demo') === '1';

export const unstable_settings = { anchor: '(tabs)' };

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const isDark = useColorScheme() !== 'light';

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
    captureError(error, { boundary: 'root' });
  }, [error]);

  return (
    <View style={[styles.errorRoot, { backgroundColor: isDark ? '#000000' : '#FFFFFF' }]}>
      <View style={styles.errorCard}>
        <RNText style={[styles.errorTitle, { color: isDark ? '#FFFFFF' : '#09090B' }]}>
          Something went wrong
        </RNText>
        <RNText style={[styles.errorBody, { color: isDark ? '#A1A1AA' : '#52525B' }]}>
          Pochette ran into an unexpected error. Your local data is safe.
        </RNText>
        <Pressable
          accessibilityRole="button"
          onPress={() => void retry()}
          style={({ pressed }) => [
            styles.errorButton,
            { backgroundColor: isDark ? '#FFFFFF' : '#09090B', opacity: pressed ? 0.78 : 1 },
          ]}
        >
          <RNText style={[styles.errorButtonText, { color: isDark ? '#09090B' : '#FFFFFF' }]}>
            Reload Pochette
          </RNText>
        </Pressable>
        <Pressable
          accessibilityRole="link"
          onPress={() => void Linking.openURL(contactHref('support', 'Pochette app error')).catch(() => {})}
          style={({ pressed }) => [styles.errorSupport, pressed && { opacity: 0.6 }]}
        >
          <RNText style={[styles.errorSupportText, { color: isDark ? '#71717A' : '#71717A' }]}>
            Need help? {POCHETTE_EMAIL.support}
          </RNText>
        </Pressable>
      </View>
    </View>
  );
}

function RootNavigator() {
  const { canUseCloud: canUsePro } = useMembership();
  const { colors, isDark, reducedMotion } = useTheme();
  const isHydrated = useFinanceStore((s) => s.isHydrated);
  const hasCompletedOnboarding = useFinanceStore((s) => s.settings.hasCompletedOnboarding);
  const segments: readonly string[] = useSegments();
  const firstSegment = segments[0];
  useEffect(() => {
    void clearInterruptedReceiptScan();
  }, []);
  const inOnboarding = firstSegment === 'onboarding';
  const inOnboardingImport = firstSegment === 'settings' && segments[1] === 'import';
  const inAuthFlow = firstSegment === 'reset-password' || firstSegment === 'auth' || inOnboardingImport;
  const webLegalPage = Platform.OS === 'web' && firstSegment === 'settings' &&
    (segments[1] === 'privacy' || segments[1] === 'terms');
  const isWebDemoIframe =
    INITIAL_WEB_DEMO_IFRAME ||
    (Platform.OS === 'web' &&
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('demo') === '1');

  // Sync live phone demo iframe with parent landing page theme & accent changes
  useEffect(() => {
    if (!isWebDemoIframe || typeof window === 'undefined') return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        type?: string;
        theme?: 'dark' | 'light';
        accent?: 'jade' | 'slate' | 'bronze' | 'graphite';
      } | null;
      if (data?.type !== 'pochette-demo-theme') return;
      const patch: Record<string, string> = {};
      if (data.theme === 'dark' || data.theme === 'light') patch.appearanceMode = data.theme;
      if (
        data.accent === 'jade' ||
        data.accent === 'slate' ||
        data.accent === 'bronze' ||
        data.accent === 'graphite'
      ) {
        patch.accentPreset = data.accent;
      }
      if (Object.keys(patch).length > 0) {
        void useFinanceStore.getState().updateSettings(patch);
      }
    };
    window.addEventListener('message', onMessage);
    if (window.parent && window.parent !== window) {
      try {
        window.parent.postMessage({ type: 'pochette-demo-ready' }, '*');
      } catch {
        // Ignore cross-origin postMessage restriction
      }
    }
    return () => window.removeEventListener('message', onMessage);
  }, [isWebDemoIframe]);

  useEffect(() => {
    if (isHydrated && (inAuthFlow || webLegalPage || (hasCompletedOnboarding ? !inOnboarding : inOnboarding))) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [hasCompletedOnboarding, inOnboarding, inAuthFlow, isHydrated, webLegalPage]);

  const mustRedirectToOnboarding =
    isHydrated && !inAuthFlow && !webLegalPage && !isWebDemoIframe && !hasCompletedOnboarding && !inOnboarding;

  useEffect(() => {
    if (!mustRedirectToOnboarding) return;

    if (firstSegment !== '(tabs)' && router.canDismiss()) router.dismissAll();
    router.replace('/onboarding');
  }, [mustRedirectToOnboarding, firstSegment]);

  if (!isHydrated || (isWebDemoIframe && !hasCompletedOnboarding)) {
    return null;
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
        <VoiceDockProvider>
        {canUsePro && hasCompletedOnboarding && <NativeAssistantListener />}
        {canUsePro && hasCompletedOnboarding && Platform.OS !== 'web' && <><CaptureDelivery /><CaptureReviewPrompt /></>}
        {canUsePro && hasCompletedOnboarding && Platform.OS === 'ios' && <CaptureNotificationLink />}
        <StatusBar style={isDark ? 'light' : 'dark'} />
        {Platform.OS === 'android' ? (
          <AndroidStack
            detachInactiveScreens={false}
            screenOptions={{
              headerShown: false,
              cardStyle: { backgroundColor: colors.background },
              cardOverlayEnabled: false,
              cardShadowEnabled: false,
              gestureEnabled: false,
              gestureDirection: 'horizontal',
              animation: reducedMotion ? 'none' : 'default',
              cardStyleInterpolator: CardStyleInterpolators.forHorizontalIOS,
              transitionSpec: {
                open: TransitionSpecs.TransitionIOSSpec,
                close: TransitionSpecs.TransitionIOSSpec,
              },
            }}
          >
            <AndroidStack.Protected guard={hasCompletedOnboarding}>
              <AndroidStack.Screen name="(tabs)" />
            </AndroidStack.Protected>
            <AndroidStack.Protected guard={!hasCompletedOnboarding}>
              <AndroidStack.Screen name="onboarding" options={{ gestureEnabled: false, animation: 'none' }} />
            </AndroidStack.Protected>
            <AndroidStack.Screen name="settings/membership" options={{ gestureEnabled: false }} />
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
            <AndroidStack.Screen
              name="accounts/[id]"
              options={{
                presentation: 'transparentModal',
                animation: 'none',
                gestureEnabled: false,
                cardStyle: { backgroundColor: 'transparent' },
                cardStyleInterpolator: CardStyleInterpolators.forNoAnimation,
                transitionSpec: {
                  open: { animation: 'timing', config: { duration: 0 } },
                  close: { animation: 'timing', config: { duration: 0 } },
                },
              }}
            />
          </AndroidStack>
        ) : (
          <DesktopShell>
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
              <Stack.Protected guard={hasCompletedOnboarding}>
                <Stack.Screen
                  name="(tabs)"
                  options={{
                    headerShown: false,
                    contentStyle: { backgroundColor: colors.background },
                  }}
                />
              </Stack.Protected>
              <Stack.Protected guard={!hasCompletedOnboarding}>
                <Stack.Screen
                  name="onboarding"
                  options={{
                    headerShown: false,
                    gestureEnabled: false,
                    animation: 'none',
                  }}
                />
              </Stack.Protected>
              <Stack.Screen
                name="transaction/new"
                dangerouslySingular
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
                name="accounts/[id]"
                options={{
                  presentation: 'transparentModal',
                  headerShown: false,
                  animation: 'none',
                  gestureEnabled: false,
                  contentStyle: { backgroundColor: 'transparent' },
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
              <Stack.Screen name="investments/overview" options={{ headerShown: false }} />
              <Stack.Screen name="reports/index" options={{ headerShown: false }} />
              <Stack.Screen
                name="reports/[monthYear]"
                options={{
                  headerShown: false,
                  animation: 'none',
                }}
              />
            </Stack>
          </DesktopShell>
        )}
        <EndOfMonthReportPopup />
        <UndoBanner aboveDock={firstSegment === '(tabs)'} />
        {mustRedirectToOnboarding ? (
          <View
            style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}
          />
        ) : null}
        </VoiceDockProvider>
    </ThemeProvider>
  );
}

function ThemedRootContainer({ fontsReady }: { fontsReady: boolean }) {
  const { colors } = useTheme();
  const isHydrated = useFinanceStore((s) => s.isHydrated);
  const skipWebSplash =
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('demo') === '1';
  const [revealApp, setRevealApp] = useState(skipWebSplash);
  const [loadingDone, setLoadingDone] = useState(skipWebSplash);
  const splashHiddenRef = useRef(false);

  const handleLoadingDisplay = useCallback(() => {
    if (splashHiddenRef.current) return;
    splashHiddenRef.current = true;
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  const handleExitStart = useCallback(() => {
    setRevealApp(true);
  }, []);

  const handleLoadingFinish = useCallback(() => {
    setLoadingDone(true);
  }, []);

  const appReady = fontsReady && isHydrated;

  return (
    <GestureHandlerRootView style={[styles.root, { backgroundColor: colors.background }]}>
      <SafeAreaProvider style={[styles.root, { backgroundColor: colors.background }]}>
        <AppLockGate>
          {appReady && revealApp ? <RootNavigator /> : null}
          {fontsReady && !loadingDone ? (
            <AppLoadingScreen
              isReady={appReady}
              onReadyToDisplay={handleLoadingDisplay}
              onExitStart={handleExitStart}
              onFinish={handleLoadingFinish}
            />
          ) : null}
        </AppLockGate>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function RootLayout() {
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
  const baseCurrency = useFinanceStore((s) => s.settings.baseCurrency);
  const autoSyncExchangeRates = useFinanceStore((s) => s.settings.autoSyncExchangeRates);
  const accountsCount = useFinanceStore((s) => s.accounts.length);
  const cloudSyncEnabled = useFinanceStore((s) => s.settings.cloudSyncEnabled);
  const { canAccessCloudSync: canSync } = useMembershipAccess();
  const isHydrated = useFinanceStore((s) => s.isHydrated);
  const [authUserId, setAuthUserId] = useState<string | null>(null);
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
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const styleId = 'pochette-hide-scrollbars';
    if (document.getElementById(styleId)) return;
    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = `
      *, *::before, *::after {
        scrollbar-width: none !important;
        -ms-overflow-style: none !important;
      }
      *::-webkit-scrollbar,
      ::-webkit-scrollbar {
        display: none !important;
        width: 0 !important;
        height: 0 !important;
        background: transparent !important;
      }
    `;
    document.head.appendChild(style);
  }, []);

  useEffect(() => {
    hydrate()
      .then(() => {
        void useInvestmentStore.getState().hydrate();
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          const qs = new URLSearchParams(window.location.search);
          if (qs.get('demo') === '1') {
            const themeParam = qs.get('theme') === 'light' ? 'light' : 'dark';
            const accentParam = qs.get('accent');
            const validAccent =
              accentParam === 'slate' || accentParam === 'bronze' || accentParam === 'graphite'
                ? accentParam
                : 'jade';
            void seedIsolatedWebDemo(themeParam, validAccent);
          }
        }
      })
      .catch(() => {});
  }, [hydrate]);

  useEffect(() => {
    const client = getSupabaseClient();
    const authSub = client?.auth.onAuthStateChange((event, session) => {
      setVoiceOwner(session?.user.id ?? null);
      setAuthUserId(session?.user.id ?? null);
      const financeState = useFinanceStore.getState();
      const prevEmail = financeState.syncStatus.userEmail;
      useFinanceStore.setState((state) => ({
        syncStatus: { ...state.syncStatus, userEmail: session?.user.email ?? null },
      }));
      if (
        event === 'SIGNED_IN' &&
        session?.user.id &&
        !session.user.is_anonymous &&
        financeState.isHydrated &&
        financeState.settings.syncOwnerId &&
        (financeState.settings.syncOwnerId !== session.user.id || !prevEmail) &&
        financeState.accounts.filter((a) => !a.deletedAt).length === 0 &&
        financeState.transactions.filter((t) => !t.deletedAt).length === 0 &&
        financeState.syncStatus.pendingCount === 0
      ) {
        const enableSync = Boolean(isCloudSyncAllowedForUser() && financeState.settings.cloudSyncEnabled);
        void financeState
          .prepareForAccountSignIn({
            userId: session.user.id,
            userEmail: session.user.email,
            wasSignedOut: !prevEmail,
            enableCloudSync: enableSync,
            preserveOnboarding: financeState.settings.hasCompletedOnboarding,
          })
          .then((res) => {
            if (res.wiped && enableSync) {
              void useFinanceStore.getState().triggerSync({ fullPull: true });
            }
          })
          .catch(() => {});
      } else if (
        session?.user.id &&
        !session.user.is_anonymous &&
        financeState.isHydrated &&
        !financeState.settings.syncOwnerId &&
        !isCloudSyncAllowedForUser()
      ) {
        // Bind ownership immediately for Free accounts so future sign-out / account switches always isolate cleanly.
        void financeState.updateSettings({ syncOwnerId: session.user.id }).catch(() => {});
      }
      if (session?.user.id && !session.user.is_anonymous) {
        void getPendingReferralCode()
          .then((pendingCode) => {
            if (pendingCode) return claimReferralCodeOnServer(pendingCode);
            return null;
          })
          .catch(() => {});
      }
    }).data.subscription;
    const onUrl = (url: string) => {
      if (__DEV__ && url.startsWith('pochette://dev-onboarding')) {
        useFinanceStore.setState((state) => ({
          settings: { ...state.settings, hasCompletedOnboarding: false },
        }));
        setTimeout(() => {
          router.replace('/onboarding?preview=1' as never);
        }, 60);
        return;
      }
      const refCode = extractReferralCodeFromUrl(url);
      if (refCode) {
        void savePendingReferralCode(refCode);
      }
      if (client) void handleSupabaseAuthUrl(url);
    };
    Linking.getInitialURL()
      .then((url) => {
        if (url) onUrl(url);
      })
      .catch(() => {});
    const urlSub = Linking.addEventListener('url', ({ url }) => {
      onUrl(url);
    });
    return () => {
      authSub?.unsubscribe();
      urlSub.remove();
    };
  }, []);

  // Automatically fetch live FX rates for active foreign currencies (never overwrites manual overrides)
  useEffect(() => {
    if (!isHydrated || autoSyncExchangeRates === false) return;
    const state = useFinanceStore.getState();
    const usedCurrencies = [
      ...FEATURED_CURRENCIES,
      ...state.accounts.filter((a) => !a.deletedAt).map((a) => a.currencyCode),
      ...state.budgets.filter((b) => !b.deletedAt).map((b) => b.currencyCode),
      ...state.recurringRules.filter((r) => !r.deletedAt).map((r) => r.currencyCode),
      ...state.savingsGoals.filter((g) => !g.deletedAt).map((g) => g.currencyCode),
    ];
    void syncOnlineExchangeRatesIfNeeded({
      baseCurrency,
      targetCurrencies: usedCurrencies,
      existingRates: state.exchangeRates,
      saveRate: (from, to, rate, source) =>
        useFinanceStore.getState().setExchangeRate(from, to, rate, source),
    }).catch(() => {});
  }, [isHydrated, baseCurrency, autoSyncExchangeRates, accountsCount]);

  // Supabase Realtime subscription for live cross-device updates & instant cloud reset propagation
  useEffect(() => {
    if (!canSync || !isHydrated || !cloudSyncEnabled || !authUserId) return;
    let debounceTimer: ReturnType<typeof setTimeout> | undefined;
    let needsFullPull = false;

    const unsubscribe = subscribeToRealtimeSync(authUserId, (table) => {
      if (table === 'user_sync_state') {
        needsFullPull = true;
      }
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        const fullPull = needsFullPull;
        needsFullPull = false;
        const state = useFinanceStore.getState();
        if (state.isHydrated && state.settings.cloudSyncEnabled && state.syncStatus.userEmail) {
          void state.triggerSync({ fullPull });
        }
      }, table === 'user_sync_state' ? 150 : 600);
    });

    return () => {
      clearTimeout(debounceTimer);
      unsubscribe();
    };
  }, [authUserId, canSync, cloudSyncEnabled, isHydrated]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') return;
      const state = useFinanceStore.getState();
      if (
        state.isHydrated &&
        state.settings.cloudSyncEnabled &&
        state.syncStatus.isConfigured &&
        state.syncStatus.userEmail
      ) {
        void state.triggerSync();
      }
    });

    if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined') {
      return () => sub.remove();
    }

    let lastWebFocusSyncMs = 0;
    const triggerWebFocusSync = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastWebFocusSyncMs < 4000) return;
      const state = useFinanceStore.getState();
      if (
        state.isHydrated &&
        state.settings.cloudSyncEnabled &&
        state.syncStatus.isConfigured &&
        state.syncStatus.userEmail
      ) {
        lastWebFocusSyncMs = now;
        void state.triggerSync();
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === WEB_STORAGE_KEY) {
        void useFinanceStore.getState().reloadFromStorage();
      }
    };

    document.addEventListener('visibilitychange', triggerWebFocusSync);
    window.addEventListener('focus', triggerWebFocusSync);
    window.addEventListener('storage', handleStorage);
    return () => {
      sub.remove();
      document.removeEventListener('visibilitychange', triggerWebFocusSync);
      window.removeEventListener('focus', triggerWebFocusSync);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  return (
    <AppThemeProvider
      appearanceMode={appearanceMode}
      accentPreset={accentPreset}
      reducedMotion={Boolean(systemReducedMotion)}
    >
      <WidgetSync />
      <ThemedRootContainer fontsReady={Boolean(loaded || fontError)} />
    </AppThemeProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  errorRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  errorCard: {
    width: '100%',
    maxWidth: 360,
    alignItems: 'center',
    gap: 12,
  },
  errorTitle: {
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
  },
  errorBody: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    marginBottom: 8,
  },
  errorButton: {
    width: '100%',
    minHeight: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  errorButtonText: {
    fontSize: 15,
    fontWeight: '600',
  },
  errorSupport: {
    marginTop: 4,
    paddingVertical: 6,
  },
  errorSupportText: {
    fontSize: 13,
  },
});

export default wrapWithSentry(RootLayout);
