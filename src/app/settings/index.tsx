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
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  EyeOff,
  FileText,
  FlaskConical,
  HelpCircle,
  Monitor,
  Moon,
  Sun,
  Trash2,
} from 'lucide-react-native';
import { ACCENT_PRESETS, RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { useFinanceStore } from '@/store/useFinanceStore';
import type { AccentPreset, AppearanceMode } from '@/types/domain';
import { BrandLogo } from '@/components/BrandLogo';
import { haptics } from '@/utils/haptics';

const APPEARANCE_OPTIONS: { value: AppearanceMode; label: string; icon: typeof Sun }[] = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
];

const ACCENT_KEYS: AccentPreset[] = ['jade', 'slate', 'bronze', 'graphite'];

export default function AppSettingsScreen() {
  const { colors, isDark } = useTheme();
  const router = useRouter();
  const settings = useFinanceStore((s) => s.settings);
  const updateSettings = useFinanceStore((s) => s.updateSettings);
  const enableDemoMode = useFinanceStore((s) => s.enableDemoMode);
  const exitDemoModeAndReset = useFinanceStore((s) => s.exitDemoModeAndReset);
  const wipeAllData = useFinanceStore((s) => s.wipeAllData);

  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [demoWorking, setDemoWorking] = useState(false);

  const [wipeStep, setWipeStep] = useState<0 | 1 | 2>(0);
  const [wipeConfirmInput, setWipeConfirmInput] = useState('');
  const [wiping, setWiping] = useState(false);

  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  const handleAppearance = async (mode: AppearanceMode) => {
    haptics.selection();
    await updateSettings({ appearanceMode: mode });
  };

  const handleAccent = async (preset: AccentPreset) => {
    haptics.selection();
    await updateSettings({ accentPreset: preset });
  };

  const handleToggleDemo = async () => {
    setDemoWorking(true);
    try {
      if (settings.isDemoMode) {
        await exitDemoModeAndReset();
      } else {
        await enableDemoMode();
      }
      haptics.success();
      setDemoModalOpen(false);
    } finally {
      setDemoWorking(false);
    }
  };

  const handleWipeAll = async () => {
    if (wipeConfirmInput.trim().toUpperCase() !== 'DELETE') return;
    setWiping(true);
    try {
      await wipeAllData();
      haptics.warning();
      setWipeStep(0);
      setWipeConfirmInput('');
      router.replace('/onboarding' as never);
    } finally {
      setWiping(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={[styles.navBar, { borderBottomColor: colors.hairline }]}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={styles.backBtn}
        >
          <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={1.9} />
        </Pressable>
        <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>App Settings</Text>
        <View style={styles.navSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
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

          <View style={[styles.rowDivider, { backgroundColor: colors.hairline }]} />

          <Pressable
            onPress={() => {
              haptics.selection();
              setDemoModalOpen(true);
            }}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}
          >
            <View style={[styles.iconBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <FlaskConical size={18} color={settings.isDemoMode ? colors.warning : colors.textPrimary} strokeWidth={1.85} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                {settings.isDemoMode ? 'Exit Demo Mode' : 'Try Demo Mode'}
              </Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                {settings.isDemoMode
                  ? 'Clear sample ledger and start fresh'
                  : 'Explore Pochette with realistic sample data'}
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
            onPress={() => {
              haptics.selection();
              router.push('/settings/privacy' as never);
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
            onPress={() => {
              haptics.selection();
              router.push('/settings/help' as never);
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

        {/* Danger Zone */}
        <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.expense }]}>
          Danger Zone
        </Text>
        <View style={[styles.groupCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Pressable
            onPress={() => {
              haptics.warning();
              setWipeStep(1);
            }}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}
          >
            <View style={[styles.iconBox, { backgroundColor: colors.expenseSoft, borderColor: 'transparent' }]}>
              <Trash2 size={18} color={colors.expense} strokeWidth={1.85} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.expense }]}>Wipe All Local Data</Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                Permanently erase all accounts, transactions and settings
              </Text>
            </View>
            <ChevronRight size={18} color={colors.textTertiary} />
          </Pressable>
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

      {/* Demo Mode Confirmation Modal */}
      <Modal
        visible={demoModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setDemoModalOpen(false)}
      >
        <View style={[styles.modalScrim, { backgroundColor: colors.scrim }]}>
          <View style={[styles.modalCard, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
            <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary }]}>
              {settings.isDemoMode ? 'Exit Demo Mode?' : 'Enable Demo Mode?'}
            </Text>
            <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary, marginTop: SPACING.xs }]}>
              {settings.isDemoMode
                ? 'This clears all sample data and resets your ledger to a clean state.'
                : 'This replaces your current local data with isolated sample accounts, transactions, budgets, goals, and a demo vehicle. Export a backup first if you have real data you want to keep.'}
            </Text>
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setDemoModalOpen(false)}
                disabled={demoWorking}
                style={[styles.modalBtn, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border, borderWidth: 1 }]}
              >
                <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleToggleDemo}
                disabled={demoWorking}
                style={[styles.modalBtn, { backgroundColor: colors.accent }]}
              >
                <Text style={[TYPOGRAPHY.callout, { color: colors.onAccent, fontWeight: '600' }]}>
                  {demoWorking ? 'Working...' : settings.isDemoMode ? 'Exit & Reset' : 'Load Demo'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Wipe All Data Double-Confirmation Modal */}
      <Modal
        visible={wipeStep > 0}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setWipeStep(0);
          setWipeConfirmInput('');
        }}
      >
        <View style={[styles.modalScrim, { backgroundColor: colors.scrim }]}>
          <View style={[styles.modalCard, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
            {wipeStep === 1 ? (
              <>
                <Text style={[TYPOGRAPHY.title2, { color: colors.expense }]}>
                  Wipe All Local Data?
                </Text>
                <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary, marginTop: SPACING.xs }]}>
                  Every account, transaction, budget, savings goal, recurring rule, vehicle record, and exchange rate stored on this device will be permanently removed. This cannot be undone unless you have an exported backup.
                </Text>
                <View style={styles.modalActions}>
                  <Pressable
                    onPress={() => setWipeStep(0)}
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
                  Type DELETE below to permanently erase all local financial data from Pochette.
                </Text>
                <TextInput
                  value={wipeConfirmInput}
                  onChangeText={setWipeConfirmInput}
                  placeholder="Type DELETE"
                  placeholderTextColor={colors.textTertiary}
                  autoCapitalize="characters"
                  style={[
                    styles.confirmInput,
                    {
                      color: colors.textPrimary,
                      backgroundColor: colors.surfaceSubtle,
                      borderColor: colors.borderStrong,
                    },
                  ]}
                />
                <View style={styles.modalActions}>
                  <Pressable
                    onPress={() => {
                      setWipeStep(0);
                      setWipeConfirmInput('');
                    }}
                    disabled={wiping}
                    style={[styles.modalBtn, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border, borderWidth: 1 }]}
                  >
                    <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    onPress={handleWipeAll}
                    disabled={wiping || wipeConfirmInput.trim().toUpperCase() !== 'DELETE'}
                    style={[
                      styles.modalBtn,
                      {
                        backgroundColor: colors.expense,
                        opacity: wipeConfirmInput.trim().toUpperCase() === 'DELETE' ? 1 : 0.4,
                      },
                    ]}
                  >
                    <Text style={[TYPOGRAPHY.callout, { color: '#FFFFFF', fontWeight: '600' }]}>
                      {wiping ? 'Wiping...' : 'Erase Everything'}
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
