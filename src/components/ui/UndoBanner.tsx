import React, { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/Typography';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RotateCcw, X } from 'lucide-react-native';
import { useTheme, MOTION, RADII, SPACING, TYPOGRAPHY, getElevation } from '@/theme';
import { useResponsive } from '@/hooks/useResponsive';
import { useFinanceStore } from '@/store/useFinanceStore';
import { haptics } from '@/utils/haptics';

export interface UndoBannerProps {
  /** Whether a FloatingDock tab bar is present beneath the banner */
  aboveDock?: boolean;
}

export function UndoBanner({ aboveDock = true }: UndoBannerProps) {
  const { colors, isDark, reducedMotion } = useTheme();
  const { isDesktop } = useResponsive();
  const insets = useSafeAreaInsets();
  const undoToast = useFinanceStore((s) => s.undoToast);
  const restoreTransaction = useFinanceStore((s) => s.restoreTransaction);
  const dismissUndoToast = useFinanceStore((s) => s.dismissUndoToast);

  const translateY = useSharedValue(24);
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (!undoToast) {
      translateY.value = 24;
      opacity.value = 0;
      return;
    }

    if (reducedMotion) {
      translateY.value = 0;
      opacity.value = 1;
    } else {
      translateY.value = withSpring(0, MOTION.springSnappy);
      opacity.value = withTiming(1, { duration: 180 });
    }

    const remainingMs = Math.max(500, undoToast.expiresAt - Date.now());
    const timer = setTimeout(() => {
      dismissUndoToast();
    }, remainingMs);

    return () => clearTimeout(timer);
  }, [undoToast, reducedMotion, translateY, opacity, dismissUndoToast]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  if (!undoToast) return null;

  const bottomOffset = isDesktop
    ? 24
    : Math.max(insets.bottom, 12) + (aboveDock ? 84 : 16);

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.wrapper, { bottom: bottomOffset }, animStyle]}
    >
      <View
        style={[
          styles.banner,
          {
            backgroundColor: isDark ? '#1E1E24' : '#18181B',
            borderColor: 'rgba(255,255,255,0.12)',
          },
          getElevation(3, isDark),
        ]}
      >
        <Text style={[TYPOGRAPHY.callout, { color: '#FAFAFA', flex: 1 }]} numberOfLines={1}>
          {undoToast.message}
        </Text>

        <Pressable
          onPress={() => {
            haptics.success();
            restoreTransaction(undoToast.transactionId).catch(() => {});
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Undo delete"
          style={[styles.undoBtn, { backgroundColor: colors.accentSoft }]}
        >
          <RotateCcw size={14} color={colors.accent} strokeWidth={2.2} />
          <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '700' }]}>
            Undo
          </Text>
        </Pressable>

        <Pressable
          onPress={() => {
            haptics.selection();
            dismissUndoToast();
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
          style={styles.dismissBtn}
        >
          <X size={16} color="rgba(250,250,250,0.65)" strokeWidth={2} />
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: SPACING.md,
    right: SPACING.md,
    alignItems: 'center',
    zIndex: 50,
  },
  banner: {
    width: '100%',
    maxWidth: 460,
    minHeight: 50,
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingLeft: SPACING.md,
    paddingRight: SPACING.xs,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  undoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.pill,
  },
  dismissBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
