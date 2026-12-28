import { openScreen } from '@/utils/openScreen';
import { SelectionLabel } from '@/components/ui/SelectionLabel';
import React, { useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/Typography';
import { ContactLink } from '@/components/ContactLink';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, type Href } from 'expo-router';
import Constants from 'expo-constants';
import {
  AlertTriangle,
  Bell,
  Check,
  ChevronRight,
  Download,
  EyeOff,
  FileText,
  HelpCircle,
  Monitor,
  Moon,
  RotateCcw,
  Shield,
  Star,
  Sun,
  Trash2,
  UserX,
  Wallet,
} from 'lucide-react-native';
import { ACCENT_PRESETS, RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import { clearVoiceHistoryForWipe, useVoicePreferences } from '@/voice/preferences';
import { changeInbox } from '@/capture/inbox';
import { androidCapture, iosCapture } from '@/capture/native';
import { useFinanceStore } from '@/store/useFinanceStore';
import type { AccentPreset, AppearanceMode } from '@/types/domain';
import { BrandLogo } from '@/components/BrandLogo';
import { AccentSwitch, AppDialog, Button, HeroCard, getHeroCardPreset } from '@/components/ui';
import { haptics } from '@/utils/haptics';

const APPEARANCE_OPTIONS: { value: AppearanceMode; label: string; icon: typeof Sun }[] = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
];

const ACCENT_KEYS: AccentPreset[] = ['jade', 'slate', 'bronze', 'graphite'];

export default function AppSettingsScreen() {
  const { colors, isDark } = useTheme();
  const dangerRed = colors.expense;
  const dangerSoft = colors.expenseSoft;
  const desktopContentStyle = useDesktopContentStyle(860);
  const router = useRouter();
  const settings = useFinanceStore((s) => s.settings);
  const { scope: captureScope } = useVoicePreferences();
  const syncStatus = useFinanceStore((s) => s.syncStatus);
  const updateSettings = useFinanceStore((s) => s.updateSettings);
  const wipeAllData = useFinanceStore((s) => s.wipeAllData);
  const resetCloudAndLocalData = useFinanceStore((s) => s.resetCloudAndLocalData);
  const deleteAccountPermanently = useFinanceStore((s) => s.deleteAccountPermanently);

  type DangerAction = 'reset_cloud' | 'wipe_local' | 'delete_account';
  const [dangerAction, setDangerAction] = useState<DangerAction | null>(null);
  const [wipeStep, setWipeStep] = useState<0 | 1 | 2>(0);
  const [wipeConfirmInput, setWipeConfirmInput] = useState('');
  const [wiping, setWiping] = useState(false);
  const [dangerError, setDangerError] = useState<string | null>(null);

  const isSignedIn = Boolean(syncStatus.isConfigured && syncStatus.userEmail);
  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  const openDangerFlow = (action: DangerAction) => {
    haptics.warning();
    setDangerError(null);
    setDangerAction(action);
    setWipeConfirmInput('');
    setWipeStep(1);
  };

  const closeDangerFlow = () => {
    if (wiping) return;
    setWipeStep(0);
    setDangerAction(null);
    setWipeConfirmInput('');
    setDangerError(null);
  };

  const confirmWord = dangerAction === 'reset_cloud' ? 'RESET' : 'DELETE';

  const handleAppearance = async (mode: AppearanceMode) => {
    haptics.selection();
    await updateSettings({ appearanceMode: mode });
  };

  const handleAccent = async (preset: AccentPreset) => {
    haptics.selection();
    await updateSettings({ accentPreset: preset });
  };

  const handleConfirmDangerAction = async () => {
    if (!dangerAction || wipeConfirmInput.trim().toUpperCase() !== confirmWord) return;
    setWiping(true);
    setDangerError(null);
    try {
      if (captureScope) {
        androidCapture?.clearCapture?.();
        await iosCapture?.configure(captureScope, false);
        await changeInbox(captureScope, () => ({ enabled: false, skipDuplicates: true, items: [], wallets: {}, walletHistory: [], dollarCurrencies: {} }));
      }
      if (dangerAction === 'reset_cloud') {
        const res = await resetCloudAndLocalData();
        if (!res.ok) {
          haptics.error();
          setDangerError(res.error ?? 'Could not reset cloud data. Please try again.');
          return;
        }
        await clearVoiceHistoryForWipe();
      } else if (dangerAction === 'delete_account') {
        const res = await deleteAccountPermanently();
        if (!res.ok) {
          haptics.error();
          setDangerError(res.error ?? 'Could not delete your account. Please try again.');
          return;
        }
        await clearVoiceHistoryForWipe();
      } else {
        await clearVoiceHistoryForWipe();
        await wipeAllData();
      }
      haptics.warning();
      setWipeStep(0);
      setDangerAction(null);
      setWipeConfirmInput('');
      if (router.canDismiss()) router.dismissAll();
      router.replace('/onboarding' as never);
    } finally {
      setWiping(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ResponsiveHeader title="App Settings" backFallback="/(tabs)" hideBackOnDesktop maxWidth={860} />

      <ScrollView
        contentContainerStyle={[styles.content, desktopContentStyle]}
        showsVerticalScrollIndicator={false}
      >
        {/* Appearance */}
        <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
          Appearance
        </Text>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.modeGrid}>
            {APPEARANCE_OPTIONS.map((opt) => {
              const selected = settings.appearanceMode === opt.value;
              const IconComp = opt.icon;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => handleAppearance(opt.value)}
                  accessibilityRole="button"
                  style={[
                    styles.modeTile,
                    {
                      backgroundColor: selected ? colors.accentSoft : colors.surfaceSubtle,
                      borderColor: selected ? colors.accent : colors.border,
                    },
                  ]}
                >
                  <IconComp
                    size={20}
                    color={selected ? colors.accent : colors.textSecondary}
                    strokeWidth={1.85}
                  />
                  <SelectionLabel
                    selected={selected}
                    style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '500' }]}
                    selectedStyle={{ color: colors.accent, fontWeight: '600' }}
                  >
                    {opt.label}
                  </SelectionLabel>
                </Pressable>
              );
            })}
          </View>

          <View style={[styles.divider, { backgroundColor: colors.hairline, marginVertical: SPACING.md }]} />

          <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, marginBottom: SPACING.sm }]}>
            Accent Tone
          </Text>
          <View style={styles.accentRow}>
            {ACCENT_KEYS.map((key) => {
              const def = ACCENT_PRESETS[key];
              const swatch = isDark ? def.dark : def.light;
              const selected = settings.accentPreset === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => handleAccent(key)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Accent ${def.label}`}
                  style={({ pressed }) => [
                    styles.accentItem,
                    pressed && { opacity: 0.78 },
                  ]}
                >
                  <View
                    style={[
                      styles.accentRing,
                      {
                        borderColor: selected ? swatch : 'transparent',
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.accentSwatch,
                        {
                          backgroundColor: swatch,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      {selected ? (
                        <Check
                          size={18}
                          color={isDark ? def.darkOnAccent : def.lightOnAccent}
                          strokeWidth={2.6}
                        />
                      ) : null}
                    </View>
                  </View>
                  <Text
                    style={[
                      TYPOGRAPHY.caption,
                      {
                        color: selected ? colors.textPrimary : colors.textSecondary,
                        fontWeight: selected ? '600' : '500',
                      },
                    ]}
                  >
                    {def.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={[styles.divider, { backgroundColor: colors.hairline, marginVertical: SPACING.md }]} />

          <Pressable
            onPress={() => {
              haptics.selection();
              router.push('/settings/card-design' as Href);
            }}
            accessibilityRole="button"
            accessibilityLabel="Overview Card finish"
            style={({ pressed }) => [styles.cardDesignRow, pressed && { opacity: 0.72 }]}
          >
            <HeroCard
              cardStyle={settings.heroCardStyle ?? 'blank'}
              padding="none"
              compact
              style={styles.cardDesignThumb}
            >
              <View style={styles.cardDesignThumbInner} />
            </HeroCard>
            <View style={styles.rowCopy}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                Overview Card
              </Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                {getHeroCardPreset(settings.heroCardStyle).name} (12 finishes)
              </Text>
            </View>
            <ChevronRight size={18} color={colors.textTertiary} />
          </Pressable>
        </View>

        {/* Preferences & Security */}
        <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
          Preferences & Security
        </Text>
        <View style={[styles.groupCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.row}>
            <View style={[styles.iconBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <EyeOff size={18} color={colors.textPrimary} strokeWidth={1.85} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                Hide Balances by Default
              </Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                Mask monetary totals across screens until revealed
              </Text>
            </View>
            <AccentSwitch
              value={settings.hideBalances}
              onValueChange={(val) => {
                haptics.selection();
                updateSettings({ hideBalances: val });
              }}
              accessibilityLabel="Hide Balances by Default"
            />
          </View>

          <View style={[styles.rowDivider, { backgroundColor: colors.hairline }]} />

          <View style={styles.row}>
            <View style={[styles.iconBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <Wallet size={18} color={colors.textPrimary} strokeWidth={1.85} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                Include Shared Balances in Net Worth
              </Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                Count open Shared & Splits balances in your Net Worth total
              </Text>
            </View>
            <AccentSwitch
              value={Boolean(settings.includeIousInNetWorth)}
              onValueChange={(val) => {
                haptics.selection();
                updateSettings({ includeIousInNetWorth: val });
              }}
              accessibilityLabel="Include Shared Balances in Net Worth"
            />
          </View>

          <View style={[styles.rowDivider, { backgroundColor: colors.hairline }]} />

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              haptics.selection();
              openScreen('/settings/notifications' as never);
            }}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}
          >
            <View style={[styles.iconBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <Bell size={18} color={colors.textPrimary} strokeWidth={1.85} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>Notifications</Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                Bill reminders and budget alerts
              </Text>
            </View>
            <ChevronRight size={18} color={colors.textTertiary} />
          </Pressable>

          <View style={[styles.rowDivider, { backgroundColor: colors.hairline }]} />

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              haptics.selection();
              openScreen('/settings/security' as never);
            }}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}
          >
            <View style={[styles.iconBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <Shield size={18} color={colors.textPrimary} strokeWidth={1.85} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>Security</Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                App lock PIN and Face ID / biometrics
              </Text>
            </View>
            <ChevronRight size={18} color={colors.textTertiary} />
          </Pressable>

          <View style={[styles.rowDivider, { backgroundColor: colors.hairline }]} />

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              haptics.selection();
              openScreen('/settings/backup' as never);
            }}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}
          >
            <View style={[styles.iconBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <Download size={18} color={colors.textPrimary} strokeWidth={1.85} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>Backup & Export</Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                Export CSV / JSON backups and restore data
              </Text>
            </View>
            <ChevronRight size={18} color={colors.textTertiary} />
          </Pressable>
        </View>

        {/* Legal & Support */}
        <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
          Information
        </Text>
        <View style={[styles.groupCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              haptics.selection();
              openScreen('/settings/terms' as never);
            }}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}
          >
            <View style={[styles.iconBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <FileText size={18} color={colors.textPrimary} strokeWidth={1.85} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>Terms & Conditions</Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                App usage terms, Voice, Smart Capture, AI & Cloud Sync
              </Text>
            </View>
            <ChevronRight size={18} color={colors.textTertiary} />
          </Pressable>

          <View style={[styles.rowDivider, { backgroundColor: colors.hairline }]} />

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              haptics.selection();
              openScreen('/settings/privacy' as never);
            }}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}
          >
            <View style={[styles.iconBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <FileText size={18} color={colors.textPrimary} strokeWidth={1.85} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>Privacy Policy</Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                Local-first data ownership & zero tracking
              </Text>
            </View>
            <ChevronRight size={18} color={colors.textTertiary} />
          </Pressable>

          <View style={[styles.rowDivider, { backgroundColor: colors.hairline }]} />

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              haptics.selection();
              openScreen('/settings/review' as never);
            }}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}
          >
            <View style={[styles.iconBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <Star size={18} color={colors.textPrimary} strokeWidth={1.85} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>Rate & Review</Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                Share feedback, ideas, or upload a screenshot
              </Text>
            </View>
            <ChevronRight size={18} color={colors.textTertiary} />
          </Pressable>

          <View style={[styles.rowDivider, { backgroundColor: colors.hairline }]} />

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              haptics.selection();
              openScreen('/settings/help' as never);
            }}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}
          >
            <View style={[styles.iconBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <HelpCircle size={18} color={colors.textPrimary} strokeWidth={1.85} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>Help & About</Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                Support, feedback, accounting guide & build details
              </Text>
            </View>
            <ChevronRight size={18} color={colors.textTertiary} />
          </Pressable>
        </View>

        {/* Danger Zone */}
        <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: dangerRed }]}>
          Danger Zone
        </Text>
        <View style={[styles.groupCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {isSignedIn ? (
            <>
              <Pressable
                accessibilityRole="button"
                onPress={() => openDangerFlow('reset_cloud')}
                style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}
              >
                <View style={[styles.iconBox, { backgroundColor: dangerSoft, borderColor: 'transparent' }]}>
                  <RotateCcw size={18} color={dangerRed} strokeWidth={1.9} />
                </View>
                <View style={styles.rowCopy}>
                  <Text style={[TYPOGRAPHY.bodyMedium, { color: dangerRed }]}>
                    Reset Data
                  </Text>
                  <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                    Erase all cloud & local financial data to start fresh while keeping your login
                  </Text>
                </View>
                <ChevronRight size={18} color={colors.textTertiary} />
              </Pressable>
              <View style={[styles.rowDivider, { backgroundColor: colors.hairline }]} />
              <Pressable
                accessibilityRole="button"
                onPress={() => openDangerFlow('delete_account')}
                style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}
              >
                <View style={[styles.iconBox, { backgroundColor: dangerSoft, borderColor: 'transparent' }]}>
                  <UserX size={18} color={dangerRed} strokeWidth={1.9} />
                </View>
                <View style={styles.rowCopy}>
                  <Text style={[TYPOGRAPHY.bodyMedium, { color: dangerRed }]}>
                    Delete Account
                  </Text>
                  <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                    Permanently delete your login ({syncStatus.userEmail}) and all cloud & local data
                  </Text>
                </View>
                <ChevronRight size={18} color={colors.textTertiary} />
              </Pressable>
            </>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={() => openDangerFlow('wipe_local')}
              style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}
            >
              <View style={[styles.iconBox, { backgroundColor: dangerSoft, borderColor: 'transparent' }]}>
                <Trash2 size={18} color={dangerRed} strokeWidth={1.9} />
              </View>
              <View style={styles.rowCopy}>
                <Text style={[TYPOGRAPHY.bodyMedium, { color: dangerRed }]}>Clear Local Data</Text>
                <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                  Permanently erase all accounts, transactions, and settings on this device
                </Text>
              </View>
              <ChevronRight size={18} color={colors.textTertiary} />
            </Pressable>
          )}
        </View>

        {/* App Version Footer */}
        <View style={styles.footer}>
          {!isSignedIn && (
            <ContactLink address="privacy" subject="Pochette account deletion request" label="Request account deletion" />
          )}
          <BrandLogo size={28} />
          <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, marginTop: SPACING.xs }]}>
            Pochette Finance
          </Text>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, marginTop: 2, fontVariant: ['tabular-nums'] }]}>
            Version {appVersion} · {Platform.OS.toUpperCase()} · Offline-First
          </Text>
        </View>
      </ScrollView>

      {/* Danger Action Double-Confirmation Modal */}
      <AppDialog
        visible={wipeStep > 0 && dangerAction != null}
        onClose={closeDangerFlow}
        dismissible={!wiping}
        tone="danger"
        icon={
          wipeStep === 1 ? (
            <AlertTriangle size={22} color={colors.expense} strokeWidth={2.1} />
          ) : (
            <Trash2 size={22} color={colors.expense} strokeWidth={2.1} />
          )
        }
        title={
          wipeStep === 1
            ? dangerAction === 'reset_cloud'
              ? 'Reset All Cloud & Local Data?'
              : dangerAction === 'delete_account'
                ? 'Permanently Delete Account?'
                : 'Clear Local Data?'
            : 'Final Confirmation'
        }
        message={
          wipeStep === 1
            ? dangerAction === 'reset_cloud'
              ? 'Every account, transaction, budget, savings goal, recurring rule, vehicle, and exchange rate will be permanently deleted from the cloud and automatically cleared on all your signed-in devices. Your login will stay active so you can start fresh from the beginning.'
              : dangerAction === 'delete_account'
                ? `Your Pochette account (${syncStatus.userEmail}) and all financial records stored in the cloud and on this device will be permanently deleted. This cannot be undone.`
                : 'Every account, transaction, budget, savings goal, recurring rule, vehicle record, and exchange rate stored on this device will be permanently removed. This cannot be undone unless you have an exported backup.'
            : dangerAction === 'reset_cloud'
              ? 'Type RESET below to erase all cloud and local financial data across all devices and start fresh.'
              : dangerAction === 'delete_account'
                ? 'Type DELETE below to permanently delete your account and all cloud data.'
                : 'Type DELETE below to clear all local financial data from this device.'
        }
        footer={
          wipeStep === 1 ? (
            <View style={styles.modalActions}>
              <Button
                title="Cancel"
                variant="secondary"
                size="md"
                onPress={closeDangerFlow}
                style={styles.modalBtn}
              />
              <Button
                title="Continue"
                variant="danger"
                size="md"
                onPress={() => {
                  haptics.warning();
                  setWipeStep(2);
                }}
                style={styles.modalBtn}
              />
            </View>
          ) : (
            <View style={styles.modalActions}>
              <Button
                title="Cancel"
                variant="secondary"
                size="md"
                disabled={wiping}
                onPress={closeDangerFlow}
                style={styles.modalBtn}
              />
              <Button
                title={
                  dangerAction === 'reset_cloud'
                    ? 'Reset Everything'
                    : dangerAction === 'delete_account'
                      ? 'Delete Account'
                      : 'Clear Device'
                }
                variant="danger"
                size="md"
                loading={wiping}
                disabled={wipeConfirmInput.trim().toUpperCase() !== confirmWord}
                onPress={handleConfirmDangerAction}
                style={styles.modalBtn}
              />
            </View>
          )
        }
      >
        {dangerAction === 'delete_account' && !wiping && (
          <ContactLink address="privacy" subject="Pochette account deletion request" label="Get help with account deletion" />
        )}
        {wipeStep === 2 ? (
          <View style={{ gap: SPACING.xs }}>
            <TextInput
              value={wipeConfirmInput}
              onChangeText={setWipeConfirmInput}
              placeholder={`Type ${confirmWord}`}
              placeholderTextColor={colors.textTertiary}
              autoCapitalize="characters"
              editable={!wiping}
              style={[
                styles.confirmInput,
                {
                  color: colors.textPrimary,
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: colors.borderStrong,
                  marginTop: 0,
                },
              ]}
            />
            {dangerError ? (
              <View style={[styles.errorBox, { backgroundColor: dangerSoft }]}>
                <AlertTriangle size={15} color={dangerRed} />
                <Text style={[TYPOGRAPHY.caption, { color: dangerRed, flex: 1 }]}>
                  {dangerError}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </AppDialog>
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
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navSpacer: { width: 44 },
  content: {
    padding: SPACING.md,
    paddingBottom: 56,
  },
  sectionLabel: {
    marginTop: SPACING.md,
    marginBottom: SPACING.xs,
    marginLeft: SPACING.xxs,
  },
  card: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
  },
  groupCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  modeGrid: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  modeTile: {
    flex: 1,
    minHeight: 70,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  accentRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  accentItem: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  accentRing: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accentSwatch: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardDesignRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 4,
  },
  cardDesignThumb: {
    width: 58,
  },
  cardDesignThumbInner: {
    height: 36,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
    gap: SPACING.sm,
    minHeight: 62,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowCopy: {
    flex: 1,
    gap: 2,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 64,
  },
  footer: {
    alignItems: 'center',
    marginTop: SPACING.xxl,
    marginBottom: SPACING.lg,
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
  confirmInput: {
    marginTop: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    height: 48,
    fontSize: 15,
    fontWeight: '600',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: SPACING.sm,
    padding: SPACING.sm,
    borderRadius: RADII.md,
  },
  modalActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.lg,
  },
  modalBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
