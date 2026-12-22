import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  LinearTransition,
} from 'react-native-reanimated';
import { Check } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import {
  billingIntervals,
  monthlyEquivalent,
  yearlySavingsPercent,
  type BillingInterval,
  type PaidPlan,
  type SubscriptionPrice,
} from './offer';

export type PickerTerm = BillingInterval | 'lifetime';

export interface LifetimePickerOption {
  readonly price: string;
  readonly compareAtPrice?: string;
  readonly discountBadge?: string;
  readonly subtitle: string;
}

interface BillingTileData {
  readonly key: PickerTerm;
  readonly title: string;
  readonly price: string;
  readonly periodSuffix: string;
  readonly compareAtPrice?: string;
  readonly badge?: string;
  readonly subtitle: string;
  readonly accentPrice: boolean;
}

export function BillingPeriodPicker({
  interval,
  onChange,
  prices,
  plan,
  disabled = false,
  preview = false,
  monthlyDisplayPrice,
  monthlyCompareAtPrice,
  monthlyDiscountBadge,
  monthlySubtitle,
  yearlyCompareAtPrice,
  yearlyDiscountBadge,
  yearlySubtitle,
  lifetimeOption,
}: {
  interval: PickerTerm;
  onChange: (interval: PickerTerm) => void;
  prices?: Partial<Record<BillingInterval, SubscriptionPrice>>;
  plan: PaidPlan;
  disabled?: boolean;
  preview?: boolean;
  monthlyDisplayPrice?: string;
  monthlyCompareAtPrice?: string;
  monthlyDiscountBadge?: string;
  monthlySubtitle?: string;
  yearlyCompareAtPrice?: string;
  yearlyDiscountBadge?: string;
  yearlySubtitle?: string;
  lifetimeOption?: LifetimePickerOption;
}) {
  const { colors, isDark, reducedMotion } = useTheme();
  const locale = preview ? 'en-US' : undefined;
  const isPro = plan === 'pro';
  const accentInk = isPro
    ? isDark
      ? '#E5C789'
      : '#8A6118'
    : isDark
      ? '#D5DFED'
      : '#48566A';
  const badgeBg = isPro
    ? isDark
      ? 'rgba(229, 199, 137, 0.16)'
      : 'rgba(138, 97, 24, 0.12)'
    : isDark
      ? 'rgba(213, 223, 237, 0.14)'
      : 'rgba(72, 86, 106, 0.10)';
  const computedSavingsPct = yearlySavingsPercent(prices?.month, prices?.year);
  const annualBadge =
    yearlyDiscountBadge ?? (computedSavingsPct ? `-${computedSavingsPct}%` : undefined);
  const yearlyMonthly = prices?.year ? monthlyEquivalent(prices.year, locale) : undefined;
  const annualCompareAt =
    yearlyCompareAtPrice ??
    (prices?.month && prices?.year && computedSavingsPct
      ? new Intl.NumberFormat(locale, {
          style: 'currency',
          currency: prices.month.currency,
        }).format((prices.month.amountMicros * 12) / 1_000_000)
      : undefined);

  const tiles: BillingTileData[] = billingIntervals.map((term) => {
    const isYearly = term === 'year';
    const price = prices?.[term];
    const shownPrice = !isYearly && monthlyDisplayPrice ? monthlyDisplayPrice : (price?.price ?? '');
    return {
      key: term,
      title: isYearly ? 'Yearly' : 'Monthly',
      price: shownPrice,
      periodSuffix: isYearly ? '/yr' : monthlyDisplayPrice ? '/1st mo' : '/mo',
      compareAtPrice: isYearly ? annualCompareAt : monthlyCompareAtPrice,
      badge: isYearly ? annualBadge : monthlyDiscountBadge,
      subtitle: isYearly
        ? yearlySubtitle ?? (yearlyMonthly ? `${yearlyMonthly}/mo` : 'Billed yearly')
        : monthlySubtitle ?? 'Flexible',
      accentPrice: isYearly || Boolean(monthlyDisplayPrice),
    };
  });

  if (lifetimeOption) {
    tiles.push({
      key: 'lifetime',
      title: 'Lifetime',
      price: lifetimeOption.price,
      periodSuffix: '',
      compareAtPrice: lifetimeOption.compareAtPrice,
      badge: lifetimeOption.discountBadge,
      subtitle: lifetimeOption.subtitle,
      accentPrice: true,
    });
  }

  const isThreeCol = tiles.length === 3;
  const tileLayout = reducedMotion
    ? undefined
    : LinearTransition.duration(220).easing(Easing.out(Easing.cubic));

  return (
    <View style={styles.section}>
      <View
        style={[styles.choices, isThreeCol && styles.choicesCompact]}
        accessibilityRole="radiogroup"
      >
        {tiles.map((tile) => {
          const selected = tile.key === interval;
          return (
            <Animated.View
              key={tile.key}
              layout={tileLayout}
              entering={
                reducedMotion
                  ? undefined
                  : FadeIn.duration(200).easing(Easing.out(Easing.cubic))
              }
              exiting={
                reducedMotion
                  ? undefined
                  : FadeOut.duration(150).easing(Easing.out(Easing.cubic))
              }
              style={styles.choiceWrap}
            >
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: selected, disabled }}
                accessibilityLabel={`${tile.title}, ${tile.price}${tile.periodSuffix}${tile.badge ? `, ${tile.badge}` : ''}`}
                disabled={disabled}
                onPress={() => {
                  if (selected) return;
                  haptics.selection();
                  onChange(tile.key);
                }}
                style={({ pressed }) => [
                  styles.choice,
                  isThreeCol && styles.choiceCompact,
                  {
                    backgroundColor: pressed
                      ? colors.surfacePressed
                      : selected
                        ? colors.surfaceElevated
                        : colors.surfaceSubtle,
                    borderColor: selected ? accentInk : colors.border,
                  },
                ]}
              >
                <View style={styles.choiceHeading}>
                  <Text
                    style={[
                      isThreeCol ? TYPOGRAPHY.caption : TYPOGRAPHY.bodyMedium,
                      styles.label,
                      { color: colors.textPrimary, fontWeight: '600' },
                    ]}
                    numberOfLines={1}
                  >
                    {tile.title}
                  </Text>
                  {selected ? (
                    <Check color={accentInk} size={isThreeCol ? 13 : 16} strokeWidth={2.6} />
                  ) : null}
                </View>

                <Animated.View
                  key={`${plan}-${tile.key}-${tile.price}-${tile.badge ?? ''}`}
                  entering={
                    reducedMotion
                      ? undefined
                      : FadeIn.duration(180).easing(Easing.out(Easing.cubic))
                  }
                  style={styles.tileContent}
                >
                  {tile.price ? (
                    <View style={styles.priceStack}>
                      <View style={styles.priceRow}>
                        {tile.compareAtPrice ? (
                          <Text
                            style={[
                              styles.strike,
                              {
                                color: colors.textTertiary,
                                fontSize: isThreeCol ? 11 : 12,
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {tile.compareAtPrice}
                          </Text>
                        ) : null}
                        {tile.badge ? (
                          <View style={[styles.saveBadge, { backgroundColor: badgeBg }]}>
                            <Text style={[styles.saveBadgeText, { color: accentInk }]}>
                              {tile.badge}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Text
                        style={[
                          isThreeCol ? TYPOGRAPHY.callout : TYPOGRAPHY.bodyMedium,
                          {
                            color: tile.accentPrice ? accentInk : colors.textPrimary,
                            fontWeight: '700',
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {tile.price}
                        {tile.periodSuffix ? (
                          <Text
                            style={[
                              TYPOGRAPHY.caption,
                              { color: colors.textSecondary, fontWeight: '400', fontSize: isThreeCol ? 10.5 : 12 },
                            ]}
                          >
                            {tile.periodSuffix}
                          </Text>
                        ) : null}
                      </Text>
                    </View>
                  ) : null}

                  <Text
                    style={[
                      TYPOGRAPHY.caption,
                      { color: colors.textSecondary, fontSize: isThreeCol ? 10.5 : 12 },
                    ]}
                    numberOfLines={1}
                  >
                    {tile.subtitle}
                  </Text>
                </Animated.View>
              </Pressable>
            </Animated.View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  choices: { flexDirection: 'row', gap: 10 },
  choicesCompact: { gap: 8 },
  choiceWrap: { flex: 1 },
  choice: {
    flex: 1,
    justifyContent: 'space-between',
    gap: 5,
    minHeight: 88,
    paddingVertical: 11,
    paddingHorizontal: 13,
    borderWidth: 1.25,
    borderRadius: 16,
    borderCurve: 'continuous',
  },
  tileContent: {
    gap: 3,
  },
  choiceCompact: {
    minHeight: 92,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 14,
  },
  choiceHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 4,
    minHeight: 18,
  },
  label: { flexShrink: 1 },
  priceStack: { gap: 2 },
  priceRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'nowrap', gap: 4, minHeight: 17 },
  strike: { textDecorationLine: 'line-through' },
  saveBadge: { paddingHorizontal: 5, paddingVertical: 1.5, borderRadius: 999 },
  saveBadgeText: { fontSize: 10, lineHeight: 12, fontWeight: '700' },
});
