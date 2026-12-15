import { openTransactionEditor } from '@/utils/openTransactionEditor';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Text } from '@/components/Typography';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ArrowLeft,
  ArrowLeftRight,
  Eye,
  EyeOff,
  MoreHorizontal,
  Pencil,
  Plus,
  Scale,
} from 'lucide-react-native';
import { isLiabilityAccount, type AccountType } from '@/types/domain';
import {
  useTheme,
  RADII,
  SPACING,
  TYPOGRAPHY,
  WALLET_CARD_ISSUERS,
  parseWalletCardStyle,
} from '@/theme';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { useFinanceStore } from '@/store/useFinanceStore';
import { computeAccountBalanceHistory } from '@/services/analytics/engine';
import { formatMoney, minorToMajorNumber, parseAmountToMinor } from '@/utils/money';
import { getPeriodRange } from '@/utils/date';
import { haptics } from '@/utils/haptics';
import { ChartCard, ScrubLineChart } from '@/components/charts';
import { WalletCardPatternLayer } from '@/components/ui/WalletCard';
import { WalletIssuerArt } from '@/components/ui/WalletIssuerArt';
import { WalletIssuerMark } from '@/components/ui/WalletIssuerMark';
import {
  AccountFormSheet,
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
  const match = formatted.match(/^(.+?)([.,]\d{2,3})(\s*[A-Z]{3})?$/);
  if (!match) return { whole: formatted, decimals: '' };
  return {
    whole: match[1],
    decimals: `${match[2]}${match[3] ?? ''}`,
  };
}

export default function AccountDetailScreen() {
  const { colors, reducedMotion } = useTheme();
  const { isDesktop } = useResponsive();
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
  const settings = useFinanceStore((s) => s.settings);
  const updateSettings = useFinanceStore((s) => s.updateSettings);
  const updateAccount = useFinanceStore((s) => s.updateAccount);
  const archiveAccount = useFinanceStore((s) => s.archiveAccount);
  const deleteAccount = useFinanceStore((s) => s.deleteAccount);
  const reconcileAccountBalance = useFinanceStore((s) => s.reconcileAccountBalance);
  const deleteTransaction = useFinanceStore((s) => s.deleteTransaction);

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
  // Defer heavy chart + transaction list until hero morph completes so first-click is instant
  const [contentReady, setContentReady] = useState(!shouldMorph);
  const [closing, setClosing] = useState(false);

  const rootRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const defaultHeroHeight = (isDesktop ? SPACING.lg : insets.top + SPACING.sm) + 360;

  // Pure GPU FLIP shared values: zero width/height/left/top layout reflow during animation
  const flipDx = useSharedValue(0);
  const flipDy = useSharedValue(shouldMorph ? 120 : 0);
  const flipSx = useSharedValue(shouldMorph ? 0.85 : 1);
  const flipSy = useSharedValue(shouldMorph ? 0.62 : 1);
  const heroMeasuredH = useSharedValue(defaultHeroHeight);
  const progress = useSharedValue(shouldMorph ? 0 : 1);

  useEffect(() => {
    if (!shouldMorph) {
      progress.set(1);
      return;
    }

    let cancelled = false;
    let raf2 = 0;

    const launchMorph = () => {
      if (cancelled) return;
      progress.set(
        withTiming(
          1,
          {
            duration: 420,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
          },
          (finished) => {
            if (finished) {
              runOnJS(setContentReady)(true);
            }
          },
        ),
      );
    };

    const raf1 = requestAnimationFrame(() => {
      const node = rootRef.current;
      if (node && typeof node.measureInWindow === 'function') {
        node.measureInWindow((rx: number, ry: number, rw: number) => {
          if (cancelled) return;
          const targetW = Number.isFinite(rw) && rw > 100 ? rw : screenWidth;
          const targetH = heroMeasuredH.get();
          const localX = Number.isFinite(rx) ? originRect.x - rx : originRect.x;
          const localY = Number.isFinite(ry) ? originRect.y - ry : originRect.y;

          const originCenterX = localX + originRect.w / 2;
          const originCenterY = localY + originRect.h / 2;
          const targetCenterX = targetW / 2;
          const targetCenterY = targetH / 2;

          flipDx.set(originCenterX - targetCenterX);
          flipDy.set(originCenterY - targetCenterY);
          flipSx.set(Math.max(0.2, Math.min(1, originRect.w / targetW)));
          flipSy.set(Math.max(0.2, Math.min(1, originRect.h / targetH)));

          raf2 = requestAnimationFrame(launchMorph);
        });
      } else {
        raf2 = requestAnimationFrame(launchMorph);
      }
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [
    shouldMorph,
    progress,
    originRect.x,
    originRect.y,
    originRect.w,
    originRect.h,
    screenWidth,
    flipDx,
    flipDy,
    flipSx,
    flipSy,
    heroMeasuredH,
  ]);

  const handleGoBack = useCallback(() => {
    if (!shouldMorph || closing) {
      safeGoBack('/accounts');
      return;
    }
    setClosing(true);
    progress.set(
      withTiming(
        0,
        {
          duration: 280,
          easing: Easing.bezier(0.4, 0, 0.2, 1),
        },
        (finished) => {
          if (finished) {
            runOnJS(safeGoBack)('/accounts');
          }
        },
      ),
    );
  }, [shouldMorph, closing, progress]);

  const backdropAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.06, 0.65], [0, 1], Extrapolation.CLAMP),
  }));

  // Pure GPU-composited card-design surface morph (zero layout reflow -> 60/120fps on laptop & mobile)
  const heroSurfaceFlipStyle = useAnimatedStyle(() => {
    const t = progress.value;
    const tx = interpolate(t, [0, 1], [flipDx.value, 0], Extrapolation.CLAMP);
    const ty = interpolate(t, [0, 1], [flipDy.value, 0], Extrapolation.CLAMP);
    const sx = interpolate(t, [0, 1], [flipSx.value, 1], Extrapolation.CLAMP);
    const sy = interpolate(t, [0, 1], [flipSy.value, 1], Extrapolation.CLAMP);
    const radius = interpolate(t, [0, 0.85, 1], [RADII.xl, 12, 0], Extrapolation.CLAMP);

    return {
      transform: [
        { translateX: tx },
        { translateY: ty },
        { scaleX: sx },
        { scaleY: sy },
      ],
      borderRadius: radius,
    };
  });

  // Hero text/buttons glide in cleanly without ever being non-uniformly stretched
  const heroForegroundStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.22, 0.92], [0, 1], Extrapolation.CLAMP),
    transform: [
      {
        translateY: interpolate(progress.value, [0.22, 1], [24, 0], Extrapolation.CLAMP),
      },
    ],
  }));

  const bottomFadeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.45, 1], [0, 1], Extrapolation.CLAMP),
  }));

  const bodyAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.5, 1], [0, 1], Extrapolation.CLAMP),
    transform: [
      {
        translateY: interpolate(progress.value, [0.5, 1], [32, 0], Extrapolation.CLAMP),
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

  const { palette, pattern, issuer } = parseWalletCardStyle(account.cardStyle);
  const isLightHero = !issuer && palette.isLight;
  const heroPrimaryText = isLightHero ? palette.text : '#FFFFFF';
  const heroMutedText = isLightHero ? palette.muted : 'rgba(255,255,255,0.82)';
  const heroGlassBg = isLightHero ? 'rgba(15,23,42,0.09)' : 'rgba(255,255,255,0.18)';
  const heroGlassPressed = isLightHero ? 'rgba(15,23,42,0.16)' : 'rgba(255,255,255,0.28)';
  const heroGlassBorder = isLightHero ? 'rgba(15,23,42,0.10)' : 'rgba(255,255,255,0.20)';

  const formattedBalance = formatMoney(account.currentBalanceMinor, account.currencyCode, { masked });
  const { whole: balanceWhole, decimals: balanceDecimals } = masked
    ? { whole: formattedBalance, decimals: '' }
    : splitFormattedAmount(formattedBalance);

  const typeLabel = ACCOUNT_TYPE_LABELS[account.type] ?? 'Account';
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

  const quickActions = [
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
  ] as const;

  const heroPaddingTop = isDesktop ? SPACING.lg : insets.top + SPACING.sm;

  return (
    <View ref={rootRef} collapsable={false} style={styles.screen}>
      {/* Animated screen background so the previous screen stays visible while the card lifts off */}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: colors.background },
          backdropAnimatedStyle,
        ]}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        scrollEnabled={contentReady && !closing}
        contentContainerStyle={{
          paddingBottom: Math.max(insets.bottom, SPACING.lg) + SPACING.xl,
        }}
      >
        {/* Single GPU-Composited Card-Design Hero Header (no duplicate overlays, zero layout thrash) */}
        <View
          onLayout={(e) => {
            const h = Math.round(e.nativeEvent.layout.height);
            if (h > 100) {
              heroMeasuredH.set(h);
            }
          }}
          style={styles.heroOuter}
        >
          {/* Card Artwork Layer: morphs via pure GPU FLIP transform from the tapped card's exact rect */}
          <Animated.View
            pointerEvents="none"
            style={[styles.heroSurface, heroSurfaceFlipStyle]}
          >
            {issuer ? (
              <>
                <WalletIssuerArt issuer={issuer} fill />
                <LinearGradient
                  colors={['rgba(0,0,0,0.34)', 'rgba(0,0,0,0.22)', 'rgba(0,0,0,0.52)']}
                  locations={[0, 0.48, 1]}
                  start={{ x: 0.5, y: 0 }}
                  end={{ x: 0.5, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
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

            <Animated.View style={[StyleSheet.absoluteFill, bottomFadeStyle]}>
              <LinearGradient
                colors={['transparent', 'transparent', colors.background]}
                locations={[0, 0.56, 1]}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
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

        {/* Deferred Account Information Beneath the Hero (zero Frame-1 blocking!) */}
        {contentReady ? (
          <Animated.View
            entering={reducedMotion ? undefined : FadeIn.duration(200)}
            style={[styles.body, isDesktop && styles.desktopContainer, bodyAnimatedStyle]}
          >
            {/* Balance History Scrub Chart */}
            <ChartCard
              title="Balance History"
              subtitle={historyRange.label}
              headerRight={
                <View style={{ width: 170 }}>
                  <SegmentedControl
                    options={HISTORY_SPANS}
                    value={historySpan}
                    onChange={setHistorySpan}
                    size="sm"
                  />
                </View>
              }
              isEmpty={balanceHistory.length === 0}
            >
              <ScrubLineChart
                data={balanceHistory}
                currencyCode={account.currencyCode}
                height={160}
                hideBalances={masked}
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
                  {accountTransactions.map((tx, idx) => (
                    <TransactionRow
                      key={tx.id}
                      transaction={tx}
                      category={tx.categoryId ? categoryMap.get(tx.categoryId) : null}
                      account={accountMap.get(tx.accountId)}
                      toAccount={tx.toAccountId ? accountMap.get(tx.toAccountId) : null}
                      baseCurrency={baseCurrency}
                      masked={masked}
                      showDivider={idx < accountTransactions.length - 1}
                      onPress={() =>
                        router.push({ pathname: '/transaction/[id]', params: { id: tx.id } })
                      }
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
          </Animated.View>
        ) : null}
      </ScrollView>

      <UndoBanner aboveDock={false} />

      {/* Mount heavy sheets only when opened so initial transition has zero overhead */}
      {reconcileOpen ? (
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
                  Current Ledger Balance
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
      ) : null}

      {editOpen ? (
        <AccountFormSheet
          visible={editOpen}
          onClose={() => setEditOpen(false)}
          account={account}
          baseCurrency={baseCurrency}
          masked={masked}
          transactionCount={accountTransactions.length}
          onArchiveToggle={async (acc) => {
            await archiveAccount(acc.id, !acc.isArchived);
            if (!acc.isArchived) router.back();
          }}
          onDelete={async (acc) => {
            await deleteAccount(acc.id);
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
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: 'transparent',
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
    width: 76,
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
});
