import React, { useEffect } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '@/theme';

export type PremiumBarTone = 'accent' | 'income' | 'warning' | 'expense' | 'custom';

export interface PremiumBarProps {
  /** Progress value from 0 to 100. */
  progress: number;
  /** Visual height of the bar track. Default: 8 */
  height?: number;
  tone?: PremiumBarTone;
  /** Custom primary color when tone="custom". */
  color?: string;
  /** Show subtle 25% / 50% / 75% reference notches inside the track. */
  showTicks?: boolean;
  /** Optional reference marker (0-100), e.g. elapsed month pace. */
  markerPct?: number | null;
  /** Minimum visible fill width (%) when progress > 0. Default: 3 */
  minFillPct?: number;
  style?: StyleProp<ViewStyle>;
}

function resolveGradient(
  tone: PremiumBarTone,
  customColor: string | undefined,
  colors: ReturnType<typeof useTheme>['colors'],
  isDark: boolean,
): readonly [string, string] {
  switch (tone) {
    case 'expense':
      return isDark ? ['#B83B3B', '#F27474'] : ['#B92C2C', '#E25555'];
    case 'warning':
      return isDark ? ['#B67B1B', '#F3BE53'] : ['#9E650B', '#D99326'];
    case 'income':
      return isDark ? ['#168A65', '#4CE0AE'] : ['#065F43', '#159A70'];
    case 'custom': {
      const base = customColor ?? colors.accent;
      return [base, base];
    }
    case 'accent':
    default:
      return isDark ? [colors.accent, '#7FE7C3'] : [colors.accent, '#1B9E75'];
  }
}

/**
 * Refined recessed track with luminous gradient fill, top specular highlight,
 * optional Swiss-style reference ticks, and an optional pace marker.
 */
export function PremiumBar({
  progress,
  height = 8,
  tone = 'accent',
  color,
  showTicks = false,
  markerPct = null,
  minFillPct = 3,
  style,
}: PremiumBarProps) {
  const { colors, isDark, reducedMotion } = useTheme();
  const clamped = Math.min(100, Math.max(0, Number.isFinite(progress) ? progress : 0));
  const targetPct = clamped > 0 ? Math.max(minFillPct, clamped) : 0;

  const animPct = useSharedValue(reducedMotion ? targetPct : 0);

  useEffect(() => {
    if (reducedMotion) {
      animPct.set(targetPct);
    } else {
      animPct.set(
        withTiming(targetPct, {
          duration: 520,
          easing: Easing.out(Easing.cubic),
        }),
      );
    }
  }, [animPct, reducedMotion, targetPct]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${animPct.value}%`,
  }));

  const radius = Math.ceil(height / 2);
  const trackBg = isDark ? 'rgba(255, 255, 255, 0.065)' : 'rgba(9, 9, 11, 0.055)';
  const trackBorder = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(9, 9, 11, 0.07)';
  const tickColor = isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(9, 9, 11, 0.11)';
  const [gradStart, gradEnd] = resolveGradient(tone, color, colors, isDark);

  const validMarker =
    markerPct !== null && Number.isFinite(markerPct)
      ? Math.min(98, Math.max(2, markerPct))
      : null;

  return (
    <View style={[styles.wrap, style]}>
      <View
        style={[
          styles.track,
          {
            height,
            borderRadius: radius,
            backgroundColor: trackBg,
            borderColor: trackBorder,
          },
        ]}
      >
        {showTicks ? (
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {[25, 50, 75].map((pct) => (
              <View
                key={pct}
                style={[
                  styles.tick,
                  {
                    left: `${pct}%`,
                    backgroundColor: tickColor,
                  },
                ]}
              />
            ))}
          </View>
        ) : null}

        <Animated.View style={[styles.fillClip, { borderRadius: radius }, fillStyle]}>
          <LinearGradient
            colors={tone === 'custom' && color ? [color, color] : [gradStart, gradEnd]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
          {/* Subtle top specular sheen for depth */}
          <LinearGradient
            pointerEvents="none"
            colors={[
              isDark ? 'rgba(255, 255, 255, 0.24)' : 'rgba(255, 255, 255, 0.36)',
              'rgba(255, 255, 255, 0)',
            ]}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={styles.sheen}
          />
        </Animated.View>
      </View>

      {validMarker !== null ? (
        <View
          pointerEvents="none"
          style={[
            styles.marker,
            {
              left: `${validMarker}%`,
              height: height + 6,
              backgroundColor: colors.textPrimary,
              borderColor: colors.surface,
            },
          ]}
        />
      ) : null}
    </View>
  );
}

export interface StackedBarSegment {
  key: string;
  sharePct: number;
  color: string;
}

export interface StackedAllocationBarProps {
  segments: readonly StackedBarSegment[];
  height?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Multi-segment proportional ribbon bar for top-level spending composition.
 */
export function StackedAllocationBar({
  segments,
  height = 8,
  style,
}: StackedAllocationBarProps) {
  const { isDark } = useTheme();
  const radius = Math.ceil(height / 2);
  const trackBg = isDark ? 'rgba(255, 255, 255, 0.065)' : 'rgba(9, 9, 11, 0.055)';
  const trackBorder = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(9, 9, 11, 0.07)';

  const visible = segments.filter((s) => s.sharePct > 0);
  const totalShown = visible.reduce((sum, s) => sum + s.sharePct, 0);
  const remainder = Math.max(0, 100 - totalShown);

  return (
    <View
      style={[
        styles.stackedTrack,
        {
          height,
          borderRadius: radius,
          backgroundColor: trackBg,
          borderColor: trackBorder,
        },
        style,
      ]}
    >
      {visible.map((seg, idx) => (
        <View
          key={seg.key}
          style={[
            styles.stackedSegment,
            {
              flex: Math.max(2, seg.sharePct),
              backgroundColor: seg.color,
              marginRight: idx < visible.length - 1 || remainder > 1 ? 2 : 0,
              borderTopLeftRadius: idx === 0 ? radius : 2,
              borderBottomLeftRadius: idx === 0 ? radius : 2,
              borderTopRightRadius: idx === visible.length - 1 && remainder <= 1 ? radius : 2,
              borderBottomRightRadius: idx === visible.length - 1 && remainder <= 1 ? radius : 2,
            },
          ]}
        >
          <LinearGradient
            pointerEvents="none"
            colors={[
              isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(255, 255, 255, 0.34)',
              'rgba(255, 255, 255, 0)',
            ]}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={styles.sheen}
          />
        </View>
      ))}
      {remainder > 1 ? <View style={{ flex: remainder }} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
    justifyContent: 'center',
  },
  track: {
    width: '100%',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
  tick: {
    position: 'absolute',
    top: 1,
    bottom: 1,
    width: StyleSheet.hairlineWidth,
  },
  fillClip: {
    height: '100%',
    overflow: 'hidden',
  },
  sheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '52%',
  },
  marker: {
    position: 'absolute',
    width: 3,
    marginLeft: -1.5,
    borderRadius: 2,
    borderWidth: StyleSheet.hairlineWidth,
  },
  stackedTrack: {
    width: '100%',
    flexDirection: 'row',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 1,
  },
  stackedSegment: {
    height: '100%',
    overflow: 'hidden',
  },
});
