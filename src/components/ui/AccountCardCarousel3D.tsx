import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { Account } from '@/types/domain';
import { useTheme, RADII, WALLET_CARD_ASPECT_RATIO } from '@/theme';
import { haptics } from '@/utils/haptics';
import { WalletCard } from './WalletCard';
import { AccountCardBack } from './AccountCardBack';

export interface AccountCardCarousel3DProps {
  accounts: Account[];
  masked?: boolean;
  onActiveIndexChange?: (index: number) => void;
  onCardPress: (account: Account, node: React.ComponentRef<typeof View> | null) => void;
  onCardLongPress?: (account: Account) => void;
  liftedAccountId?: string | null;
  paused?: boolean;
}

const PERSPECTIVE_D = 1350;
// Normalize perspective scale so the centered active card (z = 400) renders at 1.0x
// native pixel sharpness without upscaling blur.
const BASE_PERSPECTIVE_SCALE = PERSPECTIVE_D / (PERSPECTIVE_D - 400);
// Smoothstep(0.623) * 132deg ~= 90deg (exact flip point between front & back face)
const FLIP_OFFSET_THRESHOLD = 0.623;

function normalizeIndexWorklet(raw: number, count: number): number {
  'worklet';
  if (count <= 0) return 0;
  return ((raw % count) + count) % count;
}

function clampProgressWorklet(value: number, count: number, isCircular: boolean): number {
  'worklet';
  if (count <= 1) return 0;
  if (isCircular) return value;
  const min = -0.3;
  const max = count - 1 + 0.3;
  return Math.max(min, Math.min(max, value));
}

function getWrappedOffsetWorklet(
  index: number,
  p: number,
  cardCount: number,
  isCircular: boolean,
): number {
  'worklet';
  let offset = index - p;
  if (isCircular && cardCount > 0) {
    const halfCount = cardCount / 2;
    while (offset > halfCount) offset -= cardCount;
    while (offset < -halfCount) offset += cardCount;
  }
  return offset;
}

interface NativeCard3DItemProps {
  account: Account;
  index: number;
  cardCount: number;
  isCircular: boolean;
  masked: boolean;
  cardW: number;
  cardH: number;
  stageH: number;
  progress: SharedValue<number>;
  tiltX: SharedValue<number>;
  tiltY: SharedValue<number>;
  isLifted: boolean;
  onSelectCard: (account: Account, index: number, node: React.ComponentRef<typeof View> | null) => void;
  onLongPressCard?: (account: Account) => void;
}

const NativeCard3DItem = memo(function NativeCard3DItem({
  account,
  index,
  cardCount,
  isCircular,
  masked,
  cardW,
  cardH,
  stageH,
  progress,
  tiltX,
  tiltY,
  isLifted,
  onSelectCard,
  onLongPressCard,
}: NativeCard3DItemProps) {
  const cardRef = useRef<React.ComponentRef<typeof View> | null>(null);

  // Generous screen-space spacing so cards never collide during rest or mid-flip
  const y1 = Math.round(cardH * 0.98 + 44);
  const y2 = Math.round(Math.max(y1 + cardH * 0.68 + 28, stageH * 0.56));
  const y3 = Math.round(y2 + cardH * 0.75);

  const containerAnimStyle = useAnimatedStyle(() => {
    const offset = getWrappedOffsetWorklet(index, progress.value, cardCount, isCircular);
    const absOffset = Math.abs(offset);

    if (absOffset > 2.6) {
      return {
        opacity: 0,
        zIndex: 0,
        transform: [{ translateY: 9999 }],
      };
    }

    const sign = offset === 0 ? 0 : offset > 0 ? 1 : -1;
    let y = 0;
    let z = 0;
    let rot = 0;
    let depthOpacity = 1;

    if (absOffset <= 1) {
      const t = absOffset;
      const easedT = t * t * (3 - 2 * t);
      y = sign * (easedT * y1);
      z = 400 + easedT * (220 - 400);
      rot = easedT * 132;
      depthOpacity = 1 - easedT * 0.14;
    } else if (absOffset <= 2) {
      const t = absOffset - 1;
      const easedT = t * t * (3 - 2 * t);
      y = sign * (y1 + easedT * (y2 - y1));
      z = 220 + easedT * (-60 - 220);
      rot = 132 + easedT * (175 - 132);
      depthOpacity = 0.86 - easedT * 0.38;
    } else {
      const t = Math.min(absOffset - 2, 1);
      const easedT = t * t * (3 - 2 * t);
      y = sign * (y2 + easedT * (y3 - y2));
      z = -60 + easedT * (-250 - -60);
      rot = 175 + easedT * (195 - 175);
      depthOpacity = Math.max(0, 0.48 * (1 - easedT));
    }

    const centerFactor = Math.max(0, 1 - absOffset);
    const totalRotX = sign * rot - tiltY.value * 8 * centerFactor;
    const totalRotY = tiltX.value * 10 * centerFactor;
    const scale = (PERSPECTIVE_D / (PERSPECTIVE_D - z)) / BASE_PERSPECTIVE_SCALE;

    return {
      opacity: isLifted ? 0 : depthOpacity,
      zIndex: Math.round(z + 400),
      transform: [
        { perspective: PERSPECTIVE_D },
        { translateY: y },
        { scale },
        { rotateX: `${totalRotX}deg` },
        { rotateY: `${totalRotY}deg` },
      ],
    };
  }, [y1, y2, y3, cardCount, isCircular, isLifted]);

  const frontFaceStyle = useAnimatedStyle(() => {
    const absOffset = Math.abs(
      getWrappedOffsetWorklet(index, progress.value, cardCount, isCircular),
    );
    return {
      opacity: absOffset <= FLIP_OFFSET_THRESHOLD ? 1 : 0,
    };
  }, [cardCount, isCircular]);

  const backFaceStyle = useAnimatedStyle(() => {
    const absOffset = Math.abs(
      getWrappedOffsetWorklet(index, progress.value, cardCount, isCircular),
    );
    return {
      opacity: absOffset > FLIP_OFFSET_THRESHOLD ? 1 : 0,
      transform: [{ rotateX: '180deg' }],
    };
  }, [cardCount, isCircular]);

  return (
    <Animated.View
      style={[
        styles.cardSlot,
        { width: cardW, height: cardH },
        containerAnimStyle,
      ]}
    >
      <Pressable
        onPress={() => onSelectCard(account, index, cardRef.current)}
        onLongPress={() => {
          if (onLongPressCard) {
            haptics.medium();
            onLongPressCard(account);
          }
        }}
        style={styles.faceAbsolute}
        accessibilityRole="button"
        accessibilityLabel={`${account.name} account card`}
      >
        {/* Front Face */}
        <Animated.View
          ref={cardRef}
          collapsable={false}
          style={[styles.faceAbsolute, styles.faceClip, frontFaceStyle]}
        >
          <WalletCard
            account={account}
            masked={masked}
            fullWidth
            hideCreditBar
            style={styles.faceFill}
          />
        </Animated.View>

        {/* Back Face */}
        <Animated.View
          pointerEvents="none"
          style={[styles.faceAbsolute, styles.faceClip, backFaceStyle]}
        >
          <AccountCardBack account={account} masked={masked} />
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
});

export function AccountCardCarousel3D({
  accounts,
  masked = false,
  onActiveIndexChange,
  onCardPress,
  onCardLongPress,
  liftedAccountId,
  paused = false,
}: AccountCardCarousel3DProps) {
  const { colors, isDark } = useTheme();
  const cardCount = accounts.length;
  const isCircular = cardCount >= 5;

  const [layout, setLayout] = useState({ width: 390, height: 540 });
  const [activeIndex, setActiveIndex] = useState(0);
  const slotViewRef = useRef<React.ComponentRef<typeof View> | null>(null);

  const progress = useSharedValue(0);
  const targetProgress = useSharedValue(0);
  const isTouching = useSharedValue(false);
  const idleMs = useSharedValue(0);
  const tiltX = useSharedValue(0);
  const tiltY = useSharedValue(0);
  const targetTiltX = useSharedValue(0);
  const targetTiltY = useSharedValue(0);
  const lastReportedIdx = useSharedValue(0);
  const lastTickStep = useSharedValue(0);
  const lastTickMs = useSharedValue(0);

  const onActiveIndexChangeRef = useRef(onActiveIndexChange);
  useEffect(() => {
    onActiveIndexChangeRef.current = onActiveIndexChange;
  }, [onActiveIndexChange]);

  const triggerScrollTick = useCallback(() => {
    haptics.selection();
  }, []);

  const commitActiveIndex = useCallback((idx: number, withHaptic: boolean) => {
    setActiveIndex(idx);
    onActiveIndexChangeRef.current?.(idx);
    if (withHaptic) {
      haptics.light();
    }
  }, []);

  useEffect(() => {
    if (cardCount === 0) {
      progress.set(0);
      targetProgress.set(0);
      lastReportedIdx.set(0);
      lastTickStep.set(0);
      return;
    }
    if (!isCircular) {
      const clamped = Math.max(0, Math.min(cardCount - 1, Math.round(targetProgress.value)));
      targetProgress.set(clamped);
      progress.set(Math.max(0, Math.min(cardCount - 1, progress.value)));
    }
    const idx = normalizeIndexWorklet(Math.round(targetProgress.value), cardCount);
    lastReportedIdx.set(idx);
    lastTickStep.set(Math.round(progress.value * 3));
    onActiveIndexChangeRef.current?.(idx);
  }, [cardCount, isCircular, progress, targetProgress, lastReportedIdx, lastTickStep]);

  useFrameCallback((frameInfo) => {
    if (paused) return;

    // Sleep when settled so idle frames do zero work on UI thread
    if (!isTouching.value) {
      let nearestTarget = Math.round(targetProgress.value);
      if (!isCircular && cardCount > 0) {
        nearestTarget = Math.max(0, Math.min(cardCount - 1, nearestTarget));
      }
      const isSettled =
        Math.abs(targetProgress.value - progress.value) < 0.0008 &&
        Math.abs(nearestTarget - targetProgress.value) < 0.0008 &&
        Math.abs(tiltX.value) < 0.002 &&
        Math.abs(tiltY.value) < 0.002 &&
        targetTiltX.value === 0 &&
        targetTiltY.value === 0;

      if (isSettled) {
        if (progress.value !== nearestTarget) {
          progress.set(nearestTarget);
          targetProgress.set(nearestTarget);
        }
        return;
      }
    }

    const dt = Math.min(frameInfo.timeSincePreviousFrame ?? 16.67, 40);
    const frameScale = dt / 16.67;

    if (!isTouching.value) {
      const nextIdle = idleMs.value + dt;
      idleMs.set(nextIdle);
      if (nextIdle > 140) {
        let nearest = Math.round(targetProgress.value);
        if (!isCircular && cardCount > 0) {
          nearest = Math.max(0, Math.min(cardCount - 1, nearest));
        }
        targetProgress.set(
          targetProgress.value + (nearest - targetProgress.value) * Math.min(1, 0.12 * frameScale),
        );
      }
    } else {
      idleMs.set(0);
    }

    const nextProgress =
      progress.value + (targetProgress.value - progress.value) * Math.min(1, 0.14 * frameScale);
    progress.set(nextProgress);
    tiltX.set(tiltX.value + (targetTiltX.value - tiltX.value) * Math.min(1, 0.12 * frameScale));
    tiltY.set(tiltY.value + (targetTiltY.value - tiltY.value) * Math.min(1, 0.12 * frameScale));

    if (cardCount > 0) {
      const rawRounded = isCircular
        ? Math.round(nextProgress)
        : Math.max(0, Math.min(cardCount - 1, Math.round(nextProgress)));
      const normalized = normalizeIndexWorklet(rawRounded, cardCount);
      const nowMs = frameInfo.timestamp;
      let firedCardDetent = false;

      if (normalized !== lastReportedIdx.value) {
        lastReportedIdx.set(normalized);
        lastTickMs.set(nowMs);
        firedCardDetent = true;
        scheduleOnRN(commitActiveIndex, normalized, true);
      }

      if (cardCount > 1) {
        const clampedForTick = isCircular
          ? nextProgress
          : Math.max(0, Math.min(cardCount - 1, nextProgress));
        const tickStep = Math.round(clampedForTick * 3);
        if (tickStep !== lastTickStep.value) {
          lastTickStep.set(tickStep);
          const isMoving = Math.abs(targetProgress.value - nextProgress) > 0.025 || isTouching.value;
          if (!firedCardDetent && isMoving && nowMs - lastTickMs.value >= 45) {
            lastTickMs.set(nowMs);
            scheduleOnRN(triggerScrollTick);
          }
        }
      }
    }
  });

  // Swipe UP (changeY < 0) advances to the next card (0 -> 1 -> 2 -> ...).
  // Constrain to vertical drags and inset the left edge so native/stack swipe-back
  // from the left edge is never intercepted.
  const panGesture = Gesture.Pan()
    .enabled(!paused && cardCount > 0)
    .hitSlop({ left: -36 })
    .activeOffsetY([-10, 10])
    .failOffsetX([-12, 12])
    .onStart(() => {
      isTouching.set(true);
      idleMs.set(0);
    })
    .onChange((e) => {
      if (cardCount > 1) {
        targetProgress.set(
          clampProgressWorklet(
            targetProgress.value - e.changeY * 0.0042,
            cardCount,
            isCircular,
          ),
        );
      }
      targetTiltX.set(Math.max(-1, Math.min(1, e.translationX / 130)));
      targetTiltY.set(Math.max(-1, Math.min(1, e.translationY / 170)));
    })
    .onEnd((e) => {
      isTouching.set(false);
      idleMs.set(0);
      targetTiltX.set(0);
      targetTiltY.set(0);
      if (cardCount > 1 && Math.abs(e.velocityY) > 120) {
        const momentum = Math.max(-1.8, Math.min(1.8, -e.velocityY * 0.00038));
        targetProgress.set(
          clampProgressWorklet(
            targetProgress.value + momentum,
            cardCount,
            isCircular,
          ),
        );
      }
    })
    .onFinalize(() => {
      isTouching.set(false);
      targetTiltX.set(0);
      targetTiltY.set(0);
    });

  const handleLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setLayout((prev) =>
        Math.abs(prev.width - width) < 1 && Math.abs(prev.height - height) < 1
          ? prev
          : { width, height },
      );
    }
  }, []);

  const scrollToIndex = useCallback(
    (index: number) => {
      if (cardCount <= 1) return;
      if (isCircular) {
        let diff = index - progress.value;
        const half = cardCount / 2;
        while (diff > half) diff -= cardCount;
        while (diff < -half) diff += cardCount;
        targetProgress.set(Math.round(progress.value + diff));
      } else {
        targetProgress.set(Math.max(0, Math.min(cardCount - 1, index)));
      }
      idleMs.set(0);
    },
    [cardCount, isCircular, progress, targetProgress, idleMs],
  );

  const handleSelectCard = useCallback(
    (account: Account, idx: number, node: React.ComponentRef<typeof View> | null) => {
      const offset = getWrappedOffsetWorklet(idx, progress.value, cardCount, isCircular);
      if (Math.abs(offset) < 0.38) {
        haptics.selection();
        // Snap tilt & resting slot before measuring so the return morph lands pixel-for-pixel
        const snappedProgress = Math.round(progress.value);
        progress.set(snappedProgress);
        targetProgress.set(snappedProgress);
        tiltX.set(0);
        tiltY.set(0);
        targetTiltX.set(0);
        targetTiltY.set(0);
        onCardPress(account, slotViewRef.current ?? node);
      } else {
        haptics.selection();
        scrollToIndex(idx);
      }
    },
    [
      cardCount,
      isCircular,
      onCardPress,
      progress,
      scrollToIndex,
      targetProgress,
      targetTiltX,
      targetTiltY,
      tiltX,
      tiltY,
    ],
  );

  // True-to-size WalletCard dimensions with generous vertical separation
  const cardW = Math.min(332, Math.max(256, Math.round(layout.width - 52)));
  const cardH = Math.round(cardW / WALLET_CARD_ASPECT_RATIO);
  const safeActiveIndex = cardCount === 0 ? 0 : Math.min(activeIndex, cardCount - 1);

  return (
    <GestureDetector gesture={panGesture}>
      <View
        onLayout={handleLayout}
        style={[
          styles.stage,
          { backgroundColor: isDark ? '#000000' : colors.background },
        ]}
      >
        <View style={styles.centerAnchor} pointerEvents="box-none">
          {/* Exact untransformed horizontal slot reference for pixel-aligned hero morph */}
          <View
            ref={slotViewRef}
            collapsable={false}
            pointerEvents="none"
            style={[styles.cardSlot, { width: cardW, height: cardH }]}
          />
          {accounts.map((account, idx) => (
            <NativeCard3DItem
              key={account.id}
              account={account}
              index={idx}
              cardCount={cardCount}
              isCircular={isCircular}
              masked={masked}
              cardW={cardW}
              cardH={cardH}
              stageH={layout.height}
              progress={progress}
              tiltX={tiltX}
              tiltY={tiltY}
              isLifted={liftedAccountId === account.id}
              onSelectCard={handleSelectCard}
              onLongPressCard={onCardLongPress}
            />
          ))}
        </View>

        {/* Minimalist vertical rail indicator */}
        {cardCount > 1 ? (
          <View style={styles.rail} pointerEvents="box-none">
            {accounts.map((acc, idx) => {
              const isActive = idx === safeActiveIndex;
              return (
                <Pressable
                  key={acc.id}
                  onPress={() => scrollToIndex(idx)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Focus ${acc.name}`}
                  style={[
                    styles.railDot,
                    {
                      height: isActive ? 20 : 6,
                      backgroundColor: isActive
                        ? colors.accent
                        : isDark
                          ? 'rgba(255,255,255,0.24)'
                          : 'rgba(9,9,11,0.20)',
                    },
                  ]}
                />
              );
            })}
          </View>
        ) : null}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    width: '100%',
    minHeight: 360,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerAnchor: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    height: '100%',
  },
  cardSlot: {
    position: 'absolute',
  },
  faceAbsolute: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  faceClip: {
    borderRadius: RADII.lg,
    overflow: 'hidden',
  },
  faceFill: {
    width: '100%',
    height: '100%',
  },
  rail: {
    position: 'absolute',
    right: 10,
    gap: 8,
    alignItems: 'center',
    zIndex: 1000,
  },
  railDot: {
    width: 5,
    borderRadius: 999,
  },
});
