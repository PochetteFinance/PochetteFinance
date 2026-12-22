import React, { useEffect } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { usePathname } from 'expo-router';
import { ArrowLeft, Plus } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { Button } from '@/components/ui';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';

export const DESKTOP_PAGE_PADDING_X = SPACING.xl;
export const DESKTOP_PAGE_PADDING_TOP = SPACING.lg;

/**
 * Consistent page title with a subtle fade-and-glide entrance whenever the route changes.
 * Respects reducedMotion and keeps exact line-height metrics across desktop and mobile.
 */
export function AnimatedPageTitle({
  children,
  style,
  numberOfLines = 1,
}: {
  children: React.ReactNode;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  const { colors, reducedMotion } = useTheme();
  const pathname = usePathname();
  const opacity = useSharedValue(reducedMotion ? 1 : 0);
  const translateY = useSharedValue(reducedMotion ? 0 : 6);

  useEffect(() => {
    if (reducedMotion) {
      opacity.set(1);
      translateY.set(0);
      return;
    }
    opacity.set(0);
    translateY.set(6);
    opacity.set(withTiming(1, { duration: 190, easing: Easing.out(Easing.cubic) }));
    translateY.set(withTiming(0, { duration: 220, easing: Easing.out(Easing.cubic) }));
  }, [pathname, children, reducedMotion, opacity, translateY]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return (
    <Animated.View style={animStyle}>
      <Text
        accessibilityRole="header"
        style={[TYPOGRAPHY.pageTitle, { color: colors.textPrimary }, style]}
        numberOfLines={numberOfLines}
      >
        {children}
      </Text>
    </Animated.View>
  );
}

export interface ResponsiveHeaderProps {
  title: string;
  subtitle?: string;
  /** Fallback route for safeGoBack when browser history is empty */
  backFallback?: string;
  /** Custom back handler */
  onBack?: () => void;
  /** Hide back arrow on desktop when this route is already in the persistent sidebar */
  hideBackOnDesktop?: boolean;
  /** Right-side action buttons or badges */
  right?: React.ReactNode;
  /** Show bottom hairline border */
  bordered?: boolean;
  /** Optional max width override on desktop */
  maxWidth?: number;
}

/**
 * Unified top navigation bar that looks native on mobile and scales cleanly
 * into a laptop-scale desktop header aligned with the page container.
 */
export function ResponsiveHeader({
  title,
  subtitle,
  backFallback = '/(tabs)',
  onBack,
  hideBackOnDesktop = false,
  right,
  bordered = true,
  maxWidth,
}: ResponsiveHeaderProps) {
  const { colors } = useTheme();
  const { isDesktop, pageMaxWidth } = useResponsive();
  const showBack = !isDesktop || !hideBackOnDesktop;
  const handleBack = onBack ?? (() => safeGoBack(backFallback));

  return (
    <View
      style={[
        styles.outer,
        bordered && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.hairline },
      ]}
    >
      <View
        style={[
          styles.inner,
          isDesktop && {
            maxWidth: maxWidth ?? pageMaxWidth,
            paddingHorizontal: DESKTOP_PAGE_PADDING_X,
            paddingTop: DESKTOP_PAGE_PADDING_TOP,
            paddingBottom: SPACING.md,
          },
        ]}
      >
        <View style={styles.left}>
          {showBack ? (
            <Pressable
              onPress={handleBack}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              style={({ pressed, hovered }) => [
                styles.backBtn,
                isDesktop && styles.desktopBackBtn,
                {
                  backgroundColor: pressed
                    ? colors.surfacePressed
                    : hovered
                      ? colors.surfaceSubtle
                      : 'transparent',
                },
              ]}
            >
              <ArrowLeft size={isDesktop ? 19 : 21} color={colors.textPrimary} strokeWidth={2} />
            </Pressable>
          ) : null}
          <View style={styles.titleWrap}>
            {isDesktop ? (
              <AnimatedPageTitle
                style={hideBackOnDesktop ? TYPOGRAPHY.pageTitle : TYPOGRAPHY.title1}
                numberOfLines={1}
              >
                {title}
              </AnimatedPageTitle>
            ) : (
              <Text
                style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}
                numberOfLines={1}
              >
                {title}
              </Text>
            )}
            {subtitle ? (
              <Text
                style={[TYPOGRAPHY.caption, { color: colors.textTertiary, marginTop: 2 }]}
                numberOfLines={1}
              >
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>

        {right ? <View style={styles.right}>{right}</View> : <View style={styles.spacer} />}
      </View>
    </View>
  );
}

/**
 * Unified primary "+" action for ResponsiveHeader's `right` slot.
 * Renders a compact accent icon button on mobile and a labeled small Button on desktop.
 */
export function HeaderAddButton({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const { isDesktop } = useResponsive();

  if (isDesktop) {
    return (
      <Button
        title={label}
        size="sm"
        onPress={onPress}
        leftElement={<Plus size={16} color={colors.onAccent} strokeWidth={2.4} />}
      />
    );
  }

  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.headerAddBtn,
        {
          backgroundColor: colors.accent,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <Plus size={19} color={colors.onAccent} strokeWidth={2.4} />
    </Pressable>
  );
}

/**
 * Returns standard desktop scroll content container style aligned with ResponsiveHeader.
 */
export function useDesktopContentStyle(maxWidth?: number): StyleProp<ViewStyle> {
  const { isDesktop, pageMaxWidth } = useResponsive();
  if (!isDesktop) return undefined;
  return {
    width: '100%',
    maxWidth: maxWidth ?? pageMaxWidth,
    alignSelf: 'center',
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.lg,
    paddingBottom: 56,
  };
}

const styles = StyleSheet.create({
  outer: {
    width: '100%',
  },
  inner: {
    width: '100%',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    gap: SPACING.sm,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flex: 1,
    minWidth: 0,
  },
  titleWrap: {
    flex: 1,
    minWidth: 0,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopBackBtn: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    flexShrink: 0,
  },
  headerAddBtn: {
    width: 36,
    height: 36,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spacer: {
    width: 36,
  },
});
