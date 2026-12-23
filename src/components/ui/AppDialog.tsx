import React, { useEffect } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ZoomIn } from 'react-native-reanimated';
import { Text } from '@/components/Typography';
import { getElevation, RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import { registerEscapeHandler } from '@/utils/escapeStack';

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

  useEffect(() => {
    if (!visible || !dismissible) return;
    return registerEscapeHandler(() => {
      onClose();
      return true;
    });
  }, [visible, dismissible, onClose]);

  if (!visible) return null;

  const iconBg =
    tone === 'danger'
      ? colors.expenseSoft
      : tone === 'warning'
        ? colors.warningSoft
        : colors.accentSoft;

  const hasHeader = Boolean(icon || title || message);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={() => {
        if (dismissible) onClose();
      }}
    >
      <View style={styles.root}>
        <Animated.View
          entering={reducedMotion ? undefined : FadeIn.duration(180)}
          exiting={reducedMotion ? undefined : FadeOut.duration(140)}
          style={[styles.backdrop, { backgroundColor: colors.scrim }]}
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
          entering={reducedMotion ? undefined : ZoomIn.duration(200)}
          exiting={reducedMotion ? undefined : FadeOut.duration(130)}
          accessibilityViewIsModal
          style={[
            styles.card,
            getElevation(3, isDark),
            {
              backgroundColor: colors.surface,
              borderColor: colors.borderStrong,
            },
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
