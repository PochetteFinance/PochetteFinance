import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { Text } from '@/components/Typography';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Archive, Trash2, X } from 'lucide-react-native';
import { useTheme, RADII, SPACING, TYPOGRAPHY, getElevation } from '@/theme';
import { useResponsive } from '@/hooks/useResponsive';
import { useFinanceStore } from '@/store/useFinanceStore';
import type { UndoToastState } from '@/types/store';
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
  const restoreAccount = useFinanceStore((s) => s.restoreAccount);
  const archiveAccount = useFinanceStore((s) => s.archiveAccount);
  const dismissUndoToast = useFinanceStore((s) => s.dismissUndoToast);

  const [renderedToast, setRenderedToast] = useState<UndoToastState | null>(undoToast);

  if (undoToast && undoToast !== renderedToast) {
    setRenderedToast(undoToast);
  } else if (!undoToast && renderedToast && reducedMotion) {
    setRenderedToast(null);
  }

  const translateY = useSharedValue(16);
  const opacity = useSharedValue(0);

  const clearRendered = useCallback(() => {
    setRenderedToast(null);
  }, []);

  useEffect(() => {
    if (undoToast) {
      if (reducedMotion) {
        translateY.value = 0;
        opacity.value = 1;
      } else {
        translateY.value = 16;
        opacity.value = 0;
        translateY.value = withTiming(0, { duration: 200, easing: Easing.out(Easing.cubic) });
        opacity.value = withTiming(1, { duration: 180, easing: Easing.out(Easing.cubic) });
      }

      const remainingMs = Math.max(500, undoToast.expiresAt - Date.now());
      const timer = setTimeout(() => {
        dismissUndoToast();
      }, remainingMs);

      return () => clearTimeout(timer);
    }

    if (renderedToast && !reducedMotion) {
      translateY.value = withTiming(12, { duration: 150, easing: Easing.in(Easing.cubic) });
      opacity.value = withTiming(0, { duration: 150, easing: Easing.in(Easing.cubic) }, (finished) => {
        if (finished) scheduleOnRN(clearRendered);
      });
    }
    return undefined;
  }, [undoToast, renderedToast, reducedMotion, translateY, opacity, dismissUndoToast, clearRendered]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  if (!renderedToast) return null;

  const isArchive = renderedToast.kind === 'account-archive';
  const bottomOffset = isDesktop
    ? 24
    : Math.max(insets.bottom, 12) + (aboveDock ? 84 : 16);

  const handleUndo = () => {
    haptics.success();
    if (renderedToast.kind === 'account-delete' && renderedToast.accountId) {
      restoreAccount(renderedToast.accountId).catch(() => {});
    } else if (renderedToast.kind === 'account-archive' && renderedToast.accountId) {
      archiveAccount(renderedToast.accountId, renderedToast.previousArchived ?? false)
        .then(() => dismissUndoToast())
        .catch(() => {});
    } else if (renderedToast.transactionId) {
      restoreTransaction(renderedToast.transactionId).catch(() => {});
    }
  };

  return (
    <Animated.View
      pointerEvents={undoToast ? 'box-none' : 'none'}
      style={[styles.wrapper, { bottom: bottomOffset }, animStyle]}
    >
      <View
        style={[
          styles.bannerOuter,
          {
            borderColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.08)',
          },
          getElevation(3, isDark),
        ]}
      >
        <View style={styles.bannerClip}>
          {Platform.OS !== 'android' ? (
            <BlurView
              intensity={60}
              tint={isDark ? 'dark' : 'light'}
              style={StyleSheet.absoluteFill}
            />
          ) : null}
          <View
            style={[
              styles.bannerInner,
              {
                backgroundColor: isDark
                  ? Platform.OS === 'android'
                    ? 'rgba(28,28,34,0.92)'
                    : 'rgba(28,28,34,0.68)'
                  : Platform.OS === 'android'
                    ? 'rgba(255,255,255,0.94)'
                    : 'rgba(255,255,255,0.72)',
              },
            ]}
          >
            {isArchive ? (
              <Archive size={16} color={colors.textSecondary} strokeWidth={2} />
            ) : (
              <Trash2 size={16} color={colors.expense} strokeWidth={2} />
            )}

            <Text
              style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '500', flex: 1 }]}
              numberOfLines={1}
            >
              {renderedToast.message}
            </Text>

            <View style={[styles.divider, { backgroundColor: colors.borderStrong }]} />

            <Pressable
              onPress={handleUndo}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={isArchive ? 'Undo archive' : 'Undo delete'}
              style={({ pressed }) => [styles.undoBtn, pressed && { opacity: 0.6 }]}
            >
              <Text style={[TYPOGRAPHY.callout, { color: colors.accent, fontWeight: '600' }]}>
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
              style={({ pressed }) => [styles.dismissBtn, pressed && { opacity: 0.5 }]}
            >
              <X size={15} color={colors.textTertiary} strokeWidth={1.9} />
            </Pressable>
          </View>
        </View>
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
    zIndex: 60,
  },
  bannerOuter: {
    width: '100%',
    maxWidth: 380,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  bannerClip: {
    borderRadius: RADII.pill,
    overflow: 'hidden',
  },
  bannerInner: {
    minHeight: 48,
    paddingLeft: SPACING.md,
    paddingRight: SPACING.xs + 2,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  divider: {
    width: StyleSheet.hairlineWidth,
    height: 18,
  },
  undoBtn: {
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  dismissBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
