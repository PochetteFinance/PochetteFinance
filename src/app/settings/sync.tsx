import { openScreen } from '@/utils/openScreen';
import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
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
import { Welcome } from '@/components/Welcome';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { formatFullDate, formatTime } from '@/utils/date';
import { haptics } from '@/utils/haptics';

export default function CloudSyncSettingsScreen() {
  const { colors } = useTheme();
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
  const [syncOnSignIn, setSyncOnSignIn] = useState(true);
  const [signOutSheetOpen, setSignOutSheetOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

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
          text: 'Signed out. Your offline ledger stays on this device and remains locked to this account.',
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
                  Cloud sign-in isn’t set up in this build. You can still export a backup of your ledger.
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
                <Switch
                  value={canSync && settings.cloudSyncEnabled}
                  disabled={!canSync || syncStatus.isSyncing}
                  onValueChange={async (val) => {
                    haptics.selection();
                    await updateSettings({ cloudSyncEnabled: val });
                    if (val) await triggerSync();
                  }}
                  trackColor={{ false: colors.borderStrong, true: colors.accent }}
                  thumbColor="#FFFFFF"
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
                <View style={[styles.iconBox, { backgroundColor: colors.expenseSoft }]}>
                  <RotateCcw size={19} color={colors.expense} strokeWidth={1.9} />
                </View>
                <View style={styles.copyCol}>
                  <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                    Start Fresh or Delete Account
                  </Text>
                  <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                    Reset all cloud and local data across every device, clear this device only, or permanently delete your account.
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
                      Turn off if you want to sign in without syncing your local ledger yet.
                    </Text>
                  </View>
                  <Switch
                    value={syncOnSignIn}
                    onValueChange={(val) => {
                      haptics.selection();
                      setSyncOnSignIn(val);
                    }}
                    trackColor={{ false: colors.borderStrong, true: colors.accent }}
                    thumbColor="#FFFFFF"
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
});
