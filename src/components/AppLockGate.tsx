import * as SplashScreen from 'expo-splash-screen';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/Typography';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Delete, Fingerprint, Lock, ScanFace } from 'lucide-react-native';
import { BrandLogo } from '@/components/BrandLogo';
import { useTheme, SPACING, RADII, TYPOGRAPHY } from '@/theme';
import { useFinanceStore } from '@/store/useFinanceStore';
import {
  authenticateBiometrics,
  getBiometricCapability,
  hasPinConfigured,
  verifyAppPin,
  type BiometricCapability,
} from '@/services/security/auth';
import { haptics } from '@/utils/haptics';
import { VoiceAccess } from '@/voice/access';
import { useReceiptScanActive } from '@/receipt/session';

interface AppLockGateProps {
  children: React.ReactNode;
}

const PIN_LENGTH = 6;
const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['bio', '0', 'del'],
] as const;

export function AppLockGate({ children }: AppLockGateProps) {
  const { colors, reducedMotion } = useTheme();
  const isHydrated = useFinanceStore((s) => s.isHydrated);
  const appLockEnabled = useFinanceStore((s) => s.settings.appLockEnabled);
  const receiptScanActive = useReceiptScanActive();
  const biometricsEnabled = useFinanceStore((s) => s.settings.biometricsEnabled);
  const autoLockTimeoutSec = useFinanceStore((s) => s.settings.autoLockTimeoutSec);

  const [initialCheckDone, setInitialCheckDone] = useState(false);
  const [isForeground, setIsForeground] = useState(() =>
    AppState.currentState !== 'background' && AppState.currentState !== 'inactive',
  );
  const [lockVisible, setLockVisible] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [hasMountedApp, setHasMountedApp] = useState(false);
  const [voiceUnlocked, setVoiceUnlocked] = useState(false);
  const voiceUnlockedRef = useRef(false);
  const allowVoice = useCallback((allowed: boolean) => {
    voiceUnlockedRef.current = allowed;
    setVoiceUnlocked(allowed);
    if (allowed) setHasMountedApp(true);
  }, []);
  const [pinConfigured, setPinConfigured] = useState(false);
  const [biometricCap, setBiometricCap] = useState<BiometricCapability>({
    supported: false,
    enrolled: false,
    label: 'Biometrics',
    types: [],
  });
  const [pin, setPin] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  const backgroundedAtRef = useRef<number | null>(null);
  const appStateRef = useRef<string>(AppState.currentState ?? 'active');
  const didInitialLockCheckRef = useRef(false);
  const bioPromptInFlightRef = useRef(false);

  const shakeX = useSharedValue(0);

  const triggerShake = useCallback(() => {
    if (reducedMotion) return;
    shakeX.set(
      withSequence(
        withTiming(-10, { duration: 45 }),
        withTiming(10, { duration: 45 }),
        withTiming(-8, { duration: 45 }),
        withTiming(8, { duration: 45 }),
        withTiming(-4, { duration: 40 }),
        withTiming(0, { duration: 40 }),
      ),
    );
  }, [reducedMotion, shakeX]);

  const dotsAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
  }));

  const attemptBiometrics = useCallback(async () => {
    if (bioPromptInFlightRef.current) return;
    if (!biometricsEnabled || !biometricCap.enrolled) return;
    bioPromptInFlightRef.current = true;
    setErrorText(null);
    try {
      const res = await authenticateBiometrics('Unlock Pochette');
      if (res.success) {
        haptics.success();
        setPin('');
        setIsLocked(false);
        allowVoice(true);
      } else if (res.error && res.error !== 'Cancelled') {
        setErrorText(res.error);
      }
    } finally {
      bioPromptInFlightRef.current = false;
    }
  }, [allowVoice, biometricCap.enrolled, biometricsEnabled]);

  // Initial lock evaluation after store hydration.
  // Never locks a fresh user who has not enabled App Lock or configured a method.
  useEffect(() => {
    if (!isHydrated) return;
    let active = true;

    Promise.all([hasPinConfigured(), getBiometricCapability()]).then(([hasPin, bio]) => {
      if (!active) return;
      setPinConfigured(hasPin);
      setBiometricCap(bio);
      const isInitialCheck = !didInitialLockCheckRef.current;
      didInitialLockCheckRef.current = true;
      if (!appLockEnabled) {
        setIsLocked(false);
        setInitialCheckDone(true);
        allowVoice(true);
        return;
      }
      if (isInitialCheck) {
        allowVoice(false);
        setIsLocked(true);
      }
      setInitialCheckDone(true);
    }).catch(() => {
      if (!active) return;
      allowVoice(false);
      if (!didInitialLockCheckRef.current) {
        didInitialLockCheckRef.current = true;
        setIsLocked(appLockEnabled);
        setInitialCheckDone(true);
      }
    });

    return () => {
      active = false;
    };
  }, [allowVoice, isHydrated, appLockEnabled, biometricsEnabled]);

  // Listen to AppState transitions for auto-lock timeout
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      appStateRef.current = nextState;
      if (nextState !== 'active') {
        setIsForeground(false);
        if (appLockEnabled && backgroundedAtRef.current === null &&
            (!bioPromptInFlightRef.current || nextState === 'background')) {
          backgroundedAtRef.current = Date.now();
        }
        return;
      }

      const backgroundedAt = backgroundedAtRef.current;
      backgroundedAtRef.current = null;
      if (
        appLockEnabled && backgroundedAt !== null && autoLockTimeoutSec >= 0 &&
        Date.now() - backgroundedAt >= autoLockTimeoutSec * 1000
      ) {
        allowVoice(false);
        setPin('');
        setErrorText(null);
        setIsLocked(true);
      }
      setIsForeground(true);
    });

    return () => {
      subscription.remove();
    };
  }, [allowVoice, appLockEnabled, autoLockTimeoutSec]);

  // Auto-trigger biometrics once when lock screen appears
  useEffect(() => {
    if (isLocked && lockVisible && biometricsEnabled && biometricCap.enrolled) {
      const timer = setTimeout(() => {
        attemptBiometrics();
      }, 220);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [isLocked, lockVisible, biometricsEnabled, biometricCap.enrolled, attemptBiometrics]);

  const handleDigitPress = useCallback(
    async (digit: string) => {
      if (isVerifying) return;
      haptics.light();
      setErrorText(null);

      const next = (pin + digit).slice(0, PIN_LENGTH);
      setPin(next);

      if (next.length === PIN_LENGTH) {
        setIsVerifying(true);
        try {
          const valid = await verifyAppPin(next);
          if (valid) {
            haptics.success();
            setPin('');
            setIsLocked(false);
            allowVoice(true);
          } else {
            haptics.error();
            triggerShake();
            setErrorText('Incorrect PIN. Please try again.');
            setPin('');
          }
        } finally {
          setIsVerifying(false);
        }
      }
    },
    [allowVoice, isVerifying, pin, triggerShake],
  );

  const handleBackspace = useCallback(() => {
    if (isVerifying || pin.length === 0) return;
    haptics.selection();
    setPin((prev) => prev.slice(0, -1));
    setErrorText(null);
  }, [isVerifying, pin.length]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !isLocked || !pinConfigured || typeof window === 'undefined') {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (/^[0-9]$/.test(event.key)) {
        event.preventDefault();
        handleDigitPress(event.key).catch(() => {});
      } else if (event.key === 'Backspace') {
        event.preventDefault();
        handleBackspace();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isLocked, pinConfigured, handleDigitPress, handleBackspace]);

  const showBiometricButton = biometricsEnabled && biometricCap.enrolled;
  const isFaceId = biometricCap.label.toLowerCase().includes('face');
  const showApp = isHydrated && (!appLockEnabled || (initialCheckDone && isForeground && !isLocked));

  // On iOS, never unmount an already-mounted navigator when locking: a native
  // transparentModal (such as transaction/new) is presented in a separate UIKit
  // view controller, and tearing down RNSScreenStack underneath it can freeze UIKit.
  const keepAppMounted =
    showApp ||
    (isHydrated &&
      initialCheckDone &&
      (!isLocked || receiptScanActive || (Platform.OS === 'ios' && hasMountedApp)));

  const lockOverlayContent = (
    <View
      style={[
        StyleSheet.absoluteFill,
        styles.overlay,
        { backgroundColor: colors.background },
      ]}
      onLayout={() => {
        SplashScreen.hideAsync().catch(() => {}).finally(() => setLockVisible(true));
      }}
      accessibilityViewIsModal
    >
          <SafeAreaView style={styles.safeArea}>
            <View style={styles.topSection}>
              <View
                style={[
                  styles.logoContainer,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <BrandLogo size={38} />
              </View>
              <Text style={[TYPOGRAPHY.title1, { color: colors.textPrimary, marginTop: SPACING.md }]}>
                Pochette is Locked
              </Text>
              <Text
                style={[
                  TYPOGRAPHY.subheadline,
                  { color: colors.textSecondary, marginTop: SPACING.xxs, textAlign: 'center' },
                ]}
              >
                {pinConfigured
                  ? 'Enter your 6-digit PIN to continue'
                  : `Authenticate with ${biometricCap.label} to continue`}
              </Text>

              {pinConfigured && (
                <Animated.View style={[styles.dotsRow, dotsAnimatedStyle]}>
                  {Array.from({ length: PIN_LENGTH }).map((_, index) => {
                    const filled = index < pin.length;
                    return (
                      <View
                        key={index}
                        style={[
                          styles.dot,
                          {
                            borderColor: filled ? colors.accent : colors.borderStrong,
                            backgroundColor: filled ? colors.accent : 'transparent',
                          },
                        ]}
                      />
                    );
                  })}
                </Animated.View>
              )}

              <View style={styles.errorSlot}>
                {errorText ? (
                  <Text style={[TYPOGRAPHY.caption, { color: colors.expense, textAlign: 'center' }]}>
                    {errorText}
                  </Text>
                ) : null}
              </View>
            </View>

            <View style={styles.bottomSection}>
              {pinConfigured ? (
                <View style={styles.keypad}>
                  {KEYPAD_ROWS.map((row, rowIdx) => (
                    <View key={rowIdx} style={styles.keypadRow}>
                      {row.map((key) => {
                        if (key === 'bio') {
                          if (!showBiometricButton) {
                            return <View key={key} style={styles.keySpacer} />;
                          }
                          return (
                            <Pressable
                              key={key}
                              onPress={attemptBiometrics}
                              accessibilityRole="button"
                              accessibilityLabel={`Unlock with ${biometricCap.label}`}
                              style={({ pressed }) => [
                                styles.keyButton,
                                {
                                  backgroundColor: pressed ? colors.surfacePressed : colors.surface,
                                  borderColor: colors.border,
                                },
                              ]}
                            >
                              {isFaceId ? (
                                <ScanFace size={24} color={colors.accent} strokeWidth={1.8} />
                              ) : (
                                <Fingerprint size={24} color={colors.accent} strokeWidth={1.8} />
                              )}
                            </Pressable>
                          );
                        }

                        if (key === 'del') {
                          return (
                            <Pressable
                              key={key}
                              onPress={handleBackspace}
                              accessibilityRole="button"
                              accessibilityLabel="Delete digit"
                              style={({ pressed }) => [
                                styles.keyButton,
                                {
                                  backgroundColor: pressed ? colors.surfacePressed : 'transparent',
                                  borderColor: 'transparent',
                                },
                              ]}
                            >
                              <Delete size={22} color={colors.textSecondary} strokeWidth={1.8} />
                            </Pressable>
                          );
                        }

                        return (
                          <Pressable
                            key={key}
                            onPress={() => handleDigitPress(key)}
                            accessibilityRole="button"
                            accessibilityLabel={`Digit ${key}`}
                            style={({ pressed }) => [
                              styles.keyButton,
                              {
                                backgroundColor: pressed ? colors.surfacePressed : colors.surface,
                                borderColor: colors.border,
                              },
                            ]}
                          >
                            <Text style={[styles.keyDigit, { color: colors.textPrimary }]}>{key}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ))}
                </View>
              ) : showBiometricButton ? (
                <View style={styles.bioOnlyContainer}>
                  <Pressable
                    onPress={attemptBiometrics}
                    accessibilityRole="button"
                    accessibilityLabel={`Unlock with ${biometricCap.label}`}
                    style={({ pressed }) => [
                      styles.bioPrimaryBtn,
                      {
                        backgroundColor: pressed ? colors.surfacePressed : colors.accent,
                      },
                    ]}
                  >
                    {isFaceId ? (
                      <ScanFace size={20} color={colors.onAccent} strokeWidth={2} />
                    ) : (
                      <Lock size={20} color={colors.onAccent} strokeWidth={2} />
                    )}
                    <Text style={[TYPOGRAPHY.headline, { color: colors.onAccent }]}>
                      Unlock with {biometricCap.label}
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <Text style={{ color: colors.textSecondary }}>
                  Restore biometrics in your device settings to unlock Pochette.
                </Text>
              )}
            </View>
          </SafeAreaView>
        </View>
  );

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <VoiceAccess.Provider value={{
        unlocked: !appLockEnabled || (voiceUnlocked && isForeground && !isLocked),
        check: () => !useFinanceStore.getState().settings.appLockEnabled ||
          (appStateRef.current === 'active' && voiceUnlockedRef.current),
      }}>
        {keepAppMounted && (
          <View
            style={[
              styles.root,
              !showApp && (Platform.OS === 'ios' ? styles.hiddenContentIOS : styles.hiddenContent),
            ]}
            pointerEvents={showApp ? 'auto' : 'none'}
            importantForAccessibility={showApp ? 'auto' : 'no-hide-descendants'}
            accessibilityElementsHidden={!showApp}
          >
            {children}
          </View>
        )}
      </VoiceAccess.Provider>
      {isLocked &&
        (Platform.OS === 'ios' ? (
          <Modal
            visible
            transparent={false}
            animationType="none"
            presentationStyle="overFullScreen"
            statusBarTranslucent
          >
            {lockOverlayContent}
          </Modal>
        ) : (
          lockOverlayContent
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  hiddenContent: {
    display: 'none',
  },
  hiddenContentIOS: {
    opacity: 0,
  },
  root: {
    flex: 1,
  },
  overlay: {
    zIndex: 9999,
    elevation: 9999,
  },
  safeArea: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.xl,
  },
  topSection: {
    alignItems: 'center',
    marginTop: SPACING.xxl,
  },
  logoContainer: {
    width: 72,
    height: 72,
    borderRadius: RADII.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 16,
    marginTop: SPACING.xl,
  },
  dot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.5,
  },
  errorSlot: {
    minHeight: 22,
    marginTop: SPACING.md,
    justifyContent: 'center',
  },
  bottomSection: {
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  keypad: {
    width: '100%',
    maxWidth: 300,
    gap: 14,
  },
  keypadRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  keyButton: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keySpacer: {
    width: 76,
    height: 76,
  },
  keyDigit: {
    fontSize: 28,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  bioOnlyContainer: {
    width: '100%',
    maxWidth: 320,
    alignItems: 'center',
  },
  bioPrimaryBtn: {
    width: '100%',
    minHeight: 54,
    borderRadius: RADII.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: SPACING.lg,
  },
});
