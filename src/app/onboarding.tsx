import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Coins,
  ShieldCheck,
  Sparkles,
} from 'lucide-react-native';
import type { AccountCardStyle, AccountType, AppearanceMode } from '@/types/domain';
import { useTheme, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { useFinanceStore } from '@/store/useFinanceStore';
import { FEATURED_CURRENCIES, getCurrencyInfo } from '@/utils/currencies';
import { parseAmountToMinor } from '@/utils/money';
import { haptics } from '@/utils/haptics';
import { AppIcon } from '@/utils/icons';
import { BrandLogo } from '@/components/BrandLogo';
import {
  Badge,
  Button,
  Card,
  InputField,
  ScreenContainer,
  SegmentedControl,
} from '@/components/ui';

const ACCOUNT_TYPES: readonly {
  type: AccountType;
  label: string;
  icon: string;
  cardStyle: AccountCardStyle;
}[] = [
  { type: 'cash', label: 'Cash', icon: 'wallet', cardStyle: 'obsidian' },
  { type: 'bank', label: 'Bank', icon: 'landmark', cardStyle: 'slate' },
  { type: 'debit', label: 'Debit Card', icon: 'credit-card', cardStyle: 'graphite' },
  { type: 'savings', label: 'Savings', icon: 'piggy-bank', cardStyle: 'jade' },
  { type: 'credit_card', label: 'Credit Card', icon: 'credit-card', cardStyle: 'bronze' },
];

const APPEARANCE_OPTIONS: readonly { value: AppearanceMode; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
];

export default function OnboardingScreen() {
  const { colors } = useTheme();
  const completeOnboarding = useFinanceStore((s) => s.completeOnboarding);
  const enableDemoMode = useFinanceStore((s) => s.enableDemoMode);
  const updateSettings = useFinanceStore((s) => s.updateSettings);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [baseCurrency, setBaseCurrency] = useState<string>('USD');
  const [lbpRateInput, setLbpRateInput] = useState<string>('');
  const [accountName, setAccountName] = useState<string>('Main Wallet');
  const [accountType, setAccountType] = useState<AccountType>('cash');
  const [openingBalance, setOpeningBalance] = useState<string>('');
  const [appearanceMode, setAppearanceMode] = useState<AppearanceMode>('system');
  const [submitting, setSubmitting] = useState<boolean>(false);

  const handleAppearanceChange = (mode: AppearanceMode) => {
    setAppearanceMode(mode);
    // Live preview theme while onboarding
    updateSettings({ appearanceMode: mode }).catch(() => {});
  };

  const handleExploreDemo = async () => {
    setSubmitting(true);
    try {
      haptics.success();
      await enableDemoMode();
      router.replace('/(tabs)');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFinish = async (skipAccount: boolean) => {
    setSubmitting(true);
    try {
      const initialRates: { fromCurrency: string; toCurrency: string; rate: number }[] = [];
      const parsedRate = Number.parseFloat(lbpRateInput.replace(/,/g, '').trim());
      if (Number.isFinite(parsedRate) && parsedRate > 0) {
        initialRates.push({
          fromCurrency: 'USD',
          toCurrency: 'LBP',
          rate: parsedRate,
        });
      }

      let initialAccount = null;
      if (!skipAccount && accountName.trim()) {
        const meta = ACCOUNT_TYPES.find((a) => a.type === accountType) ?? ACCOUNT_TYPES[0];
        const parsedBalance = openingBalance.trim()
          ? parseAmountToMinor(openingBalance, baseCurrency, true) ?? 0
          : 0;
        const normalizedOpening =
          accountType === 'credit_card' && parsedBalance > 0
            ? -parsedBalance
            : parsedBalance;

        initialAccount = {
          name: accountName.trim(),
          type: accountType,
          currencyCode: baseCurrency,
          openingBalanceMinor: normalizedOpening,
          icon: meta.icon,
          cardStyle: meta.cardStyle,
          includeInNetWorth: true,
        };
      }

      await completeOnboarding({
        baseCurrency,
        appearanceMode,
        initialAccount,
        initialRates,
      });
      haptics.success();
      router.replace('/(tabs)');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScreenContainer keyboardAvoiding padded={false}>
      <View style={styles.root}>
        {/* Top progress bar */}
        <View style={styles.topBar}>
          {step > 1 ? (
            <Pressable
              onPress={() => {
                haptics.selection();
                setStep((s) => (s === 3 ? 2 : 1));
              }}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Back"
              style={[
                styles.backBtn,
                { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
              ]}
            >
              <ArrowLeft size={18} color={colors.textPrimary} strokeWidth={2} />
            </Pressable>
          ) : (
            <View style={styles.backPlaceholder} />
          )}

          <View style={styles.progressTrack}>
            {([1, 2, 3] as const).map((idx) => (
              <View
                key={idx}
                style={[
                  styles.progressSegment,
                  {
                    backgroundColor:
                      idx <= step ? colors.accent : colors.surfaceSubtle,
                  },
                ]}
              />
            ))}
          </View>

          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, width: 38, textAlign: 'right' }]}>
            {step}/3
          </Text>
        </View>

        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {step === 1 ? (
            <View style={styles.stepWrap}>
              <View style={styles.heroHeader}>
                <View
                  style={[
                    styles.logoBadge,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <BrandLogo size={54} />
                </View>
                <Badge
                  label="OFFLINE-FIRST · PRIVATE"
                  tone="accent"
                  style={{ marginTop: SPACING.lg, alignSelf: 'center' }}
                />
                <Text
                  style={[
                    TYPOGRAPHY.display,
                    { color: colors.textPrimary, marginTop: SPACING.sm, textAlign: 'center' },
                  ]}
                >
                  Precision personal finance.
                </Text>
                <Text
                  style={[
                    TYPOGRAPHY.body,
                    {
                      color: colors.textSecondary,
                      marginTop: SPACING.xs,
                      textAlign: 'center',
                      maxWidth: 320,
                    },
                  ]}
                >
                  Track every dollar and pound with executive clarity. Your ledger lives on your
                  device — no account required.
                </Text>
              </View>

              <Card style={styles.pillarCard}>
                <View style={styles.pillarRow}>
                  <View style={[styles.pillarIcon, { backgroundColor: colors.accentSoft }]}>
                    <ShieldCheck size={18} color={colors.accent} strokeWidth={2} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                      Local-first & zero friction
                    </Text>
                    <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, marginTop: 2 }]}>
                      Works completely offline with optional encrypted backups and Face ID lock.
                    </Text>
                  </View>
                </View>

                <View style={[styles.hairline, { backgroundColor: colors.hairline }]} />

                <View style={styles.pillarRow}>
                  <View style={[styles.pillarIcon, { backgroundColor: colors.surfaceSubtle }]}>
                    <Coins size={18} color={colors.textPrimary} strokeWidth={2} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                      Honest multi-currency math
                    </Text>
                    <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, marginTop: 2 }]}>
                      Native USD, LBP, EUR & more. Historical rates stay locked; no rates are ever
                      guessed.
                    </Text>
                  </View>
                </View>

                <View style={[styles.hairline, { backgroundColor: colors.hairline }]} />

                <View style={styles.pillarRow}>
                  <View style={[styles.pillarIcon, { backgroundColor: colors.surfaceSubtle }]}>
                    <Sparkles size={18} color={colors.textPrimary} strokeWidth={2} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                      Deterministic offline intelligence
                    </Text>
                    <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, marginTop: 2 }]}>
                      Real insights, budgets, vehicle fuel costs, and a private financial assistant.
                    </Text>
                  </View>
                </View>
              </Card>
            </View>
          ) : null}

          {step === 2 ? (
            <View style={styles.stepWrap}>
              <Text style={[TYPOGRAPHY.title1, { color: colors.textPrimary }]}>
                Choose your reporting currency
              </Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, marginTop: 6 }]}>
                All dashboards, net worth totals, and budgets report in this currency. You can
                record transactions in any currency anytime.
              </Text>

              <View style={styles.currencyGrid}>
                {FEATURED_CURRENCIES.map((code) => {
                  const info = getCurrencyInfo(code);
                  const selected = baseCurrency === code;
                  return (
                    <Pressable
                      key={code}
                      onPress={() => {
                        haptics.selection();
                        setBaseCurrency(code);
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      style={[
                        styles.currencyTile,
                        {
                          backgroundColor: selected ? colors.accentSoft : colors.surface,
                          borderColor: selected ? colors.accent : colors.border,
                        },
                      ]}
                    >
                      <View style={styles.currencyTop}>
                        <Text
                          style={[
                            TYPOGRAPHY.headline,
                            { color: selected ? colors.accent : colors.textPrimary },
                          ]}
                        >
                          {info.code}
                        </Text>
                        {selected ? (
                          <Check size={16} color={colors.accent} strokeWidth={2.5} />
                        ) : (
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                            {info.symbol}
                          </Text>
                        )}
                      </View>
                      <Text
                        style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginTop: 4 }]}
                        numberOfLines={1}
                      >
                        {info.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Card style={{ marginTop: SPACING.lg }}>
                <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                  Optional USD / LBP rate
                </Text>
                <Text
                  style={[
                    TYPOGRAPHY.subheadline,
                    { color: colors.textSecondary, marginTop: 4, marginBottom: SPACING.sm },
                  ]}
                >
                  Mizan never hardcodes or guesses exchange rates. If you track both USD and LBP,
                  enter your preferred rate below or configure rates later in Settings.
                </Text>
                <InputField
                  label="1 USD equals (LBP)"
                  placeholder="e.g. 89500 (optional)"
                  keyboardType="decimal-pad"
                  value={lbpRateInput}
                  onChangeText={setLbpRateInput}
                  rightElement={
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>LBP</Text>
                  }
                />
              </Card>
            </View>
          ) : null}

          {step === 3 ? (
            <View style={styles.stepWrap}>
              <Text style={[TYPOGRAPHY.title1, { color: colors.textPrimary }]}>
                Set up your first wallet
              </Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, marginTop: 6 }]}>
                Optional — you can add more wallets, bank accounts, or credit cards later.
              </Text>

              <Card style={{ marginTop: SPACING.lg, gap: SPACING.md }}>
                <InputField
                  label="Wallet name"
                  placeholder="e.g. Cash Wallet, Checking"
                  value={accountName}
                  onChangeText={setAccountName}
                />

                <View>
                  <Text
                    style={[
                      TYPOGRAPHY.caption,
                      { color: colors.textSecondary, marginBottom: 8, marginLeft: 2 },
                    ]}
                  >
                    Account type
                  </Text>
                  <View style={styles.typeRow}>
                    {ACCOUNT_TYPES.map((item) => {
                      const active = accountType === item.type;
                      return (
                        <Pressable
                          key={item.type}
                          onPress={() => {
                            haptics.selection();
                            setAccountType(item.type);
                          }}
                          style={[
                            styles.typeChip,
                            {
                              backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                              borderColor: active ? colors.accent : colors.border,
                            },
                          ]}
                        >
                          <AppIcon
                            name={item.icon}
                            size={15}
                            color={active ? colors.accent : colors.textSecondary}
                          />
                          <Text
                            style={[
                              TYPOGRAPHY.caption,
                              { color: active ? colors.accent : colors.textPrimary },
                            ]}
                          >
                            {item.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <InputField
                  label={`Opening balance (${baseCurrency})`}
                  placeholder="0.00"
                  keyboardType="decimal-pad"
                  value={openingBalance}
                  onChangeText={setOpeningBalance}
                  helperText="Opening balances set your starting point and are never counted as income."
                  rightElement={
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                      {baseCurrency}
                    </Text>
                  }
                />
              </Card>

              <View style={{ marginTop: SPACING.lg }}>
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    { color: colors.textSecondary, marginBottom: 8, marginLeft: 2 },
                  ]}
                >
                  Appearance
                </Text>
                <SegmentedControl
                  options={APPEARANCE_OPTIONS}
                  value={appearanceMode}
                  onChange={handleAppearanceChange}
                />
              </View>
            </View>
          ) : null}
        </ScrollView>

        {/* Bottom action dock */}
        <View style={[styles.footer, { borderTopColor: colors.hairline }]}>
          {step === 1 ? (
            <View style={{ gap: 10 }}>
              <Button
                title="Get Started"
                size="lg"
                fullWidth
                onPress={() => setStep(2)}
                rightElement={<ArrowRight size={18} color={colors.onAccent} strokeWidth={2.2} />}
              />
              <Button
                title="Explore with Demo Data"
                variant="secondary"
                size="md"
                fullWidth
                loading={submitting}
                onPress={handleExploreDemo}
              />
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  { color: colors.textTertiary, textAlign: 'center', marginTop: 2 },
                ]}
              >
                Demo mode uses an isolated sample dataset that can be cleared in one tap.
              </Text>
            </View>
          ) : null}

          {step === 2 ? (
            <Button
              title="Continue"
              size="lg"
              fullWidth
              onPress={() => setStep(3)}
              rightElement={<ArrowRight size={18} color={colors.onAccent} strokeWidth={2.2} />}
            />
          ) : null}

          {step === 3 ? (
            <View style={{ gap: 10 }}>
              <Button
                title="Start Using Mizan"
                size="lg"
                fullWidth
                loading={submitting}
                onPress={() => handleFinish(false)}
              />
              <Button
                title="Skip wallet setup for now"
                variant="ghost"
                size="sm"
                fullWidth
                disabled={submitting}
                onPress={() => handleFinish(true)}
              />
            </View>
          ) : null}
        </View>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.sm,
    gap: SPACING.md,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backPlaceholder: {
    width: 38,
    height: 38,
  },
  progressTrack: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
  },
  progressSegment: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  scrollContent: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.xl,
  },
  stepWrap: {
    flex: 1,
  },
  heroHeader: {
    alignItems: 'center',
    marginTop: SPACING.md,
    marginBottom: SPACING.xl,
  },
  logoBadge: {
    width: 84,
    height: 84,
    borderRadius: RADII.xl,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillarCard: {
    gap: SPACING.md,
  },
  pillarRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  pillarIcon: {
    width: 38,
    height: 38,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  hairline: {
    height: StyleSheet.hairlineWidth,
  },
  currencyGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: SPACING.lg,
  },
  currencyTile: {
    width: '48%',
    flexGrow: 1,
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.md,
  },
  currencyTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  typeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  typeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  footer: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
