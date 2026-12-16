import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  StyleSheet, View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Extrapolation,
  FadeIn,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Cloud, FileBarChart2, MessageCircle, Mic, Target, Wallet } from 'lucide-react-native';
import { AssistantMark } from '@/components/AssistantMark';
import { Text } from '@/components/Typography';
import { HeroCard, SegmentedControl } from '@/components/ui';
import { TYPOGRAPHY, useTheme } from '@/theme';
import type { HeroCardStyle } from '@/types/domain';
import { monthlyEquivalent, type BillingInterval, type PaidPlan, type SubscriptionPrice } from './offer';

const planOptions = [
  { value: 'free', label: 'Free' },
  { value: 'plus', label: 'Plus' },
  { value: 'pro', label: 'Pro' },
] as const;

export type MembershipPlan = (typeof planOptions)[number]['value'];
export type PlanPrices = Partial<Record<PaidPlan, Partial<Record<BillingInterval, SubscriptionPrice>>>>;

const plans: Record<MembershipPlan, {
  title: string;
  leather: HeroCardStyle;
  tint?: string;
  face: string;
  edge: string;
  ink: string;
  detailInk: string;
  mutedInk: string;
  iconInk: string;
  benefits: readonly { title: string; Icon: typeof Wallet }[];
}> = {
  free: {
    title: 'Pochette Free',
    leather: 'leather_espresso',
    face: '#E6D8C8',
    edge: '#FFF6EC',
    ink: '#FFFFFF',
    detailInk: '#FFFFFF',
    mutedInk: 'rgba(255, 255, 255, 0.84)',
    iconInk: '#F2E3D2',
    benefits: [
      { title: 'Expense tracking and wallets', Icon: Wallet },
      { title: 'Budgets, goals, and recurring payments', Icon: Target },
      { title: 'Monthly reports and local backups', Icon: FileBarChart2 },
    ],
  },
  plus: {
    title: 'Pochette Plus',
    leather: 'leather_black',
    tint: 'rgba(20, 42, 78, 0.44)',
    face: '#B9C1CE',
    edge: '#EDF1F7',
    ink: '#FFFFFF',
    detailInk: '#FFFFFF',
    mutedInk: 'rgba(255, 255, 255, 0.84)',
    iconInk: '#DCE4EF',
    benefits: [
      { title: 'Everything in Free', Icon: Wallet },
      { title: 'Cloud sync across devices', Icon: Cloud },
    ],
  },
  pro: {
    title: 'Pochette Pro',
    leather: 'leather_black',
    face: '#D4A84E',
    edge: '#F8E3AA',
    ink: '#FFFFFF',
    detailInk: '#FFFFFF',
    mutedInk: 'rgba(255, 255, 255, 0.86)',
    iconInk: '#F0D095',
    benefits: [
      { title: 'Everything in Plus', Icon: Cloud },
      { title: 'Pochette Voice and Smart Capture', Icon: Mic },
      { title: 'Cloud AI and AI Advisor (15/day)', Icon: MessageCircle },
    ],
  },
};

const peek = 18;
const gap = 8;
const logoSize = 35;
const PLAN_SPRING = { damping: 24, stiffness: 235, mass: 0.85 };

function AnimatedPlanSlide({
  slideIndex,
  cardWidth,
  progress,
  reducedMotion,
  children,
}: {
  slideIndex: number;
  cardWidth: number;
  progress: SharedValue<number>;
  reducedMotion: boolean;
  children: React.ReactNode;
}) {
  const animatedStyle = useAnimatedStyle(() => {
    if (reducedMotion) return { transform: [{ scale: 1 }], opacity: 1 };
    const distance = Math.abs(progress.value - slideIndex);
    return {
      transform: [{ scale: interpolate(distance, [0, 1], [1, 0.94], Extrapolation.CLAMP) }],
      opacity: interpolate(distance, [0, 1], [1, 0.58], Extrapolation.CLAMP),
    };
  });

  return (
    <Animated.View style={[{ width: cardWidth }, animatedStyle]}>
      {children}
    </Animated.View>
  );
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

function LeatherPlanCard({ plan, status, price, interval, preview }: {
  plan: MembershipPlan;
  status?: string;
  price?: SubscriptionPrice;
  interval: BillingInterval;
  preview: boolean;
}) {
  const selected = plans[plan];
  const { reducedMotion } = useTheme();
  const detailInk = { color: selected.detailInk };
  const mutedInk = { color: selected.mutedInk };
  const priceInk = { color: selected.ink };
  const equivalent = price && interval === 'year' ? monthlyEquivalent(price, preview ? 'en-US' : undefined) : undefined;
  return (
    <HeroCard cardStyle={selected.leather} padding="none" style={styles.card}>
      {selected.tint ? (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: selected.tint }]}
        />
      ) : null}
      <View style={styles.face}>
        <View style={styles.heading}>
          <LeatherMark plan={plan} />
          {!!status && <Text style={[TYPOGRAPHY.caption, styles.engraving, styles.status, detailInk]}>{status}</Text>}
        </View>
        <View style={styles.details}>
          <View style={styles.identity}>
            <Text accessibilityRole="header" style={[TYPOGRAPHY.pageTitle, styles.engraving, { color: '#FFFFFF' }]}>{selected.title}</Text>
            {price && (
              <Animated.View key={interval + price.price} entering={reducedMotion ? undefined : FadeIn.duration(180)} accessibilityLiveRegion="polite">
                <View style={styles.priceLine}>
                  <Text style={[TYPOGRAPHY.title1, styles.engraving, priceInk]}>{price.price}</Text>
                  <Text style={[TYPOGRAPHY.caption, styles.engraving, mutedInk]}>
                    {interval === 'year' ? 'billed yearly' : 'billed monthly'}
                  </Text>
                </View>
                {equivalent && (
                  <Text style={[TYPOGRAPHY.caption, styles.engraving, mutedInk]}>
                    About <Text style={priceInk}>{equivalent}</Text> per month
                  </Text>
                )}
              </Animated.View>
            )}
            {plan === 'free' && (
              <Text style={[TYPOGRAPHY.caption, styles.engraving, mutedInk]}>No subscription fee · Free forever</Text>
            )}
          </View>
          <View style={styles.benefits}>
            {selected.benefits.map(({ title, Icon }) => (
              <View key={title} style={styles.benefit}>
                <Icon size={17} color={selected.iconInk} strokeWidth={1.8} />
                <View style={styles.benefitText}>
                  <Text style={[TYPOGRAPHY.body, styles.engraving, detailInk]}>{title}</Text>
                </View>
              </View>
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
  interval: BillingInterval;
}) {
  const { reducedMotion } = useTheme();
  const [width, setWidth] = useState(0);
  const index = planOptions.findIndex(option => option.value === plan);
  const cardWidth = Math.max(1, width - 2 * peek);
  const stride = cardWidth + gap;
  const progress = useSharedValue(index);
  const dragStart = useSharedValue(index);
  const strideSV = useSharedValue(stride);
  const activeIndexSV = useSharedValue(index);
  const reducedMotionSV = useSharedValue(reducedMotion);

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

  return (
    <View style={styles.picker} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      <SegmentedControl options={planOptions} value={plan} onChange={onChange} pill />
      {width > 0 && (
        <GestureDetector gesture={swipeGesture}>
          <View style={styles.viewport}>
            <Animated.View style={[styles.carousel, trackStyle]}>
              {planOptions.map(({ value }, slideIndex) => (
                <View
                  key={value}
                  accessibilityElementsHidden={value !== plan}
                  importantForAccessibility={value === plan ? 'auto' : 'no-hide-descendants'}
                >
                  <AnimatedPlanSlide
                    slideIndex={slideIndex}
                    cardWidth={cardWidth}
                    progress={progress}
                    reducedMotion={reducedMotion}
                  >
                    <LeatherPlanCard
                      plan={value}
                      status={value === plan ? status : undefined}
                      interval={interval}
                      preview={preview}
                      price={value === 'free' ? undefined : prices?.[value]?.[interval]}
                    />
                  </AnimatedPlanSlide>
                </View>
              ))}
            </Animated.View>
          </View>
        </GestureDetector>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { gap: 10 },
  viewport: { overflow: 'hidden', paddingVertical: 6 },
  carousel: { flexDirection: 'row', gap },
  card: { elevation: 4, shadowRadius: 12, shadowOffset: { width: 0, height: 7 } },
  face: { padding: 22, minHeight: 276, justifyContent: 'space-between', gap: 13 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  stamp: { width: 49, height: 39 },
  stampShadow: { position: 'absolute', left: 0, top: 0 },
  stampEdge: { position: 'absolute', left: 0.5, top: 2, opacity: 0.7 },
  stampFace: { position: 'absolute', left: 0.5, top: 1, opacity: 0.82 },
  plusStamp: { position: 'absolute', left: 34, top: -3, opacity: 0.8, fontSize: 17, fontWeight: '700' },
  status: { flexShrink: 1, textAlign: 'right', backgroundColor: 'rgba(0, 0, 0, 0.24)', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  identity: { gap: 4 },
  priceLine: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 6 },
  engraving: { textShadowColor: 'rgba(0, 0, 0, 0.55)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
  details: { gap: 13 },
  benefits: { gap: 7 },
  benefit: { flexDirection: 'row', gap: 9, alignItems: 'center' },
  benefitText: { flex: 1 },
});
