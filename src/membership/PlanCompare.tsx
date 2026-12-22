import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  ZoomIn,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { Check, Minus } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { SegmentedControl } from '@/components/ui';
import { RADII, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import {
  FREE_MAX_ACTIVE_WALLETS,
  PRO_CLOUD_AI_DAILY_LIMIT,
  type PlanTier,
} from './catalog';
import type { MembershipPlan, PlanPrices, PlanTerm } from './PlanCards';

type ComparePair = 'plus_pro' | 'free_plus';

interface CompareRow {
  readonly label: string;
  readonly values: Record<PlanTier, string | boolean>;
}

interface CompareGroup {
  readonly title: string;
  readonly rows: readonly CompareRow[];
}

const COMPARE_GROUPS: readonly CompareGroup[] = [
  {
    title: 'Core',
    rows: [
      {
        label: 'Active wallets',
        values: { free: `Up to ${FREE_MAX_ACTIVE_WALLETS}`, plus: 'Unlimited', pro: 'Unlimited' },
      },
      {
        label: 'Budgets & goals',
        values: { free: true, plus: true, pro: true },
      },
      {
        label: 'Multi-currency',
        values: { free: true, plus: true, pro: true },
      },
    ],
  },
  {
    title: 'Sync & Export',
    rows: [
      {
        label: 'Cloud sync',
        values: { free: false, plus: true, pro: true },
      },
      {
        label: 'Receipt scanning',
        values: { free: false, plus: true, pro: true },
      },
      {
        label: 'Reports & CSV',
        values: { free: false, plus: true, pro: true },
      },
    ],
  },
  {
    title: 'AI & Automation',
    rows: [
      {
        label: `AI Advisor (${PRO_CLOUD_AI_DAILY_LIMIT}/day)`,
        values: { free: false, plus: false, pro: true },
      },
      {
        label: 'Smart Capture & Voice',
        values: { free: false, plus: false, pro: true },
      },
      {
        label: 'Live investments',
        values: { free: false, plus: false, pro: true },
      },
    ],
  },
];

const SPOTLIGHT_SPRING = { damping: 24, stiffness: 280, mass: 0.85 };

export function PlanCompareCard({
  activePlan,
  interval,
  prices,
  onSelectPlan,
}: {
  activePlan: MembershipPlan;
  interval: PlanTerm;
  prices?: PlanPrices;
  onSelectPlan: (plan: MembershipPlan) => void;
}) {
  const { colors, isDark, reducedMotion } = useTheme();
  const [pair, setPair] = useState<ComparePair>(activePlan === 'free' ? 'free_plus' : 'plus_pro');
  const [focusedSide, setFocusedSide] = useState<0 | 1>(
    activePlan === 'plus' && pair === 'plus_pro' ? 0 : 1,
  );
  const [colsWidth, setColsWidth] = useState(0);

  const leftTier: PlanTier = pair === 'free_plus' ? 'free' : 'plus';
  const rightTier: PlanTier = pair === 'free_plus' ? 'plus' : 'pro';

  const spotlightProgress = useSharedValue<number>(focusedSide);

  useEffect(() => {
    spotlightProgress.set(
      reducedMotion ? focusedSide : withSpring(focusedSide, SPOTLIGHT_SPRING),
    );
  }, [focusedSide, reducedMotion, spotlightProgress]);

  const handlePairChange = (nextPair: ComparePair) => {
    haptics.selection();
    setPair(nextPair);
    setFocusedSide(1);
  };

  const singleColWidth = colsWidth > 0 ? colsWidth / 2 : 0;

  const spotlightStyle = useAnimatedStyle(() => ({
    width: singleColWidth,
    transform: [{ translateX: spotlightProgress.value * singleColWidth }],
  }));

  const getPriceLine = (tier: PlanTier) => {
    if (tier === 'free') {
      return { price: '$0', suffix: 'forever' };
    }
    const termForTier: PlanTerm =
      tier === 'plus' ? interval : interval === 'lifetime' ? 'year' : interval;
    const item = prices?.[tier]?.[termForTier];
    return {
      price: item?.price ?? (tier === 'plus' ? '$2.99' : '$4.99'),
      suffix: item?.periodLabel ?? (termForTier === 'year' ? '/yr' : '/mo'),
    };
  };

  const leftPrice = getPriceLine(leftTier);
  const rightPrice = getPriceLine(rightTier);

  const tierTitle = (tier: PlanTier) =>
    tier === 'free' ? 'Free' : tier === 'plus' ? (interval === 'lifetime' ? 'Plus Life' : 'Plus') : 'Pro';

  const spotlightFill = isDark
    ? 'rgba(52, 199, 150, 0.10)'
    : 'rgba(16, 128, 92, 0.07)';

  const renderCell = (value: string | boolean, isFocused: boolean) => {
    const content =
      typeof value === 'string' ? (
        <Text
          style={[
            TYPOGRAPHY.caption,
            {
              color: isFocused ? colors.accent : colors.textPrimary,
              fontWeight: isFocused ? '700' : '600',
              textAlign: 'center',
              fontVariant: ['tabular-nums'],
            },
          ]}
          numberOfLines={1}
        >
          {value}
        </Text>
      ) : value ? (
        <View
          style={[
            styles.checkCircle,
            { backgroundColor: isFocused ? colors.accentSoft : colors.surfaceSubtle },
          ]}
        >
          <Check
            size={12}
            color={isFocused ? colors.accent : colors.textPrimary}
            strokeWidth={2.6}
          />
        </View>
      ) : (
        <Minus size={13} color={colors.textTertiary} strokeWidth={2} />
      );

    return (
      <Animated.View
        key={String(value)}
        entering={
          reducedMotion
            ? undefined
            : typeof value === 'string'
              ? FadeIn.duration(180)
              : ZoomIn.duration(170).springify().damping(18).stiffness(260)
        }
        style={styles.cellAnimWrap}
      >
        {content}
      </Animated.View>
    );
  };

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
      ]}
    >
      <SegmentedControl<ComparePair>
        size="sm"
        value={pair}
        onChange={handlePairChange}
        options={[
          { value: 'plus_pro', label: 'Plus vs Pro' },
          { value: 'free_plus', label: 'Free vs Plus' },
        ]}
      />

      <View style={styles.tableWrap}>
        {/* Column Headers */}
        <View style={[styles.headerRow, { borderBottomColor: colors.hairline }]}>
          <View style={styles.featureCol}>
            <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
              Included
            </Text>
          </View>
          <View
            style={styles.planColsWrap}
            onLayout={(e) => setColsWidth(e.nativeEvent.layout.width)}
          >
            {singleColWidth > 0 ? (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.spotlightHeader,
                  { backgroundColor: spotlightFill },
                  spotlightStyle,
                ]}
              />
            ) : null}

            {[
              { tier: leftTier, data: leftPrice, idx: 0 as const },
              { tier: rightTier, data: rightPrice, idx: 1 as const },
            ].map(({ tier, data, idx }) => {
              const isFocused = focusedSide === idx;
              return (
                <Pressable
                  key={idx}
                  onPress={() => {
                    haptics.selection();
                    setFocusedSide(idx);
                    onSelectPlan(tier);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isFocused }}
                  style={styles.planHeaderCol}
                >
                  <Animated.View
                    key={`${tier}-${interval}`}
                    entering={reducedMotion ? undefined : FadeInDown.duration(180)}
                    style={styles.planHeaderInner}
                  >
                    <Text
                      style={[
                        TYPOGRAPHY.subheadline,
                        {
                          color: isFocused ? colors.accent : colors.textPrimary,
                          fontWeight: '700',
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {tierTitle(tier)}
                    </Text>
                    <View style={styles.headerPriceLine}>
                      <Text
                        style={[
                          TYPOGRAPHY.caption,
                          {
                            color: colors.textPrimary,
                            fontWeight: '700',
                            fontVariant: ['tabular-nums'],
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {data.price}
                      </Text>
                      <Text
                        style={[styles.headerSuffix, { color: colors.textTertiary }]}
                        numberOfLines={1}
                      >
                        {data.suffix}
                      </Text>
                    </View>
                  </Animated.View>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Grouped Feature Rows — Titles stay static, values fade cleanly */}
        <View style={styles.rowsContainer}>
          {singleColWidth > 0 ? (
            <View pointerEvents="none" style={styles.bodySpotlightAnchor}>
              <View style={styles.featureCol} />
              <View style={styles.planColsWrap}>
                <Animated.View
                  style={[
                    styles.spotlightBody,
                    { backgroundColor: spotlightFill },
                    spotlightStyle,
                  ]}
                />
              </View>
            </View>
          ) : null}

          {COMPARE_GROUPS.map((group, gIdx) => (
            <View key={group.title} style={gIdx > 0 ? styles.groupSpacer : undefined}>
              <Text style={[styles.groupLabel, { color: colors.textTertiary }]}>
                {group.title}
              </Text>
              {group.rows.map((row, rowIdx) => (
                <View
                  key={row.label}
                  style={[
                    styles.dataRow,
                    rowIdx < group.rows.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: colors.hairline,
                    },
                  ]}
                >
                  <View style={styles.featureCol}>
                    <Text
                      style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 16 }]}
                      numberOfLines={1}
                    >
                      {row.label}
                    </Text>
                  </View>
                  <View style={styles.planColsWrap}>
                    <Pressable
                      onPress={() => {
                        haptics.selection();
                        setFocusedSide(0);
                        onSelectPlan(leftTier);
                      }}
                      style={styles.valueCol}
                    >
                      {renderCell(row.values[leftTier], focusedSide === 0)}
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        haptics.selection();
                        setFocusedSide(1);
                        onSelectPlan(rightTier);
                      }}
                      style={styles.valueCol}
                    >
                      {renderCell(row.values[rightTier], focusedSide === 1)}
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  tableWrap: {
    gap: 4,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  featureCol: {
    flex: 1.32,
    paddingRight: 8,
  },
  planColsWrap: {
    flex: 1.38,
    flexDirection: 'row',
    position: 'relative',
  },
  spotlightHeader: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: RADII.md,
  },
  planHeaderCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  planHeaderInner: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  headerPriceLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 2,
  },
  headerSuffix: {
    fontSize: 10,
    lineHeight: 13,
  },
  rowsContainer: {
    position: 'relative',
    paddingTop: 4,
  },
  bodySpotlightAnchor: {
    position: 'absolute',
    top: 4,
    right: 0,
    bottom: 0,
    left: 0,
    flexDirection: 'row',
  },
  spotlightBody: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: RADII.md,
  },
  groupSpacer: {
    marginTop: 10,
  },
  groupLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  dataRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 36,
    paddingVertical: 5,
  },
  valueCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellAnimWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircle: {
    width: 21,
    height: 21,
    borderRadius: 10.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
