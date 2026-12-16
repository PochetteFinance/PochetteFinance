import { openScreen } from '@/utils/openScreen';
import { SelectionLabel } from '@/components/ui/SelectionLabel';
import React, { useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/Typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, type Href } from 'expo-router';
import Constants from 'expo-constants';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronRight,
  Mic,
  EyeOff,
  FileText,
  HelpCircle,
  Monitor,
  Moon,
  RotateCcw,
  Sun,
  Trash2,
  UserX,
} from 'lucide-react-native';
import { ACCENT_PRESETS, RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import { clearVoiceHistoryForWipe, useVoicePreferences } from '@/voice/preferences';
import { changeInbox, useCaptureInbox } from '@/capture/inbox';
import { androidCapture, iosCapture } from '@/capture/native';
import { useFinanceStore } from '@/store/useFinanceStore';
import type { AccentPreset, AppearanceMode } from '@/types/domain';
import { BrandLogo } from '@/components/BrandLogo';
import { Card, HeroCard, getHeroCardPreset } from '@/components/ui';
import { haptics } from '@/utils/haptics';

const APPEARANCE_OPTIONS: { value: AppearanceMode; label: string; icon: typeof Sun }[] = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
];

const ACCENT_KEYS: AccentPreset[] = ['jade', 'slate', 'bronze', 'graphite'];

export default function AppSettingsScreen() {
  const { colors, isDark } = useTheme();
  const { isDesktop } = useResponsive();
  const desktopContentStyle = useDesktopContentStyle(860);
  const router = useRouter();
  const settings = useFinanceStore((s) => s.settings);
  const { scope: captureScope } = useVoicePreferences();
  const captureCount = useCaptureInbox(state => {
    const inbox = captureScope ? state[captureScope] : undefined;
    return inbox?.enabled ? inbox.items.filter(item => item.status === 'pending').length : 0;
  });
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
      {isDesktop ? (
        <ResponsiveHeader title="App Settings" hideBackOnDesktop maxWidth={860} />
      ) : (
        <View style={[styles.navBar, { borderBottomColor: colors.hairline }]}>
          <Pressable
            onPress={() => safeGoBack('/(tabs)')}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={styles.backBtn}
          >
            <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={1.9} />
          </Pressable>
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>App Settings</Text>
          <View style={styles.navSpacer} />
        </View>
      )}

      <ScrollView
        contentContainerStyle={[styles.content, desktopContentStyle]}
        showsVerticalScrollIndicator={isDesktop}
      >
        <Card style={{ marginBottom: SPACING.lg }}>
          <Pressable accessibilityRole="button" onPress={() => openScreen('/settings/membership')} style={styles.cardDesignRow}>
            <BrandLogo size={32} />
            <View style={styles.rowCopy}>
              <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Membership</Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Free, Plus, and Pro</Text>
            </View>
            <ChevronRight size={18} color={colors.textTertiary} />
          </Pressable>
        </Card>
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
                  accessibilityRole="button"
                  accessibilityLabel={`Accent ${def.label}`}
                  style={[
                    styles.accentChip,
                    {
                      backgroundColor: colors.surfaceSubtle,
                      borderColor: selected ? swatch : colors.border,
                    },
                  ]}
                >
                  <View style={[styles.accentSwatch, { backgroundColor: swatch }]}>
                    {selected && <Check size={12} color={isDark ? def.darkOnAccent : def.lightOnAccent} strokeWidth={2.5} />}
                  </View>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary }]}>{def.label}</Text>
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
                {getHeroCardPreset(settings.heroCardStyle).name} · 12 finishes
              </Text>
            </View>
            <ChevronRight size={18} color={colors.textTertiary} />
          </Pressable>
        </View>

        {/* Privacy & Mode */}
        <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
          Preferences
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
            <Switch
              value={settings.hideBalances}
              onValueChange={(val) => {
                haptics.selection();
                updateSettings({ hideBalances: val });
              }}
              trackColor={{ false: colors.borderStrong, true: colors.accent }}
              thumbColor="#FFFFFF"
            />
          </View>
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
              openScreen('/settings/help' as never);
            }}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}
          >
            <View style={[styles.iconBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <HelpCircle size={18} color={colors.textPrimary} strokeWidth={1.85} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>Help & Accounting Guide</Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                Transfers, FX rates, budgets & build details
              </Text>
            </View>
            <ChevronRight size={18} color={colors.textTertiary} />
          </Pressable>
        </View>

        <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
          Assistant
        </Text>
        <View style={[styles.groupCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Pressable accessibilityRole="button" onPress={() => openScreen('/settings/voice')}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}>
            <View style={[styles.iconBox, { backgroundColor: colors.accentSoft, borderColor: colors.border }]}>
              <Mic size={18} color={colors.accent} strokeWidth={1.85} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>Pochette Voice</Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>Offline commands and speech settings</Text>
            </View>
            <ChevronRight size={18} color={colors.textTertiary} />
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => openScreen('/settings/assistant-integrations' as Href)}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}>
            <View style={[styles.iconBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <Mic size={18} color={colors.textPrimary} strokeWidth={1.85} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>Assistant Integrations</Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>Siri, Gemini, and shortcuts</Text>
            </View>
            <ChevronRight size={18} color={colors.textTertiary} />
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => openScreen('/settings/smart-capture' as Href)}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}>
            <View style={[styles.iconBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <FileText size={18} color={colors.textPrimary} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>Smart Capture</Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                {captureCount && !settings.hideBalances ? `${captureCount} to review` : 'Detect and review payments'}
              </Text>
            </View>
            <ChevronRight size={18} color={colors.textTertiary} />
          </Pressable>
        </View>

        {/* Danger Zone */}
        <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.expense }]}>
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
                <View style={[styles.iconBox, { backgroundColor: colors.expenseSoft, borderColor: 'transparent' }]}>
                  <RotateCcw size={18} color={colors.expense} strokeWidth={1.85} />
                </View>
                <View style={styles.rowCopy}>
                  <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.expense }]}>
                    Reset All Data (Cloud & All Devices)
                  </Text>
                  <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                    Erase all cloud & local ledger data to start fresh while keeping your login
                  </Text>
                </View>
                <ChevronRight size={18} color={colors.textTertiary} />
              </Pressable>
              <View style={[styles.rowDivider, { backgroundColor: colors.hairline }]} />
            </>
          ) : null}

          <Pressable
            accessibilityRole="button"
            onPress={() => openDangerFlow('wipe_local')}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}
          >
            <View style={[styles.iconBox, { backgroundColor: colors.expenseSoft, borderColor: 'transparent' }]}>
              <Trash2 size={18} color={colors.expense} strokeWidth={1.85} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.expense }]}>Clear This Device Only</Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                {isSignedIn
                  ? 'Sign out and remove local data on this device without touching cloud data'
                  : 'Permanently erase all accounts, transactions and settings on this device'}
              </Text>
            </View>
            <ChevronRight size={18} color={colors.textTertiary} />
          </Pressable>

          {isSignedIn ? (
            <>
              <View style={[styles.rowDivider, { backgroundColor: colors.hairline }]} />
              <Pressable
                accessibilityRole="button"
                onPress={() => openDangerFlow('delete_account')}
                style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}
              >
                <View style={[styles.iconBox, { backgroundColor: colors.expenseSoft, borderColor: 'transparent' }]}>
                  <UserX size={18} color={colors.expense} strokeWidth={1.85} />
                </View>
                <View style={styles.rowCopy}>
                  <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.expense }]}>
                    Permanently Delete Account
                  </Text>
                  <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                    Delete your login ({syncStatus.userEmail}) and erase all cloud & local data forever
                  </Text>
                </View>
                <ChevronRight size={18} color={colors.textTertiary} />
              </Pressable>
            </>
          ) : null}
        </View>

        {/* App Version Footer */}
        <View style={styles.footer}>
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
      <Modal
        visible={wipeStep > 0 && dangerAction != null}
        transparent
        animationType="fade"
        onRequestClose={closeDangerFlow}
      >
        <View style={[styles.modalScrim, { backgroundColor: colors.scrim }]}>
          <View style={[styles.modalCard, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
            {wipeStep === 1 ? (
              <>
                <Text style={[TYPOGRAPHY.title2, { color: colors.expense }]}>
                  {dangerAction === 'reset_cloud'
                    ? 'Reset All Cloud & Local Data?'
                    : dangerAction === 'delete_account'
                      ? 'Permanently Delete Account?'
                      : 'Clear This Device Only?'}
                </Text>
                <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary, marginTop: SPACING.xs }]}>
                  {dangerAction === 'reset_cloud'
                    ? 'Every account, transaction, budget, savings goal, recurring rule, vehicle, and exchange rate will be permanently deleted from the cloud and automatically cleared on all your signed-in devices. Your login will stay active so you can start fresh from the beginning.'
                    : dangerAction === 'delete_account'
                      ? `Your Pochette account (${syncStatus.userEmail}) and all financial records stored in the cloud and on this device will be permanently deleted. This cannot be undone.`
                      : isSignedIn
                        ? 'You will be signed out and all local financial data on this device will be removed. Your cloud data will remain untouched until you sign back in.'
                        : 'Every account, transaction, budget, savings goal, recurring rule, vehicle record, and exchange rate stored on this device will be permanently removed. This cannot be undone unless you have an exported backup.'}
                </Text>
                <View style={styles.modalActions}>
                  <Pressable
                    onPress={closeDangerFlow}
                    style={[styles.modalBtn, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border, borderWidth: 1 }]}
                  >
                    <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      haptics.warning();
                      setWipeStep(2);
                    }}
                    style={[styles.modalBtn, { backgroundColor: colors.expense }]}
                  >
                    <Text style={[TYPOGRAPHY.callout, { color: '#FFFFFF', fontWeight: '600' }]}>
                      Continue
                    </Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <>
                <Text style={[TYPOGRAPHY.title2, { color: colors.expense }]}>
                  Final Confirmation
                </Text>
                <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary, marginTop: SPACING.xs }]}>
                  {dangerAction === 'reset_cloud'
                    ? 'Type RESET below to erase all cloud and local ledger data across all devices and start fresh.'
                    : dangerAction === 'delete_account'
                      ? 'Type DELETE below to permanently delete your account and all cloud data.'
                      : 'Type DELETE below to clear all local financial data from this device.'}
                </Text>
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
                    },
                  ]}
                />
                {dangerError ? (
                  <View style={[styles.errorBox, { backgroundColor: colors.expenseSoft }]}>
                    <AlertTriangle size={15} color={colors.expense} />
                    <Text style={[TYPOGRAPHY.caption, { color: colors.expense, flex: 1 }]}>
                      {dangerError}
                    </Text>
                  </View>
                ) : null}
                <View style={styles.modalActions}>
                  <Pressable
                    onPress={closeDangerFlow}
                    disabled={wiping}
                    style={[styles.modalBtn, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border, borderWidth: 1 }]}
                  >
                    <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    onPress={handleConfirmDangerAction}
                    disabled={wiping || wipeConfirmInput.trim().toUpperCase() !== confirmWord}
                    style={[
                      styles.modalBtn,
                      {
                        backgroundColor: colors.expense,
                        opacity: wipeConfirmInput.trim().toUpperCase() === confirmWord ? 1 : 0.4,
                      },
                    ]}
                  >
                    <Text style={[TYPOGRAPHY.callout, { color: '#FFFFFF', fontWeight: '600' }]}>
                      {wiping
                        ? dangerAction === 'reset_cloud'
                          ? 'Resetting...'
                          : dangerAction === 'delete_account'
                            ? 'Deleting...'
                            : 'Clearing...'
                        : dangerAction === 'reset_cloud'
                          ? 'Reset Everything'
                          : dangerAction === 'delete_account'
                            ? 'Delete Account'
                            : 'Clear Device'}
                    </Text>
                  </Pressable>
                </View>
              </>
            )}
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
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  accentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  accentSwatch: {
    width: 18,
    height: 18,
    borderRadius: 9,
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
