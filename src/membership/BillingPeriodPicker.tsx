import { Pressable, StyleSheet, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import {
  billingIntervals,
  monthlyEquivalent,
  yearlySavings,
  yearlySavingsPercent,
  type BillingInterval,
  type PaidPlan,
  type SubscriptionPrice,
} from './offer';

export function BillingPeriodPicker({ interval, onChange, prices, plan, disabled = false, preview = false }: {
  interval: BillingInterval;
  onChange: (interval: BillingInterval) => void;
  prices?: Partial<Record<BillingInterval, SubscriptionPrice>>;
  plan: PaidPlan;
  disabled?: boolean;
  preview?: boolean;
}) {
  const { colors, isDark } = useTheme();
  const locale = preview ? 'en-US' : undefined;
  const isPro = plan === 'pro';
  const accentInk = isPro
    ? (isDark ? '#E5C789' : '#8A6118')
    : (isDark ? '#D5DFED' : '#48566A');
  const badgeBg = isPro
    ? (isDark ? 'rgba(229, 199, 137, 0.16)' : 'rgba(138, 97, 24, 0.12)')
    : (isDark ? 'rgba(213, 223, 237, 0.14)' : 'rgba(72, 86, 106, 0.10)');
  const savings = yearlySavings(prices?.month, prices?.year, locale);
  const savingsPct = yearlySavingsPercent(prices?.month, prices?.year);
  const yearlyMonthly = prices?.year ? monthlyEquivalent(prices.year, locale) : undefined;

  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Billing period</Text>
      <View style={styles.choices} accessibilityRole="radiogroup">
        {billingIntervals.map(term => {
          const selected = term === interval;
          const isYearly = term === 'year';
          const title = isYearly ? 'Yearly' : 'Monthly';
          const price = prices?.[term];
          return (
            <Pressable
              key={term}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected, disabled }}
              accessibilityLabel={
                price
                  ? `${title}, ${price.price} billed ${title.toLowerCase()}${isYearly && savingsPct ? `, save ${savingsPct}%` : ''}`
                  : title
              }
              disabled={disabled}
              onPress={() => {
                if (selected) return;
                haptics.selection();
                onChange(term);
              }}
              style={({ pressed }) => [styles.choice, {
                backgroundColor: pressed ? colors.surfacePressed : selected ? colors.surfaceElevated : colors.surfaceSubtle,
                borderColor: selected ? accentInk : colors.border,
              }]}
            >
              <View style={styles.choiceHeading}>
                <View style={styles.titleRow}>
                  <Text style={[TYPOGRAPHY.bodyMedium, styles.label, { color: colors.textPrimary }]}>{title}</Text>
                  {isYearly && !!savingsPct && (
                    <View style={[styles.saveBadge, { backgroundColor: badgeBg }]}>
                      <Text style={[styles.saveBadgeText, { color: accentInk }]}>-{savingsPct}%</Text>
                    </View>
                  )}
                </View>
                {selected && (
                  <Check color={accentInk} size={17} strokeWidth={2.4} />
                )}
              </View>
              {price && (
                <Text style={[TYPOGRAPHY.bodyMedium, { color: isYearly ? accentInk : colors.textPrimary }]}>
                  {price.price}
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    {isYearly ? '/yr' : '/mo'}
                  </Text>
                </Text>
              )}
              {isYearly && yearlyMonthly ? (
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                  Just {yearlyMonthly}/mo
                </Text>
              ) : !isYearly ? (
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                  Flexible monthly
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {!!savings && (
        <Text style={[TYPOGRAPHY.caption, styles.savingsText, { color: colors.textSecondary }]}>
          Save <Text style={{ color: accentInk, fontWeight: '700' }}>{savings}/year</Text>
          {savingsPct ? ` (${savingsPct}% less)` : ''} with annual billing
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  choices: { flexDirection: 'row', gap: 10 },
  choice: { flex: 1, gap: 4, minHeight: 78, paddingVertical: 11, paddingHorizontal: 13, borderWidth: 1.25, borderRadius: 18, borderCurve: 'continuous' },
  choiceHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 4 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  label: { flexShrink: 1 },
  saveBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999 },
  saveBadgeText: { fontSize: 11, lineHeight: 13, fontWeight: '700' },
  savingsText: { textAlign: 'center', paddingTop: 2 },
});