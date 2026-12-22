import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  StyleSheet, View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  FadeIn,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Cloud, FileBarChart2, MessageCircle, Mic, Target, Wallet } from 'lucide-react-native';
import { AssistantMark } from '@/components/AssistantMark';
import { Text } from '@/components/Typography';
import { HeroCard, SegmentedControl } from '@/components/ui';
import { TYPOGRAPHY, useTheme } from '@/theme';
import type { HeroCardStyle } from '@/types/domain';
import { PLAN_CATALOG } from './catalog';
import { monthlyEquivalent, type BillingInterval, type PaidPlan, type SubscriptionPrice } from './offer';

const planOptions = [
  { value: 'free', label: 'Free' },
  { value: 'plus', label: 'Plus' },
  { value: 'pro', label: 'Pro' },
] as const;

export type MembershipPlan = (typeof planOptions)[number]['value'];
export type PlanTerm = BillingInterval | 'lifetime';
export type PlanCardPriceDisplay = SubscriptionPrice & {
  compareAtPrice?: string;
  discountBadge?: string;
  periodLabel?: string;
  subline?: string;
};
export type PlanPrices = Partial<Record<PaidPlan, Partial<Record<PlanTerm, PlanCardPriceDisplay>>>>;

const plans: Record<MembershipPlan, {
  title: string;
  leather: HeroCardStyle;
  tint?: string;
  face: string;
  edge: string;
  sheen: string;
  ink: string;
  detailInk: string;
  mutedInk: string;
  iconInk: string;
  benefits: readonly { title: string; Icon: typeof Wallet }[];
}> = {
  free: {
    title: PLAN_CATALOG.free.name,
    leather: 'leather_espresso',
    face: '#E6D8C8',
    edge: '#FFF6EC',
    sheen: 'rgba(255, 244, 230, 0.22)',
    ink: '#FFFFFF',
    detailInk: '#FFFFFF',
    mutedInk: 'rgba(255, 255, 255, 0.84)',
    iconInk: '#F2E3D2',
    benefits: [
      { title: PLAN_CATALOG.free.highlights[0], Icon: Wallet },
      { title: PLAN_CATALOG.free.highlights[1], Icon: Target },
      { title: PLAN_CATALOG.free.highlights[2], Icon: FileBarChart2 },
    ],
  },
  plus: {
    title: PLAN_CATALOG.plus.name,
    leather: 'leather_black',
    tint: 'rgba(20, 42, 78, 0.44)',
    face: '#B9C1CE',
    edge: '#EDF1F7',
    sheen: 'rgba(220, 232, 248, 0.24)',
    ink: '#FFFFFF',
    detailInk: '#FFFFFF',
    mutedInk: 'rgba(255, 255, 255, 0.84)',
    iconInk: '#DCE4EF',
    benefits: [
      { title: PLAN_CATALOG.plus.highlights[0], Icon: Wallet },
      { title: PLAN_CATALOG.plus.highlights[1], Icon: Cloud },
      { title: PLAN_CATALOG.plus.highlights[2], Icon: FileBarChart2 },
    ],
  },
  pro: {
    title: PLAN_CATALOG.pro.name,
    leather: 'leather_black',
    face: '#D4A84E',
    edge: '#F8E3AA',
    sheen: 'rgba(248, 224, 158, 0.26)',
    ink: '#FFFFFF',
    detailInk: '#FFFFFF',
    mutedInk: 'rgba(255, 255, 255, 0.86)',
    iconInk: '#F0D095',
    benefits: [
      { title: PLAN_CATALOG.pro.highlights[0], Icon: Cloud },
      { title: PLAN_CATALOG.pro.highlights[1], Icon: MessageCircle },
      { title: PLAN_CATALOG.pro.highlights[2], Icon: Mic },
    ],
  },
};

const peek = 18;
const gap = 8;
const logoSize = 35;
const PLAN_SPRING = { damping: 24, stiffness: 235, mass: 0.85 };
const ENTRANCE_SPRING = { damping: 22, stiffness: 210, mass: 0.9 };
const EASE_OUT_CUBIC = Easing.out(Easing.cubic);
const EASE_SHEEN = Easing.inOut(Easing.cubic);

function AnimatedPlanSlide({
  slideIndex,
  initialIndex,
  cardWidth,
  progress,
  cardEntrance,
  peekEntrance,
  reducedMotion,
  children,
}: {
  slideIndex: number;
  initialIndex: number;
  cardWidth: number;
  progress: SharedValue<number>;
  cardEntrance: SharedValue<number>;
  peekEntrance: SharedValue<number>;
  reducedMotion: boolean;
  children: React.ReactNode;
}) {
  const isInitialActive = slideIndex === initialIndex;

  const animatedStyle = useAnimatedStyle(() => {
    if (reducedMotion) return { transform: [{ scale: 1 }], opacity: 1 };
    const distance = Math.abs(progress.value - slideIndex);
    const swipeScale = interpolate(distance, [0, 1], [1, 0.94], Extrapolation.CLAMP);
    const swipeOpacity = interpolate(distance, [0, 1], [1, 0.58], Extrapolation.CLAMP);

    if (isInitialActive) {
      const enter = cardEntrance.value;
      const enterScale = interpolate(enter, [0, 1], [0.93, 1]);
      const enterY = interpolate(enter, [0, 1], [24, 0]);
      const enterRotateX = interpolate(enter, [0, 1], [6, 0]);
      const enterOpacity = interpolate(enter, [0, 0.45, 1], [0, 1, 1], Extrapolation.CLAMP);

      return {
        transform: [
          { perspective: 1000 },
          { translateY: enterY },
          { rotateX: `${enterRotateX}deg` },
          { scale: swipeScale * enterScale },
        ],
        opacity: swipeOpacity * enterOpacity,
      };
    }

    const peekVal = peekEntrance.value;
    const enterX = (slideIndex - initialIndex) * interpolate(peekVal, [0, 1], [18, 0]);
    const enterY = interpolate(peekVal, [0, 1], [14, 0]);
    const enterScale = interpolate(peekVal, [0, 1], [0.95, 1]);

    return {
      transform: [
        { translateX: enterX },
        { translateY: enterY },
        { scale: swipeScale * enterScale },
      ],
      opacity: swipeOpacity * peekVal,
    };
  });

  return (
    <Animated.View style={[{ width: cardWidth }, animatedStyle]}>
      {children}
    </Animated.View>
  );
}

function CardSheen({
  color,
  cardWidth,
  active,
  initialActive,
  reducedMotion,
}: {
  color: string;
  cardWidth: number;
  active: boolean;
  initialActive: boolean;
  reducedMotion: boolean;
}) {
  const sheenProgress = useSharedValue(0);
  const sheenOpacity = useSharedValue(0);
  const firstRunRef = useRef(true);

  useEffect(() => {
    if (reducedMotion || !active || cardWidth <= 1) {
      cancelAnimation(sheenProgress);
      cancelAnimation(sheenOpacity);
      sheenOpacity.set(0);
      return;
    }

    const isOpening = firstRunRef.current && initialActive;
    firstRunRef.current = false;
    const startDelay = isOpening ? 260 : 80;

    sheenProgress.set(0);
    sheenOpacity.set(0);
    sheenOpacity.set(
      withDelay(
        startDelay,
        withSequence(
          withTiming(1, { duration: 180, easing: EASE_OUT_CUBIC }),
          withDelay(340, withTiming(0, { duration: 240, easing: EASE_OUT_CUBIC })),
        ),
      ),
    );
    sheenProgress.set(
      withDelay(startDelay, withTiming(1, { duration: 760, easing: EASE_SHEEN })),
    );
  }, [active, cardWidth, initialActive, reducedMotion, sheenOpacity, sheenProgress]);

  const sheenStyle = useAnimatedStyle(() => {
    const travel = cardWidth + 140;
    const translateX = interpolate(sheenProgress.value, [0, 1], [-140, travel]);
    return {
      opacity: sheenOpacity.value,
      transform: [{ translateX }, { rotate: '20deg' }],
    };
  });

  if (reducedMotion) return null;

  return (
    <Animated.View
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.sheenBand, sheenStyle]}
    >
      <LinearGradient
        colors={['rgba(255,255,255,0)', color, 'rgba(255,255,255,0)']}
        locations={[0, 0.5, 1]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />
    </Animated.View>
  );
}

function AnimatedBenefitRow({
  index,
  animateOnMount,
  reducedMotion,
  children,
}: {
  index: number;
  animateOnMount: boolean;
  reducedMotion: boolean;
  children: React.ReactNode;
}) {
  const shouldAnimate = animateOnMount && !reducedMotion;
  const progress = useSharedValue(shouldAnimate ? 0 : 1);

  useEffect(() => {
    if (!shouldAnimate) {
      progress.set(1);
      return;
    }
    progress.set(
      withDelay(170 + index * 45, withTiming(1, { duration: 340, easing: EASE_OUT_CUBIC })),
    );
  }, [index, progress, shouldAnimate]);

  const rowStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: interpolate(progress.value, [0, 1], [8, 0]) }],
  }));

  return <Animated.View style={[styles.benefit, rowStyle]}>{children}</Animated.View>;
}

function LeatherMark({ plan }: { plan: MembershipPlan }) {
  const { face, edge } = plans[plan];
  return (
    <View style={styles.stamp} accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <View style={styles.stampShadow}><AssistantMark color="#080809" size={logoSize} /></View>
      <View style={styles.stampEdge}><AssistantMark color={edge} size={logoSize} /></View>
      <View style={styles.stampFace}><AssistantMark color={face} size={logoSize} /></View>
      {plan === 'plus' && <Text style={[styles.plusStamp, { color: edge }]}>+</Text>}
    </View>
  );
}

function LeatherPlanCard({
  plan,
  status,
  price,
  interval,
  preview,
  active,
  initialActive,
  cardWidth,
  faceMinHeight,
  onMeasureFace,
}: {
  plan: MembershipPlan;
  status?: string;
  price?: PlanCardPriceDisplay;
  interval: PlanTerm;
  preview: boolean;
  active: boolean;
  initialActive: boolean;
  cardWidth: number;
  faceMinHeight: number;
  onMeasureFace: (height: number) => void;
}) {
  const selected = plans[plan];
  const { reducedMotion } = useTheme();
  const detailInk = { color: selected.detailInk };
  const mutedInk = { color: selected.mutedInk };
  const priceInk = { color: selected.ink };
  const equivalent =
    price && interval === 'year' && !price.subline
      ? monthlyEquivalent(price, preview ? 'en-US' : undefined)
      : undefined;
  const periodText =
    price?.periodLabel ??
    (interval === 'lifetime' ? 'once' : interval === 'year' ? '/yr' : '/mo');
  const shouldAnimateStamp = initialActive && !reducedMotion;
  const stampProgress = useSharedValue(shouldAnimateStamp ? 0 : 1);

  useEffect(() => {
    if (!shouldAnimateStamp) {
      stampProgress.set(1);
      return;
    }
    stampProgress.set(
      withDelay(110, withSpring(1, { damping: 18, stiffness: 220, mass: 0.85 })),
    );
  }, [shouldAnimateStamp, stampProgress]);

  const stampAnimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(stampProgress.value, [0, 0.5, 1], [0, 1, 1], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(stampProgress.value, [0, 1], [0.86, 1]) }],
  }));

  return (
    <HeroCard cardStyle={selected.leather} padding="none" style={styles.card}>
      {selected.tint ? (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: selected.tint }]}
        />
      ) : null}
      <CardSheen
        color={selected.sheen}
        cardWidth={cardWidth}
        active={active}
        initialActive={initialActive}
        reducedMotion={reducedMotion}
      />
      <View
        style={[styles.face, { minHeight: faceMinHeight }]}
        onLayout={(e) => onMeasureFace(Math.ceil(e.nativeEvent.layout.height))}
      >
        <View style={styles.heading}>
          <Animated.View style={stampAnimStyle}>
            <LeatherMark plan={plan} />
          </Animated.View>
          {!!status && <Text style={[TYPOGRAPHY.caption, styles.engraving, styles.status, detailInk]}>{status}</Text>}
        </View>
        <View style={styles.details}>
          <View style={styles.identity}>
            <Text accessibilityRole="header" style={[TYPOGRAPHY.pageTitle, styles.engraving, { color: '#FFFFFF' }]}>{selected.title}</Text>
            {price && (
              <Animated.View key={interval + price.price + (price.compareAtPrice ?? '')} entering={reducedMotion ? undefined : FadeIn.duration(180)} accessibilityLiveRegion="polite">
                <View style={styles.priceLine}>
                  {price.compareAtPrice ? (
                    <Text style={[TYPOGRAPHY.subheadline, styles.engraving, styles.strikePrice, mutedInk]} numberOfLines={1}>
                      {price.compareAtPrice}
                    </Text>
                  ) : null}
                  <Text
                    style={[
                      TYPOGRAPHY.title1,
                      styles.engraving,
                      priceInk,
                      price.compareAtPrice ? { fontSize: 25, lineHeight: 30 } : undefined,
                    ]}
                    numberOfLines={1}
                  >
                    {price.price}
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, styles.engraving, mutedInk]} numberOfLines={1}>
                    {periodText}
                  </Text>
                  {price.discountBadge ? (
                    <View style={styles.discountPill}>
                      <Text style={[TYPOGRAPHY.caption, styles.discountPillText, { color: selected.edge }]} numberOfLines={1}>
                        {price.discountBadge}
                      </Text>
                    </View>
                  ) : null}
                </View>
                {price.subline ? (
                  <Text style={[TYPOGRAPHY.caption, styles.engraving, mutedInk]} numberOfLines={1}>
                    {price.subline}
                  </Text>
                ) : equivalent ? (
                  <Text style={[TYPOGRAPHY.caption, styles.engraving, mutedInk]} numberOfLines={1}>
                    About <Text style={priceInk}>{equivalent}</Text>/mo
                  </Text>
                ) : null}
              </Animated.View>
            )}
            {plan === 'free' && (
              <Text style={[TYPOGRAPHY.caption, styles.engraving, mutedInk]} numberOfLines={1}>No subscription fee</Text>
            )}
          </View>
          <View style={styles.benefits}>
            {selected.benefits.map(({ title, Icon }, benefitIndex) => (
              <AnimatedBenefitRow
                key={title}
                index={benefitIndex}
                animateOnMount={initialActive}
                reducedMotion={reducedMotion}
              >
                <Icon size={16} color={selected.iconInk} strokeWidth={1.8} />
                <View style={styles.benefitText}>
                  <Text style={[TYPOGRAPHY.subheadline, styles.engraving, detailInk]}>{title}</Text>
                </View>
              </AnimatedBenefitRow>
            ))}
          </View>
        </View>
      </View>
    </HeroCard>
  );
}

export function MembershipPlanPicker({
  plan, onChange, status, prices, interval, preview = false,
}: {
  plan: MembershipPlan;
  onChange: (plan: MembershipPlan) => void;
  status?: string;
  prices?: PlanPrices;
  preview?: boolean;
  interval: PlanTerm;
}) {
  const { reducedMotion } = useTheme();
  const [width, setWidth] = useState(0);
  const [maxFaceHeight, setMaxFaceHeight] = useState(288);
  const handleMeasureFace = useCallback((h: number) => {
    setMaxFaceHeight((prev) => (h > prev ? h : prev));
  }, []);
  const index = planOptions.findIndex(option => option.value === plan);
  const [initialIndex] = useState(() => index);
  const hasEnteredRef = useRef(false);
  const cardWidth = Math.max(1, width - 2 * peek);
  const stride = cardWidth + gap;
  const progress = useSharedValue(index);
  const dragStart = useSharedValue(index);
  const strideSV = useSharedValue(stride);
  const activeIndexSV = useSharedValue(index);
  const reducedMotionSV = useSharedValue(reducedMotion);
  const segmentEntrance = useSharedValue(reducedMotion ? 1 : 0);
  const cardEntrance = useSharedValue(reducedMotion ? 1 : 0);
  const peekEntrance = useSharedValue(reducedMotion ? 1 : 0);

  useEffect(() => {
    if (reducedMotion) {
      segmentEntrance.set(1);
      return;
    }
    segmentEntrance.set(withTiming(1, { duration: 320, easing: EASE_OUT_CUBIC }));
  }, [reducedMotion, segmentEntrance]);

  useEffect(() => {
    if (reducedMotion) {
      cardEntrance.set(1);
      peekEntrance.set(1);
      hasEnteredRef.current = true;
      return;
    }
    if (width <= 0 || hasEnteredRef.current) return;
    hasEnteredRef.current = true;
    cardEntrance.set(withDelay(55, withSpring(1, ENTRANCE_SPRING)));
    peekEntrance.set(withDelay(145, withTiming(1, { duration: 420, easing: EASE_OUT_CUBIC })));
  }, [cardEntrance, peekEntrance, reducedMotion, width]);

  useEffect(() => {
    strideSV.set(stride);
  }, [stride, strideSV]);

  useEffect(() => {
    activeIndexSV.set(index);
    reducedMotionSV.set(reducedMotion);
    progress.set(reducedMotion ? index : withSpring(index, PLAN_SPRING));
  }, [activeIndexSV, index, progress, reducedMotion, reducedMotionSV]);

  const selectByIndex = useCallback((targetIndex: number) => {
    const target = planOptions[targetIndex];
    if (target) onChange(target.value);
  }, [onChange]);

  const swipeGesture = useMemo(() => Gesture.Pan()
    .activeOffsetX([-14, 14])
    .failOffsetY([-12, 12])
    .onStart(() => {
      'worklet';
      cancelAnimation(progress);
      dragStart.set(progress.value);
    })
    .onUpdate(({ translationX }) => {
      'worklet';
      const s = strideSV.value;
      if (reducedMotionSV.value || s <= 0) return;
      const raw = dragStart.value - translationX / s;
      const maxIndex = planOptions.length - 1;
      if (raw < 0) {
        progress.set(raw * 0.25);
      } else if (raw > maxIndex) {
        progress.set(maxIndex + (raw - maxIndex) * 0.25);
      } else {
        progress.set(raw);
      }
    })
    .onEnd(({ translationX, velocityX }) => {
      'worklet';
      const current = activeIndexSV.value;
      const s = strideSV.value;
      const movedLeft = translationX < -Math.max(40, s * 0.16) || (translationX < -24 && velocityX < -420);
      const movedRight = translationX > Math.max(40, s * 0.16) || (translationX > 24 && velocityX > 420);
      const next = Math.max(
        0,
        Math.min(planOptions.length - 1, current + (movedLeft ? 1 : movedRight ? -1 : 0)),
      );
      progress.set(reducedMotionSV.value ? next : withSpring(next, PLAN_SPRING));
      if (next !== current) {
        scheduleOnRN(selectByIndex, next);
      }
    })
    .onFinalize((_, success) => {
      'worklet';
      if (!success) {
        const current = activeIndexSV.value;
        progress.set(reducedMotionSV.value ? current : withSpring(current, PLAN_SPRING));
      }
    }), [activeIndexSV, dragStart, progress, reducedMotionSV, selectByIndex, strideSV]);

  const trackStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: peek - progress.value * strideSV.value }],
  }));

  const segmentStyle = useAnimatedStyle(() => ({
    opacity: segmentEntrance.value,
    transform: [{ translateY: interpolate(segmentEntrance.value, [0, 1], [10, 0]) }],
  }));

  return (
    <View style={styles.picker} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      <Animated.View style={segmentStyle}>
        <SegmentedControl options={planOptions} value={plan} onChange={onChange} pill />
      </Animated.View>
      <View style={styles.viewport}>
        {width > 0 && (
          <GestureDetector gesture={swipeGesture}>
            <Animated.View style={[styles.carousel, trackStyle]}>
              {planOptions.map(({ value }, slideIndex) => (
                <View
                  key={value}
                  style={styles.slideOuter}
                  accessibilityElementsHidden={value !== plan}
                  importantForAccessibility={value === plan ? 'auto' : 'no-hide-descendants'}
                >
                  <AnimatedPlanSlide
                    slideIndex={slideIndex}
                    initialIndex={initialIndex}
                    cardWidth={cardWidth}
                    progress={progress}
                    cardEntrance={cardEntrance}
                    peekEntrance={peekEntrance}
                    reducedMotion={reducedMotion}
                  >
                    <LeatherPlanCard
                      plan={value}
                      status={value === plan ? status : undefined}
                      interval={value === 'plus' ? interval : interval === 'lifetime' ? 'year' : interval}
                      preview={preview}
                      price={
                        value === 'free'
                          ? undefined
                          : prices?.[value]?.[value === 'plus' ? interval : interval === 'lifetime' ? 'year' : interval]
                      }
                      active={value === plan}
                      initialActive={slideIndex === initialIndex}
                      cardWidth={cardWidth}
                      faceMinHeight={maxFaceHeight}
                      onMeasureFace={handleMeasureFace}
                    />
                  </AnimatedPlanSlide>
                </View>
              ))}
            </Animated.View>
          </GestureDetector>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { gap: 10 },
  viewport: { overflow: 'hidden', paddingVertical: 6, minHeight: 288 },
  carousel: { flexDirection: 'row', gap },
  slideOuter: { flexShrink: 0 },
  card: { paddingBottom: 0, elevation: 4, shadowRadius: 12, shadowOffset: { width: 0, height: 7 } },
  sheenBand: { position: 'absolute', top: -70, bottom: -70, left: 0, width: 110, zIndex: 2 },
  face: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 18, gap: 14 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 38 },
  stamp: { width: 49, height: 39 },
  stampShadow: { position: 'absolute', left: 0, top: 0 },
  stampEdge: { position: 'absolute', left: 0.5, top: 2, opacity: 0.7 },
  stampFace: { position: 'absolute', left: 0.5, top: 1, opacity: 0.82 },
  plusStamp: { position: 'absolute', left: 34, top: -3, opacity: 0.8, fontSize: 17, fontWeight: '700' },
  status: { flexShrink: 1, textAlign: 'right', backgroundColor: 'rgba(0, 0, 0, 0.24)', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  identity: { gap: 4, minHeight: 92 },
  priceLine: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'nowrap', gap: 6 },
  strikePrice: { textDecorationLine: 'line-through', opacity: 0.72 },
  discountPill: {
    backgroundColor: 'rgba(0, 0, 0, 0.34)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
    alignSelf: 'center',
    marginLeft: 2,
    marginTop: 3,
  },
  discountPillText: { fontSize: 10.5, lineHeight: 13, fontWeight: '700' },
  engraving: { textShadowColor: 'rgba(0, 0, 0, 0.55)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
  details: { gap: 14 },
  benefits: { gap: 8 },
  benefit: { flexDirection: 'row', gap: 9, alignItems: 'center' },
  benefitText: { flex: 1 },
});
