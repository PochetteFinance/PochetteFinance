import { openScreen } from '@/utils/openScreen';
import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import Animated, {
  Easing,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Text } from '@/components/Typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Cloud,
  CloudOff,
  LogOut,
  RefreshCw,
  RotateCcw,
} from 'lucide-react-native';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import { canSyncMembership, useMembershipAccess } from '@/membership/access';
import { useFinanceStore } from '@/store/useFinanceStore';
import {
  Badge,
  Button,
  Card,
  CloudPullToRefresh,
  Divider,
} from '@/components/ui';
import {
  isSupabaseConfigured,
} from '@/services/sync/supabaseClient';
import { resetCloudLedger } from '@/services/sync/syncEngine';
import { Welcome } from '@/components/Welcome';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { formatFullDate, formatTime } from '@/utils/date';
import { haptics } from '@/utils/haptics';

const SWITCH_WIDTH = 50;
const SWITCH_HEIGHT = 30;
const SWITCH_PADDING = 3;
const SWITCH_THUMB_SIZE = SWITCH_HEIGHT - SWITCH_PADDING * 2;
const SWITCH_TRAVEL = SWITCH_WIDTH - SWITCH_THUMB_SIZE - SWITCH_PADDING * 2;
const SWITCH_EASE = Easing.bezier(0.22, 1, 0.36, 1);

function AccentSwitch({
  value,
  disabled = false,
  onValueChange,
  accessibilityLabel,
}: {
  value: boolean;
  disabled?: boolean;
  onValueChange: (next: boolean) => void;
  accessibilityLabel: string;
}) {
  const { colors, reducedMotion } = useTheme();
  const progress = useSharedValue(value ? 1 : 0);
  const pressProgress = useSharedValue(0);
  const disabledOpacity = useSharedValue(disabled ? 0.55 : 1);

  useEffect(() => {
    const target = value ? 1 : 0;
    if (reducedMotion) {
      progress.set(target);
    } else {
      progress.set(withTiming(target, { duration: 220, easing: SWITCH_EASE }));
    }
  }, [value, reducedMotion, progress]);

  useEffect(() => {
    const target = disabled ? 0.55 : 1;
    if (reducedMotion) {
      disabledOpacity.set(target);
    } else {
      disabledOpacity.set(withTiming(target, { duration: 180, easing: Easing.out(Easing.cubic) }));
    }
  }, [disabled, reducedMotion, disabledOpacity]);

  const trackAnimStyle = useAnimatedStyle(() => ({
    opacity: disabledOpacity.value,
    transform: [{ scale: interpolate(pressProgress.value, [0, 1], [1, 0.965]) }],
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      [colors.borderStrong, colors.accent],
    ),
  }));

  const thumbAnimStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: progress.value * SWITCH_TRAVEL },
      { scale: interpolate(pressProgress.value, [0, 1], [1, 0.92]) },
    ],
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      ['#FFFFFF', colors.onAccent],
    ),
  }));

  return (
    <Pressable
      onPress={() => {
        if (disabled) return;
        const next = !value;
        // Start the UI-thread glide immediately before async storage/sync work begins
        if (reducedMotion) {
          progress.set(next ? 1 : 0);
        } else {
          progress.set(withTiming(next ? 1 : 0, { duration: 220, easing: SWITCH_EASE }));
        }
        onValueChange(next);
      }}
      onPressIn={() => {
        if (!disabled && !reducedMotion) {
          pressProgress.set(withTiming(1, { duration: 90, easing: Easing.out(Easing.cubic) }));
        }
      }}
      onPressOut={() => {
        if (!reducedMotion) {
          pressProgress.set(withTiming(0, { duration: 140, easing: Easing.out(Easing.cubic) }));
        }
      }}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled }}
      hitSlop={8}
    >
      <Animated.View style={[styles.accentSwitchTrack, trackAnimStyle]}>
        <Animated.View style={[styles.accentSwitchThumb, thumbAnimStyle]} />
      </Animated.View>
    </Pressable>
  );
}

export default function CloudSyncSettingsScreen() {
  const { colors, isDark } = useTheme();
  const dangerRed = isDark ? '#FF453A' : '#DC2626';
  const dangerSoft = isDark ? 'rgba(255, 69, 58, 0.16)' : 'rgba(220, 38, 38, 0.11)';
  const dangerBtnBg = isDark ? '#E53935' : '#DC2626';
  const { isDesktop } = useResponsive();
  const desktopContentStyle = useDesktopContentStyle(860);
  const router = useRouter();
  const { canSync } = useMembershipAccess();

  const settings = useFinanceStore((s) => s.settings);
  const syncStatus = useFinanceStore((s) => s.syncStatus);
  const updateSettings = useFinanceStore((s) => s.updateSettings);
  const triggerSync = useFinanceStore((s) => s.triggerSync);
  const signOutAccount = useFinanceStore((s) => s.signOutAccount);

  const configured = isSupabaseConfigured() || syncStatus.isConfigured;

  const userEmail = syncStatus.userEmail;
  const [authBusy, setAuthBusy] = useState(false);
  const [cloudWipeBusy, setCloudWipeBusy] = useState(false);
  const [cloudWipeSheetOpen, setCloudWipeSheetOpen] = useState(false);
  const [syncOnSignIn, setSyncOnSignIn] = useState(true);
  const [signOutSheetOpen, setSignOutSheetOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const deferredSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (deferredSyncTimerRef.current) {
        clearTimeout(deferredSyncTimerRef.current);
      }
    };
  }, []);

  const handleConfirmSignOut = async (keepOfflineCopy: boolean) => {
    setAuthBusy(true);
    try {
      const result = await signOutAccount({ keepOfflineCopy });
      if (!result.ok) {
        setFeedback({ ok: false, text: result.error || 'Unable to sign out.' });
        return;
      }
      // Signing out leaves the local records intact, including the ledger's ownership.
      await updateSettings({ cloudSyncEnabled: false, lastSyncedAt: null });
      setSignOutSheetOpen(false);
      haptics.selection();
      if (keepOfflineCopy) {
        setFeedback({
          ok: true,
          text: 'Signed out. Your offline data stays on this device and remains locked to this account.',
        });
      } else {
        if (router.canDismiss()) router.dismissAll();
        router.replace('/onboarding' as never);
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setFeedback(null);
    haptics.light();
    await triggerSync({ fullPull: true });
  };

  const handleDeleteCloudCopyOnly = async () => {
    setCloudWipeBusy(true);
    setFeedback(null);
    try {
      const res = await resetCloudLedger({ baseCurrency: settings.baseCurrency });
      if (!res.ok) {
        setFeedback({ ok: false, text: res.error || 'Could not remove cloud copy. Check your connection and try again.' });
        return;
      }
      await updateSettings({
        cloudSyncEnabled: false,
        lastSyncedAt: null,
        ...(res.ledgerEpoch != null ? { syncEpoch: res.ledgerEpoch } : {}),
      });
      setCloudWipeSheetOpen(false);
      haptics.success();
      setFeedback({
        ok: true,
        text: 'Cloud copy deleted. Automatic Sync is off, and your data on this device is intact.',
      });
    } finally {
      setCloudWipeBusy(false);
    }
  };

  const lastSyncedLabel = syncStatus.lastSyncedAt ?? settings.lastSyncedAt;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      {isDesktop ? (
        <ResponsiveHeader title="Cloud Sync" hideBackOnDesktop maxWidth={860} />
      ) : (
        <View style={[styles.navBar, { borderBottomColor: colors.hairline }]}>
          <Pressable onPress={() => safeGoBack('/settings')} accessibilityRole="button" style={styles.backBtn}>
            <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={1.9} />
          </Pressable>
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Cloud Sync</Text>
          <View style={styles.navSpacer} />
        </View>
      )}

      <CloudPullToRefresh>
        {({ scrollProps }) => (
          <KeyboardAwareScrollView
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            contentContainerStyle={[styles.content, desktopContentStyle]}
            showsVerticalScrollIndicator={false}
            {...scrollProps}
          >
        {/* Status Banner */}
        {feedback ? (
          <Card
            padding="sm"
            style={{ borderColor: feedback.ok ? colors.income : colors.expense }}
          >
            <View style={styles.bannerRow}>
              {feedback.ok ? (
                <CheckCircle2 size={16} color={colors.income} />
              ) : (
                <AlertTriangle size={16} color={colors.expense} />
              )}
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textPrimary, flex: 1 }]}>
                {feedback.text}
              </Text>
            </View>
          </Card>
        ) : null}

        {!configured ? (
          <Card style={styles.cardBody}>
            <View style={styles.headerLine}>
              <View style={[styles.iconBox, { backgroundColor: colors.surfaceSubtle }]}>
                <CloudOff size={20} color={colors.textSecondary} strokeWidth={1.9} />
              </View>
              <View style={styles.copyCol}>
                <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Saved on this device</Text>
                <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                  Cloud sign-in isn’t set up in this build. You can still export a backup of your data.
                </Text>
              </View>
            </View>

            <Button
              title="Backup & export"
              variant="secondary"
              onPress={() => openScreen('/settings/backup' as never)}
              fullWidth
            />
          </Card>
        ) : userEmail ? (
          <>
            <Card style={styles.cardBody}>
              <View style={styles.headerLine}>
                <View style={[styles.iconBox, { backgroundColor: colors.accentSoft }]}>
                  <Cloud size={20} color={colors.accent} strokeWidth={1.9} />
                </View>
                <View style={styles.copyCol}>
                  <View style={styles.titleRow}>
                    <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary, flexShrink: 1 }]} numberOfLines={1}>
                      {userEmail}
                    </Text>
                    <Badge
                      label={syncStatus.isSyncing ? 'Syncing...' : 'Connected'}
                      tone="accent"
                    />
                  </View>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    Pochette account
                  </Text>
                </View>
              </View>

              <Divider />

              <View style={styles.switchRow}>
                <View style={styles.copyCol}>
                  <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                    Automatic Sync
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    {canSync ? 'Save on this device first and sync across devices when enabled.' : 'Cloud sync is included in Plus and Pro.'}
                  </Text>
                </View>
                <AccentSwitch
                  value={canSync && settings.cloudSyncEnabled}
                  disabled={!canSync || syncStatus.isSyncing}
                  accessibilityLabel="Automatic Sync"
                  onValueChange={(val) => {
                    haptics.selection();
                    if (deferredSyncTimerRef.current) {
                      clearTimeout(deferredSyncTimerRef.current);
                      deferredSyncTimerRef.current = null;
                    }
                    // Defer store write + sync until the 220ms toggle glide finishes so the UI thread stays 60/120fps
                    deferredSyncTimerRef.current = setTimeout(() => {
                      deferredSyncTimerRef.current = null;
                      void updateSettings({ cloudSyncEnabled: val }).then(() => {
                        if (val) void triggerSync();
                      });
                    }, 230);
                  }}
                />
              </View>

              <View style={[styles.statsBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
                <View style={styles.statRow}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Pending changes</Text>
                  <Text style={[TYPOGRAPHY.amountSm, { color: colors.textPrimary }]}>
                    {syncStatus.pendingCount}
                  </Text>
                </View>
                <Divider />
                <View style={styles.statRow}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Last Synced</Text>
                  <Text style={[TYPOGRAPHY.amountSm, { color: colors.textPrimary }]}>
                    {lastSyncedLabel
                      ? `${formatFullDate(lastSyncedLabel)} · ${formatTime(lastSyncedLabel)}`
                      : 'Never'}
                  </Text>
                </View>
              </View>

              {syncStatus.lastError ? (
                <Text style={[TYPOGRAPHY.caption, { color: colors.expense }]}>
                  Last sync error: {syncStatus.lastError}
                </Text>
              ) : null}

              <View style={styles.btnRow}>
                <Button
                  title={canSync ? "Sync Now" : "View plans"}
                  onPress={canSync ? handleSyncNow : () => router.navigate('/settings/membership')}
                  loading={syncStatus.isSyncing}
                  leftElement={<RefreshCw size={15} color={colors.onAccent} />}
                  style={styles.flexBtn}
                />
                <Button
                  title="Sign Out"
                  disabled={syncStatus.isSyncing}
                  variant="secondary"
                  onPress={() => {
                    haptics.selection();
                    setSignOutSheetOpen(true);
                  }}
                  loading={authBusy}
                  leftElement={<LogOut size={15} color={colors.textPrimary} />}
                  style={styles.flexBtn}
                />
              </View>
            </Card>

            <Card style={styles.cardBody}>
              <View style={styles.headerLine}>
                <View style={[styles.iconBox, { backgroundColor: dangerSoft }]}>
                  <CloudOff size={19} color={dangerRed} strokeWidth={1.9} />
                </View>
                <View style={styles.copyCol}>
                  <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                    Delete Cloud Copy Only
                  </Text>
                  <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                    Erase your synced data from the cloud and turn off Automatic Sync while keeping everything on this device.
                  </Text>
                </View>
              </View>
              <Button
                title="Remove Cloud Data (Keep Local)"
                variant="secondary"
                disabled={syncStatus.isSyncing || cloudWipeBusy}
                loading={cloudWipeBusy}
                onPress={() => {
                  haptics.warning();
                  setCloudWipeSheetOpen(true);
                }}
                fullWidth
              />
            </Card>

            <Card style={styles.cardBody}>
              <View style={styles.headerLine}>
                <View style={[styles.iconBox, { backgroundColor: dangerSoft }]}>
                  <RotateCcw size={19} color={dangerRed} strokeWidth={1.9} />
                </View>
                <View style={styles.copyCol}>
                  <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                    Start Fresh or Delete Account
                  </Text>
                  <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                    Reset all cloud and local data across every device, or permanently delete your account.
                  </Text>
                </View>
              </View>
              <Button
                title="Manage Data Reset & Account Deletion"
                variant="secondary"
                onPress={() => openScreen('/settings' as never)}
                fullWidth
              />
            </Card>
          </>
        ) : (
          <>
            {canSync && (
              <Card style={styles.cardBody}>
                <View style={styles.switchRow}>
                  <View style={styles.copyCol}>
                    <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                      Sync across devices after sign-in
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      Turn off if you want to sign in without syncing your local data yet.
                    </Text>
                  </View>
                  <AccentSwitch
                    value={syncOnSignIn}
                    accessibilityLabel="Sync across devices after sign-in"
                    onValueChange={(val) => {
                      haptics.selection();
                      setSyncOnSignIn(val);
                    }}
                  />
                </View>
              </Card>
            )}
            <Welcome
              onSignedIn={async () => {
                const shouldSync = syncOnSignIn && canSyncMembership();
                await updateSettings({ cloudSyncEnabled: shouldSync });
                if (shouldSync) {
                  void triggerSync({ fullPull: true });
                }
                haptics.success();
                if (router.canDismiss()) router.dismissAll();
                router.replace('/(tabs)' as never);
              }}
            />
          </>
        )}

        <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
          Signing out clears this device by default so another account can never mix with your data. To start completely fresh across all devices, use Reset All Data in App Settings.
        </Text>
          </KeyboardAwareScrollView>
        )}
      </CloudPullToRefresh>

      {/* Delete Cloud Copy Only Modal */}
      <Modal
        visible={cloudWipeSheetOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!cloudWipeBusy) setCloudWipeSheetOpen(false);
        }}
      >
        <View style={[styles.modalScrim, { backgroundColor: colors.scrim }]}>
          <View style={[styles.modalCard, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
            <Text style={[TYPOGRAPHY.title2, { color: dangerRed }]}>Delete Cloud Copy?</Text>
            <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary, marginTop: SPACING.xs }]}>
              This erases all synced data from your cloud account and turns off Automatic Sync. Your local accounts, transactions, and settings on this device will stay completely untouched.
            </Text>
            <View style={[styles.btnRow, { marginTop: SPACING.md }]}>
              <Button
                title="Cancel"
                variant="secondary"
                disabled={cloudWipeBusy}
                onPress={() => setCloudWipeSheetOpen(false)}
                style={styles.flexBtn}
              />
              <Pressable
                accessibilityRole="button"
                disabled={cloudWipeBusy}
                onPress={() => void handleDeleteCloudCopyOnly()}
                style={({ pressed }) => [
                  styles.dangerConfirmBtn,
                  { backgroundColor: dangerBtnBg, opacity: cloudWipeBusy || pressed ? 0.72 : 1 },
                ]}
              >
                <Text style={[TYPOGRAPHY.callout, { color: '#FFFFFF', fontWeight: '600' }]}>
                  {cloudWipeBusy ? 'Deleting...' : 'Delete Cloud Copy'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Sign Out Options Modal */}
      <Modal
        visible={signOutSheetOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!authBusy) setSignOutSheetOpen(false);
        }}
      >
        <View style={[styles.modalScrim, { backgroundColor: colors.scrim }]}>
          <View style={[styles.modalCard, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
            <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary }]}>Sign Out</Text>
            <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary, marginTop: SPACING.xs }]}>
              Clearing this device removes local data after sign-out while keeping your cloud data safe. Keeping an offline copy locks it to {userEmail} so another account cannot merge with it.
            </Text>
            <View style={styles.modalCol}>
              <Button
                title="Sign Out & Clear This Device"
                variant="danger"
                loading={authBusy}
                onPress={() => void handleConfirmSignOut(false)}
                fullWidth
              />
              <Button
                title="Sign Out & Keep Offline Copy"
                variant="secondary"
                disabled={authBusy}
                onPress={() => void handleConfirmSignOut(true)}
                fullWidth
              />
              <Button
                title="Cancel"
                variant="ghost"
                disabled={authBusy}
                onPress={() => setSignOutSheetOpen(false)}
                fullWidth
              />
            </View>
          </View>
        </View>
      </Modal>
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
  content: { padding: SPACING.md, paddingBottom: 56, gap: SPACING.md },
  bannerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardBody: { gap: SPACING.md },
  headerLine: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyCol: { flex: 1, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  statsBox: {
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingHorizontal: SPACING.sm,
  },
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  btnRow: { flexDirection: 'row', gap: SPACING.xs },
  flexBtn: { flex: 1 },
  dangerConfirmBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  modalScrim: {
    flex: 1,
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  modalCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.lg,
  },
  modalCol: {
    gap: SPACING.xs,
    marginTop: SPACING.lg,
  },
  accentSwitchTrack: {
    width: SWITCH_WIDTH,
    height: SWITCH_HEIGHT,
    borderRadius: SWITCH_HEIGHT / 2,
    padding: SWITCH_PADDING,
    justifyContent: 'center',
  },
  accentSwitchThumb: {
    width: SWITCH_THUMB_SIZE,
    height: SWITCH_THUMB_SIZE,
    borderRadius: SWITCH_THUMB_SIZE / 2,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.22,
    shadowRadius: 2,
    elevation: 2,
  },
});
