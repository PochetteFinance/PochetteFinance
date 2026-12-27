import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { router, useLocalSearchParams } from 'expo-router';
import { BrandLogo } from '@/components/BrandLogo';
import { Text } from '@/components/Typography';
import { ScreenContainer } from '@/components/ui';
import {
  handleSupabaseAuthUrl,
  waitForPendingAuthUrlExchange,
} from '@/services/sync/supabaseClient';
import { useFinanceStore } from '@/store/useFinanceStore';
import { SPACING, TYPOGRAPHY, useTheme } from '@/theme';

WebBrowser.maybeCompleteAuthSession();

function buildCallbackUrlFromParams(params: {
  code?: string;
  access_token?: string;
  refresh_token?: string;
}): string | null {
  if (params.code) {
    return `pochette://auth/callback?code=${encodeURIComponent(params.code)}`;
  }
  if (params.access_token && params.refresh_token) {
    return `pochette://auth/callback#access_token=${encodeURIComponent(params.access_token)}&refresh_token=${encodeURIComponent(params.refresh_token)}`;
  }
  return null;
}

export default function AuthCallbackScreen() {
  const { colors } = useTheme();
  const liveUrl = Linking.useLinkingURL();
  const params = useLocalSearchParams<{
    code?: string;
    access_token?: string;
    refresh_token?: string;
  }>();
  const handledRef = useRef(false);

  useEffect(() => {
    if (handledRef.current) return;
    let active = true;
    const finish = async () => {
      handledRef.current = true;
      try {
        const candidateUrl =
          Platform.OS === 'web' && typeof window !== 'undefined'
            ? window.location.href
            : liveUrl ||
              buildCallbackUrlFromParams(params) ||
              (await Linking.getInitialURL());
        if (candidateUrl) {
          await handleSupabaseAuthUrl(candidateUrl);
        }
        await waitForPendingAuthUrlExchange();
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.history?.replaceState) {
          const clean = window.location.pathname;
          window.history.replaceState({}, document.title, clean);
        }
      } finally {
        if (active) {
          const done = useFinanceStore.getState().settings.hasCompletedOnboarding;
          router.replace((done ? '/(tabs)' : '/onboarding?resumeAuth=1') as never);
        }
      }
    };
    void finish();
    return () => {
      active = false;
    };
  }, [liveUrl, params]);

  return (
    <ScreenContainer cloudRefresh={false}>
      <View style={styles.center} accessibilityLiveRegion="polite">
        <BrandLogo size={46} />
        <ActivityIndicator size="small" color={colors.accent} style={{ marginTop: SPACING.md }} />
        <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary, marginTop: SPACING.sm }]}>
          Signing you in…
        </Text>
        <Text
          style={[
            TYPOGRAPHY.caption,
            { color: colors.textSecondary, textAlign: 'center', marginTop: 4, maxWidth: 260 },
          ]}
        >
          Checking your cloud backup and loading your wallets.
        </Text>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
});
