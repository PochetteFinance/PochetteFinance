import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { ArrowLeft } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';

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
            paddingHorizontal: SPACING.xl,
            paddingVertical: SPACING.md,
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
            <Text
              style={[
                isDesktop ? TYPOGRAPHY.title1 : TYPOGRAPHY.headline,
                { color: colors.textPrimary },
              ]}
              numberOfLines={1}
            >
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
        </View>

        {right ? <View style={styles.right}>{right}</View> : <View style={styles.spacer} />}
      </View>
    </View>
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
  spacer: {
    width: 36,
  },
});
