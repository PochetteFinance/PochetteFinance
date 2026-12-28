import { SelectionLabel } from './SelectionLabel';
import { dockClearance } from './dockGeometry';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  LayoutChangeEvent,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  type TextInputProps,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { Text, TextInput } from '@/components/Typography';
import Animated, {
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';
import { useTheme, MOTION, RADII, SPACING, TYPOGRAPHY, getElevation } from '@/theme';
import { useResponsive } from '@/hooks/useResponsive';
import { haptics } from '@/utils/haptics';
import { AppIcon } from '@/utils/icons';
import { CloudPullToRefresh } from './CloudPullToRefresh';

/* -------------------------------------------------------------------------- */
/*                               ScreenContainer                              */
/* -------------------------------------------------------------------------- */

export interface ScreenContainerProps {
  children: React.ReactNode;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  scroll?: boolean;
  /** Adds bottom inset clearance for FloatingDock on tab screens */
  hasTabBar?: boolean;
  edges?: Edge[];
  contentContainerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Enables modern pull-to-refresh cloud sync when scroll is true and user has cloud sync enabled. Defaults to true. */
  cloudRefresh?: boolean;
  keyboardAvoiding?: boolean;
  padded?: boolean;
  /** Optional max width on desktop web viewports (defaults to responsive pageMaxWidth) */
  maxWidth?: number;
}

export function ScreenContainer({
  children,
  header,
  footer,
  scroll = false,
  hasTabBar = false,
  edges = ['top', 'left', 'right'],
  contentContainerStyle,
  style,
  refreshing = false,
  onRefresh,
  cloudRefresh = true,
  keyboardAvoiding = false,
  padded = true,
  maxWidth,
}: ScreenContainerProps) {
  const { colors } = useTheme();
  const { isDesktop, pageMaxWidth } = useResponsive();
  const insets = useSafeAreaInsets();
  const bottomPad = isDesktop ? 48 : hasTabBar ? dockClearance(insets.bottom) : 32;
  const desktopFrameStyle: ViewStyle | undefined = isDesktop
    ? {
        width: '100%',
        maxWidth: maxWidth ?? pageMaxWidth,
        alignSelf: 'center',
        paddingHorizontal: padded ? SPACING.xl : 0,
      }
    : undefined;

  const inner = scroll ? (
    <CloudPullToRefresh enabled={cloudRefresh && !onRefresh}>
      {({ scrollProps }) => (
        <KeyboardAwareScrollView
          style={styles.flex}
          contentContainerStyle={[
            padded && styles.screenPad,
            desktopFrameStyle,
            { paddingBottom: bottomPad },
            contentContainerStyle,
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          {...scrollProps}
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={colors.accent}
                colors={[colors.accent]}
                progressBackgroundColor={colors.surfaceElevated}
              />
            ) : (
              scrollProps.refreshControl
            )
          }
        >
          {children}
        </KeyboardAwareScrollView>
      )}
    </CloudPullToRefresh>
  ) : (
    <View style={[styles.flex, padded && styles.screenPad, desktopFrameStyle, contentContainerStyle]}>
      {children}
    </View>
  );

  const content = (
    <>
      {header}
      {inner}
      {footer}
    </>
  );

  return (
    <SafeAreaView
      edges={edges}
      style={[styles.flex, { backgroundColor: colors.background }, style]}
    >
      {keyboardAvoiding ? (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' || Platform.OS === 'web' ? 'padding' : undefined}
        >
          {content}
        </KeyboardAvoidingView>
      ) : (
        content
      )}
    </SafeAreaView>
  );
}

/* -------------------------------------------------------------------------- */
/*                                SectionHeader                               */
/* -------------------------------------------------------------------------- */

export interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  rightElement?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function SectionHeader({
  title,
  subtitle,
  actionLabel,
  onAction,
  rightElement,
  style,
}: SectionHeaderProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.sectionHeader, style]}>
      <View style={styles.flex}>
        <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text
            style={[TYPOGRAPHY.caption, { color: colors.textTertiary, marginTop: 2 }]}
            numberOfLines={1}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {rightElement}
      {actionLabel && onAction ? (
        <Pressable
          onPress={() => {
            haptics.selection();
            onAction();
          }}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          style={styles.sectionActionBtn}
        >
          <Text style={[TYPOGRAPHY.callout, { color: colors.accent }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/*                                    Card                                    */
/* -------------------------------------------------------------------------- */

export interface CardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  elevated?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  accessibilityLabel?: string;
}

const CARD_PADDING = {
  none: 0,
  sm: SPACING.sm,
  md: SPACING.md,
  lg: SPACING.lg,
} as const;

export function Card({
  children,
  style,
  padding = 'md',
  elevated = false,
  onPress,
  onLongPress,
  accessibilityLabel,
}: CardProps) {
  const { colors, isDark, reducedMotion } = useTheme();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const restingLightLift: ViewStyle | undefined =
    !isDark && !elevated
      ? Platform.select<ViewStyle>({
          ios: {
            shadowColor: '#0F172A',
            shadowOffset: { width: 0, height: 2 },
            shadowOpacity: 0.045,
            shadowRadius: 6,
          },
          android: {
            elevation: 1.5,
            shadowColor: 'rgba(15, 23, 42, 0.14)',
          },
          default: {
            boxShadow: '0 2px 8px rgba(15, 23, 42, 0.05)',
          } as ViewStyle,
        })
      : undefined;

  const cardStyle: ViewStyle = {
    backgroundColor: elevated ? colors.surfaceElevated : colors.surface,
    borderColor: colors.border,
    borderWidth: isDark ? 1 : StyleSheet.hairlineWidth,
    borderRadius: RADII.lg,
    padding: CARD_PADDING[padding],
    ...(elevated ? getElevation(1, isDark) : restingLightLift),
  };

  if (onPress || onLongPress) {
    return (
      <Animated.View style={[animatedStyle]}>
        <Pressable
          onPress={() => {
            haptics.selection();
            onPress?.();
          }}
          onLongPress={onLongPress}
          onPressIn={() => {
            if (!reducedMotion) {
              scale.set(withSpring(0.985, MOTION.springSnappy));
            }
          }}
          onPressOut={() => {
            if (!reducedMotion) {
              scale.set(withSpring(1, MOTION.springSnappy));
            }
          }}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          style={[cardStyle, style]}
        >
          {children}
        </Pressable>
      </Animated.View>
    );
  }

  return <View style={[cardStyle, style]}>{children}</View>;
}

/* -------------------------------------------------------------------------- */
/*                                   Divider                                  */
/* -------------------------------------------------------------------------- */

export interface DividerProps {
  inset?: number;
  style?: StyleProp<ViewStyle>;
}

export function Divider({ inset = 0, style }: DividerProps) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        {
          height: StyleSheet.hairlineWidth,
          backgroundColor: colors.hairline,
          marginLeft: inset,
        },
        style,
      ]}
    />
  );
}

/* -------------------------------------------------------------------------- */
/*                                    Badge                                   */
/* -------------------------------------------------------------------------- */

export type BadgeTone = 'neutral' | 'accent' | 'income' | 'expense' | 'warning' | 'transfer';

export interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  icon?: string;
  size?: 'sm' | 'md';
  style?: StyleProp<ViewStyle>;
}

export function Badge({ label, tone = 'neutral', icon, size = 'sm', style }: BadgeProps) {
  const { colors } = useTheme();
  const palette = {
    neutral: { bg: colors.surfaceSubtle, fg: colors.textSecondary },
    accent: { bg: colors.accentSoft, fg: colors.accent },
    income: { bg: colors.incomeSoft, fg: colors.income },
    expense: { bg: colors.expenseSoft, fg: colors.expense },
    warning: { bg: colors.warningSoft, fg: colors.warning },
    transfer: { bg: colors.transferSoft, fg: colors.transfer },
  }[tone];

  const hasDigits = /\d/.test(label);
  const isAllCaps = label.length > 1 && /[A-Z]/.test(label) && label === label.toUpperCase();

  return (
    <View
      style={[
        styles.badge,
        size === 'md' && styles.badgeMd,
        { backgroundColor: palette.bg },
        style,
      ]}
    >
      {icon ? <AppIcon name={icon} size={size === 'md' ? 13 : 11} color={palette.fg} /> : null}
      <Text
        style={[
          size === 'md' ? styles.badgeTextMd : styles.badgeTextSm,
          isAllCaps && styles.badgeTextCaps,
          { color: palette.fg },
          hasDigits && { fontVariant: ['tabular-nums'] },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/*                                   Button                                   */
/* -------------------------------------------------------------------------- */

export type ButtonVariant = 'primary' | 'soft' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  icon?: string;
  leftElement?: React.ReactNode;
  rightElement?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  backgroundColor?: string;
  pressedBackgroundColor?: string;
  textColor?: string;
  accessibilityLabel?: string;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  disabled = false,
  loading = false,
  fullWidth = false,
  icon,
  leftElement,
  rightElement,
  style,
  backgroundColor,
  pressedBackgroundColor,
  textColor,
  accessibilityLabel,
}: ButtonProps) {
  const { colors, reducedMotion } = useTheme();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const isDisabled = disabled || loading;

  const variantStyles = {
    primary: {
      bg: colors.accent,
      pressedBg: colors.accentPressed,
      fg: colors.onAccent,
      border: 'transparent',
    },
    soft: {
      bg: colors.accentSoft,
      pressedBg: colors.accentSoft,
      fg: colors.accent,
      border: colors.border,
    },
    secondary: {
      bg: colors.surfaceSubtle,
      pressedBg: colors.surfacePressed,
      fg: colors.textPrimary,
      border: colors.border,
    },
    outline: {
      bg: 'transparent',
      pressedBg: colors.surfacePressed,
      fg: colors.textPrimary,
      border: colors.borderStrong,
    },
    ghost: {
      bg: 'transparent',
      pressedBg: colors.surfacePressed,
      fg: colors.textSecondary,
      border: 'transparent',
    },
    danger: {
      bg: colors.expenseSoft,
      pressedBg: colors.expenseSoft,
      fg: colors.expense,
      border: 'transparent',
    },
  }[variant];

  const resolvedBg = backgroundColor ?? variantStyles.bg;
  const resolvedPressedBg = pressedBackgroundColor ?? backgroundColor ?? variantStyles.pressedBg;
  const resolvedFg = textColor ?? variantStyles.fg;

  const height = size === 'sm' ? 38 : size === 'lg' ? 54 : 46;
  const padH = size === 'sm' ? 14 : size === 'lg' ? 22 : 18;

  return (
    <Animated.View style={[fullWidth && styles.fullWidth, animatedStyle, style]}>
      <Pressable
        onPress={() => {
          if (isDisabled) return;
          haptics.light();
          onPress();
        }}
        onPressIn={() => {
          if (!isDisabled && !reducedMotion) {
            scale.set(withSpring(0.97, MOTION.springSnappy));
          }
        }}
        onPressOut={() => {
          if (!reducedMotion) {
            scale.set(withSpring(1, MOTION.springSnappy));
          }
        }}
        disabled={isDisabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? title}
        accessibilityState={{ disabled: isDisabled, busy: loading }}
        style={({ pressed }) => [
          styles.button,
          {
            minHeight: height,
            paddingHorizontal: padH,
            backgroundColor: pressed && !isDisabled ? resolvedPressedBg : resolvedBg,
            borderColor: variantStyles.border,
            borderWidth: variantStyles.border === 'transparent' ? 0 : 1,
            opacity: isDisabled ? 0.48 : pressed && resolvedPressedBg === resolvedBg ? 0.82 : 1,
          },
          styles.stretchSelf,
        ]}
      >
        {loading ? (
          <ActivityIndicator size="small" color={resolvedFg} />
        ) : (
          <>
            {leftElement}
            {icon ? <AppIcon name={icon} size={size === 'sm' ? 15 : 18} color={resolvedFg} /> : null}
            <Text
              style={[
                size === 'sm' ? TYPOGRAPHY.callout : TYPOGRAPHY.headline,
                { color: resolvedFg, fontSize: size === 'sm' ? 13 : size === 'lg' ? 16 : 15 },
              ]}
              numberOfLines={1}
            >
              {title}
            </Text>
            {rightElement}
          </>
        )}
      </Pressable>
    </Animated.View>
  );
}

/* -------------------------------------------------------------------------- */
/*                                  IconBadge                                 */
/* -------------------------------------------------------------------------- */

export interface IconBadgeProps {
  name: string;
  size?: number;
  iconSize?: number;
  color?: string;
  backgroundColor?: string;
  rounded?: 'sm' | 'full';
  style?: StyleProp<ViewStyle>;
}

export function IconBadge({
  name,
  size = 40,
  iconSize,
  color,
  backgroundColor,
  rounded = 'sm',
  style,
}: IconBadgeProps) {
  const { colors } = useTheme();
  const resolvedColor = color ?? colors.textPrimary;
  const resolvedBg = backgroundColor ?? colors.surfaceSubtle;

  return (
    <View
      style={[
        styles.iconBadge,
        {
          width: size,
          height: size,
          borderRadius: rounded === 'full' ? size / 2 : RADII.sm,
          backgroundColor: resolvedBg,
        },
        style,
      ]}
    >
      <AppIcon name={name} size={iconSize ?? Math.round(size * 0.46)} color={resolvedColor} />
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/*                                 EmptyState                                 */
/* -------------------------------------------------------------------------- */

export interface EmptyStateProps {
  icon?: string;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
}

export function EmptyState({
  icon = 'layers',
  title,
  description,
  actionLabel,
  onAction,
  style,
}: EmptyStateProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.emptyState, style]}>
      <IconBadge
        name={icon}
        size={52}
        iconSize={22}
        color={colors.textSecondary}
        backgroundColor={colors.surfaceSubtle}
        rounded="full"
      />
      <Text
        style={[
          TYPOGRAPHY.headline,
          { color: colors.textPrimary, marginTop: SPACING.sm, textAlign: 'center' },
        ]}
      >
        {title}
      </Text>
      {description ? (
        <Text
          style={[
            TYPOGRAPHY.subheadline,
            {
              color: colors.textSecondary,
              marginTop: SPACING.xxs,
              textAlign: 'center',
              maxWidth: 280,
            },
          ]}
        >
          {description}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <Button
          title={actionLabel}
          onPress={onAction}
          variant="secondary"
          size="sm"
          style={{ marginTop: SPACING.md }}
        />
      ) : null}
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/*                                SkeletonBlock                               */
/* -------------------------------------------------------------------------- */

export interface SkeletonBlockProps {
  width?: number | `${number}%`;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

export function SkeletonBlock({
  width = '100%',
  height = 16,
  borderRadius = RADII.xs,
  style,
}: SkeletonBlockProps) {
  const { colors, reducedMotion } = useTheme();
  const opacity = useSharedValue(0.45);

  useEffect(() => {
    if (reducedMotion) {
      opacity.value = 0.6;
      return;
    }
    opacity.value = withRepeat(
      withSequence(withTiming(0.9, { duration: 750 }), withTiming(0.4, { duration: 750 })),
      -1,
      false,
    );
  }, [opacity, reducedMotion]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: colors.surfaceSubtle,
        },
        animStyle,
        style,
      ]}
    />
  );
}

/* -------------------------------------------------------------------------- */
/*                                 MetricPill                                 */
/* -------------------------------------------------------------------------- */

export interface MetricPillProps {
  label: string;
  value: string;
  tone?: 'default' | 'income' | 'expense' | 'accent';
  delta?: string | null;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

export function MetricPill({
  label,
  value,
  tone = 'default',
  delta,
  onPress,
  style,
}: MetricPillProps) {
  const { colors } = useTheme();
  const valueColor =
    tone === 'income'
      ? colors.income
      : tone === 'expense'
        ? colors.expense
        : tone === 'accent'
          ? colors.accent
          : colors.textPrimary;

  const content = (
    <>
      <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]} numberOfLines={1}>
        {label}
      </Text>
      <Text
        style={[TYPOGRAPHY.amountMd, { color: valueColor, marginTop: 4 }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
      >
        {value}
      </Text>
      {delta ? (
        <Text
          style={[
            styles.metricDelta,
            { color: colors.textSecondary, fontVariant: ['tabular-nums'] },
          ]}
          numberOfLines={1}
        >
          {delta}
        </Text>
      ) : null}
    </>
  );

  const containerStyle: ViewStyle = {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.sm,
    flex: 1,
  };

  if (onPress) {
    return (
      <Pressable
        onPress={() => {
          haptics.selection();
          onPress();
        }}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}`}
        style={[containerStyle, style]}
      >
        {content}
      </Pressable>
    );
  }

  return <View style={[containerStyle, style]}>{content}</View>;
}

/* -------------------------------------------------------------------------- */
/*                              SegmentedControl                              */
/* -------------------------------------------------------------------------- */

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

export interface SegmentedControlProps<T extends string> {
  options: readonly SegmentOption<T>[];
  value: T | null;
  pill?: boolean;
  disabled?: boolean;
  onChange: (value: T) => void;
  size?: 'sm' | 'md';
  onDarkSurface?: boolean;
  onLightSurface?: boolean;
  /** Optional 0..(options.length-1) live pager progress to drive the indicator 1:1 with a swipe gesture */
  scrollProgress?: SharedValue<number>;
  /** Optional 0..1 live progress to expand/reveal the trailing option smoothly during a swipe or mode toggle */
  trailingOptionProgress?: SharedValue<number>;
  /** Disables interaction on the trailing option while it is collapsed */
  trailingOptionDisabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  pill = false,
  disabled = false,
  size = 'md',
  onDarkSurface = false,
  onLightSurface = false,
  scrollProgress,
  trailingOptionProgress,
  trailingOptionDisabled = false,
  style,
}: SegmentedControlProps<T>) {
  const { colors, isDark, reducedMotion } = useTheme();
  const [containerWidth, setContainerWidth] = useState(0);
  const containerWidthSV = useSharedValue(0);
  const selectedIndex = options.findIndex((option) => option.value === value);
  const translateX = useSharedValue(0);
  const pillWidth = useSharedValue(0);
  const selectedIndexSV = useSharedValue(Math.max(0, selectedIndex));
  const hasMeasuredRef = useRef(false);

  const inset = 3;
  const optionsCount = options.length;
  const hasTrailingProgress = Boolean(trailingOptionProgress && optionsCount >= 2);
  const hasScrollProgress = Boolean(scrollProgress && !hasTrailingProgress);
  const baseCount = Math.max(1, optionsCount - 1);
  const segmentWidth =
    containerWidth > inset * 2 && optionsCount > 0
      ? (containerWidth - inset * 2) / optionsCount
      : 0;

  useEffect(() => {
    if (selectedIndex < 0) return;
    if (!hasMeasuredRef.current || reducedMotion) {
      selectedIndexSV.set(selectedIndex);
    } else {
      selectedIndexSV.set(withSpring(selectedIndex, MOTION.springSnappy));
    }
  }, [selectedIndex, reducedMotion, selectedIndexSV]);

  useEffect(() => {
    if (segmentWidth <= 0 || selectedIndex < 0) return;
    const target = selectedIndex * segmentWidth;
    if (!hasMeasuredRef.current || reducedMotion) {
      hasMeasuredRef.current = true;
      translateX.set(target);
      pillWidth.set(segmentWidth);
    } else {
      translateX.set(withSpring(target, MOTION.springSnappy));
      pillWidth.set(withSpring(segmentWidth, MOTION.springSnappy));
    }
  }, [selectedIndex, segmentWidth, reducedMotion, translateX, pillWidth]);

  const handleLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    containerWidthSV.set(w);
    setContainerWidth(w);
  }, [containerWidthSV]);

  const pillStyle = useAnimatedStyle(() => {
    const innerW = containerWidthSV.value - inset * 2;
    if (innerW <= 0) {
      return { width: 0, transform: [{ translateX: 0 }] };
    }
    if (hasTrailingProgress && trailingOptionProgress) {
      const p = Math.max(0, Math.min(1, trailingOptionProgress.value));
      const slotW = innerW / (baseCount + p);
      const idx = selectedIndexSV.value;
      const w = idx > baseCount - 0.5 ? slotW * p : slotW;
      return {
        width: Math.max(0, w),
        transform: [{ translateX: idx * slotW }],
      };
    }
    if (hasScrollProgress && scrollProgress && optionsCount > 0) {
      const slotW = innerW / optionsCount;
      const p = Math.max(0, Math.min(optionsCount - 1, scrollProgress.value));
      return {
        width: slotW,
        transform: [{ translateX: p * slotW }],
      };
    }
    return {
      width: pillWidth.value,
      transform: [{ translateX: translateX.value }],
    };
  }, [hasTrailingProgress, hasScrollProgress, trailingOptionProgress, scrollProgress, baseCount, optionsCount]);

  const regularTabStyle = useAnimatedStyle(() => {
    if (!hasTrailingProgress || !trailingOptionProgress) return {};
    const innerW = containerWidthSV.value - inset * 2;
    if (innerW <= 0) {
      return { flexGrow: 1, flexShrink: 1, flexBasis: 0 };
    }
    const p = Math.max(0, Math.min(1, trailingOptionProgress.value));
    return {
      flexGrow: 0,
      flexShrink: 0,
      flexBasis: 'auto',
      width: innerW / (baseCount + p),
    };
  }, [hasTrailingProgress, trailingOptionProgress, baseCount]);

  const trailingTabStyle = useAnimatedStyle(() => {
    if (!hasTrailingProgress || !trailingOptionProgress) return {};
    const innerW = containerWidthSV.value - inset * 2;
    const p = Math.max(0, Math.min(1, trailingOptionProgress.value));
    const w = innerW > 0 ? (innerW * p) / (baseCount + p) : 0;
    return {
      flexGrow: 0,
      flexShrink: 0,
      flexBasis: 'auto',
      width: w,
      paddingHorizontal: p > 0.15 ? 6 : 0,
      opacity: interpolate(p, [0.22, 0.85], [0, 1], Extrapolation.CLAMP),
      overflow: 'hidden',
    };
  }, [hasTrailingProgress, trailingOptionProgress, baseCount]);

  const height = size === 'sm' ? 34 : 40;

  return (
    <View
      onLayout={handleLayout}
      style={[
        styles.segmentedContainer,
        {
          height: pill ? 46 : height,
          borderRadius: pill ? 999 : RADII.md,
          backgroundColor: onDarkSurface
            ? 'rgba(255, 255, 255, 0.08)'
            : onLightSurface
              ? 'rgba(18, 20, 25, 0.09)'
              : colors.surfaceSubtle,
          borderColor: onDarkSurface
            ? 'rgba(255, 255, 255, 0.14)'
            : onLightSurface
              ? 'rgba(18, 20, 25, 0.16)'
              : colors.border,
          padding: inset,
        },
        style,
      ]}
      accessibilityRole="tablist"
    >
      {segmentWidth > 0 && selectedIndex >= 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.segmentedIndicator,
            {
              borderRadius: pill ? 999 : RADII.sm,
              top: inset,
              bottom: inset,
              left: inset,
              backgroundColor: onDarkSurface
                ? 'rgba(255, 255, 255, 0.18)'
                : onLightSurface
                  ? 'rgba(255, 255, 255, 0.78)'
                  : isDark
                    ? colors.surfaceElevated
                    : colors.surface,
              borderColor: onDarkSurface
                ? 'rgba(255, 255, 255, 0.22)'
                : onLightSurface
                  ? 'rgba(18, 20, 25, 0.14)'
                  : colors.border,
            },
            !isDark && !onDarkSurface && getElevation(1, false),
            pillStyle,
          ]}
        />
      ) : null}

      {options.map((opt, idx) => {
        const active = opt.value === value;
        const isTrailing = hasTrailingProgress && idx === optionsCount - 1;
        const tabDisabled = disabled || (isTrailing && trailingOptionDisabled);
        const labelNode = (
          <SelectionLabel
            selected={active}
            style={[
              size === 'sm' ? TYPOGRAPHY.caption : TYPOGRAPHY.callout,
              {
                color: onDarkSurface
                  ? 'rgba(255, 255, 255, 0.64)'
                  : onLightSurface
                    ? 'rgba(18, 20, 25, 0.64)'
                    : colors.textSecondary,
                fontWeight: '500',
              },
            ]}
            selectedStyle={{
              color: onDarkSurface
                ? '#FFFFFF'
                : onLightSurface
                  ? '#121419'
                  : colors.textPrimary,
              fontWeight: '600',
            }}
            numberOfLines={1}
          >
            {opt.label}
          </SelectionLabel>
        );

        if (hasTrailingProgress) {
          return (
            <Animated.View
              key={opt.value}
              pointerEvents={isTrailing && trailingOptionDisabled ? 'none' : 'auto'}
              style={[
                styles.segmentedTabAnimated,
                isTrailing ? trailingTabStyle : regularTabStyle,
              ]}
            >
              <Pressable
                disabled={tabDisabled}
                onPress={() => {
                  if (!active) {
                    haptics.selection();
                    onChange(opt.value);
                  }
                }}
                accessibilityRole="tab"
                accessibilityLabel={opt.label}
                accessibilityState={{ selected: active, disabled: tabDisabled }}
                style={styles.segmentedTabFill}
              >
                {labelNode}
              </Pressable>
            </Animated.View>
          );
        }

        return (
          <Pressable
            key={opt.value}
            disabled={tabDisabled}
            onPress={() => {
              if (!active) {
                haptics.selection();
                onChange(opt.value);
              }
            }}
            accessibilityRole="tab"
            accessibilityLabel={opt.label}
            accessibilityState={{ selected: active, disabled: tabDisabled }}
            style={styles.segmentedTab}
          >
            {labelNode}
          </Pressable>
        );
      })}
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/*                                 InputField                                 */
/* -------------------------------------------------------------------------- */

export interface InputFieldProps extends TextInputProps {
  ref?: React.Ref<React.ComponentRef<typeof TextInput>>;
  label?: string;
  error?: string | null;
  helperText?: string;
  leftElement?: React.ReactNode;
  rightElement?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
}

export function InputField({
  ref,
  label,
  error,
  helperText,
  leftElement,
  rightElement,
  containerStyle,
  style,
  onFocus,
  onBlur,
  ...rest
}: InputFieldProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);

  const borderColor = error
    ? colors.expense
    : focused
      ? colors.accent
      : colors.borderStrong;

  return (
    <View style={[styles.inputFieldRoot, containerStyle]}>
      {label ? (
        <Text
          style={[
            TYPOGRAPHY.caption,
            { color: colors.textSecondary, marginBottom: 6, marginLeft: 2 },
          ]}
        >
          {label}
        </Text>
      ) : null}
      <View
        style={[
          styles.inputWrap,
          {
            backgroundColor: colors.surfaceSubtle,
            borderColor,
          },
        ]}
      >
        {leftElement ? <View style={styles.inputAdornment}>{leftElement}</View> : null}
        <TextInput
          ref={ref}
          placeholderTextColor={colors.textTertiary}
          selectionColor={colors.accent}
          {...rest}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            styles.input,
            TYPOGRAPHY.body,
            { color: colors.textPrimary },
            rest.multiline && styles.inputMultiline,
            style,
          ]}
        />
        {rightElement ? <View style={styles.inputAdornment}>{rightElement}</View> : null}
      </View>
      {error ? (
        <Text style={[TYPOGRAPHY.caption, { color: colors.expense, marginTop: 4, marginLeft: 2 }]}>
          {error}
        </Text>
      ) : helperText ? (
        <Text
          style={[TYPOGRAPHY.caption, { color: colors.textTertiary, marginTop: 4, marginLeft: 2 }]}
        >
          {helperText}
        </Text>
      ) : null}
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/*                                   Styles                                   */
/* -------------------------------------------------------------------------- */

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    minHeight: 0,
  },
  fullWidth: {
    width: '100%',
  },
  stretchSelf: {
    alignSelf: 'stretch',
  },
  screenPad: {
    paddingHorizontal: SPACING.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  sectionActionBtn: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
    alignSelf: 'flex-start',
  },
  badgeMd: {
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  badgeTextSm: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  badgeTextMd: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  badgeTextCaps: {
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: RADII.md,
  },
  iconBadge: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.xxl,
    paddingHorizontal: SPACING.lg,
  },
  metricDelta: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '500',
    marginTop: 2,
  },
  segmentedContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADII.md,
    borderWidth: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  segmentedIndicator: {
    position: 'absolute',
    borderRadius: RADII.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  segmentedTab: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    zIndex: 1,
  },
  segmentedTabAnimated: {
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    zIndex: 1,
  },
  segmentedTabFill: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputFieldRoot: {
    minWidth: 0,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADII.md,
    borderWidth: 1,
    minHeight: 48,
    minWidth: 0,
    paddingHorizontal: SPACING.sm,
  },
  input: {
    flex: 1,
    minWidth: 0,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
  },
  inputMultiline: {
    minHeight: 84,
    textAlignVertical: 'top',
  },
  inputAdornment: {
    marginHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
