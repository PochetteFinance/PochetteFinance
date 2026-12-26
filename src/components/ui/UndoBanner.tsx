import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Text } from '@/components/Typography';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Archive, Check, Trash2 } from 'lucide-react-native';
import { useTheme, RADII, SPACING, TYPOGRAPHY, getElevation } from '@/theme';
import { useFinanceStore } from '@/store/useFinanceStore';
import type { UndoToastState } from '@/types/store';
import { haptics } from '@/utils/haptics';

const SPRING_IN = { damping: 24, stiffness: 320, mass: 0.75 };

export interface UndoBannerProps {
  /** Retained for compatibility; banner floats cleanly below the top safe area. */
  aboveDock?: boolean;
}

export function UndoBanner(_props: UndoBannerProps) {
  const { colors, isDark, reducedMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const undoToast = useFinanceStore((s) => s.undoToast);
  const restoreTransaction = useFinanceStore((s) => s.restoreTransaction);
  const restoreAccount = useFinanceStore((s) => s.restoreAccount);
  const restoreVehicle = useFinanceStore((s) => s.restoreVehicle);
  const restoreSavingsGoal = useFinanceStore((s) => s.restoreSavingsGoal);
  const archiveAccount = useFinanceStore((s) => s.archiveAccount);
  const undoRecurringConfirmation = useFinanceStore((s) => s.undoRecurringConfirmation);
  const dismissUndoToast = useFinanceStore((s) => s.dismissUndoToast);

  const [renderedToast, setRenderedToast] = useState<UndoToastState | null>(undoToast);

  if (undoToast && undoToast !== renderedToast) {
    setRenderedToast(undoToast);
  } else if (!undoToast && renderedToast && reducedMotion) {
    setRenderedToast(null);
  }

  const translateY = useSharedValue(-24);
  const dragY = useSharedValue(0);
  const opacity = useSharedValue(0);
  const scale = useSharedValue(0.95);

  const clearRendered = useCallback(() => {
    setRenderedToast(null);
  }, []);

  const dismissNow = useCallback(() => {
    dismissUndoToast();
  }, [dismissUndoToast]);

  useEffect(() => {
    if (undoToast) {
      dragY.value = 0;
      if (reducedMotion) {
        dragY.set(0);
        translateY.set(0);
        opacity.set(1);
        scale.set(1);
      } else {
        dragY.set(0);
        translateY.set(-24);
        opacity.set(0);
        scale.set(0.95);
        translateY.set(withSpring(0, SPRING_IN));
        scale.set(withSpring(1, SPRING_IN));
        opacity.set(withTiming(1, { duration: 180, easing: Easing.out(Easing.cubic) }));
      }

      const remainingMs = Math.max(500, undoToast.expiresAt - Date.now());
      const timer = setTimeout(() => {
        dismissUndoToast();
      }, remainingMs);

      return () => clearTimeout(timer);
    }

    if (renderedToast && !reducedMotion) {
      translateY.set(withTiming(-20, { duration: 160, easing: Easing.in(Easing.cubic) }));
      scale.set(withTiming(0.95, { duration: 160, easing: Easing.in(Easing.cubic) }));
      opacity.set(
        withTiming(0, { duration: 150, easing: Easing.in(Easing.cubic) }, (finished) => {
          if (finished) scheduleOnRN(clearRendered);
        }),
      );
    }
    return undefined;
  }, [undoToast, renderedToast, reducedMotion, translateY, dragY, opacity, scale, dismissUndoToast, clearRendered]);

  const swipeUpDismiss = useMemo(
    () =>
      Gesture.Pan()
        .enabled(Platform.OS !== 'web')
        .activeOffsetY(-8)
        .failOffsetX([-20, 20])
        .onUpdate((e) => {
          'worklet';
          dragY.set(Math.min(0, e.translationY));
        })
        .onEnd((e) => {
          'worklet';
          if (e.translationY < -24 || e.velocityY < -350) {
            scheduleOnRN(dismissNow);
          } else {
            dragY.set(withSpring(0, SPRING_IN));
          }
        }),
    [dragY, dismissNow],
  );

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [
      { translateY: translateY.value + dragY.value },
      { scale: scale.value },
    ],
  }));

  if (!renderedToast) return null;

  const isArchive = renderedToast.kind === 'account-archive';
  const isRecurringConfirm = renderedToast.kind === 'recurring-confirm';
  const isInfo = renderedToast.kind === 'info';
  const topOffset = Math.max(insets.top, 12) + 8;

  const handleUndo = () => {
    haptics.success();
    if (
      renderedToast.kind === 'recurring-confirm' &&
      renderedToast.recurringId &&
      renderedToast.recurringDueDate &&
      renderedToast.previousNextDueDate &&
      renderedToast.transactionId
    ) {
      undoRecurringConfirmation({
        ruleId: renderedToast.recurringId,
        dueDate: renderedToast.recurringDueDate,
        occurrenceId: renderedToast.occurrenceId,
        previousNextDueDate: renderedToast.previousNextDueDate,
        transactionId: renderedToast.transactionId,
      }).catch(() => {});
    } else if (renderedToast.kind === 'account-delete' && renderedToast.accountId) {
      restoreAccount(renderedToast.accountId).catch(() => {});
    } else if (renderedToast.kind === 'vehicle-delete' && renderedToast.vehicleId) {
      restoreVehicle(renderedToast.vehicleId).catch(() => {});
    } else if (renderedToast.kind === 'goal-delete' && renderedToast.goalId) {
      restoreSavingsGoal(renderedToast.goalId).catch(() => {});
    } else if (renderedToast.kind === 'account-archive' && renderedToast.accountId) {
      archiveAccount(renderedToast.accountId, renderedToast.previousArchived ?? false)
        .then(() => dismissUndoToast())
        .catch(() => {});
    } else if (renderedToast.kind === 'transaction-bulk' && renderedToast.transactionIds?.length) {
      const ids = renderedToast.transactionIds;
      dismissUndoToast();
      void (async () => {
        for (const id of ids) {
          await restoreTransaction(id).catch(() => {});
        }
      })();
    } else if (renderedToast.transactionId) {
      restoreTransaction(renderedToast.transactionId).catch(() => {});
    }
  };

  return (
    <Animated.View
      pointerEvents={undoToast ? 'box-none' : 'none'}
      style={[styles.wrapper, { top: topOffset }, animStyle]}
    >
      <GestureDetector gesture={swipeUpDismiss}>
        <View
          style={[
            styles.capsule,
            !isInfo && styles.capsuleWithAction,
            {
              backgroundColor: isDark ? colors.surfaceElevated : colors.surface,
              borderColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(9,9,11,0.10)',
            },
            getElevation(3, isDark),
          ]}
        >
          {isInfo || isRecurringConfirm ? (
            <Check size={15} color={colors.accent} strokeWidth={2.5} />
          ) : isArchive ? (
            <Archive size={15} color={colors.textSecondary} strokeWidth={2} />
          ) : (
            <Trash2 size={15} color={colors.expense} strokeWidth={2} />
          )}

          <Text
            style={[
              TYPOGRAPHY.subheadline,
              styles.message,
              { color: colors.textPrimary, fontWeight: '600' },
            ]}
            numberOfLines={1}
          >
            {renderedToast.message}
          </Text>

          {!isInfo ? (
            <Pressable
              onPress={handleUndo}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={
                isRecurringConfirm ? 'Undo payment confirmation' : isArchive ? 'Undo archive' : 'Undo delete'
              }
              style={({ pressed }) => [
                styles.undoPill,
                {
                  backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                  borderColor: colors.borderStrong,
                },
              ]}
            >
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  { color: colors.textPrimary, fontWeight: '600' },
                ]}
              >
                Undo
              </Text>
            </Pressable>
          ) : null}
        </View>
      </GestureDetector>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: SPACING.md,
    right: SPACING.md,
    alignItems: 'center',
    zIndex: 80,
  },
  capsule: {
    maxWidth: '94%',
    minHeight: 42,
    borderRadius: RADII.pill,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  capsuleWithAction: {
    paddingLeft: 15,
    paddingRight: 7,
    paddingVertical: 6,
    gap: 10,
  },
  message: {
    flexShrink: 1,
  },
  undoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
