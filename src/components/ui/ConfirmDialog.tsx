import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { AlertTriangle, Trash2 } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { getElevation, RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import { Button } from './Primitives';

export interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  /** Optional compact preview card shown between the message and buttons (e.g. transaction summary) */
  preview?: {
    label: string;
    value?: string;
    sublabel?: string;
  } | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  loading = false,
  preview = null,
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  const { colors, isDark, reducedMotion } = useTheme();
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(visible ? 1 : 0);

  if (visible && !mounted) {
    setMounted(true);
  } else if (!visible && mounted && reducedMotion) {
    setMounted(false);
  }

  const finishClose = useCallback(() => {
    setMounted(false);
  }, []);

  useEffect(() => {
    if (visible) {
      if (reducedMotion) {
        progress.value = 1;
      } else {
        progress.value = 0;
        progress.value = withTiming(1, {
          duration: 180,
          easing: Easing.out(Easing.cubic),
        });
      }
    } else if (mounted && !reducedMotion) {
      progress.value = withTiming(
        0,
        {
          duration: 150,
          easing: Easing.in(Easing.cubic),
        },
        (finished) => {
          if (finished) scheduleOnRN(finishClose);
        },
      );
    }
  }, [visible, mounted, reducedMotion, progress, finishClose]);

  const backdropAnimStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
  }));

  const cardAnimStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ scale: 0.94 + progress.value * 0.06 }],
  }));

  if (!mounted) return null;

  const iconBg = destructive ? colors.expenseSoft : colors.accentSoft;
  const iconColor = destructive ? colors.expense : colors.accent;

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => {
        if (!loading) onCancel();
      }}
    >
      <View style={styles.root} pointerEvents={visible ? 'auto' : 'none'}>
        <Animated.View
          style={[styles.backdrop, { backgroundColor: colors.scrim }, backdropAnimStyle]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            disabled={loading}
            onPress={() => {
              haptics.selection();
              onCancel();
            }}
            accessibilityRole="button"
            accessibilityLabel="Dismiss dialog"
          />
        </Animated.View>

        <Animated.View
          style={[
            styles.card,
            getElevation(3, isDark),
            {
              backgroundColor: colors.surface,
              borderColor: colors.borderStrong,
            },
            cardAnimStyle,
          ]}
        >
          <View style={[styles.iconBadge, { backgroundColor: iconBg }]}>
            {destructive ? (
              <Trash2 size={22} color={iconColor} strokeWidth={2.1} />
            ) : (
              <AlertTriangle size={22} color={iconColor} strokeWidth={2.1} />
            )}
          </View>

          <Text
            style={[TYPOGRAPHY.title3, styles.title, { color: colors.textPrimary }]}
            accessibilityRole="header"
          >
            {title}
          </Text>

          <Text style={[TYPOGRAPHY.subheadline, styles.message, { color: colors.textSecondary }]}>
            {message}
          </Text>

          {preview ? (
            <View
              style={[
                styles.previewBox,
                {
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              <View style={styles.previewLeft}>
                <Text
                  style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}
                  numberOfLines={1}
                >
                  {preview.label}
                </Text>
                {preview.sublabel ? (
                  <Text
                    style={[TYPOGRAPHY.caption, { color: colors.textTertiary, marginTop: 2 }]}
                    numberOfLines={1}
                  >
                    {preview.sublabel}
                  </Text>
                ) : null}
              </View>
              {preview.value ? (
                <Text
                  style={[
                    TYPOGRAPHY.amountMd,
                    {
                      color: destructive ? colors.expense : colors.textPrimary,
                      fontVariant: ['tabular-nums'],
                    },
                  ]}
                  numberOfLines={1}
                >
                  {preview.value}
                </Text>
              ) : null}
            </View>
          ) : null}

          <View style={styles.actions}>
            <Button
              title={cancelLabel}
              variant="secondary"
              size="md"
              disabled={loading}
              onPress={onCancel}
              style={styles.actionBtn}
            />
            <Button
              title={confirmLabel}
              variant={destructive ? 'danger' : 'primary'}
              size="md"
              loading={loading}
              onPress={onConfirm}
              style={styles.actionBtn}
            />
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: RADII.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.lg,
    alignItems: 'center',
  },
  iconBadge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  title: {
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  message: {
    textAlign: 'center',
    lineHeight: 21,
    marginTop: 6,
  },
  previewBox: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    marginTop: SPACING.md,
  },
  previewLeft: {
    flex: 1,
    minWidth: 0,
  },
  actions: {
    width: '100%',
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.lg,
  },
  actionBtn: {
    flex: 1,
  },
});
