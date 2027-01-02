import { useEffect, useState, type ReactNode } from 'react';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { Link, useLocalSearchParams } from 'expo-router';
import { CheckCircle2, ChevronRight, Columns2, Gift, Mail, Sparkles, Tag } from 'lucide-react-native';
import { contactHref, POCHETTE_EMAIL } from '@/constants/contact';
import { BillingPeriodPicker, type PickerTerm } from '@/membership/BillingPeriodPicker';
import { PlanCompareCard } from '@/membership/PlanCompare';
import { DevPlanPreviewBar } from '@/membership/DevPlanPreviewBar';
import {
  MembershipPlanPicker,
  type MembershipPlan,
  type PlanCardPriceDisplay,
  type PlanPrices,
} from '@/membership/PlanCards';
import {
  formatSubscriptionTerms,
  getProAddonProduct,
  getSubscriptionProduct,
  REFERRAL_SETUP_REWARD_DAYS,
  resolvePlusMonthlyOffer,
} from '@/membership/catalog';
import { getBillingAdapter } from '@/membership/billingAdapter';
import { isPaywallEnforced, useEntitlements } from '@/membership/access';
import {
  normalizePromoCode,
  redeemAccessCodeWithServer,
  validatePromoCodeWithServer,
  type PromoValidationResult,
} from '@/membership/promo';
import { billing, useMembership } from '@/membership/store';
import {
  previewPlusLifetimePrices,
  previewPrices,
  previewProAddonPrices,
  yearlySavingsPercent,
  type BillingInterval,
  type SubscriptionPrice,
} from '@/membership/offer';
import { Text, TextInput } from '@/components/Typography';
import { Badge, Button, Card, ScreenContainer } from '@/components/ui';
import { ResponsiveHeader } from '@/components/web/DesktopPage';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { openScreen } from '@/utils/openScreen';

const EASE_OUT_CUBIC = Easing.out(Easing.cubic);

function EntranceReveal({
  delay,
  offsetY = 18,
  duration = 400,
  reducedMotion,
  children,
}: {
  delay: number;
  offsetY?: number;
  duration?: number;
  reducedMotion: boolean;
  children: ReactNode;
}) {
  const progress = useSharedValue(reducedMotion ? 1 : 0);

  useEffect(() => {
    if (reducedMotion) {
      progress.set(1);
      return;
    }
    progress.set(withDelay(delay, withTiming(1, { duration, easing: EASE_OUT_CUBIC })));
  }, [delay, duration, progress, reducedMotion]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: interpolate(progress.value, [0, 1], [offsetY, 0]) }],
  }));

  return <Animated.View style={animStyle}>{children}</Animated.View>;
}

function CollapsiblePanel({
  open,
  reducedMotion,
  children,
}: {
  open: boolean;
  reducedMotion: boolean;
  children: ReactNode;
}) {
  const measuredHeight = useSharedValue(0);
  const progress = useSharedValue(open ? 1 : 0);

  useEffect(() => {
    progress.set(
      reducedMotion
        ? open ? 1 : 0
        : withTiming(open ? 1 : 0, { duration: 380, easing: Easing.inOut(Easing.cubic) }),
    );
  }, [open, progress, reducedMotion]);

  const containerStyle = useAnimatedStyle(() => {
    if (measuredHeight.value === 0) {
      return { height: open ? undefined : 0, opacity: progress.value, overflow: 'hidden' as const };
    }
    return {
      height: progress.value * measuredHeight.value,
      opacity: interpolate(progress.value, [0, 0.35, 1], [0, 0.5, 1]),
      overflow: 'hidden' as const,
      marginTop: progress.value > 0.01 ? 0 : -14,
    };
  });

  return (
    <Animated.View
      pointerEvents={open ? 'auto' : 'none'}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
      style={containerStyle}
    >
      <View
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          if (h > 0 && Math.abs(h - measuredHeight.value) > 1) {
            measuredHeight.set(h);
          }
        }}
        style={styles.collapsibleInner}
      >
        {children}
      </View>
    </Animated.View>
  );
}

function toSubscriptionPrice(
  offer?: { priceString: string; amountMicros: number; currencyCode: string },
): SubscriptionPrice | undefined {
  if (!offer) return undefined;
  return {
    price: offer.priceString,
    amountMicros: offer.amountMicros,
    currency: offer.currencyCode,
  };
}

function format12xMonthly(monthly?: SubscriptionPrice, locale?: string): string | undefined {
  if (!monthly || !/^[A-Z]{3}$/.test(monthly.currency)) return undefined;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: monthly.currency,
  }).format((monthly.amountMicros * 12) / 1_000_000);
}

export default function Membership() {
  const { colors, reducedMotion } = useTheme();
  const { busy, plus, pro, info, owner, offers, message } = useMembership();
  const {
    tier: currentPlan,
    hasPlusLifetime,
    canViewProAddon,
    proAddonActive,
    eligibleForPlusMonthlyIntro,
    billingConfigured,
    launchOffer,
    plusLifetimeLaunchOffer,
    storeOffers,
    promoCodesConfigured,
    temporaryGrant,
    verifiedEntitlements,
  } = useEntitlements();

  const { plan: requestedPlan, interval: requestedInterval } = useLocalSearchParams<{
    plan?: string;
    interval?: string;
  }>();
  const [chosenPlan, setPlan] = useState<MembershipPlan>();
  const [chosenInterval, setChosenInterval] = useState<BillingInterval>();
  const [plusLifetimeSelected, setPlusLifetimeSelected] = useState<boolean>();
  const [showCompare, setShowCompare] = useState(false);
  const [promoInput, setPromoInput] = useState('');
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoResult, setPromoResult] = useState<PromoValidationResult | null>(null);

  const plan =
    chosenPlan ?? (requestedPlan === 'pro' ? 'pro' : requestedPlan === 'free' ? 'free' : 'plus');
  const billingInterval: BillingInterval =
    chosenInterval ?? (requestedInterval === 'month' ? 'month' : 'year');
  const isPlusLifetime =
    plusLifetimeSelected ?? requestedInterval === 'lifetime';
  const paidPlan = plan === 'free' ? null : plan;
  const activeTerm: PickerTerm = plan === 'plus' && isPlusLifetime ? 'lifetime' : billingInterval;

  const locale = billingConfigured ? undefined : 'en-US';

  // Plus prices (localized if billing connected, USD reference otherwise)
  const plusMonthStoreOffer = storeOffers.pochette_plus_monthly;
  const plusMonthlyOffer = resolvePlusMonthlyOffer({
    isEligibleNewSubscriber: eligibleForPlusMonthlyIntro,
    billingConfigured,
    storeOffer: plusMonthStoreOffer,
  });
  const plusMonth: SubscriptionPrice = {
    price: plusMonthlyOffer.standardPrice,
    amountMicros: plusMonthlyOffer.standardAmountMicros,
    currency: plusMonthlyOffer.currencyCode,
  };
  const plusYear =
    (billingConfigured ? toSubscriptionPrice(storeOffers.pochette_plus_yearly) ?? offers.plus?.year : undefined) ??
    previewPrices.plus.year;
  const plusYearPct = yearlySavingsPercent(plusMonth, plusYear);

  // Plus Lifetime (shows $29.99 launch vs $39.99 standard when eligible or previewing USD reference)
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
    subline: showPlusLifetimeLaunch
      ? 'Permanent Plus (first 1,000)'
      : 'Permanent Plus access',
  };

  // Pro prices (either Pro Add-on for Plus Lifetime owners OR standard Pro)
  const proMonthBase = canViewProAddon
    ? (billingConfigured ? toSubscriptionPrice(storeOffers.pochette_pro_addon_monthly) : undefined) ??
      previewProAddonPrices.month
    : (billingConfigured ? toSubscriptionPrice(storeOffers.pochette_pro_monthly) ?? offers.pro?.month : undefined) ??
      previewPrices.pro.month;
  const proYearBase = canViewProAddon
    ? (billingConfigured ? toSubscriptionPrice(storeOffers.pochette_pro_addon_yearly) : undefined) ??
      previewProAddonPrices.year
    : (billingConfigured ? toSubscriptionPrice(storeOffers.pochette_pro_yearly) ?? offers.pro?.year : undefined) ??
      previewPrices.pro.year;
  const proYearRegularPct = yearlySavingsPercent(proMonthBase, proYearBase);

  // Pro Annual Launch Offer ($29.99 first year vs $39.99 standard -> -25%)
  const showProAnnualLaunch =
    !canViewProAddon && (!billingConfigured || launchOffer.state === 'eligible');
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
        compareAtPrice: format12xMonthly(proMonthBase, locale),
        discountBadge: proYearRegularPct ? `-${proYearRegularPct}%` : undefined,
        periodLabel: '/yr',
      };

  const cardPrices: PlanPrices = {
    plus: {
      month: plusMonthlyOffer.introApplied
        ? {
            price: plusMonthlyOffer.displayPrice,
            amountMicros: plusMonthlyOffer.displayAmountMicros,
            currency: plusMonthlyOffer.currencyCode,
            compareAtPrice: plusMonthlyOffer.compareAtPrice,
            discountBadge: plusMonthlyOffer.discountBadge,
            periodLabel: '/1st mo',
            subline: `Then ${plusMonthlyOffer.standardPrice}/mo`,
          }
        : { ...plusMonth, periodLabel: '/mo' },
      year: {
        ...plusYear,
        compareAtPrice: format12xMonthly(plusMonth, locale),
        discountBadge: plusYearPct ? `-${plusYearPct}%` : undefined,
        periodLabel: '/yr',
      },
      lifetime: plusLifetimeCardPrice,
    },
    pro: {
      month: {
        ...proMonthBase,
        periodLabel: '/mo',
        subline: canViewProAddon ? 'Plus Lifetime owner add-on' : undefined,
      },
      year: proAnnualCardPrice,
    },
  };

  const pickerPrices: Partial<Record<BillingInterval, SubscriptionPrice>> =
    paidPlan === 'pro'
      ? {
          month: proMonthBase,
          year: showProAnnualLaunch
            ? { price: '$29.99', amountMicros: 29_990_000, currency: 'USD' }
            : proYearBase,
        }
      : { month: plusMonth, year: plusYear };

  const selectedProductId =
    plan === 'plus' && activeTerm === 'lifetime'
      ? 'pochette_plus_lifetime'
      : plan === 'pro' && canViewProAddon
        ? getProAddonProduct(billingInterval).id
        : paidPlan
          ? getSubscriptionProduct(paidPlan, billingInterval).id
          : null;

  const selectedStoreOffer = selectedProductId ? storeOffers[selectedProductId] : undefined;
  const legacyOffer =
    paidPlan && activeTerm !== 'lifetime' ? offers[paidPlan]?.[activeTerm] : undefined;
  const checkoutReady =
    billingConfigured && Boolean(owner) && Boolean(selectedStoreOffer || legacyOffer);

  const membership = pro ?? plus;
  const activeVerifiedPro = verifiedEntitlements.find(
    (e) => e.source === 'billing_provider' && e.tier === 'pro',
  );
  const hasActivePaidNonLifetime =
    isPaywallEnforced() && currentPlan !== 'free' && !temporaryGrant && !hasPlusLifetime;
  const isCurrent =
    plan === currentPlan || (plan === 'plus' && hasPlusLifetime && currentPlan === 'pro');
  const store =
    Platform.OS === 'ios' ? 'App Store' : Platform.OS === 'android' ? 'Google Play' : 'your store';
  const expiryIso =
    (plan === 'pro' ? activeVerifiedPro?.expiresAt : undefined) ??
    membership?.expirationDate ??
    temporaryGrant?.expiresAt;
  const date = expiryIso ? new Date(expiryIso).toLocaleDateString() : undefined;

  const status =
    plan === 'plus' && hasPlusLifetime
      ? 'Lifetime'
      : plan === 'pro' && canViewProAddon
        ? proAddonActive
          ? 'Add-on active'
          : 'Lifetime owner rate'
        : isCurrent
          ? temporaryGrant && currentPlan === temporaryGrant.tier
            ? `Reward · ${temporaryGrant.remainingDays}d left`
            : date
              ? (membership?.willRenew || activeVerifiedPro?.willRenew ? 'Renews ' : 'Until ') + date
              : 'Current plan'
          : undefined;

  const managementURL = info?.managementURL ?? activeVerifiedPro?.managementUrl;
  const manage =
    billingConfigured &&
    Boolean(managementURL) &&
    /^https:\/\/(apps\.apple\.com|play\.google\.com)\//.test(managementURL ?? '');

  const adapter = getBillingAdapter();
  const secondary = { color: colors.textSecondary };
  const footerLinks = [
    ...(billingConfigured && adapter.supportsRestore && owner
      ? [{ key: 'restore', label: 'Restore purchases', onPress: () => void billing('restore'), disabled: busy }]
      : []),
    { key: 'terms', label: 'Terms', onPress: () => openScreen('/settings/terms'), disabled: false },
    { key: 'privacy', label: 'Privacy', onPress: () => openScreen('/settings/privacy'), disabled: false },
  ];

  const handleValidatePromo = async () => {
    if (!paidPlan || !promoInput.trim()) return;
    setPromoBusy(true);
    setPromoResult(null);

    // 1. Check server-verified tester/family access codes first (Pro / Plus grants).
    const accessRes = await redeemAccessCodeWithServer(promoInput);
    if (accessRes.ok && accessRes.outcome === 'redeemed') {
      setPromoInput('');
      setPromoResult({
        outcome: 'valid',
        code: normalizePromoCode(promoInput),
        message: accessRes.message,
        checkoutRedeemable: false,
      });
      await billing('refresh');
      setPromoBusy(false);
      return;
    }
    if (accessRes.outcome !== 'not_found') {
      setPromoBusy(false);
      setPromoResult({
        outcome:
          accessRes.outcome === 'already_used' ||
          accessRes.outcome === 'expired' ||
          accessRes.outcome === 'exhausted' ||
          accessRes.outcome === 'rate_limited' ||
          accessRes.outcome === 'unauthenticated' ||
          accessRes.outcome === 'unavailable'
            ? accessRes.outcome
            : 'invalid',
        code: normalizePromoCode(promoInput),
        message: accessRes.message,
        checkoutRedeemable: false,
      });
      return;
    }

    // 2. Otherwise fall back to checkout discount promo validation.
    const res = await validatePromoCodeWithServer({
      code: promoInput,
      targetPlan: paidPlan,
      purchaseType:
        activeTerm === 'lifetime'
          ? 'one_time'
          : activeTerm === 'year'
            ? 'subscription_yearly'
            : 'subscription_monthly',
      launchOfferApplied:
        (plan === 'pro' && activeTerm === 'year' && showProAnnualLaunch) ||
        (plan === 'plus' && activeTerm === 'lifetime' && showPlusLifetimeLaunch),
      introOfferApplied:
        plan === 'plus' && activeTerm === 'month' && plusMonthlyOffer.introApplied,
    });
    setPromoBusy(false);
    setPromoResult(res);
  };

  const ctaTitle = checkoutReady
    ? activeTerm === 'lifetime'
      ? 'Buy Plus Lifetime'
      : canViewProAddon && plan === 'pro'
        ? 'Add Pro to Lifetime'
        : `Subscribe to ${plan === 'pro' ? 'Pro' : 'Plus'}`
    : billingConfigured && !owner
      ? 'Sign in to continue'
      : 'Purchases coming soon';

  const compactTerms =
    activeTerm === 'lifetime'
      ? billingConfigured
        ? 'One-time purchase · Includes permanent Plus features; Pro features are billed separately.'
        : 'One-time permanent Plus access. Pro is separate. USD reference.'
      : plan === 'pro' && canViewProAddon
        ? billingConfigured
          ? `Renews automatically in ${store}. Cancel anytime; your permanent Plus Lifetime remains.`
          : 'Plus Lifetime owner add-on. Canceling keeps Lifetime. USD reference.'
        : !billingConfigured && paidPlan
          ? paidPlan === 'plus' && billingInterval === 'month' && plusMonthlyOffer.introApplied
            ? `${plusMonthlyOffer.displayPrice} first month, then ${plusMonthlyOffer.standardPrice}/mo (USD reference).`
            : paidPlan === 'pro' && billingInterval === 'year' && showProAnnualLaunch
              ? `$29.99 first year, then ${proYearBase.price}/yr (first 1,000 · USD reference).`
              : `${
                  paidPlan === 'pro'
                    ? billingInterval === 'year'
                      ? `${proYearBase.price}/yr`
                      : `${proMonthBase.price}/mo`
                    : billingInterval === 'year'
                      ? `${plusYear.price}/yr`
                      : `${plusMonth.price}/mo`
                } (USD reference). Cancel anytime when live.`
          : paidPlan
            ? formatSubscriptionTerms({
                plan: paidPlan,
                interval: billingInterval,
                storeName: store,
                localizedPrice:
                  paidPlan === 'plus' && billingInterval === 'month'
                    ? plusMonthlyOffer.standardPrice
                    : selectedStoreOffer?.priceString ?? legacyOffer?.price,
                introOfferActive:
                  paidPlan === 'plus' && billingInterval === 'month' && plusMonthlyOffer.introApplied,
                localizedIntroPrice:
                  paidPlan === 'plus' && billingInterval === 'month' && plusMonthlyOffer.introApplied
                    ? plusMonthlyOffer.displayPrice
                    : undefined,
                launchOfferActive:
                  paidPlan === 'pro' && billingInterval === 'year' && showProAnnualLaunch,
                billingConfigured,
              })
            : '';

  return (
    <ScreenContainer scroll cloudRefresh={false} maxWidth={540}>
      <ResponsiveHeader title="Membership" backFallback="/settings" maxWidth={540} />
      <View style={styles.content}>
        {temporaryGrant ? (
          <Card padding="sm" style={styles.grantBanner}>
            <View style={styles.grantHeader}>
              <Sparkles size={15} color={colors.accent} strokeWidth={2} />
              <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600', flex: 1 }]}>
                Temporary {temporaryGrant.tier === 'pro' ? 'Pro' : 'Plus'} active until{' '}
                {new Date(temporaryGrant.expiresAt).toLocaleDateString()}
              </Text>
              <Badge label={`${temporaryGrant.remainingDays}d left`} tone="accent" />
            </View>
          </Card>
        ) : null}

        <MembershipPlanPicker
          plan={plan}
          onChange={(next) => {
            setPlan(next);
            setPromoResult(null);
          }}
          status={status}
          prices={
            hasActivePaidNonLifetime ||
            (plan === 'plus' && hasPlusLifetime) ||
            (plan === 'pro' && proAddonActive)
              ? undefined
              : cardPrices
          }
          interval={activeTerm}
          preview={!billingConfigured}
        />

        <EntranceReveal delay={160} reducedMotion={reducedMotion}>
          <View style={styles.actionsGroup}>
            {plan === 'plus' && hasPlusLifetime && (
              <Card padding="md" style={styles.ownedCard}>
                <View style={styles.grantHeader}>
                  <CheckCircle2 size={16} color={colors.accent} strokeWidth={2.2} />
                  <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600', flex: 1 }]}>
                    Plus Lifetime active
                  </Text>
                  <Badge label="Permanent" tone="accent" />
                </View>
                <Text style={[TYPOGRAPHY.caption, secondary]}>
                  Permanent Plus features unlocked. Need AI, Voice &amp; Smart Capture?
                </Text>
                {!proAddonActive ? (
                  <Button
                    title="View Pro Add-on ($1.69/mo)"
                    variant="secondary"
                    size="sm"
                    onPress={() => setPlan('pro')}
                    fullWidth
                  />
                ) : null}
              </Card>
            )}

            {plan === 'pro' && proAddonActive && canViewProAddon && (
              <Card padding="md" style={styles.ownedCard}>
                <View style={styles.grantHeader}>
                  <CheckCircle2 size={16} color={colors.accent} strokeWidth={2.2} />
                  <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600', flex: 1 }]}>
                    Pro Add-on active{date ? ` · until ${date}` : ''}
                  </Text>
                </View>
                <Text style={[TYPOGRAPHY.caption, secondary]}>
                  If canceled or expired, your permanent Plus Lifetime remains active.
                </Text>
              </Card>
            )}

            {paidPlan &&
              !hasActivePaidNonLifetime &&
              !(plan === 'plus' && hasPlusLifetime) &&
              !(plan === 'pro' && proAddonActive) && (
                <View style={styles.section}>
                  <BillingPeriodPicker
                    interval={activeTerm}
                    plan={paidPlan}
                    onChange={(next) => {
                      if (next === 'lifetime') {
                        setPlusLifetimeSelected(true);
                      } else {
                        setPlusLifetimeSelected(false);
                        setChosenInterval(next);
                      }
                      setPromoResult(null);
                    }}
                    prices={pickerPrices}
                    disabled={busy}
                    preview={!billingConfigured}
                    monthlyDisplayPrice={
                      plan === 'plus' && plusMonthlyOffer.introApplied
                        ? plusMonthlyOffer.displayPrice
                        : undefined
                    }
                    monthlyCompareAtPrice={
                      plan === 'plus' && plusMonthlyOffer.introApplied
                        ? plusMonthlyOffer.compareAtPrice
                        : undefined
                    }
                    monthlyDiscountBadge={
                      plan === 'plus' && plusMonthlyOffer.introApplied
                        ? plusMonthlyOffer.discountBadge
                        : undefined
                    }
                    monthlySubtitle={
                      plan === 'plus' && plusMonthlyOffer.introApplied
                        ? `Then ${plusMonthlyOffer.standardPrice}/mo`
                        : undefined
                    }
                    yearlyCompareAtPrice={
                      plan === 'pro' && showProAnnualLaunch ? proYearBase.price : undefined
                    }
                    yearlyDiscountBadge={
                      plan === 'pro' && showProAnnualLaunch ? '-25%' : undefined
                    }
                    yearlySubtitle={
                      plan === 'pro' && showProAnnualLaunch
                        ? `Then ${proYearBase.price}/yr`
                        : undefined
                    }
                    lifetimeOption={
                      plan === 'plus'
                        ? {
                            price: plusLifetimeCardPrice.price,
                            compareAtPrice: plusLifetimeCardPrice.compareAtPrice,
                            discountBadge: plusLifetimeCardPrice.discountBadge,
                            subtitle: showPlusLifetimeLaunch ? 'First 1,000' : 'One-time',
                          }
                        : undefined
                    }
                  />

                  <Button
                    title={ctaTitle}
                    variant={checkoutReady ? 'primary' : 'secondary'}
                    disabled={!checkoutReady && !(billingConfigured && !owner)}
                    loading={busy}
                    onPress={() => {
                      if (billingConfigured && !owner) {
                        openScreen('/settings/sync');
                        return;
                      }
                      if (checkoutReady && selectedProductId) {
                        void billing('buy', activeTerm, paidPlan, selectedProductId);
                      }
                    }}
                    fullWidth
                  />

                  <Animated.View
                    key={`${plan}-${activeTerm}-${compactTerms}`}
                    entering={reducedMotion ? undefined : FadeIn.duration(180).easing(EASE_OUT_CUBIC)}
                  >
                    <Text style={[TYPOGRAPHY.caption, styles.termsLine, secondary]}>
                      {compactTerms}
                    </Text>
                  </Animated.View>

                  {promoCodesConfigured && (
                    <View style={styles.promoRow}>
                      <Tag size={14} color={colors.textTertiary} />
                      <TextInput
                        value={promoInput}
                        onChangeText={(val) => {
                          setPromoInput(normalizePromoCode(val));
                          if (promoResult) setPromoResult(null);
                        }}
                        placeholder="Promo code"
                        placeholderTextColor={colors.textTertiary}
                        autoCapitalize="characters"
                        autoCorrect={false}
                        style={[
                          styles.promoInput,
                          {
                            color: colors.textPrimary,
                            backgroundColor: colors.surfaceSubtle,
                            borderColor: colors.border,
                          },
                        ]}
                      />
                      <Button
                        title="Apply"
                        variant="secondary"
                        size="sm"
                        loading={promoBusy}
                        disabled={!promoInput.trim() || promoBusy}
                        onPress={() => void handleValidatePromo()}
                      />
                    </View>
                  )}
                  {promoResult ? (
                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        { color: promoResult.outcome === 'valid' ? colors.accent : colors.expense },
                      ]}
                    >
                      {promoResult.message}
                    </Text>
                  ) : null}
                </View>
              )}

            {manage && managementURL && (
              <Button
                title="Manage subscription"
                variant="secondary"
                onPress={() => void Linking.openURL(managementURL)}
                fullWidth
              />
            )}

            {/* Clean native Invite Friends row */}
            <Pressable
              onPress={() => openScreen('/settings/referrals')}
              accessibilityRole="button"
              accessibilityLabel={`Invite friends, earn ${REFERRAL_SETUP_REWARD_DAYS} days of Plus`}
              style={({ pressed }) => [
                styles.referralLinkRow,
                {
                  borderColor: colors.border,
                  backgroundColor: pressed ? colors.surfacePressed : colors.surface,
                },
              ]}
            >
              <View style={[styles.referralIconBox, { backgroundColor: colors.surfaceSubtle }]}>
                <Gift size={16} color={colors.accent} strokeWidth={2} />
              </View>
              <View style={styles.referralTextCol}>
                <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                  Invite friends
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                  Both unlock {REFERRAL_SETUP_REWARD_DAYS} days of Plus free
                </Text>
              </View>
              <ChevronRight size={16} color={colors.textTertiary} />
            </Pressable>

            {/* Side-by-Side Plan Comparison Toggle & Smooth Collapsible Table */}
            <Pressable
              onPress={() => setShowCompare((v) => !v)}
              accessibilityRole="button"
              accessibilityState={{ expanded: showCompare }}
              style={({ pressed }) => [
                styles.compareToggle,
                {
                  backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              <Columns2
                size={15}
                color={colors.textSecondary}
                strokeWidth={2}
              />
              <Text
                style={[
                  TYPOGRAPHY.callout,
                  {
                    color: colors.textPrimary,
                    fontWeight: '600',
                  },
                ]}
              >
                {showCompare ? 'Hide comparison' : 'Compare plans side by side'}
              </Text>
            </Pressable>

            <CollapsiblePanel open={showCompare} reducedMotion={reducedMotion}>
              <PlanCompareCard
                activePlan={plan}
                interval={activeTerm}
                prices={cardPrices}
                onSelectPlan={(next) => setPlan(next)}
              />
            </CollapsiblePanel>

            {message && (
              <Text accessibilityRole="alert" style={[TYPOGRAPHY.caption, secondary, { textAlign: 'center' }]}>
                {message}
              </Text>
            )}
          </View>
        </EntranceReveal>

        {__DEV__ ? <DevPlanPreviewBar /> : null}

        <EntranceReveal delay={240} offsetY={12} duration={340} reducedMotion={reducedMotion}>
          <View style={styles.footerBlock}>
            <View style={styles.supportRow}>
              <Mail size={13} color={colors.textTertiary} strokeWidth={2} />
              <Link
                href={contactHref('support', 'Pochette membership support')}
                accessibilityRole="link"
                accessibilityLabel={`Email support at ${POCHETTE_EMAIL.support}`}
                asChild
              >
                <Pressable hitSlop={6}>
                  <Text
                    style={[
                      TYPOGRAPHY.caption,
                      {
                        color: colors.textSecondary,
                        textDecorationLine: 'underline',
                      },
                    ]}
                  >
                    {POCHETTE_EMAIL.support}
                  </Text>
                </Pressable>
              </Link>
            </View>

            <View style={styles.footer}>
              {footerLinks.map((item, idx) => (
                <View key={item.key} style={styles.footerItem}>
                  {idx > 0 && <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>·</Text>}
                  <Pressable
                    accessibilityRole="link"
                    disabled={item.disabled}
                    hitSlop={8}
                    onPress={item.onPress}
                    style={({ pressed }) => [styles.footerLink, pressed && { opacity: 0.55 }]}
                  >
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>{item.label}</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          </View>
        </EntranceReveal>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: {
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
    gap: 16,
    paddingTop: 10,
    paddingBottom: 28,
  },
  actionsGroup: { gap: 14 },
  section: { gap: 12 },
  grantBanner: { gap: 4 },
  grantHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ownedCard: { gap: 8 },
  termsLine: { textAlign: 'center', lineHeight: 17, paddingHorizontal: 4 },
  promoRow: { flexDirection: 'row', gap: SPACING.xs, alignItems: 'center' },
  promoInput: {
    flex: 1,
    minHeight: 40,
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingHorizontal: SPACING.sm + 2,
    fontSize: 14,
    fontWeight: '600',
  },
  referralLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: RADII.lg,
    borderWidth: 1,
  },
  referralIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  referralTextCol: {
    flex: 1,
    gap: 1,
  },
  collapsibleInner: {
    width: '100%',
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  compareToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  footerBlock: { alignItems: 'center', gap: 6, paddingTop: 4 },
  supportRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2 },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  footerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  footerLink: {
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
});
