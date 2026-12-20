import React, { useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Text } from '@/components/Typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Check,
  Clock,
  EyeOff,
  Fingerprint,
  KeyRound,
  Lock,
  ScanFace,
} from 'lucide-react-native';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import { AccentSwitch, Badge, BottomSheet, Button, Card, Divider, InputField } from '@/components/ui';
import {
  authenticateBiometrics,
  clearAppPin,
  getBiometricCapability,
  hasPinConfigured,
  setAppPin,
  verifyAppPin,
  type BiometricCapability,
} from '@/services/security/auth';
import { haptics } from '@/utils/haptics';

const TIMEOUT_OPTIONS = [
  { value: 0, label: 'Immediately' },
  { value: 30, label: 'After 30 seconds' },
  { value: 60, label: 'After 1 minute' },
  { value: 300, label: 'After 5 minutes' },
  { value: -1, label: 'Never' },
] as const;

type PinSheetMode = 'set' | 'change' | 'remove' | 'disable_lock' | null;

export default function SecuritySettingsScreen() {
  const { colors } = useTheme();
  const { isDesktop } = useResponsive();
  const desktopContentStyle = useDesktopContentStyle(860);
  const settings = useFinanceStore((s) => s.settings);
  const updateSettings = useFinanceStore((s) => s.updateSettings);

  const newPinRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const confirmPinRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [pinConfigured, setPinConfigured] = useState(false);
  const [bioCap, setBioCap] = useState<BiometricCapability>({
    supported: false,
    enrolled: false,
    label: 'Biometrics',
    types: [],
  });
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [pinMode, setPinMode] = useState<PinSheetMode>(null);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([hasPinConfigured(), getBiometricCapability()]).then(([hasPin, cap]) => {
      if (!active) return;
      setPinConfigured(hasPin);
      setBioCap(cap);
    });
    return () => {
      active = false;
    };
  }, []);

  const resetPinForm = () => {
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setPinError(null);
  };

  const openPinSheet = (mode: PinSheetMode) => {
    resetPinForm();
    setPinMode(mode);
  };

  const handleToggleAppLock = async (next: boolean) => {
    setStatusMessage(null);
    if (next) {
      if (!pinConfigured && !(settings.biometricsEnabled && bioCap.enrolled)) {
        openPinSheet('set');
        setStatusMessage('Set a 6-digit PIN first to enable App Lock safely.');
        return;
      }
      haptics.success();
      await updateSettings({ appLockEnabled: true });
    } else {
      if (pinConfigured) {
        openPinSheet('disable_lock');
        return;
      }
      if (settings.biometricsEnabled && bioCap.enrolled) {
        const res = await authenticateBiometrics('Disable App Lock for Pochette');
        if (!res.success) {
          if (res.error && res.error !== 'Cancelled') {
            setStatusMessage(res.error);
          }
          return;
        }
      }
      haptics.selection();
      await updateSettings({ appLockEnabled: false });
      setStatusMessage('App Lock disabled.');
    }
  };

  const handleToggleBiometrics = async (next: boolean) => {
    setStatusMessage(null);
    if (!next) {
      if (bioCap.enrolled) {
        const res = await authenticateBiometrics(`Disable ${bioCap.label} for Pochette`);
        if (!res.success) {
          if (res.error && res.error !== 'Cancelled') {
            setStatusMessage(res.error);
          }
          return;
        }
      }
      haptics.selection();
      const disableLockToo = !pinConfigured;
      await updateSettings({
        biometricsEnabled: false,
        ...(disableLockToo ? { appLockEnabled: false } : {}),
      });
      return;
    }

    if (!bioCap.supported) {
      setStatusMessage('Biometric hardware is unavailable on this device.');
      return;
    }
    if (!bioCap.enrolled) {
      setStatusMessage(`Enroll ${bioCap.label} in your device settings first.`);
      return;
    }

    const res = await authenticateBiometrics(`Enable ${bioCap.label} for Pochette`);
    if (res.success) {
      haptics.success();
      await updateSettings({ biometricsEnabled: true, appLockEnabled: true });
      setStatusMessage(`${bioCap.label} enabled for unlocking Pochette.`);
    } else if (res.error) {
      setStatusMessage(res.error);
    }
  };

  const handlePinSubmit = async () => {
    setPinError(null);
    setPinBusy(true);
    try {
      if (pinMode === 'disable_lock') {
        const ok = await verifyAppPin(currentPin);
        if (!ok) {
          setPinError('Current PIN is incorrect.');
          haptics.error();
          return;
        }
        await updateSettings({ appLockEnabled: false });
        haptics.success();
        setPinMode(null);
        setStatusMessage('App Lock disabled.');
        return;
      }

      if (pinMode === 'remove') {
        const ok = await verifyAppPin(currentPin);
        if (!ok) {
          setPinError('Current PIN is incorrect.');
          haptics.error();
          return;
        }
        await clearAppPin();
        setPinConfigured(false);
        if (!settings.biometricsEnabled) {
          await updateSettings({ appLockEnabled: false });
        }
        haptics.success();
        setPinMode(null);
        setStatusMessage('App PIN removed.');
        return;
      }

      if (pinMode === 'change') {
        const ok = await verifyAppPin(currentPin);
        if (!ok) {
          setPinError('Current PIN is incorrect.');
          haptics.error();
          return;
        }
      }

      if (!/^\d{6}$/.test(newPin)) {
        setPinError('PIN must be exactly 6 numeric digits.');
        haptics.error();
        return;
      }
      if (newPin !== confirmPin) {
        setPinError('Confirmation PIN does not match.');
        haptics.error();
        return;
      }

      await setAppPin(newPin);
      setPinConfigured(true);
      await updateSettings({ appLockEnabled: true });
      haptics.success();
      setPinMode(null);
      setStatusMessage(pinMode === 'change' ? 'App PIN updated.' : '6-digit PIN configured & App Lock enabled.');
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Unable to update PIN.');
    } finally {
      setPinBusy(false);
    }
  };

  const isFace = bioCap.label.toLowerCase().includes('face');

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      {isDesktop ? (
        <ResponsiveHeader title="Security & Privacy" hideBackOnDesktop maxWidth={860} />
      ) : (
        <View style={[styles.navBar, { borderBottomColor: colors.hairline }]}>
          <Pressable onPress={() => safeGoBack('/settings')} accessibilityRole="button" style={styles.backBtn}>
            <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={1.9} />
          </Pressable>
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Security & Privacy</Text>
          <View style={styles.navSpacer} />
        </View>
      )}

      <ScrollView
        contentContainerStyle={[styles.content, desktopContentStyle]}
        showsVerticalScrollIndicator={false}
      >
        {statusMessage ? (
          <Card style={[styles.banner, { borderColor: colors.accent }]} padding="sm">
            <Text style={[TYPOGRAPHY.subheadline, { color: colors.textPrimary }]}>{statusMessage}</Text>
          </Card>
        ) : null}

        <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
          App Lock
        </Text>
        <Card padding="none">
          <View style={styles.row}>
            <View style={[styles.iconBox, { backgroundColor: colors.surfaceSubtle }]}>
              <Lock size={18} color={colors.textPrimary} strokeWidth={1.85} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>Require Unlock</Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                Lock Pochette when returning from background
              </Text>
            </View>
            <AccentSwitch
              value={settings.appLockEnabled}
              onValueChange={handleToggleAppLock}
              optimistic={false}
              accessibilityLabel="Require Unlock"
            />
          </View>

          <Divider inset={64} />

          <View style={styles.row}>
            <View style={[styles.iconBox, { backgroundColor: colors.surfaceSubtle }]}>
              {isFace ? (
                <ScanFace size={18} color={colors.textPrimary} strokeWidth={1.85} />
              ) : (
                <Fingerprint size={18} color={colors.textPrimary} strokeWidth={1.85} />
              )}
            </View>
            <View style={styles.rowCopy}>
              <View style={styles.titleLine}>
                <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>{bioCap.label}</Text>
                <Badge
                  label={bioCap.enrolled ? 'Ready' : bioCap.supported ? 'Not Enrolled' : 'Unavailable'}
                  tone={bioCap.enrolled ? 'accent' : 'neutral'}
                />
              </View>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                {Platform.OS === 'web'
                  ? 'Supported on iOS and Android devices'
                  : bioCap.enrolled
                    ? `Unlock quickly with ${bioCap.label}`
                    : 'Set up biometrics in OS settings to enable'}
              </Text>
            </View>
            <AccentSwitch
              value={settings.biometricsEnabled}
              onValueChange={handleToggleBiometrics}
              disabled={!bioCap.enrolled}
              optimistic={false}
              accessibilityLabel={bioCap.label}
            />
          </View>

          <Divider inset={64} />

          <View style={styles.row}>
            <View style={[styles.iconBox, { backgroundColor: colors.surfaceSubtle }]}>
              <KeyRound size={18} color={colors.textPrimary} strokeWidth={1.85} />
            </View>
            <View style={styles.rowCopy}>
              <View style={styles.titleLine}>
                <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>6-Digit PIN</Text>
                <Badge label={pinConfigured ? 'Configured' : 'Not Set'} tone={pinConfigured ? 'income' : 'neutral'} />
              </View>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                Use your PIN to unlock Pochette
              </Text>
            </View>
          </View>

          <View style={styles.pinActions}>
            <Button
              title={pinConfigured ? 'Change PIN' : 'Set 6-Digit PIN'}
              variant="secondary"
              size="sm"
              onPress={() => openPinSheet(pinConfigured ? 'change' : 'set')}
              style={styles.flexBtn}
            />
            {pinConfigured ? (
              <Button
                title="Remove PIN"
                variant="danger"
                size="sm"
                onPress={() => openPinSheet('remove')}
                style={styles.flexBtn}
              />
            ) : null}
          </View>
        </Card>

        {/* Auto-lock Timeout */}
        <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
          Auto-Lock Timeout
        </Text>
        <Card padding="none">
          {TIMEOUT_OPTIONS.map((opt, idx) => {
            const active = settings.autoLockTimeoutSec === opt.value;
            return (
              <React.Fragment key={opt.value}>
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    updateSettings({ autoLockTimeoutSec: opt.value });
                  }}
                  style={({ pressed }) => [styles.timeoutRow, pressed && { backgroundColor: colors.surfacePressed }]}
                >
                  <View style={styles.timeoutLeft}>
                    <Clock size={16} color={active ? colors.accent : colors.textTertiary} strokeWidth={1.85} />
                    <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>{opt.label}</Text>
                  </View>
                  {active ? <Check size={18} color={colors.accent} strokeWidth={2.2} /> : null}
                </Pressable>
                {idx < TIMEOUT_OPTIONS.length - 1 && <Divider inset={48} />}
              </React.Fragment>
            );
          })}
        </Card>

        {/* Privacy Controls */}
        <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
          Display Privacy
        </Text>
        <Card padding="none">
          <View style={styles.row}>
            <View style={[styles.iconBox, { backgroundColor: colors.surfaceSubtle }]}>
              <EyeOff size={18} color={colors.textPrimary} strokeWidth={1.85} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>Hide Balances</Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                Replace balances with •••• in public spaces
              </Text>
            </View>
            <AccentSwitch
              value={settings.hideBalances}
              onValueChange={(val) => {
                haptics.selection();
                updateSettings({ hideBalances: val });
              }}
              accessibilityLabel="Hide Balances"
            />
          </View>
        </Card>

      </ScrollView>

      <BottomSheet
        visible={pinMode !== null}
        onClose={() => setPinMode(null)}
        title={
          pinMode === 'disable_lock'
            ? 'Disable App Lock'
            : pinMode === 'remove'
              ? 'Remove 6-Digit PIN'
              : pinMode === 'change'
                ? 'Change 6-Digit PIN'
                : 'Set 6-Digit PIN'
        }
        subtitle="Your App Lock PIN stays on this device."
        footer={
          <Button
            title={
              pinMode === 'disable_lock'
                ? 'Verify & Disable Lock'
                : pinMode === 'remove'
                  ? 'Verify & Remove PIN'
                  : pinMode === 'change'
                    ? 'Update PIN'
                    : 'Save PIN & Enable Lock'
            }
            variant={pinMode === 'remove' || pinMode === 'disable_lock' ? 'danger' : 'primary'}
            onPress={handlePinSubmit}
            loading={pinBusy}
            fullWidth
          />
        }
      >
        <View style={styles.sheetFields}>
          {(pinMode === 'change' || pinMode === 'remove' || pinMode === 'disable_lock') && (
            <InputField
              label="Current 6-Digit PIN"
              value={currentPin}
              onChangeText={(t) => setCurrentPin(t.replace(/\D/g, '').slice(0, 6))}
              keyboardType="number-pad"
              secureTextEntry
              maxLength={6}
              placeholder="••••••"
              returnKeyType={pinMode === 'change' ? 'next' : 'done'}
              submitBehavior={pinMode === 'change' ? 'submit' : 'blurAndSubmit'}
              onSubmitEditing={() => {
                if (pinMode === 'change') newPinRef.current?.focus();
              }}
              error={pinMode === 'remove' || pinMode === 'disable_lock' ? pinError : undefined}
            />
          )}

          {pinMode !== 'remove' && pinMode !== 'disable_lock' && (
            <>
              <InputField
                ref={newPinRef}
                label="New 6-Digit PIN"
                value={newPin}
                onChangeText={(t) => setNewPin(t.replace(/\D/g, '').slice(0, 6))}
                keyboardType="number-pad"
                secureTextEntry
                maxLength={6}
                placeholder="Enter 6 digits"
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => confirmPinRef.current?.focus()}
              />
              <InputField
                ref={confirmPinRef}
                label="Confirm New PIN"
                value={confirmPin}
                onChangeText={(t) => setConfirmPin(t.replace(/\D/g, '').slice(0, 6))}
                keyboardType="number-pad"
                secureTextEntry
                maxLength={6}
                placeholder="Re-enter 6 digits"
                returnKeyType="done"
                error={pinError}
              />
            </>
          )}

          {pinMode === 'remove' && pinError ? (
            <Text style={[TYPOGRAPHY.caption, { color: colors.expense }]}>{pinError}</Text>
          ) : null}
        </View>
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.sm,
    height: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  navSpacer: { width: 44 },
  content: { padding: SPACING.md, paddingBottom: 56 },
  banner: { marginBottom: SPACING.sm },
  sectionLabel: { marginTop: SPACING.md, marginBottom: SPACING.xs, marginLeft: SPACING.xxs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
    gap: SPACING.sm,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowCopy: { flex: 1, gap: 2 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  pinActions: {
    flexDirection: 'row',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.md,
  },
  flexBtn: { flex: 1 },
  timeoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
    minHeight: 50,
  },
  timeoutLeft: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  sheetFields: { gap: SPACING.md, paddingBottom: SPACING.sm },
});
