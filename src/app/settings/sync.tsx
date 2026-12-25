import { openScreen } from '@/utils/openScreen';
import React, { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/Typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Cloud,
  CloudOff,
  Download,
  Gift,
  LogOut,
  RefreshCw,
  RotateCcw,
} from 'lucide-react-native';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import { isCloudSyncAllowedForUser, useMembershipAccess } from '@/membership/access';
import { useFinanceStore } from '@/store/useFinanceStore';
import {
  AccentSwitch,
  AppDialog,
  Badge,
  Button,
  Card,
  CloudPullToRefresh,
  Divider,
} from '@/components/ui';
import {
  getSupabaseUser,
  isSupabaseConfigured,
  signOutSupabase,
} from '@/services/sync/supabaseClient';
import {
  checkRemoteUserHasLedgerData,
  resetCloudLedger,
} from '@/services/sync/syncEngine';
import {
  inspectSignInConflict,
  type SignInConflict,
} from '@/services/sync/sessionIsolation';
import { Welcome } from '@/components/Welcome';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { formatFullDate, formatTime } from '@/utils/date';
import { haptics } from '@/utils/haptics';

export default function CloudSyncSettingsScreen() {
  const { colors } = useTheme();
  const dangerRed = colors.expense;
  const dangerSoft = colors.expenseSoft;
  const desktopContentStyle = useDesktopContentStyle(860);
  const router = useRouter();
  const { canAccessCloudSync: canSync } = useMembershipAccess();

  const settings = useFinanceStore((s) => s.settings);
  const syncStatus = useFinanceStore((s) => s.syncStatus);
  const updateSettings = useFinanceStore((s) => s.updateSettings);
  const triggerSync = useFinanceStore((s) => s.triggerSync);
  const signOutAccount = useFinanceStore((s) => s.signOutAccount);

  const configured = isSupabaseConfigured() || syncStatus.isConfigured;

  const userEmail = syncStatus.userEmail;
  const [authBusy, setAuthBusy] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [cloudWipeBusy, setCloudWipeBusy] = useState(false);
  const [cloudWipeSheetOpen, setCloudWipeSheetOpen] = useState(false);
  const [syncOnSignIn, setSyncOnSignIn] = useState(true);
  const [signOutSheetOpen, setSignOutSheetOpen] = useState(false);
  const [pendingSignIn, setPendingSignIn] = useState<{
    userId: string;
    userEmail: string | null;
    shouldSync: boolean;
    conflict: Exclude<SignInConflict, { kind: 'none' }>;
  } | null>(null);
  const [conflictBusy, setConflictBusy] = useState(false);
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

  const handleSyncAndSignOut = async (keepOfflineCopy: boolean) => {
    setAuthBusy(true);
    try {
      await triggerSync({ fullPull: false });
      const err = useFinanceStore.getState().syncStatus.lastError;
      if (err) {
        setFeedback({ ok: false, text: `Could not sync pending changes before sign-out: ${err}` });
        setSignOutSheetOpen(false);
        return;
      }
      await handleConfirmSignOut(keepOfflineCopy);
    } finally {
      setAuthBusy(false);
    }
  };

  const finishSignInNavigation = async () => {
    haptics.success();
    if (Platform.OS === 'ios') {
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    if (router.canDismiss()) {
      router.dismissTo('/(tabs)' as never);
    } else {
      router.replace('/(tabs)' as never);
    }
  };

  const handleResolveSignInConflict = async (
    action: 'sync_offline' | 'discard_and_pull' | 'clear_and_continue' | 'merge' | 'use_cloud' | 'export_and_cancel' | 'cancel',
  ) => {
    if (!pendingSignIn || conflictBusy) return;
    setConflictBusy(true);
    try {
      const { userId, userEmail, shouldSync } = pendingSignIn;

      if (action === 'cancel' || action === 'export_and_cancel') {
        await signOutSupabase().catch(() => {});
        useFinanceStore.setState((s) => ({
          syncStatus: { ...s.syncStatus, userEmail: null },
        }));
        setPendingSignIn(null);
        haptics.selection();
        if (action === 'export_and_cancel') {
          openScreen('/settings/backup' as never);
        }
        return;
      }

      if (action === 'sync_offline') {
        await updateSettings({ cloudSyncEnabled: true });
        await triggerSync({ fullPull: true });
        setPendingSignIn(null);
        await finishSignInNavigation();
        return;
      }

      if (action === 'discard_and_pull' || action === 'clear_and_continue') {
        await useFinanceStore.getState().prepareForAccountSignIn({
          userId,
          userEmail,
          wasSignedOut: true,
          enableCloudSync: shouldSync,
          preserveOnboarding: true,
          forceWipeLocal: true,
        });
        if (shouldSync) {
          await triggerSync({ fullPull: true });
        }
        setPendingSignIn(null);
        await finishSignInNavigation();
        return;
      }

      if (action === 'merge' || action === 'use_cloud') {
        await updateSettings({ cloudSyncEnabled: shouldSync });
        if (shouldSync) {
          await triggerSync({
            fullPull: true,
            guestConflictResolution: action === 'merge' ? 'merge' : 'use_cloud',
          });
        }
        setPendingSignIn(null);
        await finishSignInNavigation();
      }
    } finally {
      setConflictBusy(false);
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
      <ResponsiveHeader title="Cloud Sync" backFallback="/settings" hideBackOnDesktop maxWidth={860} />

      <CloudPullToRefresh>
        {({ scrollProps }) => (
          <KeyboardAwareScrollView
            keyboardShouldPersistTaps="handled"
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
                  Cloud sign-in isn’t set up in this build. You can still export a backup anytime.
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
        ) : userEmail && !signingIn ? (
          <>
            <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
              Account & Sync
            </Text>
            <Card padding="none">
              <View style={styles.cardSection}>
                <View style={styles.accountRow}>
                  <View style={[styles.iconBox, { backgroundColor: colors.accentSoft }]}>
                    <Cloud size={20} color={colors.accent} strokeWidth={1.9} />
                  </View>
                  <View style={styles.copyCol}>
                    <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]} numberOfLines={1}>
                      {userEmail}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      Pochette account
                    </Text>
                  </View>
                  <Badge
                    label={syncStatus.isSyncing ? 'Syncing…' : canSync ? 'Connected' : 'Paused'}
                    tone={canSync ? 'accent' : 'neutral'}
                  />
                </View>
              </View>

              <Divider inset={68} />

              <View style={styles.listRow}>
                <View style={styles.copyCol}>
                  <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                    Automatic Sync
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    {canSync
                      ? 'Syncs changes across your devices'
                      : 'Included with Plus and Pro'}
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

              <Divider inset={SPACING.md} />

              <View style={styles.statRow}>
                <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>Last synced</Text>
                <Text style={[TYPOGRAPHY.callout, styles.tabular, { color: colors.textPrimary }]}>
                  {lastSyncedLabel
                    ? `${formatFullDate(lastSyncedLabel)} · ${formatTime(lastSyncedLabel)}`
                    : 'Never'}
                </Text>
              </View>

              <Divider inset={SPACING.md} />

              <View style={styles.statRow}>
                <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>Pending changes</Text>
                <Text
                  style={[
                    TYPOGRAPHY.callout,
                    styles.tabular,
                    { color: syncStatus.pendingCount > 0 ? colors.warning : colors.textPrimary },
                  ]}
                >
                  {syncStatus.pendingCount}
                </Text>
              </View>

              {syncStatus.lastError ? (
                <View style={[styles.errorBanner, { backgroundColor: dangerSoft }]}>
                  <AlertTriangle size={14} color={dangerRed} />
                  <Text style={[TYPOGRAPHY.caption, { color: dangerRed, flex: 1 }]}>
                    {syncStatus.lastError}
                  </Text>
                </View>
              ) : null}

              <View style={styles.actionFooter}>
                <Button
                  title={canSync ? 'Sync Now' : 'View plans'}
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

            <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
              Data
            </Text>
            <Card padding="none">
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  haptics.selection();
                  openScreen('/settings/referrals' as never);
                }}
                style={({ pressed }) => [
                  styles.navRow,
                  pressed && { backgroundColor: colors.surfacePressed },
                ]}
              >
                <View style={[styles.rowIconBox, { backgroundColor: colors.accentSoft }]}>
                  <Gift size={18} color={colors.accent} strokeWidth={1.9} />
                </View>
                <View style={styles.copyCol}>
                  <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                    Invite friends
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    Give 14 days of Plus, get 14 days when they set up a wallet
                  </Text>
                </View>
                <ChevronRight size={18} color={colors.textTertiary} />
              </Pressable>

              <Divider inset={64} />

              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  haptics.selection();
                  openScreen('/settings/backup' as never);
                }}
                style={({ pressed }) => [
                  styles.navRow,
                  pressed && { backgroundColor: colors.surfacePressed },
                ]}
              >
                <View style={[styles.rowIconBox, { backgroundColor: colors.surfaceSubtle }]}>
                  <Download size={18} color={colors.textPrimary} strokeWidth={1.9} />
                </View>
                <View style={styles.copyCol}>
                  <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                    Backup & export
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    Save or restore a local copy
                  </Text>
                </View>
                <ChevronRight size={18} color={colors.textTertiary} />
              </Pressable>

              <Divider inset={64} />

              <Pressable
                accessibilityRole="button"
                disabled={syncStatus.isSyncing || cloudWipeBusy}
                onPress={() => {
                  haptics.warning();
                  setCloudWipeSheetOpen(true);
                }}
                style={({ pressed }) => [
                  styles.navRow,
                  (syncStatus.isSyncing || cloudWipeBusy) && { opacity: 0.45 },
                  pressed && { backgroundColor: colors.surfacePressed },
                ]}
              >
                <View style={[styles.rowIconBox, { backgroundColor: dangerSoft }]}>
                  <CloudOff size={18} color={dangerRed} strokeWidth={1.9} />
                </View>
                <View style={styles.copyCol}>
                  <Text style={[TYPOGRAPHY.bodyMedium, { color: dangerRed }]}>
                    Delete cloud copy
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    Keep all data on this device
                  </Text>
                </View>
                <ChevronRight size={18} color={colors.textTertiary} />
              </Pressable>

              <Divider inset={64} />

              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  haptics.selection();
                  openScreen('/settings' as never);
                }}
                style={({ pressed }) => [
                  styles.navRow,
                  pressed && { backgroundColor: colors.surfacePressed },
                ]}
              >
                <View style={[styles.rowIconBox, { backgroundColor: dangerSoft }]}>
                  <RotateCcw size={18} color={dangerRed} strokeWidth={1.9} />
                </View>
                <View style={styles.copyCol}>
                  <Text style={[TYPOGRAPHY.bodyMedium, { color: dangerRed }]}>
                    Reset or delete account
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    Manage in App Settings
                  </Text>
                </View>
                <ChevronRight size={18} color={colors.textTertiary} />
              </Pressable>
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
                      Turn off if you want to sign in without syncing local data yet.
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
              onBusyChange={setSigningIn}
              onSignedIn={async () => {
                Keyboard.dismiss();
                const shouldSync = syncOnSignIn && isCloudSyncAllowedForUser();
                const nextUser = await getSupabaseUser().catch(() => null);
                const finance = useFinanceStore.getState();

                if (nextUser?.id) {
                  const activeAccCount = finance.accounts.filter((a) => !a.deletedAt).length;
                  const activeTxCount = finance.transactions.filter((t) => !t.deletedAt).length;
                  const isGuestWithData =
                    !finance.settings.syncOwnerId && (activeAccCount > 0 || activeTxCount > 0);
                  const cloudHasData =
                    isGuestWithData && shouldSync
                      ? await checkRemoteUserHasLedgerData()
                      : false;

                  const conflict = inspectSignInConflict({
                    previousOwnerId: finance.settings.syncOwnerId,
                    nextUserId: nextUser.id,
                    wasSignedOut: true,
                    enableCloudSync: shouldSync,
                    localAccountCount: activeAccCount,
                    localTransactionCount: activeTxCount,
                    pendingOutboxCount: finance.syncStatus.pendingCount,
                    cloudHasUserData: cloudHasData,
                  });

                  if (conflict.kind !== 'none') {
                    setPendingSignIn({
                      userId: nextUser.id,
                      userEmail: nextUser.email ?? null,
                      shouldSync,
                      conflict,
                    });
                    return;
                  }

                  await finance.prepareForAccountSignIn({
                    userId: nextUser.id,
                    userEmail: nextUser.email,
                    wasSignedOut: true,
                    enableCloudSync: shouldSync,
                    preserveOnboarding: true,
                  });
                } else {
                  await updateSettings({ cloudSyncEnabled: shouldSync });
                }

                if (shouldSync) {
                  await triggerSync({ fullPull: true });
                }
                await finishSignInNavigation();
              }}
            />
          </>
        )}

        <Text style={[TYPOGRAPHY.caption, styles.footerNote, { color: colors.textTertiary }]}>
          Data is always saved locally first so Pochette works offline.
        </Text>
          </KeyboardAwareScrollView>
        )}
      </CloudPullToRefresh>

      {/* Delete Cloud Copy Only Modal */}
      <AppDialog
        visible={cloudWipeSheetOpen}
        onClose={() => setCloudWipeSheetOpen(false)}
        dismissible={!cloudWipeBusy}
        tone="danger"
        icon={<CloudOff size={22} color={colors.expense} strokeWidth={2.1} />}
        title="Delete Cloud Copy?"
        message="This erases all synced data from your cloud account and turns off Automatic Sync. Your local accounts, transactions, and settings on this device will stay completely untouched."
        footer={
          <View style={styles.btnRow}>
            <Button
              title="Cancel"
              variant="secondary"
              size="md"
              disabled={cloudWipeBusy}
              onPress={() => setCloudWipeSheetOpen(false)}
              style={styles.flexBtn}
            />
            <Button
              title="Delete Cloud Copy"
              variant="danger"
              size="md"
              loading={cloudWipeBusy}
              onPress={() => void handleDeleteCloudCopyOnly()}
              style={styles.flexBtn}
            />
          </View>
        }
      />

      {/* Sign Out Options Modal */}
      <AppDialog
        visible={signOutSheetOpen}
        onClose={() => setSignOutSheetOpen(false)}
        dismissible={!authBusy}
        icon={<LogOut size={22} color={colors.accent} strokeWidth={2.1} />}
        title="Sign Out"
        message={
          syncStatus.pendingCount > 0 && canSync
            ? `You have ${syncStatus.pendingCount} unsynced change${syncStatus.pendingCount === 1 ? '' : 's'} on this device. Sync before signing out so nothing is lost.`
            : 'Choose whether to clear local data or keep an offline copy on this device.'
        }
        footer={
          <View style={styles.modalCol}>
            {syncStatus.pendingCount > 0 && canSync ? (
              <Button
                title="Sync Pending Changes & Sign Out"
                loading={authBusy}
                onPress={() => void handleSyncAndSignOut(false)}
                fullWidth
              />
            ) : null}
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
        }
      />

      {/* Contextual Sign-In Data Safety Dialog (only shown when local data is at risk) */}
      <AppDialog
        visible={pendingSignIn !== null}
        onClose={() => {
          if (!conflictBusy) void handleResolveSignInConflict('cancel');
        }}
        dismissible={!conflictBusy}
        tone={pendingSignIn?.conflict.kind === 'different_account_local_data' ? 'danger' : 'default'}
        icon={<AlertTriangle size={22} color={colors.warning} strokeWidth={2.1} />}
        title={
          pendingSignIn?.conflict.kind === 'unsynced_same_account'
            ? 'Unsynced Offline Changes'
            : pendingSignIn?.conflict.kind === 'guest_and_cloud_conflict'
              ? 'Local & Cloud Data Found'
              : 'Offline Data From Previous Account'
        }
        message={
          pendingSignIn?.conflict.kind === 'unsynced_same_account'
            ? `You have ${pendingSignIn.conflict.pendingCount} unsynced offline change${pendingSignIn.conflict.pendingCount === 1 ? '' : 's'} on this device. Would you like to sync them to your cloud account or discard them and reload from cloud?`
            : pendingSignIn?.conflict.kind === 'guest_and_cloud_conflict'
              ? `This device has ${pendingSignIn.conflict.accountCount} local account(s) and ${pendingSignIn.conflict.transactionCount} transaction(s), and your cloud account already has saved data. Choose how to proceed.`
              : pendingSignIn?.conflict.kind === 'different_account_local_data'
                ? `This device holds ${pendingSignIn.conflict.accountCount} account(s) and ${pendingSignIn.conflict.transactionCount} transaction(s) from a previous account. Export a backup first if you want to keep it, or clear it to continue into ${pendingSignIn.userEmail ?? 'this account'}.`
                : ''
        }
        footer={
          pendingSignIn?.conflict.kind === 'unsynced_same_account' ? (
            <View style={styles.modalCol}>
              <Button
                title="Sync Offline Changes to Cloud"
                loading={conflictBusy}
                onPress={() => void handleResolveSignInConflict('sync_offline')}
                fullWidth
              />
              <Button
                title="Discard Offline & Reload Cloud"
                variant="danger"
                disabled={conflictBusy}
                onPress={() => void handleResolveSignInConflict('discard_and_pull')}
                fullWidth
              />
              <Button
                title="Export Backup First"
                variant="secondary"
                disabled={conflictBusy}
                onPress={() => void handleResolveSignInConflict('export_and_cancel')}
                fullWidth
              />
            </View>
          ) : pendingSignIn?.conflict.kind === 'guest_and_cloud_conflict' ? (
            <View style={styles.modalCol}>
              <Button
                title="Merge Local & Cloud Data"
                loading={conflictBusy}
                onPress={() => void handleResolveSignInConflict('merge')}
                fullWidth
              />
              <Button
                title="Use Cloud Data Only"
                variant="danger"
                disabled={conflictBusy}
                onPress={() => void handleResolveSignInConflict('use_cloud')}
                fullWidth
              />
              <Button
                title="Cancel & Export Local Data"
                variant="secondary"
                disabled={conflictBusy}
                onPress={() => void handleResolveSignInConflict('export_and_cancel')}
                fullWidth
              />
            </View>
          ) : (
            <View style={styles.modalCol}>
              <Button
                title="Export Backup First"
                variant="secondary"
                disabled={conflictBusy}
                onPress={() => void handleResolveSignInConflict('export_and_cancel')}
                fullWidth
              />
              <Button
                title="Clear Previous Data & Continue"
                variant="danger"
                loading={conflictBusy}
                onPress={() => void handleResolveSignInConflict('clear_and_continue')}
                fullWidth
              />
              <Button
                title="Cancel"
                variant="ghost"
                disabled={conflictBusy}
                onPress={() => void handleResolveSignInConflict('cancel')}
                fullWidth
              />
            </View>
          )
        }
      />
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
  content: { padding: SPACING.md, paddingBottom: 56, gap: SPACING.sm },
  sectionLabel: {
    marginTop: SPACING.sm,
    marginLeft: 4,
    textTransform: 'uppercase',
  },
  bannerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardBody: { gap: SPACING.md },
  cardSection: { padding: SPACING.md },
  headerLine: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm },
  accountRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowIconBox: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyCol: { flex: 1, minWidth: 0, gap: 2 },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 4,
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
  },
  tabular: { fontVariant: ['tabular-nums'] },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: SPACING.md,
    marginBottom: SPACING.xs,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.sm,
  },
  actionFooter: {
    flexDirection: 'row',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.md,
  },
  btnRow: { flexDirection: 'row', gap: SPACING.xs },
  flexBtn: { flex: 1 },
  footerNote: {
    textAlign: 'center',
    marginTop: SPACING.xs,
    paddingHorizontal: SPACING.sm,
  },
  modalCol: {
    gap: SPACING.xs,
  },
});
