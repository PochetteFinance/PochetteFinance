import React, { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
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
  ShieldCheck,
} from 'lucide-react-native';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { useFinanceStore } from '@/store/useFinanceStore';
import {
  Badge,
  Button,
  Card,
  Divider,
  InputField,
  SegmentedControl,
} from '@/components/ui';
import {
  getSupabaseUser,
  isSupabaseConfigured,
  signInWithSupabase,
  signOutSupabase,
  signUpWithSupabase,
} from '@/services/sync/supabaseClient';
import { formatFullDate, formatTime } from '@/utils/date';
import { haptics } from '@/utils/haptics';

export default function CloudSyncSettingsScreen() {
  const { colors } = useTheme();
  const router = useRouter();

  const settings = useFinanceStore((s) => s.settings);
  const syncStatus = useFinanceStore((s) => s.syncStatus);
  const updateSettings = useFinanceStore((s) => s.updateSettings);
  const triggerSync = useFinanceStore((s) => s.triggerSync);

  const configured = isSupabaseConfigured() || syncStatus.isConfigured;

  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [userEmail, setUserEmail] = useState<string | null>(syncStatus.userEmail);
  const [authBusy, setAuthBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!configured) return;
    getSupabaseUser().then((user) => {
      setUserEmail(user?.email ?? syncStatus.userEmail ?? null);
    });
  }, [configured, syncStatus.userEmail]);

  const handleAuthSubmit = async () => {
    if (!email.trim() || password.length < 6) {
      setFeedback({ ok: false, text: 'Enter a valid email and password (at least 6 characters).' });
      return;
    }
    setAuthBusy(true);
    setFeedback(null);
    try {
      const result =
        authMode === 'signin'
          ? await signInWithSupabase(email, password)
          : await signUpWithSupabase(email, password);

      if (!result.ok) {
        haptics.error();
        setFeedback({ ok: false, text: result.error ?? 'Authentication failed.' });
        return;
      }

      haptics.success();
      if (result.needsEmailConfirmation) {
        setFeedback({
          ok: true,
          text: 'Account created! Please confirm your email address, then sign in to begin syncing.',
        });
      } else {
        setUserEmail(result.email ?? email.trim());
        await updateSettings({ cloudSyncEnabled: true });
        setPassword('');
        setFeedback({ ok: true, text: 'Signed in. You can now sync your encrypted ledger across devices.' });
        await triggerSync();
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    try {
      await signOutSupabase();
      await updateSettings({ cloudSyncEnabled: false });
      setUserEmail(null);
      haptics.selection();
      setFeedback({ ok: true, text: 'Signed out. Your local ledger remains safely stored on this device.' });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setFeedback(null);
    haptics.light();
    await triggerSync();
  };

  const lastSyncedLabel = syncStatus.lastSyncedAt ?? settings.lastSyncedAt;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={[styles.navBar, { borderBottomColor: colors.hairline }]}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={1.9} />
        </Pressable>
        <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Cloud Sync</Text>
        <View style={styles.navSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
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
                <View style={styles.titleRow}>
                  <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                    Offline-Only Mode
                  </Text>
                  <Badge label="Not Configured" tone="neutral" />
                </View>
                <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, marginTop: 2 }]}>
                  This build does not have Supabase environment variables configured. Mizan works 100% offline with local SQLite storage and encrypted JSON backups.
                </Text>
              </View>
            </View>

            <View style={[styles.codeBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                To enable optional cloud sync, configure:{'\n'}
                • EXPO_PUBLIC_SUPABASE_URL{'\n'}
                • EXPO_PUBLIC_SUPABASE_ANON_KEY
              </Text>
            </View>

            <Button
              title="Open Backup & Export Instead"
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
                    <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]} numberOfLines={1}>
                      {userEmail}
                    </Text>
                    <Badge
                      label={syncStatus.isSyncing ? 'Syncing...' : 'Connected'}
                      tone="accent"
                    />
                  </View>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    Supabase Cloud Sync · Row-Level Security Active
                  </Text>
                </View>
              </View>

              <Divider />

              <View style={styles.switchRow}>
                <View style={styles.copyCol}>
                  <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                    Automatic Background Sync
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    Queue edits offline and push automatically on reconnect
                  </Text>
                </View>
                <Switch
                  value={settings.cloudSyncEnabled}
                  onValueChange={(val) => {
                    haptics.selection();
                    updateSettings({ cloudSyncEnabled: val });
                  }}
                  trackColor={{ false: colors.surfaceSubtle, true: colors.accent }}
                  thumbColor="#FFFFFF"
                />
              </View>

              <View style={[styles.statsBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
                <View style={styles.statRow}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Pending Outbox Items</Text>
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
          <Card style={styles.cardBody}>
            <View style={styles.headerLine}>
              <View style={[styles.iconBox, { backgroundColor: colors.accentSoft }]}>
                <Cloud size={20} color={colors.accent} strokeWidth={1.9} />
              </View>
              <View style={styles.copyCol}>
                <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                  Optional Cloud Sync
                </Text>
                <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                  Sign in or create an account to synchronize across devices. Completely optional.
                </Text>
              </View>
            </View>

            <SegmentedControl
              options={[
                { value: 'signin', label: 'Sign In' },
                { value: 'signup', label: 'Create Account' },
              ]}
              value={authMode}
              onChange={setAuthMode}
              size="sm"
            />

            <InputField
              label="Email"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              placeholder="you@example.com"
            />

            <InputField
              label="Password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder="Minimum 6 characters"
            />

            <Button
              title={authMode === 'signin' ? 'Sign In & Sync' : 'Create Account'}
              onPress={handleAuthSubmit}
              loading={authBusy}
              fullWidth
            />
          </Card>
        )}

        {/* Conflict & Privacy Policy Card */}
        <Card style={styles.cardBody}>
          <View style={styles.infoTitle}>
            <ShieldCheck size={17} color={colors.accent} />
            <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
              Sync Conflict Policy & Isolation
            </Text>
          </View>
          <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, lineHeight: 20 }]}>
            • Local-First Outbox: Edits are saved to local SQLite immediately and synced incrementally when online.
            {'\n'}• Deterministic Conflict Resolution: Records compare monotonically increasing `version` numbers and `updatedAt` timestamps so newer edits win consistently without duplicating transactions.
            {'\n'}• Deletion Tombstones: Deleted items propagate cleanly across devices via `deletedAt` tombstones.
            {'\n'}• Strict User Isolation: Database tables enforce PostgreSQL Row-Level Security (`auth.uid() = user_id`).
          </Text>
        </Card>
      </ScrollView>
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
  codeBox: {
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.sm,
  },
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
  infoTitle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
