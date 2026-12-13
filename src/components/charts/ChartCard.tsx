import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { interpolate, useAnimatedStyle } from 'react-native-reanimated';
import { Text } from '@/components/Typography';
import { RADII, SPACING, TYPOGRAPHY, getElevation, useTheme } from '@/theme';
import { AppIcon } from '@/utils/icons';
import { useChartReveal } from './useChartReveal';

export interface ChartCardProps {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  headerRight?: React.ReactNode;
  accessibilitySummary?: string;
  isEmpty?: boolean;
  emptyTitle?: string;
  emptyMessage?: string;
  emptyIcon?: string;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function ChartCard({
  eyebrow,
  title,
  subtitle,
  headerRight,
  accessibilitySummary,
  isEmpty = false,
  emptyTitle = 'Not enough data yet',
  emptyMessage = 'Add transactions in this period to unlock this visualization.',
  emptyIcon = 'trending-up',
  children,
  style,
}: ChartCardProps) {
  const { colors, isDark } = useTheme();
  const reveal = useChartReveal(isEmpty ? 'empty' : 'ready', { duration: 420 });
  const cardAnimStyle = useAnimatedStyle(() => ({
    opacity: reveal.value,
    transform: [
      { translateY: interpolate(reveal.value, [0, 1], [12, 0]) },
      { scale: interpolate(reveal.value, [0, 1], [0.985, 1]) },
    ],
  }));

  return (
    <Animated.View
      accessible={Boolean(accessibilitySummary)}
      accessibilityLabel={accessibilitySummary}
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
        getElevation(1, isDark),
        cardAnimStyle,
        style,
      ]}
    >
      <View style={[styles.header, !isEmpty && { borderBottomColor: colors.hairline, borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: SPACING.sm }]}>
        <View style={styles.headerText}>
          {eyebrow ? (
            <Text style={[TYPOGRAPHY.eyebrow, styles.eyebrow, { color: colors.textTertiary }]}>
              {eyebrow}
            </Text>
          ) : null}
          <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary, fontWeight: '700' }]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text
              style={[TYPOGRAPHY.caption, styles.subtitle, { color: colors.textTertiary }]}
              numberOfLines={2}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
        {headerRight ? <View style={styles.headerRight}>{headerRight}</View> : null}
      </View>

      {isEmpty ? (
        <View
          style={[
            styles.emptyContainer,
            { backgroundColor: colors.surfaceSubtle, borderColor: colors.hairline },
          ]}
        >
          <View style={[styles.emptyIconWrap, { backgroundColor: colors.surface }]}>
            <AppIcon name={emptyIcon} size={18} color={colors.textTertiary} />
          </View>
          <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>{emptyTitle}</Text>
          <Text
            style={[TYPOGRAPHY.caption, styles.emptyMessage, { color: colors.textSecondary }]}
          >
            {emptyMessage}
          </Text>
        </View>
      ) : (
        <View style={styles.body}>{children}</View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  headerText: {
    flex: 1,
  },
  eyebrow: {
    letterSpacing: 0.8,
    marginBottom: 3,
  },
  subtitle: {
    marginTop: 3,
  },
  headerRight: {
    flexShrink: 0,
    alignItems: 'flex-end',
  },
  body: {
    width: '100%',
  },
  emptyContainer: {
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: SPACING.xl,
    paddingHorizontal: SPACING.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
  },
  emptyIconWrap: {
    width: 36,
    height: 36,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  emptyMessage: {
    textAlign: 'center',
    maxWidth: 260,
  },
});
