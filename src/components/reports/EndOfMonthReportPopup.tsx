import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AppState,
  BackHandler,
  Dimensions,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePathname } from 'expo-router';
import { FileBarChart2 } from 'lucide-react-native';
import { MonthlyReportContent } from './MonthlyReportContent';
import { getElevation, useTheme } from '@/theme';
import { useFinanceStore } from '@/store/useFinanceStore';
import { getPopupCandidateReport } from '@/services/reports/monthlyReportEngine';
import { haptics } from '@/utils/haptics';
import type { MonthlyReport } from '@/types/domain';

const BUTTON_SIZE = 74;
const PEEK_RIGHT = -22;
const BASE_TILT_DEG = -7;
const DRAG_FULL_DISTANCE = 175;
const OPEN_THRESHOLD = 0.34;
const DISMISS_DRAG_X = 44;

export function useEndOfMonthReportTrigger(): {
  report: MonthlyReport | null;
  isPreview: boolean;
} {
  const isHydrated = useFinanceStore((s) => s.isHydrated);
  const hasCompletedOnboarding = useFinanceStore((s) => s.settings.hasCompletedOnboarding);
  const monthlyReports = useFinanceStore((s) => s.monthlyReports);
  const previewPopupMonthYear = useFinanceStore((s) => s.previewPopupMonthYear);
  const syncMonthlyReports = useFinanceStore((s) => s.syncMonthlyReports);
  const pathname = usePathname();

  const [tick, setTick] = useState(0);

  // Re-evaluate trigger window whenever app returns to foreground
  useEffect(() => {
    if (!isHydrated || !hasCompletedOnboarding) return;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void syncMonthlyReports();
        setTick((t) => t + 1);
      }
    });
    return () => sub.remove();
  }, [isHydrated, hasCompletedOnboarding, syncMonthlyReports]);

  return useMemo(() => {
    if (!isHydrated || !hasCompletedOnboarding) {
      return { report: null, isPreview: false };
    }

    // Appear ONLY on the Home tab screen
    if (pathname !== '/') {
      return { report: null, isPreview: false };
    }

    if (previewPopupMonthYear) {
      const preview =
        monthlyReports.find((r) => r.monthYear === previewPopupMonthYear) ?? null;
      if (preview) {
        return { report: preview, isPreview: true };
      }
    }

    void tick;
    const candidate = getPopupCandidateReport(monthlyReports, new Date());
    return { report: candidate, isPreview: false };
  }, [isHydrated, hasCompletedOnboarding, monthlyReports, previewPopupMonthYear, pathname, tick]);
}

export function EndOfMonthReportPopup() {
  const { colors, isDark, reducedMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const [overlaySize, setOverlaySize] = useState<{ width: number; height: number } | null>(null);

  // On Android edge-to-edge, useWindowDimensions().height can exclude system bars;
  // prefer the measured full-screen overlay layout (or Dimensions.get('screen') fallback).
  const fullWidth = overlaySize?.width ?? winWidth;
  const fullHeight =
    overlaySize?.height ??
    (Platform.OS === 'android'
      ? Math.max(winHeight, Dimensions.get('screen').height)
      : winHeight);

  const handleOverlayLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setOverlaySize((prev) =>
        prev && Math.abs(prev.width - width) < 1 && Math.abs(prev.height - height) < 1
          ? prev
          : { width, height },
      );
    }
  }, []);
  const markMonthlyReportSeen = useFinanceStore((s) => s.markMonthlyReportSeen);
  const triggerPreviewMonthlyReportPopup = useFinanceStore(
    (s) => s.triggerPreviewMonthlyReportPopup,
  );

  const { report, isPreview } = useEndOfMonthReportTrigger();

  // When expanded, the draggable button ITSELF IS the full Monthly Report page
  // (no route navigation / transition / Home flash).
  const [expandedReport, setExpandedReport] = useState<MonthlyReport | null>(null);

  const isHomeTab = pathname === '/';
  const activeReport = expandedReport ?? report;
  const isExpanded = isHomeTab && expandedReport !== null;

  if (!isHomeTab && expandedReport !== null) {
    setExpandedReport(null);
  }
  const topOffset = Math.max(insets.top, 16) + 54;

  // Entrance (0 -> 1), morph progress (0 = icon button, 1 = full report page),
  // dismiss drag (>0), and idle attention jump
  const appear = useSharedValue(0);
  const morph = useSharedValue(0);
  const dismissX = useSharedValue(0);
  const isDragging = useSharedValue(false);
  const crossedThreshold = useSharedValue(false);
  const jumpY = useSharedValue(0);
  const jumpX = useSharedValue(0);
  const jumpTilt = useSharedValue(0);

  useEffect(() => {
    if (!activeReport) {
      cancelAnimation(jumpY);
      cancelAnimation(jumpX);
      cancelAnimation(jumpTilt);
      appear.set(0);
      morph.set(0);
      dismissX.set(0);
      crossedThreshold.set(false);
      jumpY.set(0);
      jumpX.set(0);
      jumpTilt.set(0);
      return;
    }

    if (isExpanded) {
      cancelAnimation(jumpY);
      cancelAnimation(jumpX);
      cancelAnimation(jumpTilt);
      appear.set(1);
      return;
    }

    morph.set(0);
    dismissX.set(0);
    crossedThreshold.set(false);

    if (reducedMotion) {
      appear.set(1);
      jumpY.set(0);
      jumpX.set(0);
      jumpTilt.set(0);
      return;
    }

    appear.set(0);
    appear.set(
      withSpring(1, {
        damping: 12,
        stiffness: 170,
        mass: 0.85,
      }),
    );

    // Eye-catching periodic jumping/bouncing nudge
    jumpY.set(
      withDelay(
        650,
        withRepeat(
          withSequence(
            withTiming(-12, { duration: 150, easing: Easing.out(Easing.quad) }),
            withSpring(0, { damping: 6.5, stiffness: 250, mass: 0.6 }),
            withTiming(-6, { duration: 120, easing: Easing.out(Easing.quad) }),
            withSpring(0, { damping: 8, stiffness: 270, mass: 0.6 }),
            withDelay(1750, withTiming(0, { duration: 1 })),
          ),
          -1,
          false,
        ),
      ),
    );

    jumpX.set(
      withDelay(
        650,
        withRepeat(
          withSequence(
            withTiming(-11, { duration: 150, easing: Easing.out(Easing.quad) }),
            withSpring(0, { damping: 7.5, stiffness: 230, mass: 0.65 }),
            withTiming(-5, { duration: 120, easing: Easing.out(Easing.quad) }),
            withSpring(0, { damping: 9, stiffness: 250, mass: 0.65 }),
            withDelay(1750, withTiming(0, { duration: 1 })),
          ),
          -1,
          false,
        ),
      ),
    );

    jumpTilt.set(
      withDelay(
        650,
        withRepeat(
          withSequence(
            withTiming(-5, { duration: 140, easing: Easing.out(Easing.quad) }),
            withTiming(4, { duration: 140, easing: Easing.inOut(Easing.quad) }),
            withSpring(0, { damping: 9, stiffness: 240 }),
            withDelay(1900, withTiming(0, { duration: 1 })),
          ),
          -1,
          false,
        ),
      ),
    );

    return () => {
      cancelAnimation(jumpY);
      cancelAnimation(jumpX);
      cancelAnimation(jumpTilt);
    };
  }, [activeReport, isExpanded, reducedMotion, appear, morph, dismissX, crossedThreshold, jumpY, jumpX, jumpTilt]);

  const fireThresholdHaptic = useCallback(() => {
    haptics.light();
  }, []);

  const finishExpand = useCallback(() => {
    if (!activeReport) return;
    setExpandedReport(activeReport);
    if (isPreview) {
      triggerPreviewMonthlyReportPopup(null);
    }
    void markMonthlyReportSeen(activeReport.monthYear);
  }, [activeReport, isPreview, triggerPreviewMonthlyReportPopup, markMonthlyReportSeen]);

  const finishClose = useCallback(() => {
    morph.set(0);
    appear.set(0);
    dismissX.set(0);
    setExpandedReport(null);
    if (isPreview) {
      triggerPreviewMonthlyReportPopup(null);
    }
  }, [morph, appear, dismissX, isPreview, triggerPreviewMonthlyReportPopup]);

  const closeExpanded = useCallback(() => {
    haptics.selection();
    cancelAnimation(morph);
    cancelAnimation(appear);
    if (reducedMotion) {
      finishClose();
      return;
    }
    appear.set(
      withTiming(0, { duration: 180, easing: Easing.out(Easing.quad) }, () => {
        scheduleOnRN(finishClose);
      }),
    );
  }, [reducedMotion, morph, appear, finishClose]);

  // Reset shared animation values if the user leaves the Home tab
  useEffect(() => {
    if (!isHomeTab) {
      cancelAnimation(morph);
      cancelAnimation(appear);
      morph.set(0);
      appear.set(0);
      dismissX.set(0);
    }
  }, [isHomeTab, morph, appear, dismissX]);

  // Handle Android hardware back button while the expanded Monthly Report is open
  useEffect(() => {
    if (!isExpanded || !isHomeTab) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeExpanded();
      return true;
    });
    return () => sub.remove();
  }, [isExpanded, isHomeTab, closeExpanded]);

  const dismissReport = useCallback(async () => {
    if (!activeReport) return;
    haptics.selection();
    if (isPreview) {
      triggerPreviewMonthlyReportPopup(null);
      return;
    }
    await markMonthlyReportSeen(activeReport.monthYear);
  }, [activeReport, isPreview, triggerPreviewMonthlyReportPopup, markMonthlyReportSeen]);

  const animateMorphAndOpen = useCallback(() => {
    if (isExpanded || !activeReport) return;
    haptics.medium();
    if (reducedMotion) {
      morph.set(1);
      finishExpand();
      return;
    }
    morph.set(
      withTiming(
        1,
        { duration: 240, easing: Easing.out(Easing.cubic) },
        (finished) => {
          if (finished) {
            scheduleOnRN(finishExpand);
          }
        },
      ),
    );
  }, [isExpanded, activeReport, reducedMotion, morph, finishExpand]);

  const buttonGesture = useMemo(() => {
    const panGesture = Gesture.Pan()
      .enabled(!isExpanded)
      .activeOffsetX([-10, 10])
      .onStart(() => {
        'worklet';
        isDragging.set(true);
        crossedThreshold.set(false);
        cancelAnimation(morph);
        cancelAnimation(dismissX);
      })
      .onUpdate(({ translationX }) => {
        'worklet';
        if (translationX < 0) {
          dismissX.set(0);
          const nextMorph = Math.max(0, Math.min(1, -translationX / DRAG_FULL_DISTANCE));
          morph.set(nextMorph);
          if (nextMorph >= OPEN_THRESHOLD && !crossedThreshold.get()) {
            crossedThreshold.set(true);
            scheduleOnRN(fireThresholdHaptic);
          } else if (nextMorph < OPEN_THRESHOLD && crossedThreshold.get()) {
            crossedThreshold.set(false);
          }
        } else {
          morph.set(0);
          dismissX.set(Math.min(110, translationX));
        }
      })
      .onEnd(({ translationX, velocityX }) => {
        'worklet';
        isDragging.set(false);
        const progress = Math.max(0, Math.min(1, -translationX / DRAG_FULL_DISTANCE));

        if (progress >= OPEN_THRESHOLD || velocityX < -380) {
          morph.set(
            withTiming(
              1,
              { duration: 200, easing: Easing.out(Easing.cubic) },
              (finished) => {
                if (finished) {
                  scheduleOnRN(finishExpand);
                }
              },
            ),
          );
          return;
        }

        if (translationX > DISMISS_DRAG_X || velocityX > 360) {
          dismissX.set(
            withTiming(140, { duration: 170, easing: Easing.out(Easing.quad) }, (finished) => {
              if (finished) {
                scheduleOnRN(dismissReport);
              }
            }),
          );
          return;
        }

        morph.set(withSpring(0, { damping: 14, stiffness: 230, mass: 0.8 }));
        dismissX.set(withSpring(0, { damping: 14, stiffness: 230, mass: 0.8 }));
      })
      .onFinalize((_, success) => {
        'worklet';
        const wasDragging = isDragging.get();
        isDragging.set(false);
        if (!success && wasDragging) {
          morph.set(withSpring(0, { damping: 14, stiffness: 230, mass: 0.8 }));
          dismissX.set(withSpring(0, { damping: 14, stiffness: 230, mass: 0.8 }));
        }
      });

    const tapGesture = Gesture.Tap()
      .enabled(!isExpanded)
      .maxDistance(12)
      .onEnd((_, success) => {
        'worklet';
        if (success) {
          scheduleOnRN(animateMorphAndOpen);
        }
      });

    return Gesture.Exclusive(panGesture, tapGesture);
  }, [
    isExpanded,
    morph,
    dismissX,
    isDragging,
    crossedThreshold,
    fireThresholdHaptic,
    finishExpand,
    dismissReport,
    animateMorphAndOpen,
  ]);

  // The button ITSELF transforms smoothly from the tilted 74x74 peeking icon button
  // directly into the interactive full-screen Monthly Report page.
  const morphButtonStyle = useAnimatedStyle(() => {
    const m = morph.value;
    const enterX = interpolate(appear.value, [0, 1], [120, 0]);
    const idleX = isDragging.value || m > 0.01 ? 0 : jumpX.value;
    const idleY = isDragging.value || m > 0.01 ? 0 : jumpY.value;
    const idleTilt = isDragging.value || m > 0.01 ? 0 : jumpTilt.value;

    const width = interpolate(m, [0, 1], [BUTTON_SIZE, fullWidth]);
    const height = interpolate(m, [0, 1], [BUTTON_SIZE, fullHeight]);
    const top = interpolate(m, [0, 1], [topOffset, 0]);
    const right = interpolate(m, [0, 1], [PEEK_RIGHT, 0]);
    const borderRadius = interpolate(m, [0, 0.7, 1], [24, 18, 0]);
    const borderWidth = interpolate(m, [0, 0.5, 1], [1.5, 1, 0]);
    const rotateDeg = interpolate(m, [0, 0.45, 1], [BASE_TILT_DEG, 0, 0]) + idleTilt;
    const backgroundColor = interpolateColor(
      m,
      [0, 0.45, 1],
      [colors.accent, colors.surfaceElevated, colors.background],
    );

    return {
      opacity: appear.value,
      top,
      right,
      width,
      height,
      borderRadius,
      borderWidth,
      backgroundColor,
      transform: [
        { translateX: enterX + dismissX.value + idleX },
        { translateY: idleY },
        { rotate: `${rotateDeg}deg` },
      ],
    };
  }, [fullWidth, fullHeight, topOffset, colors.accent, colors.surfaceElevated, colors.background]);

  const iconAnimStyle = useAnimatedStyle(() => {
    const m = morph.value;
    return {
      opacity: interpolate(m, [0, 0.28, 0.5], [1, 0.5, 0]),
      transform: [{ scale: interpolate(m, [0, 0.5], [1, 1.35]) }],
    };
  });

  const reportContentAnimStyle = useAnimatedStyle(() => {
    const m = morph.value;
    return {
      opacity: interpolate(m, [0, 0.25, 0.85, 1], [0, 0, 0.95, 1]),
    };
  });

  // Hide overlay whenever another stack route (like /transaction/[id]) is pushed on top
  if (!activeReport || !isHomeTab) return null;

  return (
    <View style={styles.overlay} pointerEvents="box-none" onLayout={handleOverlayLayout}>
      <GestureDetector gesture={buttonGesture}>
        <Animated.View
          pointerEvents="auto"
          style={[
            styles.morphButton,
            !isExpanded && getElevation(3, isDark),
            { borderColor: colors.onAccent },
            morphButtonStyle,
            isExpanded && styles.expandedFullScreen,
          ]}
        >
          {/* The Monthly Report page lives directly inside the morphing button itself */}
          <Animated.View
            pointerEvents={isExpanded ? 'auto' : 'none'}
            style={[
              styles.reportLayer,
              isExpanded
                ? styles.reportLayerExpanded
                : { width: fullWidth, height: fullHeight },
              reportContentAnimStyle,
            ]}
          >
            <MonthlyReportContent
              monthYear={activeReport.monthYear}
              isMorphPreview={!isExpanded}
              onBack={closeExpanded}
            />
          </Animated.View>

          {/* Icon-only button face (unmounted once expanded so touches go straight to the report) */}
          {!isExpanded ? (
            <View
              accessible
              accessibilityRole="button"
              accessibilityLabel="Drag or tap to open Monthly Report"
              accessibilityActions={[{ name: 'activate', label: 'Open Monthly Report' }]}
              onAccessibilityAction={(event) => {
                if (event.nativeEvent.actionName === 'activate') {
                  animateMorphAndOpen();
                }
              }}
              style={styles.iconCenter}
            >
              <Animated.View style={iconAnimStyle}>
                <FileBarChart2 size={30} color={colors.onAccent} strokeWidth={2.1} />
              </Animated.View>
            </View>
          ) : null}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 999,
    elevation: 999,
  },
  morphButton: {
    position: 'absolute',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandedFullScreen: {
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 0,
    borderWidth: 0,
  },
  reportLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  reportLayerExpanded: {
    right: 0,
    bottom: 0,
  },
  iconCenter: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingRight: 10,
  },
});
