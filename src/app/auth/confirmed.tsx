import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useLinkingURL } from 'expo-linking';
import { router } from 'expo-router';
import { BrandLogo } from '@/components/BrandLogo';
import { Text } from '@/components/Typography';
import { Button, ScreenContainer } from '@/components/ui';
import { completeSignupConfirmation, getSupabaseUser } from '@/services/sync/supabaseClient';
import { useFinanceStore } from '@/store/useFinanceStore';
import { SPACING, TYPOGRAPHY, useTheme } from '@/theme';

export default function ConfirmedEmailScreen() {
  const { colors } = useTheme();
  const onboarded = useFinanceStore(state => state.settings.hasCompletedOnboarding);
  const syncOwnerId = useFinanceStore(state => state.settings.syncOwnerId);
  const nativeUrl = useLinkingURL();
  const [webUrl] = useState(() => Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.href : null);
  const url = webUrl ?? nativeUrl;
  const [failedUrl, setFailedUrl] = useState<string | null>();
  const attempt = useRef<{ url: string | null; result: Promise<boolean> } | null>(null);

  useEffect(() => {
    if (attempt.current?.url !== url) {
      attempt.current = { url, result: url ? completeSignupConfirmation(url) : Promise.resolve(false) };
      if (webUrl && (window.location.search || window.location.hash)) {
        window.history.replaceState(window.history.state, '', window.location.pathname);
      }
    }
    let current = true;
    void attempt.current?.result.then(async confirmed => {
      if (!current) return;
      if (confirmed) {
        const user = await getSupabaseUser().catch(() => null);
        const alreadyOnboardedForThisAccount = Boolean(
          onboarded && user?.id && syncOwnerId && syncOwnerId === user.id,
        );
        if (!current) return;
        if (router.canDismiss()) router.dismissAll();
        router.replace((alreadyOnboardedForThisAccount ? '/(tabs)' : '/onboarding?resumeAuth=1') as never);
      }
      else setFailedUrl(url);
    });
    return () => { current = false; };
  }, [onboarded, syncOwnerId, url, webUrl]);

  const failed = failedUrl === url;
  return (
    <ScreenContainer scroll contentContainerStyle={styles.screen}>
      <View style={styles.form}>
        <BrandLogo size={54} />
        <Text accessibilityRole="header" style={[TYPOGRAPHY.pageTitle, { color: colors.textPrimary }]}>
          {failed ? 'Continue to sign in' : 'Confirming your email'}
        </Text>
        <Text accessibilityLiveRegion="polite" style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>
          {failed ? 'Pochette couldn’t start a session from this link. Try signing in, or request a fresh confirmation email.' :
            'Pochette will return you to the app when confirmation is complete.'}
        </Text>
        {failed && <Button title="Go to sign in" onPress={() => router.replace(onboarded ? '/settings/sync' : '/onboarding')} fullWidth />}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  screen: { flexGrow: 1, justifyContent: 'center' },
  form: { width: '100%', maxWidth: 420, alignSelf: 'center', gap: SPACING.md },
});
