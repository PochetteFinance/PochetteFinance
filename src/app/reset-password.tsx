import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, StyleSheet, View } from 'react-native';
import { useLinkingURL } from 'expo-linking';
import { router } from 'expo-router';
import { BrandLogo } from '@/components/BrandLogo';
import { Text } from '@/components/Typography';
import { Button, InputField, ScreenContainer } from '@/components/ui';
import { openPasswordRecovery, updateRecoveredPassword } from '@/services/sync/supabaseClient';
import { useFinanceStore } from '@/store/useFinanceStore';
import { SPACING, TYPOGRAPHY, useTheme } from '@/theme';

export default function ResetPasswordScreen() {
  const { colors } = useTheme();
  const completed = useFinanceStore((state) => state.settings.hasCompletedOnboarding);
  const nativeUrl = useLinkingURL();
  const [webUrl] = useState(() => Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.href : null);
  const url = webUrl ?? nativeUrl;
  const [status, setStatus] = useState<'checking' | 'ready' | 'expired' | 'complete'>('checking');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const recovery = useRef<{ url: string | null; result: Promise<boolean> } | null>(null);

  useEffect(() => {
    if (!recovery.current || recovery.current.url !== url) {
      recovery.current = { url, result: url ? openPasswordRecovery(url) : Promise.resolve(false) };
      if (webUrl && (window.location.search || window.location.hash)) {
        window.history.replaceState(window.history.state, '', window.location.pathname);
      }
    }
    let current = true;
    void recovery.current.result.then((valid) => {
      if (current) setStatus(valid ? 'ready' : 'expired');
    });
    return () => { current = false; };
  }, [url, webUrl]);

  const submit = async () => {
    if (status !== 'ready' || busy) return;
    if (password.length < 6 || password !== confirmation) {
      setError(password.length < 6 ? 'Use at least 6 characters.' : 'The passwords do not match.');
      return;
    }

    Keyboard.dismiss();
    setBusy(true);
    setError('');
    try {
      const result = await updateRecoveredPassword(password);
      if (result.ok) {
        setPassword('');
        setConfirmation('');
        setStatus('complete');
      } else {
        setError(result.error ?? 'Could not update your password.');
      }
    } finally {
      setBusy(false);
    }
  };

  const goBack = () => {
    if (!completed) router.replace('/onboarding');
    else if (status === 'complete') router.replace('/(tabs)');
    else router.replace('/settings/sync');
  };

  return (
    <ScreenContainer scroll edges={['top', 'left', 'right', 'bottom']} contentContainerStyle={styles.scroll}>
      <View style={styles.form}>
        <BrandLogo size={54} />
        <Text accessibilityRole="header" style={[TYPOGRAPHY.pageTitle, { color: colors.textPrimary }]}>
          {status === 'complete' ? 'Password updated' : 'Reset password'}
        </Text>
        <Text accessibilityLiveRegion="polite" style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>
          {status === 'checking' ? 'Checking your reset link…'
            : status === 'expired' ? 'This reset link is invalid or expired. Request a new link from the sign-in screen.'
              : status === 'complete' ? 'You can now use your new password.'
                : 'Choose a new password for your Pochette account.'}
        </Text>
        {status === 'ready' && (
          <>
            <InputField label="New password" accessibilityLabel="New password" value={password} onChangeText={setPassword}
              editable={!busy} secureTextEntry autoComplete="new-password" textContentType="newPassword" placeholder="At least 6 characters" />
            <InputField label="Confirm password" accessibilityLabel="Confirm password" value={confirmation} onChangeText={setConfirmation}
              editable={!busy} secureTextEntry autoComplete="new-password" textContentType="newPassword" onSubmitEditing={submit} />
            {error ? <Text accessibilityLiveRegion="polite" style={{ color: colors.expense }}>{error}</Text> : null}
            <Button title="Update password" onPress={submit} loading={busy} fullWidth />
          </>
        )}
        {status === 'expired' || status === 'complete' ? (
          <Button title={status === 'complete' ? 'Continue' : 'Go to sign in'} onPress={goBack} fullWidth />
        ) : null}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: 'center' },
  form: { width: '100%', maxWidth: 420, alignSelf: 'center', gap: SPACING.md },
});
