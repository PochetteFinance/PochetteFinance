import React, { useEffect } from 'react';
import { useWindowDimensions, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/components/Typography';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Eye, EyeOff } from 'lucide-react-native';
import { useTheme, MOTION, RADII, TYPOGRAPHY } from '@/theme';
import { formatMoney } from '@/utils/money';
import { haptics } from '@/utils/haptics';

export interface AnimatedBalanceProps {
  amountMinor: number;
  currencyCode: string;
  masked?: boolean;
  onToggleMask?: () => void;
  showSign?: boolean;
  size?: 'hero' | 'display' | 'lg';
  showCurrencyBadge?: boolean;
  onDarkSurface?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function AnimatedBalance({
  amountMinor,
  currencyCode,
  masked = false,
  onToggleMask,
  showSign = false,
  size = 'hero',
  showCurrencyBadge = true,
  onDarkSurface = false,
  style,
}: AnimatedBalanceProps) {
  const { colors, reducedMotion } = useTheme();
  const opacity = useSharedValue(1);
  const scale = useSharedValue(1);

  const { width } = useWindowDimensions();
  const formatted = formatMoney(amountMinor, currencyCode, { showSign, masked });

  useEffect(() => {
    if (reducedMotion) return;
    opacity.value = withSequence(
      withTiming(0.65, { duration: 90 }),
      withTiming(1, { duration: MOTION.durationNormal }),
    );
    scale.value = withSequence(
      withTiming(0.985, { duration: 90 }),
      withTiming(1, { duration: MOTION.durationNormal }),
    );
  }, [amountMinor, currencyCode, masked, reducedMotion, opacity, scale]);

  const animatedTextStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  const typoStyle =
    size === 'hero'
      ? TYPOGRAPHY.heroBalance
      : size === 'display'
        ? TYPOGRAPHY.display
        : TYPOGRAPHY.amountLg;

  const stacked = size === 'hero' && (width < 375 || formatted.length > 11);
  // React Native Web doesn't scale single-line balances with adjustsFontSizeToFit.
  const availableWidth = width - (stacked ? 72 : 170);
  const amountSize = Math.min(
    typoStyle.fontSize ?? 40,
    Math.max(18, availableWidth / (formatted.length * 0.6)),
  );

  return (
    <View style={[stacked ? styles.stacked : styles.row, style]}>
      <Animated.View style={[!stacked && styles.valueWrap, animatedTextStyle]}>
        <Text
          style={[
            typoStyle,
            {
              fontSize: amountSize,
              color: onDarkSurface ? '#FAFAFA' : colors.textPrimary,
            },
            onDarkSurface && styles.darkSurfaceTextShadow,
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.62}
          accessibilityLabel={masked ? 'Balance hidden' : formatted}
        >
          {formatted}
        </Text>
      </Animated.View>

      <View style={styles.trailing}>
        {showCurrencyBadge ? (
          <View
            style={[
              styles.currencyPill,
              {
                backgroundColor: onDarkSurface ? 'rgba(255, 255, 255, 0.09)' : colors.surfaceSubtle,
                borderColor: onDarkSurface ? 'rgba(255, 255, 255, 0.18)' : colors.border,
              },
            ]}
          >
            <Text
              style={[
                TYPOGRAPHY.caption,
                { color: onDarkSurface ? 'rgba(255, 255, 255, 0.84)' : colors.textSecondary },
              ]}
            >
              {currencyCode.toUpperCase()}
            </Text>
          </View>
        ) : null}

        {onToggleMask ? (
          <Pressable
            onPress={() => {
              haptics.selection();
              onToggleMask();
            }}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={masked ? 'Show balances' : 'Hide balances'}
            style={[
              styles.eyeButton,
              {
                backgroundColor: onDarkSurface ? 'rgba(255, 255, 255, 0.09)' : colors.surfaceSubtle,
                borderColor: onDarkSurface ? 'rgba(255, 255, 255, 0.18)' : colors.border,
              },
            ]}
          >
            {masked ? (
              <EyeOff
                size={16}
                color={onDarkSurface ? 'rgba(255, 255, 255, 0.84)' : colors.textSecondary}
                strokeWidth={2}
              />
            ) : (
              <Eye
                size={16}
                color={onDarkSurface ? 'rgba(255, 255, 255, 0.84)' : colors.textSecondary}
                strokeWidth={2}
              />
            )}
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stacked: { gap: 4, alignItems: 'flex-start' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  valueWrap: {
    flex: 1,
    minWidth: 0,
  },
  darkSurfaceTextShadow: {
    textShadowColor: 'rgba(0, 0, 0, 0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  trailing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  currencyPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  eyeButton: {
    width: 34,
    height: 34,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
