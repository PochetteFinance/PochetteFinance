import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Text } from '@/components/Typography';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Check, Circle, Eye, EyeOff } from 'lucide-react-native';
import { BrandLogo } from '@/components/BrandLogo';
import { Button, InputField, SegmentedControl } from '@/components/ui';
import {
  signInWithSupabase,
  signUpWithSupabase,
  signInWithGoogle,
  signInWithApple,
  isSupabaseConfigured,
  requestPasswordReset,
  resendSignupConfirmation,
} from '@/services/sync/supabaseClient';
import {
  claimReferralCodeOnServer,
  getPendingReferralCode,
  normalizeReferralCode,
  savePendingReferralCode,
} from '@/membership/referrals';
import { RADII, SPACING, TYPOGRAPHY, useTheme, getElevation } from '@/theme';
import { haptics } from '@/utils/haptics';
import { captureError } from '@/services/monitoring/sentry';
import {
  evaluatePassword,
  isValidEmail,
  MIN_PASSWORD_LENGTH,
} from '@/utils/passwordValidation';

interface WelcomeProps {
  onSignedIn: (email: string) => void | Promise<void>;
  onBusyChange?: (busy: boolean) => void;
  onAuthCompleting?: (completing: boolean) => void;
  userEmail?: string | null;
  initialMode?: 'signin' | 'signup';
  previewSignedOut?: boolean;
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

function AppleBrandMark({ color, size = 18 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z"
        fill={color}
      />
    </Svg>
  );
}

function GoogleBrandMark({ size = 18 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        fill="#4285F4"
      />
      <Path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <Path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
        fill="#FBBC05"
      />
      <Path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </Svg>
  );
}

function PasswordRequirementRow({
  met,
  label,
  optional,
}: {
  met: boolean;
  label: string;
  optional?: boolean;
}) {
  const { colors } = useTheme();
  const textColor = met ? colors.income : colors.textSecondary;
  return (
    <View style={styles.reqRow}>
      {met ? (
        <Check size={13} color={colors.income} strokeWidth={2.6} />
      ) : (
        <Circle size={12} color={colors.textTertiary} strokeWidth={2} />
      )}
      <Text style={[TYPOGRAPHY.caption, { color: textColor }]}>
        {label}
        {optional && !met ? ' (optional)' : ''}
      </Text>
    </View>
  );
}

export function Welcome({
  onSignedIn,
  onBusyChange,
  onAuthCompleting,
  userEmail,
  initialMode = 'signin',
  previewSignedOut = false,
}: WelcomeProps) {
  const { colors, reducedMotion, isDark } = useTheme();
  const effectiveUserEmail = previewSignedOut ? null : userEmail;
  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
  const [email, setEmail] = useState('');
  const [emailTouched, setEmailTouched] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [socialBusy, setSocialBusy] = useState<'apple' | 'google' | null>(null);
  const [notice, setNotice] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [referralCode, setReferralCode] = useState('');
  const [showReferralField, setShowReferralField] = useState(false);
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const confirmPasswordRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    void getPendingReferralCode().then((pending) => {
      if (isMountedRef.current && pending) {
        setReferralCode(pending);
        setShowReferralField(true);
      }
    });
    return () => {
      isMountedRef.current = false;
    };
  }, []);
  // Keep the form mounted while a submit is in flight so onAuthStateChange
  // does not yank focused iOS password inputs out of the view hierarchy before
  // Keyboard.dismiss() finishes tearing down UIKit's AutoFill responder.
  const enabled = isSupabaseConfigured() && (!effectiveUserEmail || busy);
  const creating = mode === 'signup';

  const activeNotice = effectiveUserEmail ? '' : notice;
  const activeConfirm = effectiveUserEmail ? false : confirm;

  const passwordEval = useMemo(() => evaluatePassword(password), [password]);
  const emailValid = isValidEmail(email);
  const emailError =
    (emailTouched || attemptedSubmit) && email.trim().length > 0 && !emailValid
      ? 'Enter a valid email address.'
      : attemptedSubmit && !email.trim()
        ? 'Email address is required.'
        : null;

  const passwordError =
    creating && attemptedSubmit && !passwordEval.meetsMinimum
      ? `Use at least ${MIN_PASSWORD_LENGTH} characters with uppercase, lowercase, and a number.`
      : !creating && attemptedSubmit && !password
        ? 'Enter your password.'
        : null;

  const confirmMismatch =
    creating &&
    ((confirmPassword.length > 0 && confirmPassword !== password) ||
      (attemptedSubmit && confirmPassword !== password));
  const confirmMatched =
    creating && confirmPassword.length > 0 && confirmPassword === password && passwordEval.meetsMinimum;

  const strengthColor =
    passwordEval.level <= 1
      ? colors.expense
      : passwordEval.level === 2
        ? colors.warning
        : passwordEval.level === 3
          ? colors.accent
          : colors.income;

  const didNotifySignedInRef = useRef(false);

  useEffect(() => {
    if (effectiveUserEmail && confirm && !didNotifySignedInRef.current) {
      didNotifySignedInRef.current = true;
      onSignedIn(effectiveUserEmail);
    }
  }, [effectiveUserEmail, confirm, onSignedIn]);

  const submitSocial = async (provider: 'apple' | 'google') => {
    if (busy || socialBusy) return;
    Keyboard.dismiss();
    haptics.selection();
    setConfirm(false);
    setNotice('');
    setBusy(true);
    setSocialBusy(provider);
    onBusyChange?.(true);
    try {
      const normalizedRef = normalizeReferralCode(referralCode);
      if (normalizedRef) {
        await savePendingReferralCode(normalizedRef);
      }
      const oauthOptions = {
        onOAuthReturned: () => {
          onAuthCompleting?.(true);
        },
      };
      const result = await (provider === 'apple'
        ? signInWithApple(oauthOptions)
        : signInWithGoogle(oauthOptions));
      if (!isMountedRef.current) return;
      if (result.pendingRedirect) {
        return;
      }
      if (result.canceled) {
        onAuthCompleting?.(false);
        return;
      }
      if (!result.ok) {
        onAuthCompleting?.(false);
        haptics.error();
        setNotice(result.error || `Unable to continue with ${provider === 'apple' ? 'Apple' : 'Google'}.`);
        return;
      }
      onAuthCompleting?.(true);
      if (normalizedRef) {
        await claimReferralCodeOnServer(normalizedRef).catch(() => {});
      }
      Keyboard.dismiss();
      haptics.success();
      await onSignedIn(result.email ?? '');
    } catch (err) {
      captureError(err, { flow: 'welcome_social', provider });
      if (isMountedRef.current) {
        onAuthCompleting?.(false);
        haptics.error();
        setNotice(err instanceof Error ? err.message : 'Unable to finish sign-in. Please try again.');
      }
    } finally {
      if (isMountedRef.current) {
        setBusy(false);
        setSocialBusy(null);
        onBusyChange?.(false);
      }
    }
  };

  const submit = async () => {
    if (busy) return;
    setConfirm(false);
    setAttemptedSubmit(true);

    if (!email.trim() || !emailValid) {
      haptics.error();
      setNotice('Enter a valid email address.');
      return;
    }

    if (creating) {
      if (!passwordEval.meetsMinimum) {
        haptics.error();
        setNotice(
          `Create a stronger password: at least ${MIN_PASSWORD_LENGTH} characters with uppercase, lowercase, and a number.`,
        );
        return;
      }
      if (password !== confirmPassword) {
        haptics.error();
        setNotice('Passwords do not match.');
        return;
      }
    } else if (!password) {
      haptics.error();
      setNotice('Enter your email and password.');
      return;
    }

    Keyboard.dismiss();
    setNotice('');
    setBusy(true);
    onBusyChange?.(true);
    try {
      const normalizedRef = creating ? normalizeReferralCode(referralCode) : '';
      if (normalizedRef) {
        await savePendingReferralCode(normalizedRef);
      }
      const result = await (creating ? signUpWithSupabase : signInWithSupabase)(email, password);
      if (!result.ok) {
        if (!isMountedRef.current) return;
        if (result.needsEmailConfirmation) setConfirmationEmail(email.trim());
        if (creating && /already exists/i.test(result.error ?? '')) {
          setMode('signin');
          setConfirmPassword('');
          setAttemptedSubmit(false);
        }
        haptics.error();
        setNotice(result.error || 'Unable to sign in. Please try again.');
      } else if (result.needsEmailConfirmation) {
        if (!isMountedRef.current) return;
        setConfirmationEmail(email.trim());
        setConfirm(true);
        setNotice('Open the confirmation email on this device to return to Pochette.');
        setMode('signin');
        setPassword('');
        setConfirmPassword('');
        setAttemptedSubmit(false);
      } else {
        onAuthCompleting?.(true);
        if (normalizedRef) {
          await claimReferralCodeOnServer(normalizedRef).catch(() => {});
        }
        Keyboard.dismiss();
        haptics.success();
        await onSignedIn(result.email ?? email.trim());
      }
    } catch (err) {
      captureError(err, { flow: 'welcome_email' });
      if (isMountedRef.current) {
        onAuthCompleting?.(false);
        haptics.error();
        setNotice(err instanceof Error ? err.message : 'Unable to finish sign-in. Please try again.');
      }
    } finally {
      if (isMountedRef.current) {
        setBusy(false);
        onBusyChange?.(false);
      }
    }
  };

  const resendConfirmation = async () => {
    if (busy || !confirmationEmail || email.trim() !== confirmationEmail) return;
    setBusy(true);
    onBusyChange?.(true);
    try {
      const result = await resendSignupConfirmation(confirmationEmail);
      setConfirm(result.ok);
      setNotice(
        result.ok
          ? 'If this address still needs confirmation, check your inbox and spam folder.'
          : result.error ?? 'Could not request another confirmation email.',
      );
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  };

  const sendResetLink = async () => {
    if (busy) return;
    setConfirm(false);
    setAttemptedSubmit(true);
    if (!emailValid) {
      haptics.error();
      setNotice('Enter the email address for your account.');
      return;
    }
    Keyboard.dismiss();
    setNotice('');
    setBusy(true);
    onBusyChange?.(true);
    try {
      const result = await requestPasswordReset(email);
      if (!isMountedRef.current) return;
      setConfirm(result.ok);
      setNotice(
        result.ok
          ? 'If an account exists for this email, a reset link will arrive shortly. Open it on a device with Pochette.'
          : result.error ?? 'Could not send the reset link. Try again.',
      );
    } finally {
      if (isMountedRef.current) {
        setBusy(false);
        onBusyChange?.(false);
      }
    }
  };

  const toggleRecovery = (value: boolean) => {
    Keyboard.dismiss();
    setRecovering(value);
    setPassword('');
    setConfirmPassword('');
    setAttemptedSubmit(false);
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
      <View style={styles.form}>
        <Text style={[TYPOGRAPHY.pageTitle, styles.center, { color: colors.textPrimary }]}>
          {enabled
            ? recovering
              ? 'Reset password'
              : creating
                ? 'Create your account'
                : 'Sign in to Pochette'
            : 'Pochette'}
        </Text>
        <Text style={[TYPOGRAPHY.body, styles.center, { color: colors.textSecondary }]}>
          {effectiveUserEmail
            ? 'Signed in as ' + effectiveUserEmail
            : enabled
              ? recovering
                ? 'We’ll email you a link to choose a new password.'
                : creating
                  ? 'Protect your account with a strong password to sync your finances privately.'
                  : 'Sign in to sync your finances and restore your wallets across devices.'
              : 'See your balances, track spending and ask questions about your money. Everything starts on this device.'}
        </Text>
        {enabled && (
          <>
            {!recovering && (
              <>
                <View style={styles.socialGroup}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Continue with Apple"
                    disabled={busy}
                    onPress={() => void submitSocial('apple')}
                    style={({ pressed, hovered }) => [
                      styles.socialBtn,
                      {
                        backgroundColor: isDark
                          ? pressed
                            ? '#E4E4E7'
                            : hovered
                              ? '#F4F4F5'
                              : '#FFFFFF'
                          : pressed
                            ? '#1F1F23'
                            : hovered
                              ? '#18181B'
                              : '#09090B',
                        borderColor: isDark ? '#FFFFFF' : '#09090B',
                        opacity: busy && socialBusy !== 'apple' ? 0.55 : 1,
                      },
                    ]}
                  >
                    {socialBusy === 'apple' ? (
                      <ActivityIndicator size="small" color={isDark ? '#09090B' : '#FFFFFF'} />
                    ) : (
                      <AppleBrandMark color={isDark ? '#09090B' : '#FFFFFF'} size={18} />
                    )}
                    <Text
                      style={[
                        TYPOGRAPHY.bodyMedium,
                        { color: isDark ? '#09090B' : '#FFFFFF', fontWeight: '600' },
                      ]}
                    >
                      Continue with Apple
                    </Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Continue with Google"
                    disabled={busy}
                    onPress={() => void submitSocial('google')}
                    style={({ pressed, hovered }) => [
                      styles.socialBtn,
                      {
                        backgroundColor: pressed
                          ? colors.surfacePressed
                          : hovered
                            ? colors.surfaceElevated
                            : colors.surface,
                        borderColor: colors.borderStrong,
                        opacity: busy && socialBusy !== 'google' ? 0.55 : 1,
                      },
                    ]}
                  >
                    {socialBusy === 'google' ? (
                      <ActivityIndicator size="small" color={colors.textPrimary} />
                    ) : (
                      <GoogleBrandMark size={18} />
                    )}
                    <Text
                      style={[
                        TYPOGRAPHY.bodyMedium,
                        { color: colors.textPrimary, fontWeight: '600' },
                      ]}
                    >
                      Continue with Google
                    </Text>
                  </Pressable>
                </View>

                <View style={styles.orRow}>
                  <View style={[styles.orLine, { backgroundColor: colors.border }]} />
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                    or continue with email
                  </Text>
                  <View style={[styles.orLine, { backgroundColor: colors.border }]} />
                </View>

                <SegmentedControl
                  options={[
                    { value: 'signin', label: 'Sign in' },
                    { value: 'signup', label: 'Create account' },
                  ]}
                  value={mode}
                  onChange={(value) => {
                    if (!busy) {
                      Keyboard.dismiss();
                      setMode(value);
                      setNotice('');
                      setPassword('');
                      setConfirmPassword('');
                      setAttemptedSubmit(false);
                    }
                  }}
                />
              </>
            )}

            <InputField
              label="Email"
              placeholder="you@example.com"
              value={email}
              onChangeText={(text) => {
                setEmail(text);
                if (notice) setNotice('');
              }}
              onBlur={() => setEmailTouched(true)}
              error={emailError}
              editable={!busy}
              autoComplete="email"
              textContentType="emailAddress"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType={recovering ? 'send' : 'next'}
              submitBehavior="submit"
              onSubmitEditing={recovering ? sendResetLink : () => passwordRef.current?.focus()}
            />

            {!recovering && (
              <View style={styles.passwordBlock}>
                <InputField
                  key={creating ? 'signup-password' : 'signin-password'}
                  ref={passwordRef}
                  label="Password"
                  placeholder={creating ? 'Create a strong password' : 'Password'}
                  editable={!busy}
                  secureTextEntry={!showPassword}
                  value={password}
                  onChangeText={(text) => {
                    setPassword(text);
                    if (notice) setNotice('');
                  }}
                  error={passwordError}
                  autoComplete={creating ? 'new-password' : 'current-password'}
                  textContentType={creating ? 'newPassword' : 'password'}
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
                      {showPassword ? (
                        <EyeOff size={18} color={colors.textTertiary} strokeWidth={2} />
                      ) : (
                        <Eye size={18} color={colors.textTertiary} strokeWidth={2} />
                      )}
                    </Pressable>
                  }
                />

                {creating && (password.length > 0 || attemptedSubmit) && (
                  <View
                    style={[
                      styles.strengthCard,
                      { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                    ]}
                  >
                    <View style={styles.strengthHeader}>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                        Password strength
                      </Text>
                      {passwordEval.label ? (
                        <Text
                          style={[
                            TYPOGRAPHY.caption,
                            { color: strengthColor, fontWeight: '600' },
                          ]}
                        >
                          {passwordEval.label}
                        </Text>
                      ) : null}
                    </View>

                    <View style={styles.strengthTrack} accessible={false}>
                      {([1, 2, 3, 4] as const).map((bar) => (
                        <View
                          key={bar}
                          style={[
                            styles.strengthSegment,
                            {
                              backgroundColor:
                                bar <= passwordEval.level ? strengthColor : colors.border,
                            },
                          ]}
                        />
                      ))}
                    </View>

                    <View style={styles.reqList}>
                      <PasswordRequirementRow
                        met={passwordEval.checks.minLength}
                        label={`At least ${MIN_PASSWORD_LENGTH} characters`}
                      />
                      <PasswordRequirementRow
                        met={passwordEval.checks.hasUpper && passwordEval.checks.hasLower}
                        label="Uppercase & lowercase letters"
                      />
                      <PasswordRequirementRow
                        met={passwordEval.checks.hasNumber}
                        label="At least one number"
                      />
                      <PasswordRequirementRow
                        met={passwordEval.checks.hasSymbol}
                        label="Special character"
                        optional
                      />
                    </View>
                  </View>
                )}
              </View>
            )}

            {!recovering && creating && (
              <View style={styles.confirmBlock}>
                <InputField
                  ref={confirmPasswordRef}
                  label="Confirm password"
                  placeholder="Re-enter your password"
                  editable={!busy}
                  secureTextEntry={!showPassword}
                  value={confirmPassword}
                  onChangeText={(text) => {
                    setConfirmPassword(text);
                    if (notice) setNotice('');
                  }}
                  error={confirmMismatch ? 'Passwords do not match.' : null}
                  autoComplete="new-password"
                  textContentType="newPassword"
                  onSubmitEditing={submit}
                  returnKeyType="go"
                />
                {confirmMatched ? (
                  <View style={styles.matchRow}>
                    <Check size={13} color={colors.income} strokeWidth={2.6} />
                    <Text style={[TYPOGRAPHY.caption, { color: colors.income }]}>
                      Passwords match
                    </Text>
                  </View>
                ) : null}

                {showReferralField ? (
                  <View style={{ marginTop: 6 }}>
                    <InputField
                      label="Referral code (optional)"
                      placeholder="e.g. POCH-A1B2C3"
                      editable={!busy}
                      autoCapitalize="characters"
                      autoCorrect={false}
                      value={referralCode}
                      onChangeText={(text) => setReferralCode(normalizeReferralCode(text))}
                      returnKeyType="done"
                    />
                  </View>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => setShowReferralField(true)}
                    style={{ paddingVertical: 4, alignSelf: 'flex-start' }}
                  >
                    <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>
                      Have a friend’s referral code?
                    </Text>
                  </Pressable>
                )}
              </View>
            )}

            {!!activeNotice && (
              <Text
                accessibilityLiveRegion="polite"
                style={[
                  TYPOGRAPHY.callout,
                  { color: activeConfirm ? colors.accent : colors.expense },
                ]}
              >
                {activeNotice}
              </Text>
            )}

            <Button
              title={recovering ? 'Send reset link' : creating ? 'Create account' : 'Sign in'}
              loading={busy}
              onPress={recovering ? sendResetLink : submit}
              fullWidth
              size="lg"
            />

            {!creating && !recovering && confirmationEmail && email.trim() === confirmationEmail && (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={resendConfirmation}
                style={styles.authLink}
              >
                <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.accent }]}>
                  Resend confirmation email
                </Text>
              </Pressable>
            )}

            {!creating && (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => toggleRecovery(!recovering)}
                style={styles.authLink}
              >
                <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.accent }]}>
                  {recovering ? 'Back to sign in' : 'Forgot password?'}
                </Text>
              </Pressable>
            )}
          </>
        )}
      </View>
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
  passwordBlock: { gap: 8 },
  confirmBlock: { gap: 6 },
  strengthCard: {
    borderRadius: RADII.sm,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.sm + 2,
    gap: 8,
  },
  strengthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  strengthTrack: {
    flexDirection: 'row',
    gap: 5,
  },
  strengthSegment: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  reqList: {
    gap: 5,
    marginTop: 2,
  },
  reqRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  matchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginLeft: 2,
  },
  authLink: { minHeight: 44, alignSelf: 'center', justifyContent: 'center' },
  socialGroup: {
    gap: 10,
  },
  socialBtn: {
    height: 48,
    borderRadius: RADII.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: SPACING.md,
  },
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginVertical: 2,
  },
  orLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
});
