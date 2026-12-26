import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardAwareScrollView, useKeyboardFrame } from '@/components/KeyboardAwareScrollView';
import { Text } from '@/components/Typography';
import Animated, {
  Easing,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { useTheme, MOTION, RADII, SPACING, TYPOGRAPHY, getElevation } from '@/theme';
import { useResponsive } from '@/hooks/useResponsive';
import { haptics } from '@/utils/haptics';
import { registerEscapeHandler } from '@/utils/escapeStack';
import { useWebAutoFocusFirstField } from '@/utils/webAutoFocus';

export interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  scrollable?: boolean;
  dismissible?: boolean;
  maxHeightPct?: number;
  footer?: React.ReactNode;
  headerContent?: React.ReactNode;
  stickyFooter?: boolean;
  scrimColor?: string;
  contentStyle?: StyleProp<ViewStyle>;
}

export function BottomSheet({
  visible,
  onClose,
  title,
  subtitle,
  children,
  scrollable = true,
  dismissible = true,
  maxHeightPct = 0.88,
  footer,
  headerContent,
  stickyFooter = false,
  scrimColor,
  contentStyle,
}: BottomSheetProps) {
  const { colors, isDark, reducedMotion } = useTheme();
  const { isDesktop } = useResponsive();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const keyboardFrame = useKeyboardFrame();
  const [modalHeight, setModalHeight] = useState(0);
  const viewportHeight = modalHeight || windowHeight;
  // A modal window may already resize for the keyboard. Inset only any remaining overlap.
  const keyboardOverlap = keyboardFrame ? Math.max(0, viewportHeight - keyboardFrame.screenY) : 0;
  const maxSheetHeight = Math.max(0, Math.min(
    Math.round(viewportHeight * maxHeightPct),
    viewportHeight - keyboardOverlap - insets.top,
  ));
  const dismissDistance = Math.max(420, Math.round(windowHeight * maxHeightPct));

  const [mounted, setMounted] = useState(visible);
  const sheetContainerRef = useRef<React.ComponentRef<typeof View>>(null);
  useWebAutoFocusFirstField(visible && mounted, sheetContainerRef);
  const translateY = useSharedValue(dismissDistance);
  const sheetOpacity = useSharedValue(0);
  const sheetScale = useSharedValue(1);
  const scrimOpacity = useSharedValue(0);
  const sheetHeightSV = useSharedValue(Math.min(dismissDistance, 560));
  const isSwipeDismissing = useSharedValue(false);

  if (visible && !mounted) {
    setMounted(true);
  } else if (!visible && mounted && reducedMotion) {
    setMounted(false);
  }

  const finishUnmount = useCallback(() => {
    setMounted(false);
    setModalHeight(0);
  }, []);

  useEffect(() => {
    if (visible) {
      isSwipeDismissing.set(false);
      if (reducedMotion) {
        translateY.set(0);
        sheetOpacity.set(1);
        sheetScale.set(1);
        scrimOpacity.set(1);
      } else if (isDesktop) {
        translateY.set(16);
        sheetOpacity.set(0);
        sheetScale.set(0.96);
        scrimOpacity.set(withTiming(1, { duration: 190, easing: Easing.out(Easing.quad) }));
        sheetOpacity.set(withTiming(1, { duration: 190, easing: Easing.out(Easing.quad) }));
        sheetScale.set(withSpring(1, MOTION.springGentle));
        translateY.set(withSpring(0, MOTION.springGentle));
      } else {
        const startY = Math.max(260, sheetHeightSV.value + 24);
        translateY.set(startY);
        sheetOpacity.set(1);
        sheetScale.set(1);
        scrimOpacity.set(withTiming(1, { duration: 190, easing: Easing.out(Easing.quad) }));
        translateY.set(withSpring(0, MOTION.springGentle));
      }
    } else if (mounted) {
      if (isSwipeDismissing.value) {
        // Exit animation already running seamlessly on the UI thread from dismissPan
        return;
      }
      if (reducedMotion) {
        translateY.set(sheetHeightSV.value + 32);
        sheetOpacity.set(0);
        sheetScale.set(1);
        scrimOpacity.set(0);
      } else if (isDesktop) {
        scrimOpacity.set(withTiming(0, { duration: 220, easing: Easing.out(Easing.quad) }));
        sheetScale.set(withTiming(0.94, { duration: 230, easing: Easing.out(Easing.cubic) }));
        translateY.set(withTiming(24, { duration: 230, easing: Easing.out(Easing.cubic) }));
        sheetOpacity.set(
          withTiming(
            0,
            { duration: 230, easing: Easing.out(Easing.quad) },
            (finished) => {
              if (finished) scheduleOnRN(finishUnmount);
            },
          ),
        );
      } else {
        const exitY = Math.max(260, sheetHeightSV.value + 32);
        scrimOpacity.set(withTiming(0, { duration: 220, easing: Easing.out(Easing.quad) }));
        sheetOpacity.set(withTiming(0, { duration: 210, easing: Easing.out(Easing.quad) }));
        translateY.set(
          withTiming(
            exitY,
            { duration: 240, easing: Easing.in(Easing.cubic) },
            (finished) => {
              if (finished) scheduleOnRN(finishUnmount);
            },
          ),
        );
      }
    }
  }, [
    visible,
    mounted,
    reducedMotion,
    isDesktop,
    translateY,
    sheetOpacity,
    sheetScale,
    scrimOpacity,
    sheetHeightSV,
    isSwipeDismissing,
    finishUnmount,
  ]);

  const triggerDismiss = useCallback(() => {
    haptics.light();
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!visible || !dismissible) return;
    return registerEscapeHandler(onClose);
  }, [visible, dismissible, onClose]);

  const dismissPan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(visible && dismissible)
        .activeOffsetY(8)
        .failOffsetX([-20, 20])
        .onUpdate((e) => {
          'worklet';
          if (e.translationY > 0) {
            const denom = Math.max(240, sheetHeightSV.value * 0.85);
            translateY.set(e.translationY);
            scrimOpacity.set(Math.max(0, 1 - e.translationY / denom));
          }
        })
        .onEnd((e) => {
          'worklet';
          if (e.translationY > 85 || (e.translationY > 28 && e.velocityY > 550)) {
            isSwipeDismissing.set(true);
            const exitY = Math.max(260, sheetHeightSV.value + 32);
            const remaining = Math.max(0, exitY - translateY.value);
            const duration = Math.max(110, Math.min(180, Math.round((remaining / exitY) * 180)));
            scrimOpacity.set(withTiming(0, { duration: Math.min(180, duration), easing: Easing.out(Easing.quad) }));
            sheetOpacity.set(withTiming(0, { duration: Math.min(180, duration), easing: Easing.out(Easing.quad) }));
            translateY.set(
              withTiming(
                exitY,
                { duration, easing: Easing.out(Easing.cubic) },
                (finished) => {
                  if (finished) scheduleOnRN(finishUnmount);
                },
              ),
            );
            scheduleOnRN(triggerDismiss);
          } else {
            translateY.set(withSpring(0, MOTION.springSnappy));
            scrimOpacity.set(withTiming(1, { duration: 140 }));
          }
        }),
    [dismissible, finishUnmount, isSwipeDismissing, scrimOpacity, sheetHeightSV, sheetOpacity, translateY, triggerDismiss, visible],
  );

  const sheetAnim = useAnimatedStyle(() => ({
    opacity: sheetOpacity.value,
    transform: [{ translateY: translateY.value }, { scale: sheetScale.value }],
  }));

  const scrimAnim = useAnimatedStyle(() => ({
    opacity: scrimOpacity.value,
  }));

  if (!mounted) return null;

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={() => { if (dismissible) onClose(); }}
    >
      <GestureHandlerRootView
        style={styles.root}
        pointerEvents={visible ? 'auto' : 'none'}
        onLayout={({ nativeEvent }) => setModalHeight(nativeEvent.layout.height)}
      >
        <Animated.View
          style={[StyleSheet.absoluteFill, { backgroundColor: scrimColor ?? colors.scrim }, scrimAnim]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            disabled={!dismissible}
            accessibilityRole="button"
            accessibilityLabel="Close sheet"
          />
        </Animated.View>

        <View
          ref={sheetContainerRef}
          style={[
            styles.sheetArea,
            isDesktop ? styles.desktopDialogArea : { paddingBottom: keyboardOverlap },
          ]}
          pointerEvents="box-none"
        >
          <Animated.View
            onLayout={(e) => {
              const h = e.nativeEvent.layout.height;
              if (h > 0) sheetHeightSV.set(h);
            }}
            layout={
              Platform.OS !== 'android' && !reducedMotion && !keyboardFrame && !isDesktop
                ? LinearTransition.duration(200).easing(Easing.out(Easing.cubic))
                : undefined
            }
            style={[
              styles.sheet,
              isDesktop && styles.desktopDialog,
              isDesktop && getElevation(3, isDark),
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.borderStrong,
                maxHeight: isDesktop ? Math.round(viewportHeight * 0.86) : maxSheetHeight,
                paddingBottom: isDesktop
                  ? SPACING.lg
                  : keyboardFrame
                    ? SPACING.sm
                    : Math.max(
                        insets.bottom + SPACING.sm,
                        Platform.OS === 'android' ? 28 : SPACING.lg,
                      ),
              },
              sheetAnim,
            ]}
          >
            {/* Drag handle + Header (swipe down to dismiss on mobile) */}
            <GestureDetector gesture={dismissPan}>
              <View>
                {!isDesktop ? (
                  <View style={styles.handleRow}>
                    <View style={[styles.handle, { backgroundColor: colors.borderStrong }]} />
                  </View>
                ) : null}

                {title || subtitle ? (
                  <View
                    style={[
                      styles.header,
                      isDesktop && { paddingTop: SPACING.md },
                      { borderBottomColor: colors.hairline },
                    ]}
                  >
                    <View style={styles.headerText}>
                      {title ? (
                        <Text
                          style={[TYPOGRAPHY.title2, { color: colors.textPrimary }]}
                          numberOfLines={1}
                        >
                          {title}
                        </Text>
                      ) : null}
                      {subtitle ? (
                        <Text
                          style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginTop: 2 }]}
                          numberOfLines={2}
                        >
                          {subtitle}
                        </Text>
                      ) : null}
                    </View>
                    <Pressable
                      disabled={!dismissible}
                      onPress={() => {
                        haptics.selection();
                        onClose();
                      }}
                      hitSlop={10}
                      accessibilityRole="button"
                      accessibilityLabel="Close"
                      accessibilityState={{ disabled: !dismissible }}
                      style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}
                    >
                      <X size={18} color={colors.textSecondary} strokeWidth={2} />
                    </Pressable>
                  </View>
                ) : null}
              </View>
            </GestureDetector>
            {headerContent}

            {/* Body */}
            {scrollable ? (
              <KeyboardAwareScrollView
                style={styles.bodyScroll}
                contentContainerStyle={[styles.bodyContent, contentStyle]}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                padForKeyboard={false}
              >
                {children}
                {footer && !stickyFooter ? (
                  <View style={[styles.inlineFooter, { borderTopColor: colors.hairline }]}>{footer}</View>
                ) : null}
              </KeyboardAwareScrollView>
            ) : (
              <View style={[styles.bodyContent, contentStyle]}>{children}</View>
            )}

            {/* Footer */}
            {footer && (!scrollable || stickyFooter) ? (
              <View style={[styles.footer, { borderTopColor: colors.hairline }]}>{footer}</View>
            ) : null}
          </Animated.View>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetArea: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  desktopDialogArea: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.xl,
  },
  sheet: {
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 0,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    overflow: 'hidden',
  },
  desktopDialog: {
    borderRadius: RADII.xl,
    borderBottomWidth: StyleSheet.hairlineWidth,
    maxWidth: 540,
    width: '100%',
  },
  handleRow: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 6,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingTop: 4,
    paddingBottom: SPACING.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: SPACING.sm,
  },
  headerText: {
    flex: 1,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  bodyContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.md,
  },
  inlineFooter: {
    marginTop: SPACING.md,
    paddingTop: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footer: {
    flexShrink: 0,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
