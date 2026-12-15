import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { DOLLAR_CURRENCIES, type DollarCurrency, type Suggestion } from './detect';
import { chooseCaptureDollar } from './inbox';

const currencyNames: Record<DollarCurrency, string> = { USD: 'US dollar', CAD: 'Canadian dollar', AUD: 'Australian dollar' };
const currencyLabels: Record<DollarCurrency, string> = { USD: 'US dollar', CAD: 'CA dollar', AUD: 'AU dollar' };

export function CaptureCurrencyChoice({ item, scope, authorized }: {
  item: Suggestion;
  scope: string;
  authorized: () => boolean;
}) {
  const { colors } = useTheme();
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function choose(currency: DollarCurrency) {
    if (busy || !authorized()) return;
    setBusy(true);
    setError('');
    try {
      await chooseCaptureDollar(scope, item.id, currency, remember, authorized);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not set the currency.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.group}>
      <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>Which currency does $ mean?</Text>
      {!!item.sourceApp && (
        <Pressable accessibilityRole="checkbox" accessibilityLabel="Remember for this app"
          accessibilityHint="Use your currency choice for future alerts from this app"
          accessibilityState={{ checked: remember, disabled: busy }} disabled={busy}
          onPress={() => setRemember(current => !current)}
          style={({ pressed }) => [styles.remember, pressed && { opacity: 0.7 }]}>
          <View importantForAccessibility="no-hide-descendants" style={[styles.check, {
            borderColor: remember ? colors.accent : colors.borderStrong,
            backgroundColor: remember ? colors.accent : 'transparent',
          }]}>
            {remember && <Check size={14} strokeWidth={2.5} color={colors.onAccent} />}
          </View>
          <View style={styles.rememberText}>
            <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>Remember for this app</Text>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Use the same currency for future $ alerts.</Text>
          </View>
        </Pressable>
      )}
      <View style={styles.options}>
        {DOLLAR_CURRENCIES.map(currency => (
          <Pressable key={currency} accessibilityRole="button"
            accessibilityLabel={currency + ', ' + currencyNames[currency]}
            accessibilityState={{ disabled: busy }} disabled={busy}
            onPress={() => void choose(currency)}
            style={({ pressed }) => [styles.option, {
              backgroundColor: pressed ? colors.surfacePressed : colors.surface,
              borderColor: pressed ? colors.borderStrong : colors.border,
              opacity: busy ? 0.55 : 1,
            }]}>
            <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>{currency}</Text>
            <Text numberOfLines={1} style={[TYPOGRAPHY.caption, styles.optionName, { color: colors.textSecondary }]}>
              {currencyLabels[currency]}
            </Text>
          </Pressable>
        ))}
      </View>
      {!!error && <Text accessibilityRole="alert" style={{ color: colors.expense }}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: SPACING.sm },
  options: { flexDirection: 'row', alignItems: 'stretch', gap: SPACING.xs },
  option: {
    flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center',
    minHeight: 62, padding: SPACING.xs, gap: SPACING.xxs,
    borderWidth: StyleSheet.hairlineWidth, borderRadius: RADII.md,
  },
  optionName: { textAlign: 'center' },
  remember: {
    minHeight: 54, flexDirection: 'row', alignItems: 'center',
    paddingVertical: SPACING.xs, gap: SPACING.sm,
  },
  rememberText: { flex: 1, gap: SPACING.xxs },
  check: {
    width: 22, height: 22, borderWidth: 1, borderRadius: 6,
    alignItems: 'center', justifyContent: 'center',
  },
});
