import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Text } from '@/components/Typography';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Eye, EyeOff } from 'lucide-react-native';
import { BrandLogo } from '@/components/BrandLogo';
import { Button, InputField, SegmentedControl } from '@/components/ui';
import { signInWithSupabase, signUpWithSupabase, isSupabaseConfigured, requestPasswordReset, resendSignupConfirmation } from '@/services/sync/supabaseClient';
import { TYPOGRAPHY, useTheme, getElevation } from '@/theme';
import { haptics } from '@/utils/haptics';

interface WelcomeProps {
  onSignedIn: (email: string) => void;
  onBusyChange?: (busy: boolean) => void;
  userEmail?: string | null;
}

const DECK_COLORS = ['#B9DDCB', '#308B70', '#102E29'] as const;

function WelcomeDeckCard({
  color,
  index,
  isDark,
  reducedMotion,
}: {
  color: string;
  index: number;
  isDark: boolean;
  reducedMotion: boolean;
}) {
  const offsetY = useSharedValue(reducedMotion ? 0 : 40);
  const scale = useSharedValue(reducedMotion ? 1 : 0.92);

  useEffect(() => {
    if (reducedMotion) {
      offsetY.set(0);
      scale.set(1);
      return;
    }
    offsetY.set(
      withDelay(index * 95, withSpring(0, { damping: 14, stiffness: 190, mass: 0.9 })),
    );
    scale.set(
      withDelay(index * 95, withSpring(1, { damping: 14, stiffness: 190, mass: 0.9 })),
    );
  }, [index, reducedMotion, offsetY, scale]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: 1,
    transform: [{ translateY: offsetY.value }, { scale: scale.value }],
  }));

  return (
    <Animated.View style={[styles.layer, { zIndex: index + 1 }, animStyle]}>
      <View
        style={[
          styles.card,
          getElevation(2, isDark),
          {
            backgroundColor: color,
            transform: [
              { translateX: (index - 1) * 26 },
              { rotate: `${index * 14 - 15}deg` },
            ],
          },
        ]}
      >
        <LinearGradient colors={['#FFFFFF26', '#FFFFFF00']} style={styles.face}>
          {index === 2 && (
            <>
              <BrandLogo size={32} inverted={!isDark} monochrome />
              <Text
                style={[
                  TYPOGRAPHY.pageTitle,
                  { color: '#FFFFFF', fontSize: 18, lineHeight: 23, letterSpacing: -0.6 },
                ]}
              >
                Pochette
              </Text>
            </>
          )}
        </LinearGradient>
      </View>
    </Animated.View>
  );
}

export function Welcome({ onSignedIn, onBusyChange, userEmail }: WelcomeProps) {
  const { colors, reducedMotion, isDark } = useTheme();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);
  const [recovering, setRecovering] = useState(false);
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const confirmPasswordRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const enabled = isSupabaseConfigured() && !userEmail;
  const creating = mode === 'signup';

  const activeNotice = userEmail ? '' : notice;
  const activeConfirm = userEmail ? false : confirm;

  useEffect(() => {
    if (userEmail && confirm) {
      onSignedIn(userEmail);
    }
  }, [userEmail, confirm, onSignedIn]);

  const submit = async () => {
    if (busy) return;
    setConfirm(false);
    if (!email.trim() || !password || (creating && password.length < 6)) {
      setNotice(creating ? 'Enter an email and a password of at least 6 characters.' : 'Enter your email and password.');
      return;
    }
    if (creating && password !== confirmPassword) {
      haptics.error();
      setNotice('Passwords do not match.');
      return;
    }
    setNotice('');
    setBusy(true);
    onBusyChange?.(true);
    try {
      const result = await (creating ? signUpWithSupabase : signInWithSupabase)(email, password);
      if (!result.ok) {
        if (result.needsEmailConfirmation) setConfirmationEmail(email.trim());
        haptics.error();
        setNotice(result.error || 'Unable to sign in. Please try again.');
      } else if (result.needsEmailConfirmation) {
        setConfirmationEmail(email.trim());
        setConfirm(true);
        setNotice('Open the confirmation email on this device to return to Pochette.');
        setMode('signin');
        setPassword('');
        setConfirmPassword('');
      } else {
        haptics.success();
        onSignedIn(result.email ?? email.trim());
      }
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  };

  const resendConfirmation = async () => {
    if (busy || !confirmationEmail || email.trim() !== confirmationEmail) return;
    setBusy(true);
    onBusyChange?.(true);
    try {
      const result = await resendSignupConfirmation(confirmationEmail);
      setConfirm(result.ok);
      setNotice(result.ok
        ? 'If this address still needs confirmation, check your inbox and spam folder.'
        : result.error ?? 'Could not request another confirmation email.');
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  };

  const sendResetLink = async () => {
    if (busy) return;
    setConfirm(false);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setNotice('Enter the email address for your account.');
      return;
    }
    setNotice('');
    setBusy(true);
    onBusyChange?.(true);
    try {
      const result = await requestPasswordReset(email);
      setConfirm(result.ok);
      setNotice(result.ok
        ? 'If an account exists for this email, a reset link will arrive shortly. Open it on a device with Pochette.'
        : result.error ?? 'Could not send the reset link. Try again.');
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  };

  const toggleRecovery = (value: boolean) => {
    setRecovering(value);
    setPassword('');
    setConfirmPassword('');
    setNotice('');
    setConfirm(false);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.deck} accessible={false}>
        {DECK_COLORS.map((color, i) => (
          <WelcomeDeckCard
            key={color}
            color={color}
            index={i}
            isDark={isDark}
            reducedMotion={reducedMotion}
          />
        ))}
      </View>
      <Animated.View entering={reducedMotion ? undefined : FadeInDown.duration(380).delay(180)} style={styles.form}>
        <Text style={[TYPOGRAPHY.pageTitle, styles.center, { color: colors.textPrimary }]}>
          {enabled ? recovering ? 'Reset password' : creating ? 'Create your account' : 'Sign in to Pochette' : 'Pochette'}
        </Text>
        <Text style={[TYPOGRAPHY.body, styles.center, { color: colors.textSecondary }]}>
          {userEmail ? 'Signed in as ' + userEmail : enabled
            ? recovering ? 'We’ll email you a link to choose a new password.' : 'Sign in to sync your ledger and use cloud features.'
            : 'See your balances, track spending and ask questions about your money. Everything starts on this device.'}
        </Text>
        {enabled && <>
          {!recovering && <SegmentedControl
            options={[{ value: 'signin', label: 'Sign in' }, { value: 'signup', label: 'Create account' }]}
            value={mode}
            onChange={value => { if (!busy) { setMode(value); setNotice(''); setPassword(''); setConfirmPassword(''); } }}
          />}
          <InputField label="Email" placeholder="you@example.com" value={email} onChangeText={setEmail}
            editable={!busy} autoComplete="email" keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
            returnKeyType={recovering ? 'send' : 'next'} submitBehavior="submit"
            onSubmitEditing={recovering ? sendResetLink : () => passwordRef.current?.focus()} />
          {!recovering && <InputField ref={passwordRef} label="Password" placeholder={creating ? 'At least 6 characters' : 'Password'}
            editable={!busy} secureTextEntry={!showPassword} value={password} onChangeText={setPassword}
            autoComplete={creating ? 'new-password' : 'current-password'}
            returnKeyType={creating ? 'next' : 'go'}
            submitBehavior={creating ? 'submit' : 'blurAndSubmit'}
            onSubmitEditing={creating ? () => confirmPasswordRef.current?.focus() : submit}
            rightElement={
              <Pressable
                onPress={() => {
                  haptics.selection();
                  setShowPassword((v) => !v);
                }}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword
                  ? <EyeOff size={18} color={colors.textTertiary} strokeWidth={2} />
                  : <Eye size={18} color={colors.textTertiary} strokeWidth={2} />}
              </Pressable>
            } />}
          {!recovering && creating && <InputField ref={confirmPasswordRef} label="Confirm password" placeholder="Re-enter your password"
            editable={!busy} secureTextEntry={!showPassword} value={confirmPassword} onChangeText={setConfirmPassword}
            autoComplete="new-password" onSubmitEditing={submit} returnKeyType="go" />}
          {!!activeNotice && <Text accessibilityLiveRegion="polite" style={[TYPOGRAPHY.callout, { color: activeConfirm ? colors.accent : colors.expense }]}>{activeNotice}</Text>}
          <Button title={recovering ? 'Send reset link' : creating ? 'Create account' : 'Sign in'}
            loading={busy} onPress={recovering ? sendResetLink : submit} fullWidth size="lg" />
          {!creating && !recovering && confirmationEmail && email.trim() === confirmationEmail && (
            <Pressable accessibilityRole="button" disabled={busy} onPress={resendConfirmation} style={styles.authLink}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.accent }]}>Resend confirmation email</Text>
            </Pressable>
          )}
          {!creating && (
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => toggleRecovery(!recovering)} style={styles.authLink}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.accent }]}>
                {recovering ? 'Back to sign in' : 'Forgot password?'}
              </Text>
            </Pressable>
          )}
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
  authLink: { minHeight: 44, alignSelf: 'center', justifyContent: 'center' },
});
