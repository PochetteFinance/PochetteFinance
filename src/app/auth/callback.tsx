import React, { useEffect } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { router } from 'expo-router';
import { Text } from '@/components/Typography';
import { ScreenContainer } from '@/components/ui';
import { handleSupabaseAuthUrl } from '@/services/sync/supabaseClient';
import { useFinanceStore } from '@/store/useFinanceStore';
import { SPACING, TYPOGRAPHY, useTheme } from '@/theme';

WebBrowser.maybeCompleteAuthSession();

export default function AuthCallbackScreen() {
  const { colors } = useTheme();

  useEffect(() => {
    let active = true;
    const finish = async () => {
      try {
        const url =
          Platform.OS === 'web' && typeof window !== 'undefined'
            ? window.location.href
            : await Linking.getInitialURL();
        if (url) {
          await handleSupabaseAuthUrl(url);
        }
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
  }, []);

  return (
    <ScreenContainer cloudRefresh={false}>
      <View style={styles.center}>
        <ActivityIndicator size="small" color={colors.accent} />
        <Text style={[TYPOGRAPHY.callout, { color: colors.textSecondary }]}>
          Finishing sign-in…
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
    gap: SPACING.sm,
  },
});
