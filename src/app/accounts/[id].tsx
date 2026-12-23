import { openTransactionEditor } from '@/utils/openTransactionEditor';
import {
  activateLiftedAccountCard,
  restoreLiftedAccountCard,
} from '@/utils/openAccountDetail';
import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Text } from '@/components/Typography';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowLeftRight,
  Eye,
  EyeOff,
  LayoutGrid,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Scale,
  ShieldCheck,
  Trash2,
} from 'lucide-react-native';
import { isLiabilityAccount, type AccountType, type Transaction } from '@/types/domain';
import {
  useTheme,
  RADII,
  SPACING,
  TYPOGRAPHY,
  WALLET_CARD_ASPECT_RATIO,
  WALLET_CARD_ISSUERS,
  isWalletIssuerPreset,
  parseWalletCardStyle,
} from '@/theme';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { useInvestmentStore } from '@/store/useInvestmentStore';
import { ManualInvestmentAccountPanel } from '@/components/investments/ManualInvestmentAccountPanel';
import { AutomatedInvestmentAccountPanel } from '@/components/investments/AutomatedInvestmentAccountPanel';
import { useFinanceStore } from '@/store/useFinanceStore';
import { computeAccountBalanceHistory } from '@/services/analytics/engine';
import { formatMoney, minorToMajorNumber, parseAmountToMinor, resolveExchangeRate } from '@/utils/money';
import { formatExactCurrencyAmount } from '@/components/investments/formatters';
import { computePortfolioSummary } from '@/services/investments/portfolioEngine';
import { EMPTY_BINANCE_SNAPSHOT } from '@/db/investmentsDb';
import { getPeriodRange } from '@/utils/date';
import { haptics } from '@/utils/haptics';
import { ChartCard, ScrubLineChart } from '@/components/charts';
import { getWalletCard3DTokens, WalletCard, WalletCardPatternLayer } from '@/components/ui/WalletCard';
import { WALLET_ISSUER_BASE_COLORS, WalletIssuerArt } from '@/components/ui/WalletIssuerArt';
import { WalletIssuerMark } from '@/components/ui/WalletIssuerMark';
import {
  AccountFormSheet,
  AppDialog,
  BottomSheet,
  Button,
  Card,
  EmptyState,
  InputField,
  ScreenContainer,
  SectionHeader,
  SegmentedControl,
  TransactionRow,
  UndoBanner,
} from '@/components/ui';

type HistorySpan = 'month' | 'quarter' | 'year';

const HISTORY_SPANS: readonly { value: HistorySpan; label: string }[] = [
  { value: 'month', label: 'Month' },
  { value: 'quarter', label: 'Quarter' },
  { value: 'year', label: 'Year' },
];

const ACCOUNT_TYPE_LABELS: Partial<Record<AccountType, string>> = {
  cash: 'Cash',
  bank: 'Bank',
  debit: 'Debit',
  credit_card: 'Credit Card',
  savings: 'Savings',
  loan: 'Loan',
  investment: 'Investment',
  other: 'Account',
};

function splitFormattedAmount(formatted: string): { whole: string; decimals: string } {
  const match = formatted.match(/^(.+?)([.,]\d{1,8})(\s*[A-Z]{3})?$/);
  if (!match) return { whole: formatted, decimals: '' };
  return {
    whole: match[1],
    decimals: `${match[2]}${match[3] ?? ''}`,
  };
}

const INITIAL_TX_BATCH = 12;

export default function AccountDetailScreen() {
  const { colors, isDark, reducedMotion } = useTheme();
  const { isDesktop, sidebarWidth, contentWidth } = useResponsive();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const { id, originX, originY, originW, originH } = useLocalSearchParams<{
    id: string;
    originX?: string;
    originY?: string;
    originW?: string;
    originH?: string;
  }>();

  const accounts = useFinanceStore((s) => s.accounts);
  const categories = useFinanceStore((s) => s.categories);
  const transactions = useFinanceStore((s) => s.transactions);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const settings = useFinanceStore((s) => s.settings);
  const updateSettings = useFinanceStore((s) => s.updateSettings);
  const updateAccount = useFinanceStore((s) => s.updateAccount);
  const archiveAccount = useFinanceStore((s) => s.archiveAccount);
  const deleteAccount = useFinanceStore((s) => s.deleteAccount);
  const reconcileAccountBalance = useFinanceStore((s) => s.reconcileAccountBalance);
  const deleteTransaction = useFinanceStore((s) => s.deleteTransaction);
  const manualInvestmentAccountId = useInvestmentStore((s) => s.preferences.manualAccountId);
  const automatedInvestmentAccountId = useInvestmentStore((s) => s.preferences.automatedAccountId);
  const hideDust = useInvestmentStore((s) => s.preferences.hideDust);
  const manualInvestments = useInvestmentStore((s) => s.investments);
  const investmentQuotes = useInvestmentStore((s) => s.quotes);
  const investmentSnapshots = useInvestmentStore((s) => s.snapshots);
  const binanceSnapshot = useInvestmentStore((s) => s.binance);
  const hydrateInvestments = useInvestmentStore((s) => s.hydrate);
  const refreshBinance = useInvestmentStore((s) => s.refreshBinance);
  const setInvestmentPreferences = useInvestmentStore((s) => s.setPreferences);
  const linkInvestmentAccount = useInvestmentStore((s) => s.linkInvestmentAccount);

  const [manualBuySignal, setManualBuySignal] = useState(0);
  const [manualSellSignal, setManualSellSignal] = useState(0);
  const [automatedSecuritySignal, setAutomatedSecuritySignal] = useState(0);

  useEffect(() => {
    void hydrateInvestments();
  }, [hydrateInvestments]);

  const account = useMemo(
    () => accounts.find((a) => a.id === id && !a.deletedAt),
    [accounts, id],
  );

  // Exact starting rect of the tapped card (falls back to a centered card rect when opened from a button)
  const originRect = useMemo(() => {
    const x = Number(originX);
    const y = Number(originY);
    const w = Number(originW);
    const h = Number(originH);
    if (
      Number.isFinite(x) &&
      Number.isFinite(y) &&
      Number.isFinite(w) &&
      Number.isFinite(h) &&
      w > 40 &&
      h > 40
    ) {
      return { x, y, w, h };
    }
    const fallbackW = Math.min(420, Math.max(260, screenWidth - 32));
    return {
      x: Math.round((screenWidth - fallbackW) / 2),
      y: 220,
      w: fallbackW,
      h: Math.round(fallbackW / 1.6),
    };
  }, [originX, originY, originW, originH, screenWidth]);

  const shouldMorph = !reducedMotion;
  // Defer heavy chart + transaction list mount until the GPU morph settles
  // so the card-to-top transition runs at a locked 60/120fps without JS thread contention.
  const [contentReady, setContentReady] = useState(!shouldMorph);
  const [menuTransaction, setMenuTransaction] = useState<Transaction | null>(null);
  const closingRef = useRef(false);
  const openStartedRef = useRef(false);
  const restoreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heroOuterRef = useRef<React.ComponentRef<typeof View>>(null);
  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const defaultHeroHeight = (isDesktop ? SPACING.lg : insets.top + SPACING.sm) + 360;
  const targetW = contentWidth > 100 ? contentWidth : screenWidth;
  const localStartX = originRect.x - sidebarWidth;
  const localStartY = originRect.y;

  const flipDx = useSharedValue(
    shouldMorph ? localStartX + originRect.w / 2 - targetW / 2 : 0,
  );
  const flipDy = useSharedValue(
    shouldMorph ? localStartY + originRect.h / 2 - defaultHeroHeight / 2 : 0,
  );
  const flipSx = useSharedValue(
    shouldMorph ? Math.max(0.2, Math.min(1, originRect.w / targetW)) : 1,
  );
  const flipSy = useSharedValue(
    shouldMorph ? Math.max(0.2, Math.min(1, originRect.h / defaultHeroHeight)) : 1,
  );
  // Fixed dimensions for the unclipped full-screen GPU overlay (set once on layout, never animated)
  const overlayW = useSharedValue(targetW);
  const overlayH = useSharedValue(defaultHeroHeight);
  const initialArtH = Math.max(defaultHeroHeight, targetW / WALLET_CARD_ASPECT_RATIO);
  const initialArtW = initialArtH * WALLET_CARD_ASPECT_RATIO;
  const artW = useSharedValue(initialArtW);
  const artH = useSharedValue(initialArtH);
  const startArtScale = useSharedValue(
    shouldMorph ? Math.max(originRect.w / initialArtW, originRect.h / initialArtH) : 1,
  );
  const progress = useSharedValue(shouldMorph ? 0 : 1);
  // Keep morph surface hidden until exact measureInWindow geometry is locked in on Frame 0
  const morphReady = useSharedValue(shouldMorph ? 0 : 1);
  // 1 while the unclipped GPU overlay owns the card; 0 once settled inside ScrollView
  const morphOverlayActive = useSharedValue(shouldMorph ? 1 : 0);
  const isClosing = useSharedValue(0);

  const onOpenMorphSettled = useCallback(() => {
    if (closingRef.current) return;
    startTransition(() => {
      setContentReady(true);
    });
  }, []);

  const startOpenMorph = useCallback(() => {
    if (!shouldMorph || openStartedRef.current || closingRef.current) return;
    openStartedRef.current = true;
    morphOverlayActive.set(1);
    morphReady.set(1);
    activateLiftedAccountCard();
    progress.set(
      withTiming(
        1,
        {
          duration: 260,
          easing: Easing.bezier(0.22, 1, 0.36, 1),
        },
        (finished) => {
          'worklet';
          if (finished) {
            morphOverlayActive.set(0);
            scheduleOnRN(onOpenMorphSettled);
          }
        },
      ),
    );
  }, [shouldMorph, morphOverlayActive, morphReady, progress, onOpenMorphSettled]);

  const handleHeroLayout = useCallback(
    (e: LayoutChangeEvent) => {
      if (!shouldMorph) return;
      const { width: layoutW, height: layoutH } = e.nativeEvent.layout;
      if (layoutW <= 100 || layoutH <= 100) return;

      const applyHeroRect = (hx: number, hy: number, hw: number, hh: number) => {
        if (hw <= 100 || hh <= 100) return;
        const nextArtH = Math.max(hh, hw / WALLET_CARD_ASPECT_RATIO);
        const nextArtW = nextArtH * WALLET_CARD_ASPECT_RATIO;
        overlayW.set(hw);
        overlayH.set(hh);
        artW.set(nextArtW);
        artH.set(nextArtH);
        startArtScale.set(Math.max(originRect.w / nextArtW, originRect.h / nextArtH));
        flipDx.set(originRect.x + originRect.w / 2 - (hx + hw / 2));
        flipDy.set(originRect.y + originRect.h / 2 - (hy + hh / 2));
        flipSx.set(Math.max(0.2, Math.min(1, originRect.w / hw)));
        flipSy.set(Math.max(0.2, Math.min(1, originRect.h / hh)));
        startOpenMorph();
      };

      const heroNode = heroOuterRef.current;
      if (heroNode && typeof heroNode.measureInWindow === 'function') {
        heroNode.measureInWindow((hx, hy, hw, hh) => {
          if (hw > 100 && hh > 100) {
            applyHeroRect(hx, hy, hw, hh);
          } else {
            applyHeroRect(sidebarWidth, 0, layoutW, layoutH);
          }
        });
      } else {
        applyHeroRect(sidebarWidth, 0, layoutW, layoutH);
      }
    },
    [
      shouldMorph,
      overlayW,
      overlayH,
      artW,
      artH,
      startArtScale,
      flipDx,
      flipDy,
      flipSx,
      flipSy,
      originRect.x,
      originRect.y,
      originRect.w,
      originRect.h,
      sidebarWidth,
      startOpenMorph,
    ],
  );

  useEffect(() => {
    if (!shouldMorph) {
      progress.set(1);
      morphReady.set(1);
      morphOverlayActive.set(0);
      return;
    }

    // Safety net in case onLayout does not fire immediately on a platform
    const fallbackTimer = setTimeout(() => {
      startOpenMorph();
    }, 80);

    return () => {
      clearTimeout(fallbackTimer);
      if (restoreTimerRef.current) {
        clearTimeout(restoreTimerRef.current);
        restoreTimerRef.current = null;
      }
      restoreLiftedAccountCard();
    };
  }, [shouldMorph, progress, morphReady, morphOverlayActive, startOpenMorph]);

  const finishCloseNavigation = useCallback(() => {
    if (restoreTimerRef.current) {
      clearTimeout(restoreTimerRef.current);
      restoreTimerRef.current = null;
    }
    // Restore the real WalletCard underneath right as the overlay lands on its exact rect,
    // wait 2 frames so it paints underneath, then dismiss with zero blink or double-card.
    restoreLiftedAccountCard();
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        safeGoBack('/accounts');
      });
    });
  }, []);

  const handleGoBack = useCallback(() => {
    if (!shouldMorph || closingRef.current) {
      restoreLiftedAccountCard();
      safeGoBack('/accounts');
      return;
    }
    // Use a ref + shared value (no React state) so starting the close morph triggers ZERO re-renders.
    closingRef.current = true;
    isClosing.set(1);
    scrollViewRef.current?.scrollTo({ y: 0, animated: false });
    // Hand off atomically to the unclipped GPU overlay so the card flies all the way
    // back to its exact origin slot without ever being clipped by ScrollView/heroOuter.
    morphOverlayActive.set(1);
    progress.set(
      withTiming(
        0,
        {
          duration: 220,
          easing: Easing.bezier(0.25, 0.8, 0.25, 1),
        },
        (finished) => {
          'worklet';
          if (finished) {
            scheduleOnRN(finishCloseNavigation);
          }
        },
      ),
    );
  }, [shouldMorph, isClosing, morphOverlayActive, progress, finishCloseNavigation]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleGoBack();
      return true;
    });
    return () => sub.remove();
  }, [handleGoBack]);

  const backdropAnimatedStyle = useAnimatedStyle(() => ({
    opacity: morphReady.value * interpolate(progress.value, [0.1, 0.65], [0, 1], Extrapolation.CLAMP),
  }));

  // Pure GPU-composited unclipped card morph: fixed size (zero layout thrash), pure transform FLIP
  // landing pixel-for-pixel onto the original WalletCard rect on back.
  const heroSurfaceFlipStyle = useAnimatedStyle(() => {
    const t = progress.value;
    const tx = interpolate(t, [0, 1], [flipDx.value, 0], Extrapolation.CLAMP);
    const ty = interpolate(t, [0, 1], [flipDy.value, 0], Extrapolation.CLAMP);
    const sx = interpolate(t, [0, 1], [flipSx.value, 1], Extrapolation.CLAMP);
    const sy = interpolate(t, [0, 1], [flipSy.value, 1], Extrapolation.CLAMP);
    const avgScale = (flipSx.value + flipSy.value) * 0.5;
    const startRadius = RADII.lg / Math.max(0.35, avgScale);
    const borderRadius = interpolate(t, [0, 0.72, 1], [startRadius, startRadius * 0.3, 0], Extrapolation.CLAMP);

    return {
      width: overlayW.value,
      height: overlayH.value,
      opacity: morphReady.value * morphOverlayActive.value,
      borderRadius,
      transform: [
        { translateX: tx },
        { translateY: ty },
        { scaleX: sx },
        { scaleY: sy },
      ],
    };
  });

  // Counter-scales the inner artwork uniformly on the GPU so the card image actively
  // shrinks/grows with true 1.586:1 proportions and zero stretching or zoom jump on landing.
  const morphArtCounterScaleStyle = useAnimatedStyle(() => {
    const t = progress.value;
    const sx = Math.max(0.05, interpolate(t, [0, 1], [flipSx.value, 1], Extrapolation.CLAMP));
    const sy = Math.max(0.05, interpolate(t, [0, 1], [flipSy.value, 1], Extrapolation.CLAMP));
    const minCoverX = (overlayW.value * sx) / Math.max(1, artW.value);
    const minCoverY = (overlayH.value * sy) / Math.max(1, artH.value);
    const desiredScale = interpolate(t, [0, 1], [startArtScale.value, 1], Extrapolation.CLAMP);
    const uniformScale = Math.max(desiredScale, minCoverX, minCoverY);

    return {
      width: artW.value,
      height: artH.value,
      transform: [
        { scaleX: uniformScale / sx },
        { scaleY: uniformScale / sy },
      ],
    };
  });

  const issuerScrimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.12, 0.72], [0, 1], Extrapolation.CLAMP),
  }));

  // Exact 1:1 WalletCard face (title, amount, chip, border, sheen) locked to the card's
  // uniform zoom so lift-off and landing are pixel-identical with zero snap.
  const morphCardFaceStyle = useAnimatedStyle(() => {
    const t = progress.value;
    const sx = Math.max(0.05, interpolate(t, [0, 1], [flipSx.value, 1], Extrapolation.CLAMP));
    const sy = Math.max(0.05, interpolate(t, [0, 1], [flipSy.value, 1], Extrapolation.CLAMP));
    const minCoverX = (overlayW.value * sx) / Math.max(1, artW.value);
    const minCoverY = (overlayH.value * sy) / Math.max(1, artH.value);
    const desiredScale = interpolate(t, [0, 1], [startArtScale.value, 1], Extrapolation.CLAMP);
    const uniformScale = Math.max(desiredScale, minCoverX, minCoverY);
    const faceScale = uniformScale / Math.max(0.05, startArtScale.value);

    return {
      opacity: interpolate(t, [0, 0.36], [1, 0], Extrapolation.CLAMP),
      transform: [
        { scaleX: faceScale / sx },
        { scaleY: faceScale / sy },
      ],
    };
  });

  const morphCardRimStyle = useAnimatedStyle(() => {
    const t = progress.value;
    const avgScale = (flipSx.value + flipSy.value) * 0.5;
    const startRadius = RADII.lg / Math.max(0.35, avgScale);
    return {
      opacity: interpolate(t, [0, 0.6], [1, 0], Extrapolation.CLAMP),
      borderRadius: interpolate(t, [0, 0.72, 1], [startRadius, startRadius * 0.3, 0], Extrapolation.CLAMP),
    };
  });

  const settledHeroSurfaceStyle = useAnimatedStyle(() => ({
    opacity: morphOverlayActive.value === 0 ? 1 : 0,
  }));

  // Hero text/buttons glide in cleanly without ever being non-uniformly stretched
  const heroForegroundStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.12, 0.78], [0, 1], Extrapolation.CLAMP),
    transform: [
      {
        translateY: interpolate(progress.value, [0.12, 0.85], [16, 0], Extrapolation.CLAMP),
      },
    ],
  }));

  const bottomFadeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.35, 0.9], [0, 1], Extrapolation.CLAMP),
  }));

  const bodyAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.18, 0.78], [0, 1], Extrapolation.CLAMP),
    transform: [
      {
        translateY: interpolate(progress.value, [0.18, 0.85], [18, 0], Extrapolation.CLAMP),
      },
    ],
  }));

  const [historySpan, setHistorySpan] = useState<HistorySpan>('month');
  const reconcileNoteRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [targetBalanceInput, setTargetBalanceInput] = useState('');
  const [reconcileNote, setReconcileNote] = useState('');
  const [reconciling, setReconciling] = useState(false);
  const [reconcileError, setReconcileError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);

  const masked = settings.hideBalances;
  const baseCurrency = settings.baseCurrency;

  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const historyRange = useMemo(() => getPeriodRange(historySpan, 0), [historySpan]);

  // Only compute balance history once contentReady is true so Frame 1 has zero heavy JS work
  const balanceHistory = useMemo(() => {
    if (!account || !contentReady) return [];
    return computeAccountBalanceHistory({
      account,
      transactions,
      range: historyRange,
    });
  }, [account, transactions, historyRange, contentReady]);

  const accountTransactions = useMemo(() => {
    if (!account || !contentReady) return [];
    return transactions
      .filter(
        (t) =>
          !t.deletedAt && (t.accountId === account.id || t.toAccountId === account.id),
      )
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  }, [account, transactions, contentReady]);

  const visibleTransactions = useMemo(
    () => (contentReady ? accountTransactions : accountTransactions.slice(0, INITIAL_TX_BATCH)),
    [accountTransactions, contentReady],
  );

  if (!account) {
    return (
      <ScreenContainer>
        <View style={styles.fallbackTopBar}>
          <Pressable
            onPress={() => router.back()}
            style={[styles.fallbackIconBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <ArrowLeft size={18} color={colors.textPrimary} />
          </Pressable>
        </View>
        <EmptyState
          icon="wallet"
          title="Account not found"
          description="This account may have been removed."
          actionLabel="Back to Accounts"
          onAction={() => router.back()}
        />
      </ScreenContainer>
    );
  }

  const cardSelection = parseWalletCardStyle(account.cardStyle);
  const { palette, pattern, issuer } = cardSelection;
  const artworkIssuer = isWalletIssuerPreset(cardSelection) ? issuer : null;
  const surface3D = getWalletCard3DTokens(palette, artworkIssuer, isDark);
  const heroBaseBg = artworkIssuer ? WALLET_ISSUER_BASE_COLORS[artworkIssuer] : palette.bg[1];
  const isLightHero = !artworkIssuer && palette.isLight;
  const heroPrimaryText = isLightHero ? palette.text : '#FFFFFF';
  const heroMutedText = isLightHero ? palette.muted : 'rgba(255,255,255,0.82)';
  const heroGlassBg = isLightHero ? 'rgba(15,23,42,0.09)' : 'rgba(255,255,255,0.18)';
  const heroGlassPressed = isLightHero ? 'rgba(15,23,42,0.16)' : 'rgba(255,255,255,0.28)';
  const heroGlassBorder = isLightHero ? 'rgba(15,23,42,0.10)' : 'rgba(255,255,255,0.20)';

  const investmentMode =
    account.id === manualInvestmentAccountId
      ? 'manual'
      : account.id === automatedInvestmentAccountId
        ? 'automated'
        : null;

  const formattedBalance = (() => {
    if (investmentMode === 'automated') {
      const rate =
        account.currencyCode.toUpperCase() === 'USD'
          ? 1
          : (resolveExchangeRate('USD', account.currencyCode, exchangeRates)?.rate ?? 1);
      const exactTotal = binanceSnapshot.connected ? binanceSnapshot.totalUsd * rate : 0;
      return formatExactCurrencyAmount(exactTotal, account.currencyCode, { masked });
    }
    if (investmentMode === 'manual') {
      const manualSummary = computePortfolioSummary({
        investments: manualInvestments,
        quotes: investmentQuotes,
        binance: EMPTY_BINANCE_SNAPSHOT,
        snapshots: investmentSnapshots,
        baseCurrency: account.currencyCode,
        exchangeRates,
      });
      const rate =
        account.currencyCode.toUpperCase() === 'USD'
          ? 1
          : (resolveExchangeRate('USD', account.currencyCode, exchangeRates)?.rate ?? 1);
      return formatExactCurrencyAmount(manualSummary.totalUsd * rate, account.currencyCode, {
        masked,
      });
    }
    return formatMoney(account.currentBalanceMinor, account.currencyCode, { masked });
  })();
  const { whole: balanceWhole, decimals: balanceDecimals } = masked
    ? { whole: formattedBalance, decimals: '' }
    : splitFormattedAmount(formattedBalance);

  const typeLabel =
    investmentMode === 'manual'
      ? 'Manual Investment'
      : investmentMode === 'automated'
        ? 'Automated Investment'
        : (ACCOUNT_TYPE_LABELS[account.type] ?? 'Account');
  const pillLabel = issuer
    ? `${WALLET_CARD_ISSUERS[issuer].label} · ${account.currencyCode}`
    : `${palette.label} · ${account.currencyCode}`;

  const openReconcile = () => {
    haptics.selection();
    setTargetBalanceInput(String(minorToMajorNumber(account.currentBalanceMinor, account.currencyCode)));
    setReconcileNote('');
    setReconcileError(null);
    setReconcileOpen(true);
  };

  const handleReconcile = async () => {
    setReconcileError(null);
    const parsedTarget = parseAmountToMinor(targetBalanceInput, account.currencyCode, true);
    if (parsedTarget === null) {
      haptics.error();
      setReconcileError('Enter a valid numeric balance (negative allowed for debt).');
      return;
    }

    setReconciling(true);
    try {
      await reconcileAccountBalance(
        account.id,
        parsedTarget,
        reconcileNote.trim() || 'Manual balance reconciliation',
      );
      haptics.success();
      setReconcileOpen(false);
    } catch (err) {
      haptics.error();
      setReconcileError(err instanceof Error ? err.message : 'Unable to reconcile balance.');
    } finally {
      setReconciling(false);
    }
  };

  const openEdit = () => {
    haptics.selection();
    setEditOpen(true);
  };

  const parsedPreviewTarget = parseAmountToMinor(targetBalanceInput, account.currencyCode, true);
  const previewDelta =
    parsedPreviewTarget !== null ? parsedPreviewTarget - account.currentBalanceMinor : null;

  const actionCircleBg = colors.isDark ? 'rgba(255,255,255,0.13)' : colors.surfaceElevated;
  const actionCircleBorder = colors.isDark ? 'rgba(255,255,255,0.12)' : colors.border;

  const openInvestmentsStudio = () => {
    haptics.selection();
    const targetScope = investmentMode ?? 'all';
    router.push({
      pathname: '/investments/overview',
      params: { scope: targetScope },
    });
  };

  const quickActions =
    investmentMode === 'manual'
      ? [
          {
            key: 'buy',
            label: 'Buy / Add',
            Icon: Plus,
            onPress: () => {
              haptics.light();
              setManualBuySignal((n) => n + 1);
            },
          },
          {
            key: 'sell',
            label: 'Sell',
            Icon: ArrowDownLeft,
            onPress: () => {
              haptics.light();
              setManualSellSignal((n) => n + 1);
            },
          },
          {
            key: 'studio',
            label: 'Overview',
            Icon: LayoutGrid,
            onPress: openInvestmentsStudio,
          },
          {
            key: 'details',
            label: 'Details',
            Icon: MoreHorizontal,
            onPress: openEdit,
          },
        ]
      : investmentMode === 'automated'
        ? [
            {
              key: 'refresh',
              label: 'Sync Now',
              Icon: RefreshCw,
              onPress: () => {
                haptics.light();
                void refreshBinance();
              },
            },
            {
              key: 'studio',
              label: 'Overview',
              Icon: LayoutGrid,
              onPress: openInvestmentsStudio,
            },
            {
              key: 'dust',
              label: hideDust ? 'Show Dust' : 'Hide Dust',
              Icon: hideDust ? Eye : EyeOff,
              onPress: () => {
                haptics.light();
                void setInvestmentPreferences({ hideDust: !hideDust });
              },
            },
            {
              key: 'security',
              label: 'Security',
              Icon: ShieldCheck,
              onPress: () => {
                haptics.light();
                setAutomatedSecuritySignal((n) => n + 1);
              },
            },
            {
              key: 'details',
              label: 'Details',
              Icon: MoreHorizontal,
              onPress: openEdit,
            },
          ]
        : [
            {
              key: 'add',
              label: 'Add money',
              Icon: Plus,
              onPress: () => {
                haptics.light();
                openTransactionEditor({
                  pathname: '/transaction/new',
                  params: { accountId: account.id },
                });
              },
            },
            {
              key: 'move',
              label: 'Move',
              Icon: ArrowLeftRight,
              onPress: () => {
                haptics.light();
                openTransactionEditor({
                  pathname: '/transaction/new',
                  params: { accountId: account.id, type: 'transfer' },
                });
              },
            },
            {
              key: 'reconcile',
              label: 'Reconcile',
              Icon: Scale,
              onPress: openReconcile,
            },
            {
              key: 'details',
              label: 'Details',
              Icon: MoreHorizontal,
              onPress: openEdit,
            },
          ];

  const heroPaddingTop = isDesktop ? SPACING.lg : insets.top + SPACING.sm;

  const renderArtworkFace = (animateScrim: boolean) => (
    <>
      {artworkIssuer ? (
        <>
          <WalletIssuerArt issuer={artworkIssuer} fill />
          <Animated.View style={[StyleSheet.absoluteFill, animateScrim ? issuerScrimStyle : undefined]}>
            <LinearGradient
              colors={['rgba(0,0,0,0.34)', 'rgba(0,0,0,0.22)', 'rgba(0,0,0,0.52)']}
              locations={[0, 0.48, 1]}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        </>
      ) : (
        <>
          <LinearGradient
            colors={[palette.bg[0], palette.bg[1], palette.bg[2]]}
            start={{ x: 0.08, y: 0 }}
            end={{ x: 0.92, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <WalletCardPatternLayer pattern={pattern} palette={palette} />
        </>
      )}
    </>
  );

  const renderBottomFade = () => (
    <Animated.View style={[StyleSheet.absoluteFill, bottomFadeStyle]}>
      <LinearGradient
        colors={['transparent', 'transparent', colors.background]}
        locations={[0, 0.56, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
    </Animated.View>
  );

  return (
    <View style={styles.screen}>
      {/* Animated screen background so the previous screen stays visible while the card lifts off */}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: colors.background },
          backdropAnimatedStyle,
        ]}
      />

      {/* Unclipped GPU FLIP overlay: counter-scaled artwork + 1:1 WalletCard face (title, amount, border, sheen) */}
      {shouldMorph ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.morphOverlay,
            { backgroundColor: heroBaseBg },
            heroSurfaceFlipStyle,
          ]}
        >
          <Animated.View style={morphArtCounterScaleStyle}>
            {renderArtworkFace(true)}
          </Animated.View>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.morphCardFaceWrap,
              { width: originRect.w, height: originRect.h },
              morphCardFaceStyle,
            ]}
          >
            <WalletCard account={account} masked={masked} fullWidth />
          </Animated.View>
          <Animated.View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              styles.morphCardRim,
              {
                borderTopColor: surface3D.outerBorderTop,
                borderLeftColor: surface3D.outerBorderSide,
                borderRightColor: surface3D.outerBorderSide,
                borderBottomColor: surface3D.outerBorderBottom,
              },
              morphCardRimStyle,
            ]}
          />
          {renderBottomFade()}
        </Animated.View>
      ) : null}

      <ScrollView
        ref={scrollViewRef}
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        scrollEnabled={contentReady}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        removeClippedSubviews={false}
        contentContainerStyle={{
          paddingBottom: Math.max(insets.bottom, SPACING.lg) + SPACING.xl,
        }}
      >
        {/* Settled Card-Design Hero Header (atomic handoff from morphOverlay once open settles) */}
        <View
          ref={heroOuterRef}
          collapsable={false}
          style={styles.heroOuter}
          onLayout={handleHeroLayout}
        >
          <Animated.View
            pointerEvents="none"
            style={[
              styles.heroSurface,
              { backgroundColor: heroBaseBg },
              settledHeroSurfaceStyle,
            ]}
          >
            {renderArtworkFace(false)}
            {renderBottomFade()}
          </Animated.View>

          {/* Hero Foreground (Nav, Balance, Pill, 4 Circular Actions) */}
          <Animated.View
            style={[
              styles.heroInner,
              { paddingTop: heroPaddingTop },
              isDesktop && styles.desktopContainer,
              heroForegroundStyle,
            ]}
          >
            <View style={styles.heroNavBar}>
              <Pressable
                onPress={handleGoBack}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Back"
                style={({ pressed }) => [
                  styles.heroCircleBtn,
                  {
                    backgroundColor: pressed ? heroGlassPressed : heroGlassBg,
                    borderColor: heroGlassBorder,
                  },
                ]}
              >
                <ArrowLeft size={19} color={heroPrimaryText} strokeWidth={2.2} />
              </Pressable>

              <View style={styles.heroNavRight}>
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    updateSettings({ hideBalances: !masked }).catch(() => {});
                  }}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={masked ? 'Show balance' : 'Hide balance'}
                  style={({ pressed }) => [
                    styles.heroCircleBtn,
                    {
                      backgroundColor: pressed ? heroGlassPressed : heroGlassBg,
                      borderColor: heroGlassBorder,
                    },
                  ]}
                >
                  {masked ? (
                    <EyeOff size={18} color={heroPrimaryText} strokeWidth={2} />
                  ) : (
                    <Eye size={18} color={heroPrimaryText} strokeWidth={2} />
                  )}
                </Pressable>

                <Pressable
                  onPress={openEdit}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Edit account"
                  style={({ pressed }) => [
                    styles.heroCircleBtn,
                    {
                      backgroundColor: pressed ? heroGlassPressed : heroGlassBg,
                      borderColor: heroGlassBorder,
                    },
                  ]}
                >
                  <Pencil size={17} color={heroPrimaryText} strokeWidth={2} />
                </Pressable>
              </View>
            </View>

            <View style={styles.heroCenter}>
              <View style={styles.heroEyebrowRow}>
                {issuer ? (
                  <View style={styles.issuerMarkWrap}>
                    <WalletIssuerMark issuer={issuer} small />
                  </View>
                ) : null}
                <Text style={[styles.heroEyebrow, { color: heroMutedText }]} numberOfLines={1}>
                  {account.name} · {typeLabel}
                </Text>
              </View>

              <Pressable
                onPress={() => {
                  haptics.light();
                  updateSettings({ hideBalances: !masked }).catch(() => {});
                }}
                accessibilityRole="button"
                accessibilityLabel="Toggle balance visibility"
                style={styles.heroBalancePressable}
              >
                <Text
                  style={[styles.heroBalanceWhole, { color: heroPrimaryText }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {balanceWhole}
                  {balanceDecimals ? (
                    <Text style={[styles.heroBalanceDecimals, { color: heroPrimaryText }]}>
                      {balanceDecimals}
                    </Text>
                  ) : null}
                </Text>
              </Pressable>

              <Pressable
                onPress={openEdit}
                accessibilityRole="button"
                accessibilityLabel="Account details and card style"
                style={({ pressed }) => [
                  styles.heroPill,
                  {
                    backgroundColor: pressed ? heroGlassPressed : heroGlassBg,
                    borderColor: heroGlassBorder,
                  },
                ]}
              >
                <Text style={[styles.heroPillText, { color: heroPrimaryText }]}>
                  {pillLabel}
                </Text>
              </Pressable>
            </View>

            <View style={styles.circleActionsRow}>
              {quickActions.map(({ key, label, Icon, onPress }) => (
                <Pressable
                  key={key}
                  onPress={onPress}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  style={({ pressed }) => [
                    styles.circleActionItem,
                    pressed && { opacity: 0.78, transform: [{ scale: 0.96 }] },
                  ]}
                >
                  <View
                    style={[
                      styles.circleActionBtn,
                      {
                        backgroundColor: actionCircleBg,
                        borderColor: actionCircleBorder,
                      },
                    ]}
                  >
                    <Icon size={21} color={colors.textPrimary} strokeWidth={2.1} />
                  </View>
                  <Text
                    style={[styles.circleActionLabel, { color: colors.textPrimary }]}
                    numberOfLines={1}
                  >
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </Animated.View>
        </View>

        {/* Account Information Beneath the Hero: mounts on frame 2 and glides in with the card */}
        {contentReady ? (
          <Animated.View
            style={[styles.body, isDesktop && styles.desktopContainer, bodyAnimatedStyle]}
          >
            {investmentMode === 'manual' ? (
              <ManualInvestmentAccountPanel
                account={account}
                masked={masked}
                buyActionSignal={manualBuySignal}
                sellActionSignal={manualSellSignal}
              />
            ) : investmentMode === 'automated' ? (
              <AutomatedInvestmentAccountPanel
                account={account}
                masked={masked}
                securityActionSignal={automatedSecuritySignal}
              />
            ) : (
              <>
                {account.type === 'investment' &&
                (!manualInvestmentAccountId || !automatedInvestmentAccountId) ? (
                  <Card style={{ marginBottom: SPACING.md, gap: SPACING.sm }}>
                    <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                      Activate Investment Mode
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      Turn this card into your Manual Investments tracker (with entry-price charts, Buy/Sell &amp; Watchlist) or Automated Investments (Binance read-only sync).
                    </Text>
                    <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
                      {!manualInvestmentAccountId ? (
                        <Button
                          title="Set as Manual"
                          size="sm"
                          variant="primary"
                          style={{ flex: 1 }}
                          onPress={() => {
                            haptics.success();
                            void linkInvestmentAccount('manual', account.id);
                          }}
                        />
                      ) : null}
                      {!automatedInvestmentAccountId ? (
                        <Button
                          title="Set as Automated"
                          size="sm"
                          variant="secondary"
                          style={{ flex: 1 }}
                          onPress={() => {
                            haptics.success();
                            void linkInvestmentAccount('automated', account.id);
                          }}
                        />
                      ) : null}
                    </View>
                  </Card>
                ) : null}

                {/* Balance History Scrub Chart */}
            <ChartCard
              title="Balance History"
              subtitle={historyRange.label}
              headerRight={
                isDesktop ? (
                  <View style={{ width: 216 }}>
                    <SegmentedControl
                      options={HISTORY_SPANS}
                      value={historySpan}
                      onChange={setHistorySpan}
                      size="sm"
                    />
                  </View>
                ) : undefined
              }
              isEmpty={balanceHistory.length === 0}
            >
              {!isDesktop ? (
                <View style={{ marginBottom: SPACING.sm }}>
                  <SegmentedControl
                    options={HISTORY_SPANS}
                    value={historySpan}
                    onChange={setHistorySpan}
                    size="sm"
                  />
                </View>
              ) : null}
              <ScrubLineChart
                data={balanceHistory}
                currencyCode={account.currencyCode}
                height={160}
                hideBalances={masked}
                revealDuration={220}
              />
            </ChartCard>

            {/* Credit Limit Details if credit card */}
            {account.type === 'credit_card' && account.creditLimitMinor ? (
              <Card style={{ marginTop: SPACING.md, gap: 6 }}>
                <View style={styles.creditInfoRow}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Credit Limit</Text>
                  <Text style={[TYPOGRAPHY.amountMd, { color: colors.textPrimary }]}>
                    {formatMoney(account.creditLimitMinor, account.currencyCode, { masked })}
                  </Text>
                </View>
                <View style={styles.creditInfoRow}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    Available Credit
                  </Text>
                  <Text style={[TYPOGRAPHY.amountMd, { color: colors.income }]}>
                    {formatMoney(
                      Math.max(0, account.creditLimitMinor + account.currentBalanceMinor),
                      account.currencyCode,
                      { masked },
                    )}
                  </Text>
                </View>
              </Card>
            ) : null}

            {/* Account Transactions */}
            <View style={{ marginTop: SPACING.xl }}>
              <SectionHeader
                title="Account Activity"
                subtitle={`${accountTransactions.length} ${accountTransactions.length === 1 ? 'transaction' : 'transactions'}`}
              />

              {accountTransactions.length === 0 ? (
                <Card>
                  <EmptyState
                    icon="layers"
                    title="No transactions yet"
                    description="Record an expense, income, or transfer on this account."
                    actionLabel="Record Transaction"
                    onAction={() =>
                      openTransactionEditor({
                        pathname: '/transaction/new',
                        params: { accountId: account.id },
                      })
                    }
                    style={{ paddingVertical: SPACING.lg }}
                  />
                </Card>
              ) : (
                <Card padding="none" style={{ overflow: 'hidden', borderRadius: RADII.xl }}>
                  {visibleTransactions.map((tx, idx) => (
                    <TransactionRow
                      key={tx.id}
                      transaction={tx}
                      category={tx.categoryId ? categoryMap.get(tx.categoryId) : null}
                      account={accountMap.get(tx.accountId)}
                      toAccount={tx.toAccountId ? accountMap.get(tx.toAccountId) : null}
                      baseCurrency={baseCurrency}
                      masked={masked}
                      showDivider={idx < visibleTransactions.length - 1}
                      onPress={() =>
                        router.push({ pathname: '/transaction/[id]', params: { id: tx.id } })
                      }
                      onLongPress={() => {
                        haptics.medium();
                        setMenuTransaction(tx);
                      }}
                      onEdit={() =>
                        router.push({
                          pathname: '/transaction/[id]',
                          params: { id: tx.id, edit: '1' },
                        })
                      }
                      onDelete={() => deleteTransaction(tx.id).catch(() => {})}
                    />
                  ))}
                </Card>
              )}
            </View>
              </>
            )}
          </Animated.View>
        ) : null}
      </ScrollView>

      <UndoBanner aboveDock={false} />

      <AppDialog
        visible={menuTransaction !== null}
        onClose={() => setMenuTransaction(null)}
        title={menuTransaction?.merchant || 'Transaction'}
        message={
          menuTransaction
            ? formatMoney(menuTransaction.amountMinor, menuTransaction.currencyCode, { masked })
            : undefined
        }
      >
        {menuTransaction ? (
          <View style={styles.txActionList}>
            <Pressable
              onPress={() => {
                haptics.selection();
                const target = menuTransaction;
                setMenuTransaction(null);
                router.push({ pathname: '/transaction/[id]', params: { id: target.id } });
              }}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.txActionRow,
                {
                  backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              <Eye size={18} color={colors.textPrimary} strokeWidth={1.9} />
              <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600', flex: 1 }]}>
                View Details
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                haptics.selection();
                const target = menuTransaction;
                setMenuTransaction(null);
                router.push({ pathname: '/transaction/[id]', params: { id: target.id, edit: '1' } });
              }}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.txActionRow,
                {
                  backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              <Pencil size={18} color={colors.textPrimary} strokeWidth={1.9} />
              <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600', flex: 1 }]}>
                Edit Transaction
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                haptics.warning();
                const target = menuTransaction;
                setMenuTransaction(null);
                deleteTransaction(target.id).catch(() => {});
              }}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.txActionRow,
                {
                  backgroundColor: pressed ? colors.expenseSoft : colors.expenseSoft,
                  borderColor: colors.expense,
                },
              ]}
            >
              <Trash2 size={18} color={colors.expense} strokeWidth={1.9} />
              <Text style={[TYPOGRAPHY.callout, { color: colors.expense, fontWeight: '600', flex: 1 }]}>
                Delete Transaction
              </Text>
            </Pressable>
          </View>
        ) : null}
      </AppDialog>

      {/* Mount heavy sheets once opened so initial transition has zero overhead, while keeping exit animations intact */}
      <BottomSheet
        visible={reconcileOpen}
        onClose={() => setReconcileOpen(false)}
        title="Reconcile Balance"
        subtitle="Creates an explicit adjustment entry without affecting income or expense reports."
        footer={
          <Button
            title="Apply Reconciliation"
            fullWidth
            loading={reconciling}
            disabled={previewDelta === null || previewDelta === 0}
            onPress={handleReconcile}
          />
        }
      >
        <View style={{ gap: SPACING.md }}>
          <Card style={{ gap: 6 }}>
            <View style={styles.creditInfoRow}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                Current Balance
              </Text>
              <Text style={[TYPOGRAPHY.amountMd, { color: colors.textPrimary }]}>
                {formatMoney(account.currentBalanceMinor, account.currencyCode)}
              </Text>
            </View>
            {previewDelta !== null && previewDelta !== 0 ? (
              <View style={styles.creditInfoRow}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                  Adjustment Entry
                </Text>
                <Text
                  style={[
                    TYPOGRAPHY.amountMd,
                    { color: previewDelta > 0 ? colors.income : colors.expense },
                  ]}
                >
                  {formatMoney(previewDelta, account.currencyCode, { showSign: true })}
                </Text>
              </View>
            ) : null}
          </Card>

          <InputField
            label={`Actual Balance (${account.currencyCode})`}
            placeholder="0.00"
            keyboardType="numbers-and-punctuation"
            value={targetBalanceInput}
            onChangeText={setTargetBalanceInput}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => reconcileNoteRef.current?.focus()}
            helperText={
              isLiabilityAccount(account.type)
                ? 'Enter debt as a negative value (e.g. -420.50).'
                : 'Enter your actual verified wallet or statement balance.'
            }
          />

          <InputField
            ref={reconcileNoteRef}
            label="Reason / Note (Optional)"
            placeholder="e.g. Bank statement sync"
            value={reconcileNote}
            onChangeText={setReconcileNote}
            returnKeyType="done"
          />

          {reconcileError ? (
            <Text style={[TYPOGRAPHY.caption, { color: colors.expense }]}>{reconcileError}</Text>
          ) : null}
        </View>
      </BottomSheet>

      <AccountFormSheet
        visible={editOpen}
        onClose={() => setEditOpen(false)}
        account={account}
        baseCurrency={baseCurrency}
        masked={masked}
        transactionCount={accountTransactions.length}
        onArchiveToggle={async (acc) => {
          await archiveAccount(acc.id, !acc.isArchived);
          if (!acc.isArchived) {
            if (acc.id === manualInvestmentAccountId) await linkInvestmentAccount('manual', null);
            if (acc.id === automatedInvestmentAccountId) {
              await linkInvestmentAccount('automated', null);
            }
            router.back();
          }
        }}
        onDelete={async (acc) => {
          await deleteAccount(acc.id);
          if (acc.id === manualInvestmentAccountId) await linkInvestmentAccount('manual', null);
          if (acc.id === automatedInvestmentAccountId) {
            await linkInvestmentAccount('automated', null);
          }
          safeGoBack('/accounts');
        }}
        onSubmit={async (payload) => {
          await updateAccount(account.id, {
            name: payload.name,
            type: payload.type,
            icon: payload.icon,
            cardStyle: payload.cardStyle,
            creditLimitMinor: payload.creditLimitMinor,
            includeInNetWorth: payload.includeInNetWorth,
            notes: payload.notes,
          });
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  morphOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  morphCardFaceWrap: {
    position: 'absolute',
    overflow: 'hidden',
  },
  morphCardRim: {
    borderWidth: 1.5,
  },
  scrollView: {
    flex: 1,
  },
  heroOuter: {
    paddingBottom: SPACING.lg,
  },
  heroSurface: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
  },
  heroInner: {
    paddingHorizontal: SPACING.md,
  },
  desktopContainer: {
    width: '100%',
    maxWidth: 820,
    alignSelf: 'center',
  },
  heroNavBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.xl,
  },
  heroNavRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  heroCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCenter: {
    alignItems: 'center',
    paddingVertical: SPACING.sm,
    gap: 10,
  },
  heroEyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    maxWidth: '90%',
  },
  issuerMarkWrap: {
    opacity: 0.94,
  },
  heroEyebrow: {
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: -0.1,
  },
  heroBalancePressable: {
    paddingHorizontal: SPACING.sm,
  },
  heroBalanceWhole: {
    fontSize: 48,
    fontWeight: '800',
    letterSpacing: -1.6,
    lineHeight: 56,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  heroBalanceDecimals: {
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
  },
  heroPill: {
    marginTop: 4,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  heroPillText: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  circleActionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'flex-start',
    marginTop: SPACING.xl + 6,
    paddingHorizontal: SPACING.xs,
  },
  circleActionItem: {
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
    maxWidth: 84,
    gap: 8,
  },
  circleActionBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleActionLabel: {
    fontSize: 12.5,
    fontWeight: '500',
    textAlign: 'center',
  },
  body: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.xs,
  },
  fallbackTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.sm,
  },
  fallbackIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  creditInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  txActionList: {
    gap: SPACING.sm,
  },
  txActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 2,
    paddingHorizontal: SPACING.md,
    paddingVertical: 13,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
