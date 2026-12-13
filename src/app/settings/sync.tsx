import React, { useState } from 'react';
import {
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
} from 'lucide-react-native';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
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
  signOutSupabase,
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

  const settings = useFinanceStore((s) => s.settings);
  const syncStatus = useFinanceStore((s) => s.syncStatus);
  const updateSettings = useFinanceStore((s) => s.updateSettings);
  const triggerSync = useFinanceStore((s) => s.triggerSync);

  const configured = isSupabaseConfigured() || syncStatus.isConfigured;

  const userEmail = syncStatus.userEmail;
  const [authBusy, setAuthBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSignOut = async () => {
    setAuthBusy(true);
    try {
      const result = await signOutSupabase();
      if (!result.ok) {
        setFeedback({ ok: false, text: result.error || 'Unable to sign out.' });
        return;
      }
      // Signing out leaves the local records intact, including the ledger's ownership.
      await updateSettings({ cloudSyncEnabled: false, lastSyncedAt: null });
      haptics.selection();
      setFeedback({ ok: true, text: 'Signed out. Your local ledger remains safely stored on this device.' });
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
            showsVerticalScrollIndicator={isDesktop}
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
              onPress={() => router.push('/settings/backup' as never)}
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
                    Save on this device first. When enabled, sync after changes, on startup and on reconnect.
                  </Text>
                </View>
                <Switch
                  value={settings.cloudSyncEnabled}
                  disabled={syncStatus.isSyncing}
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
                  title="Sync Now"
                  onPress={handleSyncNow}
                  loading={syncStatus.isSyncing}
                  leftElement={<RefreshCw size={15} color={colors.onAccent} />}
                  style={styles.flexBtn}
                />
                <Button
                  title="Sign Out"
                  disabled={syncStatus.isSyncing}
                  variant="secondary"
                  onPress={handleSignOut}
                  loading={authBusy}
                  leftElement={<LogOut size={15} color={colors.textPrimary} />}
                  style={styles.flexBtn}
                />
              </View>
            </Card>
          </>
        ) : (
          <Welcome
            onSignedIn={async () => {
              await updateSettings({ cloudSyncEnabled: true });
              setFeedback({ ok: true, text: 'Signed in. Automatic sync is enabled.' });
              await triggerSync();
            }}
          />
        )}

        <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
          This device keeps one local ledger, even after sign-out. Only sync with your own account. Use App Lock to protect your local data.
        </Text>
          </KeyboardAwareScrollView>
        )}
      </CloudPullToRefresh>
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
});
