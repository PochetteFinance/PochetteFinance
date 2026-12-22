import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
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
import {
  evaluatePassword,
  isValidEmail,
  MIN_PASSWORD_LENGTH,
} from '@/utils/passwordValidation';

interface WelcomeProps {
  onSignedIn: (email: string) => void | Promise<void>;
  onBusyChange?: (busy: boolean) => void;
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
        if (normalizedRef) {
          await claimReferralCodeOnServer(normalizedRef).catch(() => {});
        }
        Keyboard.dismiss();
        if (Platform.OS === 'ios') {
          await new Promise((resolve) => setTimeout(resolve, 60));
        }
        haptics.success();
        await onSignedIn(result.email ?? email.trim());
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
});
