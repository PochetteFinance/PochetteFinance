import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/Typography';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { BrandLogo } from '@/components/BrandLogo';
import { Button, InputField, SegmentedControl } from '@/components/ui';
import { signInWithSupabase, signUpWithSupabase, isSupabaseConfigured } from '@/services/sync/supabaseClient';
import { TYPOGRAPHY, useTheme, getElevation } from '@/theme';
import { haptics } from '@/utils/haptics';

interface WelcomeProps {
  onSignedIn: (email: string) => void;
  onBusyChange?: (busy: boolean) => void;
  userEmail?: string | null;
}

export function Welcome({ onSignedIn, onBusyChange, userEmail }: WelcomeProps) {
  const { colors, reducedMotion, isDark } = useTheme();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [confirm, setConfirm] = useState(false);
  const enabled = isSupabaseConfigured() && !userEmail;
  const creating = mode === 'signup';

  const submit = async () => {
    if (busy) return;
    setConfirm(false);
    if (!email.trim() || !password || (creating && password.length < 6)) {
      setNotice(creating ? 'Enter an email and a password of at least 6 characters.' : 'Enter your email and password.');
      return;
    }
    setNotice('');
    setBusy(true);
    onBusyChange?.(true);
    try {
      const result = await (creating ? signUpWithSupabase : signInWithSupabase)(email, password);
      if (!result.ok) {
        haptics.error();
        setNotice(result.error || 'Unable to sign in. Please try again.');
      } else if (result.needsEmailConfirmation) {
        setConfirm(true);
        setNotice('Check your inbox to confirm your email, then sign in.');
        setMode('signin');
        setPassword('');
      } else {
        haptics.success();
        onSignedIn(result.email ?? email.trim());
      }
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.deck} accessible={false}>
        {(['#B9DDCB', '#308B70', '#102E29'] as const).map((color, i) => (
          <Animated.View key={color} style={styles.layer}
            entering={reducedMotion ? undefined : FadeInUp.delay(i * 95).springify().damping(16)}>
            <View style={[styles.card, getElevation(2, isDark), {
              backgroundColor: color,
              transform: [{ translateX: (i - 1) * 26 }, { rotate: (i * 14 - 15) + 'deg' }],
            }]}>
              <LinearGradient colors={['#FFFFFF26', '#FFFFFF00']} style={styles.face}>
                {i === 2 && <>
                  <BrandLogo size={32} inverted={!isDark} monochrome />
                  <Text style={[TYPOGRAPHY.pageTitle, { color: '#FFFFFF', fontSize: 18, lineHeight: 23, letterSpacing: -0.6 }]}>Pochette</Text>
                </>}
              </LinearGradient>
            </View>
          </Animated.View>
        ))}
      </View>
      <Animated.View entering={reducedMotion ? undefined : FadeInDown.duration(380).delay(180)} style={styles.form}>
        <Text style={[TYPOGRAPHY.pageTitle, styles.center, { color: colors.textPrimary }]}>
          {enabled && !creating ? 'Welcome back' : 'Pochette'}
        </Text>
        <Text style={[TYPOGRAPHY.body, styles.center, { color: colors.textSecondary }]}>
          {userEmail ? 'Signed in as ' + userEmail : enabled
            ? 'Sign in for cloud features. You choose when to sync in More.'
            : 'See your balances, track spending and ask questions about your money. Everything starts on this device.'}
        </Text>
        {enabled && <>
          <SegmentedControl
            options={[{ value: 'signin', label: 'Sign in' }, { value: 'signup', label: 'Create account' }]}
            value={mode}
            onChange={value => { if (!busy) { setMode(value); setNotice(''); setPassword(''); } }}
          />
          <InputField label="Email" placeholder="you@example.com" value={email} onChangeText={setEmail}
            editable={!busy} autoComplete="email" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
          <InputField label="Password" placeholder={creating ? 'At least 6 characters' : 'Password'}
            editable={!busy} secureTextEntry value={password} onChangeText={setPassword}
            autoComplete={creating ? 'new-password' : 'current-password'} onSubmitEditing={submit} returnKeyType="go" />
          {!!notice && <Text accessibilityLiveRegion="polite" style={[TYPOGRAPHY.callout, { color: confirm ? colors.accent : colors.expense }]}>{notice}</Text>}
          <Button title={creating ? 'Create account' : 'Sign in'} loading={busy} onPress={submit} fullWidth size="lg" />
        </>}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', maxWidth: 420, alignSelf: 'center', paddingHorizontal: 8 },
  deck: { height: 158, alignItems: 'center', justifyContent: 'center' },
  layer: { position: 'absolute' },
  card: { width: 148, height: 96, borderRadius: 16 },
  face: { flex: 1, padding: 12, borderRadius: 16, justifyContent: 'space-between' },
  form: { gap: 14 },
  center: { textAlign: 'center' },
});
