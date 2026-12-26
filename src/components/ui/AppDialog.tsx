import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Text } from '@/components/Typography';
import { getElevation, RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import { registerEscapeHandler } from '@/utils/escapeStack';
import { useWebAutoFocusFirstField } from '@/utils/webAutoFocus';

export interface AppDialogProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  message?: string;
  icon?: React.ReactNode;
  tone?: 'default' | 'danger' | 'warning';
  dismissible?: boolean;
  children?: React.ReactNode;
  footer?: React.ReactNode;
}

export function AppDialog({
  visible,
  onClose,
  title,
  message,
  icon,
  tone = 'default',
  dismissible = true,
  children,
  footer,
}: AppDialogProps) {
  const { colors, isDark, reducedMotion } = useTheme();
  const [mounted, setMounted] = useState(visible);
  const cardRef = useRef<React.ComponentRef<typeof View>>(null);
  const progress = useSharedValue(visible ? 1 : 0);
  useWebAutoFocusFirstField(visible && mounted, cardRef);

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

  useEffect(() => {
    if (!visible || !dismissible) return;
    return registerEscapeHandler(() => {
      onClose();
      return true;
    });
  }, [visible, dismissible, onClose]);

  if (!mounted) return null;

  const iconBg =
    tone === 'danger'
      ? colors.expenseSoft
      : tone === 'warning'
        ? colors.warningSoft
        : colors.accentSoft;

  const hasHeader = Boolean(icon || title || message);

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => {
        if (dismissible) onClose();
      }}
    >
      <GestureHandlerRootView
        style={styles.root}
        pointerEvents={visible ? 'auto' : 'none'}
      >
        <Animated.View
          style={[styles.backdrop, { backgroundColor: colors.scrim }, backdropAnimStyle]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            disabled={!dismissible}
            onPress={() => {
              haptics.selection();
              onClose();
            }}
            accessibilityRole="button"
            accessibilityLabel="Dismiss dialog"
          />
        </Animated.View>

        <Animated.View
          ref={cardRef}
          accessibilityViewIsModal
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
          {icon ? (
            <View style={[styles.iconBadge, { backgroundColor: iconBg }]}>{icon}</View>
          ) : null}

          {title ? (
            <Text
              style={[
                TYPOGRAPHY.title2,
                styles.title,
                { color: tone === 'danger' ? colors.expense : colors.textPrimary },
              ]}
              accessibilityRole="header"
            >
              {title}
            </Text>
          ) : null}

          {message ? (
            <Text style={[TYPOGRAPHY.subheadline, styles.message, { color: colors.textSecondary }]}>
              {message}
            </Text>
          ) : null}

          {children ? <View style={[styles.body, !hasHeader && styles.bodyNoHeader]}>{children}</View> : null}

          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </Animated.View>
      </GestureHandlerRootView>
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
  body: {
    width: '100%',
    marginTop: SPACING.md,
  },
  bodyNoHeader: {
    marginTop: 0,
  },
  footer: {
    width: '100%',
    marginTop: SPACING.lg,
  },
});
