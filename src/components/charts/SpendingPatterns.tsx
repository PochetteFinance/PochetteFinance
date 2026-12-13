import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { Text } from '@/components/Typography';
import { spendingPatterns } from '@/services/analytics/engine';
import type { DateRange, Transaction } from '@/types/domain';
import { TYPOGRAPHY, useTheme } from '@/theme';
import { formatMoney } from '@/utils/money';
import { ChartCard } from './ChartCard';
import { ScrubLineChart } from './ScrubLineChart';
import { useChartReveal } from './useChartReveal';

function AnimatedWeekdayBar({
  targetHeight,
  color,
  index,
  triggerKey,
}: {
  targetHeight: number;
  color: string;
  index: number;
  triggerKey: string;
}) {
  const reveal = useChartReveal(triggerKey, {
    duration: 500,
    delay: index * 45,
  });
  const animStyle = useAnimatedStyle(() => ({
    height: Math.max(2, targetHeight * reveal.value),
    opacity: Math.min(1, reveal.value * 1.4),
  }), [targetHeight]);

  return (
    <Animated.View
      style={[{ width: '58%', borderRadius: 7, backgroundColor: color }, animStyle]}
    />
  );
}

interface Props {
  transactions: readonly Transaction[];
  range: DateRange;
  base: string;
  masked: boolean;
}

export function SpendingPatterns({ transactions, range, base, masked }: Props) {
  const { colors } = useTheme();
  const [selected, setSelected] = useState<number | null>(null);
  const { weekdays, rolling } = useMemo(() => spendingPatterns(transactions, range, base), [transactions, range, base]);
  const peak = Math.max(...weekdays.map(d => d.average));
  if (!peak) return null;
  const index = selected ?? weekdays.findIndex(d => d.average === peak);
  const day = weekdays[index];
  const money = (minor: number) => formatMoney(minor, base, { masked });
  const last = rolling[rolling.length - 1];
  const prior = rolling[rolling.length - 8];
  const change = prior ? last.valueMinor - prior.valueMinor : 0;
  return (
    <>
      <ChartCard title="Spending by weekday" subtitle="Daily average, including days with no spending">
        <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
          {day.label} · {money(day.average)} {selected === null ? 'on average · highest' : 'on average'}
        </Text>
        <View style={{ flexDirection: 'row', marginTop: 16 }}>
          {weekdays.map((d, i) => (
            <Pressable key={d.label} onPress={() => setSelected(i)} disabled={!d.days}
              accessibilityRole="button" accessibilityState={{ selected: index === i }}
              accessibilityLabel={d.label + (d.days ? ' ' + money(d.average) : ' unavailable')}
              style={{ flex: 1, height: 120, justifyContent: 'flex-end', alignItems: 'center', gap: 8 }}>
              <AnimatedWeekdayBar
                targetHeight={Math.max(2, (88 * d.average) / peak)}
                color={index === i ? colors.accent : colors.chartMuted}
                index={i}
                triggerKey={`${range.startIso}:${range.endIso}:${peak}`}
              />
              <Text style={[TYPOGRAPHY.caption, { color: index === i ? colors.accent : colors.textSecondary }]}>{d.label}</Text>
            </Pressable>
          ))}
        </View>
      </ChartCard>
      {rolling.length > 1 && (
        <ChartCard title="7-day spending average"
          subtitle={prior && !masked
            ? change === 0 ? 'Unchanged from a week ago' : money(Math.abs(change)) + (change > 0 ? ' more' : ' less') + ' per day than a week ago'
            : 'Each point includes that day and the previous six days'}>
          <ScrubLineChart data={rolling} currencyCode={base} hideBalances={masked} lineColor={colors.accent} />
        </ChartCard>
      )}
    </>
  );
}
