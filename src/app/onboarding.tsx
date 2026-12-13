import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { Text } from '@/components/Typography';
import Animated, { FadeInRight } from 'react-native-reanimated';
import { router } from 'expo-router';
import {
  ArrowLeft,
  ArrowRight,
  Check,
} from 'lucide-react-native';
import type { AccountCardStyle, AccountType, AppearanceMode } from '@/types/domain';
import { useTheme, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { useResponsive } from '@/hooks/useResponsive';
import { useFinanceStore } from '@/store/useFinanceStore';
import { FEATURED_CURRENCIES, getCurrencyInfo } from '@/utils/currencies';
import { parseAmountToMinor } from '@/utils/money';
import { haptics } from '@/utils/haptics';
import { AppIcon } from '@/utils/icons';
import { Welcome } from '@/components/Welcome';
import { isSupabaseConfigured } from '@/services/sync/supabaseClient';
import {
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
  { type: 'cash', label: 'Cash', icon: 'wallet', cardStyle: 'jade' },
  { type: 'bank', label: 'Bank', icon: 'landmark', cardStyle: 'royal' },
  { type: 'debit', label: 'Debit Card', icon: 'credit-card', cardStyle: 'silver' },
  { type: 'savings', label: 'Savings', icon: 'piggy-bank', cardStyle: 'ocean' },
  { type: 'credit_card', label: 'Credit Card', icon: 'credit-card', cardStyle: 'obsidian' },
];

const APPEARANCE_OPTIONS: readonly { value: AppearanceMode; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
];

export default function OnboardingScreen() {
  const { colors, reducedMotion } = useTheme();
  const { isDesktop } = useResponsive();
  const completeOnboarding = useFinanceStore((s) => s.completeOnboarding);
  const updateSettings = useFinanceStore((s) => s.updateSettings);
  const triggerSync = useFinanceStore((s) => s.triggerSync);

  const email = useFinanceStore((s) => s.syncStatus.userEmail);
  const showLogin = isSupabaseConfigured() && !email;
  const startedSignedInRef = useRef(Boolean(email));
  const [step, setStep] = useState<1 | 2 | 3>(email ? 2 : 1);

  // If user arrives at onboarding already signed in (e.g. after a cloud reset), ensure we start at step 2
  useEffect(() => {
    if (startedSignedInRef.current && email && step === 1) {
      setStep(2);
    }
  }, [email, step]);

  const handleSignedInOnboarding = async () => {
    setSubmitting(true);
    try {
      await updateSettings({ cloudSyncEnabled: true });
      await triggerSync({ fullPull: true });
      const latest = useFinanceStore.getState();
      const hasExistingCloudData =
        latest.accounts.length > 0 ||
        latest.transactions.length > 0 ||
        latest.budgets.length > 0 ||
        latest.savingsGoals.length > 0 ||
        latest.vehicles.length > 0 ||
        latest.recurringRules.length > 0;
      if (hasExistingCloudData) {
        await updateSettings({ hasCompletedOnboarding: true });
        haptics.success();
        router.replace('/(tabs)');
      } else {
        setStep(2);
      }
    } finally {
      setSubmitting(false);
    }
  };
  const [baseCurrency, setBaseCurrency] = useState<string>('USD');
  const [lbpRateInput, setLbpRateInput] = useState<string>('');
  const [accountName, setAccountName] = useState<string>('Main Wallet');
  const openingBalanceRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [accountType, setAccountType] = useState<AccountType>('cash');
  const [openingBalance, setOpeningBalance] = useState<string>('');
  const [appearanceMode, setAppearanceMode] = useState<AppearanceMode>('system');
  const [submitting, setSubmitting] = useState<boolean>(false);

  const handleAppearanceChange = (mode: AppearanceMode) => {
    setAppearanceMode(mode);
    // Live preview theme while onboarding
    updateSettings({ appearanceMode: mode }).catch(() => {});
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
    <ScreenContainer keyboardAvoiding padded={false} maxWidth={isDesktop ? 560 : undefined}>
      <View
        style={[
          styles.root,
          isDesktop && {
            paddingVertical: SPACING.xl,
          },
        ]}
      >
        {/* Top progress bar */}
        {step > 1 && <View style={styles.topBar}>
          {step === 2 && email ? (
            <View style={{ width: 38, height: 38 }} />
          ) : (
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
          )}

          <View style={styles.progressTrack}>
            {([1, 2, 3] as const).map((idx) => (
              <View
                key={idx}
                style={[
                  styles.progressSegment,
                  {
                    backgroundColor:
                      idx <= step ? colors.accent : colors.accentSoft,
                  },
                ]}
              />
            ))}
          </View>

          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, width: 38, textAlign: 'right' }]}>
            {step}/3
          </Text>
        </View>}

        <KeyboardAwareScrollView
          key={step}
          style={styles.flex}
          contentContainerStyle={[styles.scrollContent, step === 1 && { flexGrow: 1, justifyContent: 'center' }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {step === 1 ? (
            <Welcome
              userEmail={email}
              onBusyChange={setSubmitting}
              onSignedIn={() => {
                void handleSignedInOnboarding();
              }}
            />
          ) : null}

          {step === 2 ? (
            <Animated.View entering={reducedMotion ? undefined : FadeInRight.duration(220)} style={styles.stepWrap}>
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
                  Pochette never hardcodes or guesses exchange rates. If you track both USD and LBP,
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
            </Animated.View>
          ) : null}

          {step === 3 ? (
            <Animated.View entering={reducedMotion ? undefined : FadeInRight.duration(220)} style={styles.stepWrap}>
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
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => openingBalanceRef.current?.focus()}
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
                  ref={openingBalanceRef}
                  label={`Opening balance (${baseCurrency})`}
                  placeholder="0.00"
                  keyboardType="decimal-pad"
                  value={openingBalance}
                  onChangeText={setOpeningBalance}
                  returnKeyType="done"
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
            </Animated.View>
          ) : null}
        </KeyboardAwareScrollView>

        {/* Bottom action dock */}
        <View style={[styles.footer, { borderTopColor: colors.hairline }]}>
          {step === 1 ? (
            <Button
              title={showLogin ? 'Continue without signing in' : 'Get started'}
              variant={showLogin ? 'secondary' : 'primary'}
              disabled={submitting}
              size="lg"
              fullWidth
              onPress={() => setStep(2)}
              rightElement={<ArrowRight size={18} color={showLogin ? colors.textPrimary : colors.onAccent} strokeWidth={2.2} />}
            />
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
                title="Start Using Pochette"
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
    flexGrow: 1,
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
