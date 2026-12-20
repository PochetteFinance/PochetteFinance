import React, { useEffect, useRef, useState } from 'react';
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  LinearTransition,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, {
  ClipPath,
  Defs,
  Image as SvgImage,
  LinearGradient as SvgLinearGradient,
  Path,
  Stop,
} from 'react-native-svg';
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  AudioLines,
  BellRing,
  Check,
  Coffee,
} from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { AssistantMark } from '@/components/AssistantMark';
import { BrandLogo } from '@/components/BrandLogo';
import { Button, WalletCard } from '@/components/ui';
import type { Account } from '@/types/domain';
import { RADII, SPACING, TYPOGRAPHY, formatWalletCardStyle, getElevation, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';

const LEATHER_TEXTURE = require('../../assets/images/pochette-leather.jpg');

export interface OnboardingIntroProps {
  showAccountActions: boolean;
  termsAccepted: boolean;
  onToggleTerms: (next: boolean) => void;
  onOpenLegal: (doc: 'terms' | 'privacy') => void;
  onCreateAccount: () => void;
  onSignIn: () => void;
  onContinueOffline: () => void;
}

type SlideId = 'pochette' | 'voice' | 'capture' | 'ai';

const SLIDES: readonly {
  id: SlideId;
  title: string;
  body: string;
}[] = [
  {
    id: 'pochette',
    title: 'All your wallets, one pochette',
    body: 'Keep cash, bank accounts, and local cards organized across currencies with your own exchange rates and live net worth.',
  },
  {
    id: 'voice',
    title: 'Just say “Hey Pochette”',
    body: 'Log expenses, check balances, and open screens hands-free with fast offline voice recognition right on your device.',
  },
  {
    id: 'capture',
    title: 'Payments detected automatically',
    body: 'Smart Capture reads payment alerts from the apps you approve and queues them for one-tap review—without duplicates.',
  },
  {
    id: 'ai',
    title: 'Ask AI anything about your money',
    body: 'Get instant spending breakdowns, monthly forecasts, and personalized financial advice grounded in your own numbers.',
  },
];

const SAMPLE_TIMESTAMP = '2026-01-01T00:00:00.000Z';

const SAMPLE_GRAPHITE_ACCOUNT: Account = {
  id: 'intro-graphite',
  name: 'Savings',
  type: 'savings',
  currencyCode: 'USD',
  openingBalanceMinor: 148000,
  currentBalanceMinor: 148000,
  creditLimitMinor: null,
  icon: 'piggy-bank',
  cardStyle: formatWalletCardStyle('graphite', 'monolith'),
  includeInNetWorth: true,
  isArchived: false,
  sortOrder: 0,
  notes: null,
  createdAt: SAMPLE_TIMESTAMP,
  updatedAt: SAMPLE_TIMESTAMP,
  deletedAt: null,
  version: 1,
};

const SAMPLE_JADE_ACCOUNT: Account = {
  id: 'intro-jade',
  name: 'Main Wallet',
  type: 'cash',
  currencyCode: 'USD',
  openingBalanceMinor: 264050,
  currentBalanceMinor: 264050,
  creditLimitMinor: null,
  icon: 'wallet',
  cardStyle: formatWalletCardStyle('jade', 'guilloche'),
  includeInNetWorth: true,
  isArchived: false,
  sortOrder: 1,
  notes: null,
  createdAt: SAMPLE_TIMESTAMP,
  updatedAt: SAMPLE_TIMESTAMP,
  deletedAt: null,
  version: 1,
};

const POCHETTE_WIDTH = 296;
const POCHETTE_HEIGHT = 152;
const POCHETTE_BODY_PATH =
  'M 0 18 Q 0 0 18 0 L 92 0 C 112 0 120 26 148 26 C 176 26 184 0 204 0 L 278 0 Q 296 0 296 18 L 296 124 Q 296 152 268 152 L 28 152 Q 0 152 0 124 Z';
const POCHETTE_STITCH_PATH =
  'M 9 18 Q 9 9 18 9 L 92 9 C 108 9 116 35 148 35 C 180 35 188 9 204 9 L 278 9 Q 287 9 287 18 L 287 124 Q 287 143 268 143 L 28 143 Q 9 143 9 124 Z';
const POCHETTE_LIP_HIGHLIGHT =
  'M 18 1 L 92 1 C 112 1 120 27 148 27 C 176 27 184 1 204 1 L 278 1';

const VOICE_BAR_SPECS = [
  { min: 8, max: 18, duration: 540 },
  { min: 12, max: 28, duration: 460 },
  { min: 14, max: 34, duration: 420 },
  { min: 10, max: 24, duration: 500 },
  { min: 8, max: 16, duration: 580 },
] as const;

const AI_BREAKDOWN = [
  { label: 'Groceries', amount: '$245', ratio: 0.78, tone: 'accent' as const },
  { label: 'Dining', amount: '$180', ratio: 0.56, tone: 'income' as const },
  { label: 'Transport', amount: '$92', ratio: 0.3, tone: 'muted' as const },
] as const;

const LUXURY_EASE = Easing.bezier(0.16, 1, 0.3, 1);

function LeatherPochetteVisual({ isActive }: { isActive: boolean }) {
  const { isDark, reducedMotion } = useTheme();
  const [leatherReady, setLeatherReady] = useState(false);
  const sleeveOpacity = useSharedValue(reducedMotion ? 1 : 0);
  const sleeveScale = useSharedValue(reducedMotion ? 1 : 0.97);
  const backProgress = useSharedValue(reducedMotion ? 1 : 0);
  const frontProgress = useSharedValue(reducedMotion ? 1 : 0);
  const cardsOpacity = useSharedValue(reducedMotion ? 1 : 0);
  const sheenX = useSharedValue(-280);
  const hasEnteredRef = useRef(reducedMotion);

  // Fallback in case SvgImage.onLoad does not fire on a platform
  useEffect(() => {
    if (leatherReady) return;
    const timer = setTimeout(() => setLeatherReady(true), 450);
    return () => clearTimeout(timer);
  }, [leatherReady]);

  useEffect(() => {
    if (reducedMotion) {
      hasEnteredRef.current = true;
      sleeveOpacity.set(1);
      sleeveScale.set(1);
      backProgress.set(1);
      frontProgress.set(1);
      cardsOpacity.set(1);
      sheenX.set(-280);
      return;
    }
    if (isActive) {
      cancelAnimation(sheenX);

      // Only play the full draw-out entrance once; subsequent visits just resume the sheen
      if (hasEnteredRef.current) {
        sleeveOpacity.set(1);
        sleeveScale.set(1);
        cardsOpacity.set(1);
        frontProgress.set(1);
        backProgress.set(1);
        sheenX.set(
          withDelay(
            600,
            withRepeat(
              withSequence(
                withTiming(300, { duration: 1350, easing: Easing.inOut(Easing.quad) }),
                withDelay(3600, withTiming(-280, { duration: 0 })),
              ),
              -1,
              false,
            ),
          ),
        );
        return;
      }

      cancelAnimation(sleeveOpacity);
      cancelAnimation(sleeveScale);
      cancelAnimation(backProgress);
      cancelAnimation(frontProgress);
      cancelAnimation(cardsOpacity);

      // Beat 1: Solid leather pochette is immediately visible and settles smoothly
      sleeveOpacity.set(withTiming(1, { duration: 160, easing: Easing.out(Easing.quad) }));
      sleeveScale.set(withTiming(1, { duration: 420, easing: LUXURY_EASE }));

      if (!leatherReady) {
        // Keep cards hidden and tucked inside until the leather texture is rendered
        cardsOpacity.set(0);
        backProgress.set(0);
        frontProgress.set(0);
        sheenX.set(-280);
        return;
      }

      hasEnteredRef.current = true;
      backProgress.set(0);
      frontProgress.set(0);
      cardsOpacity.set(0);
      sheenX.set(-280);

      // Beat 2: Only after the pochette sleeve is fully solid, cards draw smoothly out
      cardsOpacity.set(withDelay(200, withTiming(1, { duration: 220, easing: Easing.out(Easing.quad) })));
      frontProgress.set(withDelay(240, withTiming(1, { duration: 820, easing: LUXURY_EASE })));
      backProgress.set(withDelay(360, withTiming(1, { duration: 900, easing: LUXURY_EASE })));

      // Beat 3: Occasional slow metallic sheen catching the front card face
      sheenX.set(
        withDelay(
          1300,
          withRepeat(
            withSequence(
              withTiming(300, { duration: 1350, easing: Easing.inOut(Easing.quad) }),
              withDelay(3600, withTiming(-280, { duration: 0 })),
            ),
            -1,
            false,
          ),
        ),
      );
    } else {
      // Stop the repeating sheen without snapping the outgoing slide to opacity 0
      cancelAnimation(sheenX);
      sheenX.set(-280);
    }
    return () => {
      cancelAnimation(sheenX);
    };
  }, [isActive, leatherReady, reducedMotion, sleeveOpacity, sleeveScale, backProgress, frontProgress, cardsOpacity, sheenX]);

  const stageAnim = useAnimatedStyle(() => ({
    opacity: sleeveOpacity.value,
    transform: [{ scale: sleeveScale.value }],
  }));

  const backCardAnim = useAnimatedStyle(() => {
    const p = backProgress.value;
    return {
      opacity: cardsOpacity.value,
      transform: [
        { translateY: (1 - p) * 90 },
        { translateX: -7 * p },
        { rotate: `${-2.8 * p}deg` },
        { scale: 0.96 + 0.04 * p },
      ],
    };
  });

  const frontCardAnim = useAnimatedStyle(() => {
    const p = frontProgress.value;
    return {
      opacity: cardsOpacity.value,
      transform: [
        { translateY: (1 - p) * 58 },
        { translateX: 6 * p },
        { rotate: `${1.6 * p}deg` },
        { scale: 0.97 + 0.03 * p },
      ],
    };
  });

  const sheenStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: sheenX.value }, { rotate: '18deg' }],
  }));

  return (
    <View style={styles.visualStage}>
      <Animated.View style={[styles.pochetteStage, stageAnim]}>
        {/* Back black leather wall behind the cards */}
        <View
          style={[
            styles.pochetteBackWall,
            getElevation(3, isDark),
            { backgroundColor: '#0A0A0C', borderColor: 'rgba(255,255,255,0.1)' },
          ]}
        />

        {/* Real WalletCard #1 (Graphite Monolith) tucked higher behind */}
        <Animated.View style={[styles.pochetteCardBack, backCardAnim]} pointerEvents="none">
          <WalletCard account={SAMPLE_GRAPHITE_ACCOUNT} compact fullWidth />
        </Animated.View>

        {/* Real WalletCard #2 (Jade Guilloché) peeking proudly out in front */}
        <Animated.View style={[styles.pochetteCardFront, frontCardAnim]} pointerEvents="none">
          <View style={styles.cardSheenClip}>
            <WalletCard account={SAMPLE_JADE_ACCOUNT} compact fullWidth />
            <Animated.View style={[styles.cardSheenBand, sheenStyle]} pointerEvents="none">
              <LinearGradient
                colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.2)', 'rgba(255,255,255,0)']}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
          </View>
        </Animated.View>

        {/* Front Stitched Pebbled Black Leather Pochette Sleeve */}
        <View style={[styles.pochetteSleeveWrap, getElevation(3, isDark)]} pointerEvents="none">
          <Svg
            width={POCHETTE_WIDTH}
            height={POCHETTE_HEIGHT}
            viewBox={`0 0 ${POCHETTE_WIDTH} ${POCHETTE_HEIGHT}`}
          >
            <Defs>
              <ClipPath id="pochetteLeatherClip">
                <Path d={POCHETTE_BODY_PATH} />
              </ClipPath>
              <SvgLinearGradient id="leatherShading" x1="0" y1="0" x2="0.15" y2="1">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.09" />
                <Stop offset="0.28" stopColor="#000000" stopOpacity="0" />
                <Stop offset="0.78" stopColor="#000000" stopOpacity="0.28" />
                <Stop offset="1" stopColor="#000000" stopOpacity="0.56" />
              </SvgLinearGradient>
            </Defs>

            {/* Instant solid dark leather base so cards never flash without the pochette */}
            <Path d={POCHETTE_BODY_PATH} fill="#141417" />

            {/* Real pebbled black leather grain clipped to curved pochette silhouette */}
            <SvgImage
              href={LEATHER_TEXTURE}
              x={0}
              y={0}
              width={POCHETTE_WIDTH}
              height={POCHETTE_HEIGHT}
              preserveAspectRatio="xMidYMid slice"
              clipPath="url(#pochetteLeatherClip)"
              onLoad={() => setLeatherReady(true)}
            />

            {/* Subtle 3D pocket lighting & depth vignette */}
            <Path d={POCHETTE_BODY_PATH} fill="url(#leatherShading)" />

            {/* Burnished top leather edge highlight */}
            <Path
              d={POCHETTE_LIP_HIGHLIGHT}
              fill="none"
              stroke="rgba(255,255,255,0.22)"
              strokeWidth={1.2}
            />

            {/* Recessed stitch crease + tonal matte charcoal saddle stitching */}
            <Path
              d={POCHETTE_STITCH_PATH}
              fill="none"
              stroke="rgba(0,0,0,0.82)"
              strokeWidth={2.4}
              strokeLinecap="round"
            />
            <Path
              d={POCHETTE_STITCH_PATH}
              fill="none"
              stroke="rgba(176,180,188,0.44)"
              strokeWidth={1.15}
              strokeDasharray="4 3.6"
              strokeLinecap="round"
            />
          </Svg>

          {/* Blind-embossed leather monogram */}
          <View style={styles.pochetteEmboss}>
            <AssistantMark size={24} color="rgba(232,236,242,0.34)" />
            <Text style={styles.pochetteWordmark}>POCHETTE</Text>
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

function AnimatedWaveBar({
  min,
  max,
  duration,
  active,
  highlighted,
  delayMs,
}: {
  min: number;
  max: number;
  duration: number;
  active: boolean;
  highlighted: boolean;
  delayMs: number;
}) {
  const { colors, reducedMotion } = useTheme();
  const h = useSharedValue((min + max) / 2);

  useEffect(() => {
    if (reducedMotion || !active) {
      cancelAnimation(h);
      h.set((min + max) / 2);
      return;
    }
    h.set(
      withDelay(
        delayMs,
        withRepeat(
          withSequence(
            withTiming(max, { duration, easing: Easing.inOut(Easing.ease) }),
            withTiming(min, { duration, easing: Easing.inOut(Easing.ease) }),
          ),
          -1,
          true,
        ),
      ),
    );
    return () => cancelAnimation(h);
  }, [active, delayMs, duration, h, max, min, reducedMotion]);

  const animStyle = useAnimatedStyle(() => ({
    height: h.value,
  }));

  return (
    <Animated.View
      style={[
        styles.waveBar,
        animStyle,
        { backgroundColor: highlighted ? colors.accent : colors.accentSoft },
      ]}
    />
  );
}

function VoiceShowcaseVisual({ isActive }: { isActive: boolean }) {
  const { colors, isDark, reducedMotion } = useTheme();
  const shadow = getElevation(3, isDark);
  const orbScale = useSharedValue(1);
  const transcriptY = useSharedValue(reducedMotion ? 0 : 12);
  const transcriptOp = useSharedValue(reducedMotion ? 1 : 0);
  const rowY = useSharedValue(reducedMotion ? 0 : 14);
  const rowOp = useSharedValue(reducedMotion ? 1 : 0);
  const hasEnteredRef = useRef(reducedMotion);

  useEffect(() => {
    if (reducedMotion) {
      hasEnteredRef.current = true;
      orbScale.set(1);
      transcriptY.set(0);
      transcriptOp.set(1);
      rowY.set(0);
      rowOp.set(1);
      return;
    }
    if (isActive) {
      if (!hasEnteredRef.current) {
        hasEnteredRef.current = true;
        transcriptY.set(12);
        transcriptOp.set(0);
        rowY.set(14);
        rowOp.set(0);

        transcriptY.set(
          withDelay(80, withTiming(0, { duration: 340, easing: Easing.out(Easing.cubic) })),
        );
        transcriptOp.set(withDelay(80, withTiming(1, { duration: 280 })));
        rowY.set(
          withDelay(200, withTiming(0, { duration: 360, easing: Easing.out(Easing.cubic) })),
        );
        rowOp.set(withDelay(200, withTiming(1, { duration: 300 })));
      }
      orbScale.set(
        withRepeat(
          withSequence(
            withTiming(1.03, { duration: 1400, easing: Easing.inOut(Easing.sin) }),
            withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.sin) }),
          ),
          -1,
          true,
        ),
      );
    } else {
      // Only pause the idle orb pulse so the outgoing slide stays visible during scrolling
      cancelAnimation(orbScale);
      orbScale.set(1);
    }
    return () => cancelAnimation(orbScale);
  }, [isActive, orbScale, reducedMotion, rowOp, rowY, transcriptOp, transcriptY]);

  const orbStyle = useAnimatedStyle(() => ({
    transform: [{ scale: orbScale.value }],
  }));
  const transcriptStyle = useAnimatedStyle(() => ({
    opacity: transcriptOp.value,
    transform: [{ translateY: transcriptY.value }],
  }));
  const rowStyle = useAnimatedStyle(() => ({
    opacity: rowOp.value,
    transform: [{ translateY: rowY.value }],
  }));

  return (
    <View style={styles.visualStage}>
      <View
        style={[
          styles.voiceDockPanel,
          shadow,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        {/* Authentic VoiceDock Header Strip */}
        <View style={styles.voiceTopRow}>
          <Animated.View style={[styles.voiceMicOrb, orbStyle, { backgroundColor: colors.accent }]}>
            <AudioLines size={20} color={colors.onAccent} strokeWidth={2.2} />
          </Animated.View>
          <View style={styles.waveformRow}>
            {VOICE_BAR_SPECS.map((bar, i) => (
              <AnimatedWaveBar
                key={i}
                min={bar.min}
                max={bar.max}
                duration={bar.duration}
                delayMs={i * 75}
                active={isActive}
                highlighted={i === 2 || i === 1 || i === 3}
              />
            ))}
          </View>
          <View style={[styles.statusChip, { backgroundColor: colors.accentSoft }]}>
            <View style={[styles.liveDot, { backgroundColor: colors.accent }]} />
            <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>
              Offline
            </Text>
          </View>
        </View>

        {/* Spoken Command Transcript */}
        <Animated.View
          style={[
            styles.transcriptBubble,
            transcriptStyle,
            { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
          ]}
        >
          <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>
            “Hey Pochette”
          </Text>
          <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
            “Spent 12 dollars on coffee from Main Wallet”
          </Text>
        </Animated.View>

        {/* Instant Parsed Ledger Confirmation Row */}
        <Animated.View
          style={[
            styles.parsedRow,
            rowStyle,
            { backgroundColor: colors.background, borderColor: colors.border },
          ]}
        >
          <View style={[styles.categoryCircle, { backgroundColor: colors.accentSoft }]}>
            <Coffee size={16} color={colors.accent} strokeWidth={2.2} />
          </View>
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>Coffee</Text>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
              Food & Drink · Main Wallet
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 2 }}>
            <Text style={[TYPOGRAPHY.amountSm, { color: colors.expense }]}>-$12.00</Text>
            <View style={styles.savedInline}>
              <Check size={11} color={colors.income} strokeWidth={2.8} />
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  { color: colors.income, fontSize: 11, fontWeight: '600' },
                ]}
              >
                Saved
              </Text>
            </View>
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

function SmartCaptureVisual({ isActive }: { isActive: boolean }) {
  const { colors, isDark, reducedMotion } = useTheme();
  const shadow = getElevation(3, isDark);
  const bannerY = useSharedValue(reducedMotion ? 0 : -16);
  const bannerOp = useSharedValue(reducedMotion ? 1 : 0);
  const cardScale = useSharedValue(reducedMotion ? 1 : 0.94);
  const cardY = useSharedValue(reducedMotion ? 0 : 12);
  const cardOp = useSharedValue(reducedMotion ? 1 : 0);
  const btnPulse = useSharedValue(1);
  const hasEnteredRef = useRef(reducedMotion);

  useEffect(() => {
    if (reducedMotion) {
      hasEnteredRef.current = true;
      bannerY.set(0);
      bannerOp.set(1);
      cardScale.set(1);
      cardY.set(0);
      cardOp.set(1);
      btnPulse.set(1);
      return;
    }
    if (isActive && !hasEnteredRef.current) {
      hasEnteredRef.current = true;
      bannerY.set(-16);
      bannerOp.set(0);
      cardScale.set(0.95);
      cardY.set(12);
      cardOp.set(0);

      bannerY.set(
        withDelay(60, withTiming(0, { duration: 340, easing: Easing.out(Easing.cubic) })),
      );
      bannerOp.set(withDelay(60, withTiming(1, { duration: 260 })));

      cardScale.set(
        withDelay(170, withTiming(1, { duration: 380, easing: Easing.out(Easing.cubic) })),
      );
      cardY.set(
        withDelay(170, withTiming(0, { duration: 380, easing: Easing.out(Easing.cubic) })),
      );
      cardOp.set(withDelay(170, withTiming(1, { duration: 300 })));
      btnPulse.set(1);
    } else if (!isActive) {
      cancelAnimation(btnPulse);
      btnPulse.set(1);
    }
    return () => cancelAnimation(btnPulse);
  }, [bannerOp, bannerY, btnPulse, cardOp, cardScale, cardY, isActive, reducedMotion]);

  const bannerStyle = useAnimatedStyle(() => ({
    opacity: bannerOp.value,
    transform: [{ translateY: bannerY.value }],
  }));
  const cardStyle = useAnimatedStyle(() => ({
    opacity: cardOp.value,
    transform: [{ translateY: cardY.value }, { scale: cardScale.value }],
  }));
  const btnStyle = useAnimatedStyle(() => ({
    transform: [{ scale: btnPulse.value }],
  }));

  return (
    <View style={styles.visualStage}>
      <View style={styles.captureStage}>
        {/* Incoming Notification Pill sliding in from above */}
        <Animated.View
          style={[
            styles.notifBanner,
            bannerStyle,
            getElevation(1, isDark),
            { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
          ]}
        >
          <View style={[styles.notifDot, { backgroundColor: colors.accent }]}>
            <BellRing size={12} color={colors.onAccent} strokeWidth={2.3} />
          </View>
          <Text
            style={[TYPOGRAPHY.caption, { color: colors.textSecondary, flex: 1 }]}
            numberOfLines={1}
          >
            Card Alert · Paid $25.00 at City Market
          </Text>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, fontSize: 11 }]}>
            now
          </Text>
        </Animated.View>

        {/* Native CaptureReviewPrompt-style Popup */}
        <Animated.View
          style={[
            styles.captureCard,
            cardStyle,
            shadow,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.captureHeader}>
            <View style={[styles.markBox, { backgroundColor: colors.surfaceSubtle }]}>
              <AssistantMark size={18} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                Payment detected
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                Ready for one-tap review
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.captureAmountPanel,
              { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
            ]}
          >
            <Text style={[TYPOGRAPHY.title2, { color: colors.expense, letterSpacing: -0.6 }]}>
              -$25.00
            </Text>
            <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>City Market</Text>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
              Debit Card · Groceries
            </Text>
          </View>

          <View style={styles.captureActions}>
            <Animated.View
              style={[styles.capturePrimaryBtn, btnStyle, { backgroundColor: colors.accent }]}
            >
              <Check size={14} color={colors.onAccent} strokeWidth={2.6} />
              <Text style={[TYPOGRAPHY.caption, { color: colors.onAccent, fontWeight: '600' }]}>
                Review & save
              </Text>
            </Animated.View>
            <View
              style={[
                styles.captureSecondaryBtn,
                { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
              ]}
            >
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '500' }]}>
                Later
              </Text>
            </View>
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

function AnimatedBreakdownBar({
  ratio,
  color,
  delayMs,
  isActive,
}: {
  ratio: number;
  color: string;
  delayMs: number;
  isActive: boolean;
}) {
  const { colors, reducedMotion } = useTheme();
  const [trackWidth, setTrackWidth] = useState(0);
  const progress = useSharedValue(reducedMotion ? ratio : 0);
  const hasEnteredRef = useRef(reducedMotion);

  useEffect(() => {
    if (reducedMotion) {
      hasEnteredRef.current = true;
      progress.set(ratio);
      return;
    }
    if (isActive && trackWidth > 0 && !hasEnteredRef.current) {
      hasEnteredRef.current = true;
      cancelAnimation(progress);
      progress.set(0);
      progress.set(
        withDelay(
          delayMs,
          withTiming(ratio, { duration: 640, easing: Easing.out(Easing.cubic) }),
        ),
      );
    }
  }, [delayMs, isActive, progress, ratio, reducedMotion, trackWidth]);

  const fillStyle = useAnimatedStyle(() => ({
    width: trackWidth > 0 ? trackWidth * progress.value : 0,
  }));

  return (
    <View
      style={[styles.barTrack, { backgroundColor: colors.surfaceSubtle }]}
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && w !== trackWidth) setTrackWidth(w);
      }}
    >
      <Animated.View style={[styles.barFill, fillStyle, { backgroundColor: color }]} />
    </View>
  );
}

function AiShowcaseVisual({ isActive }: { isActive: boolean }) {
  const { colors, reducedMotion } = useTheme();
  const promptY = useSharedValue(reducedMotion ? 0 : 12);
  const promptOp = useSharedValue(reducedMotion ? 1 : 0);
  const replyY = useSharedValue(reducedMotion ? 0 : 14);
  const replyOp = useSharedValue(reducedMotion ? 1 : 0);
  const hasEnteredRef = useRef(reducedMotion);

  useEffect(() => {
    if (reducedMotion) {
      hasEnteredRef.current = true;
      promptY.set(0);
      promptOp.set(1);
      replyY.set(0);
      replyOp.set(1);
      return;
    }
    if (isActive && !hasEnteredRef.current) {
      hasEnteredRef.current = true;
      promptY.set(12);
      promptOp.set(0);
      replyY.set(14);
      replyOp.set(0);

      promptY.set(
        withDelay(60, withTiming(0, { duration: 320, easing: Easing.out(Easing.cubic) })),
      );
      promptOp.set(withDelay(60, withTiming(1, { duration: 240 })));
      replyY.set(
        withDelay(170, withTiming(0, { duration: 380, easing: Easing.out(Easing.cubic) })),
      );
      replyOp.set(withDelay(170, withTiming(1, { duration: 280 })));
    }
  }, [isActive, promptOp, promptY, reducedMotion, replyOp, replyY]);

  const promptStyle = useAnimatedStyle(() => ({
    opacity: promptOp.value,
    transform: [{ translateY: promptY.value }],
  }));
  const replyStyle = useAnimatedStyle(() => ({
    opacity: replyOp.value,
    transform: [{ translateY: replyY.value }],
  }));

  return (
    <View style={styles.visualStage}>
      <View style={styles.aiStage}>
        {/* User Prompt Bubble — matches assistant.tsx (colors.hairline pill, right-aligned) */}
        <Animated.View
          style={[styles.userPromptBubble, promptStyle, { backgroundColor: colors.hairline }]}
        >
          <Text
            style={[
              TYPOGRAPHY.callout,
              { color: colors.textPrimary, lineHeight: 20, fontVariant: ['tabular-nums'] },
            ]}
          >
            How’s my spending this month?
          </Text>
        </Animated.View>

        {/* Assistant Message — matches assistant.tsx (open header + clean text + follow-up chips) */}
        <Animated.View style={[styles.aiReplyBlock, replyStyle]}>
          <View style={styles.aiHeader}>
            <AssistantMark size={19} />
            <Text style={[TYPOGRAPHY.callout, { color: colors.textSecondary }]}>
              Pochette · Advisor
            </Text>
          </View>

          <Text
            style={[
              TYPOGRAPHY.callout,
              { color: colors.textPrimary, lineHeight: 20, fontVariant: ['tabular-nums'] },
            ]}
          >
            Dining is down 18% from last month. You’re on pace to save $340 this month.
          </Text>

          {/* Compact breakdown matching Advisor cards */}
          <View style={styles.breakdownList}>
            {AI_BREAKDOWN.map((item, idx) => {
              const barColor =
                item.tone === 'accent'
                  ? colors.accent
                  : item.tone === 'income'
                    ? colors.income
                    : colors.textTertiary;
              return (
                <View key={item.label} style={styles.breakdownRow}>
                  <View style={styles.breakdownLabels}>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      {item.label}
                    </Text>
                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        { color: colors.textPrimary, fontWeight: '600', fontVariant: ['tabular-nums'] },
                      ]}
                    >
                      {item.amount}
                    </Text>
                  </View>
                  <AnimatedBreakdownBar
                    ratio={item.ratio}
                    color={barColor}
                    delayMs={260 + idx * 100}
                    isActive={isActive}
                  />
                </View>
              );
            })}
          </View>

          {/* Follow-up Suggestion Chips — matches assistant.tsx */}
          <View style={styles.aiChipsRow}>
            {['Monthly forecast', 'Recurring bills'].map((label) => (
              <View
                key={label}
                style={[
                  styles.aiChip,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600', fontSize: 11.5 }]}>
                  {label}
                </Text>
                <ArrowUpRight size={12} color={colors.textSecondary} />
              </View>
            ))}
          </View>
        </Animated.View>

        {/* Composer preview pill — matches assistant.tsx */}
        <View
          style={[
            styles.aiComposerPreview,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, flex: 1 }]}>
            Ask Pochette anything…
          </Text>
          <View style={[styles.aiComposerSend, { backgroundColor: colors.accent }]}>
            <ArrowUp size={13} color={colors.onAccent} strokeWidth={2.5} />
          </View>
        </View>
      </View>
    </View>
  );
}

export function OnboardingIntro({
  showAccountActions,
  termsAccepted,
  onToggleTerms,
  onOpenLegal,
  onCreateAccount,
  onSignIn,
  onContinueOffline,
}: OnboardingIntroProps) {
  const { colors, reducedMotion } = useTheme();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const targetSlideRef = useRef<number | null>(null);
  const targetResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [slideWidth, setSlideWidth] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [termsError, setTermsError] = useState(false);

  const isLast = activeIndex === SLIDES.length - 1;

  const clearTargetSlide = () => {
    targetSlideRef.current = null;
    if (targetResetTimerRef.current) {
      clearTimeout(targetResetTimerRef.current);
      targetResetTimerRef.current = null;
    }
  };

  useEffect(() => clearTargetSlide, []);

  const goToSlide = (nextIndex: number) => {
    const clamped = Math.max(0, Math.min(SLIDES.length - 1, nextIndex));
    clearTargetSlide();
    if (clamped !== activeIndex && slideWidth > 0) {
      targetSlideRef.current = clamped;
      // Fallback in case onMomentumScrollEnd does not fire for a programmatic scroll
      targetResetTimerRef.current = setTimeout(() => {
        targetSlideRef.current = null;
        targetResetTimerRef.current = null;
      }, 650);
    }
    setActiveIndex(clamped);
    if (slideWidth > 0) {
      scrollRef.current?.scrollTo({ x: clamped * slideWidth, animated: true });
    }
  };

  const requireTermsThen = (action: () => void) => {
    if (!termsAccepted) {
      haptics.error();
      setTermsError(true);
      if (!isLast) goToSlide(SLIDES.length - 1);
      return;
    }
    setTermsError(false);
    haptics.selection();
    action();
  };

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (slideWidth <= 0) return;
    // Ignore intermediate iOS onScroll frames emitted during programmatic scrollTo animations
    if (targetSlideRef.current !== null) return;
    const idx = Math.round(e.nativeEvent.contentOffset.x / slideWidth);
    if (idx !== activeIndex && idx >= 0 && idx < SLIDES.length) {
      haptics.selection();
      setActiveIndex(idx);
    }
  };

  const handleMomentumScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (slideWidth <= 0) return;
    clearTargetSlide();
    const idx = Math.round(e.nativeEvent.contentOffset.x / slideWidth);
    const clamped = Math.max(0, Math.min(SLIDES.length - 1, idx));
    if (clamped !== activeIndex) {
      setActiveIndex(clamped);
    }
  };

  return (
    <View style={styles.root}>
      {/* Clean Top Brand Header */}
      <View style={styles.brandBar}>
        <View style={styles.brandLockup}>
          <BrandLogo size={30} />
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary, letterSpacing: -0.4 }]}>
            Pochette
          </Text>
        </View>

        {!isLast ? (
          <Pressable
            onPress={() => {
              haptics.selection();
              goToSlide(SLIDES.length - 1);
            }}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Skip intro to agreement and sign up"
            style={styles.skipBtn}
          >
            <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textSecondary }]}>Skip</Text>
          </Pressable>
        ) : (
          <View style={styles.skipPlaceholder} />
        )}
      </View>

      {/* Paged Feature Showcase */}
      <View
        style={styles.pagerWrap}
        onLayout={(e) => {
          const w = Math.floor(e.nativeEvent.layout.width);
          if (w > 0 && w !== slideWidth) setSlideWidth(w);
        }}
      >
        {slideWidth > 0 ? (
          <ScrollView
            ref={scrollRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onScrollBeginDrag={clearTargetSlide}
            onScroll={handleScroll}
            onMomentumScrollEnd={handleMomentumScrollEnd}
            scrollEventThrottle={16}
          >
            {SLIDES.map((slide, idx) => {
              const isActive = activeIndex === idx;
              return (
                <View key={slide.id} style={[styles.slide, { width: slideWidth }]}>
                  {slide.id === 'pochette' ? (
                    <LeatherPochetteVisual isActive={isActive} />
                  ) : slide.id === 'voice' ? (
                    <VoiceShowcaseVisual isActive={isActive} />
                  ) : slide.id === 'capture' ? (
                    <SmartCaptureVisual isActive={isActive} />
                  ) : (
                    <AiShowcaseVisual isActive={isActive} />
                  )}

                  <View style={styles.slideCopy}>
                    <Text
                      style={[
                        TYPOGRAPHY.pageTitle,
                        styles.centerText,
                        { color: colors.textPrimary },
                      ]}
                    >
                      {slide.title}
                    </Text>
                    <Text
                      style={[TYPOGRAPHY.body, styles.centerText, { color: colors.textSecondary }]}
                    >
                      {slide.body}
                    </Text>
                  </View>
                </View>
              );
            })}
          </ScrollView>
        ) : null}
      </View>

      {/* Pagination Dots */}
      <View style={styles.dotsRow} accessibilityRole="tablist">
        {SLIDES.map((slide, idx) => {
          const active = idx === activeIndex;
          return (
            <Pressable
              key={slide.id}
              onPress={() => {
                haptics.selection();
                goToSlide(idx);
              }}
              hitSlop={8}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`Slide ${idx + 1} of ${SLIDES.length}: ${slide.title}`}
              style={[
                styles.dot,
                {
                  width: active ? 24 : 7,
                  backgroundColor: active ? colors.accent : colors.borderStrong,
                },
              ]}
            />
          );
        })}
      </View>

      {/* Bottom Action Dock */}
      <Animated.View
        layout={reducedMotion ? undefined : LinearTransition.duration(260).easing(LUXURY_EASE)}
        style={[styles.dock, { borderTopColor: colors.hairline }]}
      >
        {!isLast ? (
          <Animated.View
            key="nav-dock"
            entering={reducedMotion ? undefined : FadeIn.duration(200)}
            style={styles.dockStack}
          >
            <Button
              title="Next"
              size="lg"
              fullWidth
              onPress={() => {
                haptics.selection();
                goToSlide(activeIndex + 1);
              }}
              rightElement={<ArrowRight size={18} color={colors.onAccent} strokeWidth={2.2} />}
            />
            {showAccountActions ? (
              <Button
                title="I already have an account"
                variant="ghost"
                size="sm"
                fullWidth
                onPress={() => requireTermsThen(onSignIn)}
              />
            ) : null}
          </Animated.View>
        ) : (
          <Animated.View
            key="final-dock"
            entering={reducedMotion ? undefined : FadeIn.duration(220)}
            style={styles.finalDockStack}
          >
            {/* Terms & Conditions + Privacy Policy Agreement Row */}
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: termsAccepted }}
              accessibilityLabel="Agree to Terms and Conditions and Privacy Policy"
              onPress={() => {
                haptics.selection();
                setTermsError(false);
                onToggleTerms(!termsAccepted);
              }}
              hitSlop={6}
              style={styles.termsInlineRow}
            >
              <View style={styles.termsCheckHit}>
                <View
                  style={[
                    styles.termsCheckBox,
                    {
                      backgroundColor: termsAccepted ? colors.accent : 'transparent',
                      borderColor: termsAccepted
                        ? colors.accent
                        : termsError
                          ? colors.expense
                          : colors.borderStrong,
                    },
                  ]}
                >
                  {termsAccepted ? <Check size={15} color={colors.onAccent} strokeWidth={3} /> : null}
                </View>
              </View>

              <View style={styles.termsCopy}>
                <Text style={[TYPOGRAPHY.callout, { color: colors.textSecondary, lineHeight: 20 }]}>
                  I agree to the{' '}
                  <Text
                    accessibilityRole="link"
                    onPress={() => {
                      haptics.selection();
                      onOpenLegal('terms');
                    }}
                    style={[
                      TYPOGRAPHY.callout,
                      {
                        color: colors.accent,
                        fontWeight: '600',
                        lineHeight: 20,
                        textDecorationLine: 'underline',
                      },
                    ]}
                  >
                    Terms & Conditions
                  </Text>
                  {' '}and{' '}
                  <Text
                    accessibilityRole="link"
                    onPress={() => {
                      haptics.selection();
                      onOpenLegal('privacy');
                    }}
                    style={[
                      TYPOGRAPHY.callout,
                      {
                        color: colors.accent,
                        fontWeight: '600',
                        lineHeight: 20,
                        textDecorationLine: 'underline',
                      },
                    ]}
                  >
                    Privacy Policy
                  </Text>
                  .
                </Text>
                {termsError && !termsAccepted ? (
                  <Text
                    accessibilityLiveRegion="polite"
                    style={[TYPOGRAPHY.caption, { color: colors.expense, marginTop: 3 }]}
                  >
                    Please accept to continue.
                  </Text>
                ) : null}
              </View>
            </Pressable>

            {showAccountActions ? (
              <>
                <Button
                  title="Create account"
                  size="lg"
                  fullWidth
                  onPress={() => requireTermsThen(onCreateAccount)}
                  rightElement={<ArrowRight size={18} color={colors.onAccent} strokeWidth={2.2} />}
                />
                <View style={styles.finalSecondaryRow}>
                  <View style={styles.finalSecondaryCol}>
                    <Button
                      title="Sign in"
                      variant="secondary"
                      size="md"
                      fullWidth
                      onPress={() => requireTermsThen(onSignIn)}
                    />
                  </View>
                  <View style={styles.finalSecondaryCol}>
                    <Button
                      title="Use offline"
                      variant="ghost"
                      size="md"
                      fullWidth
                      onPress={() => requireTermsThen(onContinueOffline)}
                    />
                  </View>
                </View>
              </>
            ) : (
              <Button
                title="Get started"
                size="lg"
                fullWidth
                onPress={() => requireTermsThen(onContinueOffline)}
                rightElement={<ArrowRight size={18} color={colors.onAccent} strokeWidth={2.2} />}
              />
            )}
          </Animated.View>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  brandBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xs,
  },
  brandLockup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  skipBtn: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  skipPlaceholder: {
    height: 32,
  },
  pagerWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  slide: {
    flex: 1,
    paddingHorizontal: SPACING.lg,
    justifyContent: 'center',
    alignItems: 'center',
    gap: SPACING.lg,
  },
  visualStage: {
    width: '100%',
    maxWidth: 340,
    minHeight: 266,
    justifyContent: 'center',
    alignItems: 'center',
  },

  /* Slide 1: Pebbled Black Leather Pochette + Real WalletCards */
  pochetteStage: {
    width: POCHETTE_WIDTH,
    height: 262,
    alignItems: 'center',
    justifyContent: 'flex-end',
    position: 'relative',
  },
  pochetteBackWall: {
    position: 'absolute',
    bottom: 8,
    left: 4,
    right: 4,
    height: 162,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pochetteCardBack: {
    position: 'absolute',
    top: 4,
    width: 244,
    zIndex: 2,
  },
  pochetteCardFront: {
    position: 'absolute',
    top: 44,
    width: 254,
    zIndex: 3,
  },
  cardSheenClip: {
    width: '100%',
    borderRadius: 16,
    overflow: 'hidden',
    position: 'relative',
  },
  cardSheenBand: {
    position: 'absolute',
    top: -40,
    bottom: -40,
    width: 86,
  },
  pochetteSleeveWrap: {
    width: POCHETTE_WIDTH,
    height: POCHETTE_HEIGHT,
    zIndex: 4,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pochetteEmboss: {
    position: 'absolute',
    bottom: 34,
    alignItems: 'center',
    gap: 6,
  },
  pochetteWordmark: {
    color: 'rgba(232,236,242,0.34)',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 3.2,
  },

  /* Slide 2: VoiceDock */
  voiceDockPanel: {
    width: '100%',
    borderRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.md,
    gap: SPACING.sm + 2,
  },
  voiceTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  voiceMicOrb: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waveformRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingLeft: 4,
    height: 36,
  },
  waveBar: {
    width: 4,
    borderRadius: 2,
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  transcriptBubble: {
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.sm + 4,
    gap: 4,
  },
  parsedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: SPACING.sm + 4,
    paddingVertical: SPACING.sm + 2,
  },
  categoryCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savedInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },

  /* Slide 3: Payment Detection (Smart Capture) */
  captureStage: {
    width: '100%',
    gap: 10,
  },
  notifBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  notifDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  captureCard: {
    width: '100%',
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.md,
    gap: SPACING.sm + 2,
  },
  captureHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  markBox: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  captureAmountPanel: {
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: SPACING.sm + 4,
    paddingHorizontal: SPACING.md,
    alignItems: 'center',
    gap: 2,
  },
  captureActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  capturePrimaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: RADII.md,
  },
  captureSecondaryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },

  /* Slide 4: Pochette AI (matches assistant.tsx) */
  aiStage: {
    width: '100%',
    gap: 10,
  },
  userPromptBubble: {
    alignSelf: 'flex-end',
    maxWidth: '88%',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: RADII.lg,
  },
  aiReplyBlock: {
    width: '100%',
    paddingHorizontal: 2,
    gap: 8,
  },
  aiHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  breakdownList: {
    gap: 5,
    paddingTop: 2,
  },
  breakdownRow: {
    gap: 3,
  },
  breakdownLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  barTrack: {
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 3,
  },
  aiChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    paddingTop: 2,
  },
  aiChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  aiComposerPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 24,
    borderWidth: 1,
    paddingLeft: 14,
    paddingRight: 5,
    paddingVertical: 5,
    marginTop: 2,
  },
  aiComposerSend: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Copy + Dots + Dock */
  slideCopy: {
    width: '100%',
    maxWidth: 360,
    gap: 10,
  },
  centerText: {
    textAlign: 'center',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: SPACING.md,
  },
  dot: {
    height: 7,
    borderRadius: 4,
  },
  dock: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  dockStack: {
    gap: 10,
  },
  finalDockStack: {
    gap: 8,
  },
  finalSecondaryRow: {
    flexDirection: 'row',
    gap: 10,
  },
  finalSecondaryCol: {
    flex: 1,
  },
  termsInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 2,
    paddingVertical: 6,
  },
  termsCheckHit: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  termsCheckBox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  termsCopy: {
    flex: 1,
  },
});
