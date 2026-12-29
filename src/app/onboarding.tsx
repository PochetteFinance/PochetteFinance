import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { Text } from '@/components/Typography';
import Animated, { FadeInRight } from 'react-native-reanimated';
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  Check,
  ChevronRight,
  Cloud,
  Columns2,
  EyeOff,
  Fingerprint,
  Globe,
  KeyRound,
  Mic,
  Palette,
  ScanFace,
  ShieldCheck,
  Upload,
  type LucideIcon,
} from 'lucide-react-native';
import type {
  AccentPreset,
  Account,
  AccountCardStyle,
  AccountType,
  AppearanceMode,
  HeroCardStyle,
} from '@/types/domain';
import {
  ACCENT_PRESETS,
  RADII,
  SPACING,
  TYPOGRAPHY,
  WALLET_CARD_ISSUERS,
  parseWalletCardStyle,
  useTheme,
} from '@/theme';
import { useResponsive } from '@/hooks/useResponsive';
import { useFinanceStore } from '@/store/useFinanceStore';
import { ALL_CURRENCY_LIST, FEATURED_CURRENCIES, getCurrencyInfo } from '@/utils/currencies';
import { parseAmountToMinor } from '@/utils/money';
import { haptics } from '@/utils/haptics';
import { showAlert } from '@/utils/alert';
import { captureError } from '@/services/monitoring/sentry';
import { AppIcon } from '@/utils/icons';
import { BrandLogo } from '@/components/BrandLogo';
import { OnboardingIntro } from '@/components/OnboardingIntro';
import { BillingPeriodPicker, type PickerTerm } from '@/membership/BillingPeriodPicker';
import {
  MembershipPlanPicker,
  type MembershipPlan,
  type PlanCardPriceDisplay,
  type PlanPrices,
} from '@/membership/PlanCards';
import { PlanCompareCard } from '@/membership/PlanCompare';
import {
  previewPlusLifetimePrices,
  previewPrices,
  yearlySavingsPercent,
  type BillingInterval,
  type PaidPlan,
  type SubscriptionPrice,
} from '@/membership/offer';
import { isCloudSyncAllowedForUser, useEntitlements, useMembershipAccess, useMembershipStore } from '@/membership/access';
import { FREE_MAX_ACTIVE_WALLETS, resolvePlusMonthlyOffer } from '@/membership/catalog';
import { Welcome } from '@/components/Welcome';
import {
  CURRENT_TERMS_VERSION,
  LEGAL_EFFECTIVE_DATE,
  PRIVACY_SECTIONS,
  TERMS_SECTIONS,
} from '@/constants/legal';
import {
  getSupabaseUser,
  hasPendingAuthUrlExchange,
  isSupabaseConfigured,
  waitForPendingAuthUrlExchange,
} from '@/services/sync/supabaseClient';
import {
  authenticateBiometrics,
  getBiometricCapability,
  hasPinConfigured,
  setAppPin,
  type BiometricCapability,
} from '@/services/security/auth';
import { applyVoicePreferencesAfterOnboarding, getActiveVoiceScope } from '@/voice/preferences';
import { requestPermission } from '@/voice/speech';
import { changeInbox } from '@/capture/inbox';
import {
  AccentSwitch,
  Badge,
  BottomSheet,
  Button,
  Card,
  CardStylePicker,
  CurrencyPickerDialog,
  Divider,
  HERO_CARD_PRESETS,
  HeroCard,
  InputField,
  ScreenContainer,
  SegmentedControl,
  WalletCard,
} from '@/components/ui';

type OnboardingStep = 1 | 2 | 3 | 4 | 5 | 6;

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

const ACCENT_KEYS: readonly AccentPreset[] = ['jade', 'slate', 'bronze', 'graphite'];

const DEFAULT_WALLET_NAMES = new Set<string>([
  'Main Wallet',
  ...Object.values(WALLET_CARD_ISSUERS).map((p) => p.label),
]);

function ConfigSwitchRow({
  icon: Icon,
  title,
  subtitle,
  value,
  onValueChange,
  disabled,
}: {
  icon?: LucideIcon;
  title: string;
  subtitle: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.configRow}>
      {Icon ? (
        <View style={[styles.configIconWrap, { backgroundColor: colors.accentSoft }]}>
          <Icon size={18} color={colors.accent} strokeWidth={2} />
        </View>
      ) : null}
      <View style={styles.configCopy}>
        <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>{title}</Text>
        <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>{subtitle}</Text>
      </View>
      <AccentSwitch
        accessibilityLabel={title}
        accessibilityHint={subtitle}
        value={value}
        disabled={disabled}
        onValueChange={onValueChange}
      />
    </View>
  );
}

function toOnboardingSubscriptionPrice(
  offer?: { priceString: string; amountMicros: number; currencyCode: string },
): SubscriptionPrice | undefined {
  if (!offer) return undefined;
  return {
    price: offer.priceString,
    amountMicros: offer.amountMicros,
    currency: offer.currencyCode,
  };
}

function formatOnboarding12xMonthly(monthly?: SubscriptionPrice, locale?: string): string | undefined {
  if (!monthly || !/^[A-Z]{3}$/.test(monthly.currency)) return undefined;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: monthly.currency,
  }).format((monthly.amountMicros * 12) / 1_000_000);
}

export default function OnboardingScreen() {
  const { colors, isDark, reducedMotion } = useTheme();
  const { canAccessCloudSync: canSync, canUsePro } = useMembershipAccess();
  const { isDesktop } = useResponsive();
  const params = useLocalSearchParams<{ preview?: string; resumeAuth?: string; signIn?: string }>();
  const isPreview = Boolean(__DEV__ && params.preview === '1');
  const resumeAuth = params.resumeAuth === '1' && !isPreview;
  const preferSignIn = params.signIn === '1' && !isPreview;

  const completeOnboarding = useFinanceStore((s) => s.completeOnboarding);
  const updateSettings = useFinanceStore((s) => s.updateSettings);
  const triggerSync = useFinanceStore((s) => s.triggerSync);

  const email = useFinanceStore((s) => s.syncStatus.userEmail);
  const existingTermsVersion = useFinanceStore((s) => s.settings.acceptedTermsVersion);
  const showLogin = isSupabaseConfigured() && (!email || isPreview);
  const startOnSignIn =
    !isPreview &&
    !email &&
    !resumeAuth &&
    showLogin &&
    (preferSignIn || existingTermsVersion === CURRENT_TERMS_VERSION);
  const [startedSignedIn, setStartedSignedIn] = useState(() => Boolean(email) && !isPreview);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>(() =>
    startOnSignIn ? 'signin' : 'signup',
  );
  const [membershipPlan, setMembershipPlan] = useState<MembershipPlan>('plus');
  const [membershipInterval, setMembershipInterval] = useState<BillingInterval>('year');
  const [plusLifetimeSelected, setPlusLifetimeSelected] = useState(false);
  const [showPlanCompare, setShowPlanCompare] = useState(false);
  const offers = useMembershipStore(state => state.offers);
  const {
    tier: currentPlanTier,
    billingConfigured,
    eligibleForPlusMonthlyIntro,
    launchOffer,
    plusLifetimeLaunchOffer,
    storeOffers,
  } = useEntitlements();
  const hasPaidMembership = currentPlanTier !== 'free';
  const paidPlan = membershipPlan === 'free' ? undefined : membershipPlan;
  const activeMembershipTerm: PickerTerm =
    membershipPlan === 'plus' && plusLifetimeSelected ? 'lifetime' : membershipInterval;

  const onboardingLocale = billingConfigured ? undefined : 'en-US';
  const plusMonthlyIntro = resolvePlusMonthlyOffer({
    isEligibleNewSubscriber: eligibleForPlusMonthlyIntro,
    billingConfigured,
    storeOffer: storeOffers.pochette_plus_monthly,
  });
  const plusMonthPrice: SubscriptionPrice = {
    price: plusMonthlyIntro.standardPrice,
    amountMicros: plusMonthlyIntro.standardAmountMicros,
    currency: plusMonthlyIntro.currencyCode,
  };
  const plusYearPrice =
    (billingConfigured
      ? toOnboardingSubscriptionPrice(storeOffers.pochette_plus_yearly) ?? offers.plus?.year
      : undefined) ?? previewPrices.plus.year;
  const plusYearPct = yearlySavingsPercent(plusMonthPrice, plusYearPrice);

  const lifetimeStoreOffer = storeOffers.pochette_plus_lifetime;
  const showPlusLifetimeLaunch =
    !billingConfigured || plusLifetimeLaunchOffer.state === 'eligible';
  const plusLifetimeCardPrice: PlanCardPriceDisplay = {
    price: billingConfigured
      ? showPlusLifetimeLaunch
        ? (lifetimeStoreOffer?.introOffer?.priceString ??
          lifetimeStoreOffer?.priceString ??
          previewPlusLifetimePrices.launch.price)
        : (lifetimeStoreOffer?.priceString ?? previewPlusLifetimePrices.standard.price)
      : previewPlusLifetimePrices.launch.price,
    amountMicros: showPlusLifetimeLaunch
      ? previewPlusLifetimePrices.launch.amountMicros
      : previewPlusLifetimePrices.standard.amountMicros,
    currency: lifetimeStoreOffer?.currencyCode ?? 'USD',
    compareAtPrice: showPlusLifetimeLaunch
      ? (lifetimeStoreOffer?.priceString ?? previewPlusLifetimePrices.standard.price)
      : undefined,
    discountBadge: showPlusLifetimeLaunch ? '-25%' : undefined,
    periodLabel: 'once',
    subline: showPlusLifetimeLaunch ? 'Permanent Plus (first 1,000)' : 'Permanent Plus access',
  };

  const proMonthBase =
    (billingConfigured
      ? toOnboardingSubscriptionPrice(storeOffers.pochette_pro_monthly) ?? offers.pro?.month
      : undefined) ?? previewPrices.pro.month;
  const proYearBase =
    (billingConfigured
      ? toOnboardingSubscriptionPrice(storeOffers.pochette_pro_yearly) ?? offers.pro?.year
      : undefined) ?? previewPrices.pro.year;
  const proYearRegularPct = yearlySavingsPercent(proMonthBase, proYearBase);
  const showProAnnualLaunch = !billingConfigured || launchOffer.state === 'eligible';
  const proAnnualCardPrice: PlanCardPriceDisplay = showProAnnualLaunch
    ? {
        price: '$29.99',
        amountMicros: 29_990_000,
        currency: 'USD',
        compareAtPrice: proYearBase.price,
        discountBadge: '-25%',
        periodLabel: '/1st yr',
        subline: `Then ${proYearBase.price}/yr (first 1,000)`,
      }
    : {
        ...proYearBase,
        compareAtPrice: formatOnboarding12xMonthly(proMonthBase, onboardingLocale),
        discountBadge: proYearRegularPct ? `-${proYearRegularPct}%` : undefined,
        periodLabel: '/yr',
      };

  const onboardingCardPrices: PlanPrices = {
    plus: {
      month: plusMonthlyIntro.introApplied
        ? {
            price: plusMonthlyIntro.displayPrice,
            amountMicros: plusMonthlyIntro.displayAmountMicros,
            currency: plusMonthlyIntro.currencyCode,
            compareAtPrice: plusMonthlyIntro.compareAtPrice,
            discountBadge: plusMonthlyIntro.discountBadge,
            periodLabel: '/1st mo',
            subline: `Then ${plusMonthlyIntro.standardPrice}/mo`,
          }
        : { ...plusMonthPrice, periodLabel: '/mo' },
      year: {
        ...plusYearPrice,
        compareAtPrice: formatOnboarding12xMonthly(plusMonthPrice, onboardingLocale),
        discountBadge: plusYearPct ? `-${plusYearPct}%` : undefined,
        periodLabel: '/yr',
      },
      lifetime: plusLifetimeCardPrice,
    },
    pro: {
      month: { ...proMonthBase, periodLabel: '/mo' },
      year: proAnnualCardPrice,
    },
  };

  const onboardingPickerPrices: Partial<Record<BillingInterval, SubscriptionPrice>> =
    paidPlan === 'pro'
      ? {
          month: proMonthBase,
          year: showProAnnualLaunch
            ? { price: '$29.99', amountMicros: 29_990_000, currency: 'USD' }
            : proYearBase,
        }
      : { month: plusMonthPrice, year: plusYearPrice };

  const selectedOffer = paidPlan
    ? activeMembershipTerm === 'lifetime'
      ? lifetimeStoreOffer
      : offers[paidPlan]?.[membershipInterval]
    : undefined;
  const [step, setStep] = useState<OnboardingStep>(() => {
    if (isPreview) return 1;
    if (resumeAuth || startOnSignIn) return 2;
    if (email) return 3;
    return 1;
  });
  const [termsAccepted, setTermsAccepted] = useState<boolean>(
    () => !isPreview && (existingTermsVersion === CURRENT_TERMS_VERSION || resumeAuth || preferSignIn),
  );
  const [legalDoc, setLegalDoc] = useState<'terms' | 'privacy' | null>(null);
  const [syncedPreview, setSyncedPreview] = useState(isPreview);

  if (syncedPreview !== isPreview) {
    setSyncedPreview(isPreview);
    if (isPreview) {
      setStartedSignedIn(false);
      setTermsAccepted(false);
      setStep(1);
    }
  }

  const navigateHomeCleanly = (promptFirstExpense = false) => {
    const target = (promptFirstExpense ? '/(tabs)?firstExpense=1' : '/(tabs)') as never;
    if (Platform.OS === 'ios') {
      requestAnimationFrame(() => {
        router.replace(target);
      });
    } else {
      router.replace(target);
    }
  };

  const shouldAutoRestore = Boolean(
    !isPreview && isSupabaseConfigured() && (resumeAuth || email || hasPendingAuthUrlExchange()),
  );
  const [restoringAccount, setRestoringAccount] = useState(() => shouldAutoRestore);
  const [oauthCompleting, setOauthCompleting] = useState(false);
  const [checkedCloudEmail, setCheckedCloudEmail] = useState<string | null>(null);
  if (!email && checkedCloudEmail !== null) {
    setCheckedCloudEmail(null);
  }
  const [resumeHandled, setResumeHandled] = useState(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const restoringInFlightRef = useRef(false);
  const checkedCloudEmailRef = useRef<string | null>(null);
  const showRestoring =
    restoringAccount ||
    Boolean(
      !isPreview &&
        isSupabaseConfigured() &&
        ((resumeAuth && !resumeHandled) || (email && checkedCloudEmail !== email)),
    );

  const handleSignedInOnboarding = async () => {
    if (restoringInFlightRef.current) return;
    restoringInFlightRef.current = true;
    setRestoringAccount(true);
    setSubmitting(true);
    Keyboard.dismiss();
    if (Platform.OS === 'ios') {
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    let navigatingHome = false;
    let resolvedEmail: string | null = email ?? null;
    try {
      await waitForPendingAuthUrlExchange();
      let cloudSyncedOk = false;
      const nextUser = await getSupabaseUser().catch(() => null);
      if (!nextUser?.id) {
        // Session is not established yet (or auth was canceled/failed) — never
        // advance to the currency step; return to sign-in cleanly.
        setStep(2);
        return;
      }
      const canSyncNow = isCloudSyncAllowedForUser();
      resolvedEmail = nextUser.email ?? email ?? null;
      checkedCloudEmailRef.current = resolvedEmail;
      const current = useFinanceStore.getState();
      const hasUnsyncedTx =
        current.transactions.some((t) => !t.deletedAt) || current.syncStatus.pendingCount > 0;
      await current.prepareForAccountSignIn({
        userId: nextUser.id,
        userEmail: nextUser.email,
        wasSignedOut: true,
        enableCloudSync: canSyncNow,
        preserveOnboarding: false,
        // Never force-wipe if the user already has real unsynced transactions;
        // only wipe empty leftover wallets from incomplete onboarding.
        forceWipeLocal: !hasUnsyncedTx,
      });
      if (canSyncNow) {
        await updateSettings({ cloudSyncEnabled: true });
        await triggerSync({ fullPull: true });
        cloudSyncedOk = !useFinanceStore.getState().syncStatus.lastError;
      }
      const latest = useFinanceStore.getState();
      // Only skip onboarding setup if cloud sync actually pulled existing ledger data
      // for this account. Never skip based on leftover local/guest settings flags.
      const hasExistingCloudData =
        cloudSyncedOk &&
        (latest.accounts.length > 0 ||
          latest.transactions.length > 0 ||
          latest.budgets.length > 0 ||
          latest.savingsGoals.length > 0 ||
          latest.vehicles.length > 0 ||
          latest.recurringRules.length > 0);
      if (hasExistingCloudData) {
        navigatingHome = true;
        await updateSettings({
          hasCompletedOnboarding: true,
          acceptedTermsVersion: CURRENT_TERMS_VERSION,
          acceptedTermsAt: new Date().toISOString(),
        });
        haptics.success();
        navigateHomeCleanly(false);
      } else {
        setCheckedCloudEmail(resolvedEmail);
        setStep(3);
      }
    } catch (err) {
      captureError(err, { flow: 'onboarding_signin' });
      const msg = err instanceof Error ? err.message : String(err);
      setStep(2);
      showAlert('Sign-in error', msg || 'Could not finish setting up your account. Please try again.');
    } finally {
      restoringInFlightRef.current = false;
      if (!navigatingHome) {
        setResumeHandled(true);
        setCheckedCloudEmail(resolvedEmail);
        setOauthCompleting(false);
        setRestoringAccount(false);
        setSubmitting(false);
      }
    }
  };

  useEffect(() => {
    if (!email) {
      checkedCloudEmailRef.current = null;
    }
  }, [email]);

  const resumedAuthRef = useRef(false);
  useEffect(() => {
    if (isPreview || !isSupabaseConfigured()) return;
    if ((resumeAuth || hasPendingAuthUrlExchange()) && !resumedAuthRef.current) {
      resumedAuthRef.current = true;
      void handleSignedInOnboarding();
      return;
    }
    if (email && checkedCloudEmailRef.current !== email && !restoringInFlightRef.current) {
      checkedCloudEmailRef.current = email;
      void handleSignedInOnboarding();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeAuth, email, isPreview]);

  // Step 3 — Currency
  const [baseCurrency, setBaseCurrency] = useState<string>('USD');
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);
  const [lbpRateInput, setLbpRateInput] = useState<string>('');

  // Step 4 — First Wallet
  const [accountName, setAccountName] = useState<string>('Main Wallet');
  const openingBalanceRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [accountType, setAccountType] = useState<AccountType>('cash');
  const [cardStyle, setCardStyle] = useState<AccountCardStyle>('jade');
  const [customStylePicked, setCustomStylePicked] = useState(false);
  const [openingBalance, setOpeningBalance] = useState<string>('');
  const [skipWallet, setSkipWallet] = useState(false);

  // Step 5 — Security, Appearance, Voice, Smart Capture & Sync
  const [bioCap, setBioCap] = useState<BiometricCapability>({
    supported: false,
    enrolled: false,
    label: 'Biometrics',
    types: [],
  });
  const [biometricsEnabled, setBiometricsEnabled] = useState<boolean>(false);
  const [pinConfigured, setPinConfigured] = useState<boolean>(false);
  const [securityHint, setSecurityHint] = useState<{ ok: boolean; text: string } | null>(null);
  const [pinSheetOpen, setPinSheetOpen] = useState<boolean>(false);
  const [newPin, setNewPin] = useState<string>('');
  const [confirmPin, setConfirmPin] = useState<string>('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState<boolean>(false);
  const confirmPinRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const [appearanceMode, setAppearanceMode] = useState<AppearanceMode>('system');
  const [accentPreset, setAccentPreset] = useState<AccentPreset>('jade');
  const [heroCardStyle, setHeroCardStyle] = useState<HeroCardStyle>('blank');
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(true);
  const [wakePhrase, setWakePhrase] = useState<boolean>(false);
  const [spokenReplies, setSpokenReplies] = useState<boolean>(false);
  const [micHint, setMicHint] = useState<string>('');
  const [smartCaptureEnabled, setSmartCaptureEnabled] = useState<boolean>(false);
  const [hideBalances, setHideBalances] = useState<boolean>(false);
  const [cloudSyncEnabled, setCloudSyncEnabled] = useState<boolean>(true);

  useEffect(() => {
    let active = true;
    Promise.all([getBiometricCapability(), hasPinConfigured()])
      .then(([cap, hasPin]) => {
        if (!active) return;
        setBioCap(cap);
        setPinConfigured(hasPin);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleAppearanceChange = (mode: AppearanceMode) => {
    setAppearanceMode(mode);
    updateSettings({ appearanceMode: mode }).catch(() => {});
  };

  const handleAccentChange = (preset: AccentPreset) => {
    haptics.selection();
    setAccentPreset(preset);
    updateSettings({ accentPreset: preset }).catch(() => {});
  };

  const handleHeroCardStyleChange = (styleId: HeroCardStyle) => {
    haptics.selection();
    setHeroCardStyle(styleId);
    updateSettings({ heroCardStyle: styleId }).catch(() => {});
  };

  const handleSelectAccountType = (type: AccountType) => {
    haptics.selection();
    setAccountType(type);
    if (!customStylePicked) {
      const meta = ACCOUNT_TYPES.find((a) => a.type === type);
      if (meta) setCardStyle(meta.cardStyle);
    }
  };

  const handleCardStyleChange = (nextStyle: AccountCardStyle) => {
    setCardStyle(nextStyle);
    setCustomStylePicked(true);
    const parsed = parseWalletCardStyle(nextStyle);
    if (parsed.issuer && DEFAULT_WALLET_NAMES.has(accountName.trim())) {
      setAccountName(WALLET_CARD_ISSUERS[parsed.issuer].label);
    }
  };

  const handleToggleBiometrics = async (next: boolean) => {
    setSecurityHint(null);
    if (!next) {
      haptics.selection();
      setBiometricsEnabled(false);
      return;
    }
    if (!bioCap.supported) {
      haptics.error();
      setSecurityHint({ ok: false, text: 'Biometric hardware is unavailable on this device.' });
      return;
    }
    if (!bioCap.enrolled) {
      haptics.error();
      setSecurityHint({
        ok: false,
        text: `Enroll ${bioCap.label} in your device settings first, or set a 6-digit PIN below.`,
      });
      return;
    }
    const res = await authenticateBiometrics(`Enable ${bioCap.label} for Pochette`, {
      cancelLabel: 'Cancel',
    });
    if (res.success) {
      haptics.success();
      setBiometricsEnabled(true);
      setSecurityHint({
        ok: true,
        text: `${bioCap.label} verified. Pochette will lock automatically when you leave the app.`,
      });
    } else if (res.error && res.error !== 'Cancelled') {
      haptics.error();
      setSecurityHint({ ok: false, text: res.error });
    }
  };

  const handleSavePin = async () => {
    if (pinBusy) return;
    if (!/^\d{6}$/.test(newPin)) {
      haptics.error();
      setPinError('Enter a 6-digit numeric PIN.');
      return;
    }
    if (newPin !== confirmPin) {
      haptics.error();
      setPinError('PINs do not match.');
      return;
    }
    setPinBusy(true);
    setPinError(null);
    try {
      await setAppPin(newPin);
      setPinConfigured(true);
      setPinSheetOpen(false);
      setNewPin('');
      setConfirmPin('');
      haptics.success();
      setSecurityHint({
        ok: true,
        text: '6-digit App PIN saved. Pochette will require it to unlock.',
      });
    } catch {
      haptics.error();
      setPinError('Could not save your PIN. Try again.');
    } finally {
      setPinBusy(false);
    }
  };

  const handleToggleWakePhrase = async (next: boolean) => {
    haptics.selection();
    setMicHint('');
    if (!next) {
      setWakePhrase(false);
      return;
    }
    if (Platform.OS === 'web') {
      setWakePhrase(true);
      return;
    }
    const granted = await requestPermission().catch(() => false);
    if (granted) {
      setWakePhrase(true);
    } else {
      setWakePhrase(false);
      setMicHint('Allow microphone access in device settings to enable “Hey Pochette.”');
    }
  };

  const previewAccount: Account = useMemo(() => {
    const meta = ACCOUNT_TYPES.find((a) => a.type === accountType) ?? ACCOUNT_TYPES[0];
    const parsedBalance = openingBalance.trim()
      ? parseAmountToMinor(openingBalance, baseCurrency, true) ?? 0
      : 0;
    const normalizedOpening =
      accountType === 'credit_card' && parsedBalance > 0
        ? -parsedBalance
        : parsedBalance;
    const nowIso = new Date().toISOString();
    return {
      id: 'onboarding-preview',
      name: accountName.trim() || 'Main Wallet',
      type: accountType,
      currencyCode: baseCurrency,
      openingBalanceMinor: normalizedOpening,
      currentBalanceMinor: normalizedOpening,
      creditLimitMinor: null,
      icon: meta.icon,
      cardStyle,
      includeInNetWorth: true,
      isArchived: false,
      sortOrder: 0,
      notes: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      deletedAt: null,
      version: 1,
    };
  }, [accountName, accountType, baseCurrency, cardStyle, openingBalance]);

  const handleFinish = async (skipAccount: boolean, reviewPlan?: PaidPlan) => {
    if (submitting) return;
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
          cardStyle,
          includeInNetWorth: true,
        };
      }

      const enableAppLock = biometricsEnabled || pinConfigured;

      await completeOnboarding({
        baseCurrency,
        appearanceMode,
        accentPreset,
        heroCardStyle,
        hideBalances,
        appLockEnabled: enableAppLock,
        biometricsEnabled,
        acceptedTermsVersion: CURRENT_TERMS_VERSION,
        acceptedTermsAt: new Date().toISOString(),
        ...(email ? { cloudSyncEnabled: canSync && cloudSyncEnabled } : {}),
        initialAccount,
        initialRates,
      });

      await applyVoicePreferencesAfterOnboarding({
        enabled: voiceEnabled,
        wakePhrase: voiceEnabled ? wakePhrase : false,
        spoken: voiceEnabled ? spokenReplies : false,
      }).catch(() => {});

      if (canUsePro && smartCaptureEnabled && Platform.OS !== 'web') {
        const scope = getActiveVoiceScope();
        if (scope) {
          await changeInbox(scope, (state) => ({ ...state, enabled: true })).catch(() => {});
        }
      }

      haptics.success();
      if (reviewPlan) {
        router.replace({
          pathname: '/settings/membership',
          params: { plan: reviewPlan, interval: activeMembershipTerm },
        });
      } else {
        navigateHomeCleanly(true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleBack = () => {
    haptics.selection();
    if (step === 6) setStep(5);
    else if (step === 5) setStep(4);
    else if (step === 4) setStep(3);
    else if (step === 3) setStep(showLogin ? 2 : 1);
    else if (step === 2) setStep(1);
  };

  const BiometricIcon = bioCap.label.toLowerCase().includes('face') ? ScanFace : Fingerprint;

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
        {/* Restoring existing account — prevents flashing setup steps while cloud data loads */}
        {showRestoring ? (
          <View style={styles.restoringWrap} accessibilityLiveRegion="polite">
            <BrandLogo size={46} />
            <ActivityIndicator size="small" color={colors.accent} style={{ marginTop: SPACING.md }} />
            <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary, marginTop: SPACING.sm }]}>
              Signing you in…
            </Text>
            <Text
              style={[
                TYPOGRAPHY.caption,
                { color: colors.textSecondary, textAlign: 'center', marginTop: 4, maxWidth: 260 },
              ]}
            >
              Checking your cloud backup and loading your wallets.
            </Text>
          </View>
        ) : step === 1 ? (
          <OnboardingIntro
            showAccountActions={showLogin}
            termsAccepted={termsAccepted}
            onToggleTerms={setTermsAccepted}
            onOpenLegal={setLegalDoc}
            onCreateAccount={() => {
              setAuthMode('signup');
              setStep(2);
            }}
            onSignIn={() => {
              setAuthMode('signin');
              setStep(2);
            }}
            onContinueOffline={() => setStep(3)}
          />
        ) : (
          <>
            {/* Top progress bar for setup steps (2–5) */}
            <View style={styles.topBar}>
              {step === 3 && startedSignedIn ? (
                <View style={{ width: 38, height: 38 }} />
              ) : (
                <Pressable
                  onPress={handleBack}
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
                {([2, 3, 4, 5, 6] as const).map((idx) => (
                  <View
                    key={idx}
                    style={[
                      styles.progressSegment,
                      {
                        backgroundColor: idx <= step ? colors.accent : colors.accentSoft,
                      },
                    ]}
                  />
                ))}
              </View>

              <Text
                style={[
                  TYPOGRAPHY.caption,
                  { color: colors.textTertiary, width: 38, textAlign: 'right' },
                ]}
              >
                {step - 1}/5
              </Text>
            </View>

            <KeyboardAwareScrollView
              key={step}
              style={styles.flex}
              contentContainerStyle={[
                styles.scrollContent,
                step === 2 && styles.authScrollContent,
              ]}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {step === 2 ? (
                <Welcome
                  key={authMode}
                  userEmail={email}
                  initialMode={authMode}
                  previewSignedOut={isPreview}
                  onBusyChange={setSubmitting}
                  onAuthCompleting={setOauthCompleting}
                  onSignedIn={() => {
                    void handleSignedInOnboarding();
                  }}
                />
              ) : null}

              {step === 3 ? (
                <Animated.View
                  entering={reducedMotion ? undefined : FadeInRight.duration(220)}
                  style={styles.stepWrap}
                >
                  <Text style={[TYPOGRAPHY.title1, { color: colors.textPrimary }]}>
                    Choose your reporting currency
                  </Text>
                  <Text
                    style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, marginTop: 6 }]}
                  >
                    All dashboards, net worth totals, and budgets report in this currency. You can
                    record transactions in any currency anytime.
                  </Text>

                  {!FEATURED_CURRENCIES.includes(baseCurrency) ? (
                    <Pressable
                      onPress={() => {
                        haptics.selection();
                        setCurrencyPickerOpen(true);
                      }}
                      style={[
                        styles.currencyTile,
                        {
                          width: '100%',
                          marginTop: SPACING.md,
                          backgroundColor: colors.accentSoft,
                          borderColor: colors.accent,
                        },
                      ]}
                    >
                      <View style={styles.currencyTop}>
                        <Text style={[TYPOGRAPHY.headline, { color: colors.accent }]}>
                          {getCurrencyInfo(baseCurrency).code}
                        </Text>
                        <Check size={16} color={colors.accent} strokeWidth={2.5} />
                      </View>
                      <Text
                        style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginTop: 4 }]}
                        numberOfLines={1}
                      >
                        {getCurrencyInfo(baseCurrency).name} ({getCurrencyInfo(baseCurrency).symbol})
                      </Text>
                    </Pressable>
                  ) : null}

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
                            style={[
                              TYPOGRAPHY.caption,
                              { color: colors.textSecondary, marginTop: 4 },
                            ]}
                            numberOfLines={1}
                          >
                            {info.name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      setCurrencyPickerOpen(true);
                    }}
                    style={({ pressed }) => [
                      {
                        marginTop: SPACING.sm,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 8,
                        paddingHorizontal: SPACING.sm,
                        paddingVertical: 12,
                        borderRadius: RADII.md,
                        borderWidth: StyleSheet.hairlineWidth,
                        backgroundColor: pressed ? colors.surfacePressed : colors.surface,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Globe size={16} color={colors.accent} strokeWidth={2} />
                    <Text
                      style={[
                        TYPOGRAPHY.callout,
                        { color: colors.textPrimary, flex: 1, fontWeight: '500' },
                      ]}
                    >
                      Browse all {ALL_CURRENCY_LIST.length} currencies
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>Search</Text>
                    <ChevronRight size={15} color={colors.textTertiary} strokeWidth={2} />
                  </Pressable>

                  {baseCurrency === 'LBP' ? (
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
                        If you use a custom market rate between USD and LBP, enter it below or
                        configure rates later in Settings.
                      </Text>
                      <InputField
                        label="1 USD equals (LBP)"
                        placeholder="e.g. 89500 (optional)"
                        keyboardType="decimal-pad"
                        value={lbpRateInput}
                        onChangeText={setLbpRateInput}
                        rightElement={
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                            LBP
                          </Text>
                        }
                      />
                    </Card>
                  ) : null}
                </Animated.View>
              ) : null}

              {step === 4 ? (
                <Animated.View
                  entering={reducedMotion ? undefined : FadeInRight.duration(220)}
                  style={styles.stepWrap}
                >
                  <Text style={[TYPOGRAPHY.title1, { color: colors.textPrimary }]}>
                    Set up your first wallet
                  </Text>
                  <Text
                    style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, marginTop: 6 }]}
                  >
                    Choose a card design and starting balance. You can add more accounts anytime.
                  </Text>

                  {/* Live 3D Wallet Card Preview */}
                  <View style={{ marginTop: SPACING.lg }}>
                    <WalletCard account={previewAccount} fullWidth />
                  </View>

                  {/* Clean Miniature Card Picker with Expandable Custom */}
                  <View style={{ marginTop: SPACING.md }}>
                    <CardStylePicker
                      value={cardStyle}
                      onChange={handleCardStyleChange}
                      collapsibleCustom
                    />
                  </View>

                  <Card style={{ marginTop: SPACING.md, gap: SPACING.md }}>
                    <InputField
                      label="Wallet name"
                      placeholder="e.g. Cash Wallet, Whish, Checking"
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
                              accessibilityRole="radio"
                              accessibilityState={{ selected: active }}
                              onPress={() => handleSelectAccountType(item.type)}
                              style={[
                                styles.typeChip,
                                {
                                  backgroundColor: active
                                    ? colors.accentSoft
                                    : colors.surfaceSubtle,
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

                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      haptics.selection();
                      router.push('/settings/import?from=onboarding' as never);
                    }}
                    style={({ pressed }) => [
                      {
                        marginTop: SPACING.md,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: SPACING.sm,
                        paddingHorizontal: SPACING.md,
                        paddingVertical: 13,
                        borderRadius: RADII.lg,
                        borderWidth: StyleSheet.hairlineWidth,
                        borderColor: colors.border,
                        backgroundColor: colors.surface,
                        opacity: pressed ? 0.78 : 1,
                      },
                    ]}
                  >
                    <View
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: RADII.sm,
                        backgroundColor: colors.surfaceSubtle,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Upload size={16} color={colors.textPrimary} strokeWidth={1.9} />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                        Coming from another app?
                      </Text>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                        Import CSV or JSON from BudgetBakers, YNAB, Money Manager, Monefy, or your bank.
                      </Text>
                    </View>
                    <ArrowRight size={16} color={colors.textTertiary} />
                  </Pressable>
                </Animated.View>
              ) : null}

              {step === 5 ? (
                <Animated.View
                  entering={reducedMotion ? undefined : FadeInRight.duration(220)}
                  style={styles.stepWrap}
                >
                  <Text style={[TYPOGRAPHY.title1, { color: colors.textPrimary }]}>
                    Protect & personalize
                  </Text>
                  <Text
                    style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, marginTop: 6 }]}
                  >
                    Lock Pochette with biometrics, pick your theme, and enable hands-free features.
                    Everything can be adjusted anytime in Settings.
                  </Text>

                  {/* Security & Privacy */}
                  <Card style={{ marginTop: SPACING.lg }}>
                    <View style={styles.cardTitleRow}>
                      <ShieldCheck size={16} color={colors.accent} strokeWidth={2.2} />
                      <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                        Security & Privacy
                      </Text>
                    </View>

                    {Platform.OS !== 'web' && bioCap.supported ? (
                      <>
                        <Divider style={{ marginVertical: SPACING.xs }} />
                        <ConfigSwitchRow
                          icon={BiometricIcon}
                          title={`${bioCap.label} unlock`}
                          subtitle={
                            bioCap.enrolled
                              ? `Require ${bioCap.label} whenever you return to Pochette.`
                              : `Enroll ${bioCap.label} in your device settings first to turn this on.`
                          }
                          value={biometricsEnabled}
                          onValueChange={(next) => {
                            void handleToggleBiometrics(next);
                          }}
                        />
                      </>
                    ) : null}

                    <Divider style={{ marginVertical: SPACING.xs }} />
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        haptics.selection();
                        setPinError(null);
                        setNewPin('');
                        setConfirmPin('');
                        setPinSheetOpen(true);
                      }}
                      style={({ pressed }) => [
                        styles.configRow,
                        { opacity: pressed ? 0.78 : 1 },
                      ]}
                    >
                      <View
                        style={[styles.configIconWrap, { backgroundColor: colors.accentSoft }]}
                      >
                        <KeyRound size={18} color={colors.accent} strokeWidth={2} />
                      </View>
                      <View style={styles.configCopy}>
                        <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                          {pinConfigured ? '6-digit App PIN' : 'Set a 6-digit App PIN'}
                        </Text>
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                          {pinConfigured
                            ? 'Backup PIN configured. Tap to change.'
                            : 'Optional numeric lock for extra security or fallback.'}
                        </Text>
                      </View>
                      {pinConfigured ? (
                        <Badge label="Set" tone="accent" />
                      ) : (
                        <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>
                          Set PIN
                        </Text>
                      )}
                    </Pressable>

                    {securityHint ? (
                      <Text
                        accessibilityLiveRegion="polite"
                        style={[
                          TYPOGRAPHY.caption,
                          {
                            color: securityHint.ok ? colors.income : colors.expense,
                            paddingBottom: SPACING.xs,
                          },
                        ]}
                      >
                        {securityHint.text}
                      </Text>
                    ) : null}

                    <Divider style={{ marginVertical: SPACING.xs }} />
                    <ConfigSwitchRow
                      icon={EyeOff}
                      title="Hide balances"
                      subtitle="Mask totals on screen until you tap to reveal them."
                      value={hideBalances}
                      onValueChange={(next) => {
                        haptics.selection();
                        setHideBalances(next);
                      }}
                    />
                  </Card>

                  {/* Appearance & Accent */}
                  <Card style={{ marginTop: SPACING.md, gap: SPACING.md }}>
                    <View style={styles.cardTitleRow}>
                      <Palette size={16} color={colors.accent} strokeWidth={2.2} />
                      <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                        Appearance & Accent
                      </Text>
                    </View>

                    <SegmentedControl
                      options={APPEARANCE_OPTIONS}
                      value={appearanceMode}
                      onChange={handleAppearanceChange}
                    />

                    <View style={styles.accentRow}>
                      {ACCENT_KEYS.map((key) => {
                        const preset = ACCENT_PRESETS[key];
                        const swatchColor = isDark ? preset.dark : preset.light;
                        const active = accentPreset === key;
                        return (
                          <Pressable
                            key={key}
                            accessibilityRole="radio"
                            accessibilityState={{ selected: active }}
                            onPress={() => handleAccentChange(key)}
                            style={[
                              styles.accentTile,
                              {
                                backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                                borderColor: active ? colors.accent : colors.border,
                              },
                            ]}
                          >
                            <View style={[styles.accentDot, { backgroundColor: swatchColor }]}>
                              {active ? <Check size={12} color="#FFFFFF" strokeWidth={2.8} /> : null}
                            </View>
                            <Text
                              style={[
                                TYPOGRAPHY.caption,
                                { color: active ? colors.accent : colors.textPrimary },
                              ]}
                            >
                              {preset.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>

                    <Divider />

                    <View style={{ gap: 8 }}>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginLeft: 2 }]}>
                        Overview Card finish
                      </Text>
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.heroStyleRow}
                      >
                        {HERO_CARD_PRESETS.map((preset) => {
                          const active = heroCardStyle === preset.id;
                          return (
                            <Pressable
                              key={preset.id}
                              accessibilityRole="radio"
                              accessibilityState={{ selected: active }}
                              onPress={() => handleHeroCardStyleChange(preset.id)}
                              style={[
                                styles.heroStyleOption,
                                {
                                  backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                                  borderColor: active ? colors.accent : colors.border,
                                },
                              ]}
                            >
                              <HeroCard
                                cardStyle={preset.id}
                                padding="none"
                                compact
                                style={styles.heroStyleThumb}
                              >
                                <View style={styles.heroStyleThumbInner} />
                              </HeroCard>
                              <Text
                                numberOfLines={1}
                                style={[
                                  TYPOGRAPHY.caption,
                                  {
                                    color: active ? colors.accent : colors.textPrimary,
                                    fontWeight: active ? '600' : '500',
                                    fontSize: 11,
                                  },
                                ]}
                              >
                                {preset.name}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    </View>
                  </Card>

                  {/* Pochette Voice */}
                  {canUsePro && <Card style={{ marginTop: SPACING.md }}>
                    <ConfigSwitchRow
                      icon={Mic}
                      title="Pochette Voice"
                      subtitle="Log expenses, check balances, and navigate offline on this device."
                      value={voiceEnabled}
                      onValueChange={(next) => {
                        haptics.selection();
                        setVoiceEnabled(next);
                        if (!next) {
                          setWakePhrase(false);
                          setMicHint('');
                        }
                      }}
                    />
                    {voiceEnabled && Platform.OS !== 'web' ? (
                      <>
                        <Divider />
                        <ConfigSwitchRow
                          title="“Hey Pochette” wake phrase"
                          subtitle="Open Voice hands-free while Pochette is open and unlocked."
                          value={wakePhrase}
                          onValueChange={(next) => {
                            void handleToggleWakePhrase(next);
                          }}
                        />
                        {micHint ? (
                          <Text
                            accessibilityLiveRegion="polite"
                            style={[
                              TYPOGRAPHY.caption,
                              { color: colors.expense, paddingBottom: SPACING.sm },
                            ]}
                          >
                            {micHint}
                          </Text>
                        ) : null}
                        <Divider />
                        <ConfigSwitchRow
                          title="Spoken responses"
                          subtitle="Read Voice replies aloud when balances are visible."
                          value={spokenReplies}
                          onValueChange={(next) => {
                            haptics.selection();
                            setSpokenReplies(next);
                          }}
                        />
                      </>
                    ) : null}
                  </Card>}

                  {/* Smart Capture & Cloud Sync */}
                  {(canUsePro && Platform.OS !== 'web') || (canSync && email) ? (
                    <Card style={{ marginTop: SPACING.md }}>
                      {canUsePro && Platform.OS !== 'web' ? (
                        <ConfigSwitchRow
                          icon={BellRing}
                          title="Smart Capture"
                          subtitle="Enable your local receipt inbox for one-tap payment review. Choose approved apps anytime in Settings."
                          value={smartCaptureEnabled}
                          onValueChange={(next) => {
                            haptics.selection();
                            setSmartCaptureEnabled(next);
                          }}
                        />
                      ) : null}

                      {canUsePro && Platform.OS !== 'web' && canSync && email ? <Divider /> : null}

                      {canSync && email ? (
                        <ConfigSwitchRow
                          icon={Cloud}
                          title="Automatic Cloud Sync"
                          subtitle="Keep your data synced across devices when connected."
                          value={cloudSyncEnabled}
                          onValueChange={(next) => {
                            haptics.selection();
                            setCloudSyncEnabled(next);
                          }}
                        />
                      ) : null}
                    </Card>
                  ) : null}
                </Animated.View>
              ) : null}
              {step === 6 && (
                <Animated.View entering={reducedMotion ? undefined : FadeInRight.duration(220)} style={[styles.stepWrap, { gap: SPACING.md }]}>
                  <View style={{ gap: 4 }}>
                    <Text style={[TYPOGRAPHY.title1, { color: colors.textPrimary }]}>Choose your plan</Text>
                    <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                      Start free on this device, or unlock Cloud Sync, Voice, and AI anytime.
                    </Text>
                  </View>
                  <MembershipPlanPicker
                    plan={membershipPlan}
                    onChange={(next) => {
                      setMembershipPlan(next);
                      if (next !== 'plus') setPlusLifetimeSelected(false);
                    }}
                    status={paidPlan && !billingConfigured ? 'USD reference' : undefined}
                    prices={hasPaidMembership ? undefined : onboardingCardPrices}
                    interval={activeMembershipTerm}
                    preview={!billingConfigured}
                  />
                  {!paidPlan && !hasPaidMembership && (
                    <Card padding="md" style={{ gap: 6 }}>
                      <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                        Free forever on your device
                      </Text>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 18 }]}>
                        Track up to {FREE_MAX_ACTIVE_WALLETS} active wallets, budgets, savings goals, recurring bills, and multi-currency locally with no credit card required. You can upgrade to Plus or Pro anytime in Settings.
                      </Text>
                    </Card>
                  )}
                  {paidPlan && !hasPaidMembership && (
                    <>
                      <BillingPeriodPicker
                        interval={activeMembershipTerm}
                        plan={paidPlan}
                        onChange={(next) => {
                          if (next === 'lifetime') {
                            setPlusLifetimeSelected(true);
                          } else {
                            setPlusLifetimeSelected(false);
                            setMembershipInterval(next);
                          }
                        }}
                        prices={onboardingPickerPrices}
                        preview={!billingConfigured}
                        monthlyDisplayPrice={
                          paidPlan === 'plus' && plusMonthlyIntro.introApplied
                            ? plusMonthlyIntro.displayPrice
                            : undefined
                        }
                        monthlyCompareAtPrice={
                          paidPlan === 'plus' && plusMonthlyIntro.introApplied
                            ? plusMonthlyIntro.compareAtPrice
                            : undefined
                        }
                        monthlyDiscountBadge={
                          paidPlan === 'plus' && plusMonthlyIntro.introApplied
                            ? plusMonthlyIntro.discountBadge
                            : undefined
                        }
                        monthlySubtitle={
                          paidPlan === 'plus' && plusMonthlyIntro.introApplied
                            ? `Then ${plusMonthlyIntro.standardPrice}/mo`
                            : undefined
                        }
                        yearlyCompareAtPrice={
                          paidPlan === 'pro' && showProAnnualLaunch ? proYearBase.price : undefined
                        }
                        yearlyDiscountBadge={
                          paidPlan === 'pro' && showProAnnualLaunch ? '-25%' : undefined
                        }
                        yearlySubtitle={
                          paidPlan === 'pro' && showProAnnualLaunch
                            ? `Then ${proYearBase.price}/yr`
                            : undefined
                        }
                        lifetimeOption={
                          paidPlan === 'plus'
                            ? {
                                price: plusLifetimeCardPrice.price,
                                compareAtPrice: plusLifetimeCardPrice.compareAtPrice,
                                discountBadge: plusLifetimeCardPrice.discountBadge,
                                subtitle: showPlusLifetimeLaunch ? 'First 1,000' : 'One-time',
                              }
                            : undefined
                        }
                      />
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, textAlign: 'center' }]}>
                        {paidPlan === 'plus' && activeMembershipTerm === 'lifetime'
                          ? `${plusLifetimeCardPrice.price} one-time purchase for permanent Plus features.${billingConfigured ? '' : ' USD reference.'}`
                          : paidPlan === 'plus' && activeMembershipTerm === 'month' && plusMonthlyIntro.introApplied
                            ? `${plusMonthlyIntro.displayPrice} first month, then ${plusMonthlyIntro.standardPrice}/mo.${billingConfigured ? ' Store pricing applies at checkout.' : ' USD reference.'}`
                            : paidPlan === 'pro' && activeMembershipTerm === 'year' && showProAnnualLaunch
                              ? `$29.99 first year, then ${proYearBase.price}/yr (first 1,000).${billingConfigured ? '' : ' USD reference.'}`
                              : billingConfigured
                                ? 'Localized store pricing and renewal terms appear before you confirm checkout.'
                                : 'Prices are shown in USD as reference prices. Cancel anytime when live.'}
                      </Text>
                    </>
                  )}
                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      setShowPlanCompare((v) => !v);
                    }}
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.compareToggle,
                      {
                        backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Columns2 size={15} color={colors.textSecondary} strokeWidth={1.9} />
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600' }]}>
                      {showPlanCompare ? 'Hide full comparison' : 'Compare all plans'}
                    </Text>
                  </Pressable>
                  {showPlanCompare ? (
                    <PlanCompareCard
                      activePlan={membershipPlan}
                      interval={activeMembershipTerm}
                      prices={hasPaidMembership ? undefined : onboardingCardPrices}
                      onSelectPlan={(next) => {
                        setMembershipPlan(next);
                        if (next !== 'plus') setPlusLifetimeSelected(false);
                      }}
                    />
                  ) : null}
                </Animated.View>
              )}
            </KeyboardAwareScrollView>

            {/* Bottom action dock for Steps 2–5 */}
            <View style={[styles.footer, { borderTopColor: colors.hairline }]}>
              {step === 2 ? (
                <Button
                  title={showLogin ? 'Continue without signing in' : 'Continue'}
                  variant={showLogin ? 'secondary' : 'primary'}
                  disabled={submitting}
                  size="lg"
                  fullWidth
                  onPress={() => setStep(3)}
                  rightElement={
                    <ArrowRight
                      size={18}
                      color={showLogin ? colors.textPrimary : colors.onAccent}
                      strokeWidth={2.2}
                    />
                  }
                />
              ) : null}

              {step === 3 ? (
                <Button
                  title="Continue"
                  size="lg"
                  fullWidth
                  onPress={() => setStep(4)}
                  rightElement={<ArrowRight size={18} color={colors.onAccent} strokeWidth={2.2} />}
                />
              ) : null}

              {step === 4 ? (
                <View style={{ gap: 10 }}>
                  <Button
                    title="Continue"
                    size="lg"
                    fullWidth
                    disabled={submitting}
                    onPress={() => {
                      setSkipWallet(false);
                      setStep(5);
                    }}
                    rightElement={
                      <ArrowRight size={18} color={colors.onAccent} strokeWidth={2.2} />
                    }
                  />
                  <Button
                    title="Skip wallet setup for now"
                    variant="ghost"
                    size="sm"
                    fullWidth
                    disabled={submitting}
                    onPress={() => {
                      setSkipWallet(true);
                      setStep(5);
                    }}
                  />
                </View>
              ) : null}

              {step === 5 && <Button title="Continue" size="lg" fullWidth onPress={() => setStep(6)} />}

              {step === 6 && (
                <View style={{ gap: 8 }}>
                  {paidPlan && !hasPaidMembership && billingConfigured && selectedOffer && (
                    <Button
                      title={
                        paidPlan === 'plus'
                          ? activeMembershipTerm === 'lifetime'
                            ? 'Review Plus Lifetime'
                            : 'Review Plus'
                          : 'Review Pro'
                      }
                      variant="primary"
                      size="lg"
                      fullWidth
                      loading={submitting}
                      disabled={submitting}
                      onPress={() => handleFinish(skipWallet, paidPlan)}
                    />
                  )}
                  <Button
                    title={hasPaidMembership ? 'Finish setup' : 'Continue with Free'}
                    variant={
                      paidPlan && selectedOffer && billingConfigured && !hasPaidMembership
                        ? 'secondary'
                        : 'primary'
                    }
                    disabled={submitting}
                    size="lg"
                    fullWidth
                    loading={submitting}
                    onPress={() => handleFinish(skipWallet)}
                  />
                </View>
              )}
            </View>
          </>
        )}

        {/* Opaque full-screen loader overlay while OAuth code exchange is completing */}
        {oauthCompleting && !showRestoring ? (
          <View
            style={[
              StyleSheet.absoluteFill,
              styles.restoringWrap,
              { backgroundColor: colors.background, zIndex: 100 },
            ]}
            accessibilityLiveRegion="polite"
          >
            <BrandLogo size={46} />
            <ActivityIndicator size="small" color={colors.accent} style={{ marginTop: SPACING.md }} />
            <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary, marginTop: SPACING.sm }]}>
              Signing you in…
            </Text>
            <Text
              style={[
                TYPOGRAPHY.caption,
                { color: colors.textSecondary, textAlign: 'center', marginTop: 4, maxWidth: 260 },
              ]}
            >
              Checking your cloud backup and loading your wallets.
            </Text>
          </View>
        ) : null}
      </View>

      {/* Searchable currency picker for step 3 */}
      <CurrencyPickerDialog
        visible={currencyPickerOpen}
        value={baseCurrency}
        title="Reporting Currency"
        onSelect={(code) => setBaseCurrency(code)}
        onClose={() => setCurrencyPickerOpen(false)}
      />

      {/* Optional 6-digit PIN setup bottom sheet */}
      <BottomSheet
        visible={pinSheetOpen}
        onClose={() => {
          if (!pinBusy) setPinSheetOpen(false);
        }}
        title={pinConfigured ? 'Change 6-digit PIN' : 'Set a 6-digit PIN'}
      >
        <View style={{ gap: SPACING.md }}>
          <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
            Your PIN is stored encrypted on this device and unlocks Pochette if biometrics are
            unavailable.
          </Text>
          <InputField
            label="New 6-digit PIN"
            placeholder="••••••"
            keyboardType="number-pad"
            secureTextEntry
            maxLength={6}
            value={newPin}
            onChangeText={(t) => {
              setNewPin(t.replace(/\D/g, '').slice(0, 6));
              if (pinError) setPinError(null);
            }}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => confirmPinRef.current?.focus()}
          />
          <InputField
            ref={confirmPinRef}
            label="Confirm 6-digit PIN"
            placeholder="••••••"
            keyboardType="number-pad"
            secureTextEntry
            maxLength={6}
            value={confirmPin}
            onChangeText={(t) => {
              setConfirmPin(t.replace(/\D/g, '').slice(0, 6));
              if (pinError) setPinError(null);
            }}
            error={pinError}
            returnKeyType="done"
            onSubmitEditing={() => {
              void handleSavePin();
            }}
          />
          <Button
            title="Save PIN"
            loading={pinBusy}
            onPress={() => {
              void handleSavePin();
            }}
            fullWidth
            size="lg"
          />
        </View>
      </BottomSheet>

      {/* Terms & Conditions / Privacy Policy Reader Sheet */}
      <BottomSheet
        visible={legalDoc !== null}
        onClose={() => setLegalDoc(null)}
        title={legalDoc === 'privacy' ? 'Privacy Policy' : 'Terms & Conditions'}
      >
        <View style={{ gap: SPACING.md }}>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
            Effective Date: {LEGAL_EFFECTIVE_DATE} · Pochette Personal Finance
          </Text>
          {(legalDoc === 'privacy' ? PRIVACY_SECTIONS : TERMS_SECTIONS).map((sec) => (
            <View key={sec.title} style={{ gap: 4 }}>
              <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>{sec.title}</Text>
              <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>{sec.body}</Text>
            </View>
          ))}
          <Button
            title={termsAccepted ? 'Close' : 'I Agree'}
            size="lg"
            fullWidth
            onPress={() => {
              haptics.success();
              setTermsAccepted(true);
              setLegalDoc(null);
            }}
          />
        </View>
      </BottomSheet>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  restoringWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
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
  authScrollContent: {
    flexGrow: 1,
    paddingTop: SPACING.sm,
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
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingBottom: SPACING.xs,
  },
  accentRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  accentTile: {
    flexBasis: '22%',
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: RADII.sm,
    borderWidth: 1,
  },
  accentDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroStyleRow: {
    gap: 8,
    paddingVertical: 2,
  },
  heroStyleOption: {
    width: 88,
    alignItems: 'center',
    gap: 5,
    padding: 6,
    borderRadius: RADII.sm,
    borderWidth: 1,
  },
  heroStyleThumb: {
    width: '100%',
  },
  heroStyleThumbInner: {
    height: 36,
  },
  configRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.sm,
  },
  configIconWrap: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  configCopy: {
    flex: 1,
    gap: 2,
  },
  compareToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  footer: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
